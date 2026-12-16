"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");

const { CatalogLru } = require("../lib/catalog-lru");
const { decodeOne, encodeCommand } = require("../lib/catalog-redis");

const feature = {
	code: "alpha_lookup",
	name: "Alpha",
	url: "v2/alpha",
	method: "GET",
	dependencies: [{ field: "documentNumber", type: "String", required: true }],
};

describe("redis catalog cache", () => {
	it("decodes bulk string and null replies", () => {
		const hit = decodeOne("$5\r\nhello\r\n");
		assert.equal(hit.value, "hello");
		assert.equal(hit.rest, "");
		const miss = decodeOne("$-1\r\n");
		assert.equal(miss.value, null);
	});

	it("serves a later token from Redis without a second catalog fetch", async () => {
		const store = new Map();
		const redis = {
			async get(key) {
				return store.has(key) ? store.get(key) : null;
			},
			async set(key, value) {
				assert.equal(value.includes("tenant-token-abc"), false);
				store.set(key, value);
			},
		};

		let fetches = 0;
		const originalFetch = global.fetch;
		global.fetch = async (url) => {
			fetches += 1;
			const target = String(url);
			if (target.includes("/v2/client-features")) {
				return {
					ok: true,
					headers: { get: () => "application/json" },
					json: async () => ({ data: [], page: 1, pages: 1 }),
				};
			}
			return {
				ok: true,
				headers: { get: () => "application/json" },
				json: async () => ({ data: [feature], page: 1, pages: 1, total: 1 }),
			};
		};

		try {
			const baseConfig = {
				apiBase: "https://api.verifik.co",
				token: "",
				tokenMissing: true,
				smartCheckOnly: false,
				countryFilter: [],
				baseCategoryFilter: [],
				codeAllowlist: [],
				catalogRefreshMs: 0,
				catalogTimeoutMs: 1000,
				catalogRetryDelayMs: 0,
				requestTimeoutMs: 1000,
			};
			const first = new CatalogLru({ ttlMs: 60_000, maxEntries: 4, redis });
			const cold = await first.get("tenant-token-abc", baseConfig);
			assert.equal(cold.cacheHit, false);
			assert.equal(cold.catalogCache.state.tools[0].name, "alpha_lookup");
			assert.equal(store.size, 1);

			const second = new CatalogLru({ ttlMs: 60_000, maxEntries: 4, redis });
			const warm = await second.get("tenant-token-abc", baseConfig);
			assert.equal(warm.cacheHit, true);
			assert.equal(warm.catalogCache.state.source, "redis");
			assert.equal(warm.catalogCache.state.tools[0].name, "alpha_lookup");
			assert.equal(fetches, 2);
		} finally {
			global.fetch = originalFetch;
		}
	});

	it("round-trips GET and SET against a local Redis-shaped server", async () => {
		const store = new Map();

		const readCommand = (buffer) => {
			if (!buffer.startsWith("*")) return null;
			const headerEnd = buffer.indexOf("\r\n");
			if (headerEnd < 0) return null;
			const count = Number(buffer.slice(1, headerEnd));
			let offset = headerEnd + 2;
			const parts = [];
			for (let index = 0; index < count; index += 1) {
				if (buffer[offset] !== "$") return null;
				const lengthEnd = buffer.indexOf("\r\n", offset);
				if (lengthEnd < 0) return null;
				const length = Number(buffer.slice(offset + 1, lengthEnd));
				const start = lengthEnd + 2;
				if (buffer.length < start + length + 2) return null;
				parts.push(buffer.slice(start, start + length));
				offset = start + length + 2;
			}
			return { parts, rest: buffer.slice(offset) };
		};

		const server = net.createServer((socket) => {
			let buffer = "";
			socket.on("data", (chunk) => {
				buffer += chunk.toString("utf8");
				while (buffer.length) {
					const command = readCommand(buffer);
					if (!command) return;
					buffer = command.rest;
					const [name, key, value] = command.parts;
					if (name === "SET") {
						store.set(key, value);
						socket.write("+OK\r\n");
						continue;
					}
					if (name === "GET") {
						const stored = store.get(key);
						socket.write(stored == null ? "$-1\r\n" : `$${Buffer.byteLength(stored)}\r\n${stored}\r\n`);
						continue;
					}
					if (name === "DEL") {
						const removed = store.delete(key) ? 1 : 0;
						socket.write(`:${removed}\r\n`);
						continue;
					}
					if (name === "GETDEL") {
						socket.write("-ERR unknown command 'GETDEL'\r\n");
					}
				}
			});
		});

		await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
		const { port } = server.address();
		const { createRedisClient } = require("../lib/catalog-redis");
		const client = createRedisClient(`redis://127.0.0.1:${port}`);

		try {
			await client.set("verifik-mcp:catalog:abc", "{\"features\":[]}", 30);
			assert.equal(await client.get("verifik-mcp:catalog:abc"), "{\"features\":[]}");
			assert.equal(await client.get("missing"), null);
			assert.equal(await client.getdel("verifik-mcp:catalog:abc"), "{\"features\":[]}");
			assert.equal(await client.get("verifik-mcp:catalog:abc"), null);
			assert.equal(encodeCommand(["PING"]).startsWith("*1"), true);
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});
});
