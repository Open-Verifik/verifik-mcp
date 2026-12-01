#!/usr/bin/env node
"use strict";

const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");

const { loadConfig } = require("./lib/config");
const { CatalogCache } = require("./lib/catalog");
const { enterRequestContext } = require("./lib/request-context");
const { SERVER_NAME, SERVER_VERSION, buildServer } = require("./lib/mcp-server");

const logStderr = (message) => {
	process.stderr.write(`[${SERVER_NAME}] ${message}\n`);
};

/**
 * Stdio server. The API token is the process environment token, exposed to
 * handlers as this server's credential context. HTTP does not use this path.
 *
 * @param {{ log?: (message: string) => void, config?: import("./lib/types").McpConfig, maxResultChars?: number }} [options]
 */
const createApp = async (options = {}) => {
	const config = options.config || loadConfig();
	const log = options.log || logStderr;
	const waitForCatalog = options.waitForCatalog !== false;
	const catalogCache = new CatalogCache(config, {
		log,
		diskCache: options.diskCache === true,
		listWaitMs: options.listWaitMs,
	});

	const hydrated = catalogCache.hydrateFromDisk();
	let catalogReady;

	if (!config.token || waitForCatalog) {
		catalogReady = catalogCache.getState();
		await catalogReady;
		if (!catalogCache.degraded) {
			log(`Catalog loaded with ${catalogCache.state.tools.length} proxy tools.`);
		}
	} else {
		if (hydrated) {
			log(`Using the cached catalog (${catalogCache.state.tools.length} tools) while a refresh runs.`);
		}
		catalogReady = catalogCache.beginLoad();
		catalogReady.then(() => {
			if (!catalogCache.state) return;
			const source = catalogCache.state.source;
			if (catalogCache.degraded) return;
			log(`Catalog ready with ${catalogCache.state.tools.length} proxy tools (${source}).`);
		}).catch(() => {});
	}

	const server = buildServer({
		config,
		catalogCache,
		log,
		listChanged: true,
		maxResultChars: options.maxResultChars ?? config.maxResultChars,
	});

	return { server, catalogCache, config, catalogReady };
};

const main = async () => {
	const config = loadConfig();
	enterRequestContext({ source: "stdio", token: config.token });
	const { server } = await createApp({
		config,
		waitForCatalog: false,
		diskCache: true,
	});
	const transport = new StdioServerTransport();
	await server.connect(transport);
	logStderr("stdio transport connected.");
};

if (require.main === module) {
	main().catch((error) => {
		logStderr(error instanceof Error ? error.message : String(error));
		process.exit(1);
	});
}

module.exports = {
	SERVER_NAME,
	SERVER_VERSION,
	createApp,
	main,
};
