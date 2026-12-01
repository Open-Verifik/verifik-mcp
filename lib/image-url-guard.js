"use strict";

const dns = require("node:dns");
const https = require("node:https");
const net = require("node:net");

const MAX_IMAGE_REDIRECTS = 3;

const BLOCKED_HOSTNAMES = new Set([
	"localhost",
	"metadata.google.internal",
	"metadata.internal",
]);

const IPV4_BLOCKLIST = [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 4],
	["240.0.0.0", 4],
];

/**
 * @param {string} message
 */
const guardError = (message) => Object.assign(new Error(message), { code: "InvalidParameter" });

/**
 * @param {string} hostname
 */
const stripIpBrackets = (hostname) => String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];

/**
 * @param {string} ip
 * @returns {number[]|null}
 */
const expandIpv6 = (ip) => {
	const value = stripIpBrackets(ip);
	const halves = value.split("::");
	if (halves.length > 2) return null;

	const head = halves[0] ? halves[0].split(":") : [];
	const tail = halves.length === 2 ? (halves[1] ? halves[1].split(":") : []) : null;
	let parts;
	if (!tail) {
		parts = head;
	} else {
		const missing = 8 - head.length - tail.length;
		if (missing < 0) return null;
		parts = [...head, ...Array(missing).fill("0"), ...tail];
	}

	if (parts.length !== 8) return null;
	const numbers = parts.map((part) => {
		if (!/^[0-9a-f]{1,4}$/i.test(part || "0") && part !== "") return Number.NaN;
		return Number.parseInt(part || "0", 16);
	});
	if (numbers.some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff)) return null;
	return numbers;
};

/**
 * @param {string} ip
 */
const ipv4ToInt = (ip) => {
	const parts = String(ip).split(".");
	if (parts.length !== 4) return null;
	let value = 0;
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part)) return null;
		const octet = Number(part);
		if (octet > 255) return null;
		value = ((value << 8) + octet) >>> 0;
	}
	return value;
};

/**
 * @param {string} ip
 * @param {string} base
 * @param {number} bits
 */
const ipv4InCidr = (ip, base, bits) => {
	const address = ipv4ToInt(ip);
	const network = ipv4ToInt(base);
	if (address == null || network == null) return false;
	const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
	return (address & mask) === (network & mask);
};

/**
 * @param {string} ip
 */
const isBlockedIpv4 = (ip) => IPV4_BLOCKLIST.some(([base, bits]) => ipv4InCidr(ip, base, bits));

/**
 * @param {number[]} parts
 */
const embeddedIpv4 = (parts) =>
	`${(parts[6] >> 8) & 255}.${parts[6] & 255}.${(parts[7] >> 8) & 255}.${parts[7] & 255}`;

/**
 * @param {string} ip
 */
const isBlockedIpv6 = (ip) => {
	const parts = expandIpv6(ip);
	if (!parts) return true;

	const v4Mapped =
		parts[0] === 0 &&
		parts[1] === 0 &&
		parts[2] === 0 &&
		parts[3] === 0 &&
		parts[4] === 0 &&
		parts[5] === 0xffff;
	if (v4Mapped) return isBlockedIpv4(embeddedIpv4(parts));

	if (parts.every((part, index) => (index === 7 ? part === 1 : part === 0))) return true;
	if (parts.every((part) => part === 0)) return true;
	if ((parts[0] & 0xfe00) === 0xfc00) return true;
	if ((parts[0] & 0xffc0) === 0xfe80) return true;
	if ((parts[0] & 0xffc0) === 0xfec0) return true;
	if ((parts[0] & 0xff00) === 0xff00) return true;
	if (parts[0] === 0x2001 && parts[1] === 0x0db8) return true;
	if (parts[0] === 0x0100 && parts[1] === 0 && parts[2] === 0 && parts[3] === 0) return true;
	return false;
};

/**
 * @param {string} address
 */
const isBlockedIp = (address) => {
	const ip = stripIpBrackets(address);
	if (net.isIP(ip) === 4) return isBlockedIpv4(ip);
	if (net.isIP(ip) === 6 || ip.includes(":")) return isBlockedIpv6(ip);
	return true;
};

/**
 * @param {string} hostname
 */
const isBlockedHostname = (hostname) => {
	const host = stripIpBrackets(hostname);
	if (!host || BLOCKED_HOSTNAMES.has(host)) return true;
	if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
	return false;
};

/**
 * @param {string} urlString
 * @param {typeof dns.promises.lookup} [lookupImpl]
 */
const assertSafeImageUrl = async (urlString, lookupImpl = dns.promises.lookup) => {
	let url;
	try {
		url = new URL(urlString);
	} catch {
		throw guardError("Image URL is not a valid URL.");
	}

	if (url.protocol === "http:") {
		throw guardError("http:// URLs are not allowed.");
	}

	if (url.protocol !== "https:") {
		throw guardError("Only https:// image URLs are allowed.");
	}

	if (url.username || url.password) {
		throw guardError("Image URLs must not include credentials.");
	}

	const hostname = stripIpBrackets(url.hostname);
	if (isBlockedHostname(hostname)) {
		throw guardError("Image URL host is not allowed.");
	}

	if (net.isIP(hostname)) {
		if (isBlockedIp(hostname)) {
			throw guardError("Image URL resolves to a private, loopback, link-local, or metadata address.");
		}
		return {
			url,
			addresses: [{ address: hostname, family: net.isIP(hostname) }],
		};
	}

	let records;
	try {
		records = await lookupImpl(hostname, { all: true, verbatim: true });
	} catch {
		throw guardError("Image URL host could not be resolved.");
	}

	if (!Array.isArray(records) || records.length === 0) {
		throw guardError("Image URL host could not be resolved.");
	}

	const addresses = records.map((record) => ({
		address: record.address,
		family: record.family || (String(record.address).includes(":") ? 6 : 4),
	}));

	for (const record of addresses) {
		if (!record.address || isBlockedIp(record.address)) {
			throw guardError("Image URL resolves to a private, loopback, link-local, or metadata address.");
		}
	}

	return { url, addresses };
};

/**
 * One HTTPS GET pinned to addresses that already passed the blocklist.
 * Redirects are not followed here.
 *
 * @param {URL} url
 * @param {{ addresses: { address: string, family: number }[], headers: Record<string, string>, signal?: AbortSignal, maxBytes: number, requestImpl?: typeof https.request }} options
 */
const pinnedHttpsGet = (url, options) =>
	new Promise((resolve, reject) => {
		const hostname = stripIpBrackets(url.hostname);
		const requestImpl = options.requestImpl || https.request;
		const req = requestImpl(
			{
				protocol: "https:",
				hostname,
				servername: hostname,
				port: url.port || 443,
				path: `${url.pathname}${url.search}`,
				method: "GET",
				headers: {
					...options.headers,
					host: url.host,
				},
				lookup: (_host, lookupOptions, callback) => {
					const mapped = options.addresses.map((entry) => ({
						address: entry.address,
						family: entry.family,
					}));
					if (lookupOptions?.all) {
						callback(null, mapped);
						return;
					}
					callback(null, mapped[0].address, mapped[0].family);
				},
				signal: options.signal,
			},
			(res) => {
				const chunks = [];
				let received = 0;
				let failed = false;

				res.on("data", (chunk) => {
					if (failed) return;
					received += chunk.length;
					if (received > options.maxBytes) {
						failed = true;
						req.destroy();
						reject(guardError(`downloaded image exceeds the ${options.maxBytes / (1024 * 1024)} MB size limit.`));
						return;
					}
					chunks.push(chunk);
				});

				res.on("end", () => {
					if (failed) return;
					resolve({
						status: res.statusCode || 0,
						headers: {
							get: (name) => {
								const value = res.headers[String(name).toLowerCase()];
								if (Array.isArray(value)) return value.join(", ");
								return value == null ? null : String(value);
							},
						},
						bodyBuffer: Buffer.concat(chunks),
					});
				});

				res.on("error", (error) => {
					if (!failed) reject(error);
				});
			}
		);

		req.on("error", (error) => {
			if (error?.code === "InvalidParameter") {
				reject(error);
				return;
			}
			reject(error);
		});
		req.end();
	});

module.exports = {
	MAX_IMAGE_REDIRECTS,
	assertSafeImageUrl,
	isBlockedIp,
	isBlockedHostname,
	isBlockedIpv4,
	isBlockedIpv6,
	pinnedHttpsGet,
	guardError,
};
