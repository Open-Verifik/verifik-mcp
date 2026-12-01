"use strict";

const { mapPool } = require("./async-pool");
const { fetchWithDeadline, resolveCatalogTimeoutMs } = require("./http-retry");
const { resolveBearerToken } = require("./request-context");

const CLIENT_FEATURES_PATH = "/v2/client-features";
const PAGE_LIMIT = 500;
const DEFAULT_PAGE_CONCURRENCY = 5;

/**
 * @param {{ catalogPageConcurrency?: number }} [config]
 */
const resolvePageConcurrency = (config) => {
	const value = Number(config?.catalogPageConcurrency);
	if (!Number.isFinite(value) || value <= 0) return DEFAULT_PAGE_CONCURRENCY;
	return Math.min(20, Math.floor(value));
};

/**
 * @param {import("./types").McpConfig} config
 */
const fetchClientFeaturesPage = async (config, page = 1) => {
	const url = new URL(`${config.apiBase}${CLIENT_FEATURES_PATH}`);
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

	if (!response.ok) {
		throw new Error(`Client features request failed (${response.status})`);
	}

	const body = await response.json();
	const data = Array.isArray(body?.data)
		? body.data
		: Array.isArray(body?.data?.docs)
			? body.data.docs
			: [];

	return {
		features: data,
		page: Number(body?.page) || 1,
		pages: Number(body?.pages) || 1,
	};
};

/**
 * @param {import("./types").McpConfig} config
 */
const collectCodes = (features, codes) => {
	for (const feature of features) {
		if (feature?.code) codes.add(feature.code);
	}
};

const fetchGrantedFeatureCodes = async (config) => {
	const firstPage = await fetchClientFeaturesPage(config, 1);
	const codes = new Set();
	collectCodes(firstPage.features, codes);

	const rest = [];
	for (let page = firstPage.page + 1; page <= firstPage.pages; page += 1) rest.push(page);

	const pages = await mapPool(rest, resolvePageConcurrency(config), (page) => fetchClientFeaturesPage(config, page));
	for (const nextPage of pages) collectCodes(nextPage.features, codes);

	return codes;
};

module.exports = {
	CLIENT_FEATURES_PATH,
	DEFAULT_PAGE_CONCURRENCY,
	resolvePageConcurrency,
	fetchClientFeaturesPage,
	fetchGrantedFeatureCodes,
};
