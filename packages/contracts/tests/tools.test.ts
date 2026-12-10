import { describe, expect, it } from "vitest";
import {
  DiscoveryReportSchema,
  EncounterSummarySchema,
  toolContracts,
} from "../src/index.ts";
import happyPath from "../fixtures/happy-path.json";

const waitingSummary = {
  encounterId: "enc_002",
  status: "waiting",
  participants: [{ avatarId: "av_mike", displayName: "みけ" }],
  startedAt: "2026-12-10T10:00:00Z",
};

const summaryIssuePaths = (input: unknown) => {
  const result = EncounterSummarySchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path);
};

describe("EncounterSummary", () => {
  it.each([
    { name: "waiting", summary: waitingSummary },
    {
      name: "completed",
      summary: {
        ...waitingSummary,
        status: "completed",
        endedAt: "2026-12-10T10:05:00Z",
      },
    },
    {
      name: "failed",
      summary: {
        ...waitingSummary,
        status: "failed",
        endedAt: "2026-12-10T10:05:00Z",
        failureReason: "no_partner",
      },
    },
  ])("$name は通る", ({ summary }) => {
    expect(summaryIssuePaths(summary)).toEqual([]);
  });

  it.each([
    {
      name: "failed なのに failureReason がない",
      summary: {
        ...waitingSummary,
        status: "failed",
        endedAt: "2026-12-10T10:05:00Z",
      },
      path: ["failureReason"],
    },
    {
      name: "終わっていないのに endedAt がある",
      summary: { ...waitingSummary, endedAt: "2026-12-10T10:05:00Z" },
      path: ["endedAt"],
    },
    {
      name: "終わったのに endedAt がない",
      summary: { ...waitingSummary, status: "completed" },
      path: ["endedAt"],
    },
  ])("$name と拒否される", ({ summary, path }) => {
    expect(summaryIssuePaths(summary)).toEqual([path]);
  });
});

describe("ツールの引数", () => {
  it.each(Object.entries(toolContracts))(
    "%s は ownerId を受け取らない",
    (_name, contract) => {
      const result = contract.input.safeParse({ ownerId: "user-123" });
      expect(result.success).toBe(false);
    },
  );
});

describe("DiscoveryReport", () => {
  const discovery = {
    ...happyPath.discoveries[0],
    encounterId: "enc_001",
    forAvatarId: "av_mike",
  };

  it("閲覧者に持ち帰った発見だけなら通る", () => {
    const result = DiscoveryReportSchema.safeParse({
      viewerAvatarId: "av_mike",
      discoveries: [discovery],
    });
    expect(result.success).toBe(true);
  });

  it("ほかの人に持ち帰った発見が混ざると拒否される", () => {
    const result = DiscoveryReportSchema.safeParse({
      viewerAvatarId: "av_shiro",
      discoveries: [discovery],
    });
    expect(result.success).toBe(false);
  });
});
