#!/usr/bin/env node
/**
 * Builds the PDF-enabled CanvasKit (WebGL + software surfaces + SkPDF) that
 * the web loader of this fork uses, from the pinned Skia submodule.
 *
 *   1. Checks that externals/skia is at the commit the superproject pins.
 *   2. Applies scripts/canvaskit-web-pdf.patch (or detects it is applied).
 *   3. Runs modules/canvaskit/compile.sh pdf with the Skia-pinned emsdk.
 *   4. Instantiates the result in Node and refuses to package it unless PDF,
 *      WebGL and software surface APIs are all present.
 *   5. Writes dist/canvaskit-web-pdf/{canvaskit.js,canvaskit.wasm,manifest.json}
 *      and stages the loader next to src/web (and lib/*, when built).
 *
 * Usage (from packages/skia):
 *   yarn build-canvaskit-web-pdf
 *
 * Environment:
 *   BUILD_DIR   GN output directory (default: <repo>/build/canvaskit-web-pdf)
 *   EMSDK       activated emsdk (default: externals/skia/third_party/externals/emsdk)
 *   EM_CONFIG   Emscripten config (default: $EMSDK/.emscripten)
 *   EM_CACHE    Emscripten cache (default: <repo>/toolcache/emscripten-cache)
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const {
  stagePdfCanvasKitLoaders,
} = require("./stage-canvaskit-web-pdf-loader");

const packageRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(packageRoot, "../..");
const skiaRoot = path.join(repoRoot, "externals/skia");
const patchFile = path.join(__dirname, "canvaskit-web-pdf.patch");
const buildDir = path.resolve(
  process.env.BUILD_DIR || path.join(repoRoot, "build/canvaskit-web-pdf")
);
const artifactDir = path.join(packageRoot, "dist/canvaskit-web-pdf");
// PDF is additive: keep CanvasKit's default WebGL backend and CPU surfaces.
const buildArgs = ["pdf"];

const timestamp = () => new Date().toISOString();
const log = (message) => console.log(`[${timestamp()}] ${message}`);

function fail(message) {
  console.error(
    `\n[${timestamp()}] CanvasKit Web PDF build failed: ${message}`
  );
  process.exit(1);
}

function git(args, cwd = repoRoot) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function checkPatch(args) {
  return spawnSync("git", args, { stdio: "ignore" }).status === 0;
}

// The Skia commit is the superproject's gitlink, so a submodule bump moves
// the Web build along with the native binaries.
function pinnedSkiaCommit() {
  const entry = git(["ls-tree", "HEAD", "externals/skia"]);
  const commit = entry.split(/\s+/)[2];
  if (!/^[0-9a-f]{40}$/.test(commit || "")) {
    fail(`cannot read the externals/skia gitlink: ${entry}`);
  }
  return commit;
}

function skiaMilestone() {
  const binaries = JSON.parse(
    fs.readFileSync(path.join(packageRoot, "binaries.json"), "utf8")
  );
  return binaries.skia;
}

function ensureSkiaPatch(expectedSkiaCommit) {
  const actual = git(["-C", skiaRoot, "rev-parse", "HEAD"]);
  if (actual !== expectedSkiaCommit) {
    fail(
      `externals/skia is at ${actual}, the superproject pins ${expectedSkiaCommit}. Run git submodule update first.`
    );
  }

  if (checkPatch(["-C", skiaRoot, "apply", "--check", patchFile])) {
    execFileSync("git", ["-C", skiaRoot, "apply", patchFile], {
      stdio: "inherit",
    });
    return "applied";
  }

  if (
    checkPatch(["-C", skiaRoot, "apply", "--reverse", "--check", patchFile])
  ) {
    return "already applied";
  }

  fail(
    "scripts/canvaskit-web-pdf.patch does not apply cleanly to externals/skia. Inspect the Skia submodule changes and refresh the patch."
  );
}

function resolveToolchain() {
  const toolCache = path.join(repoRoot, "toolcache");
  const emsdk =
    process.env.EMSDK || path.join(skiaRoot, "third_party/externals/emsdk");
  const emConfig = process.env.EM_CONFIG || path.join(emsdk, ".emscripten");
  const emCache =
    process.env.EM_CACHE || path.join(toolCache, "emscripten-cache");

  if (!fs.existsSync(path.join(emsdk, "upstream/emscripten/emcc"))) {
    fail(
      `EMSDK does not contain emcc: ${emsdk}. Sync Skia's dependencies (tools/git-sync-deps) and run python3 externals/skia/bin/activate-emsdk.`
    );
  }
  if (!fs.existsSync(emConfig)) {
    fail(`EM_CONFIG does not exist: ${emConfig}`);
  }
  fs.mkdirSync(emCache, { recursive: true });

  const pathEntries = [
    emsdk,
    path.join(emsdk, "upstream/emscripten"),
    path.join(emsdk, "upstream/bin"),
    path.join(skiaRoot, "bin"),
    path.join(skiaRoot, "third_party/ninja"),
    process.env.PATH,
  ].filter(Boolean);

  return {
    EMSDK: emsdk,
    EM_CONFIG: emConfig,
    EM_CACHE: emCache,
    PATH: pathEntries.join(path.delimiter),
  };
}

function sha256(filePath) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

// The TypeScript API (canvaskit-wasm types) this build is used through.
function declaredCanvasKitVersion() {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(packageRoot, "package.json"), "utf8")
  );
  const version = packageJson.dependencies?.["canvaskit-wasm"];
  if (!version) {
    fail("packages/skia must depend on canvaskit-wasm for its types");
  }
  return version;
}

function copyArtifact(name) {
  const source = path.join(buildDir, name);
  if (!fs.existsSync(source)) {
    fail(`CanvasKit did not produce ${source}`);
  }
  const destination = path.join(artifactDir, name);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
  return destination;
}

async function verifyCapabilities() {
  // Refuse to package a PDF-only/CPU artifact as the combined browser build.
  const initialize = require(path.join(buildDir, "canvaskit.js"));
  const canvasKit = await initialize({
    wasmBinary: fs.readFileSync(path.join(buildDir, "canvaskit.wasm")),
  });
  const requiredApis = [
    "GetWebGLContext",
    "MakeWebGLContext",
    "MakeOnScreenGLSurface",
    "MakeRenderTarget",
    "deleteContext",
    "MakeSWCanvasSurface",
  ];
  const missing = requiredApis.filter(
    (name) => typeof canvasKit[name] !== "function"
  );
  if (canvasKit.PDF?.isAvailable() !== true) {
    missing.push("PDF");
  }
  if (missing.length > 0) {
    fail(`combined PDF/WebGL APIs missing: ${missing.join(", ")}`);
  }
  // A one-page document proves SkPDF is linked, not only bound.
  const document = canvasKit.PDF.MakeDocument({ title: "build check" });
  // Embind checks the arity: the content rect is passed, as undefined. The
  // page canvas belongs to the document and must not be deleted.
  const page = document._beginPage(72, 72, undefined);
  if (!page) {
    fail("the PDF document did not open a page");
  }
  document._endPage();
  const bytes = document._close();
  document.delete();
  const header = Buffer.from(bytes.slice(0, 5)).toString("latin1");
  if (header !== "%PDF-") {
    fail(`the PDF document did not produce PDF bytes (got ${header})`);
  }
}

async function main() {
  if (!fs.existsSync(patchFile)) {
    fail(`tracked patch is missing: ${patchFile}`);
  }
  const canvasKitVersion = declaredCanvasKitVersion();
  const skiaCommit = pinnedSkiaCommit();
  const milestone = skiaMilestone();

  const patchState = ensureSkiaPatch(skiaCommit);
  log(`CanvasKit PDF patch ${patchState}`);
  const toolchain = resolveToolchain();
  log(`Compiling CanvasKit (${buildArgs.join(" ")}) into ${buildDir}`);
  const result = spawnSync(
    "bash",
    [path.join(skiaRoot, "modules/canvaskit/compile.sh"), ...buildArgs],
    {
      cwd: skiaRoot,
      env: {
        ...process.env,
        ...toolchain,
        BUILD_DIR: buildDir,
      },
      stdio: "inherit",
    }
  );
  if (result.status !== 0) {
    fail(`compile.sh exited with status ${result.status}`);
  }

  await verifyCapabilities();

  fs.rmSync(artifactDir, { recursive: true, force: true });
  const canvasKitJs = copyArtifact("canvaskit.js");
  const canvasKitWasm = copyArtifact("canvaskit.wasm");

  const manifest = {
    schemaVersion: 2,
    artifactName: `canvaskit-web-pdf-${milestone}-${skiaCommit.slice(0, 7)}`,
    canvasKitVersion,
    skiaMilestone: milestone,
    skiaCommit,
    buildArgs,
    capabilities: { pdf: true, webgl: true, software: true },
    patch: {
      file: "scripts/canvaskit-web-pdf.patch",
      sha256: sha256(patchFile),
    },
    files: {
      "canvaskit.js": sha256(canvasKitJs),
      "canvaskit.wasm": sha256(canvasKitWasm),
    },
    sizes: {
      "canvaskit.js": fs.statSync(canvasKitJs).size,
      "canvaskit.wasm": fs.statSync(canvasKitWasm).size,
    },
  };
  fs.writeFileSync(
    path.join(artifactDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`
  );

  const staged = stagePdfCanvasKitLoaders();
  log(`Artifacts written to ${artifactDir}`);
  log(
    `Loaders staged in ${staged.map((dir) => path.relative(packageRoot, dir)).join(", ")}`
  );
  console.log(JSON.stringify(manifest, null, 2));
}

main().catch((error) => fail(error.message));
