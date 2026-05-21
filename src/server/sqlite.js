const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SQLITE_SCHEMA_VERSION = 13;

function exportStateToSqlite({ store, sqlitePath = null, state = null } = {}) {
  if (!store && !state) throw new Error('exportStateToSqlite requires store or state');
  const currentState = state || store.getState();
  const outPath = sqlitePath || path.join(store.dataDir, 'snapshots', `hapa-chat-${Date.now()}.sqlite`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (fs.existsSync(outPath)) fs.rmSync(outPath);
  writeStateToSqlite({ state: currentState, sqlitePath: outPath });
  return { sqlitePath: outPath, counts: countsForState(currentState) };
}

function writeStateToSqlite({ state, sqlitePath, replace = true }) {
  if (replace && fs.existsSync(sqlitePath)) fs.rmSync(sqlitePath);
  const snapshot = buildSnapshot(state);
  const sql = [
    `pragma user_version=${SQLITE_SCHEMA_VERSION};`,
    schemaSql(),
    refreshCoreTablesSql(),
    appMetaSql(),
    insertSnapshotSql(snapshot),
    ...insertCollectionSql('rooms', state.rooms, roomRow),
    ...insertCollectionSql('participants', state.participants, participantRow),
    ...insertCollectionSql('messages', state.messages, messageRow),
    ...insertCollectionSql('assets', state.assets, assetRow),
    ...insertCollectionSql('assetComments', state.assetComments, assetCommentRow),
    ...insertCollectionSql('agentLogs', state.agentLogs, agentLogRow),
    ...insertCollectionSql('agentVisits', state.agentVisits, agentVisitRow),
    ...insertCollectionSql('agentJobs', state.agentJobs, agentJobRow),
    ...insertCollectionSql('assetBlobs', state.assets, assetBlobRow),
  ].join('\n');
  runSqlite(sqlitePath, sql);
  return { sqlitePath, counts: countsForState(state) };
}

function importStateFromSqlite({ store, sqlitePath } = {}) {
  if (!store) throw new Error('importStateFromSqlite requires store');
  if (!sqlitePath) throw new Error('importStateFromSqlite requires sqlitePath');
  const payload = runSqlite(sqlitePath, "select payload from snapshots order by createdAt desc limit 1;", { stdout: true });
  if (!payload.trim()) throw new Error(`No snapshot payload found in ${sqlitePath}`);
  const state = JSON.parse(payload);
  const imported = { ...store.emptyState(), ...state };
  fs.mkdirSync(store.assetsDir, { recursive: true });
  for (const asset of imported.assets || []) {
    const contentBase64 = runSqlite(sqlitePath, `select contentBase64 from assetBlobs where id=${sqlString(asset.id)} limit 1;`, { stdout: true }).trim();
    const filename = asset.filename || `${asset.id}-${safeName(asset.originalName)}`;
    const storedPath = path.join(store.assetsDir, filename);
    if (contentBase64) fs.writeFileSync(storedPath, Buffer.from(contentBase64, 'base64'));
    asset.filename = filename;
    asset.path = storedPath;
    asset.url = `/assets/${encodeURIComponent(filename)}`;
    if (fs.existsSync(storedPath)) asset.size = fs.statSync(storedPath).size;
  }
  store.save(imported);
  return { sqlitePath, counts: countsForState(imported) };
}

function buildSnapshot(state) {
  const clone = JSON.parse(JSON.stringify(state));
  for (const asset of clone.assets || []) {
    if (asset.path && fs.existsSync(asset.path)) asset.contentBase64 = fs.readFileSync(asset.path).toString('base64');
  }
  return clone;
}

function schemaSql() {
  return `
create table if not exists appMeta (key text primary key, value text not null);
create table if not exists migrations (version text primary key, appliedAt text not null, description text not null);
create table if not exists snapshots (id integer primary key, createdAt text not null, payload text not null);
create table if not exists rooms (id text primary key, name text, topic text, participantIds text, createdAt text, payload text not null);
create table if not exists participants (id text primary key, type text, name text, profile text, avatar text, payload text not null);
create table if not exists messages (id text primary key, roomId text, participantId text, body text, assetIds text, createdAt text, payload text not null);
create table if not exists assets (id text primary key, roomId text, uploaderId text, originalName text, filename text, mimeType text, size integer, generatedBy text, createdAt text, payload text not null);
create table if not exists assetComments (id text primary key, assetId text, participantId text, body text, createdAt text, payload text not null);
create table if not exists agentLogs (id text primary key, roomId text, agentId text, targetAgentId text, prompt text, response text, createdAt text, payload text not null);
create table if not exists agentVisits (id text primary key, roomId text, agentId text, purpose text, prompt text, result text, createdAt text, payload text not null);
create table if not exists agentJobs (id text primary key, roomId text, agentId text, kind text, status text, progress integer, note text, createdAt text, updatedAt text, payload text not null);
create table if not exists assetBlobs (id text primary key, contentBase64 text not null);
create index if not exists idx_messages_room on messages(roomId);
create index if not exists idx_assets_room on assets(roomId);
create index if not exists idx_asset_comments_asset on assetComments(assetId);
create index if not exists idx_agent_logs_room on agentLogs(roomId);
create index if not exists idx_agent_jobs_room on agentJobs(roomId);
`;
}

function refreshCoreTablesSql() {
  return [
    'delete from snapshots;',
    'delete from rooms;',
    'delete from participants;',
    'delete from messages;',
    'delete from assets;',
    'delete from assetComments;',
    'delete from agentLogs;',
    'delete from agentVisits;',
    'delete from agentJobs;',
    'delete from assetBlobs;',
  ].join('\n');
}

function appMetaSql() {
  return [
    ['schemaName', 'hapa-chat'],
    ['schemaVersion', String(SQLITE_SCHEMA_VERSION)],
    ['createdBy', 'hapa-chat-app'],
  ].map(([key, value]) => `insert or replace into appMeta (key, value) values (${sqlString(key)}, ${sqlString(value)});`).join('\n') + `\ninsert or replace into migrations (version, appliedAt, description) values (${sqlString(String(SQLITE_SCHEMA_VERSION))}, ${sqlString(new Date().toISOString())}, ${sqlString('baseline current schema')});`;
}

function insertSnapshotSql(snapshot) {
  return `insert into snapshots (createdAt, payload) values (${sqlString(new Date().toISOString())}, ${sqlString(JSON.stringify(snapshot))});`;
}

function insertCollectionSql(table, records, rowFn) {
  return (records || []).map((record) => `insert into ${table} values (${rowFn(record).map(sqlValue).join(',')});`);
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

function countsForState(state) {
  return {
    rooms: (state.rooms || []).length,
    participants: (state.participants || []).length,
    messages: (state.messages || []).length,
    assets: (state.assets || []).length,
    assetComments: (state.assetComments || []).length,
    agentLogs: (state.agentLogs || []).length,
    agentVisits: (state.agentVisits || []).length,
    agentJobs: (state.agentJobs || []).length,
  };
}

function getSqliteStatus({ sqlitePath } = {}) {
  if (!sqlitePath) throw new Error('getSqliteStatus requires sqlitePath');
  if (!fs.existsSync(sqlitePath)) return { sqlitePath, exists: false, schemaVersion: 0, userVersion: 0, meta: {}, counts: {} };
  const userVersion = Number(runSqlite(sqlitePath, 'pragma user_version;', { stdout: true }).trim() || '0');
  const meta = {};
  if (tableExists(sqlitePath, 'appMeta')) {
    const lines = runSqlite(sqlitePath, "select key || char(9) || value from appMeta order by key;", { stdout: true }).trim().split('\n').filter(Boolean);
    for (const line of lines) {
      const [key, ...rest] = line.split('\t');
      meta[key] = rest.join('\t');
    }
  }
  const counts = {};
  for (const table of ['rooms', 'participants', 'messages', 'assets', 'assetComments', 'agentLogs', 'agentVisits', 'agentJobs', 'snapshots', 'migrations']) {
    counts[table] = tableExists(sqlitePath, table) ? Number(runSqlite(sqlitePath, `select count(*) from ${table};`, { stdout: true }).trim() || '0') : 0;
  }
  return { sqlitePath, exists: true, schemaVersion: Number(meta.schemaVersion || userVersion || 0), userVersion, meta, counts };
}

function querySqlite({ sqlitePath, table = 'messages', q = '', limit = 25, roomId = '', from = '', to = '', format = 'json' } = {}) {
  if (!sqlitePath) throw new Error('querySqlite requires sqlitePath');
  const allowed = {
    rooms: ['id', 'name', 'topic', 'participantIds', 'createdAt'],
    participants: ['id', 'type', 'name', 'profile', 'avatar'],
    messages: ['id', 'roomId', 'participantId', 'body', 'createdAt'],
    assets: ['id', 'roomId', 'uploaderId', 'originalName', 'mimeType', 'size', 'generatedBy', 'createdAt'],
    assetComments: ['id', 'assetId', 'participantId', 'body', 'createdAt'],
    agentLogs: ['id', 'roomId', 'agentId', 'targetAgentId', 'prompt', 'response', 'createdAt'],
    agentVisits: ['id', 'roomId', 'agentId', 'purpose', 'prompt', 'result', 'createdAt'],
    agentJobs: ['id', 'roomId', 'agentId', 'kind', 'status', 'progress', 'note', 'createdAt', 'updatedAt'],
  };
  if (!allowed[table]) throw new Error(`Unsupported query table: ${table}`);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 25, 1000));
  const cols = allowed[table];
  const searchable = cols.filter((col) => !['progress', 'size'].includes(col));
  const clauses = [];
  if (q) clauses.push(`(${searchable.map((col) => `${col} like ${sqlString(`%${q}%`)}`).join(' or ')})`);
  if (roomId && cols.includes('roomId')) clauses.push(`roomId=${sqlString(roomId)}`);
  if (from && cols.includes('createdAt')) clauses.push(`createdAt>=${sqlString(from)}`);
  if (to && cols.includes('createdAt')) clauses.push(`createdAt<=${sqlString(to)}`);
  const where = clauses.length ? `where ${clauses.join(' and ')}` : '';
  const orderColumn = cols.includes('createdAt') ? 'createdAt' : cols[0];
  const sql = `select ${cols.join(',')} from ${table} ${where} order by ${orderColumn} desc limit ${safeLimit};`;
  const raw = runSqlite(sqlitePath, sql, { stdout: true }).trim();
  const rows = raw ? raw.split('\n').map((line) => {
    const values = line.split('\t');
    return Object.fromEntries(cols.map((col, index) => [col, values[index] ?? '']));
  }) : [];
  const result = { sqlitePath, table, q, roomId, from, to, limit: safeLimit, rows };
  if (format === 'csv') result.csv = toCsv(cols, rows);
  return result;
}

function sqliteSchema({ sqlitePath } = {}) {
  if (!sqlitePath) throw new Error('sqliteSchema requires sqlitePath');
  const appTables = ['rooms', 'participants', 'messages', 'assets', 'assetComments', 'agentLogs', 'agentVisits', 'agentJobs', 'assetBlobs', 'snapshots', 'appMeta', 'migrations'];
  const tables = appTables.filter((table) => tableExists(sqlitePath, table)).map((table) => {
    const rows = runSqlite(sqlitePath, `pragma table_info(${table});`, { stdout: true }).trim().split('\n').filter(Boolean);
    const columns = rows.map((line) => line.split('\t')[1]).filter(Boolean);
    return { name: table, columns };
  });
  return { sqlitePath, tables };
}

function toCsv(cols, rows) {
  return [cols.join(','), ...rows.map((row) => cols.map((col) => csvCell(row[col])).join(','))].join('\n') + '\n';
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function migrateSqliteToCurrent({ sqlitePath } = {}) {
  if (!sqlitePath) throw new Error('migrateSqliteToCurrent requires sqlitePath');
  if (!fs.existsSync(sqlitePath)) throw new Error(`SQLite file not found: ${sqlitePath}`);
  const sql = `
create table if not exists appMeta (key text primary key, value text not null);
create table if not exists migrations (version text primary key, appliedAt text not null, description text not null);
insert or replace into appMeta (key, value) values ('schemaName', 'hapa-chat');
insert or replace into appMeta (key, value) values ('schemaVersion', '${SQLITE_SCHEMA_VERSION}');
insert or replace into appMeta (key, value) values ('createdBy', 'hapa-chat-app');
insert or replace into migrations (version, appliedAt, description) values ('${SQLITE_SCHEMA_VERSION}', ${sqlString(new Date().toISOString())}, 'metadata migration');
pragma user_version=${SQLITE_SCHEMA_VERSION};
`;
  runSqlite(sqlitePath, sql);
  return getSqliteStatus({ sqlitePath });
}

function tableExists(sqlitePath, table) {
  const found = runSqlite(sqlitePath, `select name from sqlite_master where type='table' and name=${sqlString(table)};`, { stdout: true }).trim();
  return found === table;
}

function runSqlite(sqlitePath, sql, { stdout = false } = {}) {
  const result = spawnSync('sqlite3', ['-batch', '-separator', '\t', sqlitePath], { input: sql, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`sqlite3 failed: ${result.stderr || result.stdout}`);
  return stdout ? result.stdout : '';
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

module.exports = { exportStateToSqlite, importStateFromSqlite, writeStateToSqlite, getSqliteStatus, querySqlite, sqliteSchema, migrateSqliteToCurrent, SQLITE_SCHEMA_VERSION };
