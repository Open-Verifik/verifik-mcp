"use strict";

const net = require("node:net");
const tls = require("node:tls");

/**
 * Small Redis client for GET and SET EX. Callers fall back to memory on error.
 * The URL password is used only for AUTH and is never logged.
 */

/**
 * @param {string} urlString
 */
const parseRedisUrl = (urlString) => {
	const url = new URL(urlString);
	const secure = url.protocol === "rediss:";
	if (url.protocol !== "redis:" && !secure) {
		throw new Error("REDIS_URL must use redis:// or rediss://");
	}

	const database = url.pathname && url.pathname !== "/" ? Number(url.pathname.slice(1)) : 0;
	return {
		host: url.hostname,
		port: Number(url.port) || (secure ? 6380 : 6379),
		username: decodeURIComponent(url.username || ""),
		password: decodeURIComponent(url.password || ""),
		database: Number.isFinite(database) ? database : 0,
		secure,
	};
};

/**
 * @param {string[]} parts
 */
const encodeCommand = (parts) => {
	let out = `*${parts.length}\r\n`;
	for (const part of parts) {
		const text = String(part);
		out += `$${Buffer.byteLength(text)}\r\n${text}\r\n`;
	}
	return out;
};

/**
 * @param {string} buffer
 * @returns {{ value: string | number | null, rest: string } | null}
 */
const decodeOne = (buffer) => {
	if (!buffer) return null;
	const prefix = buffer[0];
	const headerEnd = buffer.indexOf("\r\n");
	if (headerEnd < 0) return null;
	const header = buffer.slice(1, headerEnd);

	if (prefix === "+" || prefix === "-" || prefix === ":") {
		const rest = buffer.slice(headerEnd + 2);
		if (prefix === "-") {
			const error = new Error(header || "Redis error");
			throw error;
		}
		return { value: prefix === ":" ? Number(header) : header, rest };
	}

	if (prefix === "$") {
		const length = Number(header);
		if (length < 0) return { value: null, rest: buffer.slice(headerEnd + 2) };
		const start = headerEnd + 2;
		const end = start + length;
		if (buffer.length < end + 2) return null;
		return { value: buffer.slice(start, end), rest: buffer.slice(end + 2) };
	}

	throw new Error("Unsupported Redis reply");
};

/**
 * @param {ReturnType<typeof parseRedisUrl>} target
 * @param {string[][]} commands
 */
const roundTrip = (target, commands) =>
	new Promise((resolve, reject) => {
		const socket = target.secure
			? tls.connect({ host: target.host, port: target.port, servername: target.host })
			: net.connect({ host: target.host, port: target.port });

		let settled = false;
		let buffer = "";
		const replies = [];
		const fail = (error) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			socket.destroy();
			reject(error instanceof Error ? error : new Error(String(error)));
		};
		const timer = setTimeout(() => fail(new Error("Redis command timed out")), 2_000);

		const consume = () => {
			try {
				while (replies.length < commands.length) {
					const decoded = decodeOne(buffer);
					if (!decoded) return;
					buffer = decoded.rest;
					replies.push(decoded.value);
				}
			} catch (error) {
				fail(error);
				return;
			}

			if (replies.length >= commands.length && !settled) {
				settled = true;
				clearTimeout(timer);
				socket.end();
				resolve(replies[replies.length - 1]);
			}
		};

		socket.on("error", fail);
		socket.on("data", (chunk) => {
			buffer += chunk.toString("utf8");
			consume();
		});
		socket.once("connect", () => {
			socket.write(commands.map((command) => encodeCommand(command)).join(""));
		});
	});

/**
 * @param {ReturnType<typeof parseRedisUrl>} target
 * @param {string[]} command
 */
const commandWithAuth = (target, command) => {
	const commands = [];
	if (target.password) {
		commands.push(target.username ? ["AUTH", target.username, target.password] : ["AUTH", target.password]);
	}
	if (target.database) commands.push(["SELECT", String(target.database)]);
	commands.push(command);
	return roundTrip(target, commands);
};

/**
 * @param {string} urlString
 */
const createRedisClient = (urlString) => {
	const target = parseRedisUrl(urlString);

	return {
		/**
		 * @param {string} key
		 */
		async get(key) {
			const value = await commandWithAuth(target, ["GET", key]);
			return typeof value === "string" ? value : null;
		},

		/**
		 * @param {string} key
		 * @param {string} value
		 * @param {number} ttlSeconds
		 */
		async set(key, value, ttlSeconds) {
			const ttl = Math.max(1, Math.floor(ttlSeconds) || 1);
			await commandWithAuth(target, ["SET", key, value, "EX", String(ttl)]);
		},
	};
};

module.exports = {
	parseRedisUrl,
	encodeCommand,
	decodeOne,
	createRedisClient,
};
