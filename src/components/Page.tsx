import type { ReactNode } from "react";

export function Page({
  title,
  lede,
  parts,
  children,
}: {
  title: ReactNode;
  lede?: ReactNode;
  // Links to the sections of a page that holds several: [id, label].
  parts?: [id: string, label: string][];
  children: ReactNode;
}) {
  return (
    <div className="page">
      <h1 className="title">{title}</h1>
      {lede ? <p className="lede">{lede}</p> : null}
      {parts ? (
        <nav className="parts" aria-label="On this page">
          {parts.map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
      ) : null}
      {children}
    </div>
  );
}
