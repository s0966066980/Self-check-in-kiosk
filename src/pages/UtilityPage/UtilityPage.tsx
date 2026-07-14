import type { LucideIcon } from "lucide-react";
import { ArrowLeft, Check } from "lucide-react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { useI18n } from "../../i18n/I18nContext";

export type UtilityItem = {
  id: string;
  label: string;
  description?: string;
  selected?: boolean;
  onSelect?: () => void;
};

type UtilityPageProps = {
  title: string;
  eyebrow: string;
  description: string;
  Icon: LucideIcon;
  items: UtilityItem[];
  onHome: () => void;
};

export function UtilityPage({
  title,
  eyebrow,
  description,
  Icon,
  items,
  onHome,
}: UtilityPageProps) {
  const { messages } = useI18n();

  return (
    <div className="page flow-page utility-page">
      <header className="page-header">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>

      <GlassPanel className="utility-panel" ariaLabel={title}>
        <Icon aria-hidden="true" size={44} strokeWidth={1.7} />
        <ul className="utility-list">
          {items.map((item) => {
            const interactive = typeof item.onSelect === "function";
            return (
              <li key={item.id}>
                {interactive ? (
                  <button
                    type="button"
                    className={`utility-option ${item.selected ? "is-selected" : ""}`}
                    onClick={item.onSelect}
                    aria-pressed={item.selected}
                  >
                    <span className="utility-option-copy">
                      <strong>{item.label}</strong>
                      {item.description ? <span>{item.description}</span> : null}
                    </span>
                    {item.selected ? (
                      <Check aria-hidden="true" size={20} strokeWidth={2.4} />
                    ) : null}
                  </button>
                ) : (
                  <span className="utility-static-item">{item.label}</span>
                )}
              </li>
            );
          })}
        </ul>
      </GlassPanel>

      <button className="secondary-action" type="button" onClick={onHome}>
        <ArrowLeft aria-hidden="true" size={24} />
        {messages.common.backHome}
      </button>
    </div>
  );
}
