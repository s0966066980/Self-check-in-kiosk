import { Accessibility, Languages } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { AiAssistantPanel } from "../components/kiosk/AiAssistantPanel";
import type { AssistantHudState } from "../components/kiosk/AssistantTopBanner";
import { KioskShell } from "../components/kiosk/KioskShell";
import type { AssistantCommand } from "../features/assistant/types";
import { speakText } from "../features/assistant/speech";
import { createInitialState } from "../features/check-in/createInitialState";
import { checkInReducer } from "../features/check-in/flowReducer";
import type {
  AccessibilitySettings,
  CheckInState,
  KioskPage,
} from "../features/check-in/flowTypes";
import { useIdleTimeout } from "../features/check-in/hooks/useIdleTimeout";
import { useOnlineStatus } from "../features/check-in/hooks/useOnlineStatus";
import { defaultCheckInDependencies } from "../features/check-in/services/defaults";
import { toFlowError } from "../features/check-in/services/errors";
import type {
  CheckInDependencies,
  DocumentScanInput,
  RealtimeScanResult,
} from "../features/check-in/services/types";
import { getMessages, SUPPORTED_LOCALES, toHtmlLang } from "../i18n";
import { I18nProvider, useI18n } from "../i18n/I18nContext";
import type { Locale } from "../i18n/types";
import { CompletePage } from "../pages/CompletePage/CompletePage";
import { ConfirmCheckInPage } from "../pages/ConfirmCheckInPage/ConfirmCheckInPage";
import { HelpPage } from "../pages/HelpPage/HelpPage";
import { ReviewIdentityPage } from "../pages/ReviewIdentityPage/ReviewIdentityPage";
import { ScanDocumentPage } from "../pages/ScanDocumentPage/ScanDocumentPage";
import { UtilityPage } from "../pages/UtilityPage/UtilityPage";
import { WelcomePage } from "../pages/WelcomePage/WelcomePage";

const ASSISTANT_REPLY_DISPLAY_MS = 5_000;

export type AppProps = {
  dependencies?: Partial<CheckInDependencies>;
};

function mergeDependencies(
  overrides?: Partial<CheckInDependencies>,
): CheckInDependencies {
  const kioskConfig = {
    ...defaultCheckInDependencies.kioskConfig,
    ...overrides?.kioskConfig,
  };

  return {
    ...defaultCheckInDependencies,
    ...overrides,
    kioskConfig,
    preferencesStorage:
      overrides?.preferencesStorage ??
      defaultCheckInDependencies.preferencesStorage,
    auditLog: overrides?.auditLog ?? defaultCheckInDependencies.auditLog,
    assistantService:
      overrides?.assistantService ??
      defaultCheckInDependencies.assistantService,
  };
}

export function App({ dependencies }: AppProps = {}) {
  const deps = mergeDependencies(dependencies);
  const [state, dispatch] = useReducer(
    checkInReducer,
    undefined,
    () => createInitialState(deps.preferencesStorage),
  );
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [dataIncorrectCount, setDataIncorrectCount] = useState(0);
  const isOnline = useOnlineStatus();
  const scanRequestId = useRef(0);
  const scanAbortController = useRef<AbortController | null>(null);
  const submitRequestId = useRef(0);
  const sessionLogged = useRef(false);

  const goHome = useCallback(() => {
    scanAbortController.current?.abort();
    scanAbortController.current = null;
    deps.auditLog.append("BACK_HOME", { page: state.page });
    dispatch({ type: "BACK_HOME" });
    setDataIncorrectCount(0);
    setAssistantOpen(false);
  }, [deps.auditLog, state.page]);

  useIdleTimeout({
    enabled: state.page !== "welcome",
    timeoutMs: deps.idleTimeoutMs,
    onIdle: goHome,
  });

  useEffect(() => {
    document.documentElement.lang = toHtmlLang(state.locale);
  }, [state.locale]);

  // Root font-size scales rem-based UI when large-text mode is on.
  useEffect(() => {
    const root = document.documentElement;
    if (state.accessibility.largeText) {
      root.dataset.largeText = "true";
    } else {
      delete root.dataset.largeText;
    }
    return () => {
      delete root.dataset.largeText;
    };
  }, [state.accessibility.largeText]);

  useEffect(() => {
    deps.preferencesStorage.save({
      locale: state.locale,
      accessibility: state.accessibility,
    });
  }, [deps.preferencesStorage, state.accessibility, state.locale]);

  useEffect(() => {
    if (sessionLogged.current) {
      return;
    }
    sessionLogged.current = true;
    deps.auditLog.append("SESSION_START", { page: "welcome" });
  }, [deps.auditLog]);

  const handleScan = useCallback(async (input: DocumentScanInput) => {
    const messages = getMessages(state.locale);

    if (!isOnline) {
      deps.auditLog.append("SCAN_FAILED", {
        page: "scan",
        errorCode: "OFFLINE",
      });
      dispatch({
        type: "SCAN_FAILED",
        errorCode: "OFFLINE",
        errorMessage: messages.errors.OFFLINE,
      });
      return;
    }

    const requestId = ++scanRequestId.current;
    scanAbortController.current?.abort();
    const controller = new AbortController();
    scanAbortController.current = controller;
    deps.auditLog.append("SCAN_STARTED", { page: "scan" });
    dispatch({ type: "SCAN_STARTED" });

    try {
      const scannedIdentity = await deps.scanner.scan({
        ...input,
        signal: controller.signal,
      });
      if (requestId !== scanRequestId.current) {
        return;
      }
      const identity = scannedIdentity;
      deps.auditLog.append("SCAN_SUCCEEDED", {
        page: "scan",
        meta: { documentType: identity.documentType },
      });
      dispatch({ type: "SCAN_COMPLETED", identity });
    } catch (error) {
      if (requestId !== scanRequestId.current) {
        return;
      }
      const flowError = toFlowError(
        error,
        "SCAN_FAILED",
        messages.errors.SCAN_FAILED,
      );
      deps.auditLog.append("SCAN_FAILED", {
        page: "scan",
        errorCode: flowError.code,
      });
      dispatch({
        type: "SCAN_FAILED",
        errorCode: flowError.code,
        errorMessage: messages.errors[flowError.code] ?? flowError.message,
      });
    } finally {
      if (scanAbortController.current === controller) {
        scanAbortController.current = null;
      }
    }
  }, [deps.auditLog, deps.scanner, isOnline, state.locale]);

  const handleRealtimeScan = useCallback(async (
    input: DocumentScanInput,
  ): Promise<RealtimeScanResult> => {
    const messages = getMessages(state.locale);
    if (!isOnline) {
      return { status: "retry", message: messages.errors.OFFLINE };
    }

    const requestId = ++scanRequestId.current;
    scanAbortController.current?.abort();
    const controller = new AbortController();
    scanAbortController.current = controller;

    try {
      const identity = await deps.scanner.scan({
        ...input,
        signal: controller.signal,
      });
      if (requestId !== scanRequestId.current) {
        return { status: "retry", message: messages.scan.autoDetecting };
      }
      deps.auditLog.append("SCAN_SUCCEEDED", {
        page: "scan",
        meta: { documentType: identity.documentType, mode: "realtime" },
      });
      dispatch({ type: "SCAN_COMPLETED", identity });
      return { status: "detected" };
    } catch (error) {
      const flowError = toFlowError(
        error,
        "SCAN_FAILED",
        messages.errors.SCAN_FAILED,
      );
      return {
        status: "retry",
        message: messages.errors[flowError.code] ?? flowError.message,
      };
    } finally {
      if (scanAbortController.current === controller) {
        scanAbortController.current = null;
      }
    }
  }, [deps.auditLog, deps.scanner, isOnline, state.locale]);

  const handleSubmit = useCallback(async () => {
    const messages = getMessages(state.locale);

    if (!state.identity) {
      return;
    }

    if (!isOnline) {
      deps.auditLog.append("SUBMIT_FAILED", {
        page: "confirm",
        errorCode: "OFFLINE",
      });
      dispatch({
        type: "SUBMIT_FAILED",
        errorCode: "OFFLINE",
        errorMessage: messages.errors.OFFLINE,
      });
      return;
    }

    const requestId = ++submitRequestId.current;
    deps.auditLog.append("SUBMIT_STARTED", { page: "confirm" });
    dispatch({ type: "SUBMIT_STARTED" });

    try {
      const result = await deps.checkInService.submit(state.identity);
      if (requestId !== submitRequestId.current) {
        return;
      }
      deps.auditLog.append("CHECK_IN_COMPLETED", {
        page: "complete",
        meta: { confirmationCode: result.confirmationCode },
      });
      dispatch({
        type: "COMPLETE_CHECK_IN",
        confirmationCode: result.confirmationCode,
      });
    } catch (error) {
      if (requestId !== submitRequestId.current) {
        return;
      }
      const flowError = toFlowError(
        error,
        "SUBMIT_FAILED",
        messages.errors.SUBMIT_FAILED,
      );
      deps.auditLog.append("SUBMIT_FAILED", {
        page: "confirm",
        errorCode: flowError.code,
      });
      dispatch({
        type: "SUBMIT_FAILED",
        errorCode: flowError.code,
        errorMessage: messages.errors[flowError.code] ?? flowError.message,
      });
    }
  }, [deps.auditLog, deps.checkInService, isOnline, state.identity, state.locale]);

  const openPage = useCallback(
    (page: Extract<KioskPage, "language" | "help" | "accessibility">) => {
      if (page === "language") dispatch({ type: "OPEN_LANGUAGE" });
      if (page === "help") dispatch({ type: "OPEN_HELP" });
      if (page === "accessibility") dispatch({ type: "OPEN_ACCESSIBILITY" });
    },
    [],
  );

  const handleAssistantCommand = useCallback(
    (command: AssistantCommand, reply?: string) => {
      deps.auditLog.append("AI_COMMAND", {
        page: state.page,
        meta: { command, hasReply: Boolean(reply) },
      });

      switch (command) {
        case "start":
          deps.auditLog.append("CHECK_IN_STARTED", { page: "scan" });
          dispatch({ type: "START_CHECK_IN" });
          setAssistantOpen(false);
          break;
        case "home":
          goHome();
          break;
        case "language":
          openPage("language");
          setAssistantOpen(false);
          break;
        case "help":
          openPage("help");
          setAssistantOpen(false);
          break;
        case "accessibility":
          openPage("accessibility");
          setAssistantOpen(false);
          break;
        case "scan":
          if (state.page !== "scan") {
            deps.auditLog.append("CHECK_IN_STARTED", { page: "scan" });
            dispatch({ type: "START_CHECK_IN" });
          }
          setAssistantOpen(false);
          break;
        case "confirm":
          if (state.page === "review" && state.identity) {
            deps.auditLog.append("IDENTITY_CONFIRMED", { page: "confirm" });
            dispatch({ type: "CONFIRM_IDENTITY" });
          }
          setAssistantOpen(false);
          break;
        case "submit":
          if (state.page === "confirm") {
            void handleSubmit();
          }
          setAssistantOpen(false);
          break;
        default:
          break;
      }
    },
    [
      deps.auditLog,
      goHome,
      handleSubmit,
      openPage,
      state.identity,
      state.page,
    ],
  );

  return (
    <I18nProvider locale={state.locale}>
      <AppContent
        assistantOpen={assistantOpen}
        assistantService={deps.assistantService}
        completeCountdownSeconds={deps.completeCountdownSeconds}
        goHome={goHome}
        handleAssistantCommand={handleAssistantCommand}
        handleScan={handleScan}
        handleRealtimeScan={handleRealtimeScan}
        handleSubmit={handleSubmit}
        isOnline={isOnline}
        kioskConfig={deps.kioskConfig}
        onCloseAssistant={() => setAssistantOpen(false)}
        onOpenAssistant={() => {
          deps.auditLog.append("AI_ASSISTANT_OPENED", { page: state.page });
          setAssistantOpen(true);
        }}
        onOpenPage={openPage}
        onStart={() => {
          deps.auditLog.append("CHECK_IN_STARTED", { page: "scan" });
          dispatch({ type: "START_CHECK_IN" });
        }}
        onRescan={() => {
          deps.auditLog.append("RESCAN", { page: "scan" });
          dispatch({ type: "RESCAN" });
        }}
        onDataIncorrect={() => {
          setDataIncorrectCount((count) => count + 1);
          deps.auditLog.append("RESCAN", {
            page: "scan",
            meta: { reason: "data_incorrect" },
          });
          dispatch({ type: "RESCAN" });
        }}
        dataIncorrectCount={dataIncorrectCount}
        onConfirmIdentity={() => {
          deps.auditLog.append("IDENTITY_CONFIRMED", { page: "confirm" });
          dispatch({ type: "CONFIRM_IDENTITY" });
        }}
        onUpdateIdentity={(identity) => {
          deps.auditLog.append("IDENTITY_EDITED", {
            page: "review",
            meta: { documentType: identity.documentType },
          });
          dispatch({ type: "UPDATE_IDENTITY", identity });
        }}
        onHelpTopic={(topicId) => {
          deps.auditLog.append("HELP_TOPIC_OPENED", {
            page: state.page,
            meta: { topicId },
          });
        }}
        onStaffAssist={() => {
          deps.auditLog.append("STAFF_ASSIST_REQUESTED", { page: state.page });
        }}
        setAccessibility={(patch) => {
          deps.auditLog.append("ACCESSIBILITY_CHANGED", {
            page: state.page,
            meta: patch,
          });
          dispatch({ type: "SET_ACCESSIBILITY", patch });
        }}
        setLocale={(locale) => {
          deps.auditLog.append("LOCALE_CHANGED", {
            page: state.page,
            meta: { locale },
          });
          dispatch({ type: "SET_LOCALE", locale });
        }}
        state={state}
      />
    </I18nProvider>
  );
}

type AppContentProps = {
  state: CheckInState;
  isOnline: boolean;
  goHome: () => void;
  handleScan: (input: DocumentScanInput) => Promise<void>;
  handleRealtimeScan: (input: DocumentScanInput) => Promise<RealtimeScanResult>;
  handleSubmit: () => Promise<void>;
  handleAssistantCommand: (command: AssistantCommand, reply?: string) => void;
  completeCountdownSeconds: number;
  kioskConfig: CheckInDependencies["kioskConfig"];
  assistantService: CheckInDependencies["assistantService"];
  assistantOpen: boolean;
  onOpenAssistant: () => void;
  onCloseAssistant: () => void;
  onOpenPage: (
    page: Extract<KioskPage, "language" | "help" | "accessibility">,
  ) => void;
  setLocale: (locale: Locale) => void;
  setAccessibility: (patch: Partial<AccessibilitySettings>) => void;
  onStart: () => void;
  onRescan: () => void;
  onDataIncorrect: () => void;
  dataIncorrectCount: number;
  onConfirmIdentity: () => void;
  onUpdateIdentity: (identity: NonNullable<CheckInState["identity"]>) => void;
  onHelpTopic: (topicId: string) => void;
  onStaffAssist: () => void;
};

function AppContent({
  state,
  isOnline,
  goHome,
  handleScan,
  handleRealtimeScan,
  handleSubmit,
  handleAssistantCommand,
  completeCountdownSeconds,
  kioskConfig,
  assistantService,
  assistantOpen,
  onOpenAssistant,
  onCloseAssistant,
  onOpenPage,
  setLocale,
  setAccessibility,
  onStart,
  onRescan,
  onDataIncorrect,
  dataIncorrectCount,
  onConfirmIdentity,
  onUpdateIdentity,
  onHelpTopic,
  onStaffAssist,
}: AppContentProps) {
  const { messages } = useI18n();
  const [assistantHud, setAssistantHud] = useState<AssistantHudState>({
    phase: "idle",
  });
  const replyClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleAssistantHudChange = useCallback((next: AssistantHudState) => {
    if (replyClearTimerRef.current) {
      clearTimeout(replyClearTimerRef.current);
      replyClearTimerRef.current = null;
    }

    setAssistantHud(next);

    if (next.phase === "reply") {
      replyClearTimerRef.current = setTimeout(() => {
        setAssistantHud({ phase: "idle" });
        replyClearTimerRef.current = null;
      }, ASSISTANT_REPLY_DISPLAY_MS);
    }
  }, []);

  // Hard-reset top listening banner whenever the assistant is closed.
  useEffect(() => {
    if (!assistantOpen) {
      if (replyClearTimerRef.current) {
        clearTimeout(replyClearTimerRef.current);
        replyClearTimerRef.current = null;
      }
      setAssistantHud({ phase: "idle" });
    }
  }, [assistantOpen]);

  useEffect(() => {
    return () => {
      if (replyClearTimerRef.current) {
        clearTimeout(replyClearTimerRef.current);
      }
    };
  }, []);

  const resolvedErrorMessage = useMemo(() => {
    if (state.errorCode) {
      return messages.errors[state.errorCode];
    }
    return state.errorMessage;
  }, [messages.errors, state.errorCode, state.errorMessage]);

  const pageVoiceHint = useMemo(() => {
    switch (state.page) {
      case "scan":
        return `${messages.scan.title}. ${messages.scan.description}. ${messages.scan.waitingHint}`;
      case "review":
        return `${messages.review.title}. ${messages.review.description}`;
      case "confirm":
        return `${messages.confirm.title}. ${messages.confirm.description}`;
      case "complete":
        return `${messages.complete.title}. ${messages.complete.codePrefix} ${state.confirmationCode ?? ""}`;
      case "language":
        return `${messages.language.title}. ${messages.language.description}`;
      case "help":
        return `${messages.help.title}. ${messages.help.description}`;
      case "accessibility":
        return `${messages.accessibility.title}. ${messages.accessibility.description}. ${messages.accessibility.voiceHints}: ${messages.accessibility.enabled}`;
      case "welcome":
      default:
        return `${messages.welcome.title}. ${messages.welcome.subtitle}`;
    }
  }, [messages, state.confirmationCode, state.page]);

  const liveMessage = useMemo(() => {
    if (!state.accessibility.voiceHints) {
      return null;
    }
    if (!isOnline) {
      return `${messages.common.offline}. ${messages.common.offlineHint}`;
    }
    if (state.scanStatus === "scanning") {
      return messages.scan.scanningHint;
    }
    if (state.scanStatus === "error" && resolvedErrorMessage) {
      return resolvedErrorMessage;
    }
    if (state.submitStatus === "submitting") {
      return messages.confirm.submittingHint;
    }
    if (state.submitStatus === "error" && resolvedErrorMessage) {
      return resolvedErrorMessage;
    }
    return pageVoiceHint;
  }, [
    isOnline,
    messages.common.offline,
    messages.common.offlineHint,
    messages.confirm.submittingHint,
    messages.scan.scanningHint,
    pageVoiceHint,
    resolvedErrorMessage,
    state.accessibility.voiceHints,
    state.scanStatus,
    state.submitStatus,
  ]);

  useEffect(() => {
    if (!state.accessibility.voiceHints || !liveMessage) {
      return;
    }
    speakText(liveMessage, state.locale);
  }, [liveMessage, state.accessibility.voiceHints, state.locale]);

  const announceVoiceHint = useCallback((message: string) => {
    if (state.accessibility.voiceHints) {
      speakText(message, state.locale);
    }
  }, [state.accessibility.voiceHints, state.locale]);

  const helpText = useMemo(() => {
    switch (state.page) {
      case "scan":
        return `${messages.scan.title}. ${messages.scan.description}`;
      case "review":
        return `${messages.review.title}. ${messages.review.description}`;
      case "confirm":
        return `${messages.confirm.title}. ${messages.confirm.description}`;
      case "complete":
        return messages.complete.title;
      default:
        return `${messages.welcome.title}. ${messages.welcome.subtitle}. ${messages.assistant.description}`;
    }
  }, [messages, state.page]);


  let page;
  switch (state.page) {
    case "scan":
      page = (
        <ScanDocumentPage
          errorMessage={resolvedErrorMessage}
          isOnline={isOnline}
          onCancel={goHome}
          onScan={(input) => {
            void handleScan(input);
          }}
          onDetectFrame={handleRealtimeScan}
          onVoiceHint={announceVoiceHint}
          scanStatus={state.scanStatus}
        />
      );
      break;
    case "review":
      page = (
        <ReviewIdentityPage
          dataIncorrectCount={dataIncorrectCount}
          identity={state.identity}
          onConfirm={onConfirmIdentity}
          onDataIncorrect={onDataIncorrect}
          onHome={goHome}
          onRescan={onRescan}
          onStaffAssist={onStaffAssist}
          onUpdateIdentity={onUpdateIdentity}
          onVoiceHint={announceVoiceHint}
        />
      );
      break;
    case "confirm":
      page = (
        <ConfirmCheckInPage
          channelCode={kioskConfig.channelCode}
          errorMessage={resolvedErrorMessage}
          identity={state.identity}
          isOnline={isOnline}
          onComplete={() => {
            void handleSubmit();
          }}
          onRescan={onRescan}
          submitStatus={state.submitStatus}
        />
      );
      break;
    case "complete":
      page = (
        <CompletePage
          confirmationCode={state.confirmationCode}
          countdownSeconds={completeCountdownSeconds}
          onHome={goHome}
        />
      );
      break;
    case "language":
      page = (
        <UtilityPage
          Icon={Languages}
          description={messages.language.description}
          eyebrow={messages.language.eyebrow}
          items={SUPPORTED_LOCALES.map((locale) => ({
            id: locale,
            label: messages.locales[locale],
            selected: state.locale === locale,
            onSelect: () => setLocale(locale),
          }))}
          onHome={goHome}
          title={messages.language.title}
        />
      );
      break;
    case "help":
      page = (
        <HelpPage
          onHome={goHome}
          onOpenTopic={onHelpTopic}
          onStaffAssist={onStaffAssist}
          onVoiceHint={announceVoiceHint}
        />
      );
      break;
    case "accessibility":
      page = (
        <UtilityPage
          Icon={Accessibility}
          description={messages.accessibility.description}
          eyebrow={messages.accessibility.eyebrow}
          items={[
            {
              id: "highContrast",
              label: messages.accessibility.highContrast,
              description: state.accessibility.highContrast
                ? messages.accessibility.enabled
                : messages.accessibility.disabled,
              selected: state.accessibility.highContrast,
              onSelect: () => {
                const enabled = !state.accessibility.highContrast;
                announceVoiceHint(
                  `${messages.accessibility.highContrast}. ${enabled ? messages.accessibility.enabled : messages.accessibility.disabled}`,
                );
                setAccessibility({
                  highContrast: enabled,
                });
              },
            },
            {
              id: "largeText",
              label: messages.accessibility.largeText,
              description: state.accessibility.largeText
                ? messages.accessibility.enabled
                : messages.accessibility.disabled,
              selected: state.accessibility.largeText,
              onSelect: () => {
                const enabled = !state.accessibility.largeText;
                announceVoiceHint(
                  `${messages.accessibility.largeText}. ${enabled ? messages.accessibility.enabled : messages.accessibility.disabled}`,
                );
                setAccessibility({
                  largeText: enabled,
                });
              },
            },
            {
              id: "voiceHints",
              label: messages.accessibility.voiceHints,
              description: state.accessibility.voiceHints
                ? messages.accessibility.enabled
                : messages.accessibility.disabled,
              selected: state.accessibility.voiceHints,
              onSelect: () => {
                if (state.accessibility.voiceHints) {
                  announceVoiceHint(
                    `${messages.accessibility.voiceHints}. ${messages.accessibility.disabled}`,
                  );
                }
                setAccessibility({
                  voiceHints: !state.accessibility.voiceHints,
                });
              },
            },
          ]}
          onHome={goHome}
          title={messages.accessibility.title}
        />
      );
      break;
    case "welcome":
    default:
      page = (
        <WelcomePage
          onAccessibility={() => onOpenPage("accessibility")}
          onHelp={() => onOpenPage("help")}
          onLanguage={() => onOpenPage("language")}
          onStart={onStart}
        />
      );
  }

  return (
    <KioskShell
      accessibility={state.accessibility}
      activeStep={state.activeStep}
      assistantHud={assistantHud}
      assistantSlot={
        <AiAssistantPanel
          assistantService={assistantService}
          helpText={helpText}
          onClose={onCloseAssistant}
          onCommand={handleAssistantCommand}
          onHudChange={handleAssistantHudChange}
          open={assistantOpen}
          page={state.page}
        />
      }
      liveMessage={liveMessage}
      machineId={kioskConfig.machineId}
      onOpenAssistant={onOpenAssistant}
    >
      {page}
    </KioskShell>
  );
}
