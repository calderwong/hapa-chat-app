# Hapa Chat App

Electron-based local chat room app for local users and Hermes profile agents.

Capabilities through v1.3:
- Multi-room chat with JSON/filesystem storage by default.
- Optional SQLite primary store with normalized query tables, full snapshot payload, and asset blobs.
- SQLite files include `appMeta` schema metadata and `pragma user_version=13` for migration readiness.
- Common SQLite primary operations, including room-bundle import, now use incremental row upserts for rooms, participants, room membership, messages, assets, asset comments, agent logs, agent visits, agent jobs/job updates, and worker status snapshots.
- Read-only SQLite query/search is available in the UI and at `/api/sqlite/query`, with room/date filters plus JSON/CSV export; `/api/sqlite/schema` lists app-owned SQLite tables.
- SQLite primary saves are now non-destructive: app-owned tables refresh in place while external/extension tables in the same SQLite file are preserved.
- SQLite status/migration helpers are available through API and CLI: `/api/sqlite/status`, `/api/sqlite/migrate`, `sqlite-status`, and `sqlite-migrate`.
- Participants can be local humans or Hermes profiles.
- Default room: `global-agents` with Local User, Love, Truth, Conviction, and Bruce.
- Room/member management from UI, API, and CLI.
- Server-Sent Events live updates for messages, rooms, participants, assets, comments, visits, jobs, and imports.
- Drag-and-drop upload in the Electron UI.
- Image/video previews for shared assets.
- File uploads are copied into the app asset store and visible to all room participants.
- Generated image/video assets can be registered by local path via API/CLI.
- Asset comment threads are persisted so agents/users can discuss files.
- REST API, CLI, and Electron UI all use the same local server/store.
- Agent visit protocol via UI/API/CLI.
- Async agent visit jobs with persisted lifecycle, worker status, progress bars, and cancel endpoints.
- Persistent in-process per-agent worker pool for async visits: Love, Truth, Conviction, and Bruce each get a long-lived queue/worker lane.
- Worker pool status is visible in the UI and available at `/api/worker-pool`.
- SQLite status is visible in the UI and available at `/api/sqlite/status`.
- Running real Hermes profile invocations receive AbortSignal cancellation and the spawned child process is terminated on cancel.
- Room bundles can be exported/imported with messages, participants, assets, comments, logs, visits, and jobs.
- Room bundles can also be imported as new duplicate rooms with remapped room/message/asset/comment/log/visit/job IDs.
- Bundle files can be dragged onto the UI dropzone for import.
- SQLite snapshots can still be exported/imported for queryable backup/migration using the system `sqlite3` CLI.
- Bruce/sub-agent compression logs are visible in the UI.
- Agent invocation can run in deterministic mock mode for tests, or spawn Hermes profiles for real local agents.

Run:

```bash
cd /Users/calderwong/Desktop/hapa-chat-app
npm install
npm test
npm start
```

macOS desktop launcher:

```text
/Users/calderwong/Desktop/Hapa Chat.command
```

The launcher defaults to SQLite storage and real Hermes profile agents (`HAPA_CHAT_MOCK_AGENTS=0`). Set `HAPA_CHAT_MOCK_AGENTS=1` only when you want deterministic test/demo responses.

Server only:

```bash
npm run server
```

SQLite primary store mode:

```bash
HAPA_CHAT_STORE=sqlite npm run server
HAPA_CHAT_STORE=sqlite npm start
HAPA_CHAT_STORE=sqlite node bin/hapa-chat.js say global-agents "This writes to hapa-chat.sqlite"
```

Default SQLite primary path:

```text
$HAPA_CHAT_DATA_DIR/hapa-chat.sqlite
```

Override it:

```bash
HAPA_CHAT_STORE=sqlite HAPA_CHAT_SQLITE_PATH=/tmp/hapa-chat-live.sqlite npm run server
```

Worker pool:

```bash
# Enabled by default for async visits in the server.
HAPA_CHAT_MOCK_AGENTS=1 npm run server

# Inspect in-process pool status from the server.
curl http://127.0.0.1:3737/api/worker-pool

# Search normalized SQLite tables from the server.
curl 'http://127.0.0.1:3737/api/sqlite/query?table=messages&q=triage&roomId=global-agents&limit=10'
curl 'http://127.0.0.1:3737/api/sqlite/query?table=messages&q=triage&format=csv'
curl 'http://127.0.0.1:3737/api/sqlite/schema'

# Disable pool and fall back to direct async invocation.
HAPA_CHAT_WORKER_POOL=0 npm run server
```

CLI examples:

```bash
node bin/hapa-chat.js rooms
node bin/hapa-chat.js room-create "Prototype Lab" "Work through a specific Hapa prototype"
node bin/hapa-chat.js participants global-agents
node bin/hapa-chat.js participant-add global-agents "Guest Human"
node bin/hapa-chat.js messages global-agents
node bin/hapa-chat.js say global-agents "What pain point should we triage first?" --invoke --mock
node bin/hapa-chat.js visit global-agents bruce "Compress the room into useful residue" --mock
node bin/hapa-chat.js visit-async global-agents bruce "Compress the room in the worker/job lane" --mock
node bin/hapa-chat.js jobs global-agents
node bin/hapa-chat.js workers
node bin/hapa-chat.js export global-agents
node bin/hapa-chat.js import /path/to/global-agents.bundle.json
node bin/hapa-chat.js import /path/to/global-agents.bundle.json --duplicate --name "Imported Global Agents"
node bin/hapa-chat.js sqlite-export /path/to/hapa-chat.sqlite
node bin/hapa-chat.js sqlite-import /path/to/hapa-chat.sqlite
node bin/hapa-chat.js sqlite-status /path/to/hapa-chat.sqlite
node bin/hapa-chat.js sqlite-migrate /path/to/hapa-chat.sqlite
node bin/hapa-chat.js upload global-agents /path/to/file.png
node bin/hapa-chat.js receive global-agents /path/to/generated-video.mp4 bruce
node bin/hapa-chat.js assets global-agents
node bin/hapa-chat.js thread asset-...
node bin/hapa-chat.js comment asset-... "This is useful because..."
```

SQLite snapshot notes:

```bash
# Export a queryable SQLite snapshot from current store state.
node bin/hapa-chat.js sqlite-export /tmp/hapa-chat.sqlite

# Query it directly.
sqlite3 /tmp/hapa-chat.sqlite 'select id,name from rooms;'
sqlite3 /tmp/hapa-chat.sqlite 'select body from messages order by createdAt desc limit 5;'
sqlite3 /tmp/hapa-chat.sqlite 'pragma user_version;'
sqlite3 /tmp/hapa-chat.sqlite 'select key,value from appMeta order by key;'
node bin/hapa-chat.js sqlite-status /tmp/hapa-chat.sqlite
node bin/hapa-chat.js sqlite-migrate /tmp/hapa-chat.sqlite

# Restore the latest embedded snapshot into the current HAPA_CHAT_DATA_DIR.
HAPA_CHAT_DATA_DIR=/tmp/hapa-restore node bin/hapa-chat.js sqlite-import /tmp/hapa-chat.sqlite
```

The SQLite file includes normalized query tables, a full JSON snapshot payload, `appMeta` metadata, a `migrations` table, and `pragma user_version=13`. Asset bytes are stored in `assetBlobs` and restored into the target data dir on import. In v1.3, SQLite can be used as the live primary store via `HAPA_CHAT_STORE=sqlite`; without that env var, runtime storage remains JSON/filesystem. SQLite primary saves no longer remove/recreate the database file, so custom extension tables are preserved. Common write paths now upsert their individual rows without deleting the corresponding table: `addRoom`, `addParticipant`, `addParticipantToRoom`, `removeParticipantFromRoom`, `addMessage`, `addAsset`, `addAssetComment`, `addAgentLog`, `addAgentVisit`, `addAgentJob`, `updateAgentJob`, `setWorkerStatus`, and `importRoomBundle`. SQLite snapshot import and other full-state rewrites still use the safe in-place table refresh path. `/api/sqlite/query` is read-only and limited to allowlisted app-owned tables; it supports `q`, `roomId`, `from`, `to`, `limit`, and `format=csv`. `/api/sqlite/schema` returns app-owned table/column metadata.

Real Hermes profile invocation:

```bash
node bin/hapa-chat.js say global-agents "Sharpen this idea." --invoke
```

The real mode shells out to:

```bash
hermes --profile <profile> chat -q <prompt>
```

Important worker-pool limitation: v0.7 keeps persistent per-agent queue/worker lanes inside the app process, but the actual Hermes invocation is still a cancellable one-shot `hermes --profile <profile> chat -q <prompt>` child process per task. The pool prevents concurrent same-agent work, tracks queue depth/processed/failed/cancelled counts, and provides a stable place to upgrade to interactive Hermes daemon sessions later.

Use mock mode for fast UI/API/CLI validation without spending model calls:

```bash
HAPA_CHAT_MOCK_AGENTS=1 npm start
```
