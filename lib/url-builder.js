"use strict";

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
	buildFeatureRequestUrl,
	normalizeHttpMethod,
	sanitizeRequestParams,
	splitRequestPayload,
};
