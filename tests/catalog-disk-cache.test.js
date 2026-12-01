"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { CatalogCache } = require("../lib/catalog");
const { cacheFilePath } = require("../lib/catalog-disk-cache");

const feature = {
	code: "colombia_api_identity_lookup",
	name: "Colombia - Colombian Citizen",
	url: "v2/co/cedula",
	method: "GET",
	smartCheckEnabled: true,
	country: "Colombia",
	dependencies: [{ field: "documentNumber", type: "String", required: true }],
};

const jsonResponse = (body) => ({
	ok: true,
	status: 200,
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

describe("catalog disk cache", () => {
	let directory;
	let originalFetch;
	const saved = new Map();

	beforeEach(() => {
		directory = fs.mkdtempSync(path.join(os.tmpdir(), "verifik-mcp-cache-"));
		originalFetch = global.fetch;
		for (const key of ["VERIFIK_MCP_CACHE_DIR", "VERIFIK_MCP_DISK_CACHE", "VERIFIK_MCP_CATALOG_DISK_TTL_MS"]) {
			saved.set(key, process.env[key]);
		}
		process.env.VERIFIK_MCP_CACHE_DIR = directory;
		process.env.VERIFIK_MCP_DISK_CACHE = "1";
		delete process.env.VERIFIK_MCP_CATALOG_DISK_TTL_MS;
	});

	afterEach(() => {
		global.fetch = originalFetch;
		fs.rmSync(directory, { recursive: true, force: true });
		for (const [key, value] of saved) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});

	const config = () => ({
		apiBase: "https://api.verifik.co",
		token: "disk-cache-token-value",
		smartCheckOnly: false,
		countryFilter: [],
		baseCategoryFilter: [],
		codeAllowlist: [],
		catalogRefreshMs: 0,
		catalogTimeoutMs: 1000,
		catalogRetryDelayMs: 0,
		requestTimeoutMs: 1000,
		catalogPageConcurrency: 5,
	});

	it("restarts from disk without storing the token", async () => {
		let calls = 0;
		global.fetch = async (url) => {
			calls += 1;
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ data: [feature], page: 1, pages: 1, total: 1 });
		};

		const first = new CatalogCache(config(), { diskCache: true, log: () => {} });
		const loaded = await first.getState();
		assert.equal(loaded.source, "live");
		assert.equal(loaded.tools[0].name, "colombia_api_identity_lookup");
		assert.ok(calls >= 2);

		const file = cacheFilePath({ ...config(), diskCache: true });
		const raw = fs.readFileSync(file, "utf8");
		assert.equal(raw.includes("disk-cache-token-value"), false);
		assert.equal(path.basename(file).includes("disk-cache-token-value"), false);
		assert.match(path.basename(file), /^[a-f0-9]{64}\.json$/);

		const callsAfterWrite = calls;
		const second = new CatalogCache(config(), { diskCache: true, log: () => {} });
		assert.equal(second.hydrateFromDisk(), true);
		assert.equal(second.state.source, "disk");
		assert.equal(second.state.tools[0].name, "colombia_api_identity_lookup");
		assert.equal(calls, callsAfterWrite);
	});

	it("ignores an expired disk cache", async () => {
		global.fetch = async () => jsonResponse({ data: [feature], page: 1, pages: 1, total: 1 });
		const cache = new CatalogCache(config(), { diskCache: true, log: () => {} });
		await cache.getState();

		const file = cacheFilePath({ ...config(), diskCache: true });
		const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
		parsed.savedAt = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
		fs.writeFileSync(file, JSON.stringify(parsed));

		const second = new CatalogCache(config(), { diskCache: true, log: () => {} });
		assert.equal(second.hydrateFromDisk(), false);
	});
});
