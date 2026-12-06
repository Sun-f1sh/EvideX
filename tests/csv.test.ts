import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "../lib/reports/csv";

describe("CSV export", () => {
  it("neutralises spreadsheet formulas in exported cells", () => {
    const csv = toCsv(
      [{ key: "value", label: "Value" }],
      [
        { value: "=SUM(A1:A2)" },
        { value: "+44 1234" },
        { value: "-2" },
        { value: "@import" },
      ]
    );
    const lines = csv.split("\r\n");
    expect(lines[1]).toBe("'=SUM(A1:A2)");
    expect(lines[2]).toBe("'+44 1234");
    expect(lines[3]).toBe("'-2");
    expect(lines[4]).toBe("'@import");
  });

  it("quotes delimiters, quotes and newlines", () => {
    const csv = toCsv([{ key: "value", label: "Value" }], [{ value: 'A, "B"\nC' }]);
    expect(csv).toContain('"A, ""B""\nC"');
  });

  it("writes a BOM and CRLF rows", () => {
    const csv = toCsv([{ key: "a", label: "A" }], [{ a: "one" }, { a: "two" }]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("A\r\none\r\ntwo\r\n");
  });
});

describe("CSV import parser", () => {
  it("parses quoted fields, embedded commas and CRLF", () => {
    const rows = parseCsv('name,composition\r\n"Chericof, syrup","Codeine, chlorpheniramine"\r\nZincovit,');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual(["Chericof, syrup", "Codeine, chlorpheniramine"]);
    expect(rows[2]).toEqual(["Zincovit", ""]);
  });

  it("handles escaped double quotes", () => {
    const rows = parseCsv('name,note\n"Brand ""X""",ok');
    expect(rows[1][0]).toBe('Brand "X"');
  });

  it("drops blank rows and strips a BOM", () => {
    const rows = parseCsv("\uFEFFname\n\nA\n \n");
    expect(rows).toEqual([["name"], ["A"]]);
  });
});
