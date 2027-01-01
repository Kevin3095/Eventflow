// Documentos PDF: el informe, la lista para imprimir y el cartel. Se hacen aquí mismo, con las letras de la web.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { readFont, type FontName } from './pdf-fonts';
import { qrCells } from './qr';

const hex = (color: string) => rgb(...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number]);
const NAVY = hex('#0e2a47'), TURQUOISE = hex('#22c9bf'), TEAL = hex('#0b6f6a'), MUTED = hex('#4d6073'), LINE = hex('#d5dfe5'), WHITE = hex('#ffffff'), SOFT = hex('#17395c');
/** Un A4, en puntos. */
const W = 595.28, H = 841.89, M = 38;

/** Letras de otros idiomas que no están en esta tipografía y tampoco son una letra con tilde. */
const SIMILAR: Record<string, string> = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', ı: 'i', Ħ: 'H', ħ: 'h', '→': '-', '\u2011': '-', '\u00a0': ' ', '\u202f': ' ' };

type Style = { font?: FontName; size?: number; color?: RGB };
type Cell = { text: string; under?: string; bold?: boolean; muted?: boolean; /** Casilla para marcar a mano. */ tick?: boolean };
type Column = { title: string; width: number; right?: boolean };

class Sheet {
  page!: PDFPage;
  /** Distancia desde arriba hasta donde se ha escrito. */
  y = 0;
  readonly doc: PDFDocument;
  readonly fonts: Record<FontName, PDFFont>;
  private known: Record<FontName, Set<number>>;
  private constructor(doc: PDFDocument, fonts: Record<FontName, PDFFont>) {
    this.doc = doc;
    this.fonts = fonts;
    this.known = { text: new Set(fonts.text.getCharacterSet()), bold: new Set(fonts.bold.getCharacterSet()), title: new Set(fonts.title.getCharacterSet()) };
  }

  static async open(title: string) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle(title, { showInWindowTitleBar: true });
    doc.setLanguage('es');
    doc.setCreator('EventFlow');
    doc.setProducer('EventFlow');
    const [text, bold, big] = await Promise.all((['text', 'bold', 'title'] as const).map(async (name) => // Sin ligaduras: «fi» dejaría un hueco en algunos lectores.
      doc.embedFont(await readFont(name), { features: { liga: false } })));
    return new Sheet(doc, { text, bold, title: big });
  }

  add() { this.page = this.doc.addPage([W, H]); this.y = 0; }

  /** Lo que no se puede dibujar se cambia por lo más parecido: sin esto, un nombre raro impediría crear el documento. */
  clean(text: string, font: FontName) {
    const has = (c: string) => this.known[font].has(c.codePointAt(0)!);
    return [...text.replace(/\s+/g, ' ')].map((c) => {
      if (has(c)) return c;
      const base = SIMILAR[c] ?? c.normalize('NFD').replace(/\p{M}/gu, '');
      return [...base].every(has) ? base : /\p{L}|\p{N}/u.test(c) ? '?' : '';
    }).join('');
  }
  width(text: string, font: FontName, size: number) { return this.fonts[font].widthOfTextAtSize(text, size); }

  /** Parte el texto en renglones; una palabra que no cabe sola se corta. Lo que pase de `max` renglones termina en «…». */
  wrap(raw: string, width: number, font: FontName, size: number, max = Infinity): string[] {
    const rows: string[] = [''];
    for (const word of this.clean(raw, font).split(' ')) {
      const next = rows.at(-1) ? `${rows.at(-1)} ${word}` : word;
      if (this.width(next, font, size) <= width) { rows[rows.length - 1] = next; continue; }
      if (rows.at(-1)) rows.push('');
      for (const c of word) {
        if (rows.at(-1) && this.width(rows.at(-1) + c, font, size) > width) rows.push('');
        rows[rows.length - 1] += c;
      }
    }
    if (rows.length <= max) return rows;
    let last = rows[max - 1];
    while (last && this.width(`${last}…`, font, size) > width) last = last.slice(0, -1);
    return [...rows.slice(0, max - 1), `${last.trimEnd()}…`];
  }

  /** `y` es el borde de arriba del renglón. */
  write(raw: string, x: number, y: number, { font = 'text', size = 10.5, color = NAVY }: Style = {}, right = false) {
    const text = this.clean(raw, font);
    this.page.drawText(text, { x: right ? x - this.width(text, font, size) : x, y: H - y - size * 0.95, size, font: this.fonts[font], color });
  }
  box(x: number, y: number, width: number, height: number, color: RGB) {
    this.page.drawRectangle({ x, y: H - y - height, width, height, color });
  }
  rule(y: number, x = M, width = W - 2 * M) { this.box(x, y, width, 0.75, LINE); }

  qr(text: string, x: number, y: number, size: number) {
    const cells = qrCells(text);
    const unit = size / cells.length;
    this.box(x, y, size, size, WHITE);
    // Cada fila en tramos: sin rayas blancas entre cuadros y con menos piezas.
    cells.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (!row[i]) continue;
        const from = i;
        while (row[i + 1]) i++;
        this.box(x + from * unit, y + j * unit, (i - from + 1) * unit, unit + 0.15, NAVY);
      }
    });
  }

  /** Cabecera de color en la primera hoja. */
  banner(title: string, lines: string[]) {
    this.add();
    const rows = this.wrap(title, W - 2 * M - 80, 'title', 32, 2);
    const height = 34 + rows.length * 32 + lines.length * 15;
    this.box(0, 0, W, height, NAVY);
    rows.forEach((row, i) => this.write(row, M, 18 + i * 32, { font: 'title', size: 32, color: WHITE }));
    lines.forEach((line, i) => this.write(this.wrap(line, W - 2 * M - 70, 'text', 10.5, 1)[0], M, 24 + rows.length * 32 + i * 15, { color: WHITE }));
    this.write('EventFlow', W - M, height - 26, { font: 'bold', color: WHITE }, true);
    this.y = height + 22;
  }
  heading(text: string) {
    if (this.y > H - 150) this.next();
    this.write(text, M, this.y, { font: 'bold', size: 13 });
    this.y += 24;
  }
  next() { this.add(); this.y = 42; }

  /** Si no cabe, sigue en otra hoja y repite los títulos. */
  table(columns: Column[], rows: Cell[][], { empty = '' } = {}) {
    const all = columns.reduce((sum, c) => sum + c.width, 0);
    const widths = columns.map((c) => (c.width / all) * (W - 2 * M));
    const lefts = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const head = () => {
      columns.forEach((c, i) => this.write(c.title, c.right ? lefts[i] + widths[i] - 4 : lefts[i] + 4, this.y, { font: 'bold', size: 9, color: MUTED }, c.right));
      this.y += 16;
      this.rule(this.y);
    };
    head();
    if (!rows.length && empty) { this.write(empty, M + 4, this.y + 9); this.y += 28; }
    for (const row of rows) {
      const parts = row.map((cell, i) => ({
        ...cell, rows: this.wrap(cell.text, widths[i] - 8, cell.bold ? 'bold' : 'text', 10.5, 2),
        below: cell.under ? this.wrap(cell.under, widths[i] - 8, 'text', 9, 1) : [],
      }));
      const height = 14 + Math.max(...parts.map((p) => p.rows.length * 13 + p.below.length * 12));
      if (this.y + height > H - 52) { this.next(); head(); }
      parts.forEach((p, i) => {
        const x = columns[i].right ? lefts[i] + widths[i] - 4 : lefts[i] + 4;
        p.rows.forEach((text, j) => this.write(text, x, this.y + 7 + j * 13, { font: p.bold ? 'bold' : 'text', color: p.muted ? MUTED : NAVY }, columns[i].right));
        if (p.tick) this.page.drawRectangle({ x, y: H - this.y - 20, width: 13, height: 13, borderColor: NAVY, borderWidth: 1 });
        p.below.forEach((text) => this.write(text, x, this.y + 7 + p.rows.length * 13, { size: 9, color: MUTED }, columns[i].right));
      });
      this.y += height;
      this.rule(this.y);
    }
    this.y += 24;
  }

  /** Pie en todas las hojas, cuando ya se sabe cuántas son. */
  async finish(note: string) {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      this.page = page;
      this.write(note, M, H - 32, { size: 9, color: MUTED });
      this.write(`Página ${i + 1} de ${pages.length}`, W - M, H - 32, { size: 9, color: MUTED }, true);
    });
    return this.doc.save();
  }
}

export type ReportDocument = {
  title: string; period: string; place: string; note: string;
  numbers: { label: string; value: string; under?: string }[];
  chart: { title: string; data: { label: string; value: number }[] };
  tables: { title: string; columns: Column[]; rows: Cell[][] }[];
};

export async function reportPdf(r: ReportDocument): Promise<Uint8Array> {
  const s = await Sheet.open(`${r.title}. ${r.period}`);
  s.banner(r.title, [`${r.period} · ${r.place}`]);

  const gap = 10, across = 3, width = (W - 2 * M - gap * (across - 1)) / across, height = 62;
  r.numbers.forEach((n, i) => {
    const x = M + (i % across) * (width + gap), y = s.y + Math.floor(i / across) * (height + gap);
    s.page.drawRectangle({ x, y: H - y - height, width, height, borderColor: LINE, borderWidth: 0.75, color: WHITE });
    s.write(n.label, x + 12, y + 9, { color: MUTED });
    s.write(n.value, x + 12, y + 24, { font: 'title', size: 28 });
    if (n.under) s.write(n.under, x + width - 12, y + 38, { size: 9, color: MUTED }, true);
  });
  s.y += Math.ceil(r.numbers.length / across) * (height + gap) + 14;

  if (r.chart.data.length) {
    s.heading(r.chart.title);
    const tall = 110, top = s.y + 16, slot = (W - 2 * M) / r.chart.data.length, bar = Math.min(36, slot * 0.6);
    const max = Math.max(1, ...r.chart.data.map((d) => d.value));
    r.chart.data.forEach((d, i) => {
      const middle = M + slot * (i + 0.5), size = (d.value / max) * tall;
      const center = (text: string, y: number, style: Style) => s.write(text, middle - s.width(text, style.font ?? 'text', style.size ?? 10.5) / 2, y, style);
      s.box(middle - bar / 2, top + tall - size, bar, size, TEAL);
      center(String(d.value), top + tall - size - 15, { font: 'bold' });
      center(d.label, top + tall + 6, { size: 9.5 });
    });
    s.rule(top + tall);
    s.y = top + tall + 38;
  }
  for (const t of r.tables) {
    s.heading(t.title);
    s.table(t.columns, t.rows);
  }
  return s.finish(r.note);
}

/** Lista para marcar a mano. Sin correos: se queda encima de una mesa. */
export async function rollPdf(event: { name: string; when: string; place: string; note: string }, people: { name: string; center: string; mark: string }[]): Promise<Uint8Array> {
  const s = await Sheet.open(`Lista de ${event.name}`);
  s.banner(event.name, [event.when, event.place]);
  s.heading(people.length === 1 ? '1 persona con plaza' : `${people.length} personas con plaza`);
  s.table([{ title: '', width: 5, right: true }, { title: 'Nombre', width: 42 }, { title: 'Centro de trabajo', width: 33 }, { title: 'Ha venido', width: 20 }],
    people.map((p, i) => [{ text: String(i + 1), muted: true }, { text: p.name, bold: true }, { text: p.center }, { text: p.mark, tick: !p.mark }]), { empty: 'Todavía no se ha apuntado nadie.' });
  return s.finish(event.note);
}

/** Justificante de asistencia, con el nombre con el que se apuntó. */
export async function certificatePdf(a: { fullName: string; name: string; startsAt: Date; endsAt: Date; location: string; centerName: string }): Promise<Uint8Array> {
  const s = await Sheet.open(`Justificante de asistencia: ${a.name}`);
  s.add();
  const left = 42, inner = W - 84, half = (inner - 24) / 2;
  s.box(0, 0, W, 82, NAVY);
  s.write('EventFlow', left, 29, { font: 'title', size: 26, color: WHITE });
  s.write('Justificante de', left, 132, { font: 'title', size: 54 });
  s.write('asistencia', left, 183, { font: 'title', size: 54 });
  let y = 262;
  for (const row of s.wrap(a.fullName, inner, 'bold', 17)) { s.write(row, left, y, { font: 'bold', size: 17 }); y += 23; }
  for (const row of s.wrap(`asistió a la actividad «${a.name}».`, inner, 'text', 17)) { s.write(row, left, y, { size: 17 }); y += 23; }
  y += 22;
  const day = (date: Date) => { const text = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' }).replace(',', ''); return text.charAt(0).toUpperCase() + text.slice(1); };
  const time = (date: Date) => date.toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Madrid' });
  const facts = [['Fecha', day(a.startsAt) === day(a.endsAt) ? day(a.startsAt) : `Del ${day(a.startsAt).toLowerCase()} al ${day(a.endsAt).toLowerCase()}`],
    ['Horario', `De ${time(a.startsAt)} a ${time(a.endsAt)}`], ['Lugar', a.location], ['Centro organizador', a.centerName]];
  for (let i = 0; i < facts.length; i += 2) {
    const pair = facts.slice(i, i + 2).map(([label, text]) => ({ label, rows: s.wrap(text, half, 'bold', 14) }));
    pair.forEach(({ label, rows }, j) => {
      const x = left + j * (half + 24);
      s.box(x, y, half, 1.5, NAVY);
      s.write(label, x, y + 12, { size: 14, color: MUTED });
      rows.forEach((row, k) => s.write(row, x, y + 33 + k * 18, { font: 'bold', size: 14 }));
    });
    y += 52 + Math.max(...pair.map((p) => p.rows.length)) * 18;
  }
  const note = `Hecho el ${new Date().toLocaleDateString('es-ES', { dateStyle: 'long', timeZone: 'Europe/Madrid' })} con la lista de asistencia de la organización. No acredita una relación laboral ni horas trabajadas.`;
  s.wrap(note, inner, 'text', 12).forEach((row, i) => s.write(row, left, H - 72 + i * 17, { size: 12, color: MUTED }));
  return s.doc.save();
}

/** Cartel de una hoja. `photo`: JPEG de 1200 × 630. */
export async function posterPdf(event: { name: string; when: string; place: string; spots: string; until: string; url: string }, photo: Uint8Array | null): Promise<Uint8Array> {
  const s = await Sheet.open(event.name);
  s.add();
  const band = W * 630 / 1200;
  if (photo) s.page.drawImage(await s.doc.embedJpg(photo), { x: 0, y: H - band, width: W, height: band });
  else {
    // Sin foto: las líneas de una pista, como en las tarjetas de la web.
    s.box(0, 0, W, band, NAVY);
    const line = { borderColor: SOFT, borderWidth: 5 };
    s.page.drawRectangle({ x: 28, y: H - band + 28, width: W - 56, height: band - 56, ...line });
    s.page.drawLine({ start: { x: W / 2, y: H - band + 28 }, end: { x: W / 2, y: H - 28 }, color: SOFT, thickness: 5 });
    s.page.drawEllipse({ x: W / 2, y: H - band / 2, xScale: 52, yScale: 52, ...line });
    for (const x of [28, W - 28 - 100]) s.page.drawRectangle({ x, y: H - band / 2 - 72, width: 100, height: 144, ...line });
  }
  const inner = W - 84, size = [78, 64, 52, 42, 34].find((z) => s.wrap(event.name, inner, 'title', z).length <= 2) ?? 30;
  let y = band + 28;
  for (const row of s.wrap(event.name, inner, 'title', size, 4)) { s.write(row, 42, y, { font: 'title', size }); y += size * 0.95; }
  y += size * 0.15 + 12;
  for (const [text, font] of [[event.when, 'bold'], [event.place, 'text'], [event.spots, 'text']] as const) {
    for (const row of s.wrap(text, inner, font, 19, 2)) { s.write(row, 42, y, { font, size: 19 }); y += 25; }
  }
  const box = 182, top = H - box - 34, qr = 146;
  s.page.drawSvgPath(rounded(W - 84, box, 16), { x: 42, y: H - top, color: TURQUOISE });
  s.qr(event.url, 60, top + 18, qr);
  const x = 60 + qr + 22, room = W - 42 - 18 - x;
  let t = top + 26;
  for (const row of s.wrap('Escanéalo y apúntate', room, 'title', 40)) { s.write(row, x, t, { font: 'title', size: 40 }); t += 38; }
  t += 14;
  for (const row of s.wrap(event.until, room, 'text', 15, 2)) { s.write(row, x, t, { size: 15 }); t += 19; }
  return s.doc.save();
}
const rounded = (w: number, h: number, r: number) =>
  `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
