# Hapa Chat App Agent Guide

<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_START -->
## Ecosystem stage and claim discipline

- Treat this repository's Hapa-facing work as **First Pass / Prototype Stage** unless the owning docs explicitly declare a narrower, evidence-backed maturity for the capability in scope. Never imply a general stability, compatibility, availability, support, or production-readiness guarantee.
- `Core` means important to current ecosystem operation, not production-ready. Preserve explicit local states such as released, verified, MVP, scaffold, deprecated, or archive/reference, and keep each claim bounded to its evidence.
- Use Hapa as an artist kit: apps/nodes are work surfaces or specialized paints, Cards/Decks are reusable swatches and recipes, agents are paintbrushes, and protocols keep the canvas attributable and reversible. Begin from the nearest existing app, Card, agent pattern, or protocol as a jump-off point; inspect it, adapt it, verify it, and write useful evidence back.
- Preserve origin ownership, custody, authority, privacy, licenses, upstream attribution, and lineage. Hapa presence or integration never transfers upstream ownership.
- The open invite to for-profit and nonprofit teams is exploratory. Do not imply partnership, endorsement, acceptance, compatibility, decentralization, funding, nonprofit status, commerce capability, or commercial terms without separate evidence and explicit human approval.
- Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_END -->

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
- Push what you commit, at once. Code and documentation always sync to this repository's home on GitHub, public or private, and nobody asks Calder about it. Data that a running copy made follows `.hapa/sync.json`; without a rule it stays. Keys never go. Never force. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
- If required verification fails, the task is not complete: keep the failure visible and report the blocker.

## Verification

```bash
npm test
npm run server
node bin/hapa-chat.js help
```

Use `HAPA_CHAT_MOCK_AGENTS=1` for safe local validation.


## New Application Build Gate

Whenever an agent picks up, resumes, or receives a handoff for a new application build task, it MUST complete this gate before implementation:

1. Re-read `$HAPA_FRONT_DOOR_ROOT/docs/HAPA_PROTOCOL_STANDARDS.md` on every pickup, resume, or handoff; a prior task review does not carry forward.
2. Confirm the intended app root and repository boundary. Every new standalone app MUST be initialized as its own Git repository before implementation files are created. If the app intentionally belongs in a monorepo, verify that the app path is tracked by that repository before implementation; do not create an accidental nested repository.
3. Inspect `git status --short --branch`, then establish or update the app README and `AGENTS.md` so Hapa standards remain visible inside the repository.
4. Record the standards review and verified repository root in the task, handoff, session note, or append-only board evidence.
