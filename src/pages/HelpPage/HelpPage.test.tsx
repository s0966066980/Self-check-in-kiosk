import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nContext";
import { HelpPage } from "./HelpPage";

function renderHelp(props: Partial<Parameters<typeof HelpPage>[0]> = {}) {
  return render(
    <I18nProvider locale="zh-Hant">
      <HelpPage onHome={vi.fn()} {...props} />
    </I18nProvider>,
  );
}

describe("HelpPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens a solution dialog for scan help", async () => {
    const user = userEvent.setup();
    const onOpenTopic = vi.fn();
    renderHelp({ onOpenTopic });

    await user.click(screen.getByRole("button", { name: "證件無法讀取" }));
    expect(onOpenTopic).toHaveBeenCalledWith("scan-fail");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "證件無法讀取" })).toBeInTheDocument();
    expect(screen.getByText(/平放於掃描區/)).toBeInTheDocument();
  });

  it("shows staff notified modal and auto-closes after 2 seconds", () => {
    vi.useFakeTimers();
    const onStaffAssist = vi.fn();
    renderHelp({ onStaffAssist });

    fireEvent.click(screen.getByRole("button", { name: "請服務人員協助" }));
    expect(onStaffAssist).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("heading", { name: "已經通知服務人員" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/請稍候/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
