// El escenario del mapa: mueve la cámara sobre la foto, cambia la luz y mantiene los marcadores en su sitio.
// Trabaja directamente sobre los elementos: React no tiene que dibujar en cada fotograma.
import { LIGHTS, type Light } from './daylight';
import { frameBox, type Position } from './scene';
import type { CloseUp, Shots } from './scene-photos';

/** Medida de la foto con escala 1. */
export const WORLD = { width: 1582, height: 988 };
/** Hasta dónde se acerca: más, se vería borrosa. Donde hay foto de cerca se llega más lejos. */
const MAX = { whole: 2.4, close: 3.4 };
const LABEL_HEIGHT = 48;

type View = { s: number; x: number; y: number };
const mid = (low: number, high: number, value: number) => Math.min(high, Math.max(low, value));
const ease = (k: number) => (k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
const phaseOf = (light: Light) => LIGHTS.indexOf(light);

/** Las tres luces de una misma imagen, una encima de otra. Solo se descargan las que hacen falta. */
class Layers {
  private layers = LIGHTS.map(() => { const layer = document.createElement('div'); layer.className = 'layer'; return layer; });
  private shown = LIGHTS.map(() => new Set<string>());
  constructor(parent: HTMLElement) { parent.append(...this.layers); this.paint(0); }
  /** Falso si alguna no ha podido cargarse. */
  async load(phases: number[], shots: Shots): Promise<boolean> {
    const results = await Promise.all(phases.map(async (phase) => {
      const src = shots[LIGHTS[phase]];
      if (this.shown[phase].has(src)) return true;
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.src = src;
      try { await image.decode(); } catch { return false; }
      if (!this.shown[phase].has(src)) { this.shown[phase].add(src); this.layers[phase].append(image); }
      return true;
    }));
    return results.every(Boolean);
  }
  /** 0 es día, 1 atardecer y 2 noche; entre medias, mezcla. */
  paint(phase: number) { this.layers.forEach((layer, i) => { layer.style.opacity = String(i ? mid(0, 1, phase - i + 1) : 1); }); }
  /** Suelta las que ya no se ven, para no llenar la memoria del móvil. */
  keep(phase: number) { this.layers.forEach((layer, i) => { if (i !== phase) { layer.replaceChildren(); this.shown[i].clear(); } }); }
}

type Parts = { root: HTMLElement; world: HTMLElement; photos: HTMLElement; marks: HTMLElement };
type Options = {
  quick: Shots; full: Shots; closeUps: CloseUp[]; light: Light;
  onScale: (scale: number) => void;
  /** Un toque en la foto, sin arrastrar. */
  onTap: () => void;
};

export class Stage {
  private view: View | null = null;
  private target: Position | null = null;
  /** Lo que tapa la ficha por la izquierda y por abajo; `now`, mientras la cámara se mueve. */
  private pad = { left: 0, bottom: 0 };
  private now = { left: 0, bottom: 0 };
  private offset = { x: 0, y: 0 };
  /** La cámara la ha movido la persona: no se recoloca sola. */
  private free = false;
  private flight = 0;
  private fade = 0;
  private phase: number;
  private turn = 0;
  private photos: Layers;
  private near = new Map<CloseUp, { box: HTMLElement; layers: Layers }>();
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private observer: ResizeObserver;
  private listeners = new AbortController();
  private edges: HTMLElement[];

  private parts: Parts;
  private options: Options;

  constructor(parts: Parts, options: Options) {
    this.parts = parts;
    this.options = options;
    const { root, world } = parts;
    this.phase = phaseOf(options.light);
    this.photos = new Layers(parts.photos);
    this.photos.paint(this.phase);
    this.edges = [...world.querySelectorAll<HTMLElement>('.edge')];
    root.classList.add('live');
    root.dataset.light = options.light;
    this.observer = new ResizeObserver(() => { if (this.free) this.place(); else this.jump(this.goal()); });
    this.observer.observe(root);
    this.listen();
    void this.sharpen(0);
  }

  destroy() {
    this.observer.disconnect();
    this.listeners.abort();
    cancelAnimationFrame(this.flight);
    cancelAnimationFrame(this.fade);
    this.turn = -1;
    this.parts.photos.replaceChildren();
    for (const { box } of this.near.values()) box.remove();
    this.parts.root.classList.remove('live');
  }

  // ---- Cámara ----

  private size() {
    const width = this.parts.root.clientWidth, height = this.parts.root.clientHeight;
    return { width, height, freeWidth: width - this.pad.left, freeHeight: height - this.pad.bottom };
  }
  /** La foto entera, con el cielo y las torres. Si sobra hueco, se funde con el fondo. La hoja de estilos hace la misma cuenta antes de que cargue esto. */
  private home(): View {
    const { width, height } = this.size(), tall = width < height;
    const s = Math.max(Math.min(height / WORLD.height, width / (WORLD.width * (tall ? .62 : .8))), width / (WORLD.width * 1.5));
    const spareX = width - WORLD.width * s, spareY = Math.max(0, height - WORLD.height * s);
    const left = tall ? spareX : Math.max(spareX, spareX * .6);
    const top = width <= 900 ? Math.min(spareY, height <= 672 ? 120 : 176) : spareY * .55;
    return { s, x: (width / 2 - left) / (WORLD.width * s), y: (height / 2 - top) / (WORLD.height * s) };
  }
  private closeUp(p: Position | null) {
    return p ? this.options.closeUps.find((c) => p.x >= c.left && p.x <= c.left + c.width && p.y >= c.top && p.y <= c.top + c.height
      && p.frameX >= c.left && p.frameX <= c.left + c.width) ?? null : null;
  }
  private goal(): View {
    if (!this.target) return this.home();
    const { freeWidth, freeHeight } = this.size(), box = frameBox(this.target);
    return this.limit({
      s: Math.min(freeWidth * .94 / (WORLD.width * box.width), freeHeight * .9 / (WORLD.height * box.height)),
      x: box.left + box.width / 2, y: box.top + box.height / 2,
    });
  }
  private limit(v: View): View {
    const { freeWidth, freeHeight } = this.size(), home = this.home();
    const s = mid(home.s, Math.max(home.s, this.closeUp(this.target) ? MAX.close : MAX.whole), v.s);
    const halfX = freeWidth / 2 / (WORLD.width * s), halfY = freeHeight / 2 / (WORLD.height * s);
    if (s <= home.s * 1.001) {
      if (this.target) return { s, x: v.x, y: v.y };
      // En el móvil la foto entera no cabe a lo ancho: se recorre de lado.
      return { s, x: halfX >= .5 ? home.x : mid(halfX, 1 - halfX, v.x), y: home.y };
    }
    return { s, x: halfX > .5 ? home.x : mid(halfX - .04, 1 - halfX, v.x), y: halfY > .5 ? .5 : mid(halfY, 1 - halfY, v.y) };
  }
  private jump(v: View) {
    cancelAnimationFrame(this.flight);
    this.view = { ...v };
    this.now = { ...this.pad };
    this.place();
    this.moving(false);
  }
  /** Se aleja un poco a mitad de camino cuando salta entre pistas lejanas. */
  private fly(v: View, duration?: number) {
    if (!this.parts.root.clientWidth) return;
    if (!this.view || this.calm.matches) return this.jump(v);
    cancelAnimationFrame(this.flight);
    const from = { ...this.view }, pad = { ...this.now };
    const far = Math.hypot(v.x - from.x, v.y - from.y);
    const dip = Math.min(from.s, v.s) / this.home().s > 1.3 ? Math.min(.45, far * 1.1) : 0;
    const total = duration ?? 1100 + far * 1400, started = performance.now();
    const step = (time: number) => {
      const k = mid(0, 1, (time - started) / total), e = ease(k);
      this.view = {
        s: Math.exp(Math.log(from.s) + (Math.log(v.s) - Math.log(from.s)) * e) * (1 - dip * Math.sin(Math.PI * e)),
        x: from.x + (v.x - from.x) * e, y: from.y + (v.y - from.y) * e,
      };
      this.now = { left: pad.left + (this.pad.left - pad.left) * e, bottom: pad.bottom + (this.pad.bottom - pad.bottom) * e };
      this.place();
      if (k < 1) this.flight = requestAnimationFrame(step); else this.moving(false);
    };
    this.moving(true);
    this.flight = requestAnimationFrame(step);
  }
  private moving(yes: boolean) {
    this.parts.world.style.willChange = yes ? 'transform' : '';
    this.parts.root.toggleAttribute('data-moving', yes);
  }

  private place() {
    const { width, height } = this.size();
    if (!width || !height) return;
    if (!this.view) return this.jump(this.goal());
    const { s, x, y } = this.view, w = WORLD.width * s, h = WORLD.height * s;
    const left = (width + this.now.left) / 2 - x * w, top = (height - this.now.bottom) / 2 - y * h;
    this.offset = { x: left, y: top };
    this.parts.world.style.transform = `translate(${left}px, ${top}px) scale(${s})`;
    // Un borde solo se funde con el fondo cuando queda a la vista.
    const gaps = [left, top, width - left - w, height - top - h];
    this.edges.forEach((edge, i) => { edge.style.opacity = String(mid(0, 1, gaps[i] / 12)); });
    for (const mark of this.parts.marks.children as Iterable<HTMLElement>) {
      const markX = left + Number(mark.dataset.x) * w, half = Number(mark.dataset.width) / 2 + 8;
      mark.style.transform = `translate(${markX}px, ${top + Number(mark.dataset.y) * h}px)`;
      // El rótulo no se corta en los bordes mientras se vea su punto.
      const over = markX < 0 || markX > width ? 0 : Math.max(0, half - markX) + Math.min(0, width - half - markX);
      mark.style.setProperty('--shift', `${mid(28 - half, half - 28, over)}px`);
    }
    this.options.onScale(s);
  }
  /** Tras cambiar los marcadores. */
  refresh() { this.place(); }

  /** Lleva la cámara a una instalación, o a la vista general. `pad`: lo que tapará la ficha. */
  go(target: Position | null, pad: { left: number; bottom: number }) {
    this.target = target;
    this.pad = pad;
    this.free = false;
    void this.showCloseUp(target);
    this.fly(this.goal());
  }
  zoom(factor: number, { at, smooth = true }: { at?: [x: number, y: number]; smooth?: boolean } = {}) {
    if (!this.view) return;
    const { width, height } = this.size();
    const center = { x: (width + this.now.left) / 2, y: (height - this.now.bottom) / 2 };
    const [px, py] = at ?? [center.x, center.y], { s, x, y } = this.view;
    const next = this.limit({ s: s * factor, x, y }).s;
    // Lo que hay bajo el puntero se queda bajo el puntero.
    const keep = (point: number, middle: number, size: number) => (point - middle) / size * (1 / s - 1 / next);
    const view = this.limit({ s: next, x: x + keep(px, center.x, WORLD.width), y: y + keep(py, center.y, WORLD.height) });
    this.free = true;
    if (smooth) this.fly(view, 450); else this.jump(view);
  }
  /** En píxeles de pantalla. */
  pan(dx: number, dy: number, smooth = false) {
    if (!this.view) return;
    const { s, x, y } = this.view;
    const view = this.limit({ s, x: x + dx / (WORLD.width * s), y: y + dy / (WORLD.height * s) });
    this.free = true;
    if (smooth) this.fly(view, 250); else this.jump(view);
  }
  reset() { this.free = false; this.fly(this.goal()); }
  /** Al llegar con el teclado a un marcador que no se ve, la cámara lo busca. */
  reveal(x: number, y: number) {
    if (!this.view) return;
    const { width, height } = this.size();
    const px = this.offset.x + x * WORLD.width * this.view.s, py = this.offset.y + y * WORLD.height * this.view.s;
    if (px > 40 && px < width - 40 && py > 120 && py < height - 20) return;
    this.free = true;
    this.fly(this.limit({ s: this.view.s, x, y }), 450);
  }

  private listen() {
    const { root } = this.parts, { signal } = this.listeners;
    const points = new Map<number, [number, number]>();
    let moved = 0, gap = 0, onMark = false;
    const local = (x: number, y: number): [number, number] => { const box = root.getBoundingClientRect(); return [x - box.left, y - box.top]; };
    root.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      // También se arrastra empezando en un rótulo; si no se mueve, es su clic.
      onMark = Boolean((e.target as Element).closest('a, button'));
      points.set(e.pointerId, [e.clientX, e.clientY]);
      moved = points.size > 1 ? 9 : 0;
      gap = 0;
    }, { signal });
    root.addEventListener('pointermove', (e) => {
      const last = points.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      points.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved <= 5) return;
      if (!root.hasPointerCapture(e.pointerId)) root.setPointerCapture(e.pointerId);
      if (points.size === 2) {
        const [a, b] = [...points.values()], size = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (gap) this.zoom(size / gap, { at: local((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), smooth: false });
        gap = size;
      }
      this.pan(-dx / points.size, -dy / points.size);
    }, { signal });
    const end = (e: PointerEvent) => {
      const had = points.delete(e.pointerId);
      gap = 0;
      if (had && !onMark && moved <= 5 && e.type === 'pointerup') this.options.onTap();
    };
    root.addEventListener('pointerup', end, { signal });
    root.addEventListener('pointercancel', end, { signal });
    root.addEventListener('wheel', (e) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 30 : 1;
      this.zoom(Math.exp(-mid(-120, 120, e.deltaY * lines) * (e.ctrlKey ? .008 : .0016)), { at: local(e.clientX, e.clientY), smooth: false });
    }, { signal, passive: false });
    root.addEventListener('keydown', (e) => {
      if (e.target !== root || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = 120;
      const moves: Record<string, () => void> = {
        ArrowLeft: () => this.pan(-step, 0, true), ArrowRight: () => this.pan(step, 0, true), ArrowUp: () => this.pan(0, -step, true), ArrowDown: () => this.pan(0, step, true),
        '+': () => this.zoom(1.4), '-': () => this.zoom(1 / 1.4), 0: () => this.reset(),
      };
      if (!moves[e.key]) return;
      e.preventDefault();
      moves[e.key]();
    }, { signal });
  }

  // ---- Luz ----

  /** Del día a la noche se pasa siempre por el atardecer. Empieza cuando las fotos que necesita están listas. */
  async light(light: Light) {
    const to = phaseOf(light), turn = ++this.turn;
    cancelAnimationFrame(this.fade);
    if (this.phase !== to) {
      const from = this.phase, phases = [0, 1, 2].filter((p) => p >= Math.floor(Math.min(from, to)) && p <= Math.ceil(Math.max(from, to)));
      const close = this.closeUp(this.target);
      for (const [key, { box }] of this.near) if (key !== close) { box.remove(); this.near.delete(key); }
      await Promise.all([this.photos.load(phases, this.options.quick), ...[...this.near].map(([c, { layers }]) => layers.load(phases, c.shots))]);
      if (turn !== this.turn) return;
      if (!this.calm.matches) {
        await new Promise<void>((done) => {
          const total = 2600 * Math.abs(to - from) ** .7, started = performance.now();
          const step = (time: number) => {
            const k = mid(0, 1, (time - started) / total);
            this.paint(from + (to - from) * (1 - Math.cos(Math.PI * k)) / 2);
            if (k < 1) this.fade = requestAnimationFrame(step); else done();
          };
          this.fade = requestAnimationFrame(step);
        });
        if (turn !== this.turn) return;
      }
      this.paint(to);
    }
    this.parts.root.dataset.light = light;
    await this.sharpen(turn);
  }
  private paint(phase: number) {
    this.phase = phase;
    this.photos.paint(phase);
    for (const { layers } of this.near.values()) layers.paint(phase);
  }
  /** Con la luz quieta, la foto completa sustituye a la ligera. */
  private async sharpen(turn: number) {
    const phase = this.phase, all = [this.photos, ...[...this.near.values()].map((n) => n.layers)];
    const light = await this.photos.load([phase], this.options.quick);
    if (turn !== this.turn) return;
    if (light) all.forEach((layers) => layers.keep(phase));
    // Con el ahorro de datos activado, basta la ligera.
    if (!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) await this.photos.load([phase], this.options.full);
    if (turn === this.turn) this.parts.root.dataset.sharp = LIGHTS[phase];
  }
  private async showCloseUp(target: Position | null) {
    const close = this.closeUp(target);
    if (!close || this.near.has(close)) return;
    const box = document.createElement('div');
    box.className = 'close-up';
    const percent = (n: number) => `${n * 100}%`;
    Object.assign(box.style, { left: percent(close.left), top: percent(close.top), width: percent(close.width), height: percent(close.height) });
    if (close.left + close.width >= 1) box.classList.add('to-edge');
    const layers = new Layers(box);
    layers.paint(this.phase);
    this.near.set(close, { box, layers });
    this.parts.photos.after(box);
    const phases = [0, 1, 2].filter((p) => p >= Math.floor(this.phase) && p <= Math.ceil(this.phase));
    if (await layers.load(phases, close.shots)) box.classList.add('ready');
    else if (this.near.get(close)?.box === box) { box.remove(); this.near.delete(close); }
  }
}

// ---- Marcadores juntos ----

export type Spot = { id: string; x: number; y: number; width: number };
/** Une los marcadores cuyos rótulos se pisarían con esa escala. Al acercarse, se separan. */
export function groupSpots<T extends Spot>(spots: T[], scale: number): T[][] {
  const groups: T[][] = [];
  const touch = (a: T, b: T) => Math.abs(a.x - b.x) * WORLD.width * scale < (a.width + b.width) / 2 && Math.abs(a.y - b.y) * WORLD.height * scale < LABEL_HEIGHT;
  for (const spot of spots) {
    const near = groups.filter((g) => g.some((other) => touch(spot, other)));
    const merged = [...near.flat(), spot];
    for (const g of near) groups.splice(groups.indexOf(g), 1);
    groups.push(merged);
  }
  return groups;
}
