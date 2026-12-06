"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client";
import { Alert, Badge, Button, Card, Field, Input } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { PREFILL_KEY } from "./VerifyWorkspace";

interface ScanRecord {
  id: number;
  filename: string;
  confidence: number;
  status: string;
  created_at: string;
  fields: Record<string, string>;
  fieldConfidence: Record<string, number>;
  raw_text: string;
}

const FIELD_ORDER: Array<{ key: string; label: string; mono?: boolean }> = [
  { key: "name", label: "Medicine name" },
  { key: "brand", label: "Brand" },
  { key: "composition", label: "Composition" },
  { key: "strength", label: "Strength" },
  { key: "dosageForm", label: "Dosage form" },
  { key: "manufacturer", label: "Manufacturer" },
  { key: "batchNumber", label: "Batch number", mono: true },
  { key: "manufacturedOn", label: "Manufacturing date", mono: true },
  { key: "expiresOn", label: "Expiry date", mono: true },
  { key: "licenceNumber", label: "Licence number", mono: true },
  { key: "barcode", label: "Barcode / GTIN", mono: true },
];

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const OCR_BASE = "/tesseract";

interface OcrManifest {
  schemaVersion: number;
  engine: string;
  language: string;
  workerPath: string;
  corePath: string;
  langPath: string;
  languageFile: string;
  files: Array<{ path: string; bytes: number }>;
}

let manifestRequest: Promise<OcrManifest> | null = null;

/**
 * The build writes public/tesseract/manifest.json. Loading it first turns a
 * missing deployment asset into one clear error instead of an opaque worker
 * failure (and avoids silently downloading assets from a third party).
 */
async function loadOcrManifest(): Promise<OcrManifest> {
  manifestRequest ??= (async () => {
    const response = await fetch(`${OCR_BASE}/manifest.json`, { cache: "force-cache" });
    if (!response.ok) {
      throw new Error(`OCR assets are not deployed (manifest returned HTTP ${response.status})`);
    }
    const manifest = (await response.json()) as OcrManifest;
    const required = [manifest.workerPath, manifest.languageFile, `${manifest.corePath}/tesseract-core-simd.wasm.js`];
    if (!manifest.language || manifest.language !== "eng" || required.some((file) => !manifest.files?.some((entry) => entry.path === file))) {
      throw new Error("OCR asset manifest is incomplete");
    }
    return manifest;
  })().catch((error) => {
    manifestRequest = null;
    throw error;
  });
  return manifestRequest;
}

export function SmartScanClient({ maxUploadMb, minConfidence }: { maxUploadMb: number; minConfidence: number }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ status: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [fieldConfidence, setFieldConfidence] = useState<Record<string, number>>({});
  const [overall, setOverall] = useState<number | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [scanId, setScanId] = useState<number | null>(null);
  const [rawText, setRawText] = useState("");
  const [showText, setShowText] = useState(false);
  const [preprocess, setPreprocess] = useState(true);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const response = await api<{ scans: ScanRecord[] }>("/api/ocr/scans");
      setHistory(response.scans);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const acceptFile = (candidate: File | undefined) => {
    setError(null);
    if (!candidate) return;
    if (!ACCEPTED.includes(candidate.type)) {
      setError("Use a PNG, JPEG or WebP image. Other formats are not accepted.");
      return;
    }
    if (candidate.size > maxUploadMb * 1024 * 1024) {
      setError(`Images must be ${maxUploadMb} MB or smaller.`);
      return;
    }
    setFile(candidate);
    setFields({});
    setFieldConfidence({});
    setOverall(null);
    setWarnings([]);
    setScanId(null);
    setRawText("");
  };

  const preprocessImage = async (source: File): Promise<Blob | File> => {
    if (!preprocess) return source;
    try {
      const bitmap = await createImageBitmap(source);
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (!context) return source;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let index = 0; index < data.length; index += 4) {
        const grey = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
        const boosted = Math.max(0, Math.min(255, (grey - 128) * 1.35 + 128 + 8));
        data[index] = boosted;
        data[index + 1] = boosted;
        data[index + 2] = boosted;
      }
      context.putImageData(imageData, 0, 0);
      return await new Promise<Blob>((resolve) => {
        canvas.toBlob((blob) => resolve(blob ?? source), "image/png");
      });
    } catch {
      return source;
    }
  };

  const runOcr = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setProgress({ status: "preparing", progress: 0 });
    const started = Date.now();
    let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | null = null;
    try {
      const image = await preprocessImage(file);
      const { createWorker } = await import("tesseract.js");
      const logger = (message: { status: string; progress: number }) =>
        setProgress({ status: message.status, progress: Math.round((message.progress ?? 0) * 100) });

      const manifest = await loadOcrManifest();
      worker = await createWorker("eng", 1, {
        workerPath: `${OCR_BASE}/${manifest.workerPath}`,
        corePath: `${OCR_BASE}/${manifest.corePath}`,
        langPath: `${OCR_BASE}/${manifest.langPath}`,
        logger,
      });

      const recognition = await worker.recognize(image);
      const text = (recognition.data.text ?? "").slice(0, 20000);
      const confidence = Math.round(recognition.data.confidence ?? 0);
      const duration = Date.now() - started;

      const response = await api<{
        scan: {
          id: number;
          fields: Record<string, string>;
          confidence: Record<string, number>;
          overallConfidence: number;
          warnings: string[];
        };
      }>("/api/ocr/scans", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name || "camera-capture.png",
          mimeType: ACCEPTED.includes(file.type) ? file.type : "image/png",
          sizeBytes: file.size,
          rawText: text,
          confidence,
          durationMs: duration,
        }),
      });

      setFields(response.scan.fields);
      setFieldConfidence(response.scan.confidence);
      setOverall(response.scan.overallConfidence);
      setWarnings(response.scan.warnings);
      setScanId(response.scan.id);
      setRawText(text);
      if (!text.trim()) setError("No text was recognised. Try a sharper, square-on photo of the pack.");
      void loadHistory();
    } catch (caught) {
      setError(
        `${errorMessage(caught)} SmartScan needs the Tesseract assets produced by "npm run ocr:setup" (run automatically by "npm run build"). Check the browser console if the problem persists.`
      );
    } finally {
      try {
        await worker?.terminate();
      } catch {
        // ignore termination errors
      }
      setBusy(false);
      setProgress(null);
    }
  };

  const useInVerification = () => {
    const cleaned = Object.fromEntries(Object.entries(fields).filter(([, value]) => value && value.trim()));
    window.sessionStorage.setItem(PREFILL_KEY, JSON.stringify({ fields: cleaned, scanId }));
    router.push("/app/verify");
  };

  const loadScan = (scan: ScanRecord) => {
    setFields(scan.fields);
    setFieldConfidence(scan.fieldConfidence);
    setOverall(scan.confidence);
    setScanId(scan.id);
    setRawText(scan.raw_text);
    setWarnings([]);
    setShowText(false);
  };

  const recognisedCount = Object.values(fields).filter((value) => value && value.trim()).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-5 py-3.5">
            <div>
              <h2 className="font-serif text-[18px] text-ink">Scan a pack</h2>
              <p className="mt-0.5 text-[11px] text-warm-grey">PNG, JPEG or WebP · up to {maxUploadMb} MB · processed on this device</p>
            </div>
            <Badge tone="positive">Image never uploaded</Badge>
          </div>
          <div className="p-5">
            {error ? (
              <div className="mb-4">
                <Alert tone="critical" title="Scan could not be completed">{error}</Alert>
              </div>
            ) : null}

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                acceptFile(event.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-center rounded border border-dashed px-5 py-10 text-center transition-colors ${
                dragging ? "border-gold bg-gold-soft/10" : "border-sand bg-parchment-light/60"
              }`}
            >
              {preview ? (
                <div className="flex w-full flex-col items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Uploaded pack preview" className="max-h-56 rounded border border-sand object-contain" />
                  <p className="text-[10.5px] text-warm-grey">
                    {file?.name} · {(file ? file.size / 1024 : 0).toFixed(0)} KiB
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="gold" onClick={runOcr} loading={busy} icon="scan">
                      {busy ? "Reading pack…" : fields.name ? "Reprocess scan" : "Run OCR"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={busy}>
                      Replace image
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <span className="rounded-full border border-sand bg-paper p-2.5 text-warm-grey">
                    <Icon name="upload" size={19} />
                  </span>
                  <p className="mt-3 text-[13px] text-ink">Drop a pack photo, or choose a file</p>
                  <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-warm-grey">
                    Photograph the printed face squarely, in even light, with the batch and expiry text legible.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="ink" onClick={() => inputRef.current?.click()}>
                      Choose image
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => cameraRef.current?.click()} icon="camera">
                      Use camera
                    </Button>
                  </div>
                </>
              )}
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED.join(",")}
                className="sr-only"
                onChange={(event) => acceptFile(event.target.files?.[0])}
                aria-label="Upload pack image"
              />
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(event) => acceptFile(event.target.files?.[0])}
                aria-label="Capture pack image"
              />
            </div>

            <label className="mt-3 flex items-center gap-2 text-[11px] text-warm-grey">
              <input type="checkbox" className="checkbox" checked={preprocess} onChange={(event) => setPreprocess(event.target.checked)} />
              Pre-process image (grayscale and contrast) before recognition
            </label>

            {progress ? (
              <div className="mt-4 rounded border border-sand bg-parchment-light px-3 py-2.5">
                <div className="flex items-center justify-between text-[10.5px] text-warm-grey">
                  <span className="capitalize">{progress.status.replace(/_/g, " ")}</span>
                  <span className="tnum">{progress.progress}%</span>
                </div>
                <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-parchment">
                  <div className="h-full rounded-full bg-gold transition-[width]" style={{ width: `${progress.progress}%` }} />
                </div>
              </div>
            ) : null}
          </div>
        </Card>

        {Object.keys(fields).length || scanId ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-5 py-3.5">
              <div>
                <h2 className="font-serif text-[18px] text-ink">Extracted fields</h2>
                <p className="mt-0.5 text-[11px] text-warm-grey">
                  {recognisedCount} field(s) recognised
                  {overall !== null ? ` · overall OCR confidence ${overall}%` : ""}
                </p>
              </div>
              <Badge tone="warning">Extracted, not verified</Badge>
            </div>
            <div className="space-y-4 p-5">
              {warnings.length ? (
                <Alert tone="warning" title="Check these before continuing">
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                {FIELD_ORDER.map((entry) => {
                  const value = fields[entry.key] ?? "";
                  const confidence = fieldConfidence[entry.key] ?? 0;
                  const uncertain = value && confidence > 0 && confidence < minConfidence;
                  return (
                    <Field
                      key={entry.key}
                      label={
                        <span className="flex items-center gap-1.5">
                          {entry.label}
                          {value ? (
                            uncertain ? (
                              <Badge tone="warning">Confirm</Badge>
                            ) : (
                              <span className="tnum text-[9.5px] text-warm-grey">{confidence}%</span>
                            )
                          ) : null}
                        </span>
                      }
                      htmlFor={`ocr-${entry.key}`}
                    >
                      <Input
                        id={`ocr-${entry.key}`}
                        value={value}
                        className={entry.mono ? "font-mono" : undefined}
                        invalid={Boolean(uncertain)}
                        placeholder="Not recognised"
                        onChange={(event) => setFields((current) => ({ ...current, [entry.key]: event.target.value }))}
                      />
                      {value ? (
                        <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-parchment">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.min(100, confidence)}%`, backgroundColor: uncertain ? "#B49353" : "#627B56" }}
                          />
                        </div>
                      ) : null}
                    </Field>
                  );
                })}
              </div>

              {rawText ? (
                <div>
                  <button
                    type="button"
                    className="text-[10.5px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink"
                    onClick={() => setShowText((value) => !value)}
                  >
                    {showText ? "Hide recognised text" : "Show recognised text"}
                  </button>
                  {showText ? (
                    <pre className="mt-2 max-h-48 overflow-auto rounded border border-sand bg-parchment-light p-3 text-[10.5px] leading-relaxed text-ink-deep/80">
                      {rawText}
                    </pre>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-4">
                <button
                  type="button"
                  className="text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink"
                  onClick={() => {
                    setFile(null);
                    setFields({});
                    setFieldConfidence({});
                    setScanId(null);
                    setRawText("");
                    setOverall(null);
                    setWarnings([]);
                  }}
                >
                  Start a new scan
                </button>
                <Button variant="gold" onClick={useInVerification} icon="verify">
                  Use in verification
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="space-y-4">
        <Card className="p-5">
          <p className="eyebrow">What OCR can and cannot do</p>
          <ul className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-ink-deep/80">
            {[
              "It reads printed text; it does not judge whether the printing is genuine.",
              "Confidence is per field. Low-confidence values are flagged for you to confirm.",
              "Every field remains editable before it reaches the verification engine.",
              "Only recognised text and confirmed fields are stored — never the image.",
              "A clean scan is not a clean result: the evidence comparison decides the classification.",
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <Icon name="check" size={12} className="mt-0.5 shrink-0 text-gold" />
                {item}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-sand px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Scan history</p>
            <span className="text-[10px] text-warm-grey">Latest 20</span>
          </div>
          {historyLoading ? (
            <div className="space-y-2 p-4">
              <div className="skeleton h-10 w-full" />
              <div className="skeleton h-10 w-full" />
            </div>
          ) : history.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11px] text-warm-grey">No scans recorded for this account yet.</p>
          ) : (
            <ul className="divide-y divide-sand/70">
              {history.map((scan) => (
                <li key={scan.id}>
                  <button
                    type="button"
                    onClick={() => loadScan(scan)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-parchment-light"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[11.5px] text-ink">
                        {scan.fields.name || scan.filename}
                      </span>
                      <span className="block truncate text-[10px] text-warm-grey">
                        {new Date(scan.created_at.replace(" ", "T") + "Z").toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        {" · "}
                        {Object.keys(scan.fields).length} fields
                      </span>
                    </span>
                    <Badge tone={scan.confidence >= minConfidence ? "positive" : "warning"}>{scan.confidence}%</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
