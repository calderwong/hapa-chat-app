const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { ChatStore } = require('../src/server/store');
const { createServer } = require('../src/server/server');

test('REST API supports state, posting messages with agents, upload, and logs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-api-'));
  const store = new ChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await getJson(`${base}/health`);
    assert.equal(health.app, 'hapa-chat-app');
    assert.ok(health.rooms > 0);
    const capabilities = await getJson(`${base}/capabilities`);
    assert.deepEqual(capabilities.surfaces, { api: true, cli: true, ui: true });
    const state = await getJson(`${base}/api/state`);
    assert.ok(state.rooms.some((r) => r.id === 'global-agents'));
    const posted = await postJson(`${base}/api/rooms/global-agents/messages`, { body: 'Test the possibility of an asset room.', invokeAgents: true });
    assert.equal(posted.agentReplies.length, 4);
    const uploaded = await fetch(`${base}/api/rooms/global-agents/assets`, { method: 'POST', headers: { 'content-type': 'text/plain', 'x-filename': 'note.txt' }, body: 'hello asset' }).then((r) => r.json());
    assert.equal(uploaded.originalName, 'note.txt');
    const sourcePath = path.join(dir, 'generated-video.txt');
    fs.writeFileSync(sourcePath, 'pretend generated video bytes');
    const generated = await postJson(`${base}/api/rooms/global-agents/generated-assets`, { sourcePath, originalName: 'generated-video.txt', mimeType: 'video/mp4', generatedBy: 'bruce' });
    assert.equal(generated.generatedBy, 'bruce');
    assert.ok(fs.existsSync(generated.path));
    const logs = await getJson(`${base}/api/agent-logs?roomId=global-agents`);
    assert.ok(logs.length >= 4);
  } finally {
    server.close();
  }
});

async function getJson(url) {
  const res = await fetch(url);
  assert.equal(res.status, 200);
  return res.json();
}

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(res.status, 201);
  return res.json();
}
