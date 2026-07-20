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
        onDetectFrame={vi.fn().mockResolvedValue({ status: "retry", message: "請對準證件" })}
        onScan={vi.fn()}
        scanStatus="idle"
        {...props}
      />
    </I18nProvider>,
  );
}

describe("ScanDocumentPage", () => {
  it("moves image upload into the placement dialog shown after starting", () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    const { container } = renderScan({ onScan });

    const startButton = screen.getByRole("button", { name: "開始掃描" });
    expect(startButton).toBeEnabled();
    expect(screen.queryByText("上傳證件圖片")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "護照" }));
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
    expect(within(dialog).getByRole("button", { name: /上傳證件圖片/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /使用鏡頭掃描/ })).toBeInTheDocument();

    const passportFile = new File(["passport"], "passport.png", { type: "image/png" });
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, { target: { files: [passportFile] } });
    expect(onScan).toHaveBeenCalledWith({
      documentType: "passport",
      captureSide: "bio_page",
      image: passportFile,
    });
    vi.useRealTimers();
  });

  it("opens the live camera, captures an image, and stops the stream", async () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }],
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["camera-image"], { type: "image/jpeg" }));
    });

    renderScan({ onScan });
    fireEvent.click(screen.getByRole("button", { name: "開始掃描" }));
    act(() => vi.advanceTimersByTime(1_000));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /使用鏡頭掃描/ }));
      await Promise.resolve();
    });

    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
      audio: false,
      video: expect.objectContaining({ facingMode: { ideal: "environment" } }),
    }));
    const video = screen.getByLabelText("即時證件掃描鏡頭");
    Object.defineProperties(video, {
      videoHeight: { configurable: true, value: 1080 },
      videoWidth: { configurable: true, value: 1920 },
    });
    expect(screen.getByRole("button", { name: /拍攝並掃描/ })).toBeEnabled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /拍攝並掃描/ }));
      await Promise.resolve();
    });

    expect(onScan).toHaveBeenCalledWith(expect.objectContaining({
      captureSide: "front",
      documentType: "national_id",
      image: expect.any(File),
    }));
    expect(stop).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("automatically analyzes live frames and finishes when details are detected", async () => {
    vi.useFakeTimers();
    const onDetectFrame = vi.fn().mockResolvedValue({ status: "detected" });
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) },
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["live-frame"], { type: "image/jpeg" }));
    });

    renderScan({ onDetectFrame });
    fireEvent.click(screen.getByRole("button", { name: "開始掃描" }));
    act(() => vi.advanceTimersByTime(1_000));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /使用鏡頭掃描/ }));
      await Promise.resolve();
    });
    const video = screen.getByLabelText("即時證件掃描鏡頭");
    Object.defineProperties(video, {
      videoHeight: { configurable: true, value: 1080 },
      videoWidth: { configurable: true, value: 1920 },
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });

    expect(onDetectFrame).toHaveBeenCalledWith(expect.objectContaining({
      captureSide: "front",
      documentType: "national_id",
      image: expect.any(File),
    }));
    expect(screen.getByText("資料偵測完成")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("explains that live camera access requires HTTPS on a non-secure origin", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: false,
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    });

    renderScan();
    fireEvent.click(screen.getByRole("button", { name: "開始掃描" }));
    act(() => vi.advanceTimersByTime(1_000));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /使用鏡頭掃描/ }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "即時鏡頭需要使用 HTTPS 或 localhost 開啟",
    );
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
          onDetectFrame={vi.fn().mockResolvedValue({ status: "retry", message: "請對準證件" })}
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
    expect(screen.getByRole("button", { name: "重新掃描" })).toBeEnabled();
  });
});
