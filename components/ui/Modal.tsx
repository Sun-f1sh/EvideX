"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "@/lib/format";
import { Icon } from "./Icon";

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>("input, textarea, select, button");
      focusable?.focus();
    }, 20);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-6" role="presentation">
      <button type="button" className="absolute inset-0 cursor-default bg-ink/40 backdrop-blur-[1px]" onClick={onClose} aria-label="Close dialog" tabIndex={-1} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className={cx(
          "fade-in relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t border border-sand bg-paper shadow-lift sm:rounded",
          size === "sm" && "sm:max-w-md",
          size === "md" && "sm:max-w-2xl",
          size === "lg" && "sm:max-w-4xl"
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-sand px-5 py-4">
          <div>
            <h2 id="modal-title" className="font-serif text-xl text-ink">
              {title}
            </h2>
            {description ? <p className="mt-1 text-xs leading-relaxed text-warm-grey">{description}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm -mr-2 -mt-1" aria-label="Close dialog">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sand bg-parchment-light px-5 py-3.5">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmButton({
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  children,
  className,
  variant = "danger",
  disabled,
}: {
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  children: ReactNode;
  className?: string;
  variant?: "danger" | "ink";
  disabled?: boolean;
}) {
  return (
    <ConfirmDialog
      title={title}
      message={message}
      confirmLabel={confirmLabel}
      onConfirm={onConfirm}
      trigger={(open) => (
        <button type="button" className={className} onClick={open} disabled={disabled}>
          {children}
        </button>
      )}
      variant={variant}
    />
  );
}

import { useState } from "react";

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  trigger,
  variant = "danger",
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  trigger: (open: () => void) => ReactNode;
  variant?: "danger" | "ink";
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <>
      {trigger(() => setOpen(true))}
      <Modal
        open={open}
        onClose={() => (busy ? undefined : setOpen(false))}
        title={title}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className={cx("btn btn-sm", variant === "danger" ? "btn-danger" : "btn-ink")}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                  setOpen(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Working…" : confirmLabel}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-deep">{message}</p>
      </Modal>
    </>
  );
}
