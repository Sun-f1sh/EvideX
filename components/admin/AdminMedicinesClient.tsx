"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, fieldErrors } from "@/lib/client";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { RECORD_TYPE_META, formatDate } from "@/lib/format";

interface MedicineRow {
  id: number;
  name: string;
  brand: string | null;
  composition: string | null;
  strength: string | null;
  dosage_form: string | null;
  category: string | null;
  record_type: string;
  status: string;
  description: string | null;
  source_url: string | null;
  source_ref: string | null;
  risk_note: string | null;
  manufacturer_name: string | null;
  licence_number: string | null;
  batch_count: number;
  completeness: number;
  updated_at: string;
}

const EMPTY_FORM = {
  name: "",
  brand: "",
  composition: "",
  strength: "",
  dosageForm: "",
  manufacturerName: "",
  licenceNumber: "",
  category: "",
  description: "",
  recordType: "simulated",
  status: "active",
  sourceUrl: "",
  sourceReference: "",
  riskNote: "",
  batchesText: "",
};

export function AdminMedicinesClient() {
  const toast = useToast();
  const [rows, setRows] = useState<MedicineRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("name,brand,composition,strength,dosage_form,manufacturer,licence,category,record_type,batch_numbers\n");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; skipped: number; failed: number; errors: Array<{ row: number; message: string }> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20", includeArchived: "1" });
      if (q.trim()) params.set("q", q.trim());
      if (type !== "all") params.set("recordType", type);
      if (status !== "all") params.set("status", status);
      const result = await api<{ rows: MedicineRow[]; total: number }>(`/api/medicines?${params.toString()}`);
      setRows(result.rows);
      setTotal(result.total);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [page, q, type, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setFormOpen(true);
  };

  const openEdit = async (row: MedicineRow) => {
    setFormErrors({});
    try {
      const detail = await api<{
        medicine: MedicineRow;
        batches: Array<{ batch_number: string; manufactured_on: string | null; expires_on: string | null }>;
      }>(`/api/medicines/${row.id}`);
      const medicine = detail.medicine;
      setForm({
        name: medicine.name,
        brand: medicine.brand ?? "",
        composition: medicine.composition ?? "",
        strength: medicine.strength ?? "",
        dosageForm: medicine.dosage_form ?? "",
        manufacturerName: medicine.manufacturer_name ?? "",
        licenceNumber: medicine.licence_number ?? "",
        category: medicine.category ?? "",
        description: medicine.description ?? "",
        recordType: medicine.record_type,
        status: medicine.status,
        sourceUrl: medicine.source_url ?? "",
        sourceReference: medicine.source_ref ?? "",
        riskNote: medicine.risk_note ?? "",
        batchesText: detail.batches
          .map((batch) => [batch.batch_number, batch.manufactured_on ?? "", batch.expires_on ?? ""].join(" | "))
          .join("\n"),
      });
      setEditingId(row.id);
      setFormOpen(true);
    } catch (caught) {
      toast.push({ tone: "error", title: "Could not load record", message: errorMessage(caught) });
    }
  };

  const parseBatches = () =>
    form.batchesText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [batchNumber, manufacturedOn, expiresOn] = line.split("|").map((part) => part.trim());
        return {
          batchNumber,
          manufacturedOn: manufacturedOn || undefined,
          expiresOn: expiresOn || undefined,
        };
      })
      .filter((batch) => batch.batchNumber);

  const save = async () => {
    setFormErrors({});
    if (form.name.trim().length < 2) {
      setFormErrors({ name: "Medicine name is required." });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        brand: form.brand || undefined,
        composition: form.composition || undefined,
        strength: form.strength || undefined,
        dosageForm: form.dosageForm || undefined,
        manufacturerName: form.manufacturerName || undefined,
        licenceNumber: form.licenceNumber || undefined,
        category: form.category || undefined,
        description: form.description || undefined,
        recordType: form.recordType,
        status: form.status,
        sourceUrl: form.sourceUrl || undefined,
        sourceReference: form.sourceReference || undefined,
        riskNote: form.riskNote || undefined,
        batches: parseBatches(),
      };
      if (editingId) {
        await api(`/api/medicines/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.push({ tone: "success", title: "Record updated", message: "The change was written to the audit log." });
      } else {
        await api("/api/medicines", { method: "POST", body: JSON.stringify(payload) });
        toast.push({ tone: "success", title: "Record created", message: "The new reference record is available immediately." });
      }
      setFormOpen(false);
      await load();
    } catch (caught) {
      setFormErrors(fieldErrors(caught));
      toast.push({ tone: "error", title: "Save failed", message: errorMessage(caught) });
    } finally {
      setSaving(false);
    }
  };

  const archive = async (row: MedicineRow) => {
    try {
      await api(`/api/medicines/${row.id}`, { method: "DELETE" });
      toast.push({ tone: "success", title: "Record archived", message: `${row.name} was archived, not deleted.` });
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Archive failed", message: errorMessage(caught) });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Card className="flex-1 p-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              void load();
            }}
          >
            <div className="min-w-[180px] flex-1">
              <label className="label" htmlFor="am-q">Search records</label>
              <Input id="am-q" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Name, composition, manufacturer or batch" />
            </div>
            <div>
              <label className="label" htmlFor="am-type">Type</label>
              <Select id="am-type" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>
                <option value="all">All</option>
                {Object.entries(RECORD_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>{meta.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="label" htmlFor="am-status">Status</label>
              <Select id="am-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </div>
            <Button type="submit" variant="ink" size="sm">Search</Button>
          </form>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button variant="gold" size="sm" icon="plus" onClick={openCreate}>New record</Button>
          <Button variant="outline" size="sm" icon="upload" onClick={() => { setImportOpen(true); setImportResult(null); }}>Import</Button>
          <a href="/api/medicines/export?includeArchived=1" className="btn btn-outline btn-sm">
            <Icon name="download" size={13} /> Export
          </a>
        </div>
      </div>

      {error ? <div className="rounded border border-crimson/25 bg-crimson-muted px-4 py-3 text-[12px] text-crimson">{error}</div> : null}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((key) => <div key={key} className="skeleton h-11 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon="database" title="No records" description="Create a record manually or import a CSV." action={<Button size="sm" variant="gold" onClick={openCreate}>New record</Button>} />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[900px]">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Manufacturer</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th className="text-right">Batches</th>
                  <th>Updated</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const meta = RECORD_TYPE_META[row.record_type] ?? RECORD_TYPE_META.simulated;
                  return (
                    <tr key={row.id}>
                      <td>
                        <p className="text-[12.5px] font-medium text-ink">{row.name}</p>
                        <p className="text-[10px] text-warm-grey">{row.strength ?? "—"} · {row.dosage_form ?? "form not recorded"}</p>
                      </td>
                      <td className="max-w-[170px] truncate text-[11.5px] text-ink-deep" title={row.manufacturer_name ?? ""}>{row.manufacturer_name ?? "—"}</td>
                      <td><Badge tone={meta.tone}>{meta.label}</Badge></td>
                      <td><Badge tone={row.status === "active" ? "positive" : "muted"}>{row.status}</Badge></td>
                      <td className="tnum text-right text-[11.5px]">{row.batch_count}</td>
                      <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDate(row.updated_at)}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openEdit(row)} aria-label={`Edit ${row.name}`}>
                            <Icon name="edit" size={13} />
                          </button>
                          {row.status === "active" ? (
                            <ConfirmDialog
                              title={`Archive ${row.name}?`}
                              message="Archiving removes the record from search and verification matching. Its history and provenance are retained. This can be reversed by editing the record status."
                              confirmLabel="Archive record"
                              onConfirm={() => archive(row)}
                              trigger={(open) => (
                                <button type="button" className="btn btn-ghost btn-sm text-crimson" onClick={open} aria-label={`Archive ${row.name}`}>
                                  <Icon name="trash" size={13} />
                                </button>
                              )}
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between gap-3 border-t border-sand px-4 py-3">
              <p className="tnum text-[11px] text-warm-grey">{total} record(s)</p>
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
        title={editingId ? "Edit reference record" : "New reference record"}
        description="Record type controls how this entry is presented and used in verification. Simulated records can never yield a clean outcome."
        size="lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={save} loading={saving}>{editingId ? "Save changes" : "Create record"}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Medicine name" htmlFor="m-name" error={formErrors.name} required>
            <Input id="m-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </Field>
          <Field label="Brand" htmlFor="m-brand">
            <Input id="m-brand" value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} />
          </Field>
          <Field label="Manufacturer" htmlFor="m-manufacturer">
            <Input id="m-manufacturer" value={form.manufacturerName} onChange={(event) => setForm({ ...form, manufacturerName: event.target.value })} />
          </Field>
          <Field label="Licence number" htmlFor="m-licence">
            <Input id="m-licence" value={form.licenceNumber} onChange={(event) => setForm({ ...form, licenceNumber: event.target.value })} className="font-mono" />
          </Field>
          <Field label="Strength" htmlFor="m-strength">
            <Input id="m-strength" value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} />
          </Field>
          <Field label="Dosage form" htmlFor="m-form">
            <Input id="m-form" value={form.dosageForm} onChange={(event) => setForm({ ...form, dosageForm: event.target.value })} />
          </Field>
          <Field label="Record type" htmlFor="m-record-type" hint="Official / licensed only with a documented source.">
            <Select id="m-record-type" value={form.recordType} onChange={(event) => setForm({ ...form, recordType: event.target.value })}>
              {Object.entries(RECORD_TYPE_META).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="m-record-status">
            <Select id="m-record-status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </Select>
          </Field>
          <Field label="Category" htmlFor="m-category">
            <Input id="m-category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
          </Field>
          <Field label="Source URL" htmlFor="m-source" error={formErrors.sourceUrl}>
            <Input id="m-source" value={form.sourceUrl} onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })} placeholder="https://" />
          </Field>
          <Field label="Source reference" htmlFor="m-ref">
            <Input id="m-ref" value={form.sourceReference} onChange={(event) => setForm({ ...form, sourceReference: event.target.value })} />
          </Field>
          <Field label="Risk note" htmlFor="m-risk">
            <Input id="m-risk" value={form.riskNote} onChange={(event) => setForm({ ...form, riskNote: event.target.value })} />
          </Field>
          <Field label="Composition" htmlFor="m-composition" className="sm:col-span-2">
            <Textarea id="m-composition" rows={2} value={form.composition} onChange={(event) => setForm({ ...form, composition: event.target.value })} />
          </Field>
          <Field label="Description" htmlFor="m-description" className="sm:col-span-2">
            <Textarea id="m-description" rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <Field
            label="Batches"
            htmlFor="m-batches"
            className="sm:col-span-2"
            hint="One per line: batch number | manufactured (YYYY-MM-DD) | expires (YYYY-MM-DD). Existing batches are updated by number; new lines are added."
          >
            <Textarea
              id="m-batches"
              rows={4}
              value={form.batchesText}
              onChange={(event) => setForm({ ...form, batchesText: event.target.value })}
              className="font-mono text-[11px]"
              placeholder={"ZVT26190 | 2025-03-01 | 2027-11-30"}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import medicine records"
        description="Paste CSV with a header row. Up to 500 records. Duplicate active records with the same name and manufacturer are skipped."
        size="lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(false)} disabled={importing}>Close</Button>
            <Button
              variant="gold"
              size="sm"
              loading={importing}
              onClick={async () => {
                setImporting(true);
                setImportResult(null);
                try {
                  const result = await api<typeof importResult>("/api/medicines/import", {
                    method: "POST",
                    body: JSON.stringify({ csv: importText }),
                  });
                  setImportResult(result);
                  toast.push({ tone: "success", title: "Import processed", message: `${result?.created ?? 0} created, ${result?.skipped ?? 0} skipped.` });
                  await load();
                } catch (caught) {
                  toast.push({ tone: "error", title: "Import failed", message: errorMessage(caught) });
                } finally {
                  setImporting(false);
                }
              }}
            >
              Import records
            </Button>
          </>
        }
      >
        <Textarea
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          rows={10}
          className="font-mono text-[10.5px]"
          aria-label="CSV content"
        />
        {importResult ? (
          <div className="mt-3 rounded border border-sand bg-parchment-light p-3 text-[11px]">
            <p className="text-ink">
              Created {importResult.created} · skipped {importResult.skipped} · failed {importResult.failed}
            </p>
            {importResult.errors.length ? (
              <ul className="mt-2 max-h-32 list-disc space-y-1 overflow-auto pl-4 text-warm-grey">
                {importResult.errors.map((entry, index) => (
                  <li key={index}>Row {entry.row}: {entry.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
