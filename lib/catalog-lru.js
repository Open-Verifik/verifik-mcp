"use strict";

const { CatalogCache, buildCatalogState } = require("./catalog");
const { createRedisClient } = require("./catalog-redis");
const { hashToken } = require("./request-context");

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 256;

/**
 * In-memory catalog cache keyed by sha256(token). The raw token is used only
 * to load the catalog, then dropped. Auth failures are cached the same way so
 * a rejected token is not sent to the API on every request.
 */
class CatalogLru {
	/**
	 * @param {{ ttlMs?: number, maxEntries?: number }} [options]
	 */
	constructor(options = {}) {
		this.ttlMs = options.ttlMs == null ? DEFAULT_TTL_MS : options.ttlMs;
		this.maxEntries = options.maxEntries > 0 ? options.maxEntries : DEFAULT_MAX_ENTRIES;
		this.redis = options.redis || null;
		if (!this.redis && options.redisUrl) {
			try {
				this.redis = createRedisClient(options.redisUrl);
			} catch {
				this.redis = null;
			}
		}
		/** @type {Map<string, { tokenHash: string, expiresAt: number, rejected: boolean, degraded: { code: string, status?: number } | null, catalogCache: import("./catalog").CatalogCache | null }>} */
		this.entries = new Map();
		/** @type {Map<string, Promise<unknown>>} */
		this.inflight = new Map();
	}

	/**
	 * @param {string} tokenHash
	 */
	redisKey(tokenHash) {
		return `verifik-mcp:catalog:${tokenHash}`;
	}

	/**
	 * @param {string} token
	 * @param {import("./types").McpConfig} baseConfig
	 */
	async get(token, baseConfig) {
		const tokenHash = hashToken(token);
		const cached = this.read(tokenHash);
		if (cached) return { ...cached, cacheHit: true };

		const pending = this.inflight.get(tokenHash);
		if (pending) {
			const shared = await pending;
			return { ...shared, cacheHit: true };
		}

		const promise = this.load(token, tokenHash, baseConfig).finally(() => {
			this.inflight.delete(tokenHash);
		});
		this.inflight.set(tokenHash, promise);
		const loaded = await promise;
		return { ...loaded, cacheHit: Boolean(loaded.fromRedis) };
	}

	/**
	 * @param {string} tokenHash
	 */
	read(tokenHash) {
		const entry = this.entries.get(tokenHash);
		if (!entry) return null;
		if (this.ttlMs > 0 && entry.expiresAt <= Date.now()) {
			this.entries.delete(tokenHash);
			return null;
		}
		this.entries.delete(tokenHash);
		this.entries.set(tokenHash, entry);
		return entry;
	}

	/**
	 * @param {string} token
	 * @param {string} tokenHash
	 * @param {import("./types").McpConfig} baseConfig
	 */
	async load(token, tokenHash, baseConfig) {
		const remote = await this.readRedis(token, tokenHash, baseConfig);
		if (remote) return remote;

		const config = {
			...baseConfig,
			token,
			tokenMissing: false,
			catalogRefreshMs: 0,
		};
		const catalogCache = new CatalogCache(config, { log: () => {} });
		await catalogCache.getState();

		const rejected = catalogCache.isAuthDegraded();
		const degraded = catalogCache.degraded
			? {
					code: catalogCache.degraded.code,
					status: catalogCache.degraded.status,
				}
			: null;

		if (catalogCache.degraded) {
			catalogCache.degraded = {
				code: catalogCache.degraded.code,
				status: catalogCache.degraded.status,
				retryable: catalogCache.degraded.retryable,
				message:
					catalogCache.degraded.code === "AuthError"
						? catalogCache.degraded.message
						: "The live catalog could not be loaded. Tools are from the bundled snapshot.",
				logMessage:
					catalogCache.degraded.code === "AuthError"
						? catalogCache.degraded.logMessage
						: "Catalog request failed. Using the bundled catalog snapshot.",
			};
		}

		catalogCache.config = {
			...config,
			token: "",
			tokenMissing: false,
		};

		const entry = {
			tokenHash,
			expiresAt: this.ttlMs > 0 ? Date.now() + this.ttlMs : Number.POSITIVE_INFINITY,
			rejected,
			degraded,
			catalogCache: rejected ? null : catalogCache,
		};

		if (this.ttlMs > 0) this.insert(tokenHash, entry);
		if (!rejected && catalogCache.state?.source === "live") {
			await this.writeRedis(token, tokenHash, catalogCache.state);
		}
		return entry;
	}

	/**
	 * @param {string} token
	 * @param {string} tokenHash
	 * @param {import("./types").McpConfig} baseConfig
	 */
	async readRedis(token, tokenHash, baseConfig) {
		if (!this.redis || !(this.ttlMs > 0)) return null;

		let raw;
		try {
			raw = await this.redis.get(this.redisKey(tokenHash));
		} catch {
			return null;
		}
		if (!raw || typeof raw !== "string") return null;
		if (token && raw.includes(token)) return null;

		let parsed;
		try {
			parsed = JSON.parse(raw);
		} catch {
			return null;
		}
		if (!Array.isArray(parsed.features)) return null;

		const granted = Array.isArray(parsed.grantedFeatureCodes)
			? new Set(parsed.grantedFeatureCodes.filter((code) => typeof code === "string" && code))
			: null;
		const config = {
			...baseConfig,
			token,
			tokenMissing: false,
			catalogRefreshMs: 0,
		};
		const catalogCache = new CatalogCache(config, { log: () => {} });
		catalogCache.state = buildCatalogState(parsed.features, config, granted, {
			source: "redis",
			loadedAt: parsed.savedAt || new Date().toISOString(),
			allFeatures: parsed.features,
		});
		catalogCache.config = {
			...config,
			token: "",
			tokenMissing: false,
		};

		const entry = {
			tokenHash,
			expiresAt: Date.now() + this.ttlMs,
			rejected: false,
			degraded: null,
			catalogCache,
			fromRedis: true,
		};
		this.insert(tokenHash, entry);
		return entry;
	}

	/**
	 * @param {string} token
	 * @param {string} tokenHash
	 * @param {{ allFeatures?: unknown[], features?: unknown[], grantedFeatureCodes?: Set<string> | null, loadedAt?: string }} state
	 */
	async writeRedis(token, tokenHash, state) {
		if (!this.redis || !(this.ttlMs > 0)) return;

		const payload = JSON.stringify({
			savedAt: state.loadedAt || new Date().toISOString(),
			features: state.allFeatures || state.features || [],
			grantedFeatureCodes: state.grantedFeatureCodes ? [...state.grantedFeatureCodes] : null,
		});
		if (token && payload.includes(token)) return;

		try {
			await this.redis.set(this.redisKey(tokenHash), payload, Math.max(1, Math.ceil(this.ttlMs / 1000)));
		} catch {
			// Memory remains the catalog of record when Redis is down.
		}
	}

	/**
	 * @param {string} tokenHash
	 * @param {{ tokenHash: string, expiresAt: number, rejected: boolean, degraded: { code: string, status?: number } | null, catalogCache: import("./catalog").CatalogCache | null }} entry
	 */
	insert(tokenHash, entry) {
		this.entries.delete(tokenHash);
		this.entries.set(tokenHash, entry);
		while (this.entries.size > this.maxEntries) {
			const oldest = this.entries.keys().next().value;
			if (oldest === undefined) break;
			this.entries.delete(oldest);
		}
	}
}

module.exports = {
	DEFAULT_TTL_MS,
	DEFAULT_MAX_ENTRIES,
	CatalogLru,
};
