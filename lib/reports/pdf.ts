import PDFDocument from "pdfkit";
import {
  CLASSIFICATION_META,
  EVIDENCE_LEVEL_META,
  FIELD_STATUS_META,
  formatDate,
  formatDateTime,
  type EvidenceLevelLabel,
} from "../format";
import type { VerificationDetail } from "../verification/service";

const INK = "#171714";
const DEEP = "#24231F";
const GOLD = "#B49353";
const SAND = "#DED5C5";
const GREY = "#817D73";
const CRIMSON = "#A52A32";
const OLIVE = "#627B56";
const PARCH = "#FAF7F0";
const CRIMSON_MUTED = "#F3DEDE";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = PAGE_HEIGHT - 64;

const TONE_COLOR: Record<string, string> = {
  critical: CRIMSON,
  warning: GOLD,
  positive: OLIVE,
  neutral: DEEP,
  muted: GREY,
};

export interface PdfOptions {
  userName: string;
  footerNote: string;
  generatedAt?: Date;
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  if (doc.y + needed > BOTTOM) doc.addPage();
}

function rule(doc: PDFKit.PDFDocument, color = SAND): void {
  doc.save().strokeColor(color).lineWidth(0.6).moveTo(MARGIN, doc.y).lineTo(MARGIN + CONTENT_WIDTH, doc.y).stroke().restore();
}

function section(doc: PDFKit.PDFDocument, title: string): void {
  ensureSpace(doc, 56);
  doc.moveDown(0.7);
  doc.font("Times-Bold").fontSize(11.5).fillColor(INK).text(title.toUpperCase(), { characterSpacing: 0.8 });
  doc.moveDown(0.25);
  rule(doc);
  doc.moveDown(0.5);
}

function listSection(doc: PDFKit.PDFDocument, title: string, items: string[]): void {
  if (!items.length) return;
  section(doc, title);
  for (const item of items) paragraph(doc, `• ${item}`, { size: 8.4, color: DEEP });
}

function keyValue(doc: PDFKit.PDFDocument, label: string, value: string, options?: { mono?: boolean }): void {
  const labelWidth = 132;
  const startY = doc.y;
  doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text(label.toUpperCase(), MARGIN, startY, {
    width: labelWidth - 8,
    characterSpacing: 0.5,
  });
  const labelHeight = doc.heightOfString(label.toUpperCase(), { width: labelWidth - 8, characterSpacing: 0.5 });
  doc
    .font(options?.mono ? "Courier" : "Helvetica")
    .fontSize(9)
    .fillColor(INK)
    .text(value, MARGIN + labelWidth, startY, { width: CONTENT_WIDTH - labelWidth });
  const valueHeight = doc.heightOfString(value, { width: CONTENT_WIDTH - labelWidth });
  doc.y = startY + Math.max(labelHeight, valueHeight) + 5;
}

function paragraph(doc: PDFKit.PDFDocument, text: string, options?: { size?: number; color?: string; italic?: boolean }): void {
  doc
    .font(options?.italic ? "Times-Italic" : "Helvetica")
    .fontSize(options?.size ?? 9)
    .fillColor(options?.color ?? INK)
    .text(text, MARGIN, doc.y, { width: CONTENT_WIDTH, lineGap: 2.2 });
  doc.moveDown(0.4);
}

function statusColor(status: string): string {
  const tone = FIELD_STATUS_META[status]?.tone ?? "muted";
  return TONE_COLOR[tone] ?? GREY;
}

function drawFinding(doc: PDFKit.PDFDocument, finding: VerificationDetail["findings"][number]): void {
  const explanationHeight = doc.font("Helvetica").fontSize(8.2).heightOfString(finding.explanation, {
    width: CONTENT_WIDTH - 92,
    lineGap: 1.6,
  });
  ensureSpace(doc, 40 + explanationHeight);

  const top = doc.y;
  doc.font("Helvetica-Bold").fontSize(8.8).fillColor(INK).text(finding.label, MARGIN, top, { width: 180 });
  doc
    .font("Helvetica-Bold")
    .fontSize(7.4)
    .fillColor(statusColor(finding.status))
    .text(FIELD_STATUS_META[finding.status]?.label ?? finding.status, MARGIN + CONTENT_WIDTH - 84, top + 0.5, {
      width: 84,
      align: "right",
    });
  doc.y = top + 13;

  const submitted = finding.submitted ?? "—";
  const matched = finding.matched ?? "—";
  doc.font("Helvetica").fontSize(8).fillColor(GREY).text("Submitted", MARGIN, doc.y, { width: 60 });
  doc.font("Helvetica").fontSize(8).fillColor(DEEP).text(submitted, MARGIN + 60, doc.y - doc.currentLineHeight(), { width: CONTENT_WIDTH / 2 - 70 });

  doc.font("Helvetica").fontSize(8).fillColor(GREY).text("Reference", MARGIN + CONTENT_WIDTH / 2, doc.y, { width: 60 });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(DEEP)
    .text(matched, MARGIN + CONTENT_WIDTH / 2 + 60, doc.y - doc.currentLineHeight(), { width: CONTENT_WIDTH / 2 - 60 });
  doc.moveDown(0.35);

  doc.font("Helvetica").fontSize(8.2).fillColor(GREY).text(finding.explanation, MARGIN + 0, doc.y, {
    width: CONTENT_WIDTH,
    lineGap: 1.6,
  });
  doc.moveDown(0.45);
  rule(doc);
  doc.moveDown(0.45);
}

export function buildReportPdf(detail: VerificationDetail, options: PdfOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      bufferPages: true,
      info: {
        Title: `EvideX verification report ${detail.reportNumber ?? detail.publicId}`,
        Author: "EvideX",
        Subject: "Medicine verification evidence report",
        Keywords: "medicine verification, evidence, regulatory intelligence",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const generated = options.generatedAt ?? new Date();
    const meta = CLASSIFICATION_META[detail.classification];
    const evidence = EVIDENCE_LEVEL_META[detail.evidenceLevel as EvidenceLevelLabel] ?? EVIDENCE_LEVEL_META.legacy;

    // ── Masthead ────────────────────────────────────────────────────────────
    doc.rect(0, 0, PAGE_WIDTH, 6).fill(GOLD);
    doc.fillColor(INK).font("Times-Bold").fontSize(22).text("EvideX", MARGIN, 40);
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor(GREY)
      .text("MEDICINE INTELLIGENCE & VERIFICATION", MARGIN, 68, { characterSpacing: 1.2 });
    doc
      .font("Courier")
      .fontSize(8)
      .fillColor(DEEP)
      .text(detail.reportNumber ?? detail.publicId, MARGIN, 42, { width: CONTENT_WIDTH, align: "right" });
    doc
      .font("Helvetica")
      .fontSize(7.2)
      .fillColor(GREY)
      .text(`Generated ${formatDateTime(generated.toISOString())}`, MARGIN, 56, { width: CONTENT_WIDTH, align: "right" });
    doc.y = 92;
    rule(doc, INK);

    doc.font("Times-Bold").fontSize(18).fillColor(INK).text("Verification Evidence Report", MARGIN, 104);
    doc.moveDown(0.2);
    doc
      .font("Helvetica")
      .fontSize(8.6)
      .fillColor(GREY)
      .text(
        "A structured comparison of submitted medicine details against monitored reference records and regulatory alerts.",
        MARGIN,
        doc.y,
        { width: CONTENT_WIDTH }
      );
    doc.moveDown(0.8);

    // ── Classification banner ───────────────────────────────────────────────
    ensureSpace(doc, 70);
    const bannerY = doc.y;
    doc.save().roundedRect(MARGIN, bannerY, CONTENT_WIDTH, 54, 3).fill(PARCH).restore();
    doc.save().rect(MARGIN, bannerY, 3, 54).fill(TONE_COLOR[meta.tone] ?? DEEP).restore();
    doc
      .font("Helvetica-Bold")
      .fontSize(7.2)
      .fillColor(GREY)
      .text("CLASSIFICATION", MARGIN + 16, bannerY + 10, { characterSpacing: 0.8 });
    doc.font("Times-Bold").fontSize(15).fillColor(TONE_COLOR[meta.tone] ?? INK).text(meta.label, MARGIN + 16, bannerY + 21);
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(DEEP)
      .text(meta.description, MARGIN + 16, bannerY + 40, { width: CONTENT_WIDTH - 120 });
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(INK)
      .text(`Evidence level: ${evidence.label}`, MARGIN, bannerY + 10, {
        width: CONTENT_WIDTH - 16,
        align: "right",
      });
    doc
      .font("Helvetica")
      .fontSize(7.2)
      .fillColor(GREY)
      .text(`Categorical evidence level · engine ${detail.engineVersion}`, MARGIN, bannerY + 22, {
        width: CONTENT_WIDTH - 16,
        align: "right",
      });
    doc.y = bannerY + 68;

    // ── Identification ─────────────────────────────────────────────────────
    section(doc, "Report identification");
    keyValue(doc, "Report number", detail.reportNumber ?? "—", { mono: true });
    keyValue(doc, "Request reference", detail.publicId, { mono: true });
    keyValue(doc, "Verification time", formatDateTime(detail.createdAt));
    keyValue(doc, "Requested by", `${options.userName}${detail.userId ? ` (user ${detail.userId})` : ""}`);
    keyValue(
      doc,
      "Matched reference",
      detail.annotations.length ? "No confirmed reference (historical candidate annotated)" : detail.matchedName ?? "No reference record matched"
    );
    keyValue(doc, "Evidence level", `${evidence.label} — ${evidence.description}`);
    keyValue(doc, "Engine version", detail.engineVersion);

    if (detail.annotations.length) {
      section(doc, "Audit annotation");
      for (const annotation of detail.annotations) {
        paragraph(doc, `Stored candidate: ${annotation.previousValue ?? "unknown"}. ${annotation.note}`, {
          size: 8,
          color: DEEP,
        });
      }
    }

    // ── Submitted details ──────────────────────────────────────────────────
    section(doc, "Submitted details");
    const submittedFields: Array<[string, string | undefined]> = [
      ["Medicine name", detail.input.name],
      ["Brand", detail.input.brand],
      ["Composition", detail.input.composition],
      ["Strength", detail.input.strength],
      ["Dosage form", detail.input.dosageForm],
      ["Manufacturer", detail.input.manufacturer],
      ["Batch number", detail.input.batchNumber],
      ["Manufacturing date", detail.input.manufacturedOn ? formatDate(detail.input.manufacturedOn) : undefined],
      ["Expiry date", detail.input.expiresOn ? formatDate(detail.input.expiresOn) : undefined],
      ["Licence number", detail.input.licenceNumber],
    ];
    for (const [label, value] of submittedFields) {
      keyValue(doc, label, value && value.trim().length ? value : "Not provided");
    }
    if (detail.input.source === "smartscan") {
      paragraph(doc, "Details were pre-filled from a SmartScan OCR result and must be treated as extracted, not verified, text.", {
        size: 8,
        color: GREY,
        italic: true,
      });
    }

    // ── Evidence summary ───────────────────────────────────────────────────
    section(doc, "Evidence summary");
    paragraph(doc, detail.summary, { size: 9.2 });

    // ── Field comparison ───────────────────────────────────────────────────
    section(doc, "Field-by-field comparison");
    for (const finding of detail.findings) drawFinding(doc, finding);

    // ── Alerts ─────────────────────────────────────────────────────────────
    if (detail.alerts.length) {
      section(doc, "Applicable regulatory alerts");
      for (const alert of detail.alerts) {
        ensureSpace(doc, 52);
        doc.font("Helvetica-Bold").fontSize(8.8).fillColor(INK).text(alert.title, MARGIN, doc.y, { width: CONTENT_WIDTH });
        doc
          .font("Helvetica")
          .fontSize(7.8)
          .fillColor(GREY)
          .text(
            `${alert.authority} · ${formatDate(alert.publicationDate)} · Severity ${alert.severity} · ${
              alert.verificationLevel === "official_source" ? "Official source" : alert.verificationLevel === "simulated" ? "Simulated dataset" : "Administrator entered"
            }${alert.batchNumber ? ` · Batch ${alert.batchNumber}` : ""}${alert.scope ? ` · ${alert.scope} scope` : ""}${
              alert.externalRef ? ` · ref ${alert.externalRef}` : ""
            }${alert.retrievedAt ? ` · retrieved ${formatDate(alert.retrievedAt)}` : ""}`,
            MARGIN,
            doc.y + 1,
            { width: CONTENT_WIDTH }
          );
        if (alert.summary) paragraph(doc, alert.summary, { size: 8, color: DEEP });
        doc.moveDown(0.35);
      }
    }

    if (detail.alertReviews.length) {
      section(doc, "Alerts reviewed but not applied");
      for (const review of detail.alertReviews) {
        ensureSpace(doc, 40);
        doc.font("Helvetica-Bold").fontSize(8.2).fillColor(INK).text(`${review.reason} — ${review.title}`, MARGIN, doc.y, {
          width: CONTENT_WIDTH,
        });
        paragraph(doc, review.detail, { size: 7.8, color: GREY });
      }
    }

    if (detail.demonstrationAlerts.length) {
      section(doc, "Simulated demonstration alerts (excluded)");
      paragraph(
        doc,
        "The following simulated records relate to the product name but are demonstration data. They were excluded from the evidence and did not influence the classification.",
        { size: 7.8, color: GREY }
      );
      for (const alert of detail.demonstrationAlerts) {
        paragraph(doc, `• ${alert.title} (${alert.authority})`, { size: 8, color: DEEP });
      }
    }

    listSection(doc, "Missing information", detail.missingInformation);
    listSection(doc, "Reasons for uncertainty", detail.uncertainty);
    listSection(doc, "Recommended next steps", detail.nextSteps);

    // ── Sources ────────────────────────────────────────────────────────────
    section(doc, "Evidence sources");
    for (const source of detail.sources) {
      ensureSpace(doc, 44);
      doc.font("Helvetica-Bold").fontSize(8.4).fillColor(INK).text(source.name, MARGIN, doc.y, { width: CONTENT_WIDTH });
      const meta = [
        source.kind,
        source.reference ? `ref ${source.reference}` : "",
        source.retrievedAt ? `retrieved ${formatDate(source.retrievedAt)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      doc.font("Helvetica").fontSize(7.4).fillColor(GREY).text(meta, MARGIN, doc.y + 1, { width: CONTENT_WIDTH });
      if (source.url) {
        doc.font("Courier").fontSize(6.8).fillColor(DEEP).text(source.url, MARGIN, doc.y + 1, {
          width: CONTENT_WIDTH,
          link: source.url,
          underline: false,
        });
      }
      if (source.note) paragraph(doc, source.note, { size: 7.6, color: GREY });
      doc.moveDown(0.3);
    }

    // ── Limitations ────────────────────────────────────────────────────────
    section(doc, "Limitations and source coverage");
    paragraph(doc, detail.limitations, { size: 8.6, color: DEEP });
    paragraph(
      doc,
      "The evidence level is a categorical label describing what the searched sources could establish. It is not a score and not a statistical probability that a medicine is genuine. EvideX has no calibrated authenticity probability.",
      { size: 8.6, color: DEEP }
    );

    // ── Disclaimer ─────────────────────────────────────────────────────────
    ensureSpace(doc, 96);
    const disclaimerY = doc.y + 6;
    doc.save().roundedRect(MARGIN, disclaimerY, CONTENT_WIDTH, 74, 3).fill(CRIMSON_MUTED).restore();
    doc
      .font("Helvetica-Bold")
      .fontSize(7.4)
      .fillColor(CRIMSON)
      .text("IMPORTANT LIMITATIONS", MARGIN + 14, disclaimerY + 12, { characterSpacing: 0.7 });
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(DEEP)
      .text(
        "EvideX supports evidence-based information review. It is not a laboratory test, does not inspect physical packaging, and does not confirm regulatory approval of any product. A reference match is not proof of authenticity and the absence of a match is not proof of falsification. Contact the relevant regulatory authority or a qualified pharmacist before acting on a suspected falsified medicine.",
        MARGIN + 14,
        disclaimerY + 24,
        { width: CONTENT_WIDTH - 28, lineGap: 1.8 }
      );
    doc
      .font("Helvetica")
      .fontSize(7.2)
      .fillColor(GREY)
      .text(options.footerNote, MARGIN + 14, disclaimerY + 60, { width: CONTENT_WIDTH - 28 });
    doc.y = disclaimerY + 92;

    // ── Footers ────────────────────────────────────────────────────────────
    const range = doc.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index += 1) {
      doc.switchToPage(index);
      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(GREY)
        .text(`EvideX · ${detail.reportNumber ?? detail.publicId}`, MARGIN, PAGE_HEIGHT - 42, {
          width: CONTENT_WIDTH / 2,
          lineBreak: false,
        });
      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(GREY)
        .text(`Page ${index + 1} of ${range.count}`, MARGIN + CONTENT_WIDTH / 2, PAGE_HEIGHT - 42, {
          width: CONTENT_WIDTH / 2,
          align: "right",
          lineBreak: false,
        });
    }

    doc.end();
  });
}
