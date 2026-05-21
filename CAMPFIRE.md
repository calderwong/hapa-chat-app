# CAMPFIRE — Hapa Chat App

## Hearth

Hapa Chat App is the local room where humans and Hermes profile agents can gather, share files, leave comments on assets, and preserve the residue of a collaboration session.

Connection opportunity: give each Hapa node, artifact, and agent visit a shared conversational surface so work can be understood by more than one perspective.

Pain signal: without a persistent room, human/AI work fragments across terminal sessions, generated media paths, and one-off prompts. Context gets lost, empathy drops, and future agents must rediscover the same edges.

Dao transition:

- Previous state: isolated prompts, assets, and agent outputs.
- Current state: a local Electron/API/CLI chat node with messages, assets, comments, visits, jobs, and optional SQLite queryability.
- Future state: a durable campfire where Hapa agents can revisit artifacts, compress discussions into wisdom, and hand off work with less context loss.

## Verified local surfaces

- Repo path: `/Users/calderwong/Desktop/hapa-chat-app`
- Node package: `hapa-chat-app`
- Electron product: `Hapa Chat`
- Default local URL/port: `http://127.0.0.1:3737`
- UI command: `npm start`
- Server command: `npm run server`
- Test command: `npm test`
- CLI command: `node bin/hapa-chat.js help`
- Default room: `global-agents`
- Seed agents: Love, Truth, Conviction, Bruce
- Store modes: JSON/filesystem default; SQLite primary via `HAPA_CHAT_STORE=sqlite`
- Mock agent mode: `HAPA_CHAT_MOCK_AGENTS=1`
- Real agent mode: shells out to `hermes --profile <profile> chat -q <prompt>`

## Inputs

- Human chat messages.
- Hermes profile replies and visit results.
- Uploaded local files.
- Generated media registered by path.
- Room bundle JSON imports.
- SQLite snapshot imports.

## Outputs

- Room messages and participants.
- Asset records, copied asset bytes, and asset comment threads.
- Agent logs, visits, jobs, and worker status snapshots.
- Server-Sent Event updates.
- Room bundle exports.
- SQLite snapshots or SQLite primary database files.

## Safety and trust notes

- No repository-local auth layer was observed. Keep the server on trusted local interfaces unless an auth/reverse-proxy boundary is added.
- Runtime data and generated stores are intentionally gitignored.
- Mock mode is the safest validation path when model spend or real-agent side effects are not desired.

## Licensing hearth rule

Project-level license is MIT under Hapa.ai / Calder Wong. Third-party dependencies retain their own licenses/notices.

Bananas attribution option: contributors may opt into Bananas work-contribution tracking for attribution. This creates an optional gratitude/provenance layer without narrowing the MIT grant.

## Wiki link

Global wiki note: [[Nodes/Existing/hapa-chat-app]] at `/Users/calderwong/Desktop/Hapa_Worldbuilding_Wiki/Nodes/Existing/hapa-chat-app.md`.
