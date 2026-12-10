import { describe, expect, it } from "vitest";
import {
  DiscoveryCollectionSchema,
  DiscoveryReportSchema,
  EncounterSummarySchema,
  toolContracts,
} from "../src/index.ts";
import discoveryCollection from "../fixtures/discovery-collection.json";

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
      name: "active",
      summary: {
        ...waitingSummary,
        status: "active",
        participants: [
          ...waitingSummary.participants,
          { avatarId: "av_shiro", displayName: "しろ" },
        ],
        turnCount: 3,
      },
    },
    {
      name: "completed で発見をまだ送っていない",
      summary: {
        ...waitingSummary,
        status: "completed",
        endedAt: "2026-12-10T10:05:00Z",
        discoveriesSubmitted: false,
      },
    },
    {
      name: "completed で発見を送った",
      summary: {
        ...waitingSummary,
        status: "completed",
        endedAt: "2026-12-10T10:05:00Z",
        discoveriesSubmitted: true,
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
      name: "completed なのに failureReason がある",
      summary: {
        ...waitingSummary,
        status: "completed",
        endedAt: "2026-12-10T10:05:00Z",
        discoveriesSubmitted: false,
        failureReason: "timeout",
      },
      path: ["failureReason"],
    },
    {
      name: "completed なのに discoveriesSubmitted がない",
      summary: {
        ...waitingSummary,
        status: "completed",
        endedAt: "2026-12-10T10:05:00Z",
      },
      path: ["discoveriesSubmitted"],
    },
    {
      name: "completed でないのに discoveriesSubmitted がある",
      summary: {
        ...waitingSummary,
        status: "failed",
        endedAt: "2026-12-10T10:05:00Z",
        failureReason: "timeout",
        discoveriesSubmitted: false,
      },
      path: ["discoveriesSubmitted"],
    },
    {
      name: "終わっていないのに endedAt がある",
      summary: { ...waitingSummary, endedAt: "2026-12-10T10:05:00Z" },
      path: ["endedAt"],
    },
    {
      name: "終わったのに endedAt がない",
      summary: {
        ...waitingSummary,
        status: "completed",
        discoveriesSubmitted: false,
      },
      path: ["endedAt"],
    },
    {
      name: "時刻が UTC の Z で終わらない",
      summary: { ...waitingSummary, startedAt: "2026-12-10T19:00:00+09:00" },
      path: ["startedAt"],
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

  it("show_discoveries は同じ discoveryId を 2 回受け取らない", () => {
    const item = { discoveryId: "disc_001", relevance: "衣装づくりに役立つ" };
    const result = toolContracts.show_discoveries.input.safeParse({
      items: [item, item],
    });
    expect(result.success).toBe(false);
  });
});

describe("DiscoveryReport", () => {
  const discovery = {
    id: "disc_001",
    encounterId: "enc_001",
    forAvatarId: "av_mike",
    title: "衣装のシルエット設計",
    summary: "シルエットから決める考え方を 3D の衣装づくりに応用できる",
    sourceAvatarId: "av_shiro",
    evidenceEventIds: ["evt_003"],
    verification: "unverified",
    createdAt: "2026-12-10T10:00:04Z",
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

describe("DiscoveryCollection", () => {
  const [first] = discoveryCollection.discoveries;

  it("discovery-collection は通る", () => {
    expect(
      DiscoveryCollectionSchema.safeParse(discoveryCollection).success,
    ).toBe(true);
  });

  it("同じ発見が 2 回入ると拒否される", () => {
    const result = DiscoveryCollectionSchema.safeParse({
      discoveries: [first, first],
    });
    expect(result.success).toBe(false);
  });

  it("相手のプロフィールは入れられない", () => {
    const result = DiscoveryCollectionSchema.safeParse({
      discoveries: [
        { ...first, sourceAvatar: { ...first!.sourceAvatar, publicBio: "" } },
      ],
    });
    expect(result.success).toBe(false);
  });
});
