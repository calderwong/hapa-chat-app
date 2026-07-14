# Hapa Chat API

Default loopback base URL: `http://127.0.0.1:3737`. Start it with
`npm run server`. This is a local trusted-surface server: do not bind or proxy
it to an untrusted network without adding authentication.

## Discovery

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Runtime/store/room count health report. |
| `GET` | `/capabilities` | API/CLI/UI surface disclosure and capability list. |
| `GET` | `/api/state` | Current local chat state. |
| `GET` | `/api/events` | Server-sent room/job events. |

## Primary operations

- `GET` / `POST` `/api/rooms`
- `GET` / `POST` `/api/rooms/:roomId/messages`
- `GET` `/api/worker-pool` and `/api/jobs`
- `GET` `/api/sqlite/status`, `/api/sqlite/query`, and `/api/sqlite/schema`
- `POST` `/api/bundles/import` and room export/import routes

Requests and responses are JSON except CSV mode for the SQLite query export
and the SSE event stream. Mutation failures return JSON errors; agents and
operators should use stable room, participant, message, asset, and job IDs.

## Verification

Run `npm test`; its REST coverage exercises state, messages, assets, visits,
worker jobs, bundles, and SQLite query behavior. Use `GET /health` and
`GET /capabilities` for a live loopback probe.
