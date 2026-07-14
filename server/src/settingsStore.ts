import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AssistantSettings } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");
const SETTINGS_PATH = path.join(DATA_DIR, "settings.json");

export const DEFAULT_SYSTEM_PROMPT = `你是自助報到機（kiosk）的語音助理。旅客會用語音詢問或下指令。

你只能協助報到流程，不可討論無關話題。回覆要簡短、口語、適合朗讀（1–2 句）。

可辨識的指令（command 必須是以下之一）：
- start：開始報到
- scan：掃描證件
- confirm：確認資料正確
- submit：確認／送出報到
- home：返回首頁
- language：切換語言
- help：協助中心
- accessibility：無障礙設定
- none：無法對應到指令（仍可給簡短引導）

請只輸出 JSON（不要 markdown、不要多餘文字）：
{"command":"<上列之一>","reply":"<對旅客說的話>"}`;

export const DEFAULT_SETTINGS: AssistantSettings = {
  enabled: true,
  ollamaBaseUrl: "http://127.0.0.1:11434",
  model: "qwen3.5:4b",
  temperature: 0.2,
  numPredict: 384,
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  updatedAt: new Date(0).toISOString(),
};

function normalizeSettings(raw: Partial<AssistantSettings>): AssistantSettings {
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_SETTINGS.enabled,
    ollamaBaseUrl:
      typeof raw.ollamaBaseUrl === "string" && raw.ollamaBaseUrl.trim()
        ? raw.ollamaBaseUrl.trim().replace(/\/$/, "")
        : DEFAULT_SETTINGS.ollamaBaseUrl,
    model:
      typeof raw.model === "string" && raw.model.trim()
        ? raw.model.trim()
        : DEFAULT_SETTINGS.model,
    temperature:
      typeof raw.temperature === "number" && Number.isFinite(raw.temperature)
        ? Math.min(1.5, Math.max(0, raw.temperature))
        : DEFAULT_SETTINGS.temperature,
    numPredict:
      typeof raw.numPredict === "number" && Number.isFinite(raw.numPredict)
        ? Math.min(2048, Math.max(32, Math.round(raw.numPredict)))
        : DEFAULT_SETTINGS.numPredict,
    systemPrompt:
      typeof raw.systemPrompt === "string" && raw.systemPrompt.trim()
        ? raw.systemPrompt.trim()
        : DEFAULT_SETTINGS.systemPrompt,
    updatedAt:
      typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

export async function loadSettings(): Promise<AssistantSettings> {
  try {
    const text = await readFile(SETTINGS_PATH, "utf8");
    return normalizeSettings(JSON.parse(text) as Partial<AssistantSettings>);
  } catch {
    const defaults = {
      ...DEFAULT_SETTINGS,
      updatedAt: new Date().toISOString(),
    };
    await saveSettings(defaults);
    return defaults;
  }
}

export async function saveSettings(
  next: AssistantSettings,
): Promise<AssistantSettings> {
  const normalized = normalizeSettings({
    ...next,
    updatedAt: new Date().toISOString(),
  });
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(SETTINGS_PATH, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  return normalized;
}

export async function updateSettings(
  patch: Partial<AssistantSettings>,
): Promise<AssistantSettings> {
  const current = await loadSettings();
  return saveSettings({ ...current, ...patch });
}
