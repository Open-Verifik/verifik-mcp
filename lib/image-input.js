"use strict";

const { version: packageVersion } = require("../package.json");
const {
	MAX_IMAGE_REDIRECTS,
	assertSafeImageUrl,
	pinnedHttpsGet,
} = require("./image-url-guard");

const nativeFetch = global.fetch;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_DOWNLOAD_USER_AGENT = `verifik-mcp/${packageVersion} (+https://verifik.co)`;

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
	"image/jpeg",
	"image/jpg",
	"image/png",
	"image/webp",
	"image/gif",
]);

const DATA_URL_PATTERN = /^data:image\/[a-z0-9+.-]+;base64,/i;

/**
 * @param {string} value
 */
const stripDataUrlPrefix = (value) => {
	const trimmed = String(value || "").trim();
	const match = trimmed.match(/^data:image\/[a-z0-9+.-]+;base64,(.+)$/i);
	return match ? match[1].trim() : trimmed;
};

/**
 * @param {string} value
 */
const isHttpsImageUrl = (value) => typeof value === "string" && value.trim().startsWith("https://");

/**
 * @param {string} value
 */
const isHttpImageUrl = (value) => typeof value === "string" && value.trim().startsWith("http://");

/**
 * @param {string} value
 */
const looksLikeBase64Image = (value) => {
	const stripped = stripDataUrlPrefix(value).replace(/\s/g, "");
	if (!stripped) return false;
	return /^[A-Za-z0-9+/]+=*$/.test(stripped);
};

/**
 * @param {string} value
 */
const estimateBase64DecodedBytes = (value) => {
	const stripped = stripDataUrlPrefix(value).replace(/\s/g, "");
	if (!stripped) return 0;
	const padding = stripped.endsWith("==") ? 2 : stripped.endsWith("=") ? 1 : 0;
	return Math.floor((stripped.length * 3) / 4) - padding;
};

/**
 * @param {Buffer} buffer
 */
const isImageBuffer = (buffer) => {
	if (!buffer || buffer.length < 4) return false;

	if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
	if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
	if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return true;
	if (
		buffer.length >= 12 &&
		buffer[0] === 0x52 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x46 &&
		buffer[8] === 0x57 &&
		buffer[9] === 0x45 &&
		buffer[10] === 0x42 &&
		buffer[11] === 0x50
	) {
		return true;
	}

	return false;
};

/**
 * @param {string} field
 * @param {string} message
 */
const invalidParameter = (field, message) => ({
	code: "InvalidParameter",
	message: field ? `${field}: ${message}` : message,
});

/**
 * @param {string} field
 * @param {string} value
 */
const validateImageInputShape = (field, value) => {
	if (value === undefined || value === null || value === "") {
		return invalidParameter(field, "is required. Provide a base64 JPEG/PNG image or an https:// URL.");
	}

	if (typeof value !== "string") {
		return invalidParameter(field, "must be a base64 JPEG/PNG string or an https:// image URL.");
	}

	const trimmed = value.trim();

	if (isHttpImageUrl(trimmed)) {
		return invalidParameter(field, "http:// URLs are not allowed; use https://.");
	}

	if (isHttpsImageUrl(trimmed)) {
		return null;
	}

	if (DATA_URL_PATTERN.test(trimmed) || looksLikeBase64Image(trimmed)) {
		const estimatedBytes = estimateBase64DecodedBytes(trimmed);
		if (estimatedBytes > MAX_IMAGE_BYTES) {
			return invalidParameter(field, `exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB size limit.`);
		}
		return null;
	}

	return invalidParameter(
		field,
		"must be a base64-encoded JPEG/PNG image (with or without a data:image/...;base64, prefix) or an https:// image URL."
	);
};

/**
 * @param {string} field
 * @param {string} value
 */
const normalizeBase64Image = (field, value) => {
	const stripped = stripDataUrlPrefix(value).replace(/\s/g, "");
	const buffer = Buffer.from(stripped, "base64");

	if (!buffer.length) {
		throw Object.assign(new Error(`${field}: invalid base64 image data.`), { code: "InvalidParameter" });
	}

	if (buffer.length > MAX_IMAGE_BYTES) {
		throw Object.assign(new Error(`${field}: exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB size limit.`), {
			code: "InvalidParameter",
		});
	}

	if (!isImageBuffer(buffer)) {
		throw Object.assign(new Error(`${field}: payload is not a supported image (JPEG, PNG, GIF, or WebP).`), {
			code: "InvalidParameter",
		});
	}

	return stripped;
};

/**
 * @param {string} message
 */
const imageParameterError = (message) => Object.assign(new Error(message), { code: "InvalidParameter" });

/**
 * @param {{ body?: { getReader?: () => { read: () => Promise<{ done: boolean, value?: Uint8Array }>, cancel?: () => Promise<void> } }, bodyBuffer?: Buffer, arrayBuffer?: () => Promise<ArrayBuffer> }} response
 */
const readLimitedBody = async (response) => {
	if (response.bodyBuffer) {
		if (response.bodyBuffer.length > MAX_IMAGE_BYTES) {
			throw imageParameterError(`downloaded image exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB size limit.`);
		}
		return response.bodyBuffer;
	}

	if (response.body && typeof response.body.getReader === "function") {
		const reader = response.body.getReader();
		const chunks = [];
		let total = 0;

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			const chunk = Buffer.from(value);
			total += chunk.length;
			if (total > MAX_IMAGE_BYTES) {
				if (typeof reader.cancel === "function") await reader.cancel();
				throw imageParameterError(`downloaded image exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB size limit.`);
			}
			chunks.push(chunk);
		}

		return Buffer.concat(chunks);
	}

	const arrayBuffer = await response.arrayBuffer();
	const buffer = Buffer.from(arrayBuffer);
	if (buffer.length > MAX_IMAGE_BYTES) {
		throw imageParameterError(`downloaded image exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB size limit.`);
	}
	return buffer;
};

/**
 * @param {{ body?: { cancel?: () => Promise<void>, getReader?: Function }, arrayBuffer?: () => Promise<ArrayBuffer> }} response
 */
const discardResponse = async (response) => {
	try {
		if (response.body && typeof response.body.cancel === "function") {
			await response.body.cancel();
			return;
		}
		if (response.body && typeof response.body.getReader === "function") {
			const reader = response.body.getReader();
			if (typeof reader.cancel === "function") await reader.cancel();
			return;
		}
		if (typeof response.arrayBuffer === "function") await response.arrayBuffer();
	} catch {
		// The redirect body is unused.
	}
};

/**
 * @param {string} field
 * @param {string} url
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch, lookupImpl?: typeof import("node:dns").promises.lookup, requestImpl?: typeof import("node:https").request, enforceGuard?: boolean }} [options]
 */
const fetchImageFromUrl = async (field, url, options = {}) => {
	const timeoutMs = options.timeoutMs ?? 30000;
	const usingDefaultTransport = !options.fetchImpl && (options.requestImpl != null || global.fetch === nativeFetch);
	const enforceGuard =
		options.enforceGuard ??
		(usingDefaultTransport || options.fetchImpl != null || options.lookupImpl != null);
	const deadline = Date.now() + timeoutMs;
	let currentUrl = String(url || "").trim();

	for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop += 1) {
		const remaining = deadline - Date.now();
		if (remaining <= 0) {
			throw imageParameterError(`${field}: timed out downloading image URL.`);
		}

		let safe = null;
		if (enforceGuard) {
			try {
				safe = await assertSafeImageUrl(currentUrl, options.lookupImpl);
			} catch (error) {
				throw imageParameterError(`${field}: ${error instanceof Error ? error.message : String(error)}`);
			}
		} else {
			let parsed;
			try {
				parsed = new URL(currentUrl);
			} catch {
				throw imageParameterError(`${field}: Image URL is not a valid URL.`);
			}
			if (parsed.protocol !== "https:") {
				throw imageParameterError(`${field}: http:// URLs are not allowed.`);
			}
		}

		const headers = {
			"User-Agent": IMAGE_DOWNLOAD_USER_AGENT,
			Accept: "image/*",
		};
		const signal = AbortSignal.timeout(remaining);
		let response;

		try {
			if (usingDefaultTransport) {
				response = await pinnedHttpsGet(safe.url, {
					addresses: safe.addresses,
					headers,
					signal,
					maxBytes: MAX_IMAGE_BYTES,
					requestImpl: options.requestImpl,
				});
			} else {
				const fetchImpl = options.fetchImpl || global.fetch;
				response = await fetchImpl(safe?.url?.toString() || currentUrl, {
					method: "GET",
					redirect: "manual",
					headers,
					signal,
				});
			}
		} catch (error) {
			if (error?.code === "InvalidParameter") {
				throw imageParameterError(`${field}: ${error.message}`);
			}
			if (error?.name === "TimeoutError" || error?.name === "AbortError") {
				throw imageParameterError(`${field}: timed out downloading image URL.`);
			}
			throw imageParameterError(`${field}: failed to download image URL.`);
		}

		const status = Number(response.status);
		if ([301, 302, 303, 307, 308].includes(status)) {
			const location = response.headers.get("location");
			await discardResponse(response);
			if (!location) {
				throw imageParameterError(`${field}: image URL redirect is missing a Location header.`);
			}
			if (hop === MAX_IMAGE_REDIRECTS) {
				throw imageParameterError(`${field}: image URL redirected more than ${MAX_IMAGE_REDIRECTS} times.`);
			}
			currentUrl = new URL(location, currentUrl).toString();
			continue;
		}

		if (status < 200 || status >= 300) {
			throw imageParameterError(`${field}: image URL returned HTTP ${status}.`);
		}

		const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
		if (!contentType.startsWith("image/") || !ALLOWED_IMAGE_CONTENT_TYPES.has(contentType)) {
			const shown = contentType || "missing";
			throw imageParameterError(`${field}: URL content-type "${shown}" is not a supported image type.`);
		}

		const buffer = await readLimitedBody(response);
		if (!buffer.length) {
			throw imageParameterError(`${field}: downloaded image is empty.`);
		}

		if (!isImageBuffer(buffer)) {
			throw imageParameterError(`${field}: downloaded payload is not a supported image (JPEG, PNG, GIF, or WebP).`);
		}

		return buffer.toString("base64");
	}

	throw imageParameterError(`${field}: image URL redirected more than ${MAX_IMAGE_REDIRECTS} times.`);
};

/**
 * @param {string} field
 * @param {string} value
 * @param {{ timeoutMs?: number }} [options]
 */
const resolveImageInput = async (field, value, options = {}) => {
	const shapeError = validateImageInputShape(field, value);
	if (shapeError) {
		throw Object.assign(new Error(shapeError.message), { code: shapeError.code });
	}

	const trimmed = String(value).trim();

	if (isHttpsImageUrl(trimmed)) {
		return fetchImageFromUrl(field, trimmed, options);
	}

	return normalizeBase64Image(field, trimmed);
};

/**
 * @param {import("./types").AppFeature} feature
 * @param {string[]} imageFields
 */
const resolveImageFields = async (feature, params, imageFields, options = {}) => {
	const resolved = { ...params };

	for (const field of imageFields) {
		if (resolved[field] === undefined || resolved[field] === null || resolved[field] === "") {
			continue;
		}

		resolved[field] = await resolveImageInput(field, resolved[field], options);
	}

	return resolved;
};

module.exports = {
	MAX_IMAGE_BYTES,
	IMAGE_DOWNLOAD_USER_AGENT,
	stripDataUrlPrefix,
	isHttpsImageUrl,
	isHttpImageUrl,
	looksLikeBase64Image,
	estimateBase64DecodedBytes,
	isImageBuffer,
	validateImageInputShape,
	normalizeBase64Image,
	fetchImageFromUrl,
	readLimitedBody,
	resolveImageInput,
	resolveImageFields,
	invalidParameter,
};
