import { Icon } from '@/components/icon';

/** Nota de 1 a 5. Se distingue también por el relleno, y un lector de pantalla la lee como número. */
export function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" role="img" aria-label={rating === 1 ? '1 estrella de 5' : `${rating} estrellas de 5`}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= rating ? 'on' : undefined}><Icon name="star" /></span>)}
    </span>
  );
}
