const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ChatStore } = require('../src/server/store');

test('bootstrap creates global agent room with local user and four Hermes profile agents', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-store-'));
  const store = new ChatStore({ dataDir: dir });
  const state = store.bootstrap();
  const room = state.rooms.find((r) => r.id === 'global-agents');
  assert.ok(room);
  assert.equal(room.name, 'Hapa Global Agents');
  const names = state.participants.map((p) => p.name).sort();
  assert.deepEqual(names, ['Bruce', 'Conviction', 'Local User', 'Love', 'Truth']);
  assert.equal(state.participants.find((p) => p.name === 'Love').profile, 'love');
  assert.equal(state.participants.find((p) => p.name === 'Truth').profile, 'truth');
  assert.equal(state.participants.find((p) => p.name === 'Conviction').profile, 'conviction');
  assert.equal(state.participants.find((p) => p.name === 'Bruce').profile, 'bruce');
});

test('messages, assets, comments, and agent logs are persisted and visible by room', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-store-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  const msg = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'What hurts most in the current system?' });
  assert.equal(msg.roomId, 'global-agents');
  const asset = store.addAsset({ roomId: 'global-agents', uploaderId: 'local-user', originalName: 'diagram.txt', mimeType: 'text/plain', buffer: Buffer.from('shared asset') });
  const comment = store.addAssetComment({ assetId: asset.id, participantId: 'love', body: 'This can become connective scaffolding.' });
  const log = store.addAgentLog({ roomId: 'global-agents', agentId: 'bruce', targetAgentId: 'truth', prompt: 'Extract what is useful.', response: 'Useful: the pain point is explicit.' });
  const fresh = new ChatStore({ dataDir: dir });
  const loaded = fresh.bootstrap();
  assert.equal(loaded.messages.length, 1);
  assert.equal(loaded.assets.length, 1);
  assert.equal(loaded.assetComments.length, 1);
  assert.equal(loaded.agentLogs.length, 1);
  assert.equal(comment.assetId, asset.id);
  assert.equal(log.agentId, 'bruce');
  assert.ok(fs.existsSync(asset.path));
});
