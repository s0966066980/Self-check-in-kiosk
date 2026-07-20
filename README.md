# 自助報到機（Self Check-in Kiosk）

自助報到機前端原型（v0.1.0），模擬旅客以護照或身分證完成報到。

介面採固定 **kiosk 螢幕** 概念：在 16:9 橫向顯示器中置中呈現 **9:16 直式操作面板**，並固定配置狀態列、AI 語音協助入口與底部流程進度。

> 證件掃描已串接本機 **PaddleOCR 3.7.0 / PP-OCRv6**；報到送出 API 仍為 mock。語音協助可選接 **Ollama**；營運狀態與模型設定由獨立 **Admin 後台** 管理。

---

## 目錄

- [功能摘要](#功能摘要)
- [技術堆疊](#技術堆疊)
- [前置需求](#前置需求)
- [快速開始](#快速開始)
- [Ollama 語音協助與 Admin](#ollama-語音協助與-admin)
- [指令一覽](#指令一覽)
- [架構說明](#架構說明)
- [目錄結構](#目錄結構)
- [報到流程](#報到流程)
- [介面與體驗](#介面與體驗)
- [測試策略](#測試策略)
- [開發慣例](#開發慣例)
- [程式碼檢視摘要](#程式碼檢視摘要)
- [已知限制](#已知限制)
- [後續優化路線](#後續優化路線)
- [授權](#授權)

---

## 功能摘要

| 能力 | 說明 | 狀態 |
| --- | --- | --- |
| 報到主流程 | 歡迎 → 掃描 → 確認資料 → 報到確認 → 完成 | Mock + async 完成 |
| 掃描狀態 | idle／scanning／error，可重試 | 完成 |
| 送出狀態 | idle／submitting／error，可重試 | 完成 |
| 離線防護 | 離線時禁用掃描與確認報到 | 完成 |
| Idle timeout | 非首頁閒置 90 秒自動回 welcome | 完成 |
| 證件掃描 | JPEG／PNG → Express → PaddleOCR sidecar → MRZ／台灣身分證校驗 | 完成 |
| 服務 adapter | `DocumentScanner`／`CheckInService` | OCR 實作／報到 mock |
| 輔助頁 | 語言、協助、無障礙 | UI 完成（靜態選項） |
| 流程進度 | 四步進度列（歡迎／掃描／確認／完成） | 完成 |
| 狀態列 | 即時時鐘、網路狀態、電量（Battery API） | 完成 |
| i18n | 繁中／英文／日文，語言頁可切換 | 完成 |
| 偏好持久化 | locale + accessibility 寫入 localStorage | 完成 |
| 無障礙 | 高對比、大字、語音提示（aria-live + TTS） | 完成 |
| 完成倒數 | 完成頁 8 秒自動回首頁（可關閉） | 完成 |
| 機台設定 | machineId／channelCode（env 可覆寫） | 完成 |
| AI 語音協助 | Web Speech 聆聽／朗讀 + Ollama 意圖解讀 | 完成 |
| Admin 後台 | 獨立 app：選模型、溫度、system prompt、測試解讀 | 完成 |
| 共享 API | `server/`：設定存儲、Ollama 代理、interpret API | 完成 |
| 稽核事件 | 流程漏斗 log（不含姓名／證件號） | 完成 |

---

## 技術堆疊

| 層級 | 技術 |
| --- | --- |
| Kiosk 介面 | React 18 + Vite 5（根目錄 `src/`） |
| Admin 後台 | React 18 + Vite 5（`admin/`，獨立 package） |
| API Server | Express + TypeScript（`server/`） |
| OCR Sidecar | Python 3.12 + FastAPI + PaddleOCR 3.7.0 + PaddlePaddle GPU 3.3.0 |
| LLM | Ollama（本機 HTTP API） |
| 語言 | TypeScript 5 |
| 圖示 | lucide-react |
| 單元／元件測試 | Vitest、Testing Library、jsdom |
| 端對端測試 | Playwright（Chromium） |
| 靜態檢查 | oxlint（React + TypeScript 規則） |

---

## 前置需求

- **Node.js** 18+（建議使用 LTS）
- **npm** 9+
- **Python** 3.10+（建議 3.12；本機 OCR sidecar）
- **NVIDIA GPU**（預設使用 `gpu:0`）與支援 CUDA 12.6 的驅動；其他 CUDA wheel 可透過 `OCR_CUDA_VERSION` 選擇
- **Ollama**（可選，語音語意解讀用）：已安裝並 `ollama serve`，至少 pull 一個聊天模型（例如 `qwen3.5:4b`）
- 首次執行 E2E 前需安裝瀏覽器：

```bash
npx playwright install chromium
```

---

## 快速開始

```bash
npm install
npm run setup:ocr
```

`setup:ocr` 預設安裝 PaddlePaddle GPU runtime（CUDA 12.6）。如需指定其他官方 wheel：

```bash
OCR_CUDA_VERSION=cu118 npm run setup:ocr
```

只有無 GPU 的開發環境才使用 CPU 安裝：

```bash
npm run setup:ocr -- cpu
OCR_DEVICE=cpu npm run dev:ocr
```

建議直接啟動四個服務：

```bash
npm run dev:all
```

若要分開啟動：

```bash
# 終端 1：PaddleOCR sidecar
npm run dev:ocr

# 終端 2：共享 API（OCR gateway + Ollama）
npm run dev:server

# 終端 3：Kiosk 旅客端
npm run dev:kiosk

# 終端 4：Admin 後台
npm run dev:admin
```

| 服務 | 預設網址 |
| --- | --- |
| Kiosk | http://localhost:5173 |
| Admin | http://localhost:5174 |
| API | http://localhost:8787 |
| OCR Sidecar（只建議 loopback／內網） | http://localhost:8788 |

### 外網（ngrok）

一鍵啟動本機服務並在 terminal 顯示公開網址：

```bash
npm run dev:public
# 若也要 Admin：
npm run dev:public:admin
```

> 即時鏡頭掃描只能在瀏覽器安全來源使用。請使用指令輸出的 `https://` ngrok
> 公開網址，或在同一台裝置使用 `http://localhost:5173`；不要使用
> `http://<區網-IP>:5173`，瀏覽器會在該網址停用相機 API。

若服務已在跑，只印出目前外網網址：

```bash
npm run public-url
```

開發時 Vite 會把 `/api`、`/health` proxy 到 `8787`，因此 kiosk／admin 不必改 CORS。

正式建置：

```bash
npm run build:all
```

---

## Ollama 語音協助與 Admin

### 資料流

```text
旅客語音
  → 瀏覽器 Web Speech STT
  → Kiosk POST /api/assistant/interpret
  → Server 讀 settings.json 指定的 model
  → Ollama /api/chat（JSON：command + reply）
  → Kiosk 執行 command + TTS 朗讀 reply
```

證件掃描資料流：

```text
Kiosk 相機／檔案（JPEG、PNG）
  → multipart POST /api/document-scans
  → Express MIME／magic bytes／大小／rate limit／response schema
  → 私有 Python sidecar /recognize
  → PP-OCRv6 + 影像品質 + 護照 MRZ／台灣身分證校驗
  → Kiosk Review（accepted 或 needs_review；不回傳 raw OCR／原圖）
```

Ollama 離線或 API 失敗時，server／kiosk 會 **fallback 到關鍵字比對**，確保機台仍可用。

### Admin 可調項目

- 啟用／停用 Ollama 語意解讀
- Ollama Base URL（預設 `http://127.0.0.1:11434`）
- 模型下拉（來自 `ollama list`／`/api/tags`）或手動輸入
- Temperature、max tokens、system prompt
- 測試解讀（模擬旅客語句）

設定持久化於 `server/data/settings.json`（git ignore）。

### 環境變數

| 變數 | 用途 | 預設 |
| --- | --- | --- |
| `PORT` | API server port | `8787` |
| `OCR_BASE_URL` | Express 連線 sidecar 的 private URL | `http://127.0.0.1:8788` |
| `OCR_TIMEOUT_MS` | Express OCR timeout | `15000` |
| `OCR_DEVICE` | Paddle inference device；預設強制使用第一張 NVIDIA GPU | `gpu:0` |
| `OCR_MODEL_PROFILE` | 允許的固定 profile：tiny／small／medium | `PP-OCRv6_medium` |
| `OCR_MAX_CONCURRENCY`／`OCR_MAX_QUEUE` | sidecar worker／queue 上限 | `1`／`2` |
| `CORS_ORIGINS` | 逗號分隔的 Kiosk／Admin origin allowlist | 本機 5173／5174 |
| `KIOSK_API_TOKEN`／`ADMIN_API_TOKEN` | 可選的分權機台／Admin token；正式環境由受信任 reverse proxy 注入對應 header | 未設定（本機開發） |
| `VITE_API_BASE_URL` | Kiosk 直連 API 時的 base（通常開發留空走 proxy） | `""` |
| `VITE_KIOSK_MACHINE_ID` 等 | 機台顯示設定 | 見 `src/config/kioskConfig.ts` |

### 程式碼分離

| 路徑 | 職責 |
| --- | --- |
| `src/` | **Kiosk 旅客端**（報到 UI、語音 STT/TTS） |
| `admin/` | **後台 Admin**（獨立 Vite app，不與 kiosk 共用元件） |
| `server/` | **共享 API**（設定、Ollama、interpret） |
| `ocr-service/` | **隔離 OCR sidecar**（品質、辨識、抽取、校驗、PII-free metrics） |

Kiosk 與 Admin **不共用 React 元件**；僅透過 HTTP API 協作。

---

## 指令一覽

| 指令 | 用途 |
| --- | --- |
| `npm run dev` / `dev:kiosk` | 啟動 Kiosk 開發伺服器 |
| `npm run dev:admin` | 啟動 Admin 後台 |
| `npm run dev:server` | 啟動共享 API |
| `npm run setup:ocr` | 建立 venv 並安裝固定 OCR runtime |
| `npm run dev:ocr` | 啟動 PaddleOCR sidecar |
| `npm run build` | 建置 Kiosk |
| `npm run build:admin` | 建置 Admin |
| `npm run build:server` | 建置 API |
| `npm run build:all` | 建置三者 |
| `npm run preview` | 預覽 Kiosk 正式建置 |
| `npm run lint` | 以 oxlint 檢查 `src`、`e2e`、`*.config.ts` |
| `npm test` | 執行 Vitest（kiosk） |
| `npm run test:server` | 執行 server 單元測試 |
| `npm run test:ocr` | 執行 OCR 單元／HTTP contract 測試 |
| `npm run test:all` | 執行 Kiosk、server、OCR 全部測試 |
| `npm run test:coverage` | 測試並輸出覆蓋率（門檻 80%） |
| `npm run e2e` | 執行 Playwright 端對端測試 |

---

## 架構說明

**四套程式分離**：Kiosk 前端、Admin 前端、共享 API、OCR sidecar。掃描走真實 OCR adapter；只有最終報到送出仍為 mock。

| 面向 | 作法 |
| --- | --- |
| 流程狀態 | `useReducer(checkInReducer)` 集中管理 |
| 副作用 | `App` 呼叫 `DocumentScanner`／`CheckInService`／`AssistantService`，再 dispatch 結果 |
| 頁面職責 | 只接收 props／callback，不直接改全域狀態 |
| 依賴注入 | `App` 接受 `dependencies`（scanner／service／assistant／idle／完成倒數） |
| Idle | `useIdleTimeout`：非 welcome 且閒置達門檻 → `BACK_HOME` |
| 網路 | `useOnlineStatus`：離線時阻擋掃描與確認 |
| i18n | `I18nProvider` + `src/i18n/{zh-Hant,en,ja}.ts` |
| 偏好 | `locale`／`accessibility` 在 `BACK_HOME` 後保留 |
| 語音 AI | `AssistantService` → server → Ollama；失敗則本地關鍵字 |

```text
[admin/] ──status/settings──► [server/] ◄──scan/interpret── [src/ kiosk]
                                │  │
                                │  └────────► Ollama
                                └───────────► [ocr-service/] PaddleOCR
```

```text
src/main.tsx
  └─ App（useReducer + services + idle/online hooks）
       └─ KioskShell
            ├─ StatusBar
            ├─ <目前頁面>
            ├─ AiAssistantButton / AiAssistantPanel
            └─ ProgressSteps
```

### 狀態模型

```ts
// CheckInState
{
  page: KioskPage;
  activeStep: FlowStep;
  identity: IdentityDocument | null;
  confirmationCode: string | null;
  scanStatus: "idle" | "scanning" | "error";
  submitStatus: "idle" | "submitting" | "error";
  errorCode: FlowErrorCode | null;
  errorMessage: string | null;
}
```

| 型別 | 可能值 |
| --- | --- |
| `KioskPage` | `welcome` · `scan` · `review` · `confirm` · `complete` · `language` · `help` · `accessibility` |
| `FlowStep` | `welcome` · `scan` · `review` · `complete` |
| `FlowErrorCode` | `SCAN_FAILED` · `SCAN_TIMEOUT` · `SUBMIT_FAILED` · `OFFLINE` |

> `confirm` 是完整畫面，但不獨立佔用進度列；進入確認頁時 `activeStep` 仍為 `review`。

### 服務 adapter

```ts
type DocumentScanner = { scan(): Promise<IdentityDocument> };
type CheckInService = {
  submit(identity: IdentityDocument): Promise<{ confirmationCode: string }>;
};
```

| 實作 | 位置 | 行為 |
| --- | --- | --- |
| Mock 掃描 | `services/mockDocumentScanner.ts` | 延遲約 600ms；可失敗／逾時；離線丟 `OFFLINE` |
| Mock 報到 | `services/mockCheckInService.ts` | 延遲約 500ms；可失敗；離線丟 `OFFLINE` |
| 預設依賴 | `services/defaults.ts` | 正式 mock + idle 90s + 完成倒數 8s |
| 測試依賴 | `createTestCheckInDependencies()` | 即時成功、idle／倒數關閉 |
| 文案 | `src/i18n/` | `zh-Hant`、`en` |

之後接真實硬體／API 時，只需替換 adapter，不必改頁面。

### 狀態轉移

```text
                    OPEN_LANGUAGE / OPEN_HELP / OPEN_ACCESSIBILITY
  welcome ──────────────────────────────────────────────────────► 輔助頁
     │                                                              │
     │ START_CHECK_IN                                               │ BACK_HOME / idle
     ▼                                                              ▼
   scan ── SCAN_STARTED ──► (scanning) ── SCAN_FAILED ──► (error, 可重試)
     │
     │ SCAN_COMPLETED
     ▼
   review ── CONFIRM_IDENTITY ──► confirm ── SUBMIT_STARTED ──► (submitting)
                                      │                              │
                                      │                    SUBMIT_FAILED / COMPLETE
                                      │                              │
                                      └──────── RESCAN ◄─────────────┘
                                                                      │
                                                                   complete
```

核心檔案：

| 檔案 | 職責 |
| --- | --- |
| `src/features/check-in/flowTypes.ts` | 頁面、步驟、證件、錯誤碼與 action |
| `src/features/check-in/flowReducer.ts` | 純狀態轉移 |
| `src/features/check-in/mockData.ts` | mock 證件與報到編號 |
| `src/features/check-in/services/*` | adapter 介面與 mock 實作 |
| `src/features/check-in/hooks/*` | idle timeout、online 狀態 |

---

## 目錄結構

```text
.
├── e2e/                          # Playwright 端對端測試
├── admin/                        # 獨立營運後台
├── docs/testing/                 # TDD 與驗證紀錄
├── ocr-service/                  # FastAPI + PaddleOCR 深模組、容器與測試
├── server/                       # Express multipart gateway／Admin API
├── src/
│   ├── app/                      # App 組裝、頁面切換、元件測試
│   ├── components/kiosk/         # 共用 kiosk 介面元件
│   ├── features/check-in/        # 流程型別、reducer、mock 掃描
│   ├── pages/                    # 各頁面（一頁一目錄）
│   ├── styles/                   # 設計 token／玻璃質感／版面
│   ├── test/                     # Vitest 設定
│   └── main.tsx
├── index.html
├── package.json
├── playwright.config.ts
├── vite.config.ts
└── vitest.config.ts
```

| 路徑 | 用途 |
| --- | --- |
| `src/app/` | `App.tsx` 與 `App.test.tsx` |
| `src/features/check-in/` | 流程領域邏輯與 HTTP DocumentScanner |
| `src/pages/*/` | 歡迎、掃描、確認資料、報到確認、完成、輔助頁 |
| `src/components/kiosk/` | Shell、狀態列、進度列、玻璃面板、按鈕等 |
| `src/styles/tokens.css` | 色彩、字體、圓角、陰影 |
| `src/styles/glass.css` | 玻璃質感、按鈕、面板 |
| `src/styles/layout.css` | 9:16 畫布與響應式規則 |
| `e2e/` | 瀏覽器完整流程 |
| `docs/testing/` | TDD RED／GREEN 與旅程紀錄 |

### 共用 kiosk 元件

| 元件 | 職責 | 備註 |
| --- | --- | --- |
| `KioskShell` | 9:16 畫布，組合狀態列／內容／AI／進度 | 主殼層 |
| `StatusBar` | 即時時間、上線狀態、Battery API | 見 [程式碼檢視](#程式碼檢視摘要) |
| `ProgressSteps` | 主流程四步驟與完成勾選 | — |
| `AiAssistantButton` | AI 語音協助入口 | 尚無點擊行為 |
| `PrimaryActionButton` | 主操作按鈕 | — |
| `GlassPanel` | 玻璃面板容器 | — |
| `BottomActionBar` | 底部輔助操作列 | **目前未被引用**（死碼） |

---

## 報到流程

### 主流程

| 步驟 | `page` | 畫面 | 主要操作 |
| --- | --- | --- | --- |
| 1 | `welcome` | 自助報到首頁 | 開始報到；語言／協助／無障礙 |
| 2 | `scan` | 掃描證件 | 模擬掃描；取消報到 |
| 3 | `review` | 確認資料 | 資料正確；重新掃描 |
| 4 | `confirm` | 報到確認 | 確認報到；返回掃描 |
| 5 | `complete` | 完成報到 | 顯示確認編號；返回首頁 |

### 輔助頁（共用 `UtilityPage`）

| `page` | 標題 | 內容（靜態） |
| --- | --- | --- |
| `language` | 選擇語言 | 繁體中文、English、日本語 |
| `help` | 協助中心 | 證件無法讀取、資料不正確、請服務人員協助 |
| `accessibility` | 無障礙設定 | 高對比顯示、大字模式、語音提示 |

輔助頁經 `BACK_HOME` 會重置為初始 welcome 狀態。

### Mock 資料

定義於 `src/features/check-in/mockData.ts`：

| 欄位 | 範例值 |
| --- | --- |
| 姓名 | `CHEN YU-LIN` |
| 證件類型 | 護照 |
| 證件號碼 | `P****7812` |
| 國籍 | `TWN` |
| 生日 | `1992-04-18` |
| 效期 | `2031-09-24` |
| 報到編號 | `KIOSK-20260708` |

掃描頁按下「掃描」會呼叫 `DocumentScanner.scan()`（預設 mock 約 0.6 秒後回傳上述 identity）。

---

## 介面與體驗

- 主畫布由 `KioskShell` 提供；`.kiosk-screen` 帶 `data-aspect="9:16"`。
- 16:9 橫向螢幕：畫布高度貼齊 viewport，寬度依 `9 / 16` 換算並置中。
- 窄直式或低高度 viewport 會壓縮間距，避免底部進度列蓋住主按鈕。
- 色彩系統為米白／奶油／綠／金棕（非藍色主題）。
- 字體優先 Inter，中文回退至 `Noto Sans TC`／系統字。
- 頁面語系預設 `zh-Hant`（`index.html`）。
- `glass.css` 已處理部分 `prefers-reduced-motion`；掃描動畫仍應一併納入。

---

## 測試策略

| 層級 | 位置 | 覆蓋內容 |
| --- | --- | --- |
| Reducer／服務 | `flowReducer.test.ts`、`mockDocumentScanner.test.ts` | 狀態轉移、失敗、逾時、離線 |
| Hooks | `useIdleTimeout.test.ts` | 閒置觸發與重置 |
| 頁面 | Scan／Review／Confirm 測試 | loading、error、offline UI |
| 整合 | `src/app/App.test.tsx` | 完整流程、掃描失敗重試、送出失敗、離線、idle |
| 端對端 | `e2e/check-in-flow.spec.ts` | 完成流程、取消＋輔助頁、重掃 |
| OCR unit／contract | `ocr-service/tests/` | MRZ、身分證 checksum、品質、readiness、queue、PII-free status |
| Server HTTP | `server/src/documentScan.test.ts` | multipart、magic bytes、rate limit、circuit breaker、schema、CORS |
| 覆蓋率 | `npm run test:coverage` | v8；門檻 80% |

E2E 設定重點（`playwright.config.ts`）：

- 自動啟動 `npm run dev -- --port 5173`
- 視窗：`390 × 844`（直式 kiosk 近似）
- 瀏覽器專案：Chromium

修改介面後建議至少執行：

```bash
npm test
npm run test:server
npm run test:ocr
npm run lint
npm run build
npm run e2e
```

目前本機驗證結果（2026-07-20 PaddleOCR 整合後）：

| 檢查 | 結果 |
| --- | --- |
| `npm test` | 65 項通過 |
| `npm run test:server` | 13 項通過 |
| `npm run test:ocr` | 24 項通過 |
| `npm run lint` | 0 warning / 0 error |
| `npm run build` | 成功 |
| `npm run e2e` | 5 項通過 |

---

## 開發慣例

- 頁面路徑：`src/pages/<PageName>/<PageName>.tsx`。
- 共用 kiosk UI 放 `src/components/kiosk/`，避免各頁重寫 shell／主按鈕／玻璃面板。
- 狀態只透過 `checkInReducer` 更新；頁面只接 callback props。
- 新增主流程頁時需同步：
  1. `KioskPage`／`FlowStep`（`flowTypes.ts`）
  2. `CheckInAction` 與 `checkInReducer`
  3. `App.tsx` 條件渲染
  4. `ProgressSteps`（若屬主流程步驟）
  5. 元件測試與必要的 E2E

---

## 程式碼檢視摘要

以下為針對程式庫的 code review 與第一期修復進度。  
驗證基準：`npm test`、`npm run lint`、`npm run build`、`npm run test:coverage`。

### 優點

1. **領域與 UI 分離清楚**：`features/check-in` 管狀態與型別，`pages` 只負責呈現與回呼。
2. **Reducer 集中轉移**：頁面跳轉可追蹤、可測試。
3. **kiosk 殼層可重用**：`KioskShell` + tokens／layout 分層。
4. **測試金字塔**：元件流程 + reducer 單測 + 頁面邊界 + E2E 主路徑。
5. **型別約束到位**：`KioskPage`、`FlowStep`、`CheckInAction` 聯合型別完整。

### 第一期已完成（P0／P1）

StatusBar cleanup、確認頁即時時間、null identity 防護、BottomActionBar 接入、AI disabled、基礎單測、`engines`、reduced-motion 等。

### 第二期已完成（P2）

adapter、scan/submit 狀態機、離線防護、idle timeout、依賴注入、E2E 擴充。

### 第三期已完成（P3）

i18n（zh-Hant／en）、無障礙 toggle、完成倒數、font-weight 標準化。

### 第四期已完成（P4，本機可交付部分）

| # | 項目 | 狀態 |
| --- | --- | --- |
| 1 | 偏好 localStorage 持久化 | 已完成 |
| 2 | 機台設定 `machineId`／`channelCode`／env | 已完成 |
| 3 | 日文 `ja` 語系 | 已完成 |
| 4 | AI 語音協助面板（TTS + 指令 + SpeechRecognition） | 已完成 |
| 5 | 稽核事件 log（無個資） | 已完成 |
| 6 | 確認頁通道改讀設定 | 已完成 |

### 仍待處理（場域真實整合）

| # | 說明 | 建議 |
| --- | --- | --- |
| 1 | 真實 OCR／讀卡機／後端 API | 替換 `DocumentScanner`／`CheckInService` |
| 2 | 遠端錯誤上報 | 將 `auditLog` 接到 OTEL／自家 API |
| 3 | `layout.css` 拆分 | 依區塊模組化 |
| 4 | 主題／營業時段設定 | 擴充 `kioskConfig` |
| 5 | AI 完整對話 | 接 LLM／現場客服 |

### 機台環境變數

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `VITE_KIOSK_MACHINE_ID` | `KIOSK-A01` | 機台 ID（狀態列／稽核） |
| `VITE_KIOSK_CHANNEL` | `A01` | 通道代碼（確認頁） |
| `VITE_KIOSK_VENUE` | `Self Check-in` | 場地名稱 |

---

## 已知限制

- 最終報到送出仍為 **mock adapter**；證件掃描已使用真實 PaddleOCR。
- 台灣身分證第一版支援正面姓名、證號、出生日期與 checksum；不同發證版型仍需以核准資料集持續評估。
- 正式上線前仍需依實機硬體選定 tiny／small／medium，建立核准 corpus 的 exact-match／p95 基準，並固定模型 cache checksum／container digest。
- AI 語音辨識依瀏覽器 Web Speech API 支援度而定；指令按鈕隨時可用。
- 稽核事件僅記憶體／console（dev），尚未上報遠端。
- 偏好存 localStorage（locale／無障礙），證件資料不落地。
- 無 SPA router；畫面由 reducer 的 `page` 驅動。

---

## 後續優化路線

### 第一～四期（原型可展示）— 已完成

見上方完成表。

### 下一階段：真實場域

1. 替換 mock check-in service 為實際後端 API。
2. 稽核上報與漏斗儀表板。
3. 遠端設定下發（機台、主題、時段）。
4. 個資合規審查與自動清除策略強化。

### 建議優先順序

```text
P0～P4  原型能力 — 已完成
Next    真實硬體／API + 遠端觀測
```

---

## 授權

私人原型（`package.json`：`"private": true`）。未指定開源授權。
