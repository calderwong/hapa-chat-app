# Hapa Chat CLI

```bash
node bin/hapa-chat.js help
node bin/hapa-chat.js rooms
node bin/hapa-chat.js messages global-agents
node bin/hapa-chat.js workers
```

The CLI uses the same local store model as the API and Electron UI. Commands
that create rooms, messages, assets, comments, visits, jobs, or imports write
to the configured local store; use the read-only commands first when auditing.

Key groups:

- Rooms and people: `rooms`, `room-create`, `participants`, `participant-add`.
- Conversation and agents: `messages`, `say`, `visit`, `visit-async`, `jobs`, `workers`.
- Assets and bundles: `assets`, `thread`, `comment`, `export`, `import`, `upload`, `receive`.
- SQLite: `sqlite-status`, `sqlite-export`, `sqlite-import`, `sqlite-migrate`.

Use `--mock` for deterministic agent validation and avoid invoking real Hermes
profiles unless that compute work is intended.
