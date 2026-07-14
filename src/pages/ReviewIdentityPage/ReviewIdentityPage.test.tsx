import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mockIdentityDocument } from "../../features/check-in/mockData";
import { I18nProvider } from "../../i18n/I18nContext";
import { ReviewIdentityPage } from "./ReviewIdentityPage";

describe("ReviewIdentityPage", () => {
  it("prompts rescan when identity is missing", async () => {
    const user = userEvent.setup();
    const onRescan = vi.fn();

    render(
      <I18nProvider locale="zh-Hant">
        <ReviewIdentityPage identity={null} onConfirm={vi.fn()} onRescan={onRescan} />
      </I18nProvider>,
    );

    expect(screen.getByText("尚未讀取到證件資料，請重新掃描。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重新掃描" }));
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it("shows identity fields when document data is available", () => {
    render(
      <I18nProvider locale="zh-Hant">
        <ReviewIdentityPage
          identity={mockIdentityDocument}
          onConfirm={vi.fn()}
          onRescan={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("CHEN YU-LIN")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "資料正確" })).toBeInTheDocument();
  });
});
