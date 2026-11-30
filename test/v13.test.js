const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { SQLITE_SCHEMA_VERSION, querySqlite, sqliteSchema } = require('../src/server/sqlite');
const { createServer } = require('../src/server/server');

test('v1.3 importRoomBundle uses bulk upserts without deleting existing app-owned rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v13-import-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'existing before import' });
  sqliteExec(store.sqlitePath, `
    create table deleteAudit (tableName text, rowId text);
    create trigger audit_rooms_delete after delete on rooms begin insert into deleteAudit values ('rooms', old.id); end;
    create trigger audit_messages_delete after delete on messages begin insert into deleteAudit values ('messages', old.id); end;
    create trigger audit_assets_delete after delete on assets begin insert into deleteAudit values ('assets', old.id); end;
    create trigger audit_comments_delete after delete on assetComments begin insert into deleteAudit values ('assetComments', old.id); end;
    create trigger audit_logs_delete after delete on agentLogs begin insert into deleteAudit values ('agentLogs', old.id); end;
    create trigger audit_visits_delete after delete on agentVisits begin insert into deleteAudit values ('agentVisits', old.id); end;
    create trigger audit_jobs_delete after delete on agentJobs begin insert into deleteAudit values ('agentJobs', old.id); end;
  `);

  const bundle = makeBundle();
  const imported = store.importRoomBundle({ bundle, duplicate: true, roomName: 'Imported Incremental' });

  assert.equal(sqliteScalar(store.sqlitePath, 'select count(*) from deleteAudit;'), '0');
  assert.equal(sqliteScalar(store.sqlitePath, `select name from rooms where id='${imported.room.id}';`), 'Imported Incremental');
  assert.equal(sqliteScalar(store.sqlitePath, "select count(*) from messages where body='imported bundle message';"), '1');
  assert.equal(sqliteScalar(store.sqlitePath, "select count(*) from assets where originalName='imported.txt';"), '1');
  assert.equal(sqliteScalar(store.sqlitePath, "select count(*) from agentLogs where response='imported log';"), '1');
  assert.equal(Buffer.from(sqliteScalar(store.sqlitePath, `select contentBase64 from assetBlobs where id='${imported.assets[0].id}';`), 'base64').toString('utf8'), 'imported bytes');
});

test('v1.3 querySqlite supports room/date filters, csv export, and schema listing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v13-query-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'v13 filtered message' });
  const rows = querySqlite({ sqlitePath: store.sqlitePath, table: 'messages', roomId: 'global-agents', from: '2000-01-01T00:00:00.000Z', to: '2999-01-01T00:00:00.000Z', q: 'filtered', limit: 10 });
  const csv = querySqlite({ sqlitePath: store.sqlitePath, table: 'messages', q: 'filtered', format: 'csv' });
  const schema = sqliteSchema({ sqlitePath: store.sqlitePath });

  assert.equal(SQLITE_SCHEMA_VERSION, 13);
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].roomId, 'global-agents');
  assert.match(csv.csv, /body/);
  assert.match(csv.csv, /v13 filtered message/);
  assert.ok(schema.tables.some((table) => table.name === 'messages' && table.columns.includes('body')));
});

test('v1.3 /api/sqlite/query supports filters/export and /api/sqlite/schema lists app tables', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v13-api-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(`${base}/api/rooms/global-agents/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: 'local-user', body: 'v13 api csv message' }) });
  const csvRes = await fetch(`${base}/api/sqlite/query?table=messages&q=api%20csv&roomId=global-agents&format=csv`);
  const csv = await csvRes.text();
  const schema = await fetch(`${base}/api/sqlite/schema`).then((r) => r.json());
  server.close();

  assert.equal(csvRes.status, 200);
  assert.match(csv, /v13 api csv message/);
  assert.ok(schema.tables.some((table) => table.name === 'messages'));
});

test('v1.3 SQLite Query UI exposes room/date/export/schema/click navigation hooks', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/app.js'), 'utf8');
  assert.match(html, /id="sqlite-query-room"/);
  assert.match(html, /id="sqlite-query-from"/);
  assert.match(html, /id="sqlite-query-to"/);
  assert.match(html, /id="export-sqlite-query-json"/);
  assert.match(html, /id="export-sqlite-query-csv"/);
  assert.match(html, /id="load-sqlite-schema"/);
  assert.match(app, /navigateToQueryRoom/);
  assert.match(app, /exportSqliteQuery/);
  assert.match(app, /loadSqliteSchema/);
});

function makeBundle() {
  return {
    version: 1,
    room: { id: 'bundle-room', name: 'Bundle Room', topic: 'bundle topic', participantIds: ['local-user', 'love'], createdAt: '2026-01-01T00:00:00.000Z' },
    participants: [{ id: 'local-user', type: 'local', name: 'Local User', avatar: '👤' }, { id: 'love', type: 'agent', name: 'Love', profile: 'love', avatar: '💗' }],
    messages: [{ id: 'bundle-msg', roomId: 'bundle-room', participantId: 'local-user', body: 'imported bundle message', assetIds: ['bundle-asset'], metadata: {}, createdAt: '2026-01-01T00:00:01.000Z' }],
    assets: [{ id: 'bundle-asset', roomId: 'bundle-room', uploaderId: 'local-user', originalName: 'imported.txt', filename: 'imported.txt', mimeType: 'text/plain', size: 14, contentBase64: Buffer.from('imported bytes').toString('base64'), createdAt: '2026-01-01T00:00:02.000Z' }],
    assetComments: [{ id: 'bundle-comment', assetId: 'bundle-asset', participantId: 'love', body: 'imported comment', createdAt: '2026-01-01T00:00:03.000Z' }],
    agentLogs: [{ id: 'bundle-log', roomId: 'bundle-room', agentId: 'bruce', targetAgentId: 'love', prompt: 'import prompt', response: 'imported log', metadata: {}, createdAt: '2026-01-01T00:00:04.000Z' }],
    agentVisits: [{ id: 'bundle-visit', roomId: 'bundle-room', agentId: 'love', purpose: 'import purpose', prompt: 'import visit', result: 'imported visit', metadata: {}, createdAt: '2026-01-01T00:00:05.000Z' }],
    agentJobs: [{ id: 'bundle-job', roomId: 'bundle-room', agentId: 'love', kind: 'visit', status: 'completed', progress: 100, note: 'done', prompt: 'import job', purpose: '', result: 'imported job', metadata: {}, createdAt: '2026-01-01T00:00:06.000Z', updatedAt: '2026-01-01T00:00:07.000Z' }]
  };
}

function sqliteExec(sqlitePath, sql) {
  execFileSync('sqlite3', ['-batch', sqlitePath, sql], { encoding: 'utf8' });
}

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
