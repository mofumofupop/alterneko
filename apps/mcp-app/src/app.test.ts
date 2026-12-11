import { describe, expect, it } from "vitest";
import { resolveAppearance, UNKNOWN_LABEL } from "./avatar/appearance.ts";
import { motionUrl, resolveAssetConfig } from "./config.ts";
import { fixtureFor } from "./mocks/fixtures.ts";
import { parseCollection } from "./tools/host.ts";

const location = (search = "") => ({
  href: `http://localhost:5174/${search}`,
  origin: "http://localhost:5174",
  search,
});

describe("resolveAssetConfig", () => {
  it("ビルドした App は VITE_AVATAR_URL だけを見る", () => {
    const config = resolveAssetConfig({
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

  it("ビルドした App で VITE_AVATAR_URL がなければ、何も取得しない", () => {
    const config = resolveAssetConfig({
      envBaseUrl: undefined,
      isDev: false,
      isStandalone: false,
      location: location(),
    });
    expect(config.baseUrl).toBeNull();
    expect(motionUrl(config, "idle")).toBeNull();
  });

  it("開発サーバーでは自分の origin から取り、直接開いたときだけ URL パラメーターで上書きできる", () => {
    const standalone = resolveAssetConfig({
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
      envBaseUrl: undefined,
      isDev: true,
      isStandalone: false,
      location: location("?vrm=/.local/a.vrm"),
    });
    expect(inHost.vrmOverride).toBeNull();
  });

  it("motions=none で VRMA を読まない", () => {
    const config = resolveAssetConfig({
      envBaseUrl: undefined,
      isDev: true,
      isStandalone: true,
      location: location("?motions=none"),
    });
    expect(motionUrl(config, "idle")).toBeNull();
  });
});

describe("resolveAppearance", () => {
  const config = resolveAssetConfig({
    envBaseUrl: "https://assets.example.com/",
    isDev: false,
    isStandalone: false,
    location: location(),
  });

  it("マニフェストのプリセットから名前と VRM の URL を引く", () => {
    const appearance = resolveAppearance("pink-ribbon", config);
    expect(appearance.known).toBe(true);
    expect(appearance.label).toBe("ピンクの毛並みとリボン");
    expect(appearance.vrmUrl?.href).toBe(
      "https://assets.example.com/avatars/runtime/default-v1.vrm",
    );
  });

  it("マニフェストにないプリセットは、VRM を読まずに「まだ知らない姿」と呼ぶ", () => {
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
