import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestCheckInDependencies } from "../features/check-in/services/defaults";
import { createMockCheckInService } from "../features/check-in/services/mockCheckInService";
import { createMockDocumentScanner } from "../features/check-in/services/mockDocumentScanner";
import { getMessages } from "../i18n";
import { App } from "./App";

function renderApp(
  overrides: Parameters<typeof createTestCheckInDependencies>[0] = {},
) {
  return render(
    <App dependencies={createTestCheckInDependencies(overrides)} />,
  );
}

describe("self check-in kiosk flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("renders the welcome screen", () => {
    const { container } = renderApp();
    const kioskScreen = container.querySelector(".kiosk-screen");

    expect(kioskScreen).toBeInTheDocument();
    expect(kioskScreen).toHaveAttribute("data-aspect", "9:16");
    expect(screen.getByRole("heading", { name: "自助報到" })).toBeInTheDocument();
    expect(screen.getByText("請使用護照或身分證完成報到")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "開始報到" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "語言" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "協助" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "無障礙" })).toBeInTheDocument();
    const aiAssistant = screen.getByRole("button", { name: "AI 語音協助" });
    expect(aiAssistant).toBeInTheDocument();
    expect(aiAssistant).toBeEnabled();
    expect(screen.getByText(/機台/)).toBeInTheDocument();

    for (const step of ["歡迎", "掃描證件", "確認資料", "完成報到"]) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
  });

  it("moves through scan, review, confirm, and complete pages", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    expect(screen.getByRole("heading", { name: "掃描證件" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "掃描" }));
    expect(await screen.findByRole("heading", { name: "確認資料" })).toBeInTheDocument();
    expect(screen.getByText("CHEN YU-LIN")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "資料正確" }));
    expect(screen.getByRole("heading", { name: "報到確認" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "確認報到" }));
    expect(await screen.findByRole("heading", { name: "完成報到" })).toBeInTheDocument();
    expect(screen.getByText("報到編號 KIOSK-20260708")).toBeInTheDocument();
  });

  it("opens utility pages from the welcome screen and returns home", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "語言" }));
    expect(screen.getByRole("heading", { name: "選擇語言" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回首頁" }));
    await user.click(screen.getByRole("button", { name: "協助" }));
    expect(screen.getByRole("heading", { name: "協助中心" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回首頁" }));
    await user.click(screen.getByRole("button", { name: "無障礙" }));
    expect(screen.getByRole("heading", { name: "無障礙設定" })).toBeInTheDocument();
  });

  it("allows canceling and rescanning during document review", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "取消報到" }));
    expect(screen.getByRole("heading", { name: "自助報到" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "重新掃描" }));
    expect(screen.getByRole("heading", { name: "掃描證件" })).toBeInTheDocument();
  });

  it("can return home after completing check-in", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "資料正確" }));
    await user.click(screen.getByRole("button", { name: "確認報到" }));
    await screen.findByRole("heading", { name: "完成報到" });
    await user.click(screen.getByRole("button", { name: "返回首頁" }));

    expect(screen.getByRole("heading", { name: "自助報到" })).toBeInTheDocument();
  });

  it("shows live check-in time on confirm page instead of a hard-coded value", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "資料正確" }));

    expect(screen.getByRole("heading", { name: "報到確認" })).toBeInTheDocument();
    expect(screen.queryByText("2026-07-08 15:40")).not.toBeInTheDocument();
    expect(screen.getByText("系統時間已同步")).toBeInTheDocument();
  });

  it("shows scan error and allows retry", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    renderApp({
      scanner: createMockDocumentScanner({
        delayMs: 0,
        shouldFail: () => shouldFail,
      }),
    });

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));

    expect(await screen.findByText("掃描失敗")).toBeInTheDocument();
    expect(
      screen.getByText(getMessages("zh-Hant").errors.SCAN_FAILED),
    ).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "重新掃描" }));
    expect(await screen.findByRole("heading", { name: "確認資料" })).toBeInTheDocument();
  });

  it("blocks confirm when offline and recovers when online", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);

    renderApp();

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "資料正確" }));

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "確認報到" })).toBeDisabled();
    });
    expect(screen.getByText("目前離線")).toBeInTheDocument();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "確認報到" })).toBeEnabled();
    });
  });

  it("shows submit failure and allows resubmit", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    renderApp({
      checkInService: createMockCheckInService({
        delayMs: 0,
        shouldFail: () => shouldFail,
      }),
    });

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "資料正確" }));
    await user.click(screen.getByRole("button", { name: "確認報到" }));

    expect(await screen.findByText("送出失敗")).toBeInTheDocument();
    expect(
      screen.getByText(getMessages("zh-Hant").errors.SUBMIT_FAILED),
    ).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "重新送出" }));
    expect(await screen.findByRole("heading", { name: "完成報到" })).toBeInTheDocument();
  });

  it("returns to welcome after idle timeout outside home", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ idleTimeoutMs: 1_000 });

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    expect(screen.getByRole("heading", { name: "掃描證件" })).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(screen.getByRole("heading", { name: "自助報到" })).toBeInTheDocument();
  });

  it("switches language to English and keeps it after returning home", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "語言" }));
    await user.click(screen.getByRole("button", { name: "English" }));

    expect(screen.getByRole("heading", { name: "Choose language" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to home" }));

    expect(screen.getByRole("heading", { name: "Self check-in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start check-in" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });

  it("toggles accessibility modes on the kiosk screen", async () => {
    const user = userEvent.setup();
    const { container } = renderApp();

    await user.click(screen.getByRole("button", { name: "無障礙" }));
    await user.click(screen.getByRole("button", { name: /高對比顯示/ }));
    await user.click(screen.getByRole("button", { name: /大字模式/ }));

    const kioskScreen = container.querySelector(".kiosk-screen");
    expect(kioskScreen).toHaveAttribute("data-high-contrast", "true");
    expect(kioskScreen).toHaveAttribute("data-large-text", "true");
    expect(document.documentElement).toHaveAttribute("data-large-text", "true");

    await user.click(screen.getByRole("button", { name: "返回首頁" }));
    expect(container.querySelector(".kiosk-screen")).toHaveAttribute(
      "data-high-contrast",
      "true",
    );
    expect(document.documentElement).toHaveAttribute("data-large-text", "true");
  });

  it("shows completion countdown copy when enabled", async () => {
    const user = userEvent.setup();
    renderApp({ completeCountdownSeconds: 5 });

    await user.click(screen.getByRole("button", { name: "開始報到" }));
    await user.click(screen.getByRole("button", { name: "掃描" }));
    await screen.findByRole("heading", { name: "確認資料" });
    await user.click(screen.getByRole("button", { name: "資料正確" }));
    await user.click(screen.getByRole("button", { name: "確認報到" }));

    expect(await screen.findByRole("heading", { name: "完成報到" })).toBeInTheDocument();
    expect(screen.getByText(/秒後自動返回首頁/)).toBeInTheDocument();
  });

  it("opens AI assistant and runs a start command", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "AI 語音協助" }));
    const dialog = screen.getByRole("dialog", { name: "AI 語音協助" });
    expect(dialog).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "開始報到" }));
    expect(screen.getByRole("heading", { name: "掃描證件" })).toBeInTheDocument();
  });

  it("persists locale preference across remount", async () => {
    const user = userEvent.setup();
    const storage = createTestCheckInDependencies().preferencesStorage;
    const deps = createTestCheckInDependencies({ preferencesStorage: storage });

    const first = render(<App dependencies={deps} />);
    await user.click(screen.getByRole("button", { name: "語言" }));
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "Choose language" })).toBeInTheDocument();
    first.unmount();

    render(<App dependencies={createTestCheckInDependencies({ preferencesStorage: storage })} />);
    expect(screen.getByRole("heading", { name: "Self check-in" })).toBeInTheDocument();
  });

  it("supports Japanese locale", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "語言" }));
    await user.click(screen.getByRole("button", { name: "日本語" }));
    expect(screen.getByRole("heading", { name: "言語を選択" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ホームに戻る" }));
    expect(screen.getByRole("heading", { name: "セルフチェックイン" })).toBeInTheDocument();
  });
});
