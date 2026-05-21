const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');
const { SQLiteChatStore } = require('../src/server/sqlite-store');
const { createServer } = require('../src/server/server');
const { SQLITE_SCHEMA_VERSION } = require('../src/server/sqlite');

test('v0.8 SQLite files carry schema metadata and pragma user_version', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v08-schema-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  store.bootstrap();
  store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'schema metadata smoke' });
  assert.equal(sqliteScalar(store.sqlitePath, 'pragma user_version;'), String(SQLITE_SCHEMA_VERSION));
  assert.equal(sqliteScalar(store.sqlitePath, "select value from appMeta where key='schemaVersion';"), String(SQLITE_SCHEMA_VERSION));
  assert.match(sqliteScalar(store.sqlitePath, "select value from appMeta where key='schemaName';"), /hapa-chat/i);
});

test('v0.8 worker-pool API reports processed async jobs from server lane', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v08-pool-api-'));
  const store = new SQLiteChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true, useWorkerPool: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const queued = await postJson(`${base}/api/rooms/global-agents/agents/truth/visit-async`, { prompt: 'pool api v08' });
    const job = await waitForJob(base, queued.job.id);
    assert.equal(job.status, 'completed');
    const pool = await getJson(`${base}/api/worker-pool`);
    assert.equal(pool.truth.status, 'idle');
    assert.equal(pool.truth.processed, 1);
    assert.equal(pool.truth.workerStarts, 1);
    assert.equal(pool.truth.queueDepth, 0);
  } finally {
    server.close();
  }
});

function sqliteScalar(sqlitePath, sql) {
  return execFileSync('sqlite3', ['-batch', '-noheader', sqlitePath, sql], { encoding: 'utf8' }).trim();
}

async function waitForJob(base, jobId) {
  for (let i = 0; i < 30; i += 1) {
    const job = await getJson(`${base}/api/jobs/${jobId}`);
    if (['completed', 'failed', 'cancelled'].includes(job.status)) return job;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

async function getJson(url) {
  const res = await fetch(url);
  assert.equal(res.status, 200);
  return res.json();
}

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  assert.ok([200, 201, 202].includes(res.status), `${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}
