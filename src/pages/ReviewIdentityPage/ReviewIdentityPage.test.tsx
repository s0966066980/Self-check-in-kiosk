import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockIdentityDocument } from "../../features/check-in/mockData";
import { I18nProvider } from "../../i18n/I18nContext";
import {
  DATA_INCORRECT_HELP_THRESHOLD,
  ReviewIdentityPage,
} from "./ReviewIdentityPage";

function renderReview(
  props: Partial<Parameters<typeof ReviewIdentityPage>[0]> = {},
) {
  return render(
    <I18nProvider locale="zh-Hant">
      <ReviewIdentityPage
        dataIncorrectCount={0}
        identity={mockIdentityDocument}
        onConfirm={vi.fn()}
        onDataIncorrect={vi.fn()}
        onRescan={vi.fn()}
        {...props}
      />
    </I18nProvider>,
  );
}

describe("ReviewIdentityPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("prompts rescan when identity is missing", async () => {
    const user = userEvent.setup();
    const onRescan = vi.fn();

    render(
      <I18nProvider locale="zh-Hant">
        <ReviewIdentityPage
          dataIncorrectCount={0}
          identity={null}
          onConfirm={vi.fn()}
          onDataIncorrect={vi.fn()}
          onRescan={onRescan}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("尚未讀取到證件資料，請重新掃描。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重新掃描" }));
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it("shows identity fields and data-incorrect action", () => {
    renderReview();

    expect(screen.getByText("CHEN YU-LIN")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "資料正確" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "資料不正確" })).toBeInTheDocument();
    expect(screen.queryByText("護照／證件正確放置方式")).not.toBeInTheDocument();
  });

  it("returns to scan when data is marked incorrect under threshold", async () => {
    const user = userEvent.setup();
    const onRescan = vi.fn();
    const onDataIncorrect = vi.fn();
    renderReview({ onRescan, onDataIncorrect, dataIncorrectCount: 0 });

    await user.click(screen.getByRole("button", { name: "資料不正確" }));
    expect(onDataIncorrect).toHaveBeenCalledTimes(1);
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it("opens need-help modal after more than 3 incorrect reports", async () => {
    const user = userEvent.setup();
    const onRescan = vi.fn();
    const onDataIncorrect = vi.fn();
    const onStaffAssist = vi.fn();

    renderReview({
      dataIncorrectCount: DATA_INCORRECT_HELP_THRESHOLD,
      onRescan,
      onDataIncorrect,
      onStaffAssist,
    });

    await user.click(screen.getByRole("button", { name: "資料不正確" }));
    expect(onRescan).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "需要幫忙嗎？" }),
    ).toBeInTheDocument();
    expect(screen.getByText("護照／證件正確放置方式")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "通知服務人員協助" }));
    expect(onStaffAssist).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { name: "已經通知服務人員" }),
    ).toBeInTheDocument();
  });

  it("auto-closes staff notified modal and returns home after 2 seconds", () => {
    vi.useFakeTimers();
    const onHome = vi.fn();
    renderReview({
      dataIncorrectCount: DATA_INCORRECT_HELP_THRESHOLD,
      onHome,
    });

    fireEvent.click(screen.getByRole("button", { name: "資料不正確" }));
    fireEvent.click(screen.getByRole("button", { name: "通知服務人員協助" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});
