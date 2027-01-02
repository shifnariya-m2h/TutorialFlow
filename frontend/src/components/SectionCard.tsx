import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

interface Props {
  title: ReactNode;
  icon?: IconName;
  /** Small status chip on the right of the heading, e.g. a StatusBadge. */
  chip?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** White card with an icon, a heading and an optional right-hand status chip. */
export function SectionCard({ title, icon, chip, children, className }: Props) {
  return (
    <section className={className ? `panel section-card ${className}` : "panel section-card"}>
      <header className="section-head">
        {icon ? <Icon name={icon} className="section-icon" /> : null}
        <h2>{title}</h2>
        {chip ? <div className="section-chip">{chip}</div> : null}
      </header>
      {children}
    </section>
  );
}
