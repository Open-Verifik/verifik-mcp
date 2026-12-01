"use strict";

/**
 * Fixed-window counter keyed by an opaque id (the sha256 of a token, never the token).
 */
class TokenRateLimiter {
	/**
	 * @param {{ limit: number, windowMs?: number, maxBuckets?: number, now?: () => number }} options
	 */
	constructor(options) {
		this.limit = options.limit;
		this.windowMs = options.windowMs || 60_000;
		this.maxBuckets = options.maxBuckets || 10_000;
		this.now = options.now || Date.now;
		/** @type {Map<string, { windowStart: number, count: number }>} */
		this.buckets = new Map();
	}

	/**
	 * @param {string} key
	 * @returns {{ allowed: boolean, retryAfterSeconds: number }}
	 */
	check(key) {
		if (!this.limit || this.limit < 0) {
			return { allowed: true, retryAfterSeconds: 0 };
		}

		const now = this.now();
		let bucket = this.buckets.get(key);

		if (!bucket || now - bucket.windowStart >= this.windowMs) {
			bucket = { windowStart: now, count: 0 };
			this.buckets.delete(key);
			this.buckets.set(key, bucket);
		}

		bucket.count += 1;

		if (this.buckets.size > this.maxBuckets) {
			this.evict(now);
		}

		if (bucket.count > this.limit) {
			const retryAfterMs = bucket.windowStart + this.windowMs - now;
			return {
				allowed: false,
				retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
			};
		}

		return { allowed: true, retryAfterSeconds: 0 };
	}

	/**
	 * @param {number} now
	 */
	evict(now) {
		for (const [key, bucket] of this.buckets) {
			if (now - bucket.windowStart >= this.windowMs) this.buckets.delete(key);
		}
	}
}

module.exports = {
	TokenRateLimiter,
};
