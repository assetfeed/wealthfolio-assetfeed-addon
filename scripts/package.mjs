// Builds release/wealthfolio-assetfeed-addon-<version>.zip: manifest.json, dist/ and README.md at the archive root.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { zipSync } from "fflate";

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
if (manifest.version !== pkg.version) {
  console.error(`manifest.json (${manifest.version}) and package.json (${pkg.version}) disagree on the version.`);
  process.exit(1);
}

const files = {};
const add = (name, path) => {
  files[name] = [readFileSync(path), { mtime: new Date("2026-01-01T00:00:00Z"), level: 9 }];
};
const walk = (dir, prefix) => {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, posix.join(prefix, entry));
    else if (!entry.endsWith(".map") && !entry.endsWith(".zip")) add(posix.join(prefix, entry), full);
  }
};

add("manifest.json", "manifest.json");
add("README.md", "README.md");
walk("dist", "dist");
if (!files["dist/addon.js"]) {
  console.error("dist/addon.js is missing. Run `pnpm build` first.");
  process.exit(1);
}

mkdirSync("release", { recursive: true });
const out = join("release", `wealthfolio-assetfeed-addon-${manifest.version}.zip`);
writeFileSync(out, zipSync(files));
console.log(`${out}: ${Object.keys(files).join(", ")}`);
