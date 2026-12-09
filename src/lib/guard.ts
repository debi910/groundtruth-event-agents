/** Small in-memory LRU cache and fixed-window rate limiter (per server instance). */
export class LRU<V> {
  private map = new Map<string, V>();
  constructor(private max = 100) {}
  get(k: string): V | undefined {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: V) {
    this.map.delete(k);
    this.map.set(k, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size() {
    return this.map.size;
  }
}

export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private limit = 8, private windowMs = 60_000) {}
  check(key: string, now = Date.now()): { ok: boolean; retryAfter: number } {
    const h = this.hits.get(key);
    if (!h || now >= h.reset) {
      this.hits.set(key, { n: 1, reset: now + this.windowMs });
      return { ok: true, retryAfter: 0 };
    }
    if (h.n >= this.limit) return { ok: false, retryAfter: Math.ceil((h.reset - now) / 1000) };
    h.n++;
    return { ok: true, retryAfter: 0 };
  }
}
