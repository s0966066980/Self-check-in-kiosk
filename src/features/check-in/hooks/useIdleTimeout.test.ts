import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIdleTimeout } from "./useIdleTimeout";

describe("useIdleTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls onIdle after timeout when enabled", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();

    renderHook(() =>
      useIdleTimeout({ enabled: true, timeoutMs: 1_000, onIdle }),
    );

    expect(onIdle).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("resets timer on user activity", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();

    renderHook(() =>
      useIdleTimeout({ enabled: true, timeoutMs: 1_000, onIdle }),
    );

    act(() => {
      vi.advanceTimersByTime(800);
      window.dispatchEvent(new Event("pointerdown"));
      vi.advanceTimersByTime(800);
    });
    expect(onIdle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("does nothing when disabled or timeout is zero", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();

    renderHook(() =>
      useIdleTimeout({ enabled: false, timeoutMs: 500, onIdle }),
    );
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(onIdle).not.toHaveBeenCalled();

    renderHook(() =>
      useIdleTimeout({ enabled: true, timeoutMs: 0, onIdle }),
    );
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(onIdle).not.toHaveBeenCalled();
  });
});
