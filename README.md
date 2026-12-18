# JARVIS

Sprint 1 provides a Windows chat app backed by a local Ollama model. FastAPI serves the compiled React interface and the API on the same loopback address.

## Run on Windows

1. Open Ollama. Run `ollama list` to check locally installed models.
2. Double-click **Start-Jarvis.cmd** in this folder.
3. Open [JARVIS](http://127.0.0.1:8000) and send a message. Keep the server window open. Press Ctrl+C there to stop it.

On a fresh checkout, install Python 3.14 with the Windows Python launcher, Node.js with npm, and Ollama. Run `py -3.14 -m pip install --user uv`. The launcher installs locked Python and JavaScript dependencies and builds the interface when missing. First setup needs internet access. With the build, dependencies and a local model present, startup and chat work offline.

### General settings

Open [Settings](http://127.0.0.1:8000/#settings) using the gear in the header. Changes are saved automatically in this browser. If local storage is unavailable, changes last for the current tab.

- **Display name** sets your name in the greeting and supplies it to the local model. Leaving it empty hides your name. Under **Personality → Tone**, Professional uses your name alone. Formal, Friendly and Casual allow “Sir”, “Buddy” and “Boss” respectively when appropriate. The model decides when to use them.
- **Send with Enter** is on by default. Shift+Enter adds a line. With the switch off, Enter adds a line and Ctrl+Enter sends. The send arrow works in either mode.
- **Stream replies** shows answer text as it arrives from Ollama. With the switch off, the complete answer appears at once. Changes apply to the next prompt.
- **Theme**, **Accent color** and **Animate the core** apply immediately to chat and Settings. The sphere stays still when the operating system requests reduced motion.

### Local models

JARVIS automatically selects the first local chat model in the order Ollama reports them. You can start typing immediately. To switch, click the model name below the message box. Your draft and conversation stay intact, and the browser remembers your choice across new chats and reloads.

Open the picker again to refresh the list after installing a model through Ollama. Models that Ollama identifies as unable to chat are disabled. **Download more models** is a disabled placeholder.

A saved choice takes priority over an optional `JARVIS_MODEL` default in the root `.env` file. If neither is available, JARVIS falls back to the first local chat model. `JARVIS_NAME` supplies an initial name until you edit it in Settings. Legacy titles Sir, Buddy and Boss in that variable are ignored. See [.env.example](.env.example) for the format. Restart the server after editing the file.

### Session limits

- Messages live in the current browser tab. Refreshing the page or confirming **New chat** clears them. JARVIS has no transcript database.
- The browser sends the last ten exchanges and current question. Ollama's context window may shorten long conversations.
- The backend contacts only `127.0.0.1:11434`, ignores proxy environment variables and rejects cloud-tagged or remote models. Keep both services on loopback. This build has no remote access or user authentication.
- Text replies cannot run applications, read files or execute commands. Settings marked **Preview only** are inactive.

### Troubleshooting

If the UI reports that Ollama is unavailable, check `ollama list`, start Ollama if needed and click **Reconnect**. The first answer can take longer while a model loads. A failed request restores your draft.

If port 8000 is already in use, check whether [JARVIS is running](http://127.0.0.1:8000/api/health) before starting another copy. [Local API documentation](http://127.0.0.1:8000/docs) describes the health check and chat payload.

## Development

Run from the project root in PowerShell. The launcher reuses an existing build. After changing dependencies or UI source, refresh it with these commands and restart the server.

```powershell
py -3.14 -m uv sync --project backend --python 3.14 --locked
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\Start-Jarvis.cmd
```

For frontend hot reload, run `npm.cmd --prefix frontend run dev` in another terminal. Vite proxies `/api` to FastAPI on port 8000.

### Checks

```powershell
py -3.14 -m uv run --project backend --locked python -m pytest backend/tests -q
py -3.14 -m uv run --project backend --locked ruff check backend
npm.cmd --prefix frontend test
```

Browser tests need Chrome and the running app. By default they stub the API. Set `JARVIS_LIVE=1` to also send a short two-turn test to the installed model and check that the chat clears on refresh.

```powershell
$env:JARVIS_LIVE = '1'
npm.cmd --prefix frontend run e2e
Remove-Item Env:JARVIS_LIVE
```
