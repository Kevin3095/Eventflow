'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { checkIn, setAttendance, type CheckIn } from '@/app/panel/eventos/[id]/inscritos/actions';
import { Icon } from '@/components/icon';
import { readEntryCode } from '@/lib/qr';

type Shown = { tone: 'ok' | 'warning' | 'error'; title: string; text: string; /** Se puede deshacer. */ id?: string; name?: string };

const OFFLINE: Shown = { tone: 'error', title: 'Sin conexión', text: 'No se ha guardado. Vuelve a escanear cuando tengas internet.' };
const UNKNOWN: Shown = { tone: 'warning', title: 'QR no reconocido', text: 'No es de EventFlow o ya no vale. Búscala por nombre.' };

/** Qué ha pasado, en palabras. Solo «ok» cambia algo. */
function describe({ result, id, name, time, otherEvent, message }: CheckIn): Shown {
  switch (result) {
    case 'ok': return { tone: 'ok', title: name!, text: `Ha venido, ${time}`, id: id!, name: name! };
    case 'already': return { tone: 'warning', title: 'Ya estaba marcada', text: time ? `${name} llegó a las ${time}.` : `${name} ya consta como que ha venido.` };
    case 'other': return { tone: 'warning', title: 'Es de otra actividad', text: otherEvent ? `Este QR es de «${otherEvent}».` : 'Este QR no es para esta actividad.' };
    case 'waiting': return { tone: 'warning', title: 'Está en la lista de espera', text: `${name} no tiene plaza confirmada.` };
    case 'cancelled': return { tone: 'warning', title: 'Plaza cancelada', text: `${name} ya no tiene plaza.` };
    case 'unknown': return UNKNOWN;
    default: return { tone: 'error', title: 'No se ha guardado', text: message ?? 'Inténtalo de nuevo.' };
  }
}

/** Sin conexión, la acción no llega al servidor y falla la propia llamada. */
const attempt = async <T,>(call: () => Promise<T>) => { try { return await call(); } catch { return null; } };

function Outcome({ shown, pending, onUndo }: { shown: Shown; pending: boolean; onUndo: () => void }) {
  return (
    <div className={`outcome ${shown.tone}`}>
      <Icon name={shown.tone === 'ok' ? 'check' : 'alert'} />
      <div><b>{shown.title}</b><p>{shown.text}</p></div>
      {shown.id && <button className="button secondary" type="button" disabled={pending} onClick={onUndo}><Icon name="undo" />Deshacer</button>}
    </div>
  );
}

function useCheckIn(eventId: string, initial: { attended: number; people: number }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [count, setCount] = useState(initial);
  const [pending, startTransition] = useTransition();
  const scan = async (code: string) => {
    const answer = await attempt(() => checkIn(eventId, code));
    if (answer?.people != null) setCount({ attended: answer.attended!, people: answer.people });
    setShown(answer ? describe(answer) : OFFLINE);
    return answer?.result === 'ok';
  };
  const undo = () => startTransition(async () => {
    const { id, name } = shown!;
    const answer = await attempt(() => setAttendance(id!, 'pending'));
    if (!answer || answer.message) return setShown(answer ? { tone: 'error', title: 'No se ha guardado', text: answer.message! } : OFFLINE);
    setCount((c) => ({ ...c, attended: Math.max(c.attended - 1, 0) }));
    setShown({ tone: 'warning', title: 'Deshecho', text: `${name} vuelve a estar sin marcar.` });
  });
  return { shown, setShown, count, scan, undo, pending };
}

/** Tras leer el QR con la cámara normal del móvil. */
export function EntryButton({ eventId, code, done }: { eventId: string; code: string; /** Ya constaba que ha venido. */ done: boolean }) {
  const { shown, scan, undo, pending } = useCheckIn(eventId, { attended: 0, people: 0 });
  const [saving, startTransition] = useTransition();
  return (
    <>
      <div aria-live="polite">{shown && <Outcome shown={shown} pending={pending} onUndo={undo} />}</div>
      {!done && !shown?.id && <button className="button" type="button" disabled={saving || pending} onClick={() => startTransition(async () => { await scan(code); })}>Marcar que ha venido</button>}
    </>
  );
}

type Camera = 'starting' | 'on' | 'insecure' | 'denied' | 'none';
const CAMERA: Record<Exclude<Camera, 'on'>, { title: string; text: string }> = {
  starting: { title: 'Abriendo la cámara…', text: 'Si tu móvil pregunta, permite usarla.' },
  insecure: { title: 'Usa la cámara normal del móvil', text: 'Este escáner necesita una dirección segura (https), que llegará al publicar EventFlow. Mientras tanto, abre la cámara del móvil, apunta al QR y toca el enlace que aparece. Hazlo desde el navegador en el que has entrado en el panel.' },
  denied: { title: 'No hay permiso para usar la cámara', text: 'Permítela en los ajustes del navegador y recarga la página, o busca a la persona por su nombre.' },
  none: { title: 'No se ha encontrado ninguna cámara', text: 'Abre esta página en un móvil o busca a la persona por su nombre.' },
};

type Reader = (video: HTMLVideoElement) => Promise<string | null>;
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new(options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

/** El lector del propio navegador si lo tiene. Si no, uno que se descarga solo entonces. */
async function createReader(): Promise<Reader> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch((): string[] => [])).includes('qr_code')) {
    const detector = new Native({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const { default: read } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return async (video) => {
    // Más grande no se lee mejor y calienta el móvil.
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return read(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

/** El mismo QR no se vuelve a leer hasta que lleva este tiempo fuera de la imagen. */
const AWAY = 2500;

export function QrScanner({ eventId, eventName, attended, people }: { eventId: string; eventName: string; attended: number; people: number }) {
  const { shown, setShown, count, scan, undo, pending } = useCheckIn(eventId, { attended, people });
  const [camera, setCamera] = useState<Camera>('starting');
  const video = useRef<HTMLVideoElement>(null);
  const handle = useRef<(text: string) => Promise<void>>(async () => {});
  const list = `/panel/eventos/${eventId}/inscritos`;

  useEffect(() => {
    handle.current = async (text) => {
      const code = readEntryCode(text);
      if (!code) setShown(UNKNOWN);
      const ok = code ? await scan(code) : false;
      navigator.vibrate?.(ok ? 80 : [60, 60, 60]);
    };
  });

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return setCamera(window.isSecureContext ? 'none' : 'insecure');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const element = video.current!;
        element.srcObject = stream;
        await element.play();
        const read = await createReader();
        if (stopped) return;
        setCamera('on');
        let last = '', seen = 0;
        const look = async () => {
          const text = element.readyState >= 2 ? await read(element).catch(() => null) : null;
          if (stopped) return;
          if (text && (text !== last || Date.now() - seen > AWAY)) await handle.current(text);
          if (text) { last = text; seen = Date.now(); }
          if (!stopped) timer = setTimeout(look, 150);
        };
        void look();
      } catch (error) {
        if (stopped) return;
        setCamera((error as Error).name === 'NotAllowedError' ? 'denied' : 'none');
      }
    }
    void start();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  const left = Math.max(count.people - count.attended, 0);
  return (
    <div className="scanner">
      <header>
        <div><h1>Escanear QR</h1><p>{eventName}</p></div>
        <Link className="button ghost" href={list}>Terminar</Link>
      </header>
      <div className={`scanner-view ${camera}`}>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video ref={video} muted playsInline aria-label="Imagen de la cámara" />
        {camera === 'on' ? <i aria-hidden="true" /> : <div role="status"><b>{CAMERA[camera].title}</b><p>{CAMERA[camera].text}</p></div>}
      </div>
      <div className="scanner-body">
        <div aria-live="assertive">
          {shown ? <Outcome shown={shown} pending={pending} onUndo={undo} /> : camera === 'on' && <p className="hint">Apunta al QR de cada persona. Se marca solo.</p>}
        </div>
        <p className="scanner-count"><b>{count.attended} de {count.people} han venido</b><span>{left === 1 ? 'Queda 1' : `Quedan ${left}`}</span></p>
        <Link className="button secondary" href={`${list}#buscar`}><Icon name="search" />Buscar por nombre</Link>
      </div>
    </div>
  );
}
