# Hapa Chat App

<!-- HAPA_ECOSYSTEM_CONTEXT_START -->
## Hapa ecosystem context

Unless this repository explicitly declares a narrower, evidence-backed maturity for a particular capability, treat its Hapa-facing work as **First Pass / Prototype Stage**. Interfaces and workflows may change. There is no general promise of stability, compatibility, uptime, production support, or fitness for a particular use. A label such as **Core** describes current ecosystem importance, not production readiness; a declared release, verified state, MVP, scaffold, or archive status applies only to the named surface and supporting evidence.

Use Hapa as an artist kit. Apps and nodes are work surfaces or specialized paints; Cards and Decks are reusable swatches, recipes, constraints, and remembered techniques; agents are paintbrushes that apply and combine them; Hapa protocols keep the canvas attributable, bounded, and reversible. Start from the closest existing app, Card, agent pattern, or protocol as a **jump-off point**, adapt that pre-existing wisdom to the new problem, verify the result, and preserve source ownership, custody, licenses, attribution, and lineage.

Calder welcomes **for-profit and nonprofit teams and organizations** to suggest a clearly attributed ecosystem presence, service integration, public-interest pilot, connector, Card/Deck, agent route, or future decentralized-commerce experiment. This is an open invitation to explore, not a promise of partnership, acceptance, compatibility, decentralization, funding, commerce capability, or commercial outcome. Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_CONTEXT_END -->

Electron-based local chat room app for local users and Hermes profile agents.

**If you started here:** This is a conversation/coordination surface. For the full node ecosystem map, quickstart, architecture overview, glossary, and how chat fits the broader operator/fleet/wiki picture, visit the **Hapa front door**:

- `$HAPA_DESKTOP_ROOT/hapa/README.md`
- `docs/NEW_AGENT_QUICKSTART.md`
- `docs/ECOSYSTEM_ARCHITECTURE.md` + `docs/GLOSSARY.md`

[Interface coverage and verification](docs/FEATURE_PARITY.md)

See the [API](docs/API.md), [CLI](docs/CLI.md), and [desktop UI](docs/UI.md) guides.

## Role in Hapa

`hapa-chat-app` is the local conversation and coordination room for the Hapa node ecosystem. It gives humans and Hermes profile agents such as Love, Truth, Conviction, and Bruce a shared place to exchange messages, upload files, leave asset comments, run agent visits, and preserve room state for later review.

Verified from this repository:

- Node package name: `hapa-chat-app`.
- Product/display name: `Hapa Chat`.
- Runtime shape: Electron UI, local HTTP server/API, and CLI all backed by the same server/store modules.
- Default local surface: `http://127.0.0.1:3737` unless `HAPA_CHAT_PORT` overrides it.
- Default room seed: `global-agents` with Local User, Love, Truth, Conviction, Bruce.
- Local persistence: JSON/filesystem by default; optional SQLite primary store via `HAPA_CHAT_STORE=sqlite`.
- Real Hermes profile invocation shells out to `hermes --profile <profile> chat -q <prompt>`; mock mode is available for tests and demos.

Inferred ecosystem role: this node is a bridge between Communication, Memory, and Relationship daos. It turns fragmented human/agent prompts, files, generated assets, and review comments into a shared local room so connection work has context instead of disappearing between tool calls.

Global wiki note: [[Nodes/Existing/hapa-chat-app]] in `${HAPA_SYSTEM_ROOT}/canon/wiki/hapa-worldbuilding-wiki/SOURCE`.

## Capabilities through v1.4

- Multi-room chat with JSON/filesystem storage by default.
- Optional SQLite primary store with normalized query tables, full snapshot payload, and asset blobs.
- SQLite files include `appMeta` schema metadata and `pragma user_version=13` for migration readiness.
- Common SQLite primary operations use incremental row upserts for rooms, participants, room membership, messages, assets, asset comments, agent logs, agent visits, agent jobs/job updates, and worker status snapshots.
- Read-only SQLite query/search is available in the UI and at `/api/sqlite/query`, with room/date filters plus JSON/CSV export; `/api/sqlite/schema` lists app-owned SQLite tables.
- SQLite primary saves are non-destructive for external/extension tables in the same SQLite file.
- SQLite status/migration helpers are available through API and CLI: `/api/sqlite/status`, `/api/sqlite/migrate`, `sqlite-status`, and `sqlite-migrate`.
- Participants can be local humans or Hermes profiles.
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
- Running real Hermes profile invocations receive AbortSignal cancellation and the spawned child process is terminated on cancel.
- Room bundles can be exported/imported with messages, participants, assets, comments, logs, visits, and jobs.
- Room bundles can also be imported as new duplicate rooms with remapped room/message/asset/comment/log/visit/job IDs.
- Bundle files can be dragged onto the UI dropzone for import.
- SQLite snapshots can still be exported/imported for queryable backup/migration using the system `sqlite3` CLI.
- Bruce/sub-agent compression logs are visible in the UI.
- Agent invocation can run in deterministic mock mode for tests, or spawn Hermes profiles for real local agents.
- v1.4 UI test coverage verifies that the chat composer stays pinned at the bottom while messages scroll independently.

## Install and run

```bash
cd ${HAPA_NODE_ROOT}
npm install
npm test
npm start
```

macOS desktop launcher:

```text
${HAPA_DESKTOP_ROOT}/Hapa Chat.command
```

The launcher defaults to SQLite storage and real Hermes profile agents (`HAPA_CHAT_MOCK_AGENTS=0`). Set `HAPA_CHAT_MOCK_AGENTS=1` only when you want deterministic test/demo responses.

Server only:

```bash
npm run server
```

CLI entrypoint:

```bash
node bin/hapa-chat.js help
```

## Data inputs and outputs

Inputs:

- Human messages entered through the Electron UI, REST API, or CLI.
- Hermes profile agent replies, either mock or real profile invocations.
- Uploaded files/assets copied into the local asset store.
- Generated media registered from local paths through API/CLI.
- Room bundle JSON files and SQLite snapshots for import.

Outputs:

- Room state, participants, messages, visits, logs, jobs, worker status, assets, asset comments, and import/export records.
- SSE events on `/api/events` for live UI updates.
- Room bundle JSON exports.
- SQLite exports/snapshots and optional SQLite primary store files.
- Local HTTP asset downloads under `/assets/...`.

Default local data location is controlled by the store implementation and `HAPA_CHAT_DATA_DIR`. Runtime databases and asset directories are intentionally ignored by git.

## Ports, auth, and environment

- Default bind: `127.0.0.1` for both Electron and the standalone server.
- Default port: `3737`.
- Auth: no repository-local authentication layer was observed; treat the server as a local trusted-surface tool and do not expose it to untrusted networks without adding an auth/reverse-proxy boundary.
- `HAPA_CHAT_PORT`: override server port.
- `HAPA_CHAT_STORE=sqlite`: use SQLite as primary store.
- `HAPA_CHAT_SQLITE_PATH`: override SQLite primary path.
- `HAPA_CHAT_DATA_DIR`: override local data directory.
- `HAPA_CHAT_MOCK_AGENTS=1`: deterministic mock agent replies for tests/demos.
- `HAPA_CHAT_WORKER_POOL=0`: disable worker pool and fall back to direct async invocation.

## SQLite primary store mode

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

## Worker pool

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

Important worker-pool limitation: the repository currently keeps persistent per-agent queue/worker lanes inside the app process, but the actual Hermes invocation is still a cancellable one-shot `hermes --profile <profile> chat -q <prompt>` child process per task. The pool prevents concurrent same-agent work, tracks queue depth/processed/failed/cancelled counts, and provides a stable place to upgrade to interactive Hermes daemon sessions later.

## CLI examples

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

## SQLite snapshot notes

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

The SQLite file includes normalized query tables, a full JSON snapshot payload, `appMeta` metadata, a `migrations` table, and `pragma user_version=13`. Asset bytes are stored in `assetBlobs` and restored into the target data dir on import. SQLite can be used as the live primary store via `HAPA_CHAT_STORE=sqlite`; without that env var, runtime storage remains JSON/filesystem. SQLite primary saves no longer remove/recreate the database file, so custom extension tables are preserved. Common write paths upsert their individual rows without deleting the corresponding table: `addRoom`, `addParticipant`, `addParticipantToRoom`, `removeParticipantFromRoom`, `addMessage`, `addAsset`, `addAssetComment`, `addAgentLog`, `addAgentVisit`, `addAgentJob`, `updateAgentJob`, `setWorkerStatus`, and `importRoomBundle`. SQLite snapshot import and other full-state rewrites still use the safe in-place table refresh path. `/api/sqlite/query` is read-only and limited to allowlisted app-owned tables; it supports `q`, `roomId`, `from`, `to`, `limit`, and `format=csv`. `/api/sqlite/schema` returns app-owned table/column metadata.

## Real Hermes profile invocation

```bash
node bin/hapa-chat.js say global-agents "Sharpen this idea." --invoke
```

The real mode shells out to:

```bash
hermes --profile <profile> chat -q <prompt>
```

Use mock mode for fast UI/API/CLI validation without spending model calls:

```bash
HAPA_CHAT_MOCK_AGENTS=1 npm start
```

## Licensing and contribution attribution

Project-level license: MIT under Hapa.ai / Calder Wong. See `LICENSE`.

Third-party dependencies keep their own licenses and notices. This repository currently depends on Electron as a development dependency through npm; review dependency metadata and bundled notices before redistribution.

Bananas attribution option: contributors may opt into Bananas work-contribution tracking for attribution. Bananas tracking is optional, additive, and does not replace the MIT license grant; it is a provenance and gratitude/credit scaffold for recording who helped move the node forward.

<!-- HAPA-README-SCREENSHOT-2026-05-22 -->

## Screenshot

![hapa-chat-app UI screenshot](docs/assets/screenshots/readme-hapa-chat-app.png)

Hapa Chat renderer room, asset, participant, and SQLite panels.


<!-- HAPA-README-QUALITY-PASS-2026-05-22 -->

## Hapa ecosystem diagram

<p>
  <img src="docs/assets/hapa-ecosystem-context/overview.jpg" alt="Hapa ecosystem context visual showing modular nodes, human and AI-agent interfaces, Hapa Cards, avatar-agents, Second Brain, and wiki enrichment loop" width="100%">
</p>

### Shared ecosystem pattern

Hapa is built as a constellation of modular nodes. Each node owns a focused capability, but participates in a shared protocol for provenance, handoff, cards, memory, and operations.

Every node is designed for both human operators and AI agents. The target contract is three surfaces: a UI for direct human review/control, an API for node-to-node and agent calls, and a CLI for scripted runs, audits, and handoffs. Individual repos may be at different maturity levels, but the public contract is that humans and agents can inspect, operate, and verify the node.

Hapa nodes power AI agents and avatar-agents that build new nodes and enhance existing ones. As work moves through the ecosystem, it is mined for utility, wisdom, and repeatable logic, then distilled into Hapa Cards: portable packets of skills, context, memories, and operational patterns.

Humans and AIs use Hapa Cards to discuss, ideate, prototype, and deploy increasingly complex workflows through a playable, card-collecting mechanic. Collaboration history, skills, work artifacts, and canonical decisions are stored in [hapa-second-brain](https://github.com/calderwong/hapa-second-brain), enriched into [Hapa Worldbuilding Wiki](https://github.com/calderwong/hapa-worldbuilding-wiki) entries, and converted back into cards. Avatar-agents can also be combined or specialized into purpose-built identities with their own storage, lore, canon, card decks, skills, and protocols.

### Purpose

Local Electron chat workspace for Hapa rooms, participants, assets, agent visits, worker jobs, and SQLite-backed conversation inspection.

### Current status

- Status: **active chat/workroom prototype**.
- Local source root: `${HAPA_NODE_ROOT}`.
- This README is intended to be useful to both human operators and future agents: it should explain what the node is for, what it consumes, what it emits, how it connects to other Hapa nodes, and what should stay out of git.

### Inputs

- Room messages, participants, asset uploads, import bundles, agent visit/invocation requests

### Outputs

- Room/message records, asset threads, worker/job logs, SQLite exports, and agent visit traces

### Interfaces

- Electron renderer
- SQLite persistence/query panel
- Local worker/job controls

### Related Hapa nodes

- [Hapa AG / Dev Proto](https://github.com/calderwong/hapa-dev-proto-private) — Primary local-first app; many nodes feed it cards, assets, chat, debug, or projection data.
- [Hapa Worldbuilding Wiki](https://github.com/calderwong/hapa-worldbuilding-wiki) — Canonical Markdown graph for lore, nodes, names, cards, systems, and provenance.
- [Overwatch](https://github.com/calderwong/overwatch) — Operations map: inventory, source index, task inbox, protocols, and runbooks.
- [Hapa Telemetry Node](https://github.com/calderwong/hapa-telemetry-node) — Discovery/monitoring hub for node health, capabilities, launchers, and relationships.
- [Hapa Keys Node](https://github.com/calderwong/hapa-keys-node) — Local key vault used by authenticated nodes and tools.
- [Hapa Lore Node](https://github.com/calderwong/hapa-lore-node) — Chronicle/canon service for daily progress, lore, and searchable wisdom.
- [Hapa Anvil Node](https://github.com/calderwong/hapa-anvil-node) — Card standardization/evaluation/forge node for turning raw card ideas into usable artifacts.
- [Hapa Janus World Node](https://github.com/calderwong/hapa-janus-world-node) — World-state truth kernel and event tape for Janus/desktop simulation work.
- [Hapa MLX Station](https://github.com/calderwong/hapa-mlx-station) — Apple Silicon media-generation station that produces visual/audio assets for cards, wiki, and production runs.
- [Hapa Lance Node](https://github.com/calderwong/hapa-lance-node) — Local indexing/projection layer for cards, wiki chunks, embeddings, and multimodal records.

### Operating contract

- Treat generated media, local databases, model weights, dependency folders, build outputs, app bundles, and secrets as runtime artifacts unless this README explicitly says otherwise.
- Prefer loopback/local operation first; expose network services only with explicit auth and operator intent.
- When this node produces artifacts for another node, record enough provenance for the receiving node or wiki page to recover the source path, command, prompt, or API request.
- Keep `README.md`, `LICENSE`, `NOTICE.md` where applicable, and repo-local screenshots current as the node evolves.

<!-- HAPA_NODE_ATLAS_DEMO:START -->
## See It In Action

<a href="https://calderwong.github.io/hapa-node-atlas/">
  <img src="https://calderwong.github.io/hapa-node-atlas/assets/atalas-hero-loop-poster.jpg" alt="Hapa Node Atlas live demo" width="360">
</a>

[Open the Hapa Node Atlas demo](https://calderwong.github.io/hapa-node-atlas/)
<!-- HAPA_NODE_ATLAS_DEMO:END -->
