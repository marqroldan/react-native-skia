#!/usr/bin/env node
/**
 * Packs this fork as the npm package react-native-skia-pdf, after checking
 * that everything it ships belongs to one release:
 *
 *   - package.json still describes the source package (react-native-skia
 *     0.0.0) and points at the fork's repository;
 *   - binaries.json is the checksums.json package-binaries wrote after
 *     verifying the PDF backend (capabilities.pdf), not upstream's stock pin,
 *     and, with --release-dir, matches that checksums.json and its assets;
 *   - the native build defines SK_SUPPORT_PDF on every platform and the copied
 *     Skia headers carry the PDF API of the same milestone;
 *   - dist/canvaskit-web-pdf was built by build-canvaskit-web-pdf.js from the
 *     Skia commit the superproject pins, with PDF, WebGL and software
 *     surfaces, and its loader is staged in src/web, lib/module and
 *     lib/commonjs;
 *   - lib/ was built (yarn build).
 *
 * The files `npm pack` would ship are copied to a fresh staging directory,
 * where only package.json's name and version change, and packed there. A
 * manifest describing the tarball and its inputs is written next to it.
 * Nothing is published: the publish command is printed for the owner.
 *
 * Usage (from packages/skia, after yarn build and yarn build-canvaskit-web-pdf):
 *   node scripts/pack-pdf-package.js --version=3.13.1 [--release-dir=build/release] [--output=<dir>]
 *
 * Options:
 *   --version      The npm version of react-native-skia-pdf (default 3.13.1).
 *   --release-dir  The output of `yarn package-binaries` for binaries.json's
 *                  release: binaries.json must equal its checksums.json.
 *   --output       Where the staging directory, tarball and manifest go
 *                  (default: <repo>/release-staging).
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const {
  stagePdfCanvasKitLoaders,
  fingerprintModule,
  LOADER,
  FINGERPRINT,
  WASM,
} = require("./stage-canvaskit-web-pdf-loader");

const packageRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(packageRoot, "../..");
const sourcePackageName = "react-native-skia";
const publishPackageName = "react-native-skia-pdf";
const forkRepository = "https://github.com/marqroldan/react-native-skia.git";
const forkReleases =
  "https://github.com/marqroldan/react-native-skia/releases/download";
const defaultVersion = "3.13.1";

const timestamp = () => new Date().toISOString();
const log = (message) => console.error(`[${timestamp()}] ${message}`);

function fail(message) {
  throw new Error(`PDF package preparation failed: ${message}`);
}

function option(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : undefined;
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fail(`cannot read ${file}: ${error.message}`);
  }
};

const readText = (file) =>
  fs.readFileSync(path.join(packageRoot, file), "utf8");

const sha256 = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const git = (args, cwd = repoRoot) => {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
};

function requireFile(relativePath) {
  const file = path.join(packageRoot, relativePath);
  const stat = fs.existsSync(file) ? fs.lstatSync(file) : null;
  if (!stat || !stat.isFile()) {
    fail(`${relativePath} is missing`);
  }
  return file;
}

function validateSourcePackage(sourcePackage) {
  if (sourcePackage.name !== sourcePackageName) {
    fail(`package.json name must remain ${sourcePackageName}`);
  }
  if (sourcePackage.version !== "0.0.0") {
    fail("package.json version must remain 0.0.0; pass --version instead");
  }
  if (sourcePackage.repository?.url !== `git+${forkRepository}`) {
    fail(`package.json repository must point to ${forkRepository}`);
  }
  for (const script of [
    "scripts/setup-canvaskit.js",
    "scripts/build-canvaskit-web-pdf.js",
    "scripts/stage-canvaskit-web-pdf-loader.js",
    "scripts/canvaskit-web-pdf.patch",
  ]) {
    if (!sourcePackage.files.includes(script)) {
      fail(`package.json files must ship ${script}`);
    }
  }
}

function validateNativeConfiguration() {
  const checks = [
    ["react-native-skia.podspec", "SK_SUPPORT_PDF=1"],
    ["react-native-skia.podspec", forkRepository],
    ["Package.swift", '.define("SK_SUPPORT_PDF", to: "1")'],
    ["android/CMakeLists.txt", "-DSK_SUPPORT_PDF"],
    ["android/build.gradle", forkReleases],
    ["scripts/apple-binaries-utils.sh", forkReleases],
    ["scripts/skia-configuration.ts", '["skia_enable_pdf", true]'],
  ];
  for (const [file, needle] of checks) {
    if (!readText(file).includes(needle)) {
      fail(`${file} must contain ${needle}`);
    }
  }
}

function validateBinaries(releaseDir) {
  const binaries = readJson(path.join(packageRoot, "binaries.json"));
  if (binaries.capabilities?.pdf !== true) {
    fail(
      "binaries.json has no capabilities.pdf: it is upstream's stock pin. Run yarn package-binaries --skia-version=<branch> --update-binaries-json and upload its assets to the fork's binaries-<version> release"
    );
  }
  if (!/^\d+\.\d+\.\d+$/.test(binaries.version)) {
    fail(
      `binaries.json version ${binaries.version} is not <major>.<minor>.<patch>`
    );
  }
  if (binaries.tag !== `binaries-${binaries.version}`) {
    fail(
      `binaries.json tag ${binaries.tag} does not match ${binaries.version}`
    );
  }
  if (releaseDir) {
    const checksums = readJson(path.join(releaseDir, "checksums.json"));
    if (JSON.stringify(checksums) !== JSON.stringify(binaries)) {
      fail(`binaries.json differs from ${releaseDir}/checksums.json`);
    }
    for (const [name, { sha256: expected, size }] of Object.entries(
      binaries.assets
    )) {
      const asset = path.join(releaseDir, name);
      if (!fs.existsSync(asset)) {
        fail(`release asset ${asset} is missing`);
      }
      if (fs.statSync(asset).size !== size || sha256(asset) !== expected) {
        fail(`release asset ${asset} does not match binaries.json`);
      }
    }
  }
  return binaries;
}

function validateHeaders(binaries) {
  requireFile("cpp/skia/include/docs/SkPDFDocument.h");
  requireFile("cpp/skia/include/docs/SkPDFJpegHelpers.h");
  const milestone = readText("cpp/skia/include/core/SkMilestone.h").match(
    /#define SK_MILESTONE (\d+)/
  )?.[1];
  const expected = binaries.skia.match(/^m(\d+)/)?.[1];
  if (!milestone || milestone !== expected) {
    fail(
      `cpp/skia carries Skia m${milestone} headers, binaries.json is ${binaries.skia}: run yarn copy-skia-headers`
    );
  }
}

function validateWebArtifact(binaries) {
  const artifactDir = path.join(packageRoot, "dist/canvaskit-web-pdf");
  const manifest = readJson(path.join(artifactDir, "manifest.json"));
  const gitlink = git(["ls-tree", "HEAD", "externals/skia"]).split(/\s+/)[2];
  if (!gitlink || manifest.skiaCommit !== gitlink) {
    fail(
      `the Web PDF build is for Skia ${manifest.skiaCommit}, the superproject pins ${gitlink}: run yarn build-canvaskit-web-pdf`
    );
  }
  if (manifest.skiaMilestone !== binaries.skia) {
    fail(
      `the Web PDF build is ${manifest.skiaMilestone}, binaries.json is ${binaries.skia}`
    );
  }
  if (
    manifest.capabilities?.pdf !== true ||
    manifest.capabilities?.webgl !== true ||
    manifest.capabilities?.software !== true ||
    !manifest.buildArgs?.includes("pdf") ||
    manifest.buildArgs.includes("cpu")
  ) {
    fail("the Web build must enable PDF, WebGL and software surfaces together");
  }
  if (
    manifest.patch?.sha256 !==
    sha256(path.join(__dirname, "canvaskit-web-pdf.patch"))
  ) {
    fail("the Web PDF build used another revision of canvaskit-web-pdf.patch");
  }
  for (const name of ["canvaskit.js", WASM]) {
    if (manifest.files?.[name] !== sha256(path.join(artifactDir, name))) {
      fail(`dist/canvaskit-web-pdf/${name} does not match manifest.json`);
    }
  }

  // The tracked src/web copies must already be this build: staging would
  // otherwise rewrite committed files while packing.
  const trackedWasm = requireFile(path.join("src/web", WASM));
  if (
    sha256(requireFile(path.join("src/web", LOADER))) !==
      manifest.files["canvaskit.js"] ||
    sha256(trackedWasm) !== manifest.files[WASM] ||
    fs.readFileSync(requireFile(path.join("src/web", FINGERPRINT)), "utf8") !==
      fingerprintModule(manifest, fs.readFileSync(trackedWasm))
  ) {
    fail(
      "src/web does not hold this Web PDF build: run yarn stage-canvaskit-web-pdf and commit src/web"
    );
  }

  // The loader next to src/web (Metro reads src via the react-native field)
  // and in both lib outputs, byte for byte from the verified artifact.
  stagePdfCanvasKitLoaders({ requireLib: true });
  for (const directory of ["src/web", "lib/module/web", "lib/commonjs/web"]) {
    const loader = requireFile(path.join(directory, LOADER));
    requireFile(path.join(directory, FINGERPRINT));
    const wasm = requireFile(path.join(directory, WASM));
    if (sha256(loader) !== manifest.files["canvaskit.js"]) {
      fail(`${directory}/${LOADER} is not the verified canvaskit.js`);
    }
    if (sha256(wasm) !== manifest.files[WASM]) {
      fail(`${directory}/${WASM} is not the verified canvaskit.wasm`);
    }
  }
  return manifest;
}

function validateLib() {
  for (const file of [
    "lib/module/index.js",
    "lib/module/renderer/PDF.js",
    "lib/module/web/LoadSkiaWeb.js",
    "lib/commonjs/index.js",
    "lib/typescript/index.d.ts",
    "lib/typescript/src/skia/types/PDF/index.d.ts",
  ]) {
    requireFile(file);
  }
}

function packFiles() {
  const output = execFileSync(
    "npm",
    ["pack", "--dry-run", "--ignore-scripts", "--json"],
    { cwd: packageRoot, encoding: "utf8" }
  );
  const [result] = JSON.parse(output);
  if (!result?.files) {
    fail("npm returned no file list");
  }
  return result.files.map((entry) => entry.path.replace(/\\/g, "/"));
}

function stage(files, stagedRoot) {
  for (const relativePath of files) {
    if (
      path.isAbsolute(relativePath) ||
      relativePath.split("/").includes("..")
    ) {
      fail(`npm listed an unsafe path: ${relativePath}`);
    }
    const source = path.join(packageRoot, relativePath);
    const stat = fs.lstatSync(source);
    if (!stat.isFile()) {
      fail(`npm listed a non-regular file: ${relativePath}`);
    }
    const destination = path.join(stagedRoot, relativePath);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(destination, stat.mode & 0o777);
  }
}

function main() {
  const version = option("version") || defaultVersion;
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    fail(`invalid version ${version}`);
  }
  const releaseDir = option("release-dir")
    ? path.resolve(option("release-dir"))
    : undefined;
  const outputDir = path.resolve(
    option("output") || path.join(repoRoot, "release-staging")
  );

  const sourcePackage = readJson(path.join(packageRoot, "package.json"));
  validateSourcePackage(sourcePackage);
  validateNativeConfiguration();
  const binaries = validateBinaries(releaseDir);
  validateHeaders(binaries);
  validateLib();
  const web = validateWebArtifact(binaries);
  log("Sources, native pin, headers, lib and Web PDF build are consistent");

  fs.mkdirSync(outputDir, { recursive: true });
  const stagingRoot = fs.mkdtempSync(
    path.join(outputDir, `${publishPackageName}-${version}-`)
  );
  const stagedPackage = path.join(stagingRoot, "package");
  const files = packFiles();
  for (const required of [
    "binaries.json",
    "cpp/skia/include/docs/SkPDFDocument.h",
    "dist/canvaskit-web-pdf/canvaskit.wasm",
    "dist/canvaskit-web-pdf/manifest.json",
    `lib/module/web/${LOADER}`,
    `lib/module/web/${FINGERPRINT}`,
    `src/web/${LOADER}`,
  ]) {
    if (!files.includes(required)) {
      fail(`npm would not ship ${required}`);
    }
  }
  stage(files, stagedPackage);

  const stagedPackageJson = path.join(stagedPackage, "package.json");
  const packageJson = readJson(stagedPackageJson);
  packageJson.name = publishPackageName;
  packageJson.version = version;
  fs.writeFileSync(
    stagedPackageJson,
    `${JSON.stringify(packageJson, null, 2)}\n`
  );

  const [packed] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", outputDir],
      { cwd: stagedPackage, encoding: "utf8" }
    )
  );
  const tarball = path.join(outputDir, packed.filename);
  if (packed.filename !== `${publishPackageName}-${version}.tgz`) {
    fail(`npm produced ${packed.filename}`);
  }

  const manifest = {
    schemaVersion: 2,
    createdAt: timestamp(),
    package: {
      name: publishPackageName,
      version,
      sourceName: sourcePackageName,
      filename: packed.filename,
      sha256: sha256(tarball),
      bytes: fs.statSync(tarball).size,
      integrity: packed.integrity,
      fileCount: packed.files.length,
    },
    source: {
      repository: forkRepository,
      head: git(["rev-parse", "HEAD"]) || null,
      worktreeDirty: git(["status", "--porcelain"]).length > 0,
      skiaCommit: web.skiaCommit,
    },
    nativeBinaries: {
      release: `${forkReleases}/${binaries.tag}`,
      version: binaries.version,
      skia: binaries.skia,
      dawn: binaries.dawn,
    },
    webPdf: {
      artifactName: web.artifactName,
      skiaCommit: web.skiaCommit,
      buildArgs: web.buildArgs,
      patch: web.patch,
      files: web.files,
      loader: `lib/module/web/${LOADER}`,
    },
    packaging: {
      transform: ["package.json:name", "package.json:version"],
      stagedPackage,
    },
  };
  const manifestPath = `${tarball}.manifest.json`;
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  log(`Packed ${tarball}`);
  log(`Manifest ${manifestPath}`);
  log(
    `Before publishing, upload the assets of ${binaries.tag} to ${forkRepository.replace(/\.git$/, "")}/releases. For a local publish, run npm publish --access public --provenance=false with the tarball path.`
  );
  console.log(JSON.stringify(manifest, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`[${timestamp()}] ${error.message}`);
  process.exitCode = 1;
}
