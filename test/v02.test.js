const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { ChatStore } = require('../src/server/store');
const { createServer } = require('../src/server/server');

test('v0.2 store supports room membership, asset threads, and visit records', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v02-store-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  const room = store.addRoom({ name: 'Prototype Lab', topic: 'test room' });
  const participant = store.addParticipant({ type: 'local', name: 'Guest Human', avatar: '🧪' });
  store.addParticipantToRoom({ roomId: room.id, participantId: participant.id });
  let state = store.getState();
  assert.ok(state.rooms.find((r) => r.id === room.id).participantIds.includes(participant.id));
  store.removeParticipantFromRoom({ roomId: room.id, participantId: participant.id });
  state = store.getState();
  assert.ok(!state.rooms.find((r) => r.id === room.id).participantIds.includes(participant.id));
  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'preview.png', mimeType: 'image/png', buffer: Buffer.from('png') });
  const c1 = store.addAssetComment({ assetId: asset.id, participantId: 'love', body: 'Connection evidence.' });
  const thread = store.getAssetThread(asset.id);
  assert.equal(thread.asset.id, asset.id);
  assert.equal(thread.comments[0].id, c1.id);
  const visit = store.addAgentVisit({ roomId: 'global-agents', agentId: 'truth', purpose: 'Sharpen the asset claim', result: 'Possible under local constraints.' });
  assert.equal(visit.agentId, 'truth');
  assert.equal(store.getState().agentVisits.length, 1);
});

test('v0.2 REST API supports SSE, room membership, asset threads, and agent visit endpoint', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v02-api-'));
  const store = new ChatStore({ dataDir: dir });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const events = [];
    const controller = new AbortController();
    const eventPromise = fetch(`${base}/api/events`, { signal: controller.signal }).then(async (res) => {
      assert.equal(res.status, 200);
      for await (const chunk of res.body) {
        events.push(Buffer.from(chunk).toString('utf8'));
        if (events.join('').includes('message.created')) {
          controller.abort();
          break;
        }
      }
    }).catch((err) => {
      if (err.name !== 'AbortError') throw err;
    });
    const participant = await postJson(`${base}/api/participants`, { type: 'local', name: 'Observer', avatar: '👁️' });
    await postJson(`${base}/api/rooms/global-agents/participants`, { participantId: participant.id });
    let state = await getJson(`${base}/api/state`);
    assert.ok(state.rooms.find((r) => r.id === 'global-agents').participantIds.includes(participant.id));
    const messageResult = await postJson(`${base}/api/rooms/global-agents/messages`, { body: 'SSE should announce this.' });
    assert.ok(messageResult.message.id);
    await eventPromise;
    assert.match(events.join(''), /message\.created/);
    const uploaded = await fetch(`${base}/api/rooms/global-agents/assets`, { method: 'POST', headers: { 'content-type': 'image/png', 'x-filename': 'drop.png' }, body: 'png' }).then((r) => r.json());
    await postJson(`${base}/api/assets/${uploaded.id}/comments`, { participantId: 'truth', body: 'Previewable image evidence.' });
    const thread = await getJson(`${base}/api/assets/${uploaded.id}/thread`);
    assert.equal(thread.comments.length, 1);
    const visit = await postJson(`${base}/api/rooms/global-agents/agents/truth/visit`, { purpose: 'Sharpen UI claims', prompt: 'Is drag/drop local proof enough?' });
    assert.equal(visit.visit.agentId, 'truth');
    await fetch(`${base}/api/rooms/global-agents/participants/${participant.id}`, { method: 'DELETE' });
    state = await getJson(`${base}/api/state`);
    assert.ok(!state.rooms.find((r) => r.id === 'global-agents').participantIds.includes(participant.id));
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
  const text = await res.text();
  assert.ok([200, 201].includes(res.status), `${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}
