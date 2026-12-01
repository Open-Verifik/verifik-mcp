"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { hashToken } = require("./request-context");

const DEFAULT_DISK_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Disk cache is opt-in for a process (`diskCache: true` on the stdio server)
 * and can be turned off with VERIFIK_MCP_DISK_CACHE=0.
 * @param {{ token?: string, diskCache?: boolean }} config
 */
const diskCacheEnabled = (config) => {
	if (config?.diskCache === false) return false;
	const flag = process.env.VERIFIK_MCP_DISK_CACHE;
	if (flag != null && String(flag).trim() !== "") {
		const normalized = String(flag).trim().toLowerCase();
		if (["0", "false", "no", "off"].includes(normalized)) return false;
		if (["1", "true", "yes", "on"].includes(normalized)) return Boolean(config?.token);
	}
	return Boolean(config?.token);
};

const cacheDirectory = () => {
	const override = String(process.env.VERIFIK_MCP_CACHE_DIR || "").trim();
	if (override) return override;
	return path.join(os.homedir(), ".cache", "verifik-mcp");
};

const diskTtlMs = () => {
	const raw = process.env.VERIFIK_MCP_CATALOG_DISK_TTL_MS;
	if (raw == null || String(raw).trim() === "") return DEFAULT_DISK_TTL_MS;
	const parsed = Number.parseInt(String(raw), 10);
	if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_DISK_TTL_MS;
	return parsed;
};

/**
 * Filename is a hash of the token plus non-secret filters. The token is never
 * written into the path or the file.
 * @param {import("./types").McpConfig} config
 */
const cacheKey = (config) => {
	return hashToken(
		JSON.stringify({
			token: config.token || "",
			apiBase: config.apiBase || "",
			smartCheckOnly: Boolean(config.smartCheckOnly),
			readOnly: Boolean(config.readOnly),
			countryFilter: config.countryFilter || [],
			baseCategoryFilter: config.baseCategoryFilter || [],
			codeAllowlist: config.codeAllowlist || [],
		})
	);
};

/**
 * @param {import("./types").McpConfig} config
 */
const cacheFilePath = (config) => path.join(cacheDirectory(), `${cacheKey(config)}.json`);

/**
 * @param {import("./types").McpConfig} config
 * @returns {{ features: unknown[], grantedFeatureCodes: Set<string> | null, savedAt: string } | null}
 */
const readDiskCache = (config) => {
	if (!diskCacheEnabled(config)) return null;

	let raw;
	try {
		raw = fs.readFileSync(cacheFilePath(config), "utf8");
	} catch {
		return null;
	}

	const token = String(config.token || "");
	if (token && raw.includes(token)) return null;

	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}

	const savedAtMs = Date.parse(parsed?.savedAt);
	if (!Number.isFinite(savedAtMs) || !Array.isArray(parsed.features)) return null;

	const ttl = diskTtlMs();
	if (ttl === 0 || Date.now() - savedAtMs > ttl) return null;

	const granted = Array.isArray(parsed.grantedFeatureCodes)
		? new Set(parsed.grantedFeatureCodes.filter((code) => typeof code === "string" && code))
		: null;

	return {
		features: parsed.features,
		grantedFeatureCodes: granted,
		savedAt: parsed.savedAt,
	};
};

/**
 * @param {import("./types").McpConfig} config
 * @param {unknown[]} features
 * @param {Set<string> | null} grantedFeatureCodes
 */
const writeDiskCache = (config, features, grantedFeatureCodes) => {
	if (!diskCacheEnabled(config)) return false;

	const payload = {
		savedAt: new Date().toISOString(),
		features,
		grantedFeatureCodes: grantedFeatureCodes ? [...grantedFeatureCodes] : null,
	};
	const text = JSON.stringify(payload);
	const token = String(config.token || "");
	if (token && text.includes(token)) return false;

	const dir = cacheDirectory();
	fs.mkdirSync(dir, { recursive: true });
	const file = cacheFilePath(config);
	const temporary = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(temporary, text);
	fs.renameSync(temporary, file);
	return true;
};

module.exports = {
	DEFAULT_DISK_TTL_MS,
	diskCacheEnabled,
	cacheDirectory,
	cacheKey,
	cacheFilePath,
	diskTtlMs,
	readDiskCache,
	writeDiskCache,
};
