const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ChatStore } = require('../src/server/store');
const { AgentOrchestrator } = require('../src/server/agents');

test('mock prompt chain routes local user message through Love, Truth, Conviction, and Bruce logs sub-agent compression', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-chat-agents-'));
  const store = new ChatStore({ dataDir: dir });
  store.bootstrap();
  const orchestrator = new AgentOrchestrator({ store, mock: true });
  const userMessage = store.addMessage({ roomId: 'global-agents', participantId: 'local-user', body: 'We need a shared media library for generated artifacts.' });
  const replies = await orchestrator.invokeRoomAgents({ roomId: 'global-agents', triggerMessage: userMessage });
  assert.equal(replies.length, 4);
  assert.match(replies.find((m) => m.participantId === 'love').body, /Connection|Pain|Empathy/);
  assert.match(replies.find((m) => m.participantId === 'truth').body, /Possibility|Probability|Impossibility/);
  assert.match(replies.find((m) => m.participantId === 'conviction').body, /Objective|Priority|Certainty/);
  assert.match(replies.find((m) => m.participantId === 'bruce').body, /useful|reject|own/i);
  const logs = store.getState().agentLogs;
  assert.ok(logs.some((l) => l.agentId === 'bruce' && l.targetAgentId === 'love'));
  assert.ok(logs.some((l) => l.agentId === 'bruce' && l.targetAgentId === 'truth'));
  assert.ok(logs.some((l) => l.agentId === 'bruce' && l.targetAgentId === 'conviction'));
});
