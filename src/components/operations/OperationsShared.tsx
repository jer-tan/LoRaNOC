import type { ReactNode } from "react";

export function OperationsHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">FCRI field operations</div><h1 className="page-title">{title}</h1><p className="page-description">{description}</p></div>{children}</div>;
}

export function OperationsSummary({ items }: { items: { label: string; value: ReactNode }[] }) {
  return <section className="stats-strip panel ops-summary" aria-label="Summary">{items.map((item) => <div className="metric" key={item.label}><div className="metric-label">{item.label}</div><div className="metric-value mono">{item.value}</div></div>)}</section>;
}

export function OperationsEmpty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty-state"><div><div className="empty-title">{title}</div><div className="empty-copy">{children}</div></div></div>;
}

export function OperationsErrorMessage({ error }: { error: string }) {
  return error ? <p className="form-error ops-notice" role="alert">{error}</p> : null;
}

export function OperationsPager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="ops-pager"><span className="section-meta">{total.toLocaleString()} result{total === 1 ? "" : "s"} · Page {page} of {pages}</span><button className="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button className="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div>;
}
