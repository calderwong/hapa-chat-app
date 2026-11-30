const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { SQLITE_SCHEMA_VERSION, querySqlite } = require('../src/server/sqlite');
const { createServer } = require('../src/server/server');

test('v1.2 room and participant changes are incremental upserts without deleting existing rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v12-struct-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  sqliteExec(store.sqlitePath, "create table deleteAudit (tableName text, rowId text); create trigger audit_rooms_delete after delete on rooms begin insert into deleteAudit values ('rooms', old.id); end; create trigger audit_participants_delete after delete on participants begin insert into deleteAudit values ('participants', old.id); end;");

  const participant = store.addParticipant({ name: 'Incremental Guest', avatar: '👤' });
  const room = store.addRoom({ name: 'Incremental Room', topic: 'No table refresh', participantIds: ['local-user'] });
  store.addParticipantToRoom({ roomId: room.id, participantId: participant.id });
  store.removeParticipantFromRoom({ roomId: room.id, participantId: participant.id });

  assert.equal(sqliteScalar(store.sqlitePath, 'select count(*) from deleteAudit;'), '0');
  assert.equal(sqliteScalar(store.sqlitePath, `select name from participants where id='${participant.id}';`), 'Incremental Guest');
  assert.equal(sqliteScalar(store.sqlitePath, `select name from rooms where id='${room.id}';`), 'Incremental Room');
  assert.equal(sqliteScalar(store.sqlitePath, `select participantIds from rooms where id='${room.id}';`), '["local-user"]');
});

test('v1.2 agent logs and visits are incremental upserts and queryable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v12-agent-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  sqliteExec(store.sqlitePath, "create table deleteAudit (tableName text, rowId text); create trigger audit_logs_delete after delete on agentLogs begin insert into deleteAudit values ('agentLogs', old.id); end; create trigger audit_visits_delete after delete on agentVisits begin insert into deleteAudit values ('agentVisits', old.id); end;");

  const log = store.addAgentLog({ roomId: 'global-agents', agentId: 'bruce', targetAgentId: 'love', prompt: 'compress', response: 'v12 queryable log' });
  const visit = store.addAgentVisit({ roomId: 'global-agents', agentId: 'love', purpose: 'visit purpose', prompt: 'visit prompt', result: 'v12 queryable visit' });
  const result = querySqlite({ sqlitePath: store.sqlitePath, table: 'agentLogs', q: 'queryable', limit: 5 });

  assert.equal(sqliteScalar(store.sqlitePath, 'select count(*) from deleteAudit;'), '0');
  assert.equal(sqliteScalar(store.sqlitePath, `select response from agentLogs where id='${log.id}';`), 'v12 queryable log');
  assert.equal(sqliteScalar(store.sqlitePath, `select result from agentVisits where id='${visit.id}';`), 'v12 queryable visit');
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].id, log.id);
});

test('v1.2 /api/sqlite/query exposes read-only table search', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v12-api-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(`${base}/api/rooms/global-agents/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: 'local-user', body: 'v12 sqlite query api smoke' }) });
  const res = await fetch(`${base}/api/sqlite/query?table=messages&q=query%20api&limit=3`);
  const body = await res.json();
  server.close();

  assert.equal(res.status, 200);
  assert.equal(body.table, 'messages');
  assert.equal(body.rows.length, 1);
  assert.equal(body.rows[0].body, 'v12 sqlite query api smoke');
});

test('v1.2 SQLite query UI hooks and current schema version are present', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/app.js'), 'utf8');
  assert.ok(SQLITE_SCHEMA_VERSION >= 12);
  assert.match(html, /id="sqlite-query"/);
  assert.match(html, /SQLite Query/i);
  assert.match(app, /runSqliteQuery/);
  assert.match(app, /\/api\/sqlite\/query/);
});

function sqliteExec(sqlitePath, sql) {
  execFileSync('sqlite3', ['-batch', sqlitePath, sql], { encoding: 'utf8' });
}

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
