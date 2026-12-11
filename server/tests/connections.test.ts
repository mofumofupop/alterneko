import { OwnerIdSchema } from "@alterneko/contracts";
import type {
  GrantSummary,
  OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { describe, expect, it } from "vitest";
import {
  listConnections,
  revokeConnection,
} from "../src/identity/connections.ts";
import { grantUserId } from "../src/identity/grants.ts";

const viewer = {
  ownerId: OwnerIdSchema.parse("own_mike"),
  grantId: "grant-claude",
};

/**
 * OAUTH_KV の代わりに、グラントを配列で持つ OAuthHelpers。
 * listUserGrants は 1 件ずつページに分けて返し、ページをたどらないと全部を読めないようにする。
 */
const createGrantStore = async ({ sameSecond = false } = {}) => {
  const userId = await grantUserId(viewer.ownerId);
  const grant = (
    id: string,
    createdAt: number,
    metadata: unknown,
    owner = userId,
  ): GrantSummary => ({
    id,
    clientId: `https://${id}.example/client.json`,
    userId: owner,
    scope: [],
    metadata,
    createdAt,
  });
  const grants = [
    grant("grant-chatgpt", sameSecond ? 1_765_400_100 : 1_765_400_200, {
      clientName: "ChatGPT",
    }),
    grant("grant-claude", 1_765_400_100, { clientName: "Claude" }),
    grant("grant-inspector", 1_765_400_300, {}),
    grant("grant-other-user", 1_765_400_000, {}, "someone-else"),
  ];
  const oauth = {
    listUserGrants: async (id: string, options?: { cursor?: string }) => {
      const mine = grants.filter((item) => item.userId === id);
      const index = Number(options?.cursor ?? 0);
      return {
        items: mine.slice(index, index + 1),
        cursor: index + 1 < mine.length ? String(index + 1) : undefined,
      };
    },
    revokeGrant: async (grantId: string, id: string) => {
      const index = grants.findIndex(
        (item) => item.id === grantId && item.userId === id,
      );
      grants.splice(index, 1);
    },
  } as unknown as OAuthHelpers;
  return { oauth, grantIds: () => grants.map((item) => item.id) };
};

describe("listConnections", () => {
  it("閲覧者の接続だけを、つないだ順に、いまの接続に印を付けて返す", async () => {
    const { oauth } = await createGrantStore();
    expect(await listConnections(oauth, viewer)).toEqual([
      {
        connectionId: "grant-claude",
        clientName: "Claude",
        connectedAt: new Date(1_765_400_100_000).toISOString(),
        current: true,
        revocable: false,
      },
      {
        connectionId: "grant-chatgpt",
        clientName: "ChatGPT",
        connectedAt: new Date(1_765_400_200_000).toISOString(),
        current: false,
        revocable: true,
      },
      {
        connectionId: "grant-inspector",
        clientName: "https://grant-inspector.example/client.json",
        connectedAt: new Date(1_765_400_300_000).toISOString(),
        current: false,
        revocable: true,
      },
    ]);
  });
});

describe("revokeConnection", () => {
  it("ほかの接続を取り消す", async () => {
    const { oauth, grantIds } = await createGrantStore();
    expect(await revokeConnection(oauth, viewer, "grant-chatgpt")).toEqual({
      ok: true,
    });
    expect(grantIds()).not.toContain("grant-chatgpt");
  });

  it("いまの接続は取り消さない", async () => {
    const { oauth, grantIds } = await createGrantStore();
    expect(await revokeConnection(oauth, viewer, "grant-claude")).toEqual({
      ok: false,
      reason: "current",
    });
    expect(grantIds()).toContain("grant-claude");
  });

  // コードを手に入れた人が、あとからつないだ接続で、持ち主の元の接続を取り消して締め出せないようにする (PR #40 のレビュー)。
  it("いまの接続より前につないだ接続は取り消さない", async () => {
    const { oauth, grantIds } = await createGrantStore();
    const later = { ...viewer, grantId: "grant-chatgpt" };
    expect(await revokeConnection(oauth, later, "grant-claude")).toEqual({
      ok: false,
      reason: "older",
    });
    expect(grantIds()).toContain("grant-claude");
  });

  it("同じ秒につないだ接続は、どちらが先か分からないので取り消さない", async () => {
    const { oauth, grantIds } = await createGrantStore({ sameSecond: true });
    expect(await revokeConnection(oauth, viewer, "grant-chatgpt")).toEqual({
      ok: false,
      reason: "older",
    });
    expect(grantIds()).toContain("grant-chatgpt");
  });

  it("ほかのユーザーの接続は、ないものとして取り消さない", async () => {
    const { oauth, grantIds } = await createGrantStore();
    expect(await revokeConnection(oauth, viewer, "grant-other-user")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(grantIds()).toContain("grant-other-user");
  });
});

// クライアントの名前と ID はクライアントが自分で決める値なので、list_connections の結果に長いまま入れない (PR #40 のレビュー)。
describe("listConnections の名前の長さ", () => {
  it("クライアントの名前も、名前の代わりに出す ID も 64 文字で切る", async () => {
    const userId = await grantUserId(viewer.ownerId);
    const grants: GrantSummary[] = [
      {
        id: "grant-claude",
        clientId: "https://claude.example/client.json",
        userId,
        scope: [],
        metadata: { clientName: "長".repeat(100) },
        createdAt: 1_765_400_100,
      },
      {
        id: "grant-long-id",
        clientId: `https://example.com/${"a".repeat(100)}`,
        userId,
        scope: [],
        metadata: {},
        createdAt: 1_765_400_200,
      },
    ];
    const oauth = {
      listUserGrants: async () => ({ items: grants, cursor: undefined }),
    } as unknown as OAuthHelpers;

    const names = (await listConnections(oauth, viewer)).map(
      (connection) => connection.clientName,
    );

    expect(names).toEqual([
      "長".repeat(64),
      `https://example.com/${"a".repeat(100)}`.slice(0, 64),
    ]);
  });
});

// KV の list は結果がそろうまで遅れるので、つないだ直後はいまの接続が一覧に出ないことがある (PR #40 のレビュー)。
describe("いまの接続がまだ一覧に出ていないとき", () => {
  const justConnected = { ...viewer, grantId: "grant-not-listed-yet" };

  it("listConnections は失敗せず、どの接続も取り消せないものとして返す", async () => {
    const { oauth } = await createGrantStore();
    const connections = await listConnections(oauth, justConnected);
    expect(connections).toHaveLength(3);
    expect(
      connections.every(
        (connection) => !connection.revocable && !connection.current,
      ),
    ).toBe(true);
  });

  it("revokeConnection は取り消さず、older を返す", async () => {
    const { oauth, grantIds } = await createGrantStore();
    expect(
      await revokeConnection(oauth, justConnected, "grant-inspector"),
    ).toEqual({ ok: false, reason: "older" });
    expect(grantIds()).toContain("grant-inspector");
  });
});
