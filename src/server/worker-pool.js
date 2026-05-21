const crypto = require('node:crypto');

class AgentWorkerPool {
  constructor({ agents = ['love', 'truth', 'conviction', 'bruce'], invoke }) {
    if (!invoke) throw new Error('AgentWorkerPool requires invoke');
    this.invoke = invoke;
    this.workers = new Map();
    for (const agentId of agents) this.ensureWorker(agentId);
  }

  ensureWorker(agentId) {
    if (!this.workers.has(agentId)) {
      this.workers.set(agentId, {
        agentId,
        queue: [],
        running: null,
        draining: false,
        processed: 0,
        failed: 0,
        cancelled: 0,
        workerStarts: 0,
        lastError: '',
        updatedAt: new Date().toISOString(),
      });
    }
    return this.workers.get(agentId);
  }

  enqueue({ agentId, prompt = '', payload = {} }) {
    const worker = this.ensureWorker(agentId);
    const controller = new AbortController();
    const task = {
      id: `pooltask-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      agentId,
      prompt,
      payload,
      controller,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
    task.promise = new Promise((resolve, reject) => {
      task.resolve = resolve;
      task.reject = reject;
    });
    worker.queue.push(task);
    worker.updatedAt = new Date().toISOString();
    this.drain(agentId);
    return { id: task.id, promise: task.promise, signal: controller.signal };
  }

  cancel(taskId) {
    for (const worker of this.workers.values()) {
      const queuedIndex = worker.queue.findIndex((task) => task.id === taskId);
      if (queuedIndex >= 0) {
        const [task] = worker.queue.splice(queuedIndex, 1);
        task.status = 'cancelled';
        task.controller.abort();
        worker.cancelled += 1;
        worker.updatedAt = new Date().toISOString();
        task.reject(new Error('Worker task cancelled'));
        return true;
      }
      if (worker.running?.id === taskId) {
        worker.running.status = 'cancelled';
        worker.running.controller.abort();
        return true;
      }
    }
    return false;
  }

  getStatus() {
    const out = {};
    for (const [agentId, worker] of this.workers.entries()) {
      out[agentId] = {
        agentId,
        status: worker.running ? 'busy' : 'idle',
        runningTaskId: worker.running?.id || null,
        queueDepth: worker.queue.length,
        processed: worker.processed,
        failed: worker.failed,
        cancelled: worker.cancelled,
        workerStarts: worker.workerStarts,
        lastError: worker.lastError,
        updatedAt: worker.updatedAt,
      };
    }
    return out;
  }

  async drain(agentId) {
    const worker = this.ensureWorker(agentId);
    if (worker.draining) return;
    worker.draining = true;
    if (worker.workerStarts === 0) worker.workerStarts = 1;
    while (worker.queue.length) {
      const task = worker.queue.shift();
      worker.running = task;
      task.status = 'running';
      worker.updatedAt = new Date().toISOString();
      try {
        if (task.controller.signal.aborted) throw new Error('Worker task cancelled');
        const result = await this.invoke({ agentId, prompt: task.prompt, signal: task.controller.signal, task, payload: task.payload });
        if (task.controller.signal.aborted) throw new Error('Worker task cancelled');
        task.status = 'completed';
        worker.processed += 1;
        task.resolve(result);
      } catch (err) {
        if (task.controller.signal.aborted || task.status === 'cancelled') {
          task.status = 'cancelled';
          worker.cancelled += 1;
        } else {
          task.status = 'failed';
          worker.failed += 1;
          worker.lastError = err.message;
        }
        task.reject(err);
      } finally {
        worker.running = null;
        worker.updatedAt = new Date().toISOString();
      }
    }
    worker.draining = false;
    worker.updatedAt = new Date().toISOString();
  }
}

module.exports = { AgentWorkerPool };
