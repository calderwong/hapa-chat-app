# Hapa Chat UI

Launch the Electron operator surface with `npm start`. The UI presents local
rooms, participants, messages, uploaded/generated assets, asset comments,
agent visits, async job/worker status, bundles, and SQLite inspection.

The renderer and API share the same local server/store behavior. The composer
stays pinned while messages scroll independently; job progress and errors are
visible rather than silently inferred. Keep runtime room data, assets,
snapshots, and credentials out of source control.
