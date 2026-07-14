import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  it("invokes scan when online and idle", async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    renderScan({ onScan });

    await user.click(screen.getByRole("button", { name: "掃描" }));
    expect(onScan).toHaveBeenCalledTimes(1);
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

    expect(screen.getByRole("button", { name: "掃描" })).toBeDisabled();
    expect(screen.getByText("目前離線")).toBeInTheDocument();
  });

  it("shows error copy and retry label", async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    renderScan({
      errorMessage: "無法讀取證件",
      onScan,
      scanStatus: "error",
    });

    expect(screen.getByText("掃描失敗")).toBeInTheDocument();
    expect(screen.getByText("無法讀取證件")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重新掃描" }));
    expect(onScan).toHaveBeenCalledTimes(1);
  });
});
