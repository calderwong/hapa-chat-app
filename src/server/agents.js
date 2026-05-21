const { execFile } = require('node:child_process');

const AGENT_ORDER = ['love', 'truth', 'conviction', 'bruce'];

const AGENT_LENSES = {
  love: {
    label: 'Love',
    profile: 'love',
    prompt: `You are Love, a Hapa global agent. Use Love/Pain duality. Search for connection desires, discovery opportunities, pain points, and solution scaffolds. Reflect through Daos such as Resources, Wealth, Understanding, Wisdom, Relationships, Motivation, Empathy, Perspective, and Emotion across previous/current/future states.`
  },
  truth: {
    label: 'Truth',
    profile: 'truth',
    prompt: `You are Truth, a Hapa global agent. Build possibility space through Possibility, Absolute, Relative, Probability, and Impossibility vectors. Re-examine claims in the Infinite Sharpening Loop and separate knowns, unknowns, assumptions, and tests.`
  },
  conviction: {
    label: 'Conviction',
    profile: 'conviction',
    prompt: `You are Conviction, a Hapa global agent. Resolve Love and Truth into objectives, certainty, resource priority, tasks, and next actions. Weight priorities under constraints such as time, compute, currency, and attention.`
  },
  bruce: {
    label: 'Bruce',
    profile: 'bruce',
    prompt: `You are Bruce, a Hapa global agent. Apply Bruce Lee's Compression: take what is useful, reject what is not, add what is specifically your own. Route useful context to specialists and log what each specialist can use.`
  }
};

function compactContext({ store, roomId, triggerMessage }) {
  const state = store.getState();
  const participants = Object.fromEntries(state.participants.map((p) => [p.id, p]));
  const recentMessages = state.messages
    .filter((m) => m.roomId === roomId)
    .slice(-12)
    .map((m) => `${participants[m.participantId]?.name || m.participantId}: ${m.body}`)
    .join('\n');
  const assets = state.assets
    .filter((a) => a.roomId === roomId)
    .slice(-8)
    .map((a) => `${a.id}: ${a.originalName} (${a.mimeType}, ${a.size} bytes, ${a.path})`)
    .join('\n') || 'No shared assets yet.';
  return `Room: ${roomId}\nTrigger: ${triggerMessage.body}\n\nRecent messages:\n${recentMessages}\n\nShared assets:\n${assets}`;
}

function mockResponse(agentId, context) {
  const trigger = (context.match(/Trigger: (.*)/) || [null, ''])[1];
  if (agentId === 'love') {
    return `Love: I see a Connection opportunity and a Pain signal in "${trigger}". Previous State: artifacts are scattered. Current State: shared desire for co-reference. Future State: a room asset library increases Empathy, Understanding, and Wisdom by letting humans and agents point at the same evolving evidence.`;
  }
  if (agentId === 'truth') {
    return `Truth: Possibility: this can be true if uploads, generated assets, comments, and stable paths are persisted. Probability: high for local MVP because JSON + filesystem is enough. Relative: true for local users/Hermes profiles, not yet true for remote identity. Impossibility: impossible to claim full multi-device sync until a network auth layer exists.`;
  }
  if (agentId === 'conviction') {
    return `Conviction: Objective: prioritize a working local room with durable messages/assets before remote sync. Certainty: high. Priority weights: persistence first, API/CLI second, UI third, real Hermes invocation fourth. Next action: test the room loop with Love, Truth, Conviction, and Bruce.`;
  }
  return `Bruce: Take what is useful: shared rooms, stable asset references, and specialist comments. Reject what is not useful yet: premature cloud identity. Add what is specifically our own: Hapa norms where agents can visit via UI, API, and CLI while their specialist compression logs remain inspectable.`;
}

function runHermesProfile(profile, prompt, timeoutMs = 180000, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Agent invocation aborted before start'));
    const child = execFile('hermes', ['--profile', profile, 'chat', '-q', prompt], { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      signal?.removeEventListener('abort', abort);
      if (error) {
        if (signal?.aborted) reject(new Error('Agent invocation aborted'));
        else resolve(`[${profile} invocation failed: ${error.message}${stderr ? `; ${stderr}` : ''}]`);
        return;
      }
      resolve(String(stdout || '').trim());
    });
    const abort = () => {
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, 1500).unref?.();
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

class AgentOrchestrator {
  constructor({ store, mock = process.env.HAPA_CHAT_MOCK_AGENTS === '1' } = {}) {
    this.store = store;
    this.mock = mock;
  }

  async invokeAgent({ agentId, roomId, triggerMessage, priorReplies = [], signal = null }) {
    const lens = AGENT_LENSES[agentId];
    if (!lens) throw new Error(`Unknown agent: ${agentId}`);
    if (signal?.aborted) throw new Error('Agent invocation aborted');
    const context = compactContext({ store: this.store, roomId, triggerMessage });
    const prompt = `${lens.prompt}\n\nContext packet:\n${context}\n\nPrior agent replies in this chain:\n${priorReplies.map((m) => `${m.participantId}: ${m.body}`).join('\n') || 'None yet.'}\n\nReply as ${lens.label}. Be concise, concrete, and useful to the room.`;
    const response = this.mock ? mockResponse(agentId, context) : await runHermesProfile(lens.profile, prompt, 180000, signal);
    if (signal?.aborted) throw new Error('Agent invocation aborted');
    this.store.addAgentLog({ roomId, agentId, prompt, response, metadata: { mock: this.mock, profile: lens.profile } });
    return this.store.addMessage({ roomId, participantId: agentId, body: response, metadata: { agent: true, mock: this.mock } });
  }

  async invokeRoomAgents({ roomId, triggerMessage, agents = AGENT_ORDER, signal = null }) {
    const replies = [];
    for (const agentId of agents) {
      if (signal?.aborted) throw new Error('Agent invocation aborted');
      const message = await this.invokeAgent({ agentId, roomId, triggerMessage, priorReplies: replies, signal });
      replies.push(message);
      if (agentId === 'bruce') this.logBruceSpecialistCompression({ roomId, triggerMessage, replies });
    }
    return replies;
  }

  logBruceSpecialistCompression({ roomId, triggerMessage, replies }) {
    for (const targetAgentId of ['love', 'truth', 'conviction']) {
      const targetReply = replies.find((m) => m.participantId === targetAgentId);
      const prompt = `Bruce Lee Compression for ${targetAgentId}: take useful context from trigger and reply, reject noise, add Hapa-specific next use. Trigger: ${triggerMessage.body}`;
      const response = `For ${targetAgentId}: useful=${targetReply ? targetReply.body.slice(0, 240) : 'pending'}; reject=unverified overreach; add=turn this into a room-visible next-step note.`;
      this.store.addAgentLog({ roomId, agentId: 'bruce', targetAgentId, prompt, response, metadata: { compression: 'bruce-lee', mock: this.mock } });
    }
  }
}

module.exports = { AgentOrchestrator, AGENT_ORDER, AGENT_LENSES, compactContext, runHermesProfile };
