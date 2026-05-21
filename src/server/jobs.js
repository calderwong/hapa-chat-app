class AgentJobManager {
  constructor({ store, orchestrator, publish = () => {}, workerPool = null }) {
    this.store = store;
    this.orchestrator = orchestrator;
    this.publish = publish;
    this.workerPool = workerPool;
    this.running = new Map();
    this.controllers = new Map();
    this.poolTasks = new Map();
  }

  queueVisit({ roomId, agentId, purpose = '', prompt = '', autoStart = true }) {
    const job = this.store.addAgentJob({ roomId, agentId, kind: 'visit', purpose, prompt });
    this.publish('agent.job.queued', job);
    if (autoStart) setImmediate(() => this.runVisit(job.id));
    return job;
  }

  async runVisit(jobId) {
    let job;
    try {
      job = this.store.getAgentJob(jobId);
      if (job.status === 'cancelled') return job;
      this.running.set(jobId, true);
      const controller = new AbortController();
      this.controllers.set(jobId, controller);
      this.store.setWorkerStatus(job.agentId, { status: 'busy', jobId, note: 'running visit' });
      this.publish('worker.updated', this.store.getState().workerStatus[job.agentId]);
      job = this.store.updateAgentJob(jobId, { status: 'running', progress: 10, note: 'building room context' });
      this.publish('agent.job.updated', job);
      const triggerMessage = this.store.addMessage({ roomId: job.roomId, participantId: 'local-user', body: job.prompt || job.purpose || `Visit ${job.roomId}`, metadata: { visitPrompt: true, hidden: true, jobId } });
      job = this.store.updateAgentJob(jobId, { progress: 40, note: 'invoking agent' });
      this.publish('agent.job.updated', job);
      let reply;
      if (this.workerPool) {
        const task = this.workerPool.enqueue({
          agentId: job.agentId,
          prompt: job.prompt,
          payload: { roomId: job.roomId, triggerMessage },
        });
        this.poolTasks.set(jobId, task.id);
        controller.signal.addEventListener('abort', () => this.workerPool.cancel(task.id), { once: true });
        reply = await task.promise;
      } else {
        [reply] = await this.orchestrator.invokeRoomAgents({ roomId: job.roomId, triggerMessage, agents: [job.agentId], signal: controller.signal });
      }
      if (controller.signal.aborted || this.store.getAgentJob(jobId).status === 'cancelled') return this.store.getAgentJob(jobId);
      job = this.store.updateAgentJob(jobId, { progress: 80, note: 'persisting visit', result: reply.body });
      this.publish('agent.job.updated', job);
      const visit = this.store.addAgentVisit({ roomId: job.roomId, agentId: job.agentId, purpose: job.purpose, prompt: job.prompt, result: reply.body, metadata: { jobId, async: true } });
      job = this.store.updateAgentJob(jobId, { status: 'completed', progress: 100, note: 'completed', result: reply.body, metadata: { ...job.metadata, visitId: visit.id, replyId: reply.id } });
      this.store.setWorkerStatus(job.agentId, { status: 'idle', jobId: null, note: 'ready' });
      this.publish('agent.visit.created', { visit, reply, job });
      this.publish('worker.updated', this.store.getState().workerStatus[job.agentId]);
      this.publish('agent.job.updated', job);
      return job;
    } catch (err) {
      if (job) {
        if (this.store.getAgentJob(job.id).status === 'cancelled') {
          this.store.setWorkerStatus(job.agentId, { status: 'idle', jobId: null, note: 'cancelled' });
          this.publish('worker.updated', this.store.getState().workerStatus[job.agentId]);
          return this.store.getAgentJob(job.id);
        }
        const failed = this.store.updateAgentJob(job.id, { status: 'failed', progress: 100, note: 'failed', error: err.message });
        this.store.setWorkerStatus(job.agentId, { status: 'idle', jobId: null, note: 'failed' });
        this.publish('agent.job.updated', failed);
        this.publish('worker.updated', this.store.getState().workerStatus[job.agentId]);
      }
      return null;
    } finally {
      this.running.delete(jobId);
      this.controllers.delete(jobId);
      this.poolTasks.delete(jobId);
    }
  }

  cancel(jobId) {
    const job = this.store.getAgentJob(jobId);
    if (['completed', 'failed', 'cancelled'].includes(job.status)) return job;
    const cancelled = this.store.updateAgentJob(jobId, { status: 'cancelled', progress: 100, note: 'cancel requested' });
    this.controllers.get(jobId)?.abort();
    const poolTaskId = this.poolTasks.get(jobId);
    if (poolTaskId) this.workerPool?.cancel(poolTaskId);
    this.store.setWorkerStatus(job.agentId, { status: 'idle', jobId: null, note: 'cancelled' });
    this.publish('agent.job.updated', cancelled);
    this.publish('worker.updated', this.store.getState().workerStatus[job.agentId]);
    return cancelled;
  }
}

module.exports = { AgentJobManager };
