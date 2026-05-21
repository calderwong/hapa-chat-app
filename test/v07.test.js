const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { AgentWorkerPool } = require('../src/server/worker-pool');

test('v0.7 SQLiteChatStore is a live primary store with queryable tables and no db.json dependency', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v07-sqlite-primary-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  const message = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'primary sqlite hello' });
  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'primary.txt', mimeType: 'text/plain', buffer: Buffer.from('primary bytes') });
  assert.equal(fs.existsSync(path.join(dir, 'db.json')), false);
  assert.ok(fs.existsSync(path.join(dir, 'hapa-chat.sqlite')));
  assert.equal(sqliteScalar(store.sqlitePath, `select body from messages where id='${message.id}';`), 'primary sqlite hello');
  assert.equal(sqliteScalar(store.sqlitePath, `select originalName from assets where id='${asset.id}';`), 'primary.txt');

  const reloaded = new SQLiteChatStore({ dataDir: dir });
  const state = reloaded.getState();
  assert.ok(state.messages.some((m) => m.body === 'primary sqlite hello'));
  const restoredAsset = state.assets.find((a) => a.id === asset.id);
  assert.ok(restoredAsset);
  assert.equal(fs.readFileSync(restoredAsset.path, 'utf8'), 'primary bytes');
});

test('v0.7 AgentWorkerPool keeps persistent per-agent lanes and serializes queued tasks', async () => {
  const calls = [];
  const pool = new AgentWorkerPool({ agents: ['love'], invoke: async ({ agentId, prompt }) => {
    calls.push({ agentId, prompt, at: Date.now() });
    await new Promise((resolve) => setTimeout(resolve, 15));
    return `${agentId}:${prompt}`;
  }});
  const first = pool.enqueue({ agentId: 'love', prompt: 'first' });
  const second = pool.enqueue({ agentId: 'love', prompt: 'second' });
  assert.equal(pool.getStatus().love.status, 'busy');
  const results = await Promise.all([first.promise, second.promise]);
  const status = pool.getStatus().love;
  assert.deepEqual(results, ['love:first', 'love:second']);
  assert.equal(calls.length, 2);
  assert.equal(status.status, 'idle');
  assert.equal(status.processed, 2);
  assert.equal(status.workerStarts, 1);
  assert.equal(status.queueDepth, 0);
});

test('v0.7 AgentWorkerPool cancellation aborts queued/running work through AbortSignal', async () => {
  const pool = new AgentWorkerPool({ agents: ['truth'], invoke: async ({ signal }) => {
    await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted by test')), { once: true });
      setTimeout(resolve, 100);
    });
    return 'should not finish';
  }});
  const task = pool.enqueue({ agentId: 'truth', prompt: 'cancel me' });
  pool.cancel(task.id);
  await assert.rejects(task.promise, /aborted|cancelled/i);
  const status = pool.getStatus().truth;
  assert.equal(status.status, 'idle');
  assert.equal(status.cancelled, 1);
});

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}
