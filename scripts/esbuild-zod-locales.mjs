import path from "node:path";

const KEEP_LOCALES = new Set(["en.js", "es.js", "index.js"]);

/**
 * Zod 4 re-exports every locale from `zod/v4`. The MCP App bundles only need
 * English and Spanish validation messages, and the Workbench HTML must stay
 * under the 500 KiB limit enforced by the build and tests.
 */
export const dropUnusedZodLocalesPlugin = {
	name: "drop-unused-zod-locales",
	setup(build) {
		build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/][^\\/]+\.js$/ }, (args) => {
			if (KEEP_LOCALES.has(path.basename(args.path))) return null;
			return { contents: "export default {};\n", loader: "js" };
		});
	},
};
