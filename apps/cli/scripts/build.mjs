import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const packageDirectory = path.resolve(scriptDirectory, "..");
const packageJsonPath = path.join(packageDirectory, "package.json");
const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));

if (typeof packageJson.version !== "string") {
  throw new Error("The CLI package must define a valid version.");
}

await build({
  entryPoints: [path.join(packageDirectory, "src/index.ts")],
  outfile: path.join(packageDirectory, "dist/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["@clack/prompts", "commander", "execa"],
  define: {
    __FRONTFORGEKIT_VERSION__: JSON.stringify(packageJson.version),
  },
  banner: {
    js: "#!/usr/bin/env node",
  },
  sourcemap: true,
  sourcesContent: false,
});
