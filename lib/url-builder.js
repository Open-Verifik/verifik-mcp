"use strict";

/**
 * Interpolate `:param` and `@monitor.<param>` path placeholders in a feature URL
 * using values from `params`, returning the interpolated path and a shallow copy
 * of `params` with consumed path keys removed so they are not duplicated in the
 * query string or body.
 *
 * Special case: `@monitor.personId` (and similar `@monitor.<name>Id` placeholders)
 * falls back to `params.id` when the exact placeholder name is absent.
 *
 * @param {string} featureUrl
 * @param {Record<string, unknown>} [params]
 * @returns {{ url: string, remainingParams: Record<string, unknown>, consumedKeys: string[] }}
 */
const interpolatePathParams = (featureUrl, params = {}) => {
	const raw = String(featureUrl || "");
	const remainingParams = params && typeof params === "object" ? { ...params } : {};
	/** @type {string[]} */
	const consumedKeys = [];

	const resolveParam = (name) => {
		if (remainingParams[name] !== undefined && remainingParams[name] !== null && remainingParams[name] !== "") {
			const value = remainingParams[name];
			delete remainingParams[name];
			consumedKeys.push(name);
			return String(value);
		}
		if (
			name.endsWith("Id") &&
			remainingParams.id !== undefined &&
			remainingParams.id !== null &&
			remainingParams.id !== ""
		) {
			const value = remainingParams.id;
			delete remainingParams.id;
			consumedKeys.push("id");
			return String(value);
		}
		return null;
	};

	const interpolated = raw
		.replace(/@monitor\.([A-Za-z_][A-Za-z0-9_]*)/g, (match, name) => {
			const resolved = resolveParam(name);
			return resolved !== null ? encodeURIComponent(resolved) : match;
		})
		.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (match, name) => {
			const resolved = resolveParam(name);
			return resolved !== null ? encodeURIComponent(resolved) : match;
		});

	return {
		url: interpolated,
		remainingParams,
		consumedKeys,
	};
};

/**
 * Normalize an AppFeature URL into an absolute API URL.
 * AppFeature.url is stored without a leading slash and already includes the version prefix (e.g. "v2/co/cedula").
 * @param {string} apiBase
 * @param {string} featureUrl
 */
const buildFeatureRequestUrl = (apiBase, featureUrl) => {
	const base = String(apiBase || "").replace(/\/+$/, "");
	const path = String(featureUrl || "").replace(/^\/+/, "");
	return `${base}/${path}`;
};

/**
 * @param {string} method
 */
const normalizeHttpMethod = (method) => {
	const normalized = String(method || "GET").trim().toUpperCase();
	return normalized || "GET";
};

/**
 * @param {Record<string, unknown>} args
 */
const sanitizeRequestParams = (args) => {
	if (!args || typeof args !== "object") return {};

	const params = {};

	for (const [key, value] of Object.entries(args)) {
		if (value === undefined || value === null || value === "") continue;
		params[key] = value;
	}

	return params;
};

/**
 * @param {string} method
 * @param {Record<string, unknown>} params
 */
const splitRequestPayload = (method, params) => {
	const normalizedMethod = normalizeHttpMethod(method);

	if (normalizedMethod === "GET" || normalizedMethod === "DELETE") {
		return { query: params, body: undefined };
	}

	return { query: undefined, body: params };
};

module.exports = {
	interpolatePathParams,
	buildFeatureRequestUrl,
	normalizeHttpMethod,
	sanitizeRequestParams,
	splitRequestPayload,
};
