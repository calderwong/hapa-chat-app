const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ChatStore } = require('../src/server/store');
const { exportStateToSqlite, importStateFromSqlite } = require('../src/server/sqlite');

test('v0.6 exports JSON state to a queryable SQLite snapshot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v06-sqlite-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'sqlite snapshot hello' });
  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'sqlite.txt', mimeType: 'text/plain', buffer: Buffer.from('sqlite asset') });
  store.addAssetComment({ assetId: asset.id, participantId: 'truth', body: 'queryable comment' });
  const sqlitePath = path.join(dir, 'snapshot.sqlite');

  const result = exportStateToSqlite({ store, sqlitePath });

  assert.equal(result.sqlitePath, sqlitePath);
  assert.ok(fs.existsSync(sqlitePath));
  assert.equal(sqliteScalar(sqlitePath, 'select count(*) from rooms;'), '1');
  assert.equal(sqliteScalar(sqlitePath, "select body from messages where body='sqlite snapshot hello';"), 'sqlite snapshot hello');
  assert.equal(sqliteScalar(sqlitePath, "select originalName from assets where originalName='sqlite.txt';"), 'sqlite.txt');
  assert.equal(sqliteScalar(sqlitePath, 'select json_extract(payload, \"$.rooms[0].id\") from snapshots order by createdAt desc limit 1;'), 'global-agents');
});

test('v0.6 imports a SQLite snapshot into a fresh JSON data dir and restores asset bytes', () => {
  const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v06-source-'));
  const source = new ChatStore({ dataDir: sourceDir });
  source.bootstrap();
  const asset = source.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'roundtrip.txt', mimeType: 'text/plain', buffer: Buffer.from('roundtrip bytes') });
  source.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: `asset ${asset.id}` });
  const sqlitePath = path.join(sourceDir, 'snapshot.sqlite');
  exportStateToSqlite({ store: source, sqlitePath });

  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v06-target-'));
  const target = new ChatStore({ dataDir: targetDir });
  const result = importStateFromSqlite({ store: target, sqlitePath });
  const state = target.getState();
  const importedAsset = state.assets.find((a) => a.originalName === 'roundtrip.txt');

  assert.equal(result.counts.assets, 1);
  assert.ok(importedAsset);
  assert.equal(importedAsset.path.startsWith(target.assetsDir), true);
  assert.equal(fs.readFileSync(importedAsset.path, 'utf8'), 'roundtrip bytes');
  assert.ok(state.messages.some((m) => m.body === `asset ${asset.id}`));
});

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
