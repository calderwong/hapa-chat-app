const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { ChatStore } = require('../src/server/store');
const { createServer } = require('../src/server/server');

test('v0.5 importRoomBundle can duplicate a room with remapped ids and restored asset bytes', () => {
  const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v05-source-'));
  const source = new ChatStore({ dataDir: sourceDir });
  source.bootstrap();
  const room = source.addRoom({ name: 'Source Lab', topic: 'portable duplicate', participantIds: ['local-user', 'love', 'truth', 'conviction', 'bruce'] });
  const msg = source.addMessage({ roomId: room.id, participantId: 'local-user', body: 'duplicate me' });
  const asset = source.addAsset({ roomId: room.id, uploaderId: 'local-user', originalName: 'dupe.txt', mimeType: 'text/plain', buffer: Buffer.from('duplicate asset bytes') });
  source.addAssetComment({ assetId: asset.id, participantId: 'truth', body: 'asset comment follows remap' });
  source.addAgentLog({ roomId: room.id, agentId: 'bruce', prompt: 'compress', response: `asset ${asset.id} message ${msg.id}` });
  const bundlePath = path.join(sourceDir, 'source-lab.bundle.json');
  source.exportRoomBundle({ roomId: room.id, bundlePath });

  const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v05-target-'));
  const target = new ChatStore({ dataDir: targetDir });
  target.bootstrap();
  const imported = target.importRoomBundle({ bundlePath, duplicate: true, roomName: 'Imported Source Lab' });
  const state = target.getState();
  assert.notEqual(imported.room.id, room.id);
  assert.equal(imported.room.name, 'Imported Source Lab');
  const importedMessage = state.messages.find((m) => m.roomId === imported.room.id && m.body === 'duplicate me');
  assert.ok(importedMessage);
  assert.notEqual(importedMessage.id, msg.id);
  const importedAsset = state.assets.find((a) => a.roomId === imported.room.id && a.originalName === 'dupe.txt');
  assert.ok(importedAsset);
  assert.notEqual(importedAsset.id, asset.id);
  assert.equal(fs.readFileSync(importedAsset.path, 'utf8'), 'duplicate asset bytes');
  assert.ok(state.assetComments.some((c) => c.assetId === importedAsset.id && c.body === 'asset comment follows remap'));
  const importedLog = state.agentLogs.find((l) => l.roomId === imported.room.id && l.agentId === 'bruce');
  assert.ok(importedLog.response.includes(importedAsset.id));
  assert.ok(importedLog.response.includes(importedMessage.id));
});

test('v0.5 REST import supports duplicate room option', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-v05-api-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  const bundle = store.exportRoomBundle({ roomId: 'global-agents' });
  const server = createServer({ store, mockAgents: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const imported = await postJson(`${base}/api/bundles/import`, { bundlePath: bundle.bundlePath, duplicate: true, roomName: 'Global Agents Copy' });
    assert.notEqual(imported.room.id, 'global-agents');
    assert.equal(imported.room.name, 'Global Agents Copy');
    const state = await getJson(`${base}/api/state`);
    assert.ok(state.rooms.some((room) => room.id === imported.room.id));
    assert.ok(state.rooms.some((room) => room.id === 'global-agents'));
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
  assert.ok([200, 201, 202].includes(res.status), `${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}
