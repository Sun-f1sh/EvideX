import type { Metadata } from "next";
import { AdminMedicinesClient } from "@/components/admin/AdminMedicinesClient";

export const metadata: Metadata = { title: "Medicine records" };
export const dynamic = "force-dynamic";

export default function AdminMedicinesPage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Reference data</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">Medicine record management</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Create, edit, archive, import and export reference records. Archiving preserves the record and its history. Every write
          is audited with the acting administrator.
        </p>
      </div>
      <AdminMedicinesClient />
    </div>
  );
}
