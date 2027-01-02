import { describe, it, expect } from "vitest";
import { xlsxFiles } from "./xlsx";
import { bomToCsv, bomToXlsx, buildBom } from "./bom";
import { addElement, addSet, updateElement } from "./edit";
import { newModel } from "./factory";
import type { Library } from "./types";

/** What Excel reads: [type, value] of every cell, row by row. */
const cells = (files: Record<string, string>) =>
  [...files["xl/worksheets/sheet1.xml"].matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) =>
    [...row.matchAll(/<c r="([A-Z]\d+)" s="\d"(?: t="(\w+)")?>(?:<is><t xml:space="preserve">|<v>)(.*?)</gs)].map(([, at, type, value]) => [at, type ?? "number", value]));

describe("the Excel file", () => {
  it("text stays text, also what looks like a date or a number; numbers are numbers", () => {
    const rows = cells(xlsxFiles("S", [{ head: "A", width: 9 }, { head: "B", width: 9 }], [["1-12", 3], ["00123", 1], ["6E10", 0], ["=1+1", 2]]));
    expect(rows[0]).toEqual([["A1", "inlineStr", "A"], ["B1", "inlineStr", "B"]]);
    expect(rows.slice(1).map((r) => r.map(([, type, value]) => `${type} ${value}`))).toEqual([
      ["inlineStr 1-12", "number 3"], ["inlineStr 00123", "number 1"], ["inlineStr 6E10", "number 0"], ["inlineStr =1+1", "number 2"],
    ]);
  });

  it("special characters don't break the file", () => {
    const [, [cell]] = cells(xlsxFiles("S", [{ head: "A", width: 9 }], [['ตู้ <A> & "B"\u000b\nline 2\ud800']]));
    expect(cell[2]).toBe("ตู้ &lt;A&gt; &amp; &quot;B&quot;\nline 2");
  });

  it("the parts list has the same rows in both files", () => {
    const lib: Library = {
      term: { lib_key: "term", source: "rect", name: "TERMINAL", band: 4, width_mm: 5.2, height_mm: 50, model: "00123" },
      psu: { lib_key: "psu", source: "rect", name: "PSU", description: 'PSU 24V, "5 A"', manufacturer: "MEANWELL", band: 1, width_mm: 40, height_mm: 90 },
    };
    const psu = addElement(newModel("T"), "psu", lib);
    const m = addSet(updateElement(psu.model, psu.id, { tag: "PS01" }), "term", 12, { tag_start: "1" }).model;
    const bom = buildBom(m, lib);
    expect(bomToCsv(bom)).toBe('Item No,Description,Manufacturer,Model,Qty\r\nPS01,"PSU 24V, ""5 A""",MEANWELL,-,1\r\n1-12,TERMINAL,-,00123,12\r\nWIRE DUCT,"WIRE DUCT 60X60 MM, 2 M",-,-,2\r\n');
    expect(cells(bomToXlsx(bom)).map((r) => r.map((c) => c[2]))).toEqual([
      ["Item No", "Description", "Manufacturer", "Model", "Qty"],
      ["PS01", "PSU 24V, &quot;5 A&quot;", "MEANWELL", "-", "1"],
      ["1-12", "TERMINAL", "-", "00123", "12"],
      ["WIRE DUCT", "WIRE DUCT 60X60 MM, 2 M", "-", "-", "2"],
    ]);
  });
});
