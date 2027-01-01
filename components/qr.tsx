import { qrCells, qrPath } from '@/lib/qr';

export function Qr({ text, label, className = 'qr' }: { text: string; label: string; className?: string }) {
  const cells = qrCells(text);
  return (
    <svg className={className} role="img" aria-label={label} viewBox={`0 0 ${cells.length} ${cells.length}`} shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />
      <path d={qrPath(cells)} fill="#0e2a47" />
    </svg>
  );
}
