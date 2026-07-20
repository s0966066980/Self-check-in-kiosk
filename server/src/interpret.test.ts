import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fallbackInterpret } from "./interpret.js";

describe("fallbackInterpret", () => {
  it("maps multilingual start commands", () => {
    assert.equal(
      fallbackInterpret({ transcript: "開始報到", locale: "zh-Hant", page: "welcome" })
        .command,
      "start",
    );
    assert.equal(
      fallbackInterpret({ transcript: "start check-in", locale: "en", page: "welcome" })
        .command,
      "start",
    );
  });

  it("returns none for unmatched input", () => {
    const result = fallbackInterpret({
      transcript: "打開電視",
      locale: "zh-Hant",
      page: "welcome",
    });
    assert.equal(result.command, "none");
    assert.equal(result.source, "fallback");
  });

  it("preserves requestedModel and error on fallback", () => {
    const result = fallbackInterpret(
      { transcript: "開始報到", locale: "zh-Hant", page: "welcome" },
      { requestedModel: "missing:model", error: "HTTP 404" },
    );
    assert.equal(result.command, "start");
    assert.equal(result.requestedModel, "missing:model");
    assert.equal(result.error, "HTTP 404");
    assert.equal(result.model, null);
  });
});
