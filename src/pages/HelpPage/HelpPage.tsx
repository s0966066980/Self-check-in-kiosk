import { BellRing, CheckCircle2, LifeBuoy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { UtilityPage } from "../UtilityPage/UtilityPage";
import { useI18n } from "../../i18n/I18nContext";
import type { HelpTopic } from "../../i18n/types";

type HelpPageProps = {
  onHome: () => void;
  onStaffAssist?: () => void;
  onOpenTopic?: (topicId: string) => void;
  onVoiceHint?: (message: string) => void;
};

type ModalState =
  | { kind: "solution"; topic: HelpTopic }
  | { kind: "staff" }
  | null;

const STAFF_AUTO_CLOSE_MS = 2_000;

export function HelpPage({
  onHome,
  onStaffAssist,
  onOpenTopic,
  onVoiceHint,
}: HelpPageProps) {
  const { messages } = useI18n();
  const help = messages.help;
  const [modal, setModal] = useState<ModalState>(null);

  useEffect(() => {
    if (modal?.kind !== "staff") {
      return;
    }
    const timer = window.setTimeout(() => {
      setModal(null);
    }, STAFF_AUTO_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [modal]);

  const openTopic = (topic: HelpTopic) => {
    onOpenTopic?.(topic.id);
    if (topic.callStaff) {
      onStaffAssist?.();
      onVoiceHint?.(
        `${help.staffNotifiedTitle}. ${help.staffNotifiedBody}. ${help.staffNotifiedHint}`,
      );
      setModal({ kind: "staff" });
      return;
    }
    onVoiceHint?.(`${topic.label}. ${topic.solution}`);
    setModal({ kind: "solution", topic });
  };

  return (
    <>
      <UtilityPage
        Icon={LifeBuoy}
        description={help.description}
        eyebrow={help.eyebrow}
        items={help.topics.map((topic) => ({
          id: topic.id,
          label: topic.label,
          onSelect: () => openTopic(topic),
        }))}
        onHome={onHome}
        title={help.title}
      />

      {modal ? (
        <div
          className="help-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
        >
          <div className="help-modal-panel">
            {modal.kind === "solution" ? (
              <>
                <header className="help-modal-header">
                  <div>
                    <p className="eyebrow">{help.solutionEyebrow}</p>
                    <h2 id="help-modal-title">{modal.topic.label}</h2>
                  </div>
                  <button
                    type="button"
                    className="assistant-close"
                    onClick={() => setModal(null)}
                    aria-label={messages.common.close}
                  >
                    <X size={22} />
                  </button>
                </header>
                <p className="help-modal-body">{modal.topic.solution}</p>
                <button
                  type="button"
                  className="primary-action help-modal-action"
                  onClick={() => setModal(null)}
                >
                  <span>{help.close}</span>
                </button>
              </>
            ) : (
              <div className="help-modal-staff">
                <span className="help-modal-staff-icon" aria-hidden="true">
                  <BellRing size={36} strokeWidth={1.8} />
                  <CheckCircle2 className="help-modal-staff-check" size={22} />
                </span>
                <h2 id="help-modal-title">{help.staffNotifiedTitle}</h2>
                <p className="help-modal-body">{help.staffNotifiedBody}</p>
                <p className="help-modal-countdown" aria-live="polite">
                  {help.staffNotifiedHint}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
