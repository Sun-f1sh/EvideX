"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";

interface ConfigResponse {
  config: Record<string, Record<string, unknown> | null>;
  updatedAt: Array<{ key: string; updatedAt: string }>;
  environment: {
    registrationEnabled: boolean;
    autoSync: boolean;
    syncIntervalHours: number;
    mailMode: string;
    openFdaKeyConfigured: boolean;
    nodeEnv: string;
  };
}

const DEFAULTS = {
  verification: {
    nameMatchThreshold: 0.62,
    candidateThreshold: 0.45,
    batchFuzzyThreshold: 0.86,
    manufacturerConflictThreshold: 0.5,
    compositionConflictThreshold: 0.45,
    treatExpiredAsConcern: true,
  },
  ocr: { minConfidence: 45, maxUploadMb: 12 },
  retention: { verificationMonths: 0, ocrMonths: 6 },
  export: { reportFooter: "" },
  system: { maintenanceMode: false, maintenanceMessage: "" },
  sync: { pageSize: 100, maxRecordsPerRun: 400, scheduleHours: 6 },
};

type Section = keyof typeof DEFAULTS;

export function AdminConfigClient({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const [environment, setEnvironment] = useState<ConfigResponse["environment"] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<ConfigResponse["updatedAt"]>([]);
  const [values, setValues] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Section | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const result = await api<ConfigResponse>("/api/admin/config");
        setEnvironment(result.environment);
        setUpdatedAt(result.updatedAt);
        const merged = { ...DEFAULTS } as typeof DEFAULTS;
        for (const section of Object.keys(DEFAULTS) as Section[]) {
          const key = `${
            section === "verification" ? "verification.thresholds" : `${section}.settings`
          }`;
          const stored = result.config[key];
          if (stored) merged[section] = { ...DEFAULTS[section], ...stored } as never;
        }
        setValues(merged);
      } catch (caught) {
        setError(errorMessage(caught));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async (section: Section) => {
    setSaving(section);
    try {
      await api("/api/admin/config", { method: "PATCH", body: JSON.stringify({ [section]: values[section] }) });
      toast.push({
        tone: "success",
        title: "Configuration saved",
        message: section === "verification" ? "Threshold changes are audited with the acting administrator." : "The change is now in effect.",
      });
      const refreshed = await api<ConfigResponse>("/api/admin/config");
      setUpdatedAt(refreshed.updatedAt);
    } catch (caught) {
      toast.push({ tone: "error", title: "Save rejected", message: errorMessage(caught) });
    } finally {
      setSaving(null);
    }
  };

  const stamp = (key: string) => updatedAt.find((entry) => entry.key === key)?.updatedAt;

  if (loading) return <div className="space-y-3">{[0, 1, 2].map((key) => <div key={key} className="skeleton h-32 w-full" />)}</div>;

  return (
    <div className="space-y-4">
      {error ? <Alert tone="critical">{error}</Alert> : null}
      {!canManage ? (
        <Alert tone="warning" title="Read-only">
          Changing configuration requires <span className="font-mono">config.manage</span>, held by the Super Administrator. Values are
          shown for review.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Verification thresholds"
              description="Weights and cut-offs used by the deterministic matching engine."
              actions={stamp("verification.thresholds") ? <span className="text-[10px] text-warm-grey">Saved {formatDateTime(stamp("verification.thresholds"))}</span> : null}
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {([
                ["nameMatchThreshold", "Name match threshold", "Minimum name similarity for a reliable match (0.30–0.95)."],
                ["candidateThreshold", "Candidate threshold", "Minimum score to be considered at all (0.20–0.90)."],
                ["batchFuzzyThreshold", "Batch fuzzy threshold", "Similarity required to call a batch a probable match (0.60–0.99)."],
                ["manufacturerConflictThreshold", "Manufacturer conflict", "Below this similarity a manufacturer is conflicting (0.30–0.90)."],
                ["compositionConflictThreshold", "Composition conflict", "Below this similarity a composition is conflicting (0.30–0.90)."],
              ] as const).map(([key, label, hint]) => (
                <Field key={key} label={label} htmlFor={`v-${key}`} hint={hint}>
                  <Input
                    id={`v-${key}`}
                    type="number"
                    step="0.01"
                    min={0}
                    max={1}
                    disabled={!canManage}
                    value={String(values.verification[key])}
                    onChange={(event) =>
                      setValues({ ...values, verification: { ...values.verification, [key]: Number(event.target.value) } })
                    }
                  />
                </Field>
              ))}
              <label className="flex items-start gap-2 text-[11.5px] text-ink-deep sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  disabled={!canManage}
                  checked={Boolean(values.verification.treatExpiredAsConcern)}
                  onChange={(event) =>
                    setValues({ ...values, verification: { ...values.verification, treatExpiredAsConcern: event.target.checked } })
                  }
                />
                Treat an expired submitted date as a potential concern
              </label>
            </div>
            <div className="flex justify-end border-t border-sand px-5 py-3">
              <Button size="sm" variant="gold" disabled={!canManage} loading={saving === "verification"} onClick={() => save("verification")}>
                Save thresholds
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="SMARTSCAN OCR" description="Client-side recognition; the server stores text and fields only." />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Minimum field confidence" htmlFor="o-min" hint="Fields below this are highlighted for manual correction (10–95).">
                <Input id="o-min" type="number" min={10} max={95} disabled={!canManage} value={String(values.ocr.minConfidence)}
                  onChange={(event) => setValues({ ...values, ocr: { ...values.ocr, minConfidence: Number(event.target.value) } })} />
              </Field>
              <Field label="Maximum upload size (MB)" htmlFor="o-max" hint="Enforced on the client and validated again on the server.">
                <Input id="o-max" type="number" min={1} max={20} disabled={!canManage} value={String(values.ocr.maxUploadMb)}
                  onChange={(event) => setValues({ ...values, ocr: { ...values.ocr, maxUploadMb: Number(event.target.value) } })} />
              </Field>
            </div>
            <div className="flex justify-end border-t border-sand px-5 py-3">
              <Button size="sm" variant="gold" disabled={!canManage} loading={saving === "ocr"} onClick={() => save("ocr")}>Save OCR settings</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Retention" description="Applied by the scheduled retention job. Zero keeps records indefinitely." />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Verification retention (months)" htmlFor="r-v">
                <Input id="r-v" type="number" min={0} max={120} disabled={!canManage} value={String(values.retention.verificationMonths)}
                  onChange={(event) => setValues({ ...values, retention: { ...values.retention, verificationMonths: Number(event.target.value) } })} />
              </Field>
              <Field label="OCR scan retention (months)" htmlFor="r-o">
                <Input id="r-o" type="number" min={0} max={120} disabled={!canManage} value={String(values.retention.ocrMonths)}
                  onChange={(event) => setValues({ ...values, retention: { ...values.retention, ocrMonths: Number(event.target.value) } })} />
              </Field>
            </div>
            <div className="flex justify-end border-t border-sand px-5 py-3">
              <Button size="sm" variant="gold" disabled={!canManage} loading={saving === "retention"} onClick={() => save("retention")}>Save retention</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Synchronisation" description="Limits for background source ingestion." />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <Field label="Page size" htmlFor="s-page" hint="Records per request (10–200).">
                <Input id="s-page" type="number" min={10} max={200} disabled={!canManage} value={String(values.sync.pageSize)}
                  onChange={(event) => setValues({ ...values, sync: { ...values.sync, pageSize: Number(event.target.value) } })} />
              </Field>
              <Field label="Max records per run" htmlFor="s-max" hint="20–2000.">
                <Input id="s-max" type="number" min={20} max={2000} disabled={!canManage} value={String(values.sync.maxRecordsPerRun)}
                  onChange={(event) => setValues({ ...values, sync: { ...values.sync, maxRecordsPerRun: Number(event.target.value) } })} />
              </Field>
              <Field label="Schedule (hours)" htmlFor="s-hours" hint="Applied when the scheduler next starts.">
                <Input id="s-hours" type="number" min={1} max={168} disabled={!canManage} value={String(values.sync.scheduleHours)}
                  onChange={(event) => setValues({ ...values, sync: { ...values.sync, scheduleHours: Number(event.target.value) } })} />
              </Field>
            </div>
            <div className="flex justify-end border-t border-sand px-5 py-3">
              <Button size="sm" variant="gold" disabled={!canManage} loading={saving === "sync"} onClick={() => save("sync")}>Save sync settings</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="System and export" description="Maintenance mode and report footers." />
            <div className="space-y-4 p-5">
              <label className="flex items-start gap-2 text-[11.5px] text-ink-deep">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  disabled={!canManage}
                  checked={Boolean(values.system.maintenanceMode)}
                  onChange={(event) => setValues({ ...values, system: { ...values.system, maintenanceMode: event.target.checked } })}
                />
                Maintenance mode — blocks write APIs with HTTP 503 while health checks stay available
              </label>
              <Field label="Maintenance message" htmlFor="sys-msg">
                <Input id="sys-msg" disabled={!canManage} value={String(values.system.maintenanceMessage ?? "")}
                  onChange={(event) => setValues({ ...values, system: { ...values.system, maintenanceMessage: event.target.value } })} />
              </Field>
              <Field label="PDF report footer" htmlFor="exp-footer" hint="Printed on every generated report. Leave blank for the default disclaimer.">
                <Textarea id="exp-footer" rows={2} disabled={!canManage} value={String(values.export.reportFooter ?? "")}
                  onChange={(event) => setValues({ ...values, export: { ...values.export, reportFooter: event.target.value } })} />
              </Field>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-sand px-5 py-3">
              <Button size="sm" variant="outline" disabled={!canManage} loading={saving === "export"} onClick={() => save("export")}>Save export</Button>
              <Button size="sm" variant="gold" disabled={!canManage} loading={saving === "system"} onClick={() => save("system")}>Save system</Button>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Environment" description="Read-only runtime configuration" />
            <dl className="divide-y divide-sand/60 px-5 py-1 text-[11px]">
              {[
                ["Node environment", environment?.nodeEnv ?? "—"],
                ["Registration", environment?.registrationEnabled ? "Enabled" : "Disabled"],
                ["Scheduled sync", environment?.autoSync ? `Every ${environment.syncIntervalHours}h` : "Disabled"],
                ["Mail mode", environment?.mailMode ?? "—"],
                ["openFDA API key", environment?.openFdaKeyConfigured ? "Configured" : "Not configured"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-warm-grey">{label}</dt>
                  <dd className="text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="border-t border-sand px-5 py-3 text-[10px] leading-relaxed text-warm-grey">
              Environment values are set in <span className="font-mono">.env.local</span> and are never editable from the browser.
            </div>
          </Card>

          <Card className="p-5">
            <p className="eyebrow">Change control</p>
            <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-warm-grey">
              <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" /> Threshold changes are recorded with before/after values in the audit log.</li>
              <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" /> Maintenance mode is enforced by the API wrapper, not only the UI.</li>
              <li className="flex gap-2"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" /> Only the Super Administrator holds <span className="font-mono">config.manage</span>.</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="neutral">Append-only audit</Badge>
              <Badge tone="neutral">Server enforced</Badge>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
