import { BatteryFull, BatteryLow, BatteryMedium, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";

function formatTime(locale: string): string {
  const tag = locale === "en" ? "en-US" : locale === "ja" ? "ja-JP" : "zh-TW";
  return new Date().toLocaleTimeString(tag, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

type StatusBarProps = {
  machineId: string;
};

export function StatusBar({ machineId }: StatusBarProps) {
  const { locale, messages } = useI18n();
  const [time, setTime] = useState(() => formatTime(locale));
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    setTime(formatTime(locale));
    const id = setInterval(() => setTime(formatTime(locale)), 1000);
    return () => clearInterval(id);
  }, [locale]);

  useEffect(() => {
    let mounted = true;
    let battery: BatteryManager | null = null;
    let onLevelChange: (() => void) | null = null;

    if (typeof navigator !== "undefined" && "getBattery" in navigator) {
      (navigator as NavigatorWithBattery)
        .getBattery()
        .then((bat) => {
          if (!mounted) return;
          battery = bat;
          setBatteryLevel(Math.round(bat.level * 100));

          onLevelChange = () => {
            if (mounted) setBatteryLevel(Math.round(bat.level * 100));
          };
          bat.addEventListener("levelchange", onLevelChange);
        })
        .catch(() => {
          /* Battery API unavailable — leave null */
        });
    }

    return () => {
      mounted = false;
      if (battery && onLevelChange) {
        battery.removeEventListener("levelchange", onLevelChange);
      }
    };
  }, []);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const BatteryIcon =
    batteryLevel !== null && batteryLevel <= 20
      ? BatteryLow
      : batteryLevel !== null && batteryLevel <= 50
        ? BatteryMedium
        : BatteryFull;

  const iconSize = 20;

  return (
    <div className="status-bar" aria-label={messages.common.systemStatus}>
      <span className="status-left">
        <span>{time}</span>
        <span className="machine-id" title={machineId}>
          {messages.common.machineId} {machineId}
        </span>
      </span>
      <div className="status-icons">
        {isOnline ? (
          <Wifi aria-hidden="true" size={iconSize} strokeWidth={2.5} />
        ) : (
          <WifiOff aria-hidden="true" size={iconSize} strokeWidth={2.5} />
        )}
        <span>{batteryLevel !== null ? `${batteryLevel}%` : "--"}</span>
        <BatteryIcon aria-hidden="true" size={iconSize + 4} strokeWidth={2.2} />
      </div>
    </div>
  );
}

interface BatteryManager extends EventTarget {
  level: number;
  charging: boolean;
}

type NavigatorWithBattery = Navigator & {
  getBattery: () => Promise<BatteryManager>;
};
