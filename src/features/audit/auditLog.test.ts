import { describe, expect, it } from "vitest";
import { createAuditLog } from "./auditLog";

describe("createAuditLog", () => {
  it("records events with machine metadata and no identity PII fields", () => {
    const log = createAuditLog({
      machineId: "KIOSK-TEST",
      channelCode: "B02",
    });

    log.append("CHECK_IN_STARTED", { page: "scan" });
    log.append("SCAN_SUCCEEDED", {
      page: "scan",
      meta: { documentType: "護照" },
    });

    const events = log.list();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      type: "CHECK_IN_STARTED",
      machineId: "KIOSK-TEST",
      channelCode: "B02",
      page: "scan",
    });
    expect(JSON.stringify(events)).not.toMatch(/CHEN|7812|fullName/);
  });
});
