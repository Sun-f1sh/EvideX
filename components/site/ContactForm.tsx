"use client";

import { useState } from "react";
import { api, errorMessage, fieldErrors } from "@/lib/client";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

const TOPICS = [
  { value: "general", label: "General enquiry" },
  { value: "data-partnership", label: "Data partnership or licensed dataset" },
  { value: "security", label: "Security disclosure" },
  { value: "regulatory", label: "Regulatory or pharmacovigilance question" },
  { value: "press", label: "Press and research" },
];

export function ContactForm({ defaultTopic }: { defaultTopic?: string }) {
  const [form, setForm] = useState({
    name: "",
    email: "",
    organisation: "",
    topic: TOPICS.some((topic) => topic.value === defaultTopic) ? (defaultTopic as string) : "general",
    message: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

  if (reference) {
    return (
      <div className="rounded border border-olive/30 bg-[#F1F5EC] p-6">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-olive/10 text-olive">
          <Icon name="check" size={18} />
        </span>
        <h2 className="mt-3 font-serif text-[22px] text-ink">Message received</h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-deep/80">
          Your reference is <span className="font-mono text-[12px] text-ink">{reference}</span>. The message is stored in the platform
          inbox and reviewed by the team. This deployment does not send email automatically; replies are issued from the address you
          provided.
        </p>
        <button
          type="button"
          className="btn btn-outline btn-sm mt-4"
          onClick={() => {
            setReference(null);
            setForm({ name: "", email: "", organisation: "", topic: "general", message: "" });
          }}
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        setErrors({});
        const nextErrors: Record<string, string> = {};
        if (form.name.trim().length < 2) nextErrors.name = "Enter your name.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = "Enter a valid email address.";
        if (form.message.trim().length < 20) nextErrors.message = "Include at least 20 characters of context.";
        if (Object.keys(nextErrors).length) {
          setErrors(nextErrors);
          return;
        }
        setBusy(true);
        try {
          const result = await api<{ reference: string }>("/api/contact", {
            method: "POST",
            body: JSON.stringify({ ...form, organisation: form.organisation || undefined }),
          });
          setReference(result.reference);
        } catch (caught) {
          setError(errorMessage(caught));
          setErrors(fieldErrors(caught));
        } finally {
          setBusy(false);
        }
      }}
    >
      {error ? <Alert tone="critical" title="Message not sent">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" htmlFor="c-name" error={errors.name} required>
          <Input id="c-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoComplete="name" />
        </Field>
        <Field label="Email address" htmlFor="c-email" error={errors.email} required>
          <Input id="c-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="email" />
        </Field>
        <Field label="Organisation" htmlFor="c-org" hint="Optional">
          <Input id="c-org" value={form.organisation} onChange={(event) => setForm({ ...form, organisation: event.target.value })} autoComplete="organization" />
        </Field>
        <Field label="Topic" htmlFor="c-topic">
          <Select id="c-topic" value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })}>
            {TOPICS.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Message" htmlFor="c-message" error={errors.message} hint="Do not include patient identifiers or sensitive personal data." required>
        <Textarea id="c-message" rows={5} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-[10px] leading-relaxed text-warm-grey">
          The message, your name, email and topic are stored so the team can respond. Delivery by email is a documented deployment
          limitation, not an active integration.
        </p>
        <Button type="submit" variant="gold" loading={busy}>Send message</Button>
      </div>
    </form>
  );
}
