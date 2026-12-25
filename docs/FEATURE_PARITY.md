# Chat interfaces

The [HTTP service](../src/server/server.js), [command tool](../bin/hapa-chat.js) and [room UI](../src/renderer/index.html) share store conventions. Use `node bin/hapa-chat.js` before each command. Keep the server on trusted loopback. This edition has no repository-local HTTP sign-in. Use only a disposable room for comparisons and keep histories private.

| Capability | API | CLI | UI | Data source | Auth | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| List rooms | `GET /api/rooms` | `rooms` | Rooms | JSON store or selected SQLite store | Local operator | Compare room IDs using the same store and verify the CLI did not select another data root. | partial |
| Create a room | `POST /api/rooms` | `room-create` | Create Room | Active room store | Trusted local write access | Use a synthetic name. Inspect the returned ID and membership in the list. | partial |
| Inspect work | `GET /api/jobs` | `jobs` | Workers / Jobs | Agent job records | Trusted local access | Compare job IDs and states without invoking agents. Check whether the record is current. | partial |
| Inspect SQLite | `GET /api/sqlite/status` | `sqlite-status FILE` | SQLite status | Selected database | Local filesystem and application access | Compare the active storage mode with the requested database. A file alone does not establish primary mode. | partial |

The [API guide](../docs/API.md) and [CLI guide](../docs/CLI.md) describe inputs. See [UI](../docs/UI.md) for interaction details. Live agent invocation is outside this source check.
