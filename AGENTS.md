# Hapa Chat App Agent Guide

## Node Role

`hapa-chat-app` is the local Hapa conversation room for humans, Hermes profile agents, files, generated assets, room comments, and durable chat review. It is a user-facing coordination surface, not a public chat service.

## Source Of Truth

- `README.md` defines the app role, API/CLI surfaces, storage modes, and worker-pool behavior.
- `src/` owns the Electron UI, local server/API, renderer, store, SQLite mode, worker pool, and Hermes invocation logic.
- `bin/hapa-chat.js` is the local CLI entrypoint.
- `test/` covers UI/API/store behavior.
- `SECURITY.md` defines publication secret checks.

## Safe Edit Boundaries

- Keep the default runtime local to `127.0.0.1` and do not expose it on an untrusted network without adding authentication.
- Do not commit chat room stores, SQLite snapshots, asset uploads, generated media, private room bundles, Hermes logs, `.env`, or local credentials.
- Preserve room/message/asset/comment/job IDs during import/export and SQLite migrations.
- Use mock agents for deterministic tests; real Hermes profile invocation can spend compute/model calls and should be explicit.
- Treat uploaded files and registered generated media as vault assets unless they are deliberately sanitized fixtures.

## Hapa Connectivity

- Reads human messages, Hermes profile replies, uploaded files, room bundles, and optional SQLite snapshots.
- Produces room state, messages, agent visits/jobs, asset records, comments, worker status, bundles, and queryable SQLite exports.
- Related nodes: `hapa_second_brain`, `hapa-lore-node`, `hapa-agent-registry-node`, `hapa-keys-node`, Hapa wiki, and Overwatch operations.
- Source code and docs belong in Git; chat data and assets belong in `hapa-vault` or private local storage.

## Completion Commit Protocol

- A source or documentation task is not complete until its intended changes are verified and recorded in a focused commit.
- Before committing, inspect the worktree and staged diff, then stage only the files intended for the task.
- Never commit credentials, runtime databases, logs, generated media, build outputs, private payloads, or workstation-specific absolute paths.
- Use a focused commit message, preserve the repository's configured identity, and never rewrite global Git identity settings.
- A commit does not authorize a push, merge, deployment, or other external action; those require the task's explicit authority.
- If required verification fails, the task is not complete: keep the failure visible and report the blocker.

## Verification

```bash
npm test
npm run server
node bin/hapa-chat.js help
```

Use `HAPA_CHAT_MOCK_AGENTS=1` for safe local validation.
