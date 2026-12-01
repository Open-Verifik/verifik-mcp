"use strict";

const DEFAULT_RETRY_DELAY_MS = 200;
const DEFAULT_CATALOG_TIMEOUT_MS = 15_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class HttpRequestError extends Error {
	/**
	 * @param {string} message
	 * @param {{ status?: number, code?: string, retryable?: boolean }} [details]
	 */
	constructor(message, details = {}) {
		super(message);
		this.name = "HttpRequestError";
		this.status = details.status ?? 0;
		this.code = details.code || "UpstreamError";
		this.retryable = details.retryable ?? true;
	}
}

/**
 * @param {unknown} error
 */
const isTimeoutError = (error) => error?.name === "TimeoutError" || error?.name === "AbortError";

/**
 * @param {import("./types").McpConfig | { catalogTimeoutMs?: number }} config
 */
const resolveCatalogTimeoutMs = (config) => {
	const value = Number(config?.catalogTimeoutMs);
	if (!Number.isFinite(value) || value <= 0) return DEFAULT_CATALOG_TIMEOUT_MS;
	return value;
};

/**
 * Fetch with one retry inside a single overall deadline.
 * A slow peer cannot block longer than `timeoutMs`: the second attempt only
 * runs when the first one fails with time still left.
 *
 * @param {string | URL} url
 * @param {RequestInit} init
 * @param {{ timeoutMs: number, retryDelayMs?: number, fetchImpl?: typeof fetch }} options
 */
const fetchWithDeadline = async (url, init, options) => {
	const timeoutMs = options.timeoutMs;
	const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
	const fetchImpl = options.fetchImpl || fetch;
	const deadline = Date.now() + timeoutMs;
	let lastError = null;

	for (let attempt = 0; attempt < 2; attempt += 1) {
		const remaining = deadline - Date.now();
		if (remaining <= 0) break;

		try {
			const response = await fetchImpl(url, {
				...init,
				signal: AbortSignal.timeout(remaining),
			});

			if (response.status >= 500 && attempt === 0) {
				lastError = new HttpRequestError(`Request failed (${response.status})`, {
					status: response.status,
					code: "UpstreamError",
					retryable: true,
				});
				const delayBudget = deadline - Date.now();
				if (delayBudget <= 0) break;
				await sleep(Math.min(retryDelayMs, delayBudget));
				continue;
			}

			return response;
		} catch (error) {
			const timedOut = isTimeoutError(error);
			lastError = new HttpRequestError(timedOut ? "Request timed out" : error?.message || "Request failed", {
				status: 0,
				code: timedOut ? "Timeout" : "UpstreamError",
				retryable: true,
			});

			const delayBudget = deadline - Date.now();
			if (attempt === 0 && delayBudget > 0) {
				await sleep(Math.min(retryDelayMs, delayBudget));
				continue;
			}

			break;
		}
	}

	if (lastError) throw lastError;
	throw new HttpRequestError("Request timed out", { code: "Timeout", retryable: true });
};

module.exports = {
	DEFAULT_RETRY_DELAY_MS,
	DEFAULT_CATALOG_TIMEOUT_MS,
	HttpRequestError,
	isTimeoutError,
	resolveCatalogTimeoutMs,
	fetchWithDeadline,
};
