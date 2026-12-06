import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const root = process.cwd();
const target = path.join(root, "public", "tesseract");

interface Manifest {
  schemaVersion: number;
  engine: string;
  language: string;
  workerPath: string;
  corePath: string;
  langPath: string;
  languageFile: string;
  totalBytes: number;
  files: Array<{ path: string; bytes: number; sha256: string }>;
}

let manifest: Manifest;

beforeAll(() => {
  // Run the same preparation that `npm run build` runs, from a deterministic
  // package-only source (no network, no developer-local files).
  execFileSync(process.execPath, ["scripts/setup-ocr.mjs"], { cwd: root, stdio: "pipe" });
  manifest = JSON.parse(readFileSync(path.join(target, "manifest.json"), "utf8")) as Manifest;
}, 60_000);

describe("OCR build assets", () => {
  it("writes a manifest for tesseract.js with English data", () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.engine).toBe("tesseract.js");
    expect(manifest.language).toBe("eng");
    expect(manifest.workerPath).toBe("worker.min.js");
    expect(manifest.corePath).toBe("core");
    expect(manifest.langPath).toBe("lang");
    expect(manifest.languageFile).toBe(path.join("lang", "eng.traineddata.gz"));
    expect(manifest.totalBytes).toBeGreaterThan(5_000_000);
  });

  it("contains the worker, every core variant and the language model at their referenced paths", () => {
    const required = [
      manifest.workerPath,
      manifest.languageFile,
      ...["tesseract-core.wasm.js", "tesseract-core.wasm", "tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm", "tesseract-core-simd.wasm.js", "tesseract-core-simd.wasm", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm"].map(
        (file) => path.join(manifest.corePath, file)
      ),
    ];
    for (const relative of required) {
      const absolute = path.join(target, relative);
      expect(existsSync(absolute), `${relative} should exist`).toBe(true);
      expect(statSync(absolute).size).toBeGreaterThan(0);
      const entry = manifest.files.find((file) => file.path === relative);
      expect(entry, `${relative} should be listed in the manifest`).toBeDefined();
    }
    expect(statSync(path.join(target, manifest.languageFile)).size).toBeGreaterThan(1_000_000);
  });

  it("records digests that match the files on disk", () => {
    for (const entry of manifest.files) {
      const absolute = path.join(target, entry.path);
      const digest = createHash("sha256").update(readFileSync(absolute)).digest("hex");
      expect(digest, `${entry.path} digest`).toBe(entry.sha256);
      expect(statSync(absolute).size).toBe(entry.bytes);
    }
  });

  it("references exactly the core files the Tesseract worker loads", () => {
    const worker = readFileSync(path.join(target, manifest.workerPath), "utf8");
    const wasmEntries = manifest.files.filter((file) => file.path.endsWith(".wasm.js"));
    expect(wasmEntries.length).toBeGreaterThanOrEqual(4);
    for (const entry of wasmEntries) {
      expect(worker, `${path.basename(entry.path)} should be referenced by the worker`).toContain(
        path.basename(entry.path)
      );
    }
  });

  it("passes the build-time asset check", () => {
    expect(() =>
      execFileSync(process.execPath, ["scripts/setup-ocr.mjs", "--check"], { cwd: root, stdio: "pipe" })
    ).not.toThrow();
  });

  it("does not fall back to third-party OCR assets at scan time", () => {
    const client = readFileSync(path.join(root, "components", "app", "SmartScanClient.tsx"), "utf8");
    expect(client).toContain("loadOcrManifest");
    expect(client).toContain("manifest.workerPath");
    // A bare createWorker(..., { logger }) would download from the CDN.
    expect(client).not.toMatch(/createWorker\("eng",\s*1,\s*\{\s*logger\s*\}\)/);
  });
});
