const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ChatStore } = require('./store');
const { AgentOrchestrator } = require('./agents');
const { AgentJobManager } = require('./jobs');
const { AgentWorkerPool } = require('./worker-pool');
const { SQLiteChatStore } = require('./sqlite-store');
const { exportStateToSqlite, importStateFromSqlite, getSqliteStatus, querySqlite, sqliteSchema, migrateSqliteToCurrent } = require('./sqlite');

function send(res, status, data, headers = {}) {
  const body = Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2);
  res.writeHead(status, { 'Content-Type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json', ...headers });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        try { resolve(raw.length ? JSON.parse(raw.toString('utf8')) : {}); } catch (err) { reject(err); }
      } else {
        resolve(raw);
      }
    });
    req.on('error', reject);
  });
}

function defaultStore() {
  return process.env.HAPA_CHAT_STORE === 'sqlite' ? new SQLiteChatStore() : new ChatStore();
}

function createServer({ store = defaultStore(), mockAgents = process.env.HAPA_CHAT_MOCK_AGENTS === '1', useWorkerPool = process.env.HAPA_CHAT_WORKER_POOL !== '0' } = {}) {
  store.bootstrap();
  const orchestrator = new AgentOrchestrator({ store, mock: mockAgents });
  const sseClients = new Set();
  const publish = (type, payload) => {
    const packet = `event: ${type}\ndata: ${JSON.stringify({ type, payload, at: new Date().toISOString() })}\n\n`;
    for (const client of sseClients) client.write(packet);
  };
  const workerPool = useWorkerPool ? new AgentWorkerPool({
    invoke: ({ agentId, signal, payload }) => orchestrator.invokeAgent({ agentId, roomId: payload.roomId, triggerMessage: payload.triggerMessage, signal })
  }) : null;
  const jobs = new AgentJobManager({ store, orchestrator, publish, workerPool });
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, app: 'hapa-chat-app', store: store.sqlitePath ? 'sqlite' : 'json', rooms: store.getState().rooms.length, workerPool: Boolean(workerPool) });
      if (req.method === 'GET' && url.pathname === '/capabilities') return send(res, 200, {
        ok: true,
        app: 'hapa-chat-app',
        surfaces: { api: true, cli: true, ui: true },
        capabilities: ['local-chat', 'rooms', 'assets', 'agent-visits', 'worker-pool', 'room-bundles', 'sqlite-query'],
        docs: { api: 'docs/API.md', cli: 'docs/CLI.md', ui: 'docs/UI.md' },
        bind: 'loopback by default'
      });
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        res.write(': connected\n\n');
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, store.getState());
      if (req.method === 'GET' && url.pathname === '/api/jobs') return send(res, 200, store.getState().agentJobs);
      if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'jobs' && parts[2]) return send(res, 200, store.getAgentJob(parts[2]));
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'jobs' && parts[2] && parts[3] === 'cancel') return send(res, 200, jobs.cancel(parts[2]));
      if (req.method === 'GET' && url.pathname === '/api/workers') return send(res, 200, store.getState().workerStatus || {});
      if (req.method === 'GET' && url.pathname === '/api/worker-pool') return send(res, 200, workerPool ? workerPool.getStatus() : {});
      if (req.method === 'GET' && url.pathname === '/api/sqlite/status') {
        const sqlitePath = store.sqlitePath || url.searchParams.get('sqlitePath');
        if (!sqlitePath) return send(res, 200, { sqlite: false, store: 'json' });
        return send(res, 200, getSqliteStatus({ sqlitePath }));
      }
      if (req.method === 'GET' && url.pathname === '/api/sqlite/query') {
        const sqlitePath = store.sqlitePath || url.searchParams.get('sqlitePath');
        if (!sqlitePath) return send(res, 400, { error: 'SQLite query requires SQLite store or sqlitePath' });
        const result = querySqlite({ sqlitePath, table: url.searchParams.get('table') || 'messages', q: url.searchParams.get('q') || '', roomId: url.searchParams.get('roomId') || '', from: url.searchParams.get('from') || '', to: url.searchParams.get('to') || '', limit: url.searchParams.get('limit') || 25, format: url.searchParams.get('format') || 'json' });
        if (url.searchParams.get('format') === 'csv') {
          res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' });
          return res.end(result.csv);
        }
        return send(res, 200, result);
      }
      if (req.method === 'GET' && url.pathname === '/api/sqlite/schema') {
        const sqlitePath = store.sqlitePath || url.searchParams.get('sqlitePath');
        if (!sqlitePath) return send(res, 400, { error: 'SQLite schema requires SQLite store or sqlitePath' });
        return send(res, 200, sqliteSchema({ sqlitePath }));
      }
      if (req.method === 'POST' && url.pathname === '/api/sqlite/migrate') {
        const body = await parseBody(req);
        const sqlitePath = body.sqlitePath || store.sqlitePath;
        const status = migrateSqliteToCurrent({ sqlitePath });
        publish('sqlite.migrated', status);
        return send(res, 200, status);
      }
      if (req.method === 'POST' && url.pathname === '/api/sqlite/export') {
        const body = await parseBody(req);
        const snapshot = exportStateToSqlite({ store, sqlitePath: body.sqlitePath || null });
        publish('sqlite.exported', snapshot);
        return send(res, 201, snapshot);
      }
      if (req.method === 'POST' && url.pathname === '/api/sqlite/import') {
        const body = await parseBody(req);
        const imported = importStateFromSqlite({ store, sqlitePath: body.sqlitePath });
        publish('sqlite.imported', imported);
        return send(res, 201, imported);
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'bundles' && parts[2] === 'import') {
        const imported = store.importRoomBundle(await parseBody(req));
        publish('room.bundle.imported', imported);
        return send(res, 201, imported);
      }
      if (req.method === 'GET' && url.pathname === '/api/rooms') return send(res, 200, store.getState().rooms);
      if (req.method === 'POST' && url.pathname === '/api/rooms') {
        const room = store.addRoom(await parseBody(req));
        publish('room.created', room);
        return send(res, 201, room);
      }
      if (req.method === 'POST' && url.pathname === '/api/participants') {
        const participant = store.addParticipant(await parseBody(req));
        publish('participant.created', participant);
        return send(res, 201, participant);
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'participants') {
        const body = await parseBody(req);
        const room = store.addParticipantToRoom({ roomId: parts[2], participantId: body.participantId });
        publish('room.participants.updated', room);
        return send(res, 201, room);
      }
      if (req.method === 'DELETE' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'participants') {
        const room = store.removeParticipantFromRoom({ roomId: parts[2], participantId: parts[4] });
        publish('room.participants.updated', room);
        return send(res, 200, room);
      }
      if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'messages') return send(res, 200, store.listRoomMessages(parts[2]));
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'export') {
        const body = await parseBody(req);
        const bundle = store.exportRoomBundle({ roomId: parts[2], bundlePath: body.bundlePath || null });
        publish('room.bundle.exported', { roomId: parts[2], bundlePath: bundle.bundlePath });
        return send(res, 201, bundle);
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'messages') {
        const body = await parseBody(req);
        const message = store.addMessage({ roomId: parts[2], participantId: body.participantId || 'local-user', body: body.body, assetIds: body.assetIds || [], metadata: body.metadata || {} });
        let agentReplies = [];
        if (body.invokeAgents) agentReplies = await orchestrator.invokeRoomAgents({ roomId: parts[2], triggerMessage: message, agents: body.agents });
        publish('message.created', { message, agentReplies });
        return send(res, 201, { message, agentReplies });
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'assets') {
        const originalName = decodeURIComponent(req.headers['x-filename'] || 'upload.bin');
        const mimeType = req.headers['content-type'] || 'application/octet-stream';
        const buffer = await parseBody(req);
        const asset = store.addAsset({ roomId: parts[2], uploaderId: req.headers['x-uploader-id'] || 'local-user', originalName, mimeType, buffer });
        publish('asset.created', asset);
        return send(res, 201, asset);
      }
      if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'assets') {
        return send(res, 200, store.getState().assets.filter((a) => a.roomId === parts[2]));
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'generated-assets') {
        const body = await parseBody(req);
        if (!body.sourcePath) return send(res, 400, { error: 'sourcePath is required' });
        const asset = store.addAsset({
          roomId: parts[2],
          uploaderId: body.uploaderId || body.generatedBy || 'local-user',
          originalName: body.originalName || path.basename(body.sourcePath),
          mimeType: body.mimeType || 'application/octet-stream',
          sourcePath: body.sourcePath,
          generatedBy: body.generatedBy || null
        });
        publish('asset.created', asset);
        return send(res, 201, asset);
      }
      if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'assets' && parts[3] === 'thread') {
        return send(res, 200, store.getAssetThread(parts[2]));
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'assets' && parts[3] === 'comments') {
        const body = await parseBody(req);
        const comment = store.addAssetComment({ assetId: parts[2], participantId: body.participantId || 'local-user', body: body.body });
        publish('asset.comment.created', comment);
        return send(res, 201, comment);
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'agents' && parts[5] === 'visit-async') {
        const body = await parseBody(req);
        const agentId = parts[4];
        const prompt = body.prompt || body.purpose || `Visit room ${parts[2]} and provide a useful Hapa Chat observation.`;
        const job = jobs.queueVisit({ roomId: parts[2], agentId, purpose: body.purpose || '', prompt });
        return send(res, 202, { job });
      }
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'agents' && parts[5] === 'visit') {
        const body = await parseBody(req);
        const agentId = parts[4];
        const participant = store.getState().participants.find((p) => p.id === agentId);
        if (!participant) return send(res, 404, { error: `Unknown agent: ${agentId}` });
        const prompt = body.prompt || body.purpose || `Visit room ${parts[2]} and provide a useful Hapa Chat observation.`;
        const triggerMessage = store.addMessage({ roomId: parts[2], participantId: 'local-user', body: prompt, metadata: { visitPrompt: true, hidden: true } });
        const [reply] = await orchestrator.invokeRoomAgents({ roomId: parts[2], triggerMessage, agents: [agentId] });
        const visit = store.addAgentVisit({ roomId: parts[2], agentId, purpose: body.purpose || '', prompt, result: reply.body, metadata: { mock: mockAgents } });
        publish('agent.visit.created', { visit, reply });
        return send(res, 201, { visit, reply });
      }
      if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'agent-logs') {
        const roomId = url.searchParams.get('roomId');
        const logs = store.getState().agentLogs.filter((l) => !roomId || l.roomId === roomId);
        return send(res, 200, logs);
      }
      if (req.method === 'GET' && parts[0] === 'assets') {
        const filename = decodeURIComponent(parts.slice(1).join('/'));
        const asset = store.getState().assets.find((a) => a.filename === filename);
        if (!asset || !fs.existsSync(asset.path)) return send(res, 404, { error: 'Asset not found' });
        return send(res, 200, fs.readFileSync(asset.path), { 'Content-Disposition': `attachment; filename="${asset.originalName}"`, 'Content-Type': asset.mimeType });
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname.startsWith('/src/'))) {
        const publicPath = url.pathname === '/' ? path.join(__dirname, '..', 'renderer', 'index.html') : path.join(__dirname, '..', '..', url.pathname);
        if (!fs.existsSync(publicPath)) return send(res, 404, { error: 'Not found' });
        const ext = path.extname(publicPath);
        const type = ext === '.css' ? 'text/css' : ext === '.js' ? 'text/javascript' : 'text/html';
        res.writeHead(200, { 'Content-Type': type });
        return res.end(fs.readFileSync(publicPath));
      }
      send(res, 404, { error: 'Not found' });
    } catch (err) {
      send(res, 500, { error: err.message, stack: process.env.NODE_ENV === 'test' ? err.stack : undefined });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.HAPA_CHAT_PORT || 3737);
  createServer().listen(port, '127.0.0.1', () => console.log(`Hapa Chat server listening on http://127.0.0.1:${port}`));
}

module.exports = { createServer };
