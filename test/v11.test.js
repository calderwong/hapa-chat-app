const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { SQLITE_SCHEMA_VERSION, getSqliteStatus } = require('../src/server/sqlite');

test('v1.1 SQLite addMessage uses an incremental upsert and does not delete existing message rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v11-message-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  const first = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'baseline before trigger' });
  sqliteExec(store.sqlitePath, "create table deleteAudit (tableName text, rowId text); create trigger audit_message_delete after delete on messages begin insert into deleteAudit values ('messages', old.id); end;");

  const second = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'incremental message write' });

  assert.equal(sqliteScalar(store.sqlitePath, 'select count(*) from deleteAudit;'), '0');
  assert.equal(sqliteScalar(store.sqlitePath, `select body from messages where id='${first.id}';`), 'baseline before trigger');
  assert.equal(sqliteScalar(store.sqlitePath, `select body from messages where id='${second.id}';`), 'incremental message write');
  assert.equal(store.getState().messages.some((m) => m.id === second.id), true);
});

test('v1.1 SQLite job updates and asset comments are incremental upserts without table refresh deletes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v11-jobs-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  const job = store.addAgentJob({ roomId: 'global-agents', agentId: 'love', prompt: 'incremental job' });
  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('comment target') });
  sqliteExec(store.sqlitePath, "create table deleteAudit (tableName text, rowId text); create trigger audit_jobs_delete after delete on agentJobs begin insert into deleteAudit values ('agentJobs', old.id); end; create trigger audit_comments_delete after delete on assetComments begin insert into deleteAudit values ('assetComments', old.id); end;");

  store.updateAgentJob(job.id, { status: 'running', progress: 50, note: 'halfway' });
  const comment = store.addAssetComment({ assetId: asset.id, participantId: 'local-user', body: 'incremental comment' });

  assert.equal(sqliteScalar(store.sqlitePath, 'select count(*) from deleteAudit;'), '0');
  assert.equal(sqliteScalar(store.sqlitePath, `select status from agentJobs where id='${job.id}';`), 'running');
  assert.equal(sqliteScalar(store.sqlitePath, `select body from assetComments where id='${comment.id}';`), 'incremental comment');
});

test('v1.1 SQLite status UI hooks are present in HTML and renderer', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/app.js'), 'utf8');
  assert.match(html, /id="sqlite-status"/);
  assert.match(html, /SQLite Status/i);
  assert.match(app, /sqliteStatus/);
  assert.match(app, /\/api\/sqlite\/status/);
});

test('v1.1 schema version follows current SQLite schema constant', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v11-schema-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  const status = getSqliteStatus({ sqlitePath: store.sqlitePath });
  assert.equal(status.schemaVersion, SQLITE_SCHEMA_VERSION);
  assert.equal(status.userVersion, SQLITE_SCHEMA_VERSION);
});

function sqliteExec(sqlitePath, sql) {
  execFileSync('sqlite3', ['-batch', sqlitePath, sql], { encoding: 'utf8' });
}

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
