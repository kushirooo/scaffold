import test from "node:test";
import assert from "node:assert/strict";
import {
  IMPACT_ACTION_LABELS,
  IMPACT_STATUS_LABELS,
  MAX_IMPACT_FILES,
  MAX_IMPACT_FILE_SIZE_BYTES,
  formatActorRoleLabel,
  formatFundsRaised,
  formatImpactChangeValue,
  formatImpactStatusLine,
  formatImpactTimelineLabel,
  getImpactStatusStyles,
} from "./impact.ts";

test("labels match Sprint 4 API contract §2 and §17.5", () => {
  assert.equal(IMPACT_STATUS_LABELS.PENDING, "Waiting for verification");
  assert.equal(IMPACT_STATUS_LABELS.VERIFIED, "Verified by Admin");
  assert.equal(IMPACT_ACTION_LABELS.CREATED, "Recorded");
  assert.equal(IMPACT_ACTION_LABELS.UNVERIFIED, "Verification removed");
  assert.equal(formatActorRoleLabel("ADMIN"), "Admin");
  assert.equal(formatActorRoleLabel("PROJECT_MANAGER"), "Project manager");
});

test("limits match contract §9.3", () => {
  assert.equal(MAX_IMPACT_FILES, 5);
  assert.equal(MAX_IMPACT_FILE_SIZE_BYTES, 5 * 1024 * 1024);
});

test("status style helper returns distinct Tailwind classes", () => {
  assert.notEqual(
    getImpactStatusStyles("VERIFIED"),
    getImpactStatusStyles("PENDING"),
  );
});

test('formatImpactTimelineLabel formats "Mon YYYY: title"', () => {
  assert.equal(
    formatImpactTimelineLabel("2024-01-15", "Helped 50 students"),
    "Jan 2024: Helped 50 students",
  );
  assert.equal(
    formatImpactTimelineLabel("invalid-date", "Helped 50 students"),
    "Helped 50 students",
  );
  assert.equal(
    formatImpactTimelineLabel("2024-02-01", "Opened the hall"),
    "Feb 2024: Opened the hall",
  );
});

test("formatImpactStatusLine includes verified date when available", () => {
  assert.equal(
    formatImpactStatusLine("PENDING", null),
    "Waiting for verification",
  );
  assert.match(
    formatImpactStatusLine("VERIFIED", "2026-12-01T04:00:00.000Z"),
    /^Verified by Admin · /,
  );
});

test("formatFundsRaised handles null and formats RM amounts", () => {
  assert.equal(formatFundsRaised(null), "—");
  assert.equal(formatFundsRaised(1500), "RM 1,500");
  assert.equal(formatFundsRaised(1250.5), "RM 1,250.5");
});

test("impact history formats old and new values without exposing internal statuses", () => {
  assert.equal(formatImpactChangeValue("beneficiaries", 0), "0");
  assert.equal(formatImpactChangeValue("fundsRaised", 1250.5), "RM 1,250.5");
  assert.equal(
    formatImpactChangeValue("status", "PENDING"),
    "Waiting for verification",
  );
  assert.equal(formatImpactChangeValue("description", null), "—");
});
