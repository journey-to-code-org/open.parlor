// Compiles a game written in Go to one .wasm file: node scripts/build-go.mjs <game>
//
// The game's folder is a Go module with a main package of //go:wasmexport functions; it is built for
// GOOS=wasip1 as a WASI reactor (-buildmode=c-shared, Go 1.24 or later): a module with no main loop,
// whose exports the page calls. The functions it imports from WASI are given by host/go.ts.
// Like the C games' .wasm, the output is committed, with a hash of its sources beside it, so building
// the site needs no Go.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sourcesHash } from "./sources.mjs";

const root = join(import.meta.dirname, "..");
const game = process.argv[2];
if (!game) throw new Error("usage: node scripts/build-go.mjs <game>");
const dir = join(root, "games", game);
const config = JSON.parse(readFileSync(join(dir, "build.json"), "utf8"));
const out = join(dir, config.output);

const version = execFileSync("go", ["env", "GOVERSION"], { encoding: "utf8" }).trim();
const [, major, minor] = /^go(\d+)\.(\d+)/.exec(version) ?? [];
if (!(Number(major) > 1 || Number(minor) >= 24)) throw new Error(`Go 1.24 or later is needed for //go:wasmexport; this is ${version}`);

execFileSync("go", ["build", "-buildmode=c-shared", "-trimpath", "-ldflags=-s -w -buildid=", "-o", out, "."], {
  cwd: dir,
  stdio: "inherit",
  env: { ...process.env, GOOS: "wasip1", GOARCH: "wasm", CGO_ENABLED: "0" },
});
writeFileSync(`${out}.json`, `${JSON.stringify({ sources: sourcesHash(dir), go: version }, null, 2)}\n`);
console.log(`${config.output}: ${Math.round(statSync(out).size / 1024)} KB (${version})`);
