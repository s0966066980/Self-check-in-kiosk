import { useEffect, useRef } from "react";

type UseIdleTimeoutOptions = {
  enabled: boolean;
  timeoutMs: number;
  onIdle: () => void;
};

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  "pointerdown",
  "keydown",
  "touchstart",
  "mousemove",
  "scroll",
];

/**
 * 閒置逾時後觸發 onIdle。timeoutMs <= 0 時停用。
 */
export function useIdleTimeout({
  enabled,
  timeoutMs,
  onIdle,
}: UseIdleTimeoutOptions): void {
  const onIdleRef = useRef(onIdle);
  onIdleRef.current = onIdle;

  useEffect(() => {
    if (!enabled || timeoutMs <= 0) {
      return;
    }

    let timerId: ReturnType<typeof setTimeout> | undefined;

    const reset = () => {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
      timerId = setTimeout(() => {
        onIdleRef.current();
      }, timeoutMs);
    };

    reset();

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, reset, { passive: true });
    }

    return () => {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, reset);
      }
    };
  }, [enabled, timeoutMs]);
}
