"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, fieldErrors } from "@/lib/client";
import { Alert, Badge, Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { RECORD_TYPE_META } from "@/lib/format";
import { VerificationResultView, type ResultModel } from "./VerificationResultView";

interface Suggestion {
  id: number;
  name: string;
  brand: string | null;
  manufacturer_name: string | null;
  record_type: string;
  composition: string | null;
  strength: string | null;
  dosage_form: string | null;
  batch_number: string | null;
}

interface VerifyResponse {
  requestId: number;
  publicId: string;
  reportId: number;
  reportNumber: string;
  result: ResultModel;
}

const EMPTY = {
  name: "",
  brand: "",
  batchNumber: "",
  manufacturer: "",
  manufacturedOn: "",
  expiresOn: "",
  licenceNumber: "",
  composition: "",
  strength: "",
  dosageForm: "",
};

export const PREFILL_KEY = "evidex:prefill";

export function VerifyWorkspace({
  mode = "manual",
  initial,
}: {
  mode?: "manual" | "smartscan";
  initial?: { name?: string; batchNumber?: string };
}) {
  const [form, setForm] = useState(EMPTY);
  const [source, setSource] = useState<"manual" | "smartscan">(mode);
  const [scanId, setScanId] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [prefilled, setPrefilled] = useState(false);
  const searchRef = useRef<number | null>(null);
  const initialApplied = useRef(false);

  useEffect(() => {
    let used = false;
    try {
      const raw = window.sessionStorage.getItem(PREFILL_KEY);
      if (raw) {
        const data = JSON.parse(raw) as { fields?: Record<string, string>; scanId?: number };
        const fields = data.fields;
        if (fields) {
          setForm((current) => ({ ...current, ...prune(fields) }));
          setSource("smartscan");
          setPrefilled(true);
          if (data.scanId) setScanId(data.scanId);
          used = true;
        }
        window.sessionStorage.removeItem(PREFILL_KEY);
      }
    } catch {
      // Ignore malformed prefill state.
    }
    if (!used && !initialApplied.current && initial && (initial.name || initial.batchNumber)) {
      initialApplied.current = true;
      setForm((current) => ({
        ...current,
        ...(initial.name ? { name: initial.name } : {}),
        ...(initial.batchNumber ? { batchNumber: initial.batchNumber } : {}),
      }));
    }
  }, [initial]);

  useEffect(() => {
    if (result) return;
    const query = form.name.trim();
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    if (searchRef.current) window.clearTimeout(searchRef.current);
    searchRef.current = window.setTimeout(async () => {
      try {
        const response = await api<{ rows: Suggestion[] }>(`/api/medicines?q=${encodeURIComponent(query)}&pageSize=6`);
        setSuggestions(response.rows);
      } catch {
        setSuggestions([]);
      }
    }, 260);
    return () => {
      if (searchRef.current) window.clearTimeout(searchRef.current);
    };
  }, [form.name, result]);

  const fillFromSuggestion = async (suggestion: Suggestion) => {
    setShowSuggestions(false);
    setForm((current) => ({
      ...current,
      name: suggestion.name,
      brand: suggestion.brand ?? "",
      manufacturer: suggestion.manufacturer_name ?? "",
      composition: suggestion.composition ?? "",
      strength: suggestion.strength ?? "",
      dosageForm: suggestion.dosage_form ?? "",
    }));
    try {
      const detail = await api<{
        medicine: { name: string; brand: string | null; composition: string | null; strength: string | null; dosage_form: string | null; manufacturer_name: string | null; licence_number: string | null };
        batches: Array<{ batch_number: string; manufactured_on: string | null; expires_on: string | null }>;
      }>(`/api/medicines/${suggestion.id}`);
      const batch = detail.batches[0];
      setForm((current) => ({
        ...current,
        name: detail.medicine.name,
        brand: detail.medicine.brand ?? "",
        manufacturer: detail.medicine.manufacturer_name ?? "",
        composition: detail.medicine.composition ?? "",
        strength: detail.medicine.strength ?? "",
        dosageForm: detail.medicine.dosage_form ?? "",
        licenceNumber: detail.medicine.licence_number ?? "",
        batchNumber: batch?.batch_number ?? current.batchNumber,
        manufacturedOn: batch?.manufactured_on ?? current.manufacturedOn,
        expiresOn: batch?.expires_on ?? current.expiresOn,
      }));
    } catch {
      // The suggestion still populated the primary identifiers.
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setErrors({});
    if (!form.name.trim() && !form.batchNumber.trim()) {
      setError("Provide at least a medicine name or a batch number.");
      return;
    }
    setBusy(true);
    try {
      const payload = Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim() !== ""));
      const response = await api<VerifyResponse>("/api/verify", {
        method: "POST",
        body: JSON.stringify({ ...payload, source, scanId: scanId ?? undefined }),
      });
      setResult(response);
      setPrefilled(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (caught) {
      setError(errorMessage(caught));
      setErrors(fieldErrors(caught));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Verification complete</p>
            <h1 className="mt-1 font-serif text-[26px] leading-tight text-ink">
              {form.name || form.batchNumber || "Submitted details"}
            </h1>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setResult(null)}>
              New verification
            </Button>
            <Link href="/app/history" className="btn btn-ghost btn-sm">
              History
            </Link>
          </div>
        </div>
        <VerificationResultView
          result={result.result}
          requestId={result.requestId}
          publicId={result.publicId}
          reportNumber={result.reportNumber}
          reportId={result.reportId}
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-5 py-3.5">
            <div>
              <h2 className="font-serif text-[18px] text-ink">Submitted medicine details</h2>
              <p className="mt-0.5 text-[11px] text-warm-grey">Fields left blank are reported as not provided, not as failures.</p>
            </div>
            {source === "smartscan" ? <Badge tone="warning">Pre-filled by SmartScan</Badge> : <Badge tone="muted">Manual entry</Badge>}
          </div>

          <div className="space-y-4 p-5">
            {prefilled ? (
              <Alert tone="warning" title="OCR pre-fill">
                These values were extracted from a scan. Confirm every field against the pack before relying on the result.
              </Alert>
            ) : null}
            {error ? <Alert tone="critical" title="Verification not completed">{error}</Alert> : null}

            <div className="relative">
              <Field label="Medicine name" htmlFor="name" error={errors.name} hint="Start typing to search the reference database.">
                <Input
                  id="name"
                  value={form.name}
                  onChange={(event) => {
                    setForm({ ...form, name: event.target.value });
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)}
                  placeholder="e.g. Chericof"
                  autoComplete="off"
                  invalid={Boolean(errors.name)}
                />
              </Field>
              {showSuggestions && suggestions.length > 0 ? (
                <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded border border-sand bg-paper shadow-lift">
                  {suggestions.map((suggestion) => {
                    const meta = RECORD_TYPE_META[suggestion.record_type] ?? RECORD_TYPE_META.simulated;
                    return (
                      <li key={suggestion.id}>
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => fillFromSuggestion(suggestion)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-parchment-light"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[12px] text-ink">{suggestion.name}</span>
                            <span className="block truncate text-[10px] text-warm-grey">
                              {suggestion.manufacturer_name ?? "Unattributed"}
                              {suggestion.batch_number ? ` · ${suggestion.batch_number}` : ""}
                            </span>
                          </span>
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand" htmlFor="brand" error={errors.brand}>
                <Input id="brand" value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} autoComplete="off" />
              </Field>
              <Field label="Batch number" htmlFor="batch" error={errors.batchNumber}>
                <Input
                  id="batch"
                  value={form.batchNumber}
                  onChange={(event) => setForm({ ...form, batchNumber: event.target.value })}
                  placeholder="e.g. L60645"
                  autoComplete="off"
                  className="font-mono"
                  invalid={Boolean(errors.batchNumber)}
                />
              </Field>
              <Field label="Manufacturer" htmlFor="manufacturer" error={errors.manufacturer}>
                <Input
                  id="manufacturer"
                  value={form.manufacturer}
                  onChange={(event) => setForm({ ...form, manufacturer: event.target.value })}
                  autoComplete="off"
                />
              </Field>
              <Field label="Licence number" htmlFor="licence" error={errors.licenceNumber}>
                <Input
                  id="licence"
                  value={form.licenceNumber}
                  onChange={(event) => setForm({ ...form, licenceNumber: event.target.value })}
                  autoComplete="off"
                  className="font-mono"
                />
              </Field>
              <Field label="Manufacturing date" htmlFor="mfg" error={errors.manufacturedOn} hint="DD/MM/YYYY, MM/YYYY or YYYY-MM-DD">
                <Input
                  id="mfg"
                  value={form.manufacturedOn}
                  onChange={(event) => setForm({ ...form, manufacturedOn: event.target.value })}
                  placeholder="03/2025"
                  autoComplete="off"
                />
              </Field>
              <Field label="Expiry date" htmlFor="exp" error={errors.expiresOn} hint="Month precision is accepted and resolved to month end">
                <Input
                  id="exp"
                  value={form.expiresOn}
                  onChange={(event) => setForm({ ...form, expiresOn: event.target.value })}
                  placeholder="11/2027"
                  autoComplete="off"
                />
              </Field>
              <Field label="Strength" htmlFor="strength" error={errors.strength}>
                <Input id="strength" value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} autoComplete="off" />
              </Field>
              <Field label="Dosage form" htmlFor="form" error={errors.dosageForm}>
                <Input id="form" value={form.dosageForm} onChange={(event) => setForm({ ...form, dosageForm: event.target.value })} autoComplete="off" />
              </Field>
            </div>

            <Field label="Composition" htmlFor="composition" error={errors.composition} hint="Separate ingredients with commas or plus signs.">
              <Textarea
                id="composition"
                value={form.composition}
                onChange={(event) => setForm({ ...form, composition: event.target.value })}
                placeholder="Chlorpheniramine maleate + Codeine phosphate"
                rows={2}
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-4">
              <button
                type="button"
                className="text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink"
                onClick={() => {
                  setForm(EMPTY);
                  setSource("manual");
                  setScanId(null);
                  setError(null);
                  setErrors({});
                }}
              >
                Clear form
              </button>
              <Button type="submit" variant="gold" loading={busy} icon="verify">
                {busy ? "Comparing evidence…" : "Run verification"}
              </Button>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="eyebrow">How this is evaluated</p>
            <ul className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-ink-deep/80">
              {[
                "Identity is resolved first; a name similarity cannot override a batch or manufacturer mismatch.",
                "Batch numbers must be identical after normalisation; a near match is only a discrepancy to check.",
                "Only traceable official-source alerts can produce an official alert outcome.",
                "Simulated and user-submitted records are never regulatory evidence.",
                "A missing record or alert is not proof of falsification, safety or authenticity.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Icon name="check" size={12} className="mt-0.5 shrink-0 text-gold" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-sand pt-3 text-[10px] leading-relaxed text-warm-grey">
              Reference matching cannot confirm that a physical pack is authentic. Read the limitations in every report.
            </p>
            <Link href="/how-it-works" className="mt-2 inline-flex items-center gap-1 text-[10.5px] text-ink underline decoration-sand underline-offset-4">
              Full methodology <Icon name="arrowUpRight" size={10} />
            </Link>
          </Card>

          <Card className="p-5">
            <p className="eyebrow">SmartScan</p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-warm-grey">
              Read the pack with on-device OCR and pre-fill these fields with per-field confidence.
            </p>
            <Link href="/app/smartscan" className="btn btn-outline btn-sm mt-3 w-full">
              <Icon name="scan" size={14} /> Open SmartScan
            </Link>
          </Card>
        </div>
      </div>
    </form>
  );
}

function prune(fields: Record<string, string>): Partial<typeof EMPTY> {
  const allowed = Object.keys(EMPTY) as Array<keyof typeof EMPTY>;
  const output: Partial<typeof EMPTY> = {};
  for (const key of allowed) {
    if (typeof fields[key] === "string") output[key] = fields[key];
  }
  return output;
}
