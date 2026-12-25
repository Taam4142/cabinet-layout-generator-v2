/**
 * A small Excel file: one sheet, bold column names. In a CSV Excel guesses what a cell is, so the tags
 * "1-12" become 01-Dec and the model "00123" becomes 123. Here every cell says it: text stays text.
 *
 * Pure: gives the files inside the ZIP, by name. `downloadBomXlsx` packs them.
 */
import { esc } from "./xml";

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const DOC_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** The styles of a cell, by their place in `cellXfs`. */
const NUMBER = 0, HEAD = 1, TEXT = 2;
const style = (font: number, format: number, align = "") =>
  `<xf numFmtId="${format}" fontId="${font}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="top"${align}/></xf>`;
const STYLES = `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>`
  + '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  // 49 = the format "Text": a cell stays text when somebody types in it
  + `<cellXfs count="3">${style(0, 0)}${style(1, 0)}${style(0, 49, ' wrapText="1"')}</cellXfs></styleSheet>`;

export interface Column {
  head: string;
  /** in characters, as Excel counts */
  width: number;
}

/** At most 26 columns (A to Z). */
export function xlsxFiles(sheet: string, columns: Column[], rows: (string | number)[][]): Record<string, string> {
  const cell = (v: string | number, row: number, col: number, style: number) => {
    const at = `r="${String.fromCharCode(65 + col)}${row}" s="${style}"`;
    return typeof v === "number" ? `<c ${at}><v>${v}</v></c>`
      : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const line = (cells: string[], row: number) => `<row r="${row}">${cells.join("")}</row>`;
  const data = [
    line(columns.map((c, i) => cell(c.head, 1, i, HEAD)), 1),
    ...rows.map((r, n) => line(r.map((v, i) => cell(v, n + 2, i, typeof v === "number" ? NUMBER : TEXT)), n + 2)),
  ];
  return {
    "[Content_Types].xml": `${XML}<Types xmlns="${PACKAGE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${XML}<workbook xmlns="${MAIN}" xmlns:r="${DOC_REL}"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOC_REL}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `<Relationship Id="rId2" Type="${DOC_REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": XML + STYLES,
    "xl/worksheets/sheet1.xml": `${XML}<worksheet xmlns="${MAIN}">`
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      + `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols>`
      + `<sheetData>${data.join("")}</sheetData></worksheet>`,
  };
}
