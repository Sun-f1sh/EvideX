"use client";

import Link from "next/link";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { ClassificationBanner, type ResultModel } from "./VerificationResultView";
import { Button, Field, Input } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

interface VerifyResponse {
  requestId: number;
  publicId: string;
  reportId: number;
  reportNumber: string;
  result: ResultModel;
}

export function QuickVerify() {
  const [form, setForm] = useState({ name: "", batchNumber: "", manufacturer: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyResponse | null>(null);

  return (
    <div>
      {result ? (
        <div className="space-y-3">
          <ClassificationBanner classification={result.result.classification} evidenceLevel={result.result.evidenceLevel} />
          <p className="text-[12px] leading-relaxed text-ink-deep/85">{result.result.summary}</p>
          <div className="rounded border border-sand/80 bg-parchment-light px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">Conflicts detected</p>
            <p className="tnum mt-1 text-[12px] text-ink">
              {result.result.findings.filter((finding) => finding.status === "conflict").length} of{" "}
              {result.result.findings.filter((finding) => finding.status !== "not_provided").length} compared fields
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/app/history/${result.requestId}`} className="btn btn-ink btn-sm">
              Full evidence record
            </Link>
            <a href={`/api/reports/${result.reportId}/pdf`} className="btn btn-outline btn-sm">
              <Icon name="download" size={13} /> PDF
            </a>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setResult(null);
                setForm({ name: "", batchNumber: "", manufacturer: "" });
              }}
            >
              Another check
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setError(null);
            if (!form.name.trim() && !form.batchNumber.trim()) {
              setError("Enter at least a medicine name or a batch number.");
              return;
            }
            setBusy(true);
            try {
              const response = await api<VerifyResponse>("/api/verify", { method: "POST", body: JSON.stringify(form) });
              setResult(response);
            } catch (caught) {
              setError(errorMessage(caught));
            } finally {
              setBusy(false);
            }
          }}
        >
          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-muted px-3 py-2 text-[11px] text-crimson" role="alert">
              {error}
            </p>
          ) : null}
          <Field label="Medicine name" htmlFor="quick-name">
            <Input
              id="quick-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="e.g. Zincovit"
              autoComplete="off"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Batch number" htmlFor="quick-batch">
              <Input
                id="quick-batch"
                value={form.batchNumber}
                onChange={(event) => setForm({ ...form, batchNumber: event.target.value })}
                placeholder="e.g. ZVT26190"
                autoComplete="off"
                className="font-mono"
              />
            </Field>
            <Field label="Manufacturer" htmlFor="quick-manufacturer">
              <Input
                id="quick-manufacturer"
                value={form.manufacturer}
                onChange={(event) => setForm({ ...form, manufacturer: event.target.value })}
                placeholder="Optional"
                autoComplete="off"
              />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Link href="/app/verify" className="text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
              Add dates, licence and composition
            </Link>
            <Button type="submit" variant="gold" size="sm" loading={busy}>
              {busy ? "Checking…" : "Check evidence"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
