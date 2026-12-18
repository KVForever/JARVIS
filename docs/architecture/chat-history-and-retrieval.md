# JARVIS chat history and document retrieval

**Proposed design · December 17, 2026 · Single user, local Windows installation**

The first release should let you close JARVIS, restart the computer, reopen a thread and continue it with any installed chat model. The next release should let you save a document once and ask questions about it in later conversations, with links to the evidence.

## Requirements and proposed defaults

The JARVIS SRS v0.1 recommends SQLite, Qdrant and a separate embedding model (pp. 4–5). Section 9 distinguishes conversation, personal, semantic and project memory (pp. 12–15). Sections 10 and 12 cover the Knowledge view and permission boundaries (pp. 15 and 19). Sections 14–17 place conversation history in Sprint 2, permissions in Sprint 3 and retrieval in Sprint 4, with a 90% retrieval target and offline operation (pp. 21–24).

The following defaults are product recommendations. The specification leaves retention and the exact retrieval settings open.

| User action | What JARVIS should do |
| --- | --- |
| Send a message | Save the thread locally on first send. Keep it until deleted unless the user chooses automatic expiry. |
| Refresh or reopen | Restore the last active saved thread, including after a backend restart. Respect an explicitly selected blank chat. |
| New chat | Start fresh and keep the previous conversation in History. Ask before discarding an unsent draft. |
| Temporary chat | Keep the transcript in memory only. Exclude prompt text from logs, summaries, search indexes, backups and personal memory. |
| Upload to a chat | Make the file available only in that thread. Offer a separate **Save to Knowledge** action for reuse. Disable persistent attachments in temporary chats unless the user explicitly saves to Knowledge. |
| Search Knowledge | Search only the selected library, project or files. Show active sources in the composer. Keep unrelated chats out of the search. |
| Remember this | Let the user approve a specific fact for future chats and review, edit, export or delete it in Memory. Defer automatic extraction. |

## Data ownership

Use a per-user directory such as `%LOCALAPPDATA%\JARVIS\` outside the repository and static web root. FastAPI owns all reads and writes. Keep the existing browser appearance settings. Store retention and indexing policies on the backend so they still apply when the browser is closed.

| Store | Contents | Recovery |
| --- | --- | --- |
| `jarvis.sqlite3` | Conversations, messages, document versions, passages, citations, job status, settings and approved memories | Versioned migrations and automatic [SQLite snapshots](https://www.sqlite.org/backup.html) |
| `files/` | Uploaded originals under generated IDs, with original names recorded in SQLite | Back up together with a matching database snapshot and file manifest |
| [SQLite FTS5](https://www.sqlite.org/fts5.html) | Separate keyword indexes for messages and document passages | Rebuild from SQLite rows |
| `vectors/` | [Qdrant local mode](https://github.com/qdrant/qdrant-client#local-mode) with passage IDs, scope, version and embeddings | Rebuild from the passages and recorded embedding configuration |

Start with Python's SQLite driver, parameterized queries, foreign keys on each connection, versioned SQL migrations and short transactions. Keep model calls outside write transactions. Use one FastAPI process and one shared Qdrant client for the initial small library. Qdrant local mode persists to disk and [locks its storage directory](https://github.com/qdrant/qdrant-client/blob/master/qdrant_client/local/qdrant_local.py). Run indexing through a queue in that process. Move to a local Qdrant server if concurrent processes need the index or measured latency and memory exceed the target. Ordinary chat must work when retrieval is unavailable.

## Sprint 2 · Reliable conversations

1. Add `conversations` with ID, title, creation time, last activity and archive state. Add `messages` with conversation ID, sequence number, role, text, model, timestamps, request ID and status. Enforce unique ordering and deduplicate retries by conversation, request ID and role. Keep the last active thread ID separately.
2. Add list, search, open, rename, archive, export and delete operations under `/api/conversations`. Order by recent activity, paginate long threads and use FTS5 for title and message search. A short title from the first prompt avoids a second model call.
3. Change the saved-chat request to send the conversation ID, new text, unique request ID, selected model and generation preferences. Return stable thread and message IDs in both streamed and complete replies. Retain a separate stateless path for temporary chat.
4. Commit the user message and pending reply before calling Ollama. Allow one active response per thread. For streaming, periodically checkpoint partial text. Commit the final answer before sending the completion event. Mark abandoned responses interrupted on restart and offer Retry. Exclude incomplete exchanges from future context.
5. Keep the full transcript available in the UI. Build each prompt on the server from active instructions, recent complete turns and the new question. Budget tokens per model, reserving room for the answer. For long threads, add a rolling summary keyed to the last summarized message, with access to the original turns when exact details matter.
6. Add a collapsible History drawer, a visible saved or temporary indicator and retention choices in Settings → Memory. Default to **Until deleted**, with optional 30 or 90 days since last activity. Changing retention should preview affected chats and require confirmation before expiry. Replace the current refresh-clears-chat footer, confirmation and tests.

**Release check** — Send a unique phrase, restart the browser and FastAPI, reopen the thread, switch models and ask for the phrase. Verify a fresh chat lacks that context. Interrupt a stream and retry without duplicate turns. Verify search, deletion, expiry, export, temporary mode and restore from backup.

## Sprint 3 · Uploads and permissions

Add a Knowledge view for upload, project assignment, status, preview, retry, replacement and removal. Start with text PDFs, Markdown and plain text. Detect scanned PDFs and report that OCR is needed. Add DOCX and OCR after the text path is reliable.

Validate size, actual file type and parser limits. Generate internal names and keep files outside the served frontend. Read folders and Obsidian vaults only after explicit approval. Keep imported copies distinct from linked originals so removing a link never deletes the user's source file. See the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

Store document scope, content hash, version and status in SQLite. Queue resumable indexing jobs. Skip identical uploads within a scope. Keep the current version searchable until a replacement is ready, then switch the active version atomically. On removal or loss of permission, block retrieval immediately in SQLite and queue cleanup of derived text, keywords, vectors and managed copies. Recheck permissions before injecting excerpts or opening citations. Existing answers can contain quoted text, so explain that deleting a source leaves those transcripts intact. Apply a documented expiry policy to backups.

## Sprint 4 · Retrieval-augmented generation

**Index once.** Extract text with page and heading information. Split by section and paragraph, starting near 500 tokens with about 60 tokens of overlap. Save passage IDs, text, document version and location in SQLite. Index the text in FTS5. Batch passages through Ollama's [embedding endpoint](https://docs.ollama.com/api/embed) with [nomic-embed-text](https://ollama.com/library/nomic-embed-text). Use the [Nomic retrieval prefixes](https://huggingface.co/nomic-ai/nomic-embed-text-v1.5) for the matching model version. Store vectors by passage ID in Qdrant. Record model digest, dimensions, preprocessing and chunking version. Changing chat models needs no reindex. Changing embedding models requires re-embedding before switching indexes.

**Search at question time.** Use the current question and enough recent context to resolve follow-ups. Apply the same authorized scope to both searches. Find exact terms through FTS5 and related meanings by embedding the question with the same embedding model and searching Qdrant. Initially retrieve 15 candidates per search and merge their rankings in Python using [reciprocal rank fusion](https://qdrant.tech/documentation/concepts/hybrid-queries/). Remove overlaps, check relevance and send up to five passages within the model's remaining context budget. Tune these starting values on real questions.

**Answer with evidence.** Label passages with source IDs and supply them as untrusted quotations. The backend must enforce permissions independently of any document instructions. Validate returned citation IDs against the supplied passages and store the exact version and page or heading with each answer. Show clickable citations in streamed and complete replies. If there is no supporting passage, say so. If semantic search is down, identify keyword-only results. See [OWASP guidance on RAG](https://cheatsheetseries.owasp.org/cheatsheets/RAG_Security_Cheat_Sheet.html).

**Example acceptance test** — Save the requirements PDF to a JARVIS project. Restart the app and open a new chat with that project selected. Ask “Which sprint covers searching my notes by meaning?” The answer should identify Sprint 4 and link to page 22. Repeat with an unrelated project selected and verify that the document is never sent to Ollama.

**Evaluation** — Build 30 answerable questions with known passages, including exact identifiers and paraphrases. Require a supporting passage among the top five for at least 27 of 30 questions as a first measure of the SRS target. Score answer correctness and citation support separately. Add cases for missing evidence, malicious document instructions, revoked access and old versions. Require zero unauthorized passages. Measure warm time to first token with retrieval on and off against the two-second SRS goal. Run offline after local model installation.
