import { ASSET_ORIGIN_META_NAME } from "@alterneko/contracts";
import { describe, expect, it } from "vitest";
import { resolveAppearance, UNKNOWN_LABEL } from "./avatar/appearance.ts";
import {
  fontStylesheetUrl,
  motionUrl,
  readAssetOriginMeta,
  resolveAssetConfig,
} from "./config.ts";
import { fixtureFor } from "./mocks/fixtures.ts";
import { parseCollection, parseToolResult } from "./tools/host.ts";

const location = (search = "") => ({
  href: `http://localhost:5174/${search}`,
  origin: "http://localhost:5174",
  search,
});

describe("readAssetOriginMeta", () => {
  it("contracts の name の <meta> から origin を読む", () => {
    const selectors: string[] = [];
    const root = {
      querySelector: (selector: string) => {
        selectors.push(selector);
        return { content: "https://alterneko.example.com" };
      },
    } as unknown as ParentNode;
    expect(readAssetOriginMeta(root)).toBe("https://alterneko.example.com");
    expect(selectors).toEqual([`meta[name="${ASSET_ORIGIN_META_NAME}"]`]);
  });

  it("<meta> がなければ undefined を返す", () => {
    const root = { querySelector: () => null } as unknown as ParentNode;
    expect(readAssetOriginMeta(root)).toBeUndefined();
  });
});

describe("resolveAssetConfig", () => {
  it("server が書き込んだ origin を、VITE_AVATAR_URL と開発サーバーより先に使う", () => {
    const config = resolveAssetConfig({
      metaOrigin: "https://alterneko.example.com",
      envBaseUrl: "https://assets.example.com/base",
      isDev: true,
      isStandalone: false,
      location: location(),
    });
    expect(config.baseUrl?.href).toBe("https://alterneko.example.com/");
    expect(motionUrl(config, "wave")?.href).toBe(
      "https://alterneko.example.com/avatars/motions/wave.vrma",
    );
  });

  it("server の origin がなければ VITE_AVATAR_URL を使い、ビルドした App は URL パラメーターを見ない", () => {
    const config = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: "https://assets.example.com/base",
      isDev: false,
      isStandalone: true,
      location: location("?vrm=https://evil.example.com/x.vrm"),
    });
    expect(config.baseUrl?.href).toBe("https://assets.example.com/base/");
    expect(config.vrmOverride).toBeNull();
    expect(motionUrl(config, "wave")?.href).toBe(
      "https://assets.example.com/base/avatars/motions/wave.vrma",
    );
  });

  it("http と https でない origin は使わず、次の候補に進む", () => {
    const config = resolveAssetConfig({
      metaOrigin: "javascript:alert(1)",
      envBaseUrl: "https://assets.example.com/",
      isDev: false,
      isStandalone: false,
      location: location(),
    });
    expect(config.baseUrl?.href).toBe("https://assets.example.com/");
  });

  it("ビルドした App でどちらもなければ、何も取得しない", () => {
    const config = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: undefined,
      isDev: false,
      isStandalone: false,
      location: location(),
    });
    expect(config.baseUrl).toBeNull();
    expect(motionUrl(config, "idle")).toBeNull();
    expect(
      resolveAppearance("mint1-FFB4CC75DAD0EE96AB17495822D5CA", config).vrmUrl,
    ).toBeNull();
  });

  it("開発サーバーでは自分の origin から取り、直接開いたときだけ URL パラメーターで上書きできる", () => {
    const standalone = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: undefined,
      isDev: true,
      isStandalone: true,
      location: location("?vrm=/.local/a.vrm&motions=/.local/motions"),
    });
    expect(standalone.baseUrl?.href).toBe("http://localhost:5174/");
    expect(standalone.vrmOverride?.href).toBe(
      "http://localhost:5174/.local/a.vrm",
    );
    expect(motionUrl(standalone, "bow")?.href).toBe(
      "http://localhost:5174/.local/motions/bow.vrma",
    );

    const inHost = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: undefined,
      isDev: true,
      isStandalone: false,
      location: location("?vrm=/.local/a.vrm"),
    });
    expect(inHost.vrmOverride).toBeNull();
  });

  it("motions=none で VRMA を読まない", () => {
    const config = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: undefined,
      isDev: true,
      isStandalone: true,
      location: location("?motions=none"),
    });
    expect(motionUrl(config, "idle")).toBeNull();
  });
});

describe("fontStylesheetUrl", () => {
  it("取得元の /fonts/line-seed-jp.css を返す", () => {
    const config = resolveAssetConfig({
      metaOrigin: "https://alterneko.example.com",
      envBaseUrl: undefined,
      isDev: false,
      isStandalone: false,
      location: location(),
    });
    expect(fontStylesheetUrl(config)?.href).toBe(
      "https://alterneko.example.com/fonts/line-seed-jp.css",
    );
  });

  it("取得元がなければ読まない", () => {
    const config = resolveAssetConfig({
      metaOrigin: undefined,
      envBaseUrl: undefined,
      isDev: false,
      isStandalone: false,
      location: location(),
    });
    expect(fontStylesheetUrl(config)).toBeNull();
  });
});

describe("resolveAppearance", () => {
  const config = resolveAssetConfig({
    metaOrigin: "https://alterneko.example.com",
    envBaseUrl: undefined,
    isDev: false,
    isStandalone: false,
    location: location(),
  });

  it("配色から共通 VRM の URL を引く", () => {
    const appearance = resolveAppearance(
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
      config,
    );
    expect(appearance.known).toBe(true);
    expect(appearance.parts).toMatchObject({
      hair: "#FFB4CC",
      hoodie: "#EE96AB",
    });
    expect(appearance.label).toBe("Alterneko");
    expect(appearance.vrmUrl?.href).toBe(
      "https://alterneko.example.com/avatars/runtime/mint-v47.vrm",
    );
  });

  it("自由配色のIDから、舞台とアイコン用の5色を同じ順序で復元する", () => {
    const look = resolveAppearance(
      "mint1-0102030405060708090A0B0C0D0E0F",
      config,
    );
    expect(look.parts).toEqual({
      hair: "#010203",
      iris: "#040506",
      hoodie: "#070809",
      skirt: "#0A0B0C",
      accent: "#0D0E0F",
    });
    expect(look.vrmUrl?.pathname).toBe("/avatars/runtime/mint-v47.vrm");
  });
  it("未知の配色は、VRM を読まずに「まだ知らない姿」と呼ぶ", () => {
    const appearance = resolveAppearance("not-in-manifest", config);
    expect(appearance).toEqual({
      label: UNKNOWN_LABEL,
      vrmUrl: null,
      known: false,
    });
  });
});

describe("parseCollection", () => {
  it.each(["single", "two", "five", "unknown-preset"])(
    "fixture の %s を通す",
    (name) => {
      expect(parseCollection(fixtureFor(name)).ok).toBe(true);
    },
  );

  it("スキーマに合わない入力は、理由だけを返す", () => {
    expect(parseCollection(fixtureFor("invalid"))).toEqual({
      ok: false,
      reason: "発見のデータを読めませんでした",
    });
  });
});

describe("parseToolResult", () => {
  it("kind が avatar-preview なら、配色のプレビューとして読む", () => {
    const result = parseToolResult(fixtureFor("avatar-preview"));
    expect(result.view).toBe("avatar-preview");
    expect(result.ok).toBe(true);
  });

  it("kind がなければ、発見の一覧として読む", () => {
    const result = parseToolResult(fixtureFor("single"));
    expect(result).toMatchObject({ view: "discoveries", ok: true });
  });

  it("プレビューの形に合わなければ、理由だけを返す", () => {
    expect(
      parseToolResult({
        kind: "avatar-preview",
        appearancePresetId: "mint1-FFFFFF",
        ownerId: "owner_x",
      }),
    ).toEqual({
      view: "avatar-preview",
      ok: false,
      reason: "猫の配色を読めませんでした",
    });
  });
});
