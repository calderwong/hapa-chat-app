const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');
const { ChatStore } = require('../src/server/store');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { createServer } = require('../src/server/server');
const { migrateSqliteToCurrent, getSqliteStatus, SQLITE_SCHEMA_VERSION } = require('../src/server/sqlite');

test('v0.9 migrates legacy SQLite metadata in place while preserving snapshot data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v09-migrate-'));
  const sqlitePath = path.join(dir, 'legacy.sqlite');
  const jsonStore = new ChatStore({ dataDir: path.join(dir, 'json') });
  jsonStore.bootstrap();
  jsonStore.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'legacy migration keeps me' });
  // v0.8-style file has tables/data but an older user_version after manual downgrade.
  require('../src/server/sqlite').exportStateToSqlite({ store: jsonStore, sqlitePath });
  execFileSync('sqlite3', [sqlitePath, 'pragma user_version=8; delete from appMeta where key="schemaVersion";']);

  const result = migrateSqliteToCurrent({ sqlitePath });
  assert.equal(result.schemaVersion, SQLITE_SCHEMA_VERSION);
  assert.equal(sqliteScalar(sqlitePath, 'pragma user_version;'), String(SQLITE_SCHEMA_VERSION));
  assert.equal(sqliteScalar(sqlitePath, "select value from appMeta where key='schemaVersion';"), String(SQLITE_SCHEMA_VERSION));
  assert.equal(sqliteScalar(sqlitePath, `select count(*) from migrations where version='${SQLITE_SCHEMA_VERSION}';`), '1');
  assert.equal(sqliteScalar(sqlitePath, "select body from messages where body='legacy migration keeps me';"), 'legacy migration keeps me');
});

test('v0.9 /api/sqlite/status reports schema version, metadata, and table counts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v09-status-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'status api smoke' });
  const server = createServer({ store, mockAgents: true, useWorkerPool: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const status = await getJson(`${base}/api/sqlite/status`);
    assert.equal(status.sqlitePath, store.sqlitePath);
    assert.equal(status.schemaVersion, SQLITE_SCHEMA_VERSION);
    assert.equal(status.userVersion, SQLITE_SCHEMA_VERSION);
    assert.equal(status.meta.schemaName, 'hapa-chat');
    assert.ok(status.counts.messages >= 1);
  } finally {
    server.close();
  }
});

test('v0.9 getSqliteStatus also works directly on snapshot files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v09-status-direct-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  const status = getSqliteStatus({ sqlitePath: store.sqlitePath });
  assert.equal(status.schemaVersion, SQLITE_SCHEMA_VERSION);
  assert.equal(status.meta.schemaName, 'hapa-chat');
  assert.ok(status.counts.rooms >= 1);
});

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}

async function getJson(url) {
  const res = await fetch(url);
  const text = await res.text();
  assert.equal(res.status, 200, text);
  return JSON.parse(text);
}
