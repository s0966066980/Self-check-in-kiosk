import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { mockIdentityDocument } from "../../features/check-in/mockData";
import { I18nProvider } from "../../i18n/I18nContext";
import { ConfirmCheckInPage } from "./ConfirmCheckInPage";

function renderConfirm(
  props: Partial<ComponentProps<typeof ConfirmCheckInPage>> = {},
) {
  return render(
    <I18nProvider locale="zh-Hant">
      <ConfirmCheckInPage
        channelCode="A01"
        errorMessage={null}
        identity={mockIdentityDocument}
        isOnline
        onComplete={vi.fn()}
        onRescan={vi.fn()}
        submitStatus="idle"
        {...props}
      />
    </I18nProvider>,
  );
}

describe("ConfirmCheckInPage", () => {
  it("blocks completion and offers rescan when identity is missing", async () => {
    const user = userEvent.setup();
    const onRescan = vi.fn();
    const onComplete = vi.fn();

    renderConfirm({
      identity: null,
      onComplete,
      onRescan,
    });

    expect(
      screen.getByText("尚未讀取到證件資料，請重新掃描後再確認報到。"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "確認報到" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回掃描" }));
    expect(onRescan).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("shows identity summary and allows completion when online", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderConfirm({ onComplete });

    expect(screen.getByText("CHEN YU-LIN")).toBeInTheDocument();
    expect(screen.getByText("P****7812")).toBeInTheDocument();
    expect(screen.queryByText("2026-07-08 15:40")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "確認報到" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("disables submit while offline", () => {
    renderConfirm({ isOnline: false });

    expect(screen.getByRole("button", { name: "確認報到" })).toBeDisabled();
    expect(screen.getByText("目前離線")).toBeInTheDocument();
  });

  it("shows submitting and error states", () => {
    const { rerender } = renderConfirm({ submitStatus: "submitting" });

    expect(screen.getByRole("button", { name: "送出中…" })).toBeDisabled();

    rerender(
      <I18nProvider locale="zh-Hant">
        <ConfirmCheckInPage
          channelCode="A01"
          errorMessage="報到送出失敗"
          identity={mockIdentityDocument}
          isOnline
          onComplete={vi.fn()}
          onRescan={vi.fn()}
          submitStatus="error"
        />
      </I18nProvider>,
    );

    expect(screen.getByText("送出失敗")).toBeInTheDocument();
    expect(screen.getByText("報到送出失敗")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新送出" })).toBeEnabled();
  });
});
