const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_DATA_DIR = path.join(process.env.HOME || process.cwd(), '.hapa-chat-app');

function now() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function safeName(name) {
  return String(name || 'asset').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
}

const DEFAULT_PARTICIPANTS = [
  { id: 'local-user', type: 'local', name: 'Local User', avatar: '👤' },
  { id: 'love', type: 'agent', name: 'Love', profile: 'love', avatar: '💗' },
  { id: 'truth', type: 'agent', name: 'Truth', profile: 'truth', avatar: '🔍' },
  { id: 'conviction', type: 'agent', name: 'Conviction', profile: 'conviction', avatar: '🔥' },
  { id: 'bruce', type: 'agent', name: 'Bruce', profile: 'bruce', avatar: '🥋' }
];

const DEFAULT_ROOMS = [
  {
    id: 'global-agents',
    name: 'Hapa Global Agents',
    topic: 'User + Love + Truth + Conviction + Bruce: opportunity, truth-space, prioritization, and useful compression.',
    participantIds: DEFAULT_PARTICIPANTS.map((p) => p.id),
    createdAt: now()
  }
];

class ChatStore {
  constructor(options = {}) {
    this.dataDir = options.dataDir || process.env.HAPA_CHAT_DATA_DIR || DEFAULT_DATA_DIR;
    this.assetsDir = path.join(this.dataDir, 'assets');
    this.dbPath = path.join(this.dataDir, 'db.json');
    fs.mkdirSync(this.assetsDir, { recursive: true });
  }

  emptyState() {
    return { rooms: [], participants: [], messages: [], assets: [], assetComments: [], agentLogs: [], agentVisits: [], agentJobs: [], workerStatus: {} };
  }

  bootstrap() {
    const state = this.load();
    for (const participant of DEFAULT_PARTICIPANTS) {
      if (!state.participants.some((p) => p.id === participant.id)) state.participants.push({ ...participant });
    }
    for (const room of DEFAULT_ROOMS) {
      if (!state.rooms.some((r) => r.id === room.id)) state.rooms.push({ ...room });
    }
    this.save(state);
    return state;
  }

  load() {
    if (!fs.existsSync(this.dbPath)) return this.emptyState();
    const parsed = JSON.parse(fs.readFileSync(this.dbPath, 'utf8'));
    return { ...this.emptyState(), ...parsed };
  }

  save(state) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(this.dbPath, JSON.stringify(state, null, 2));
  }

  getState() {
    return this.load();
  }

  getRoom(roomId) {
    return this.load().rooms.find((room) => room.id === roomId);
  }

  listRoomMessages(roomId) {
    return this.load().messages.filter((m) => m.roomId === roomId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  addRoom({ name, topic = '', participantIds = ['local-user'] }) {
    const state = this.bootstrap();
    const room = { id: id('room'), name, topic, participantIds: [...new Set(participantIds)], createdAt: now() };
    state.rooms.push(room);
    this.save(state);
    return room;
  }

  addParticipant(participant) {
    const state = this.bootstrap();
    const record = { id: participant.id || id('participant'), type: participant.type || 'local', name: participant.name, profile: participant.profile || null, avatar: participant.avatar || '●' };
    if (!record.name) throw new Error('Participant name is required');
    if (state.participants.some((p) => p.id === record.id)) throw new Error(`Participant already exists: ${record.id}`);
    state.participants.push(record);
    this.save(state);
    return record;
  }

  addParticipantToRoom({ roomId, participantId }) {
    const state = this.bootstrap();
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === participantId)) throw new Error(`Unknown participant: ${participantId}`);
    room.participantIds = [...new Set([...(room.participantIds || []), participantId])];
    this.save(state);
    return room;
  }

  removeParticipantFromRoom({ roomId, participantId }) {
    const state = this.bootstrap();
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) throw new Error(`Unknown room: ${roomId}`);
    room.participantIds = (room.participantIds || []).filter((id) => id !== participantId);
    this.save(state);
    return room;
  }

  addMessage({ roomId, participantId, body, assetIds = [], metadata = {} }) {
    const state = this.bootstrap();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === participantId)) throw new Error(`Unknown participant: ${participantId}`);
    const message = { id: id('msg'), roomId, participantId, body: String(body || ''), assetIds, metadata, createdAt: now() };
    state.messages.push(message);
    this.save(state);
    return message;
  }

  addAsset({ roomId, uploaderId, originalName, mimeType = 'application/octet-stream', buffer, sourcePath = null, generatedBy = null }) {
    const state = this.bootstrap();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    const assetId = id('asset');
    const filename = `${assetId}-${safeName(originalName)}`;
    const storedPath = path.join(this.assetsDir, filename);
    if (buffer) fs.writeFileSync(storedPath, buffer);
    else if (sourcePath) fs.copyFileSync(sourcePath, storedPath);
    else throw new Error('addAsset requires buffer or sourcePath');
    const asset = { id: assetId, roomId, uploaderId, originalName, filename, path: storedPath, url: `/assets/${encodeURIComponent(filename)}`, mimeType, size: fs.statSync(storedPath).size, generatedBy, createdAt: now() };
    state.assets.push(asset);
    this.save(state);
    return asset;
  }

  addAssetComment({ assetId, participantId, body }) {
    const state = this.bootstrap();
    if (!state.assets.some((a) => a.id === assetId)) throw new Error(`Unknown asset: ${assetId}`);
    const comment = { id: id('comment'), assetId, participantId, body: String(body || ''), createdAt: now() };
    state.assetComments.push(comment);
    this.save(state);
    return comment;
  }

  getAssetThread(assetId) {
    const state = this.bootstrap();
    const asset = state.assets.find((a) => a.id === assetId);
    if (!asset) throw new Error(`Unknown asset: ${assetId}`);
    return { asset, comments: state.assetComments.filter((c) => c.assetId === assetId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) };
  }

  addAgentVisit({ roomId, agentId, purpose = '', prompt = '', result = '', metadata = {} }) {
    const state = this.bootstrap();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === agentId)) throw new Error(`Unknown participant: ${agentId}`);
    const visit = { id: id('visit'), roomId, agentId, purpose: String(purpose || ''), prompt: String(prompt || ''), result: String(result || ''), metadata, createdAt: now() };
    state.agentVisits.push(visit);
    this.save(state);
    return visit;
  }

  addAgentLog({ roomId, agentId, targetAgentId = null, prompt, response, metadata = {} }) {
    const state = this.bootstrap();
    const log = { id: id('agentlog'), roomId, agentId, targetAgentId, prompt: String(prompt || ''), response: String(response || ''), metadata, createdAt: now() };
    state.agentLogs.push(log);
    this.save(state);
    return log;
  }

  addAgentJob({ roomId, agentId, kind = 'visit', prompt = '', purpose = '', metadata = {} }) {
    const state = this.bootstrap();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === agentId)) throw new Error(`Unknown participant: ${agentId}`);
    const job = { id: id('job'), roomId, agentId, kind, prompt: String(prompt || ''), purpose: String(purpose || ''), status: 'queued', progress: 0, note: '', result: '', error: '', metadata, createdAt: now(), updatedAt: now(), startedAt: null, completedAt: null };
    state.agentJobs.push(job);
    this.save(state);
    return job;
  }

  updateAgentJob(jobId, patch = {}) {
    const state = this.bootstrap();
    const job = state.agentJobs.find((j) => j.id === jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    Object.assign(job, patch, { updatedAt: now() });
    if (patch.status === 'running' && !job.startedAt) job.startedAt = now();
    if (['completed', 'failed', 'cancelled'].includes(patch.status) && !job.completedAt) job.completedAt = now();
    this.save(state);
    return job;
  }

  getAgentJob(jobId) {
    const job = this.bootstrap().agentJobs.find((j) => j.id === jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    return job;
  }

  setWorkerStatus(agentId, status = {}) {
    const state = this.bootstrap();
    state.workerStatus = state.workerStatus || {};
    state.workerStatus[agentId] = { agentId, status: status.status || 'idle', jobId: status.jobId || null, note: status.note || '', updatedAt: now() };
    this.save(state);
    return state.workerStatus[agentId];
  }

  exportRoomBundle({ roomId, bundlePath = null } = {}) {
    const state = this.bootstrap();
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) throw new Error(`Unknown room: ${roomId}`);
    const roomMessages = state.messages.filter((m) => m.roomId === roomId);
    const roomAssetIds = new Set(state.assets.filter((a) => a.roomId === roomId).map((a) => a.id));
    const roomAssets = state.assets.filter((a) => a.roomId === roomId).map((asset) => ({ ...asset, contentBase64: fs.readFileSync(asset.path).toString('base64') }));
    const bundle = {
      version: 1,
      exportedAt: now(),
      room,
      participants: state.participants.filter((p) => room.participantIds.includes(p.id)),
      messages: roomMessages,
      assets: roomAssets,
      assetComments: state.assetComments.filter((c) => roomAssetIds.has(c.assetId)),
      agentLogs: state.agentLogs.filter((l) => l.roomId === roomId),
      agentVisits: state.agentVisits.filter((v) => v.roomId === roomId),
      agentJobs: state.agentJobs.filter((j) => j.roomId === roomId)
    };
    const outPath = bundlePath || path.join(this.dataDir, 'bundles', `${safeName(roomId)}-${Date.now()}.bundle.json`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2));
    return { ...bundle, bundlePath: outPath };
  }

  importRoomBundle({ bundlePath, bundle = null, duplicate = false, roomName = null } = {}) {
    const source = bundle || JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    const state = this.bootstrap();
    const idMap = new Map();
    const mapId = (oldId, prefix) => {
      if (!duplicate) return oldId;
      if (!oldId) return oldId;
      if (!idMap.has(oldId)) idMap.set(oldId, id(prefix));
      return idMap.get(oldId);
    };
    const replaceIds = (value) => {
      let text = String(value || '');
      for (const [oldId, newId] of idMap.entries()) text = text.split(oldId).join(newId);
      return text;
    };
    const upsert = (collection, records) => {
      for (const record of records || []) {
        const index = state[collection].findIndex((item) => item.id === record.id);
        if (index >= 0) state[collection][index] = { ...state[collection][index], ...record };
        else state[collection].push(record);
      }
    };

    const room = source.room ? { ...source.room } : null;
    if (room && duplicate) {
      room.id = mapId(room.id, 'room');
      room.name = roomName || `${room.name} Copy`;
      room.createdAt = now();
    } else if (roomName && room) {
      room.name = roomName;
    }
    const participants = source.participants || [];
    const sourceAssetIds = new Set((source.assets || []).map((asset) => asset.id));
    for (const assetId of sourceAssetIds) mapId(assetId, 'asset');
    const messages = (source.messages || []).map((message) => ({ ...message, id: mapId(message.id, 'msg'), roomId: room ? room.id : mapId(message.roomId, 'room'), assetIds: (message.assetIds || []).map((assetId) => mapId(assetId, 'asset')) }));
    const assetComments = (source.assetComments || []).map((comment) => ({ ...comment, id: mapId(comment.id, 'comment'), assetId: mapId(comment.assetId, 'asset') }));
    const agentLogs = (source.agentLogs || []).map((log) => ({ ...log, id: mapId(log.id, 'agentlog'), roomId: room ? room.id : mapId(log.roomId, 'room'), prompt: replaceIds(log.prompt), response: replaceIds(log.response) }));
    const agentVisits = (source.agentVisits || []).map((visit) => ({ ...visit, id: mapId(visit.id, 'visit'), roomId: room ? room.id : mapId(visit.roomId, 'room'), prompt: replaceIds(visit.prompt), result: replaceIds(visit.result) }));
    const agentJobs = (source.agentJobs || []).map((job) => ({ ...job, id: mapId(job.id, 'job'), roomId: room ? room.id : mapId(job.roomId, 'room'), prompt: replaceIds(job.prompt), result: replaceIds(job.result), metadata: { ...(job.metadata || {}) } }));

    upsert('participants', participants);
    upsert('rooms', room ? [room] : []);
    upsert('messages', messages);
    const importedAssets = [];
    for (const asset of source.assets || []) {
      const clean = { ...asset };
      const contentBase64 = clean.contentBase64;
      delete clean.contentBase64;
      clean.id = mapId(asset.id, 'asset');
      clean.roomId = room ? room.id : mapId(asset.roomId, 'room');
      const filename = `${clean.id}-${safeName(clean.originalName)}`;
      const storedPath = path.join(this.assetsDir, filename);
      if (contentBase64) fs.writeFileSync(storedPath, Buffer.from(contentBase64, 'base64'));
      clean.filename = filename;
      clean.path = storedPath;
      clean.url = `/assets/${encodeURIComponent(filename)}`;
      const index = state.assets.findIndex((item) => item.id === clean.id);
      if (index >= 0) state.assets[index] = { ...state.assets[index], ...clean };
      else state.assets.push(clean);
      importedAssets.push(clean);
    }
    upsert('assetComments', assetComments);
    upsert('agentLogs', agentLogs);
    upsert('agentVisits', agentVisits);
    upsert('agentJobs', agentJobs);
    this.save(state);
    return { room, assets: importedAssets, importedAt: now(), duplicate, idMap: Object.fromEntries(idMap.entries()) };
  }
}

module.exports = { ChatStore, DEFAULT_DATA_DIR, DEFAULT_PARTICIPANTS, DEFAULT_ROOMS };
