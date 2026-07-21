import type { FlowErrorCode, FlowStep } from "../features/check-in/flowTypes";

export type Locale = "zh-Hant" | "en" | "ja";

export type HelpTopic = {
  id: string;
  label: string;
  /** Solution shown in the popup (ignored when callStaff is true). */
  solution: string;
  /** When true, show staff-notified modal that auto-closes. */
  callStaff?: boolean;
};

export type Messages = {
  localeName: string;
  common: {
    backHome: string;
    systemStatus: string;
    checkInFlow: string;
    aiAssistant: string;
    aiAssistantUnavailable: string;
    offline: string;
    offlineHint: string;
    machineId: string;
    close: string;
  };
  welcome: {
    title: string;
    subtitle: string;
    start: string;
    language: string;
    help: string;
    accessibility: string;
  };
  steps: Record<FlowStep, string>;
  scan: {
    eyebrow: string;
    title: string;
    description: string;
    waiting: string;
    waitingHint: string;
    scanning: string;
    scanningHint: string;
    failed: string;
    scan: string;
    scanningAction: string;
    retry: string;
    cancel: string;
    documentTypeLabel: string;
    idCard: string;
    passport: string;
    uploadLabel: string;
    uploadHint: string;
    replaceImage: string;
    selectedFile: string;
    startScan: string;
    preparing: string;
    preparingHint: string;
    placementTitle: string;
    placementDescription: string;
    idPlacementDescription: string;
    passportPlacementDescription: string;
    placementSurface: string;
    placementInstruction: string;
    idPlacementInstruction: string;
    passportPlacementInstruction: string;
    confirmPlacement: string;
    closePlacement: string;
    chooseCaptureMethod: string;
    uploadMethod: string;
    uploadMethodHint: string;
    cameraMethod: string;
    cameraMethodHint: string;
    cameraOpening: string;
    cameraReady: string;
    cameraHint: string;
    cameraPreviewLabel: string;
    cameraSecureContextRequired: string;
    cameraUnavailable: string;
    cameraPermissionDenied: string;
    cameraNotReady: string;
    capturePhoto: string;
    retryCamera: string;
    backToMethods: string;
    autoDetecting: string;
    autoDetectingHint: string;
    autoAnalyzing: string;
    autoAnalyzingHint: string;
    autoDetected: string;
    autoDetectedHint: string;
  };
  review: {
    eyebrow: string;
    title: string;
    description: string;
    missing: string;
    confirm: string;
    rescan: string;
    dataIncorrect: string;
    edit: string;
    editDescription: string;
    saveChanges: string;
    cancelEdit: string;
    requiredField: string;
    changesSaved: string;
    placementTitle: string;
    placementSubtitle: string;
    placementSteps: {
      flat: string;
      light: string;
      still: string;
    };
    needHelpEyebrow: string;
    needHelpTitle: string;
    needHelpBody: string;
    notifyStaff: string;
    tryRescanAgain: string;
    staffNotifiedTitle: string;
    staffNotifiedBody: string;
    staffNotifiedHint: string;
    verificationNeedsReview: string;
    confidenceValid: string;
    confidenceNeedsReview: string;
    notApplicable: string;
    fields: {
      fullName: string;
      documentType: string;
      documentNumber: string;
      nationality: string;
      birthDate: string;
      expiresAt: string;
      issuedAt: string;
      issueType: string;
      issuePlace: string;
    };
    documentTypes: {
      passport: string;
      idCard: string;
    };
  };
  confirm: {
    eyebrow: string;
    title: string;
    description: string;
    missing: string;
    summaryLabel: string;
    channel: (channelCode: string) => string;
    channelHint: string;
    timeSynced: string;
    submit: string;
    submitting: string;
    submittingHint: string;
    retry: string;
    failed: string;
    rescan: string;
  };
  complete: {
    eyebrow: string;
    title: string;
    codePrefix: string;
    countdown: (seconds: number) => string;
    backHome: string;
    panelLabel: string;
  };
  language: {
    eyebrow: string;
    title: string;
    description: string;
  };
  help: {
    eyebrow: string;
    title: string;
    description: string;
    topics: HelpTopic[];
    solutionEyebrow: string;
    close: string;
    staffNotifiedTitle: string;
    staffNotifiedBody: string;
    staffNotifiedHint: string;
  };
  accessibility: {
    eyebrow: string;
    title: string;
    description: string;
    highContrast: string;
    largeText: string;
    voiceHints: string;
    enabled: string;
    disabled: string;
  };
  assistant: {
    title: string;
    description: string;
    speakHelp: string;
    listen: string;
    listening: string;
    thinking: string;
    unsupported: string;
    heard: (text: string) => string;
    unknownCommand: string;
    noSpeech: string;
    micDenied: string;
    networkError: string;
    replyLabel: string;
    modelOnline: (model: string) => string;
    modelOffline: (model: string) => string;
    modelLocal: string;
    commands: {
      start: string;
      home: string;
      language: string;
      help: string;
      scan: string;
    };
  };
  errors: Record<FlowErrorCode, string>;
  locales: Record<Locale, string>;
};
