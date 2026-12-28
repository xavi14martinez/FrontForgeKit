/**
 * Defines the Cloudflare CLI dependencies and project conventions.
 */

/** Pins the latest stable Cloudflare CLI version verified for this release. */
export const CLOUDFLARE_CLI_VERSION = "1.4.0";

/** Defines the official Cloudflare CLI package. */
export const CLOUDFLARE_CLI_PACKAGE_NAME = "cf";

/** Pins the latest stable Cloudflare Vite plugin version verified for this release. */
export const CLOUDFLARE_VITE_PLUGIN_VERSION = "2.2.3";

/** Defines the official Cloudflare Vite plugin package. */
export const CLOUDFLARE_VITE_PLUGIN_PACKAGE_NAME = "@cloudflare/vite-plugin";

/** Defines the Cloudflare project configuration filename. */
export const CLOUDFLARE_CONFIGURATION_FILE = "cloudflare.config.ts";

/** Defines the Cloudflare build output directory ignored by Git. */
export const CLOUDFLARE_GITIGNORE_ENTRY = ".cloudflare/";

/** Defines Wrangler configuration files that must not be overwritten. */
export const WRANGLER_CONFIGURATION_FILES = [
  "wrangler.jsonc",
  "wrangler.json",
  "wrangler.toml",
] as const;

/** Defines the minimum Node.js version required by the Cloudflare CLI. */
export const MINIMUM_NODE_VERSION = "22.19.0";
