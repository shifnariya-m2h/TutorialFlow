// Builds what the desktop app ships into desktop/dist: the frontend, one backend bundle and the assets (subtitle font).
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(desktopDir, "..");
const dist = path.join(desktopDir, "dist");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// The bundle loads npm packages from desktop/node_modules, so they must match what the backend is developed with.
const backendDeps = readJson(path.join(root, "backend", "package.json")).dependencies;
const desktopDeps = readJson(path.join(desktopDir, "package.json")).dependencies;
const mismatched = Object.keys(backendDeps).filter((name) => desktopDeps[name] !== backendDeps[name]);
if (mismatched.length) {
  console.error(`desktop/package.json dependencies differ from backend/package.json: ${mismatched.join(", ")}`);
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });

execSync("npm run build", { cwd: path.join(root, "frontend"), stdio: "inherit" });
fs.cpSync(path.join(root, "frontend", "dist"), path.join(dist, "web"), { recursive: true });
fs.cpSync(path.join(root, "backend", "assets"), path.join(dist, "assets"), { recursive: true });

await build({
  entryPoints: [path.join(root, "backend", "src", "index.ts")],
  outfile: path.join(dist, "backend.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  logLevel: "info",
});
