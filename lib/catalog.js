"use strict";

const path = require("node:path");

const { mapPool } = require("./async-pool");
const { fetchGrantedFeatureCodes, resolvePageConcurrency } = require("./client-features");
const { readDiskCache, writeDiskCache } = require("./catalog-disk-cache");
const { filterFeatures } = require("./filters");
const { buildToolRegistry, toMcpToolDefinition } = require("./tool-schema");
const {
	HttpRequestError,
	fetchWithDeadline,
	resolveCatalogTimeoutMs,
} = require("./http-retry");
const { buildAuthFailureMessage, buildAuthLogMessage } = require("./auth-guidance");
const { resolveBearerToken } = require("./request-context");

const CATALOG_PATH = "/v2/app-features/my-list";
const PAGE_LIMIT = 500;
const SNAPSHOT_PATH = path.join(__dirname, "../data/catalog-snapshot.json");

/**
 * @param {import("./types").McpConfig} config
 */
const fetchCatalogPage = async (config, page = 1) => {
	const url = new URL(`${config.apiBase}${CATALOG_PATH}`);
	url.searchParams.set("page", String(page));
	url.searchParams.set("limit", String(PAGE_LIMIT));

	const response = await fetchWithDeadline(
		url,
		{
			method: "GET",
			headers: {
				Authorization: `Bearer ${resolveBearerToken(config)}`,
				Accept: "application/json",
			},
		},
		{
			timeoutMs: resolveCatalogTimeoutMs(config),
			retryDelayMs: config.catalogRetryDelayMs,
		}
	);

	const body = await readResponseBody(response);

	if (response.status === 401 || response.status === 403) {
		throw new HttpRequestError(`Catalog request failed (${response.status})`, {
			status: response.status,
			code: "AuthError",
			retryable: false,
		});
	}

	if (!response.ok) {
		const code = response.status === 429 ? "RateLimited" : "UpstreamError";
		throw new HttpRequestError(`Catalog request failed (${response.status}): ${formatBodyForError(body)}`, {
			status: response.status,
			code,
			retryable: response.status === 429 || response.status >= 500,
		});
	}

	return normalizeCatalogResponse(body);
};

/**
 * @param {unknown} body
 */
const normalizeCatalogResponse = (body) => {
	const payload = body && typeof body === "object" ? body : {};
	const data = Array.isArray(payload.data)
		? payload.data
		: Array.isArray(payload.data?.docs)
			? payload.data.docs
			: [];

	return {
		features: data,
		page: Number(payload.page) || 1,
		pages: Number(payload.pages) || 1,
		total: Number(payload.total) || data.length,
	};
};

/**
 * @param {import("./types").McpConfig} config
 */
const fetchAllCatalogFeatures = async (config) => {
	const firstPage = await fetchCatalogPage(config, 1);
	const features = [...firstPage.features];
	const rest = [];

	for (let page = firstPage.page + 1; page <= firstPage.pages; page += 1) rest.push(page);

	const pages = await mapPool(rest, resolvePageConcurrency(config), (page) => fetchCatalogPage(config, page));
	for (const nextPage of pages) features.push(...nextPage.features);

	return features;
};

/**
 * @param {import("./types").McpConfig} config
 * @returns {Promise<Set<string>|null>}
 */
const loadGrantedFeatureCodes = async (config) => {
	try {
		return await fetchGrantedFeatureCodes(config);
	} catch {
		return null;
	}
};

/**
 * @param {import("./types").AppFeature[]} features
 * @param {import("./types").McpConfig} config
 * @param {Set<string>|null} grantedFeatureCodes
 * @param {{ source: string, loadedAt?: string, allFeatures?: import("./types").AppFeature[] }} meta
 */
const buildCatalogState = (features, config, grantedFeatureCodes, meta) => {
	const filteredFeatures = filterFeatures(features, config, grantedFeatureCodes);
	const registry = buildToolRegistry(filteredFeatures);
	const tools = [];

	for (const [toolName, feature] of registry.toolNameToFeature.entries()) {
		tools.push(toMcpToolDefinition(feature, toolName));
	}

	return {
		features: filteredFeatures,
		allFeatures: meta.allFeatures || features,
		tools,
		registry,
		grantedFeatureCodes,
		loadedAt: meta.loadedAt || new Date().toISOString(),
		source: meta.source,
	};
};

/**
 * @param {import("./types").McpConfig} config
 */
const loadCatalogState = async (config) => {
	if (!resolveBearerToken(config)) {
		throw new HttpRequestError("VERIFIK_API_TOKEN is not set", {
			status: 0,
			code: "AuthError",
			retryable: false,
		});
	}

	const [allFeatures, grantedFeatureCodes] = await Promise.all([
		fetchAllCatalogFeatures(config),
		loadGrantedFeatureCodes(config),
	]);

	return buildCatalogState(allFeatures, config, grantedFeatureCodes, {
		source: "live",
		allFeatures,
	});
};

const readSnapshot = () => {
	// Lazy require so unit tests that never fall back do not pay the parse cost
	// more than once. The snapshot ships in the npm package.
	return require(SNAPSHOT_PATH);
};

/**
 * @param {import("./types").McpConfig} config
 */
const loadSnapshotCatalogState = (config) => {
	const snapshot = readSnapshot();
	const features = Array.isArray(snapshot.features) ? snapshot.features : [];
	const state = buildCatalogState(features, config, null, {
		source: "snapshot",
		loadedAt: new Date().toISOString(),
		allFeatures: features,
	});
	state.snapshotGeneratedAt = snapshot.generatedAt || null;
	return state;
};

/**
 * @param {Response} response
 */
const readResponseBody = async (response) => {
	const contentType = response.headers.get("content-type") || "";

	if (contentType.includes("application/json")) {
		return response.json();
	}

	return response.text();
};

/**
 * @param {unknown} body
 */
const formatBodyForError = (body) => {
	if (typeof body === "string") return body.slice(0, 500);
	try {
		return JSON.stringify(body).slice(0, 500);
	} catch {
		return "unknown_error";
	}
};

/**
 * @param {{ tools?: { name: string }[] } | null | undefined} state
 */
const toolSignature = (state) => {
	if (!state?.tools) return "";
	return state.tools
		.map((tool) => tool.name)
		.sort()
		.join("\n");
};

/**
 * @param {unknown} error
 */
const describeCatalogFailure = (error) => {
	if (error instanceof HttpRequestError && error.code === "AuthError") {
		return {
			code: "AuthError",
			status: error.status,
			retryable: false,
			message: buildAuthFailureMessage({ status: error.status }),
			logMessage: buildAuthLogMessage({ status: error.status }),
		};
	}

	if (error instanceof HttpRequestError && error.code === "Timeout") {
		return {
			code: "Timeout",
			status: 0,
			retryable: true,
			message: "The live catalog timed out. Tools are from the bundled snapshot.",
			logMessage: "Catalog request timed out. Using the bundled catalog snapshot.",
		};
	}

	const message = error instanceof Error ? error.message : String(error);
	return {
		code: error instanceof HttpRequestError ? error.code : "UpstreamError",
		status: error instanceof HttpRequestError ? error.status : 0,
		retryable: true,
		message: "The live catalog could not be loaded. Tools are from the bundled snapshot.",
		logMessage: `Catalog request failed (${message}). Using the bundled catalog snapshot.`,
	};
};

class CatalogCache {
	/**
	 * @param {import("./types").McpConfig} config
	 * @param {{ log?: (message: string) => void }} [options]
	 */
	constructor(config, options = {}) {
		this.config = config;
		this.state = null;
		this.degraded = null;
		this.loadingPromise = null;
		this.listeners = new Set();
		this.announced = false;
		this.partialListServed = false;
		this.diskCache = options.diskCache === true;
		this.listWaitMs =
			Number.isFinite(options.listWaitMs) && options.listWaitMs >= 0
				? options.listWaitMs
				: Number.isFinite(config.catalogListWaitMs)
					? config.catalogListWaitMs
					: 1500;
		this.log = options.log || (() => {});
	}

	/**
	 * Serve a fresh on-disk catalog without waiting for the network.
	 * The token is not read back from disk; only the feature payload is.
	 */
	hydrateFromDisk() {
		if (!this.diskCache) return false;
		const cached = readDiskCache({ ...this.config, diskCache: true });
		if (!cached) return false;

		const state = buildCatalogState(cached.features, this.config, cached.grantedFeatureCodes, {
			source: "disk",
			loadedAt: cached.savedAt,
			allFeatures: cached.features,
		});
		this.commitState(state, null);
		return true;
	}

	/**
	 * Start a live load if one is not already running. Does not block the caller
	 * beyond returning the in-flight promise.
	 */
	beginLoad() {
		if (this.loadingPromise) return this.loadingPromise;
		this.loadingPromise = this.loadFresh().finally(() => {
			this.loadingPromise = null;
		});
		return this.loadingPromise;
	}

	shouldRefresh(forceRefresh = false) {
		if (forceRefresh || !this.state) return true;
		if (!(this.config.catalogRefreshMs > 0)) return false;
		return Date.now() - Date.parse(this.state.loadedAt) >= this.config.catalogRefreshMs;
	}

	/**
	 * tools/list waits only a short time so stdio initialize stays inside the
	 * client timeout. A later list_changed notification delivers the full set.
	 */
	async getStateForList() {
		if (this.state && !this.shouldRefresh()) return this.state;

		const pending = this.loadingPromise || this.beginLoad();
		if (this.state && !this.shouldRefresh()) return this.state;

		let timer;
		const timeout = new Promise((resolve) => {
			timer = setTimeout(resolve, Math.max(0, this.listWaitMs));
		});
		await Promise.race([pending.catch(() => undefined), timeout]);
		clearTimeout(timer);

		if (this.state) return this.state;
		this.partialListServed = true;
		return null;
	}

	/**
	 * @param {() => void} listener
	 */
	onToolsChanged(listener) {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	emitToolsChanged() {
		for (const listener of this.listeners) listener();
	}

	isAuthDegraded() {
		return this.degraded?.code === "AuthError";
	}

	/**
	 * @param {{ features: unknown[], tools: { name: string }[], source: string }} next
	 * @param {ReturnType<typeof describeCatalogFailure> | null} degraded
	 */
	commitState(next, degraded) {
		const previous = this.state;
		const changed = Boolean(previous) && toolSignature(previous) !== toolSignature(next);
		const firstAfterPartial = !previous && this.partialListServed;
		this.state = next;
		this.degraded = degraded;

		if (degraded) {
			if (!this.announced) {
				this.announced = true;
				this.log(degraded.logMessage);
			}
		} else {
			this.announced = false;
		}

		if (changed || firstAfterPartial) {
			this.partialListServed = false;
			this.emitToolsChanged();
		}
		return next;
	}

	async getState(forceRefresh = false) {
		if (!this.shouldRefresh(forceRefresh)) return this.state;
		if (this.loadingPromise) return this.loadingPromise;
		return this.beginLoad();
	}

	async loadFresh() {
		const previous = this.state;

		try {
			const state = await loadCatalogState(this.config);
			if (this.diskCache && state.source === "live") {
				writeDiskCache(
					{ ...this.config, diskCache: true },
					state.allFeatures || state.features,
					state.grantedFeatureCodes
				);
			}
			return this.commitState(state, null);
		} catch (error) {
			const authFailure = error instanceof HttpRequestError && error.code === "AuthError";
			if (!authFailure && previous && (previous.source === "live" || previous.source === "disk")) {
				return previous;
			}

			const snapshot = loadSnapshotCatalogState(this.config);
			return this.commitState(snapshot, describeCatalogFailure(error));
		}
	}

	findFeatureByCode(code) {
		if (!this.state) return null;
		return this.state.features.find((feature) => feature.code === code) || null;
	}

	resolveFeatureByToolName(toolName) {
		if (!this.state) return null;
		return this.state.registry.toolNameToFeature.get(toolName) || null;
	}
}

module.exports = {
	CATALOG_PATH,
	SNAPSHOT_PATH,
	fetchCatalogPage,
	fetchAllCatalogFeatures,
	loadCatalogState,
	loadSnapshotCatalogState,
	buildCatalogState,
	CatalogCache,
	normalizeCatalogResponse,
	toolSignature,
	describeCatalogFailure,
};
