#!/usr/bin/env node
/**
 * Ensure an ngrok tunnel points at the kiosk (port 5173) and print the public URL.
 * Safe to run while services are already up.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const KIOSK_PORT = Number(process.env.KIOSK_PORT ?? 5173);
const ADMIN_PORT = Number(process.env.ADMIN_PORT ?? 5174);
const API_PORT = Number(process.env.PORT ?? process.env.API_PORT ?? 8787);
const NGROK_API = process.env.NGROK_API ?? "http://127.0.0.1:4040";
const NGROK_BIN =
  process.env.NGROK_BIN ??
  path.join(os.homedir(), ".config/ngrok/ngrok");

function banner(lines) {
  const width = Math.max(...lines.map((l) => l.length), 40);
  const bar = "═".repeat(width + 2);
  console.log("");
  console.log(`╔${bar}╗`);
  for (const line of lines) {
    console.log(`║ ${line.padEnd(width)} ║`);
  }
  console.log(`╚${bar}╝`);
  console.log("");
}

async function fetchJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} ${text}`.trim());
  }
  if (res.status === 204) return null;
  return res.json();
}

async function listTunnels() {
  try {
    const data = await fetchJson(`${NGROK_API}/api/tunnels`);
    return data.tunnels ?? [];
  } catch {
    return null;
  }
}

function tunnelMatchesKiosk(tunnel) {
  const addr = String(tunnel?.config?.addr ?? "");
  return (
    addr.endsWith(`:${KIOSK_PORT}`) ||
    addr.includes(`localhost:${KIOSK_PORT}`) ||
    addr.includes(`127.0.0.1:${KIOSK_PORT}`)
  );
}

async function ensureAgent() {
  const existing = await listTunnels();
  if (existing !== null) return true;

  if (!existsSync(NGROK_BIN)) {
    banner([
      "ngrok 未找到",
      `預期路徑: ${NGROK_BIN}`,
      "請先安裝 ngrok 並完成 authtoken 設定",
    ]);
    return false;
  }

  console.log("[ngrok] 啟動 agent…");
  const child = spawn(
    NGROK_BIN,
    ["start", "--none", "--log", "stdout"],
    {
      detached: true,
      stdio: "ignore",
    },
  );
  child.unref();

  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 300));
    const tunnels = await listTunnels();
    if (tunnels !== null) return true;
  }

  banner(["ngrok agent 啟動逾時", `請確認 API: ${NGROK_API}`]);
  return false;
}

async function createKioskTunnel() {
  // Free plan often allows only one online endpoint — remove others first.
  const tunnels = (await listTunnels()) ?? [];
  for (const t of tunnels) {
    if (tunnelMatchesKiosk(t) && t.public_url) {
      return t.public_url;
    }
    try {
      await fetchJson(`${NGROK_API}/api/tunnels/${encodeURIComponent(t.name)}`, {
        method: "DELETE",
      });
      console.log(`[ngrok] 已移除舊隧道: ${t.name} (${t.config?.addr})`);
    } catch (error) {
      console.warn(`[ngrok] 移除隧道失敗 ${t.name}:`, error.message ?? error);
    }
  }

  // Also clear common stale names that may exist only in agent state.
  for (const stale of ["kiosk", "kiosk-main"]) {
    try {
      await fetch(`${NGROK_API}/api/tunnels/${encodeURIComponent(stale)}`, {
        method: "DELETE",
      });
    } catch {
      /* ignore */
    }
  }

  const name = `kiosk-${Date.now()}`;
  const created = await fetchJson(`${NGROK_API}/api/tunnels`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      proto: "http",
      addr: `http://127.0.0.1:${KIOSK_PORT}`,
    }),
  });

  return created.public_url;
}

async function ensureKioskTunnel() {
  // Agent API can be up before the cloud session is ready (ERR 104).
  let lastError;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      const tunnels = (await listTunnels()) ?? [];
      const hit = tunnels.find(tunnelMatchesKiosk);
      if (hit?.public_url) {
        return hit.public_url;
      }
      return await createKioskTunnel();
    } catch (error) {
      lastError = error;
      const msg = String(error?.message ?? error);
      if (msg.includes("not yet ready") || msg.includes("503")) {
        console.log(`[ngrok] 工作階段尚未就緒，重試 ${attempt}/20…`);
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      throw error;
    }
  }
  throw lastError ?? new Error("ngrok tunnel retries exhausted");
}

/**
 * Probe a local Vite/HTML service so we never label the wrong app as Admin.
 * @returns {"kiosk"|"admin"|"api"|"unknown"|"down"}
 */
async function probeService(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return "unknown";
    const contentType = res.headers.get("content-type") ?? "";
    const text = await res.text();
    if (
      text.includes("Kiosk Admin") ||
      text.includes("Ollama 語音協助") ||
      /<title>[^<]*Admin/i.test(text)
    ) {
      return "admin";
    }
    if (
      text.includes("Self Check-in Kiosk") ||
      text.includes("自助報到") ||
      text.includes("passport")
    ) {
      return "kiosk";
    }
    if (contentType.includes("json") || text.includes("kiosk-server")) {
      return "api";
    }
    return "unknown";
  } catch {
    return "down";
  }
}

async function resolveLocalLines() {
  const kioskKind = await probeService(KIOSK_PORT);
  const adminKind = await probeService(ADMIN_PORT);
  const apiOk = await fetch(`http://127.0.0.1:${API_PORT}/health`, {
    signal: AbortSignal.timeout(1500),
  })
    .then((r) => r.ok)
    .catch(() => false);

  const kioskUrl = `http://127.0.0.1:${KIOSK_PORT}`;
  const adminUrl = `http://127.0.0.1:${ADMIN_PORT}`;
  const apiUrl = `http://127.0.0.1:${API_PORT}`;

  const lines = [];
  const warnings = [];

  if (kioskKind === "kiosk") {
    lines.push(`本機 Kiosk : ${kioskUrl}`);
  } else if (kioskKind === "down") {
    lines.push(`本機 Kiosk : ${kioskUrl}  （未啟動）`);
  } else {
    lines.push(`本機 Kiosk : ${kioskUrl}  （異常: 偵測為 ${kioskKind}）`);
    warnings.push(`埠 ${KIOSK_PORT} 應為 Kiosk，請重啟 npm run dev:kiosk`);
  }

  if (adminKind === "admin") {
    lines.push(`本機 Admin : ${adminUrl}`);
  } else if (adminKind === "kiosk") {
    lines.push(`本機 Admin : ${adminUrl}  （錯誤：此埠是 Kiosk！）`);
    warnings.push(
      `埠 ${ADMIN_PORT} 被 Kiosk 佔用。請關掉多餘的 kiosk，再執行 npm run dev:admin`,
    );
  } else if (adminKind === "down") {
    lines.push(`本機 Admin : ${adminUrl}  （未啟動 → npm run dev:admin）`);
  } else {
    lines.push(`本機 Admin : ${adminUrl}  （異常: 偵測為 ${adminKind}）`);
    warnings.push(`埠 ${ADMIN_PORT} 內容不是 Admin，請重啟 admin`);
  }

  lines.push(
    apiOk
      ? `本機 API   : ${apiUrl}`
      : `本機 API   : ${apiUrl}  （未啟動 → npm run dev:server）`,
  );

  return {
    lines,
    warnings,
    adminReady: adminKind === "admin",
    adminUrl,
    apiUrl,
  };
}

async function main() {
  const ok = await ensureAgent();
  if (!ok) process.exit(1);

  try {
    const url = await ensureKioskTunnel();
    const local = await resolveLocalLines();
    banner([
      "Self Check-in Kiosk · 外網網址",
      url,
      "",
      ...local.lines,
      "ngrok 面板 : http://127.0.0.1:4040",
      "",
      url.startsWith("https://")
        ? "相機掃描: 請使用上方 HTTPS 外網網址（或本機 localhost）"
        : "⚠ 相機掃描需要 HTTPS；目前公開網址不是安全來源",
      "提示: 免費版 ngrok 首次連線可能出現警告頁，按 Visit Site 即可",
      "提示: Admin 僅本機／內網；外網隧道指向 Kiosk",
      ...local.warnings.map((w) => `⚠ ${w}`),
    ]);
    // Also print plain lines for easy copy/paste in logs.
    console.log(`PUBLIC_URL=${url}`);
    if (local.adminReady) {
      console.log(`ADMIN_URL=${local.adminUrl}`);
    } else {
      console.log(`ADMIN_URL=`);
      console.log(
        "# Admin 未就緒：npm run dev:admin  （預設 http://127.0.0.1:5174）",
      );
    }
    console.log(`API_URL=${local.apiUrl}`);
  } catch (error) {
    banner([
      "無法建立 / 取得 ngrok 隧道",
      String(error?.message ?? error),
      "請確認 kiosk 已在運行，且 ngrok authtoken 有效",
    ]);
    process.exit(1);
  }
}

main();
