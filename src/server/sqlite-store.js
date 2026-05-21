const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { ChatStore, DEFAULT_PARTICIPANTS, DEFAULT_ROOMS } = require('./store');
const { writeStateToSqlite, SQLITE_SCHEMA_VERSION } = require('./sqlite');

class SQLiteChatStore extends ChatStore {
  constructor(options = {}) {
    super(options);
    this.sqlitePath = options.sqlitePath || process.env.HAPA_CHAT_SQLITE_PATH || path.join(this.dataDir, 'hapa-chat.sqlite');
    fs.mkdirSync(path.dirname(this.sqlitePath), { recursive: true });
  }

  load() {
    if (!fs.existsSync(this.sqlitePath)) return this.emptyState();
    const payload = runSqlite(this.sqlitePath, "select payload from snapshots order by createdAt desc limit 1;").trim();
    if (!payload) return this.emptyState();
    const state = { ...this.emptyState(), ...JSON.parse(payload) };
    fs.mkdirSync(this.assetsDir, { recursive: true });
    for (const asset of state.assets || []) {
      const filename = asset.filename || `${asset.id}-${safeName(asset.originalName)}`;
      const storedPath = path.join(this.assetsDir, filename);
      const contentBase64 = runSqlite(this.sqlitePath, `select contentBase64 from assetBlobs where id=${sqlString(asset.id)} limit 1;`).trim();
      if (contentBase64 && !fs.existsSync(storedPath)) fs.writeFileSync(storedPath, Buffer.from(contentBase64, 'base64'));
      asset.filename = filename;
      asset.path = storedPath;
      asset.url = `/assets/${encodeURIComponent(filename)}`;
      if (fs.existsSync(storedPath)) asset.size = fs.statSync(storedPath).size;
    }
    return state;
  }

  save(state) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.assetsDir, { recursive: true });
    writeStateToSqlite({ state: { ...this.emptyState(), ...state }, sqlitePath: this.sqlitePath, replace: !fs.existsSync(this.sqlitePath) });
  }

  bootstrap() {
    return this.ensureBootstrappedState();
  }

  addRoom({ name, topic = '', participantIds = ['local-user'] }) {
    const state = this.ensureBootstrappedState();
    const room = { id: id('room'), name, topic, participantIds: [...new Set(participantIds)], createdAt: now() };
    state.rooms.push(room);
    this.persistIncremental(state, [upsertSql('rooms', roomRow(room))]);
    return room;
  }

  addParticipant(participant) {
    const state = this.ensureBootstrappedState();
    const record = { id: participant.id || id('participant'), type: participant.type || 'local', name: participant.name, profile: participant.profile || null, avatar: participant.avatar || '●' };
    if (!record.name) throw new Error('Participant name is required');
    if (state.participants.some((p) => p.id === record.id)) throw new Error(`Participant already exists: ${record.id}`);
    state.participants.push(record);
    this.persistIncremental(state, [upsertSql('participants', participantRow(record))]);
    return record;
  }

  addParticipantToRoom({ roomId, participantId }) {
    const state = this.ensureBootstrappedState();
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === participantId)) throw new Error(`Unknown participant: ${participantId}`);
    room.participantIds = [...new Set([...(room.participantIds || []), participantId])];
    this.persistIncremental(state, [upsertSql('rooms', roomRow(room))]);
    return room;
  }

  removeParticipantFromRoom({ roomId, participantId }) {
    const state = this.ensureBootstrappedState();
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) throw new Error(`Unknown room: ${roomId}`);
    room.participantIds = (room.participantIds || []).filter((id) => id !== participantId);
    this.persistIncremental(state, [upsertSql('rooms', roomRow(room))]);
    return room;
  }

  addMessage({ roomId, participantId, body, assetIds = [], metadata = {} }) {
    const state = this.ensureBootstrappedState();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === participantId)) throw new Error(`Unknown participant: ${participantId}`);
    const message = { id: id('msg'), roomId, participantId, body: String(body || ''), assetIds, metadata, createdAt: now() };
    state.messages.push(message);
    this.persistIncremental(state, [upsertSql('messages', messageRow(message))]);
    return message;
  }

  addAsset({ roomId, uploaderId, originalName, mimeType = 'application/octet-stream', buffer, sourcePath = null, generatedBy = null }) {
    const state = this.ensureBootstrappedState();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    const assetId = id('asset');
    const filename = `${assetId}-${safeName(originalName)}`;
    const storedPath = path.join(this.assetsDir, filename);
    if (buffer) fs.writeFileSync(storedPath, buffer);
    else if (sourcePath) fs.copyFileSync(sourcePath, storedPath);
    else throw new Error('addAsset requires buffer or sourcePath');
    const asset = { id: assetId, roomId, uploaderId, originalName, filename, path: storedPath, url: `/assets/${encodeURIComponent(filename)}`, mimeType, size: fs.statSync(storedPath).size, generatedBy, createdAt: now() };
    state.assets.push(asset);
    this.persistIncremental(state, [upsertSql('assets', assetRow(asset)), upsertSql('assetBlobs', assetBlobRow(asset))]);
    return asset;
  }

  addAssetComment({ assetId, participantId, body }) {
    const state = this.ensureBootstrappedState();
    if (!state.assets.some((a) => a.id === assetId)) throw new Error(`Unknown asset: ${assetId}`);
    const comment = { id: id('comment'), assetId, participantId, body: String(body || ''), createdAt: now() };
    state.assetComments.push(comment);
    this.persistIncremental(state, [upsertSql('assetComments', assetCommentRow(comment))]);
    return comment;
  }

  addAgentVisit({ roomId, agentId, purpose = '', prompt = '', result = '', metadata = {} }) {
    const state = this.ensureBootstrappedState();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === agentId)) throw new Error(`Unknown participant: ${agentId}`);
    const visit = { id: id('visit'), roomId, agentId, purpose: String(purpose || ''), prompt: String(prompt || ''), result: String(result || ''), metadata, createdAt: now() };
    state.agentVisits.push(visit);
    this.persistIncremental(state, [upsertSql('agentVisits', agentVisitRow(visit))]);
    return visit;
  }

  addAgentLog({ roomId, agentId, targetAgentId = null, prompt, response, metadata = {} }) {
    const state = this.ensureBootstrappedState();
    const log = { id: id('agentlog'), roomId, agentId, targetAgentId, prompt: String(prompt || ''), response: String(response || ''), metadata, createdAt: now() };
    state.agentLogs.push(log);
    this.persistIncremental(state, [upsertSql('agentLogs', agentLogRow(log))]);
    return log;
  }

  addAgentJob({ roomId, agentId, kind = 'visit', prompt = '', purpose = '', metadata = {} }) {
    const state = this.ensureBootstrappedState();
    if (!state.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room: ${roomId}`);
    if (!state.participants.some((p) => p.id === agentId)) throw new Error(`Unknown participant: ${agentId}`);
    const job = { id: id('job'), roomId, agentId, kind, prompt: String(prompt || ''), purpose: String(purpose || ''), status: 'queued', progress: 0, note: '', result: '', error: '', metadata, createdAt: now(), updatedAt: now(), startedAt: null, completedAt: null };
    state.agentJobs.push(job);
    this.persistIncremental(state, [upsertSql('agentJobs', agentJobRow(job))]);
    return job;
  }

  updateAgentJob(jobId, patch = {}) {
    const state = this.ensureBootstrappedState();
    const job = state.agentJobs.find((j) => j.id === jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    Object.assign(job, patch, { updatedAt: now() });
    if (patch.status === 'running' && !job.startedAt) job.startedAt = now();
    if (['completed', 'failed', 'cancelled'].includes(patch.status) && !job.completedAt) job.completedAt = now();
    this.persistIncremental(state, [upsertSql('agentJobs', agentJobRow(job))]);
    return job;
  }

  setWorkerStatus(agentId, status = {}) {
    const state = this.ensureBootstrappedState();
    state.workerStatus = state.workerStatus || {};
    state.workerStatus[agentId] = { agentId, status: status.status || 'idle', jobId: status.jobId || null, note: status.note || '', updatedAt: now() };
    this.persistIncremental(state, []);
    return state.workerStatus[agentId];
  }

  importRoomBundle({ bundlePath, bundle = null, duplicate = false, roomName = null } = {}) {
    const source = bundle || JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    const state = this.ensureBootstrappedState();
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
    const upsertState = (collection, records) => {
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

    upsertState('participants', participants);
    upsertState('rooms', room ? [room] : []);
    upsertState('messages', messages);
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
      if (fs.existsSync(storedPath)) clean.size = fs.statSync(storedPath).size;
      const index = state.assets.findIndex((item) => item.id === clean.id);
      if (index >= 0) state.assets[index] = { ...state.assets[index], ...clean };
      else state.assets.push(clean);
      importedAssets.push(clean);
    }
    upsertState('assetComments', assetComments);
    upsertState('agentLogs', agentLogs);
    upsertState('agentVisits', agentVisits);
    upsertState('agentJobs', agentJobs);

    const rowSql = [
      ...participants.map((participant) => upsertSql('participants', participantRow(participant))),
      ...(room ? [upsertSql('rooms', roomRow(room))] : []),
      ...messages.map((message) => upsertSql('messages', messageRow(message))),
      ...importedAssets.flatMap((asset) => [upsertSql('assets', assetRow(asset)), upsertSql('assetBlobs', assetBlobRow(asset))]),
      ...assetComments.map((comment) => upsertSql('assetComments', assetCommentRow(comment))),
      ...agentLogs.map((log) => upsertSql('agentLogs', agentLogRow(log))),
      ...agentVisits.map((visit) => upsertSql('agentVisits', agentVisitRow(visit))),
      ...agentJobs.map((job) => upsertSql('agentJobs', agentJobRow(job))),
    ];
    this.persistIncremental(state, rowSql);
    return { room, assets: importedAssets, importedAt: now(), duplicate, idMap: Object.fromEntries(idMap.entries()) };
  }

  ensureBootstrappedState() {
    const state = this.load();
    let changed = false;
    for (const participant of DEFAULT_PARTICIPANTS) {
      if (!state.participants.some((p) => p.id === participant.id)) { state.participants.push({ ...participant }); changed = true; }
    }
    for (const room of DEFAULT_ROOMS) {
      if (!state.rooms.some((r) => r.id === room.id)) { state.rooms.push({ ...room }); changed = true; }
    }
    if (changed || !fs.existsSync(this.sqlitePath)) this.save(state);
    return state;
  }

  persistIncremental(state, rowSql = []) {
    const snapshot = JSON.stringify(buildSnapshot(state));
    const sql = [
      `pragma user_version=${SQLITE_SCHEMA_VERSION};`,
      `insert or replace into appMeta (key, value) values ('schemaName', 'hapa-chat');`,
      `insert or replace into appMeta (key, value) values ('schemaVersion', ${sqlString(String(SQLITE_SCHEMA_VERSION))});`,
      `insert or replace into appMeta (key, value) values ('createdBy', 'hapa-chat-app');`,
      `insert or replace into migrations (version, appliedAt, description) values (${sqlString(String(SQLITE_SCHEMA_VERSION))}, ${sqlString(now())}, 'incremental hot-path schema');`,
      `insert into snapshots (createdAt, payload) values (${sqlString(now())}, ${sqlString(snapshot)});`,
      ...rowSql,
    ].join('\n');
    runSqliteInput(this.sqlitePath, sql);
  }
}

function upsertSql(table, values) {
  return `insert or replace into ${table} values (${values.map(sqlValue).join(',')});`;
}

function roomRow(r) { return [r.id, r.name, r.topic, JSON.stringify(r.participantIds || []), r.createdAt, JSON.stringify(r)]; }
function participantRow(p) { return [p.id, p.type, p.name, p.profile, p.avatar, JSON.stringify(p)]; }
function messageRow(m) { return [m.id, m.roomId, m.participantId, m.body, JSON.stringify(m.assetIds || []), m.createdAt, JSON.stringify(m)]; }
function assetRow(a) { return [a.id, a.roomId, a.uploaderId, a.originalName, a.filename, a.mimeType, a.size || 0, a.generatedBy, a.createdAt, JSON.stringify(a)]; }
function assetCommentRow(c) { return [c.id, c.assetId, c.participantId, c.body, c.createdAt, JSON.stringify(c)]; }
function agentLogRow(l) { return [l.id, l.roomId, l.agentId, l.targetAgentId, l.prompt, l.response, l.createdAt, JSON.stringify(l)]; }
function agentVisitRow(v) { return [v.id, v.roomId, v.agentId, v.purpose, v.prompt, v.result, v.createdAt, JSON.stringify(v)]; }
function agentJobRow(j) { return [j.id, j.roomId, j.agentId, j.kind, j.status, j.progress || 0, j.note, j.createdAt, j.updatedAt, JSON.stringify(j)]; }
function assetBlobRow(a) {
  const contentBase64 = a.path && fs.existsSync(a.path) ? fs.readFileSync(a.path).toString('base64') : '';
  return [a.id, contentBase64];
}

function buildSnapshot(state) {
  const clone = JSON.parse(JSON.stringify(state));
  for (const asset of clone.assets || []) {
    if (asset.path && fs.existsSync(asset.path)) asset.contentBase64 = fs.readFileSync(asset.path).toString('base64');
  }
  return clone;
}

function runSqlite(sqlitePath, sql) {
  const result = spawnSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`sqlite3 failed: ${result.stderr || result.stdout}`);
  return result.stdout || '';
}

function runSqliteInput(sqlitePath, sql) {
  const result = spawnSync('sqlite3', ['-batch', sqlitePath], { input: sql, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`sqlite3 failed: ${result.stderr || result.stdout}`);
  return result.stdout || '';
}

function sqlValue(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return sqlString(value);
}

function sqlString(value) {
  return `'${String(value ?? '').replace(/'/g, "''")}'`;
}

function safeName(name) {
  return String(name || 'asset').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
}

function now() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

module.exports = { SQLiteChatStore };
