'use client';

import { useEffect, useState } from 'react';
import { checkPlace } from '@/app/panel/actions';
import { Icon } from '@/components/icon';
import { checkLink } from '@/lib/maps';

type Result = { error: string } | { target: string | null };

/** Dice en qué aplicaciones se podrá abrir «Cómo llegar» y deja comprobar el destino. */
export function PlaceCheck({ place, saved }: { place: string; saved?: { mapPlace: string; mapTarget: string } }) {
  const value = place.trim();
  const known = value === saved?.mapPlace;
  const [checked, setChecked] = useState<{ value: string; result: Result }>();
  useEffect(() => {
    if (!value || known) return;
    let current = true;
    // Espera a que se termine de escribir.
    const timer = setTimeout(async () => {
      const result = await checkPlace(value).catch(() => null);
      if (current && result) setChecked({ value, result });
    }, 700);
    return () => { current = false; clearTimeout(timer); };
  }, [value, known]);

  const result: Result | null = known ? { target: saved!.mapTarget || null } : checked?.value === value ? checked.result : null;
  return (
    <div aria-live="polite">
      {value && result && ('error' in result ? <p className="place-check bad">{result.error}</p> : result.target ? (
        <p className="place-check"><Icon name="check" /><span>Se podrá abrir en Google Maps, Apple Maps y Waze.{' '}
          <a href={checkLink(result.target)} target="_blank" rel="noreferrer">Probar</a></span></p>
      ) : (
        <p className="place-check bad">Solo se podrá abrir en Google Maps: el enlace no dice el punto exacto. Si escribes la dirección, servirá en todas.</p>
      ))}
    </div>
  );
}
