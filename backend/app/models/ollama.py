import json
from collections.abc import AsyncIterator
from contextlib import contextmanager
from dataclasses import dataclass

import httpx


class OllamaError(Exception):
    def __init__(self, detail: str, status: int = 503):
        self.detail = detail
        self.status = status


@contextmanager
def translate_errors():
    try:
        yield
    except httpx.TimeoutException as error:
        raise OllamaError("Ollama timed out. Try a shorter request.", 504) from error
    except httpx.HTTPStatusError as error:
        raise OllamaError(
            "Ollama rejected the request. Check the model and available memory.", 502
        ) from error
    except httpx.RequestError as error:
        raise OllamaError(
            "Cannot reach Ollama. Start the Ollama app and try again."
        ) from error
    except ValueError as error:
        raise OllamaError("Ollama returned invalid JSON.", 502) from error


def checked(data: object) -> dict:
    if not isinstance(data, dict) or "error" in data:
        raise OllamaError("Unexpected response from Ollama.", 502)
    return data


async def request(
    client: httpx.AsyncClient, path: str, payload: dict | None = None
) -> dict:
    with translate_errors():
        response = await client.request(
            "POST" if payload else "GET", path, json=payload
        )
        response.raise_for_status()
        return checked(response.json())


@dataclass(frozen=True)
class LocalModel:
    name: str
    chat: bool


async def installed_models(client: httpx.AsyncClient) -> list[LocalModel]:
    tags = await request(client, "/api/tags")
    models = tags.get("models")
    if not isinstance(models, list):
        raise OllamaError("Ollama returned an invalid model list.", 502)
    local = {}
    for entry in models:
        if not isinstance(entry, dict):
            continue
        name = entry.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        # Ollama can list remote models alongside installed weights.
        if (
            entry.get("remote_host")
            or entry.get("remote_model")
            or "cloud" in name.lower()
        ):
            continue
        capabilities = entry.get("capabilities")
        # Older Ollama versions omit capabilities in /api/tags.
        chat = not isinstance(capabilities, list) or "completion" in capabilities
        local[name] = LocalModel(name, chat)
    return list(local.values())


def default_model(models: list[LocalModel], configured: str) -> str | None:
    available = [model.name for model in models if model.chat]
    if configured in available:
        return configured
    return available[0] if available else None


async def local_model(
    client: httpx.AsyncClient, configured: str, requested: str | None = None
) -> str:
    models = await installed_models(client)
    if requested is not None:
        # Never reroute an explicit prompt if the model disappeared after selection.
        if not any(item.name == requested and item.chat for item in models):
            raise OllamaError(
                "Model unavailable. Reconnect to refresh installed models."
            )
        return requested
    model = default_model(models, configured)
    if model is None:
        raise OllamaError("No local chat models are installed.")
    return model


def chat_payload(model: str, messages: list[dict], stream: bool) -> dict:
    payload = {"model": model, "messages": messages, "stream": stream}
    if model.startswith("gpt-oss:"):
        payload["think"] = "low"
    return payload


async def chat(client: httpx.AsyncClient, model: str, messages: list[dict]) -> str:
    data = await request(client, "/api/chat", chat_payload(model, messages, False))
    message = data.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise OllamaError("Ollama returned an empty reply. Try again.", 502)
    return content.strip()


async def stream_chat(
    client: httpx.AsyncClient, model: str, messages: list[dict]
) -> AsyncIterator[str]:
    payload = chat_payload(model, messages, True)
    has_text = False
    with translate_errors():
        async with client.stream("POST", "/api/chat", json=payload) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                data = checked(json.loads(line))
                message = data.get("message", {})
                if not isinstance(message, dict) or not isinstance(
                    message.get("content", ""), str
                ):
                    raise OllamaError("Invalid chat response from Ollama.", 502)
                # Only forward visible text, including whitespace between tokens.
                text = message.get("content", "")
                if text:
                    has_text = has_text or bool(text.strip())
                    yield text
                if data.get("done") is True:
                    if not has_text:
                        raise OllamaError(
                            "Ollama returned an empty reply. Try again.", 502
                        )
                    return
    raise OllamaError("Ollama stopped before finishing the reply. Try again.", 502)
