import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateLimiter } from '../../src/agents/myStrike.js';

describe('RateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('lets the first call through at once and spaces the next by 1/rps', async () => {
    const limiter = new RateLimiter(2); // 2 per second = 500 ms apart
    await limiter.wait();

    let done = false;
    const next = limiter.wait().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await next;
    expect(done).toBe(true);
  });

  it('does not wait when enough time has already passed', async () => {
    const limiter = new RateLimiter(1);
    await limiter.wait();
    vi.advanceTimersByTime(2000);
    let done = false;
    void limiter.wait().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});
