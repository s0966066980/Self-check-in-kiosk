import type { ReactNode } from "react";

type GlassPanelProps = {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
};

export function GlassPanel({ children, className = "", ariaLabel }: GlassPanelProps) {
  return (
    <section className={`glass-panel ${className}`} aria-label={ariaLabel}>
      {children}
    </section>
  );
}
