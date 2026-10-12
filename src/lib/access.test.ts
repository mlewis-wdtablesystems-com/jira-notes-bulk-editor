import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { accessGranted, accessToken, codeMatches, requiredAccessCode } from "./access.ts";

const original = process.env.APP_ACCESS_CODE;

afterEach(() => {
  if (original === undefined) delete process.env.APP_ACCESS_CODE;
  else process.env.APP_ACCESS_CODE = original;
});

describe("team access", () => {
  it("leaves the sheet open when no code is configured", () => {
    delete process.env.APP_ACCESS_CODE;
    assert.equal(requiredAccessCode(), null);
    assert.equal(accessGranted(undefined), true);
  });

  it("accepts only the configured code", () => {
    process.env.APP_ACCESS_CODE = "floor-notes";
    assert.equal(codeMatches("floor-notes"), true);
    assert.equal(codeMatches("other-code"), false);
    assert.equal(accessGranted(accessToken("floor-notes")), true);
    assert.equal(accessGranted("not-the-token"), false);
  });
});
