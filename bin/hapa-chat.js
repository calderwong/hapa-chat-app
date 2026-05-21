#!/usr/bin/env node
const path = require('node:path');
const { ChatStore } = require('../src/server/store');
const { AgentOrchestrator } = require('../src/server/agents');
const { AgentJobManager } = require('../src/server/jobs');
const { AgentWorkerPool } = require('../src/server/worker-pool');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { exportStateToSqlite, importStateFromSqlite, getSqliteStatus, migrateSqliteToCurrent } = require('../src/server/sqlite');

function usage() {
  console.log(`hapa-chat commands:
  rooms
  room-create <name> [topic]
  participants [roomId]
  participant-add <roomId> <name> [local|agent] [profile]
  participant-remove <roomId> <participantId>
  messages <roomId>
  say <roomId> <message> [--invoke] [--mock]
  visit <roomId> <agentId> <purpose/prompt> [--mock]
  visit-async <roomId> <agentId> <purpose/prompt> [--mock]
  jobs [roomId]
  job <jobId>
  job-cancel <jobId>
  workers
  export <roomId> [bundlePath]
  import <bundlePath> [--duplicate] [--name <roomName>]
  sqlite-export [sqlitePath]
  sqlite-import <sqlitePath>
  sqlite-status [sqlitePath]
  sqlite-migrate [sqlitePath]
  upload <roomId> <filePath>
  receive <roomId> <filePath> <generatedBy>
  assets <roomId>
  thread <assetId>
  comment <assetId> <comment>
  logs [roomId]
`);
}

async function main(argv) {
  const [cmd, ...args] = argv;
  const store = process.env.HAPA_CHAT_STORE === 'sqlite' ? new SQLiteChatStore() : new ChatStore();
  store.bootstrap();
  if (!cmd || cmd === 'help' || cmd === '--help') return usage();
  if (cmd === 'rooms') {
    for (const room of store.getState().rooms) console.log(`${room.id}\t${room.name}\t${room.topic}`);
    return;
  }
  if (cmd === 'room-create') {
    const [name, ...topic] = args;
    const room = store.addRoom({ name, topic: topic.join(' '), participantIds: ['local-user', 'love', 'truth', 'conviction', 'bruce'] });
    console.log(`${room.id}\t${room.name}`);
    return;
  }
  if (cmd === 'participants') {
    const roomId = args[0];
    const state = store.getState();
    const ids = roomId ? state.rooms.find((r) => r.id === roomId)?.participantIds || [] : state.participants.map((p) => p.id);
    for (const p of state.participants.filter((p) => ids.includes(p.id))) console.log(`${p.id}\t${p.name}\t${p.type}${p.profile ? '\tprofile=' + p.profile : ''}`);
    return;
  }
  if (cmd === 'participant-add') {
    const [roomId, name, type = 'local', profile = null] = args;
    const p = store.addParticipant({ type, name, profile, avatar: type === 'agent' ? '🤖' : '👤' });
    store.addParticipantToRoom({ roomId, participantId: p.id });
    console.log(`${p.id}\t${p.name}\tadded to ${roomId}`);
    return;
  }
  if (cmd === 'participant-remove') {
    const [roomId, participantId] = args;
    const room = store.removeParticipantFromRoom({ roomId, participantId });
    console.log(`${participantId}\tremoved from ${room.id}`);
    return;
  }
  if (cmd === 'messages') {
    const roomId = args[0] || 'global-agents';
    const state = store.getState();
    const participants = Object.fromEntries(state.participants.map((p) => [p.id, p]));
    for (const m of store.listRoomMessages(roomId).filter((m) => !m.metadata?.hidden)) console.log(`[${m.createdAt}] ${participants[m.participantId]?.name || m.participantId}: ${m.body}`);
    return;
  }
  if (cmd === 'say') {
    const roomId = args[0] || 'global-agents';
    const invoke = args.includes('--invoke');
    const mock = args.includes('--mock');
    const body = args.slice(1).filter((a) => !a.startsWith('--')).join(' ');
    const message = store.addMessage({ roomId, participantId: 'local-user', body });
    console.log(`local-user: ${message.body}`);
    if (invoke) {
      const orchestrator = new AgentOrchestrator({ store, mock });
      const replies = await orchestrator.invokeRoomAgents({ roomId, triggerMessage: message });
      for (const reply of replies) console.log(`${reply.participantId}: ${reply.body}`);
    }
    return;
  }
  if (cmd === 'visit') {
    const [roomId, agentId, ...words] = args.filter((a) => a !== '--mock');
    const mock = args.includes('--mock');
    const prompt = words.join(' ') || `Visit ${roomId} and leave one useful contribution.`;
    const triggerMessage = store.addMessage({ roomId, participantId: 'local-user', body: prompt, metadata: { visitPrompt: true, hidden: true } });
    const orchestrator = new AgentOrchestrator({ store, mock });
    const [reply] = await orchestrator.invokeRoomAgents({ roomId, triggerMessage, agents: [agentId] });
    const visit = store.addAgentVisit({ roomId, agentId, purpose: prompt, prompt, result: reply.body, metadata: { mock } });
    console.log(`${visit.id}\t${agentId}: ${reply.body}`);
    return;
  }
  if (cmd === 'visit-async') {
    const [roomId, agentId, ...words] = args.filter((a) => a !== '--mock');
    const mock = args.includes('--mock');
    const prompt = words.join(' ') || `Visit ${roomId} and leave one useful contribution.`;
    const orchestrator = new AgentOrchestrator({ store, mock });
    const workerPool = new AgentWorkerPool({ invoke: ({ agentId, signal, payload }) => orchestrator.invokeAgent({ agentId, roomId: payload.roomId, triggerMessage: payload.triggerMessage, signal }) });
    const manager = new AgentJobManager({ store, orchestrator, workerPool });
    const job = manager.queueVisit({ roomId, agentId, purpose: prompt, prompt, autoStart: false });
    await manager.runVisit(job.id);
    const done = store.getAgentJob(job.id);
    console.log(`${done.id}\t${done.status}\t${done.progress}%\t${done.agentId}: ${done.result}`);
    return;
  }
  if (cmd === 'jobs') {
    const roomId = args[0];
    for (const job of store.getState().agentJobs.filter((j) => !roomId || j.roomId === roomId)) console.log(`${job.id}\t${job.roomId}\t${job.agentId}\t${job.status}\t${job.progress}%\t${job.note}`);
    return;
  }
  if (cmd === 'job') {
    const job = store.getAgentJob(args[0]);
    console.log(JSON.stringify(job, null, 2));
    return;
  }
  if (cmd === 'job-cancel') {
    const job = store.updateAgentJob(args[0], { status: 'cancelled', progress: 100, note: 'cancelled by CLI' });
    store.setWorkerStatus(job.agentId, { status: 'idle', jobId: null, note: 'cancelled' });
    console.log(`${job.id}\t${job.status}`);
    return;
  }
  if (cmd === 'workers') {
    const workers = store.getState().workerStatus || {};
    for (const agentId of ['love', 'truth', 'conviction', 'bruce']) {
      const worker = workers[agentId] || { status: 'idle', jobId: null, note: 'ready' };
      console.log(`${agentId}\t${worker.status}\t${worker.jobId || '-'}\t${worker.note || ''}`);
    }
    return;
  }
  if (cmd === 'export') {
    const [roomId, bundlePath] = args;
    if (!roomId) throw new Error('export requires roomId');
    const bundle = store.exportRoomBundle({ roomId, bundlePath: bundlePath || null });
    console.log(bundle.bundlePath);
    return;
  }
  if (cmd === 'import') {
    const [bundlePath] = args;
    if (!bundlePath) throw new Error('import requires bundlePath');
    const duplicate = args.includes('--duplicate');
    const nameIndex = args.indexOf('--name');
    const roomName = nameIndex >= 0 ? args.slice(nameIndex + 1).filter((a) => !a.startsWith('--')).join(' ') : null;
    const imported = store.importRoomBundle({ bundlePath, duplicate, roomName });
    console.log(`${imported.room.id}\t${imported.room.name}\t${imported.assets.length} assets${imported.duplicate ? '\tduplicate' : ''}`);
    return;
  }
  if (cmd === 'sqlite-export') {
    const sqlitePath = args[0] || null;
    const result = exportStateToSqlite({ store, sqlitePath });
    console.log(`${result.sqlitePath}\trooms=${result.counts.rooms}\tmessages=${result.counts.messages}\tassets=${result.counts.assets}`);
    return;
  }
  if (cmd === 'sqlite-import') {
    const sqlitePath = args[0];
    if (!sqlitePath) throw new Error('sqlite-import requires sqlitePath');
    const result = importStateFromSqlite({ store, sqlitePath });
    console.log(`${result.sqlitePath}\trooms=${result.counts.rooms}\tmessages=${result.counts.messages}\tassets=${result.counts.assets}`);
    return;
  }
  if (cmd === 'sqlite-status') {
    const sqlitePath = args[0] || store.sqlitePath;
    if (!sqlitePath) throw new Error('sqlite-status requires sqlitePath unless HAPA_CHAT_STORE=sqlite is set');
    const status = getSqliteStatus({ sqlitePath });
    console.log(`${status.sqlitePath}\texists=${status.exists}\tuser_version=${status.userVersion}\tschema=${status.schemaVersion}\trooms=${status.counts.rooms || 0}\tmessages=${status.counts.messages || 0}\tassets=${status.counts.assets || 0}`);
    return;
  }
  if (cmd === 'sqlite-migrate') {
    const sqlitePath = args[0] || store.sqlitePath;
    if (!sqlitePath) throw new Error('sqlite-migrate requires sqlitePath unless HAPA_CHAT_STORE=sqlite is set');
    const status = migrateSqliteToCurrent({ sqlitePath });
    console.log(`${status.sqlitePath}\tmigrated\tuser_version=${status.userVersion}\tschema=${status.schemaVersion}`);
    return;
  }
  if (cmd === 'upload') {
    const [roomId, filePath] = args;
    if (!roomId || !filePath) throw new Error('upload requires roomId and filePath');
    const asset = store.addAsset({ roomId, uploaderId: 'local-user', originalName: path.basename(filePath), sourcePath: filePath, mimeType: guessMime(filePath) });
    console.log(`${asset.id}\t${asset.originalName}\t${asset.path}`);
    return;
  }
  if (cmd === 'receive') {
    const [roomId, filePath, generatedBy = 'generated'] = args;
    if (!roomId || !filePath) throw new Error('receive requires roomId and filePath');
    const asset = store.addAsset({ roomId, uploaderId: generatedBy, generatedBy, originalName: path.basename(filePath), sourcePath: filePath, mimeType: guessMime(filePath) });
    console.log(`${asset.id}\t${asset.originalName}\tgeneratedBy=${asset.generatedBy}\t${asset.path}`);
    return;
  }
  if (cmd === 'assets') {
    const roomId = args[0] || 'global-agents';
    for (const a of store.getState().assets.filter((asset) => asset.roomId === roomId)) console.log(`${a.id}\t${a.originalName}\t${a.mimeType}\t${a.path}`);
    return;
  }
  if (cmd === 'thread') {
    const thread = store.getAssetThread(args[0]);
    console.log(`${thread.asset.id}\t${thread.asset.originalName}\t${thread.asset.path}`);
    for (const c of thread.comments) console.log(`  [${c.createdAt}] ${c.participantId}: ${c.body}`);
    return;
  }
  if (cmd === 'comment') {
    const [assetId, ...words] = args;
    const comment = store.addAssetComment({ assetId, participantId: 'local-user', body: words.join(' ') });
    console.log(`${comment.id}\t${comment.assetId}\t${comment.body}`);
    return;
  }
  if (cmd === 'logs') {
    const roomId = args[0];
    for (const l of store.getState().agentLogs.filter((log) => !roomId || log.roomId === roomId)) console.log(`[${l.createdAt}] ${l.agentId}${l.targetAgentId ? ' -> ' + l.targetAgentId : ''}: ${l.response}`);
    return;
  }
  usage();
}

function guessMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.png'].includes(ext)) return 'image/png';
  if (['.jpg', '.jpeg'].includes(ext)) return 'image/jpeg';
  if (['.gif'].includes(ext)) return 'image/gif';
  if (['.mp4'].includes(ext)) return 'video/mp4';
  if (['.webm'].includes(ext)) return 'video/webm';
  if (['.md', '.txt'].includes(ext)) return 'text/plain';
  return 'application/octet-stream';
}

main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
