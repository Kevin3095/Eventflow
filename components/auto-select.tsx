'use client';

/** Una lista que recarga la página al elegir. Sin JavaScript aparece un botón. */
export function AutoSelect({ label, name, value, options, hidden = {} }: {
  label: string; name: string; value: string; options: { id: string; name: string }[]; hidden?: Record<string, string>;
}) {
  return (
    <form className="auto-select">
      {Object.entries(hidden).map(([key, v]) => <input key={key} type="hidden" name={key} value={v} />)}
      <div className="field">
        <label htmlFor={`auto-${name}`}>{label}</label>
        <select id={`auto-${name}`} name={name} key={value} defaultValue={value} onChange={(e) => e.currentTarget.form!.requestSubmit()}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>
      <noscript><button className="button secondary">Ver</button></noscript>
    </form>
  );
}
