import { BadgeCheck, Check, ChevronRight, Hand, IdCard, UserRound } from "lucide-react";
import { Fragment } from "react";
import type { FlowStep } from "../../features/check-in/flowTypes";
import { useI18n } from "../../i18n/I18nContext";

const stepMeta: Array<{
  id: FlowStep;
  Icon: typeof Hand;
}> = [
  { id: "welcome", Icon: Hand },
  { id: "scan", Icon: IdCard },
  { id: "review", Icon: UserRound },
  { id: "complete", Icon: BadgeCheck },
];

type ProgressStepsProps = {
  activeStep: FlowStep;
};

export function ProgressSteps({ activeStep }: ProgressStepsProps) {
  const { messages } = useI18n();
  const activeIndex = stepMeta.findIndex((step) => step.id === activeStep);

  return (
    <nav className="progress-panel" aria-label={messages.common.checkInFlow}>
      {stepMeta.map(({ id, Icon }, index) => {
        const isActive = index === activeIndex;
        const isDone = index < activeIndex;
        const label = messages.steps[id];
        return (
          <Fragment key={id}>
            <div
              className={`progress-step ${isActive ? "is-active" : ""} ${
                isDone ? "is-done" : ""
              }`}
              aria-current={isActive ? "step" : undefined}
            >
              <span className="step-number">
                {isDone ? <Check size={14} /> : index + 1}
              </span>
              <Icon aria-hidden="true" className="step-icon" size={22} strokeWidth={2.1} />
              <span className="step-label">{label}</span>
            </div>
            {index < stepMeta.length - 1 ? (
              <ChevronRight
                aria-hidden="true"
                className="progress-arrow"
                size={18}
                strokeWidth={3}
              />
            ) : null}
          </Fragment>
        );
      })}
    </nav>
  );
}
