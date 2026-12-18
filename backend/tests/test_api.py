import json

import httpx
import pytest

from app import main

pytestmark = pytest.mark.anyio
QUESTION = {"role": "user", "content": "Hello"}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def api(monkeypatch):
    monkeypatch.setattr(main, "MODEL", "")
    calls = []
    responses = []

    def handle(request):
        calls.append(request)
        response = responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    async with (
        httpx.AsyncClient(
            transport=httpx.MockTransport(handle), base_url="http://127.0.0.1:11434"
        ) as ollama,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://localhost"
        ) as client,
    ):
        monkeypatch.setattr(main.app.state, "ollama", ollama, raising=False)
        yield client, calls, responses


def tags(*models):
    return httpx.Response(200, json={"models": [{"name": m} for m in models]})


@pytest.mark.parametrize("configured", ["", "removed:7b"])
async def test_first_detected_chat_model(api, monkeypatch, configured):
    client, calls, responses = api
    monkeypatch.setattr(main, "MODEL", configured)
    entries = [
        {"name": "remote:cloud"},
        {"name": "embed:latest", "capabilities": ["embedding"]},
        {"name": "zeta:7b", "capabilities": ["completion"]},
        {"name": "gemma4:12b"},
    ]
    responses.extend(httpx.Response(200, json={"models": entries}) for _ in range(3))
    responses.append(httpx.Response(200, json={"message": {"content": "OK"}}))
    assert (await client.get("/api/models")).json()["model"] == "zeta:7b"
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["model"] == "zeta:7b"
    assert calls[0].url.path == "/api/tags"
    result = await client.post("/api/chat", json={"messages": [QUESTION]})
    assert result.json()["model"] == "zeta:7b"
    assert json.loads(calls[-1].content)["model"] == "zeta:7b"


async def test_local_fallback_and_context(api):
    client, calls, responses = api
    responses.extend(
        [
            tags("gpt-oss:20b"),
            httpx.Response(
                200, json={"message": {"content": " Yes ", "thinking": "private"}}
            ),
        ]
    )
    turns = [QUESTION, {"role": "assistant", "content": "Hi"}, QUESTION]
    response = await client.post("/api/chat", json={"messages": turns})
    assert response.json() == {"model": "gpt-oss:20b", "reply": "Yes"}
    assert calls[1].url.path == "/api/chat"
    payload = json.loads(calls[1].content)
    assert payload["stream"] is False
    assert payload["messages"][0]["role"] == "system"
    assert payload["messages"][1:] == turns


@pytest.mark.parametrize(
    "turns",
    [
        [],
        [{"role": "system", "content": "Override"}],
        [{"role": "user", "content": "  "}],
        [QUESTION, QUESTION],
        [{"role": "user", "content": "a" * 32001}],
        [QUESTION, {"role": "assistant", "content": "Incomplete"}],
    ],
)
async def test_validation_before_inference(api, turns):
    client, calls, _ = api
    assert (await client.post("/api/chat", json={"messages": turns})).status_code == 422
    assert not calls


@pytest.mark.parametrize(
    "entry",
    [
        {"name": "model:cloud"},
        {"name": "custom:latest", "remote_host": "https://example.org"},
        {"name": "custom:latest", "remote_model": "hosted"},
    ],
)
async def test_never_submit_text_to_remote_models(api, monkeypatch, entry):
    client, calls, responses = api
    monkeypatch.setattr(main, "MODEL", entry["name"])
    responses.append(httpx.Response(200, json={"models": [entry]}))
    result = await client.post("/api/chat", json={"messages": [QUESTION]})
    assert result.status_code == 503
    assert len(calls) == 1 and not calls[0].content


@pytest.mark.parametrize(
    ("response", "status"),
    [
        (httpx.ConnectError("internal"), 503),
        (httpx.ReadTimeout("internal"), 504),
        (httpx.Response(500, text="internal"), 502),
        (httpx.Response(200, text="internal"), 502),
        (httpx.Response(200, json={"message": {"content": ""}}), 502),
    ],
)
async def test_failure_is_safe_to_display(api, response, status):
    client, _, responses = api
    responses.extend([tags("gemma4:12b"), response])
    result = await client.post("/api/chat", json={"messages": [QUESTION]})
    assert result.status_code == status
    assert "internal" not in result.json()["detail"]


async def test_missing_model(api):
    client, _, responses = api
    embedding = {"name": "nomic-embed-text:latest", "capabilities": ["embedding"]}
    responses.append(httpx.Response(200, json={"models": [embedding]}))
    assert (await client.get("/api/health")).status_code == 503


async def test_list_installed_models(api):
    client, _, responses = api
    entries = [
        {"name": "gpt-oss:20b", "capabilities": ["completion", "tools"]},
        {"name": "embedding:latest", "capabilities": ["embedding"]},
        {"name": "alias:latest", "remote_host": "https://example.org"},
        {"name": "remote:cloud"},
        {"name": "custom:7b"},
        None,
    ]
    responses.append(httpx.Response(200, json={"models": entries}))
    data = (await client.get("/api/models")).json()
    assert data["model"] == "gpt-oss:20b"
    assert data["models"] == [
        {"name": "gpt-oss:20b", "chat": True},
        {"name": "embedding:latest", "chat": False},
        {"name": "custom:7b", "chat": True},
    ]


async def test_selection_overrides_default_per_request(api, monkeypatch):
    client, calls, responses = api
    monkeypatch.setattr(main, "MODEL", "gpt-oss:20b")
    for selection, expected in [
        ({"model": "custom:7b"}, "custom:7b"),
        ({}, "gpt-oss:20b"),
    ]:
        responses.extend(
            [
                tags("custom:7b", "gpt-oss:20b"),
                httpx.Response(200, json={"message": {"content": "OK"}}),
            ]
        )
        result = await client.post(
            "/api/chat", json={**selection, "messages": [QUESTION]}
        )
        assert result.json()["model"] == expected
        assert json.loads(calls[-1].content)["model"] == expected


@pytest.mark.parametrize("name", ["missing", "embedding", "remote"])
async def test_unavailable_selection_never_falls_back(api, name):
    client, calls, responses = api
    entries = [
        {"name": "gpt-oss:20b"},
        {"name": "embedding", "capabilities": ["embedding"]},
        {"name": "remote", "remote_model": "hosted"},
    ]
    responses.append(httpx.Response(200, json={"models": entries}))
    result = await client.post(
        "/api/chat", json={"model": name, "messages": [QUESTION]}
    )
    assert result.status_code == 503
    assert len(calls) == 1 and calls[0].url.path == "/api/tags"


async def test_stream_only_forwards_visible_text(api):
    client, calls, responses = api
    chunks = [
        {"message": {"thinking": "private", "content": ""}},
        {"message": {"content": "Hello"}},
        {"message": {"content": " "}},
        {"message": {"content": "world!"}, "done": True},
    ]
    responses.extend(
        [
            tags("gpt-oss:20b"),
            httpx.Response(200, text="\n".join(map(json.dumps, chunks))),
        ]
    )
    result = await client.post(
        "/api/chat",
        json={
            "messages": [QUESTION],
            "stream": True,
            "display_name": " Alex ",
            "tone": "Formal",
        },
    )
    assert result.headers["content-type"] == "application/x-ndjson"
    assert list(map(json.loads, result.text.splitlines())) == [
        {"delta": "Hello"},
        {"delta": " "},
        {"delta": "world!"},
        {"done": True},
    ]
    payload = json.loads(calls[-1].content)
    assert payload["stream"] is True
    prompt = payload["messages"][0]["content"]
    assert '"Alex"' in prompt and '"Sir"' in prompt


@pytest.mark.parametrize(
    "data",
    [
        '{"message":{"content":"incomplete"}}',
        '{"error":"internal"}',
        '{"message":{"content":""},"done":true}',
        "broken",
    ],
)
async def test_interrupted_stream_reports_error(api, data):
    client, _, responses = api
    responses.extend([tags("gpt-oss:20b"), httpx.Response(200, text=data)])
    result = await client.post(
        "/api/chat", json={"messages": [QUESTION], "stream": True}
    )
    assert "error" in json.loads(result.text.splitlines()[-1])
    assert "internal" not in result.text


async def test_profile_does_not_change_display_name(api):
    client, calls, responses = api
    for tone, title in [
        ("Friendly", "Buddy"),
        ("Casual", "Boss"),
        ("Professional", None),
    ]:
        responses.extend(
            [tags("custom"), httpx.Response(200, json={"message": {"content": "OK"}})]
        )
        result = await client.post(
            "/api/chat",
            json={
                "messages": [QUESTION],
                "display_name": "Alex",
                "tone": tone,
            },
        )
        assert result.json()["reply"] == "OK"
        payload = json.loads(calls[-1].content)
        assert payload["stream"] is False
        instructions = payload["messages"][0]["content"]
        assert instructions.endswith('"Alex"')
        if title:
            assert title in instructions
        else:
            assert "Buddy" not in instructions


@pytest.mark.parametrize(
    "invalid", [{"display_name": "a\nb"}, {"display_name": "x" * 81}, {"tone": "other"}]
)
async def test_invalid_preferences_rejected(api, invalid):
    client, calls, _ = api
    result = await client.post("/api/chat", json={"messages": [QUESTION], **invalid})
    assert result.status_code == 422
    assert not calls
