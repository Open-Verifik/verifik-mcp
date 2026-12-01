"use strict";

/**
 * Run `worker` over `items` with at most `limit` calls in flight.
 * Results keep the input order. The first rejection fails the pool.
 *
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
const mapPool = async (items, limit, worker) => {
	if (!items.length) return [];

	const results = new Array(items.length);
	const width = Math.max(1, Math.min(items.length, Math.floor(limit) || 1));
	let cursor = 0;

	const run = async () => {
		while (cursor < items.length) {
			const index = cursor;
			cursor += 1;
			results[index] = await worker(items[index], index);
		}
	};

	await Promise.all(Array.from({ length: width }, () => run()));
	return results;
};

module.exports = {
	mapPool,
};
