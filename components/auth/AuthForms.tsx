"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, fieldErrors } from "@/lib/client";
import { Alert, Button, Field, Input, Select } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

function safeNext(next?: string): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/app/dashboard";
}

function AuthHeading({ title, description }: { title: string; description: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="font-serif text-[30px] leading-tight text-ink">{title}</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">{description}</p>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  return (
    <div>
      <AuthHeading
        title="Sign in to EvideX"
        description="Access verification, reference data, alert intelligence and evidence reports."
      />
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          setErrors({});
          if (!email.trim() || !password) {
            setErrors({ email: !email.trim() ? "Enter your email address." : "", password: !password ? "Enter your password." : "" });
            return;
          }
          setBusy(true);
          try {
            await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
            router.push(safeNext(next));
            router.refresh();
          } catch (caught) {
            setError(errorMessage(caught));
            setErrors(fieldErrors(caught));
          } finally {
            setBusy(false);
          }
        }}
      >
        {error ? <Alert tone="critical" title="Could not sign in">{error}</Alert> : null}
        <Field label="Email address" htmlFor="email" error={errors.email} required>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            invalid={Boolean(errors.email)}
            placeholder="you@organisation.com"
          />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} required>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            invalid={Boolean(errors.password)}
            placeholder="Your password"
          />
        </Field>
        <div className="flex items-center justify-between gap-2 pt-1">
          <Link href="/forgot-password" className="text-[11.5px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
            Forgot password?
          </Link>
          <span className="text-[11px] text-warm-grey">Sessions last 7 days</span>
        </div>
        <Button type="submit" variant="gold" className="w-full" loading={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 border-t border-sand pt-5 text-center text-[12px] text-warm-grey">
        No account yet?{" "}
        <Link href="/register" className="text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
          Create one
        </Link>
      </p>
    </div>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", organisation: "", password: "", confirm: "" });
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<{ verification?: { previewUrl?: string; note?: string } } | null>(null);

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const checks = [
    { label: "At least 10 characters", ok: form.password.length >= 10 },
    { label: "Contains a letter", ok: /[A-Za-z]/.test(form.password) },
    { label: "Contains a number", ok: /[0-9]/.test(form.password) },
  ];

  if (created) {
    return (
      <div>
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-olive/30 bg-[#EDF1E8] text-olive">
          <Icon name="check" size={20} />
        </span>
        <h1 className="mt-4 font-serif text-[30px] leading-tight text-ink">Account created</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">
          You are signed in. Verify your email address to complete account setup — verification does not block use of the
          workspace.
        </p>
        <div className="mt-5 space-y-3">
          <Alert tone="warning" title="Email delivery">
            {created.verification?.note ?? "A verification email has been issued."}
          </Alert>
          {created.verification?.previewUrl ? (
            <a
              href={created.verification.previewUrl}
              className="btn btn-outline w-full"
              data-testid="dev-verification-link"
            >
              <Icon name="mail" size={15} />
              Open verification link (development)
            </a>
          ) : null}
        </div>
        <Button
          variant="gold"
          className="mt-4 w-full"
          onClick={() => {
            router.push("/app/dashboard");
            router.refresh();
          }}
        >
          Continue to workspace
          <Icon name="arrowRight" size={15} />
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading
        title="Create your account"
        description="Standard accounts can verify medicines, search reference data, read alerts and export their own evidence reports."
      />
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          const nextErrors: Record<string, string> = {};
          if (form.name.trim().length < 2) nextErrors.name = "Enter your full name.";
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) nextErrors.email = "Enter a valid email address.";
          if (form.password.length < 10 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
            nextErrors.password = "Use at least 10 characters, including a letter and a number.";
          }
          if (form.password !== form.confirm) nextErrors.confirm = "Passwords do not match.";
          if (!acknowledged) nextErrors.acknowledged = "Confirm that you understand the platform's limits.";
          setErrors(nextErrors);
          if (Object.keys(nextErrors).length) return;

          setBusy(true);
          try {
            const result = await api<{ verification?: { previewUrl?: string; note?: string } }>("/api/auth/register", {
              method: "POST",
              body: JSON.stringify({
                name: form.name,
                email: form.email,
                organisation: form.organisation,
                password: form.password,
              }),
            });
            setCreated({ verification: result.verification });
          } catch (caught) {
            setError(errorMessage(caught));
            setErrors(fieldErrors(caught));
          } finally {
            setBusy(false);
          }
        }}
      >
        {error ? <Alert tone="critical" title="Could not create the account">{error}</Alert> : null}
        <Field label="Full name" htmlFor="name" error={errors.name} required>
          <Input id="name" value={form.name} onChange={update("name")} autoComplete="name" invalid={Boolean(errors.name)} />
        </Field>
        <Field label="Email address" htmlFor="email" error={errors.email} required>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={update("email")}
            autoComplete="email"
            invalid={Boolean(errors.email)}
          />
        </Field>
        <Field label="Organisation" htmlFor="organisation" hint="Optional. Pharmacy, hospital, distributor or research group.">
          <Input id="organisation" value={form.organisation} onChange={update("organisation")} autoComplete="organization" />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} required>
          <Input
            id="password"
            type="password"
            value={form.password}
            onChange={update("password")}
            autoComplete="new-password"
            invalid={Boolean(errors.password)}
          />
        </Field>
        <ul className="grid gap-1.5 sm:grid-cols-3">
          {checks.map((check) => (
            <li key={check.label} className={`flex items-center gap-1.5 text-[10.5px] ${check.ok ? "text-olive" : "text-warm-grey"}`}>
              <Icon name={check.ok ? "check" : "close"} size={11} />
              {check.label}
            </li>
          ))}
        </ul>
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm} required>
          <Input
            id="confirm"
            type="password"
            value={form.confirm}
            onChange={update("confirm")}
            autoComplete="new-password"
            invalid={Boolean(errors.confirm)}
          />
        </Field>
        <div>
          <label className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-ink-deep/80">
            <input
              type="checkbox"
              className="checkbox mt-0.5"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              aria-invalid={Boolean(errors.acknowledged)}
            />
            <span>
              I understand that EvideX supports evidence-based information review and is not a laboratory test, regulatory
              certification or guarantee that a medicine is authentic.
            </span>
          </label>
          {errors.acknowledged ? <p className="mt-1 text-xs text-crimson">{errors.acknowledged}</p> : null}
        </div>
        <Button type="submit" variant="gold" className="w-full" loading={busy}>
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="mt-6 border-t border-sand pt-5 text-center text-[12px] text-warm-grey">
        Already have access?{" "}
        <Link href="/login" className="text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ note: string; previewUrl?: string } | null>(null);

  return (
    <div>
      <AuthHeading
        title="Reset your password"
        description="Enter the address on your account. A single-use reset link is issued and expires after one hour."
      />
      {result ? (
        <div className="space-y-4">
          <Alert tone="positive" title="Request received">{result.note}</Alert>
          {result.previewUrl ? (
            <a href={result.previewUrl} className="btn btn-ink w-full">
              <Icon name="mail" size={15} />
              Open reset link (development)
            </a>
          ) : null}
          <p className="text-[11px] leading-relaxed text-warm-grey">
            If the link does not arrive, check the address and try again. Reset requests are rate limited and recorded in the
            audit log.
          </p>
          <Link href="/login" className="btn btn-outline w-full">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            setError(null);
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
              setError("Enter a valid email address.");
              return;
            }
            setBusy(true);
            try {
              const data = await api<{ note: string; previewUrl?: string }>("/api/auth/forgot-password", {
                method: "POST",
                body: JSON.stringify({ email }),
              });
              setResult(data);
            } catch (caught) {
              setError(errorMessage(caught));
            } finally {
              setBusy(false);
            }
          }}
        >
          {error ? <Alert tone="critical">{error}</Alert> : null}
          <Field label="Email address" htmlFor="reset-email" required>
            <Input
              id="reset-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@organisation.com"
            />
          </Field>
          <Button type="submit" variant="gold" className="w-full" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
      {!result ? (
        <p className="mt-6 border-t border-sand pt-5 text-center text-[12px] text-warm-grey">
          <Link href="/login" className="text-ink underline decoration-sand underline-offset-4">
            Return to sign in
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export function ResetForm({ token }: { token?: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <div>
        <AuthHeading title="Reset link required" description="This page needs a valid reset token from your email." />
        <Alert tone="warning" title="No token supplied">
          Open the link from your reset email, or request a new one.
        </Alert>
        <Link href="/forgot-password" className="btn btn-gold mt-4 w-full">
          Request a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div>
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-olive/30 bg-[#EDF1E8] text-olive">
          <Icon name="check" size={20} />
        </span>
        <h1 className="mt-4 font-serif text-[30px] leading-tight text-ink">Password updated</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">
          All existing sessions were revoked. Sign in with your new password.
        </p>
        <Button variant="gold" className="mt-5 w-full" onClick={() => router.push("/login")}>
          Go to sign in
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading title="Choose a new password" description="Use at least 10 characters including a letter and a number." />
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
            setError("Use at least 10 characters, including a letter and a number.");
            return;
          }
          if (password !== confirm) {
            setError("Passwords do not match.");
            return;
          }
          setBusy(true);
          try {
            await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
            setDone(true);
          } catch (caught) {
            setError(errorMessage(caught));
          } finally {
            setBusy(false);
          }
        }}
      >
        {error ? <Alert tone="critical">{error}</Alert> : null}
        <Field label="New password" htmlFor="new-password" required>
          <Input
            id="new-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm-password" required>
          <Input
            id="confirm-password"
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" variant="gold" className="w-full" loading={busy}>
          Update password
        </Button>
      </form>
    </div>
  );
}

export function VerifyEmailClient({ token }: { token?: string }) {
  const [state, setState] = useState<"idle" | "working" | "done" | "error">(token ? "working" : "error");
  const [message, setMessage] = useState(token ? "Verifying your email address…" : "No verification token was supplied.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ verified: boolean }>("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) })
      .then(() => {
        setState("done");
        setMessage("Your email address is verified.");
      })
      .catch((caught) => {
        setState("error");
        setMessage(errorMessage(caught));
      });
  }, [token]);

  return (
    <div>
      <span
        className={`inline-flex h-10 w-10 items-center justify-center rounded-full border ${
          state === "done"
            ? "border-olive/30 bg-[#EDF1E8] text-olive"
            : state === "error"
              ? "border-crimson/25 bg-crimson-muted text-crimson"
              : "border-sand bg-parchment text-gold"
        }`}
      >
        <Icon name={state === "done" ? "check" : state === "error" ? "warning" : "mail"} size={19} />
      </span>
      <h1 className="mt-4 font-serif text-[28px] leading-tight text-ink">
        {state === "done" ? "Email verified" : state === "error" ? "Verification incomplete" : "Verifying email"}
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">{message}</p>
      <div className="mt-5 flex flex-col gap-2">
        <Link href="/app/dashboard" className="btn btn-gold w-full">
          Open workspace
        </Link>
        {state === "error" ? (
          <Link href="/login" className="btn btn-outline w-full">
            Sign in to resend verification
          </Link>
        ) : null}
      </div>
    </div>
  );
}
