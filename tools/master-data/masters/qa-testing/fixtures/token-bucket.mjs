export class TokenBucket {
  constructor({ capacity, refillPerSec, now = () => Date.now() }) {
    if (!(capacity > 0)) throw new RangeError('capacity must be positive');
    if (!(refillPerSec > 0)) throw new RangeError('refillPerSec must be positive');
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.tokens = capacity;
    this.last = now();
  }

  _refill() {
    const t = this.now();
    const elapsed = Math.max(0, t - this.last) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSec);
    this.last = t;
  }

  tryTake(n = 1) {
    if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
    this._refill();
    if (n > this.capacity || this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }

  retryAfterMs(n = 1) {
    this._refill();
    if (this.tokens >= n) return 0;
    return Math.ceil(((n - this.tokens) / this.refillPerSec) * 1000);
  }
}
