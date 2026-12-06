"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Badge, Button, EmptyState } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  CLASSIFICATION_META,
  EVIDENCE_LEVEL_META,
  formatDateTime,
  type Classification,
  type EvidenceLevelLabel,
} from "@/lib/format";

export interface HistoryRow {
  id: number;
  publicId: string;
  createdAt: string;
  classification: Classification;
  evidenceLevel: EvidenceLevelLabel;
  matchedName: string | null;
  reportNumber: string | null;
  name: string | null;
  batch: string | null;
  owner: string | null;
  canDelete: boolean;
}

export function HistoryTable({ rows }: { rows: HistoryRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  const remove = async (id: number) => {
    setBusyId(id);
    try {
      await api(`/api/history/${id}`, { method: "DELETE" });
      toast.push({ tone: "success", title: "Verification deleted", message: "The record and its report were removed." });
      router.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "Delete failed", message: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  const clearAll = async () => {
    try {
      const result = await api<{ deleted: number }>("/api/history", { method: "DELETE" });
      toast.push({ tone: "success", title: "History cleared", message: `${result.deleted} verification record(s) removed.` });
      router.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "Could not clear history", message: errorMessage(error) });
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">
          {rows.length} record{rows.length === 1 ? "" : "s"} on this page
        </p>
        <ConfirmDialog
          title="Clear your verification history?"
          message="Every verification record, finding, source and report belonging to your account will be permanently deleted. This cannot be undone. Existing evidence reports you have downloaded are unaffected."
          confirmLabel="Delete my history"
          onConfirm={clearAll}
          trigger={(open) => (
            <button type="button" className="btn btn-danger btn-sm" onClick={open}>
              <Icon name="trash" size={13} />
              Clear history
            </button>
          )}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="history"
          title="No verifications match"
          description="Run a verification, or widen the filters. Records persist in the backend, so they survive a refresh or restart."
          action={
            <Link href="/app/verify" className="btn btn-gold btn-sm">
              Verify a medicine
            </Link>
          }
        />
      ) : (
        <div className="table-wrap border-0 rounded-none">
          <table className="data-table min-w-[860px]">
            <thead>
              <tr>
                <th>Request</th>
                <th>Medicine</th>
                <th>Classification</th>
                <th>Evidence</th>
                <th>Report</th>
                <th>When</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const meta = CLASSIFICATION_META[row.classification];
                return (
                  <tr key={row.id}>
                    <td className="font-mono text-[10.5px] text-warm-grey">{row.publicId}</td>
                    <td>
                      <Link href={`/app/history/${row.id}`} className="text-[12.5px] font-medium text-ink hover:underline">
                        {row.name || row.matchedName || "Unnamed submission"}
                      </Link>
                      <p className="text-[10px] text-warm-grey">
                        {row.batch ? <span className="font-mono">batch {row.batch}</span> : "no batch supplied"}
                        {row.owner ? ` · ${row.owner}` : ""}
                      </p>
                    </td>
                    <td><Badge tone={meta.tone}>{meta.short}</Badge></td>
                    <td>
                      <Badge tone={EVIDENCE_LEVEL_META[row.evidenceLevel]?.tone ?? "muted"}>
                        {EVIDENCE_LEVEL_META[row.evidenceLevel]?.short ?? "Legacy"}
                      </Badge>
                    </td>
                    <td className="text-[10.5px] text-warm-grey">{row.reportNumber ?? "—"}</td>
                    <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDateTime(row.createdAt)}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Link href={`/app/history/${row.id}`} className="btn btn-ghost btn-sm">
                          Open
                        </Link>
                        {row.canDelete ? (
                          <ConfirmDialog
                            title="Delete this verification?"
                            message="The verification record, its findings and its report will be permanently deleted. This cannot be undone."
                            confirmLabel="Delete record"
                            onConfirm={() => remove(row.id)}
                            trigger={(open) => (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm text-crimson"
                                onClick={open}
                                disabled={busyId === row.id}
                                aria-label={`Delete verification ${row.publicId}`}
                              >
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
        </div>
      )}
    </div>
  );
}
