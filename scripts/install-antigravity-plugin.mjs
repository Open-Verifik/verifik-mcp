#!/usr/bin/env node
/**
 * Install the Verifik Antigravity plugin into ~/.gemini/config/plugins/verifik/
 * (or a custom --dest directory) and configure its installed mcp_config.json
 * without ever modifying the tracked repo file at antigravity-plugin/mcp_config.json.
 *
 * Usage:
 *   node scripts/install-antigravity-plugin.mjs [--env local|staging|prod] [--port 8080] [--url <serverUrl>] [--dest <path>]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const sourceDir = path.join(rootDir, "antigravity-plugin");

const DEFAULT_DEST = path.join(os.homedir(), ".gemini", "config", "plugins", "verifik");
const DEFAULT_LOCAL_PORT = 8080;
const PROD_URL = "https://mcp.verifik.co/mcp";
const DEFAULT_STAGING_URL = "https://staging-mcp.verifik.co/mcp";

const USAGE = `Install the Verifik Antigravity plugin

Usage:
  node scripts/install-antigravity-plugin.mjs [options]

Options:
  --env <local|staging|prod>  Target environment (default: prod, or local when --port is set)
  --port <number>             Local HTTP server port for --env local (default: ${DEFAULT_LOCAL_PORT})
  --url <serverUrl>           Explicit MCP endpoint URL (mutually exclusive with --env/--port)
  --dest <path>               Destination plugin directory (default: ~/.gemini/config/plugins/verifik)
  -h, --help                  Show this help message

Environment variables:
  VERIFIK_MCP_STAGING_URL     Overrides the default staging URL (${DEFAULT_STAGING_URL}).
                              Note: staging-mcp.verifik.co has no DNS record yet; set
                              VERIFIK_MCP_STAGING_URL or pass --url for an active staging host.

Examples:
  node scripts/install-antigravity-plugin.mjs --env local
  node scripts/install-antigravity-plugin.mjs --env local --port 8787
  node scripts/install-antigravity-plugin.mjs --env staging
  node scripts/install-antigravity-plugin.mjs --env prod
  node scripts/install-antigravity-plugin.mjs --url http://127.0.0.1:9000/mcp --dest /tmp/verifik-plugin
`;

/**
 * Expand a leading `~` or `~/` to the current user's home directory.
 * @param {string} rawPath
 * @returns {string}
 */
const expandHome = (rawPath) => {
	if (rawPath === "~") return os.homedir();
	if (rawPath.startsWith("~/") || rawPath.startsWith(`~${path.sep}`)) {
		return path.join(os.homedir(), rawPath.slice(2));
	}
	return rawPath;
};

/**
 * Validate an HTTP(S) server URL string.
 * @param {string} rawUrl
 * @returns {string}
 */
const validateServerUrl = (rawUrl) => {
	const trimmed = String(rawUrl || "").trim();
	if (!trimmed) {
		throw new Error("serverUrl cannot be empty.");
	}
	let parsed;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new Error(`Invalid URL: "${trimmed}"`);
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error(`serverUrl must use http:// or https:// (got "${parsed.protocol}")`);
	}
	return parsed.toString();
};

/**
 * Parse and validate a TCP port number.
 * @param {string | undefined} rawPort
 * @returns {number}
 */
const parsePort = (rawPort) => {
	if (rawPort == null || rawPort === "") return DEFAULT_LOCAL_PORT;
	if (!/^\d+$/.test(String(rawPort).trim())) {
		throw new Error(`Invalid --port value: "${rawPort}". Expected an integer between 1 and 65535.`);
	}
	const port = Number.parseInt(String(rawPort).trim(), 10);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`Invalid --port value: "${rawPort}". Expected an integer between 1 and 65535.`);
	}
	return port;
};

/**
 * Check whether candidatePath is equal to or overlaps sourceDir so tracked repo files are never overwritten.
 * @param {string} candidatePath
 * @returns {boolean}
 */
const overlapsSourceDir = (candidatePath) => {
	const relFromSource = path.relative(sourceDir, candidatePath);
	const relToSource = path.relative(candidatePath, sourceDir);
	const insideSource = relFromSource === "" || (!relFromSource.startsWith("..") && !path.isAbsolute(relFromSource));
	const containsSource = relToSource === "" || (!relToSource.startsWith("..") && !path.isAbsolute(relToSource));
	return insideSource || containsSource;
};

/**
 * Resolve CLI options into destination path, mode label, port, and serverUrl.
 * @param {string[]} argv
 */
const resolveOptions = (argv) => {
	const { values, positionals } = parseArgs({
		args: argv,
		options: {
			env: { type: "string" },
			port: { type: "string" },
			url: { type: "string" },
			dest: { type: "string" },
			help: { type: "boolean", short: "h", default: false },
		},
		allowPositionals: true,
		strict: true,
	});

	if (values.help) {
		return { help: true };
	}
	if (positionals.length > 0) {
		throw new Error(`Unexpected positional argument(s): ${positionals.join(", ")}`);
	}
	if (values.url && values.env) {
		throw new Error("Options --url and --env are mutually exclusive. Pass only one.");
	}
	if (values.url && values.port) {
		throw new Error("Options --url and --port are mutually exclusive. Include the port directly in --url.");
	}

	const destDir = path.resolve(expandHome(values.dest || DEFAULT_DEST));
	if (overlapsSourceDir(destDir)) {
		throw new Error(`Refusing to install into "${destDir}" because it overlaps the tracked source directory "${sourceDir}".`);
	}

	if (values.url) {
		return {
			help: false,
			destDir,
			mode: "custom",
			port: null,
			serverUrl: validateServerUrl(values.url),
		};
	}

	const envName = String(values.env || (values.port ? "local" : "prod"))
		.trim()
		.toLowerCase();

	if (envName !== "local" && envName !== "staging" && envName !== "prod") {
		throw new Error(`Invalid --env "${values.env}". Expected one of: local, staging, prod.`);
	}
	if (values.port && envName !== "local") {
		throw new Error(`--port is only supported with --env local (got --env ${envName}).`);
	}

	if (envName === "local") {
		const port = parsePort(values.port);
		return {
			help: false,
			destDir,
			mode: "local",
			port,
			serverUrl: `http://127.0.0.1:${port}/mcp`,
		};
	}

	if (envName === "staging") {
		const envStagingUrl = String(process.env.VERIFIK_MCP_STAGING_URL || "").trim();
		const stagingUrl = envStagingUrl || DEFAULT_STAGING_URL;
		return {
			help: false,
			destDir,
			mode: "staging",
			port: null,
			usedDefaultStagingUrl: !envStagingUrl,
			serverUrl: validateServerUrl(stagingUrl),
		};
	}

	return {
		help: false,
		destDir,
		mode: "prod",
		port: null,
		serverUrl: PROD_URL,
	};
};

const main = () => {
	const options = resolveOptions(process.argv.slice(2));
	if (options.help) {
		process.stdout.write(USAGE);
		return;
	}

	if (!fs.existsSync(sourceDir) || !fs.existsSync(path.join(sourceDir, "mcp_config.json"))) {
		throw new Error(`Plugin source bundle not found at "${sourceDir}".`);
	}

	fs.mkdirSync(options.destDir, { recursive: true });
	fs.cpSync(sourceDir, options.destDir, {
		recursive: true,
		force: true,
		filter: (src) => path.basename(src) !== ".DS_Store",
	});

	const installedConfigPath = path.join(options.destDir, "mcp_config.json");
	const config = JSON.parse(fs.readFileSync(installedConfigPath, "utf8"));
	if (!config || typeof config !== "object") {
		throw new Error(`Invalid JSON in "${installedConfigPath}".`);
	}
	if (!config.mcpServers || typeof config.mcpServers !== "object") {
		config.mcpServers = {};
	}
	if (!config.mcpServers.verifik || typeof config.mcpServers.verifik !== "object") {
		config.mcpServers.verifik = {};
	}
	config.mcpServers.verifik.serverUrl = options.serverUrl;
	fs.writeFileSync(installedConfigPath, `${JSON.stringify(config, null, "\t")}\n`, "utf8");

	const nextStep =
		options.mode === "local"
			? `Start the local HTTP server with:\n    VERIFIK_MCP_OAUTH_SECRET=dev-local-secret VERIFIK_MCP_HTTP_PORT=${options.port} node http.js\n  Then open Antigravity -> Plugins / Accounts and sign in to Verifik.`
			: options.mode === "staging"
				? options.usedDefaultStagingUrl
					? "Note: staging-mcp.verifik.co has no DNS record yet. Set VERIFIK_MCP_STAGING_URL or pass --url <stagingUrl> once your staging host is provisioned, then sign in via Antigravity -> Plugins / Accounts."
					: "Open Antigravity -> Plugins / Accounts, select Verifik, and complete OAuth 2.1 sign-in against staging (no Antigravity restart required)."
				: "Open Antigravity -> Plugins / Accounts, select Verifik, and complete OAuth 2.1 sign-in (no Antigravity restart required).";

	console.log("Installed Verifik Antigravity plugin:");
	console.log(`  Path:      ${options.destDir}`);
	console.log(`  Target:    ${options.mode}`);
	console.log(`  serverUrl: ${options.serverUrl}`);
	console.log(`  Next step: ${nextStep}`);
};

try {
	main();
} catch (error) {
	console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
	console.error("Run with --help for usage.");
	process.exit(1);
}
