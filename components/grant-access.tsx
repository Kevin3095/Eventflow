'use client';

import { useEffect, useRef, useState } from 'react';
import { grantAccess } from '@/app/panel/personas/actions';
import { AccessForm } from '@/components/access-form';
import { AccessLink } from '@/components/access-link';

export function GrantAccess({ centers }: { centers: { id: string; name: string; active: boolean }[] }) {
  const [created, setCreated] = useState<{ name: string; token: string; mailed?: boolean } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (created) title.current?.focus(); }, [created]);

  return (
    <section className="side" id="dar-acceso" aria-labelledby="titulo-acceso">
      <div className="side-head form">
        <div>
          <h2 id="titulo-acceso" ref={title} tabIndex={-1}>{created ? 'Acceso creado' : 'Dar acceso'}</h2>
          {created && <p>{created.name}</p>}
        </div>
      </div>
      {created ? (
        <div className="side-body">
          <AccessLink token={created.token} mailed={created.mailed} />
          <button className="text-button" type="button" onClick={() => setCreated(null)}>Dar acceso a otra persona</button>
        </div>
      ) : (
        <AccessForm centers={centers} save={grantAccess}
          onSaved={({ token, mailed }, data) => { if (token) setCreated({ name: String(data.get('fullName')).trim(), token, mailed }); }} />
      )}
    </section>
  );
}
