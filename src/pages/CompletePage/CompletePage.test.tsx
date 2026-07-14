import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nContext";
import { CompletePage } from "./CompletePage";

describe("CompletePage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("auto returns home after countdown", () => {
    vi.useFakeTimers();
    const onHome = vi.fn();

    render(
      <I18nProvider locale="zh-Hant">
        <CompletePage
          confirmationCode="KIOSK-20260708"
          countdownSeconds={2}
          onHome={onHome}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("2 秒後自動返回首頁")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("1 秒後自動返回首頁")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it("does not countdown when seconds is zero", () => {
    vi.useFakeTimers();
    const onHome = vi.fn();

    render(
      <I18nProvider locale="zh-Hant">
        <CompletePage
          confirmationCode="KIOSK-20260708"
          countdownSeconds={0}
          onHome={onHome}
        />
      </I18nProvider>,
    );

    expect(screen.queryByText(/秒後自動返回首頁/)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onHome).not.toHaveBeenCalled();
  });
});
