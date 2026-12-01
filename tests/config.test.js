"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { loadConfig, loadHttpSettings, DEFAULT_RATE_LIMIT_RPM, DEFAULT_CATALOG_CACHE_TTL_MS } = require("../lib/config");

describe("config", () => {
	const originalToken = process.env.VERIFIK_API_TOKEN;

	beforeEach(() => {
		delete process.env.VERIFIK_API_TOKEN;
	});

	afterEach(() => {
		if (originalToken === undefined) {
			delete process.env.VERIFIK_API_TOKEN;
			return;
		}

		process.env.VERIFIK_API_TOKEN = originalToken;
	});

	it("starts without a token so the MCP handshake can explain how to set one", () => {
		const config = loadConfig();
		assert.equal(config.token, "");
		assert.equal(config.tokenMissing, true);
	});

	it("defaults the catalog timeout to 15 seconds", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		delete process.env.VERIFIK_MCP_CATALOG_TIMEOUT_MS;

		const config = loadConfig();
		assert.equal(config.catalogTimeoutMs, 15000);
		assert.equal(config.tokenMissing, false);
	});

	it("loads the catalog timeout from VERIFIK_MCP_CATALOG_TIMEOUT_MS", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		process.env.VERIFIK_MCP_CATALOG_TIMEOUT_MS = "2500";

		const config = loadConfig();
		assert.equal(config.catalogTimeoutMs, 2500);

		delete process.env.VERIFIK_MCP_CATALOG_TIMEOUT_MS;
	});

	it("loads request timeout from VERIFIK_MCP_REQUEST_TIMEOUT_MS", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		process.env.VERIFIK_MCP_REQUEST_TIMEOUT_MS = "120000";

		const config = loadConfig();
		assert.equal(config.requestTimeoutMs, 120000);

		delete process.env.VERIFIK_MCP_REQUEST_TIMEOUT_MS;
	});

	it("defaults smartCheckOnly to false when env is unset", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		delete process.env.VERIFIK_MCP_SMARTCHECK_ONLY;

		const config = loadConfig();
		assert.equal(config.smartCheckOnly, false);
	});

	it("defaults read-only mode to off and honors VERIFIK_MCP_READ_ONLY", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		delete process.env.VERIFIK_MCP_READ_ONLY;
		assert.equal(loadConfig().readOnly, false);

		process.env.VERIFIK_MCP_READ_ONLY = "true";
		assert.equal(loadConfig().readOnly, true);
		delete process.env.VERIFIK_MCP_READ_ONLY;
	});

	it("can omit the process token for the multi-tenant HTTP server", () => {
		process.env.VERIFIK_API_TOKEN = "process-token";
		const config = loadConfig({ omitToken: true });
		assert.equal(config.token, "");
		assert.equal(config.tokenMissing, true);
		assert.equal(loadConfig().token, "process-token");
	});

	it("defaults hosted HTTP limits without reading the process token", () => {
		process.env.VERIFIK_API_TOKEN = "process-token";
		const keys = [
			"PORT",
			"VERIFIK_MCP_HTTP_PORT",
			"VERIFIK_MCP_HTTP_HOST",
			"VERIFIK_MCP_CATALOG_CACHE_TTL_MS",
			"VERIFIK_MCP_CATALOG_CACHE_MAX",
			"VERIFIK_MCP_RATE_LIMIT_RPM",
			"VERIFIK_MCP_MAX_BODY_BYTES",
			"VERIFIK_MCP_CORS_ORIGINS",
			"VERIFIK_MCP_MAX_RESULT_CHARS",
		];
		const saved = new Map(keys.map((key) => [key, process.env[key]]));
		for (const key of keys) delete process.env[key];

		try {
			const settings = loadHttpSettings();
			assert.equal(settings.port, 8080);
			assert.equal(settings.host, "0.0.0.0");
			assert.equal(settings.catalogTtlMs, DEFAULT_CATALOG_CACHE_TTL_MS);
			assert.equal(settings.rateLimitRpm, DEFAULT_RATE_LIMIT_RPM);
			assert.equal(settings.corsOrigins.length, 0);
			assert.equal(settings.maxResultChars, 45_000);
			assert.equal(settings.maxBodyBytes, 12 * 1024 * 1024);
		} finally {
			for (const [key, value] of saved) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		}
	});

	it("honors VERIFIK_MCP_SMARTCHECK_ONLY=true when set", () => {
		process.env.VERIFIK_API_TOKEN = "test-token";
		process.env.VERIFIK_MCP_SMARTCHECK_ONLY = "true";

		const config = loadConfig();
		assert.equal(config.smartCheckOnly, true);

		delete process.env.VERIFIK_MCP_SMARTCHECK_ONLY;
	});
});
