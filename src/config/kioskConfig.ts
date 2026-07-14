export type KioskConfig = {
  /** 機台識別碼，用於稽核與維運 */
  machineId: string;
  /** 通道代碼，顯示於確認頁 */
  channelCode: string;
  /** 場地簡稱 */
  venueName: string;
};

function readEnv(key: string, fallback: string): string {
  const value = import.meta.env[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export const defaultKioskConfig: KioskConfig = {
  machineId: readEnv("VITE_KIOSK_MACHINE_ID", "KIOSK-A01"),
  channelCode: readEnv("VITE_KIOSK_CHANNEL", "A01"),
  venueName: readEnv("VITE_KIOSK_VENUE", "Self Check-in"),
};

export function createKioskConfig(
  overrides: Partial<KioskConfig> = {},
): KioskConfig {
  return { ...defaultKioskConfig, ...overrides };
}
