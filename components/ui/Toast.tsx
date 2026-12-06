"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cx } from "@/lib/format";
import { Icon } from "./Icon";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  message?: string;
}

interface ToastContextValue {
  push: (toast: { tone?: ToastTone; title: string; message?: string }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((toast: { tone?: ToastTone; title: string; message?: string }) => {
    counter += 1;
    const id = counter;
    setItems((current) => [...current.slice(-3), { id, tone: toast.tone ?? "info", title: toast.title, message: toast.message }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 6000);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-2" aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div
            key={item.id}
            className={cx(
              "fade-in pointer-events-auto flex items-start gap-3 rounded border px-4 py-3 shadow-lift",
              item.tone === "success" && "border-olive/30 bg-[#F2F6EE] text-ink",
              item.tone === "error" && "border-crimson/30 bg-crimson-muted text-ink",
              item.tone === "info" && "border-sand bg-paper text-ink"
            )}
            role={item.tone === "error" ? "alert" : "status"}
          >
            <span
              className={cx(
                "mt-0.5",
                item.tone === "success" ? "text-olive" : item.tone === "error" ? "text-crimson" : "text-gold"
              )}
            >
              <Icon name={item.tone === "error" ? "warning" : item.tone === "success" ? "check" : "info"} size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium leading-snug">{item.title}</p>
              {item.message ? <p className="mt-0.5 text-xs leading-relaxed text-warm-grey">{item.message}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
              className="text-warm-grey transition-colors hover:text-ink"
              aria-label="Dismiss notification"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
