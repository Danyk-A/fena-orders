import type { ReactNode } from 'react';

/** Page heading with optional description and an aside (e.g. a filter) on the right. */
export function PageIntro({ title, children, aside }: { title: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <div className={aside ? 'page-intro page-intro--row' : 'page-intro'}>
      <h1>{title}</h1>
      {children && <p className="muted">{children}</p>}
      {aside}
    </div>
  );
}
