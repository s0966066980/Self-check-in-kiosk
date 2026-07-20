import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nContext";
import { ScanDocumentPage } from "./ScanDocumentPage";

function renderScan(
  props: Partial<ComponentProps<typeof ScanDocumentPage>> = {},
) {
  return render(
    <I18nProvider locale="zh-Hant">
      <ScanDocumentPage
        errorMessage={null}
        isOnline
        onCancel={vi.fn()}
        onScan={vi.fn()}
        scanStatus="idle"
        {...props}
      />
    </I18nProvider>,
  );
}

describe("ScanDocumentPage", () => {
  it("requires an image and shows the matching placement dialog after one second", () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    renderScan({ onScan });

    const startButton = screen.getByRole("button", { name: "開始掃描" });
    expect(startButton).toBeDisabled();

    fireEvent.click(screen.getByRole("radio", { name: "護照" }));
    fireEvent.change(screen.getByLabelText(/上傳證件圖片/), {
      target: {
        files: [new File(["passport"], "passport.png", { type: "image/png" })],
      },
    });
    expect(startButton).toBeEnabled();

    fireEvent.click(startButton);
    expect(screen.getByText("正在準備掃描")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1_000));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("護照")).toBeInTheDocument();
    expect(within(dialog).getAllByText("PASSPORT")).toHaveLength(2);
    expect(
      within(dialog).getByText("護照打開至資料頁・書脊置中・頁面保持平整"),
    ).toBeInTheDocument();
    expect(within(dialog).getAllByText("PERSONAL DATA PAGE")).toHaveLength(2);

    fireEvent.click(within(dialog).getByRole("button", { name: /已正確放置/ }));
    expect(onScan).toHaveBeenCalledWith("護照");
    vi.useRealTimers();
  });

  it("disables scan while scanning or offline", () => {
    const { rerender } = renderScan({ scanStatus: "scanning" });

    expect(screen.getByRole("button", { name: "掃描中…" })).toBeDisabled();
    expect(screen.getByText("掃描中")).toBeInTheDocument();

    rerender(
      <I18nProvider locale="zh-Hant">
        <ScanDocumentPage
          errorMessage={null}
          isOnline={false}
          onCancel={vi.fn()}
          onScan={vi.fn()}
          scanStatus="idle"
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("button", { name: "開始掃描" })).toBeDisabled();
    expect(screen.getByText("目前離線")).toBeInTheDocument();
  });

  it("shows error copy and retry label", () => {
    renderScan({
      errorMessage: "無法讀取證件",
      scanStatus: "error",
    });

    expect(screen.getByText("掃描失敗")).toBeInTheDocument();
    expect(screen.getByText("無法讀取證件")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新掃描" })).toBeDisabled();
  });
});
