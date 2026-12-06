"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  ALERT_TYPE_META,
  SEVERITY_META,
  VERIFICATION_LEVEL_META,
  formatDate,
  formatDateTime,
} from "@/lib/format";

interface AlertRow {
  id: number;
  title: string;
  alert_type: string;
  medicine_name: string;
  batch_number: string | null;
  manufacturer_name: string | null;
  authority: string;
  publication_date: string | null;
  severity: string;
  source_url: string | null;
  status: string;
  verification_level: string;
  summary: string;
  last_checked_at: string | null;
  updated_at: string;
  source_name: string | null;
}

const BLANK = {
  title: "",
  alertType: "regulatory_notice",
  medicineName: "",
  batchNumber: "",
  manufacturerName: "",
  authority: "",
  publicationDate: "",
  severity: "medium",
  sourceUrl: "",
  summary: "",
  status: "draft",
};

export function AdminAlertsClient({ canPublish }: { canPublish: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<AlertRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AlertRow | null>(null);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope: "admin", page: String(page), pageSize: "20" });
      if (q.trim()) params.set("q", q.trim());
      if (type !== "all") params.set("type", type);
      if (severity !== "all") params.set("severity", severity);
      if (status !== "all") params.set("status", status);
      const result = await api<{ rows: AlertRow[]; total: number }>(`/api/alerts?${params.toString()}`);
      setRows(result.rows);
      setTotal(result.total);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [page, q, type, severity, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(BLANK);
    setFormOpen(true);
  };

  const openEdit = (row: AlertRow) => {
    setEditing(row);
    setForm({
      title: row.title,
      alertType: row.alert_type,
      medicineName: row.medicine_name,
      batchNumber: row.batch_number ?? "",
      manufacturerName: row.manufacturer_name ?? "",
      authority: row.authority,
      publicationDate: row.publication_date ?? "",
      severity: row.severity,
      sourceUrl: row.source_url ?? "",
      summary: row.summary,
      status: row.status,
    });
    setFormOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, publicationDate: form.publicationDate || undefined };
      if (editing) {
        await api(`/api/alerts/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.push({ tone: "success", title: "Alert updated" });
      } else {
        await api("/api/alerts", { method: "POST", body: JSON.stringify(payload) });
        toast.push({
          tone: "success",
          title: "Alert recorded",
          message: form.status === "active" ? "Published as administrator-entered information." : "Saved as a draft; it is not used by verification until published.",
        });
      }
      setFormOpen(false);
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Save rejected", message: errorMessage(caught) });
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (row: AlertRow, next: string) => {
    try {
      await api(`/api/alerts/${row.id}`, { method: "PATCH", body: JSON.stringify({ status: next }) });
      toast.push({ tone: "success", title: `Alert ${next === "active" ? "published" : next === "archived" ? "archived" : "moved to draft"}` });
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Status change rejected", message: errorMessage(caught) });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Card className="min-w-[280px] flex-1 p-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              void load();
            }}
          >
            <div className="min-w-[170px] flex-1">
              <label className="label" htmlFor="aa-q">Search</label>
              <Input id="aa-q" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Title, medicine, batch or authority" />
            </div>
            <div>
              <label className="label" htmlFor="aa-type">Type</label>
              <Select id="aa-type" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>
                <option value="all">All types</option>
                {Object.entries(ALERT_TYPE_META).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </div>
            <div>
              <label className="label" htmlFor="aa-sev">Severity</label>
              <Select id="aa-sev" value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1); }}>
                <option value="all">Any</option>
                {Object.entries(SEVERITY_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
              </Select>
            </div>
            <div>
              <label className="label" htmlFor="aa-status">Status</label>
              <Select id="aa-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                <option value="all">All</option>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </div>
            <Button type="submit" variant="ink" size="sm" loading={loading}>Filter</Button>
          </form>
        </Card>
        <Button variant="gold" size="sm" icon="plus" onClick={openCreate}>Document an alert</Button>
      </div>

      <div className="rounded border border-sand bg-paper px-4 py-2.5 text-[10.5px] leading-relaxed text-warm-grey">
        Manually entered alerts are recorded as <span className="text-ink">administrator entered</span> and can never be promoted to
        official-source status. Official records are created only by a synchronisation from their issuing authority and are immutable
        in this console.
      </div>

      {error ? <div className="rounded border border-crimson/25 bg-crimson-muted px-4 py-3 text-[12px] text-crimson">{error}</div> : null}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((key) => <div key={key} className="skeleton h-11 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon="alerts" title="No alerts match" description="Adjust the filters or document a new operator-recorded alert." />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[980px]">
              <thead>
                <tr>
                  <th>Alert</th>
                  <th>Medicine / batch</th>
                  <th>Severity</th>
                  <th>Provenance</th>
                  <th>Status</th>
                  <th>Published</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const official = row.verification_level === "official_source";
                  const level = VERIFICATION_LEVEL_META[row.verification_level] ?? VERIFICATION_LEVEL_META.admin_entered;
                  const severity = SEVERITY_META[row.severity] ?? SEVERITY_META.medium;
                  return (
                    <tr key={row.id}>
                      <td className="max-w-[280px]">
                        <Link href={`/app/alerts/${row.id}`} className="line-clamp-2 text-[12px] text-ink hover:underline">{row.title}</Link>
                        <p className="mt-0.5 text-[10px] text-warm-grey">{ALERT_TYPE_META[row.alert_type] ?? row.alert_type} · {row.authority}</p>
                      </td>
                      <td className="text-[11px] text-ink-deep">
                        {row.medicine_name}
                        {row.batch_number ? <p className="font-mono text-[10px] text-warm-grey">{row.batch_number}</p> : null}
                      </td>
                      <td><Badge tone={severity.tone}>{severity.label}</Badge></td>
                      <td><Badge tone={level.tone}>{level.label}</Badge></td>
                      <td>
                        <Badge tone={row.status === "active" ? "positive" : row.status === "draft" ? "warning" : "muted"}>{row.status}</Badge>
                        <p className="mt-0.5 text-[9.5px] text-warm-grey">{formatDateTime(row.last_checked_at)}</p>
                      </td>
                      <td className="tnum text-[10.5px] text-warm-grey">{formatDate(row.publication_date)}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1">
                          {official ? (
                            <span className="px-1 text-[10px] text-warm-grey">Immutable</span>
                          ) : (
                            <>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(row)}>Edit</button>
                              {canPublish && row.status === "draft" ? (
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => void changeStatus(row, "active")}>Publish</button>
                              ) : null}
                              {canPublish && row.status === "active" ? (
                                <ConfirmDialog
                                  title="Archive this alert?"
                                  message="Archiving removes it from active verification while keeping the record, its source and its audit history."
                                  confirmLabel="Archive"
                                  onConfirm={() => changeStatus(row, "archived")}
                                  trigger={(open) => <button type="button" className="btn btn-ghost btn-sm text-crimson" onClick={open}>Archive</button>}
                                />
                              ) : null}
                              {canPublish && row.status === "archived" ? (
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => void changeStatus(row, "draft")}>Restore draft</button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between gap-3 border-t border-sand px-4 py-3">
              <p className="tnum text-[11px] text-warm-grey">{total} alert record(s)</p>
              <div className="flex gap-1">
                <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
                <button type="button" className="btn btn-outline btn-sm" disabled={page * 20 >= total} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit administrator-entered alert" : "Document an alert"}
        description="A traceable source URL and issuing authority are mandatory. This record will be labelled administrator entered, never official."
        size="lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={save} loading={saving}>{editing ? "Save changes" : "Save alert"}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="al-title" className="sm:col-span-2" required>
            <Input id="al-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label="Alert type" htmlFor="al-type">
            <Select id="al-type" value={form.alertType} onChange={(event) => setForm({ ...form, alertType: event.target.value })}>
              {Object.entries(ALERT_TYPE_META).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Severity" htmlFor="al-sev">
            <Select id="al-sev" value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}>
              {Object.entries(SEVERITY_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </Select>
          </Field>
          <Field label="Medicine name" htmlFor="al-med" required>
            <Input id="al-med" value={form.medicineName} onChange={(event) => setForm({ ...form, medicineName: event.target.value })} />
          </Field>
          <Field label="Batch number" htmlFor="al-batch" hint="Leave blank for a product-wide notice.">
            <Input id="al-batch" value={form.batchNumber} onChange={(event) => setForm({ ...form, batchNumber: event.target.value })} className="font-mono" />
          </Field>
          <Field label="Manufacturer" htmlFor="al-man">
            <Input id="al-man" value={form.manufacturerName} onChange={(event) => setForm({ ...form, manufacturerName: event.target.value })} />
          </Field>
          <Field label="Issuing authority" htmlFor="al-auth" required>
            <Input id="al-auth" value={form.authority} onChange={(event) => setForm({ ...form, authority: event.target.value })} />
          </Field>
          <Field label="Publication date" htmlFor="al-date">
            <Input id="al-date" type="date" value={form.publicationDate} onChange={(event) => setForm({ ...form, publicationDate: event.target.value })} />
          </Field>
          <Field label="Status" htmlFor="al-status" hint={canPublish ? "Publishing makes it available to verification." : "Publication requires the alerts.publish permission."}>
            <Select id="al-status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} disabled={!canPublish}>
              <option value="draft">Draft</option>
              <option value="active">Active (published)</option>
              <option value="archived">Archived</option>
            </Select>
          </Field>
          <Field label="Source URL" htmlFor="al-url" className="sm:col-span-2" required hint="Link to the issuing authority's notice or record.">
            <Input id="al-url" value={form.sourceUrl} onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })} placeholder="https://" />
          </Field>
          <Field label="Summary" htmlFor="al-summary" className="sm:col-span-2" required>
            <Textarea id="al-summary" rows={4} value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
