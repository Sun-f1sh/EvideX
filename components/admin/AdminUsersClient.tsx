"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Badge, Button, Card, EmptyState, Field, Input, Select } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { ROLE_DEFINITIONS, canAssignRole, canManageUser, roleName } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";

interface UserRow {
  id: number;
  name: string;
  email: string;
  organisation: string | null;
  status: string;
  role_key: string;
  email_verified_at: string | null;
  created_at: string;
  last_login_at: string | null;
  verification_count: number;
  last_verification_at: string | null;
}

export function AdminUsersClient({ actorRole }: { actorRole: string }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UserRow | null>(null);
  const [nextRole, setNextRole] = useState("standard_user");
  const [nextStatus, setNextStatus] = useState("active");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (q.trim()) params.set("q", q.trim());
      if (role !== "all") params.set("role", role);
      if (status !== "all") params.set("status", status);
      const result = await api<{ rows: UserRow[]; total: number }>(`/api/admin/users?${params.toString()}`);
      setRows(result.rows);
      setTotal(result.total);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [page, q, role, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openManage = (row: UserRow) => {
    setSelected(row);
    setNextRole(row.role_key);
    setNextStatus(row.status);
    setReason("");
  };

  const submit = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          role: nextRole !== selected.role_key ? nextRole : undefined,
          status: nextStatus !== selected.status ? nextStatus : undefined,
          reason: reason || undefined,
        }),
      });
      toast.push({ tone: "success", title: "Account updated", message: `${selected.email} was updated and the change was audited.` });
      setSelected(null);
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Update rejected", message: errorMessage(caught) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            void load();
          }}
        >
          <div className="min-w-[200px] flex-1">
            <label className="label" htmlFor="u-q">Search</label>
            <Input id="u-q" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Name, email or organisation" />
          </div>
          <div>
            <label className="label" htmlFor="u-role">Role</label>
            <Select id="u-role" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
              <option value="all">All roles</option>
              {ROLE_DEFINITIONS.map((entry) => (
                <option key={entry.key} value={entry.key}>{entry.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="u-status">Status</label>
            <Select id="u-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">Any status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </Select>
          </div>
          <Button type="submit" variant="ink" size="sm" loading={loading}>Search</Button>
          <button
            type="button"
            className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink"
            onClick={() => { setQ(""); setRole("all"); setStatus("all"); setPage(1); }}
          >
            Reset
          </button>
        </form>
      </Card>

      {error ? (
        <div className="rounded border border-crimson/25 bg-crimson-muted px-4 py-3 text-[12px] text-crimson">{error}</div>
      ) : null}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((key) => <div key={key} className="skeleton h-11 w-full" />)}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon="users" title="No users match" description="Adjust the search or filters. New self-service registrations appear here immediately." />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[900px]">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="text-right">Verifications</th>
                  <th>Created</th>
                  <th>Last sign-in</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const privileged = !canManageUser(actorRole, row.role_key);
                  return (
                    <tr key={row.id}>
                      <td>
                        <p className="text-[12.5px] font-medium text-ink">{row.name}</p>
                        <p className="text-[10.5px] text-warm-grey">{row.email}</p>
                        {row.organisation ? <p className="text-[10px] text-warm-grey">{row.organisation}</p> : null}
                      </td>
                      <td>
                        <Badge tone={row.role_key === "super_admin" ? "gold" : row.role_key === "admin" ? "neutral" : "muted"}>
                          {roleName(row.role_key)}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={row.status === "active" ? "positive" : "critical"}>{row.status}</Badge>
                        {!row.email_verified_at ? <p className="mt-0.5 text-[9.5px] text-warm-grey">email unverified</p> : null}
                      </td>
                      <td className="tnum text-right text-[11.5px]">{row.verification_count}</td>
                      <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDateTime(row.created_at)}</td>
                      <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{row.last_login_at ? formatDateTime(row.last_login_at) : "Never"}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openManage(row)}
                          disabled={privileged}
                          title={privileged ? "This account is at or above your role rank." : undefined}
                        >
                          {privileged ? "Restricted" : "Manage"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between gap-3 border-t border-sand px-4 py-3">
              <p className="tnum text-[11px] text-warm-grey">{total} account(s)</p>
              <div className="flex gap-1">
                <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={page * 20 >= total}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Manage ${selected.name}` : "Manage account"}
        description="Role and status changes are enforced on the server, recorded in the audit log, and cannot exceed your own role rank."
        size="sm"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSelected(null)} disabled={busy}>Cancel</Button>
            <Button
              variant="ink"
              size="sm"
              loading={busy}
              disabled={
                !selected ||
                (nextRole === selected.role_key && nextStatus === selected.status) ||
                (nextRole !== selected.role_key && !canAssignRole(actorRole, nextRole))
              }
              onClick={submit}
            >
              Save changes
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="rounded border border-sand bg-parchment-light px-3 py-2.5 text-[11px] text-warm-grey">
              <p className="text-[12px] text-ink">{selected.email}</p>
              <p className="mt-0.5">
                {roleName(selected.role_key)} · {selected.verification_count} verification(s) · created {formatDateTime(selected.created_at)}
              </p>
            </div>
            <Field label="Role" htmlFor="m-role" hint="Only roles below your own rank can be assigned.">
              <Select id="m-role" value={nextRole} onChange={(event) => setNextRole(event.target.value)}>
                {ROLE_DEFINITIONS.filter((entry) => entry.key === selected.role_key || canAssignRole(actorRole, entry.key)).map((entry) => (
                  <option key={entry.key} value={entry.key}>{entry.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Account status" htmlFor="m-status" hint="Suspension revokes active sessions immediately.">
              <Select id="m-status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </Select>
            </Field>
            <Field label="Reason" htmlFor="m-reason" hint="Stored in the audit metadata for review.">
              <Input id="m-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Left the organisation" />
            </Field>
            {nextStatus === "suspended" && selected.status !== "suspended" ? (
              <div className="flex gap-2 rounded border border-crimson/25 bg-crimson-muted px-3 py-2 text-[11px] text-crimson">
                <Icon name="warning" size={13} className="mt-0.5 shrink-0" />
                Suspending this account signs it out everywhere and blocks future sign-ins.
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
