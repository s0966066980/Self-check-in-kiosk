import type { ReactNode } from "react";
import type { AccessibilitySettings, FlowStep } from "../../features/check-in/flowTypes";
import { AiAssistantButton } from "./AiAssistantButton";
import {
  AssistantTopBanner,
  type AssistantHudState,
} from "./AssistantTopBanner";
import { ProgressSteps } from "./ProgressSteps";
import { StatusBar } from "./StatusBar";

type KioskShellProps = {
  children: ReactNode;
  activeStep: FlowStep;
  accessibility: AccessibilitySettings;
  liveMessage?: string | null;
  machineId: string;
  onOpenAssistant: () => void;
  assistantSlot?: ReactNode;
  assistantHud?: AssistantHudState;
};

export function KioskShell({
  children,
  activeStep,
  accessibility,
  liveMessage,
  machineId,
  onOpenAssistant,
  assistantSlot,
  assistantHud = { phase: "idle" },
}: KioskShellProps) {
  return (
    <div className="app-background">
      <div
        className="kiosk-screen"
        data-aspect="9:16"
        data-high-contrast={accessibility.highContrast ? "true" : "false"}
        data-large-text={accessibility.largeText ? "true" : "false"}
        data-voice-hints={accessibility.voiceHints ? "true" : "false"}
      >
        <StatusBar machineId={machineId} />
        <main className="screen-content">{children}</main>
        <div className="ai-bar">
          <AiAssistantButton onOpen={onOpenAssistant} />
        </div>
        <ProgressSteps activeStep={activeStep} />
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveMessage ?? ""}
        </div>
        {assistantSlot}
        {/* Above overlay (z-index) so listening / reply HUD stays visible */}
        <AssistantTopBanner state={assistantHud} />
      </div>
    </div>
  );
}
