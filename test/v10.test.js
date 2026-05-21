const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { getSqliteStatus, SQLITE_SCHEMA_VERSION } = require('../src/server/sqlite');

test('v1.0 SQLite primary saves are non-destructive and preserve extension tables', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v10-preserve-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();

  sqliteExec(store.sqlitePath, "create table extensionNotes (id text primary key, body text); insert into extensionNotes values ('keep', 'do not drop me');");
  const beforeMtime = fs.statSync(store.sqlitePath).mtimeMs;
  const message = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'non destructive sqlite save' });

  assert.equal(sqliteScalar(store.sqlitePath, "select body from extensionNotes where id='keep';"), 'do not drop me');
  assert.equal(sqliteScalar(store.sqlitePath, `select body from messages where id='${message.id}';`), 'non destructive sqlite save');
  assert.ok(fs.statSync(store.sqlitePath).mtimeMs >= beforeMtime);
});

test('v1.0 SQLite primary saves preserve migrations and update status to current schema', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v10-status-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'schema current' });
  store.addAgentJob({ roomId: 'global-agents', agentId: 'love', prompt: 'queued under current schema' });

  const status = getSqliteStatus({ sqlitePath: store.sqlitePath });
  assert.equal(status.schemaVersion, SQLITE_SCHEMA_VERSION);
  assert.equal(status.userVersion, SQLITE_SCHEMA_VERSION);
  assert.equal(sqliteScalar(store.sqlitePath, `select count(*) from migrations where version='${SQLITE_SCHEMA_VERSION}';`), '1');
  assert.equal(sqliteScalar(store.sqlitePath, "select count(*) from messages where body='schema current';"), '1');
  assert.equal(sqliteScalar(store.sqlitePath, "select count(*) from agentJobs where payload like '%queued under current schema%';"), '1');
});

test('v1.0 SQLite asset writes preserve extension tables and asset blobs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v10-asset-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  sqliteExec(store.sqlitePath, "create table extensionState (id text primary key, body text); insert into extensionState values ('keep', 'asset extension');");

  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'asset.txt', mimeType: 'text/plain', buffer: Buffer.from('asset bytes v10') });

  assert.equal(sqliteScalar(store.sqlitePath, "select body from extensionState where id='keep';"), 'asset extension');
  assert.equal(Buffer.from(sqliteScalar(store.sqlitePath, `select contentBase64 from assetBlobs where id='${asset.id}';`), 'base64').toString('utf8'), 'asset bytes v10');
});

function sqliteExec(sqlitePath, sql) {
  execFileSync('sqlite3', ['-batch', sqlitePath, sql], { encoding: 'utf8' });
}

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
