import type { Metadata } from "next";
import { getConfig } from "@/lib/db";
import { SmartScanClient } from "@/components/app/SmartScanClient";

export const metadata: Metadata = { title: "SmartScan" };
export const dynamic = "force-dynamic";

export default async function SmartScanPage() {
  const settings = await getConfig<{ minConfidence: number; maxUploadMb: number }>("ocr.settings", {
    minConfidence: 60,
    maxUploadMb: 8,
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">SmartScan OCR</p>
        <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Read the pack, keep the image private</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Recognition runs in this browser using a WebAssembly OCR engine. The image is never uploaded to EvideX or a third
          party; only the recognised text and the values you confirm are stored.
        </p>
      </div>
      <SmartScanClient maxUploadMb={settings.maxUploadMb} minConfidence={settings.minConfidence} />
    </div>
  );
}
