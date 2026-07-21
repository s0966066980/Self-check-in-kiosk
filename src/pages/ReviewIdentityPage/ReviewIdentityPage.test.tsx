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
        onUpdateIdentity={vi.fn()}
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
          onUpdateIdentity={vi.fn()}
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

  it("allows scanned identity fields to be corrected and saved", async () => {
    const user = userEvent.setup();
    const onUpdateIdentity = vi.fn();
    renderReview({ onUpdateIdentity });

    await user.click(screen.getByRole("button", { name: "修改資料" }));
    const nameInput = screen.getByLabelText("姓名 *");
    await user.clear(nameInput);
    await user.type(nameInput, "王小明");
    await user.click(screen.getByRole("button", { name: "儲存修改" }));

    expect(onUpdateIdentity).toHaveBeenCalledWith(expect.objectContaining({
      fullName: "王小明",
      fields: expect.objectContaining({
        fullName: expect.objectContaining({
          confidence: null,
          source: "manual",
          validation: "valid",
          value: "王小明",
        }),
      }),
    }));
    expect(screen.getByRole("status")).toHaveTextContent("資料已更新");
  });

  it("keeps edit mode open when a required field is blank", async () => {
    const user = userEvent.setup();
    const onUpdateIdentity = vi.fn();
    renderReview({ onUpdateIdentity });

    await user.click(screen.getByRole("button", { name: "修改資料" }));
    await user.clear(screen.getByLabelText("姓名 *"));
    await user.click(screen.getByRole("button", { name: "儲存修改" }));

    expect(screen.getByRole("alert")).toHaveTextContent("此欄位為必填");
    expect(onUpdateIdentity).not.toHaveBeenCalled();
  });

  it("shows field-level confidence when OCR requires review", () => {
    renderReview({
      identity: {
        ...mockIdentityDocument,
        expiresAt: null,
        verificationStatus: "needs_review",
        fields: {
          documentNumber: {
            value: mockIdentityDocument.documentNumber,
            confidence: 0.71,
            source: "visual",
            validation: "invalid",
          },
        },
      },
    });

    expect(screen.getByRole("alert")).toHaveTextContent("部分欄位需要仔細確認");
    expect(screen.getByText("71% · 需要確認")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("shows ROC issue fields instead of expiry for national ID", () => {
    renderReview({
      identity: {
        ...mockIdentityDocument,
        documentType: "national_id",
        fullName: "陳筱玲",
        documentNumber: "A234567890",
        nationality: "TWN",
        birthDate: "1968-06-05",
        expiresAt: null,
        issuedAt: "2005-07-01",
        issueType: "換發",
        issuePlace: "北市",
      },
    });

    expect(screen.getByText("發證日期")).toBeInTheDocument();
    expect(screen.getByText("2005-07-01")).toBeInTheDocument();
    expect(screen.getByText("發證類型")).toBeInTheDocument();
    expect(screen.getByText("換發")).toBeInTheDocument();
    expect(screen.getByText("發證地")).toBeInTheDocument();
    expect(screen.getByText("北市")).toBeInTheDocument();
    expect(screen.queryByText("有效期限")).not.toBeInTheDocument();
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
