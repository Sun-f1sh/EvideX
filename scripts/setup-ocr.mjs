#!/usr/bin/env node
/**
 * Vendors the tesseract.js worker, WASM core and English language data into /public/tesseract
 * so SmartScan runs entirely on-device without third-party requests at scan time.
 * The application falls back to the CDN if these assets are absent.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const target = path.join(root, "public", "tesseract");
mkdirSync(path.join(target, "core"), { recursive: true });
mkdirSync(path.join(target, "lang"), { recursive: true });

const workerSource = path.join(root, "node_modules", "tesseract.js", "dist", "worker.min.js");
if (!existsSync(workerSource)) {
  console.error("tesseract.js is not installed. Run npm install first.");
  process.exit(1);
}
cpSync(workerSource, path.join(target, "worker.min.js"));

const coreDir = path.join(root, "node_modules", "tesseract.js-core");
let copied = 0;
if (existsSync(coreDir)) {
  for (const file of readdirSync(coreDir)) {
    if (file.endsWith(".wasm") || file.endsWith(".wasm.js") || /^tesseract-core.*\.js$/.test(file)) {
      cpSync(path.join(coreDir, file), path.join(target, "core", file));
      copied += 1;
    }
  }
}
console.log(`Copied ${copied} tesseract core files.`);

const langFile = path.join(target, "lang", "eng.traineddata.gz");
if (existsSync(langFile) && (await import("node:fs")).statSync(langFile).size > 100_000) {
  console.log("Language data already present.");
} else {
  const url = "https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    writeFileSync(langFile, buffer);
    console.log(`Downloaded English language data (${Math.round(buffer.length / 1024)} KiB).`);
  } catch (error) {
    console.warn(`Could not download language data: ${error.message}`);
    console.warn("SmartScan will fall back to the public CDN for language data at scan time.");
  }
}

console.log(`OCR assets ready in ${target}`);
