import type { ReactNode } from "react";

interface Props {
  title: ReactNode;
  description?: ReactNode;
  /** Right-hand actions (buttons, menus). */
  actions?: ReactNode;
  /** Optional breadcrumb row shown above the title. */
  breadcrumb?: ReactNode;
}

/** Shared page heading for the dashboard, recording, settings and guide pages. */
export function PageHeader({ title, description, actions, breadcrumb }: Props) {
  return (
    <header className="page-header">
      <div>
        {breadcrumb ? (
          <nav className="breadcrumb" aria-label="Breadcrumb">
            {breadcrumb}
          </nav>
        ) : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}
