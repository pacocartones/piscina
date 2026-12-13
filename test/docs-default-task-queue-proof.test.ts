import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Piscina, { ArrayTaskQueue, FixedQueue } from '..';

// Throw-away proof: the README names the default task queue; check that a pool
// created without `taskQueue` queues its tasks in that class.
test('README default task queue is the one a pool uses', async () => {
  const readme = readFileSync(resolve(__dirname, '..', 'README.md'), 'utf8');
  const match = /`(\w+)` \((?:the |current )?default[^)]*\)/.exec(readme);
  assert.ok(match, 'README names a default task queue');
  const documented = match[1];

  const used = new Set<string>();
  const restore: Array<() => void> = [];
  for (const [name, Queue] of Object.entries({ ArrayTaskQueue, FixedQueue })) {
    for (const method of ['push', 'unshift']) {
      const proto = Queue.prototype as any;
      const original = proto[method];
      proto[method] = function (this: unknown, ...args: unknown[]) {
        used.add(name);
        return original.apply(this, args);
      };
      restore.push(() => { proto[method] = original; });
    }
  }

  try {
    const pool = new Piscina({
      filename: resolve(__dirname, 'fixtures/wait-for-notify.ts'),
      minThreads: 1,
      maxThreads: 1
    });
    const buffers = [
      new Int32Array(new SharedArrayBuffer(4)),
      new Int32Array(new SharedArrayBuffer(4))
    ];
    const results = buffers.map((buffer) => pool.run(buffer));
    assert.strictEqual(pool.queueSize, 1);
    for (const buffer of buffers) {
      Atomics.store(buffer, 0, 1);
      Atomics.notify(buffer, 0, 1);
    }
    await Promise.all(results);
    await pool.destroy();
  } finally {
    for (const undo of restore) undo();
  }

  assert.deepStrictEqual([...used], [documented]);
});
