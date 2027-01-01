// Libros de Excel sencillos: un .xlsx es un ZIP con archivos XML. Los textos se guardan siempre como
// texto, nunca como fórmula: un nombre como «=HYPERLINK(...)» no hace nada.
import { strToU8, zipSync } from 'fflate';

/** Fecha y hora de Madrid, «2027-01-15» o «2027-01-15T18:30». */
type DateCell = { date: string };
/** De 0 a 1. */
type PercentCell = { percent: number };
type DecimalCell = { decimal: number };
export type Cell = string | number | DateCell | PercentCell | DecimalCell | null;
export type Sheet = { name: string; columns: [title: string, width: number][]; rows: Cell[][] };

// Los caracteres de control no se admiten en XML, ni escapados.
// eslint-disable-next-line no-control-regex
const esc = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';

/** A, B… Z, AA. */
const column = (n: number): string => (n < 26 ? '' : column(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
/** Días desde el 30/12/1899, que es como cuenta Excel. */
const serial = (date: string) => (Date.parse(`${date.length === 10 ? `${date}T00:00` : date}Z`) - Date.UTC(1899, 11, 30)) / 864e5;

// Formatos de celda, por orden, en STYLES.
const HEADER = 1, DAY = 2, MOMENT = 3, PERCENT = 4, DECIMAL = 5;
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}">
<numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy\\ hh:mm"/><numFmt numFmtId="166" formatCode="0.0"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0E2A47"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="9" applyNumberFormat="1"/><xf numFmtId="166" applyNumberFormat="1"/></cellXfs>
</styleSheet>`;

function cellXml(cell: Cell, ref: string, header: boolean): string {
  if (cell === null || cell === '') return '';
  const number = (value: number, style: number) => `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${value}</v></c>`;
  if (typeof cell === 'string') return `<c r="${ref}" t="inlineStr"${header ? ` s="${HEADER}"` : ''}><is><t xml:space="preserve">${esc(cell)}</t></is></c>`;
  if (typeof cell === 'number') return number(cell, 0);
  if ('date' in cell) return number(serial(cell.date), cell.date.length === 10 ? DAY : MOMENT);
  return 'percent' in cell ? number(cell.percent, PERCENT) : number(cell.decimal, DECIMAL);
}

function sheetXml({ columns, rows }: Sheet): string {
  const all: Cell[][] = [columns.map(([title]) => title), ...rows];
  const last = `${column(columns.length - 1)}${all.length}`;
  // La primera fila queda fija y con filtros.
  return `${HEAD}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${columns.map(([, width], i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${all.map((row, y) => `<row r="${y + 1}">${row.map((cell, x) => cellXml(cell, `${column(x)}${y + 1}`, y === 0)).join('')}</row>`).join('\n')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
}

export function workbook(sheets: Sheet[]): Uint8Array {
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
}
