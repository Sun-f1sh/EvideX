"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage, fieldErrors } from "@/lib/client";
import { Alert, Button, Card, CardHeader, Field, Input, KeyValue } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";

export interface SettingsUser {
  id: number;
  name: string;
  email: string;
  organisation: string | null;
  roleName: string;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export function SettingsClient({ user, historyCount, scanCount }: { user: SettingsUser; historyCount: number; scanCount: number }) {
  const router = useRouter();
  const toast = useToast();
  const [profile, setProfile] = useState({ name: user.name, organisation: user.organisation ?? "" });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [password, setPassword] = useState({ currentPassword: "", password: "", confirm: "" });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");
  const [previewUrl, setPreviewUrl] = useState<string | undefined>();

  return (
    <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader title="Profile" description="Shown on verification records you create and in the admin directory." />
          <form
            className="space-y-4 p-5"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              setProfileErrors({});
              if (profile.name.trim().length < 2) {
                setProfileErrors({ name: "Enter your full name." });
                return;
              }
              setProfileBusy(true);
              try {
                await api("/api/auth/profile", { method: "PATCH", body: JSON.stringify(profile) });
                toast.push({ tone: "success", title: "Profile updated" });
                router.refresh();
              } catch (error) {
                setProfileErrors(fieldErrors(error));
                toast.push({ tone: "error", title: "Could not update profile", message: errorMessage(error) });
              } finally {
                setProfileBusy(false);
              }
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="s-name" error={profileErrors.name} required>
                <Input
                  id="s-name"
                  value={profile.name}
                  onChange={(event) => setProfile({ ...profile, name: event.target.value })}
                  autoComplete="name"
                />
              </Field>
              <Field label="Organisation" htmlFor="s-org" hint="Optional">
                <Input
                  id="s-org"
                  value={profile.organisation}
                  onChange={(event) => setProfile({ ...profile, organisation: event.target.value })}
                  autoComplete="organization"
                />
              </Field>
            </div>
            <Field label="Email address" htmlFor="s-email" hint="Email changes require administrative verification and are not self-service.">
              <Input id="s-email" value={user.email} readOnly disabled />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" variant="gold" size="sm" loading={profileBusy}>Save profile</Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Password" description="Changing your password revokes every other active session." />
          <form
            className="space-y-4 p-5"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              setPasswordError(null);
              if (password.password.length < 10 || !/[A-Za-z]/.test(password.password) || !/[0-9]/.test(password.password)) {
                setPasswordError("Use at least 10 characters including a letter and a number.");
                return;
              }
              if (password.password !== password.confirm) {
                setPasswordError("New passwords do not match.");
                return;
              }
              setPasswordBusy(true);
              try {
                await api("/api/auth/password", {
                  method: "PATCH",
                  body: JSON.stringify({ currentPassword: password.currentPassword, password: password.password }),
                });
                setPassword({ currentPassword: "", password: "", confirm: "" });
                toast.push({ tone: "success", title: "Password changed", message: "Other sessions were signed out." });
              } catch (error) {
                setPasswordError(errorMessage(error));
              } finally {
                setPasswordBusy(false);
              }
            }}
          >
            {passwordError ? <Alert tone="critical">{passwordError}</Alert> : null}
            <Field label="Current password" htmlFor="s-current" required>
              <Input
                id="s-current"
                type="password"
                value={password.currentPassword}
                onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })}
                autoComplete="current-password"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" htmlFor="s-new" required>
                <Input
                  id="s-new"
                  type="password"
                  value={password.password}
                  onChange={(event) => setPassword({ ...password, password: event.target.value })}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm new password" htmlFor="s-confirm" required>
                <Input
                  id="s-confirm"
                  type="password"
                  value={password.confirm}
                  onChange={(event) => setPassword({ ...password, confirm: event.target.value })}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="ink" size="sm" loading={passwordBusy}>Update password</Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Your data" description="Verification history is stored in the platform database." />
          <div className="space-y-4 p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded border border-sand bg-parchment-light px-3 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">Verification records</p>
                <p className="tnum mt-1 font-serif text-xl text-ink">{historyCount}</p>
              </div>
              <div className="rounded border border-sand bg-parchment-light px-3 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">OCR scans</p>
                <p className="tnum mt-1 font-serif text-xl text-ink">{scanCount}</p>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-warm-grey">
              Deleting clears your verification records, their findings and their reports, plus your scan history. This cannot be
              undone. Downloaded PDFs remain outside the platform.
            </p>
            <ConfirmDialog
              title="Delete all of your data?"
              message="This permanently removes every verification record, report and OCR scan belonging to your account. Your user account stays active."
              confirmLabel="Delete my data"
              onConfirm={async () => {
                try {
                  const result = await api<{ deleted: number }>("/api/history", { method: "DELETE" });
                  toast.push({ tone: "success", title: "Data deleted", message: `${result.deleted} verification record(s) removed.` });
                  router.refresh();
                } catch (error) {
                  toast.push({ tone: "error", title: "Delete failed", message: errorMessage(error) });
                }
              }}
              trigger={(open) => (
                <button type="button" className="btn btn-danger btn-sm" onClick={open}>
                  <Icon name="trash" size={13} /> Delete my history
                </button>
              )}
            />
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Account" description="Role and session details" />
          <dl className="divide-y divide-sand/60 px-5 py-2">
            <KeyValue label="Role">{user.roleName}</KeyValue>
            <KeyValue label="Account created">{formatDateTime(user.createdAt)}</KeyValue>
            <KeyValue label="Last sign-in">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "This session"}</KeyValue>
            <KeyValue label="Email verified">
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 text-olive">
                  <Icon name="check" size={13} /> Verified
                </span>
              ) : (
                <span className="text-[#7A5A20]">Not verified</span>
              )}
            </KeyValue>
          </dl>
          {!user.emailVerified ? (
            <div className="border-t border-sand p-4">
              {previewUrl ? (
                <a href={previewUrl} className="btn btn-outline btn-sm mb-2 w-full">
                  <Icon name="mail" size={13} /> Open verification link
                </a>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                loading={resendState === "sending"}
                disabled={resendState === "sent"}
                onClick={async () => {
                  setResendState("sending");
                  try {
                    const result = await api<{ previewUrl?: string }>("/api/auth/resend-verification", { method: "POST" });
                    setPreviewUrl(result.previewUrl);
                    setResendState("sent");
                    toast.push({ tone: "success", title: "Verification email issued" });
                  } catch (error) {
                    setResendState("idle");
                    toast.push({ tone: "error", title: "Could not send", message: errorMessage(error) });
                  }
                }}
              >
                {resendState === "sent" ? "Verification sent" : "Send verification email"}
              </Button>
            </div>
          ) : null}
        </Card>

        <Card className="p-5">
          <p className="eyebrow">Security</p>
          <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-warm-grey">
            <li className="flex gap-2"><Icon name="check" size={12} className="mt-0.5 shrink-0 text-olive" /> Sessions expire after seven days.</li>
            <li className="flex gap-2"><Icon name="check" size={12} className="mt-0.5 shrink-0 text-olive" /> Five failed sign-ins lock the account for 15 minutes.</li>
            <li className="flex gap-2"><Icon name="check" size={12} className="mt-0.5 shrink-0 text-olive" /> Role permissions are enforced on the server for every action.</li>
            <li className="flex gap-2"><Icon name="check" size={12} className="mt-0.5 shrink-0 text-olive" /> Security-relevant actions are written to the audit log.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
