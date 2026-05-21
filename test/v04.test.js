const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { ChatStore } = require('../src/server/store');
const { AgentJobManager } = require('../src/server/jobs');
const { createServer } = require('../src/server/server');

test('v0.4 cancelling a running agent job aborts invocation and does not persist a visit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v04-cancel-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  let sawAbort = false;
  const orchestrator = {
    invokeRoomAgents: ({ signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        sawAbort = true;
        reject(new Error('aborted by test signal'));
      });
    })
  };
  const manager = new AgentJobManager({ store, orchestrator });
  const job = manager.queueVisit({ roomId: 'global-agents', agentId: 'love', prompt: 'slow job' });
  await waitUntil(() => store.getAgentJob(job.id).status === 'running');
  manager.cancel(job.id);
  await waitUntil(() => ['cancelled', 'failed'].includes(store.getAgentJob(job.id).status));
  const finalJob = store.getAgentJob(job.id);
  assert.equal(finalJob.status, 'cancelled');
  assert.equal(sawAbort, true);
  assert.equal(store.getState().agentVisits.length, 0);
  assert.equal(store.getState().workerStatus.love.status, 'idle');
});

test('v0.4 store exports and imports a portable room bundle with messages/assets/comments/logs', () => {
  const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v04-export-'));
  const source = new ChatStore({ dataDir: sourceDir });
  source.bootstrap();
  const msg = source.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'bundle message' });
  const asset = source.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('bundle asset') });
  source.addAssetComment({ assetId: asset.id, participantId: 'love', body: 'useful asset' });
  source.addAgentLog({ roomId: 'global-agents', agentId: 'bruce', prompt: 'compress', response: 'useful residue' });
  const bundlePath = path.join(sourceDir, 'global-agents.bundle.json');
  const bundle = source.exportRoomBundle({ roomId: 'global-agents', bundlePath });
  assert.equal(bundle.room.id, 'global-agents');
  assert.ok(bundle.messages.some((m) => m.id === msg.id));
  assert.equal(bundle.assets[0].contentBase64, Buffer.from('bundle asset').toString('base64'));
  assert.ok(fs.existsSync(bundlePath));

  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v04-import-'));
  const target = new ChatStore({ dataDir: targetDir });
  target.bootstrap();
  const imported = target.importRoomBundle({ bundlePath });
  const state = target.getState();
  assert.equal(imported.room.id, 'global-agents');
  assert.ok(state.messages.some((m) => m.body === 'bundle message'));
  const importedAsset = state.assets.find((a) => a.originalName === 'note.txt');
  assert.ok(importedAsset);
  assert.equal(fs.readFileSync(importedAsset.path, 'utf8'), 'bundle asset');
  assert.ok(state.assetComments.some((c) => c.body === 'useful asset'));
  assert.ok(state.agentLogs.some((l) => l.response === 'useful residue'));
});

test('v0.4 REST API exports and imports room bundles', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v04-api-'));
  const store = new ChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await postJson(`${base}/api/rooms/global-agents/messages`, { body: 'api bundle message' });
    const exported = await postJson(`${base}/api/rooms/global-agents/export`, {});
    assert.ok(exported.bundlePath.endsWith('.bundle.json'));
    const imported = await postJson(`${base}/api/bundles/import`, { bundlePath: exported.bundlePath });
    assert.equal(imported.room.id, 'global-agents');
  } finally {
    server.close();
  }
});

async function waitUntil(predicate, timeoutMs = 500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitUntil timed out');
}

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  assert.ok([200, 201, 202].includes(res.status), `${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}
