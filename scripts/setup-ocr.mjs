#!/usr/bin/env node
/**
 * Prepares the browser-side Tesseract assets SmartScan needs at runtime.
 *
 * Everything is copied from installed npm packages, so `npm install` followed
 * by `npm run build` reproduces the same assets with no network access and no
 * machine-specific state:
 *
 *   public/tesseract/worker.min.js              tesseract.js worker
 *   public/tesseract/core/tesseract-core*.{js,wasm.js,wasm}
 *   public/tesseract/lang/eng.traineddata.gz    @tesseract.js-data/eng
 *   public/tesseract/manifest.json              file list + SHA-256 digests
 *
 * Missing assets are a build error, not a silent CDN fallback: a deployment
 * without OCR assets would otherwise fail only when a user scans a pack.
 *
 * Usage:
 *   node scripts/setup-ocr.mjs           write assets and manifest
 *   node scripts/setup-ocr.mjs --check   verify existing assets, write nothing
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const target = path.join(root, "public", "tesseract");
const checkOnly = process.argv.includes("--check");

const tesseractPackagePath = path.join(root, "node_modules", "tesseract.js", "package.json");
const dataPackagePath = path.join(root, "node_modules", "@tesseract.js-data", "eng", "package.json");
const workerSource = path.join(root, "node_modules", "tesseract.js", "dist", "worker.min.js");
const coreSource = path.join(root, "node_modules", "tesseract.js-core");
const langSource = path.join(root, "node_modules", "@tesseract.js-data", "eng", "4.0.0", "eng.traineddata.gz");

const REQUIRED_CORE_FILES = [
  "tesseract-core.wasm.js",
  "tesseract-core.wasm",
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-lstm.wasm",
  "tesseract-core-simd.wasm.js",
  "tesseract-core-simd.wasm",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm",
];

const MINIMUM_BYTES = {
  worker: 10_000,
  core: 100_000,
  language: 1_000_000,
};

function fail(message) {
  console.error(`[evidex][ocr] ${message}`);
  process.exit(1);
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function bytes(file) {
  return statSync(file).size;
}

function packageVersion(file, label) {
  if (!existsSync(file)) fail(`${label} is not installed. Run "npm install" before building.`);
  try {
    return JSON.parse(readFileSync(file, "utf8")).version;
  } catch {
    return "unknown";
  }
}

function collectCoreFiles() {
  if (!existsSync(coreSource)) {
    fail("tesseract.js-core is not installed. Run \"npm install\" before building.");
  }
  const present = new Set(readdirSync(coreSource));
  const missing = REQUIRED_CORE_FILES.filter((file) => !present.has(file));
  if (missing.length) {
    fail(`tesseract.js-core is missing required files: ${missing.join(", ")}. Run "npm install" to restore the package.`);
  }
  return readdirSync(coreSource)
    .filter((file) => /^tesseract-core.*\.(?:js|wasm)$/.test(file))
    .sort();
}

function expectedLayout() {
  const coreFiles = collectCoreFiles();
  return {
    workerPath: "worker.min.js",
    coreFiles,
    languagePath: path.join("lang", "eng.traineddata.gz"),
  };
}

function verifyExisting() {
  const layout = expectedLayout();
  const manifestPath = path.join(target, "manifest.json");
  if (!existsSync(manifestPath)) {
    fail(`OCR assets are missing. Run "npm run ocr:setup" (npm run build does this automatically).`);
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    fail("OCR manifest is not valid JSON. Run \"npm run ocr:setup\" to regenerate it.");
  }
  if (!Array.isArray(manifest.files) || manifest.language !== "eng") {
    fail("OCR manifest is incomplete. Run \"npm run ocr:setup\" to regenerate it.");
  }
  const entryFor = (relative) => manifest.files.find((entry) => entry.path === relative);
  const required = [layout.workerPath, layout.languagePath, ...layout.coreFiles.map((file) => path.join("core", file))];
  const problems = [];
  for (const relative of required) {
    const entry = entryFor(relative);
    const absolute = path.join(target, relative);
    if (!entry) {
      problems.push(`${relative} is not in the manifest`);
      continue;
    }
    if (!existsSync(absolute)) {
      problems.push(`${relative} is missing on disk`);
      continue;
    }
    if (bytes(absolute) !== entry.bytes) {
      problems.push(`${relative} has size ${bytes(absolute)}, expected ${entry.bytes}`);
      continue;
    }
    if (sha256(absolute) !== entry.sha256) problems.push(`${relative} does not match its recorded digest`);
  }
  if (problems.length) fail(`OCR assets failed verification:\n  - ${problems.join("\n  - ")}`);
  console.log(`[evidex][ocr] verified ${required.length} assets in ${target}`);
}

function writeAssets() {
  const workerVersion = packageVersion(tesseractPackagePath, "tesseract.js");
  const languageVersion = packageVersion(dataPackagePath, "@tesseract.js-data/eng");
  const layout = expectedLayout();

  if (!existsSync(workerSource)) fail("tesseract.js worker.min.js is missing. Run \"npm install\" before building.");
  if (bytes(workerSource) < MINIMUM_BYTES.worker) fail("tesseract.js worker.min.js looks truncated.");

  if (!existsSync(langSource)) {
    fail("@tesseract.js-data/eng language data is missing. Run \"npm install\" before building.");
  }
  if (bytes(langSource) < MINIMUM_BYTES.language) {
    fail(`English language data looks truncated (${bytes(langSource)} bytes). Reinstall @tesseract.js-data/eng.`);
  }

  // Rebuild the directory from scratch so stale files from older versions can
  // never be served alongside the current manifest.
  rmSync(target, { recursive: true, force: true });
  mkdirSync(path.join(target, "core"), { recursive: true });
  mkdirSync(path.join(target, "lang"), { recursive: true });

  const written = [];
  const add = (source, relative, minimum) => {
    const destination = path.join(target, relative);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, readFileSync(source));
    const size = bytes(destination);
    if (size < minimum) fail(`${relative} was copied but is only ${size} bytes.`);
    written.push({ path: relative, bytes: size, sha256: sha256(destination) });
  };

  add(workerSource, layout.workerPath, MINIMUM_BYTES.worker);
  for (const file of layout.coreFiles) {
    add(path.join(coreSource, file), path.join("core", file), file.endsWith(".js") ? 100 : MINIMUM_BYTES.core);
  }
  add(langSource, layout.languagePath, MINIMUM_BYTES.language);

  written.sort((a, b) => a.path.localeCompare(b.path));
  const manifest = {
    schemaVersion: 1,
    generatedBy: "scripts/setup-ocr.mjs",
    engine: "tesseract.js",
    engineVersion: workerVersion,
    language: "eng",
    languageDataVersion: languageVersion,
    workerPath: layout.workerPath,
    corePath: "core",
    langPath: "lang",
    languageFile: layout.languagePath,
    totalBytes: written.reduce((total, entry) => total + entry.bytes, 0),
    files: written,
  };
  writeFileSync(path.join(target, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(
    `[evidex][ocr] prepared ${written.length} assets (${(manifest.totalBytes / (1024 * 1024)).toFixed(1)} MiB) in ${target}`
  );
}

expectedLayout();
if (checkOnly) verifyExisting();
else writeAssets();
