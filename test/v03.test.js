const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { ChatStore } = require('../src/server/store');
const { createServer } = require('../src/server/server');

test('v0.3 store persists agent job lifecycle and worker status', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v03-store-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  const job = store.addAgentJob({ roomId: 'global-agents', agentId: 'bruce', kind: 'visit', prompt: 'Compress room.' });
  assert.equal(job.status, 'queued');
  assert.equal(job.progress, 0);
  store.updateAgentJob(job.id, { status: 'running', progress: 25, note: 'started' });
  store.setWorkerStatus('bruce', { status: 'busy', jobId: job.id });
  let state = store.getState();
  assert.equal(state.agentJobs[0].status, 'running');
  assert.equal(state.agentJobs[0].progress, 25);
  assert.equal(state.workerStatus.bruce.status, 'busy');
  store.updateAgentJob(job.id, { status: 'completed', progress: 100, result: 'done' });
  store.setWorkerStatus('bruce', { status: 'idle', jobId: null });
  const fresh = new ChatStore({ dataDir: dir });
  state = fresh.bootstrap();
  assert.equal(state.agentJobs[0].status, 'completed');
  assert.equal(state.agentJobs[0].result, 'done');
  assert.equal(state.workerStatus.bruce.status, 'idle');
});

test('v0.3 REST API queues async visit jobs and exposes status', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v03-api-'));
  const store = new ChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const queued = await postJson(`${base}/api/rooms/global-agents/agents/bruce/visit-async`, { purpose: 'async test', prompt: 'Compress asynchronously.' });
    assert.equal(queued.job.status, 'queued');
    assert.equal(queued.job.agentId, 'bruce');
    const completed = await waitForJob(base, queued.job.id);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.progress, 100);
    assert.match(completed.result, /Take what is useful|Bruce/);
    const workers = await getJson(`${base}/api/workers`);
    assert.equal(workers.bruce.status, 'idle');
    const jobs = await getJson(`${base}/api/jobs`);
    assert.ok(jobs.some((j) => j.id === queued.job.id));
  } finally {
    server.close();
  }
});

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
