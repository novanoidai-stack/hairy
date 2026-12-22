import type { ReactNode } from 'react';

export function Seccion({ id, titulo, clase, children }: { id: string; titulo: string; clase: string; children: ReactNode }) {
  return (
    <section className={`in-seccion ${clase}`} aria-labelledby={id}>
      <h2 className="in-titulo" id={id}>{titulo}</h2>
      {children}
    </section>
  );
}
