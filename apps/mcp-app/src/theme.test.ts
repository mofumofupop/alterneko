import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseThemeParam, resolveTheme } from "./theme.ts";

describe("resolveTheme", () => {
  it("ホストのテーマを、端末の設定より先に使う", () => {
    expect(
      resolveTheme({ override: undefined, host: "light", prefersDark: true }),
    ).toBe("light");
    expect(
      resolveTheme({ override: undefined, host: "dark", prefersDark: false }),
    ).toBe("dark");
  });

  it("ホストが渡さなければ、端末の設定に従う", () => {
    const options = { override: undefined, host: undefined };
    expect(resolveTheme({ ...options, prefersDark: true })).toBe("dark");
    expect(resolveTheme({ ...options, prefersDark: false })).toBe("light");
  });

  it("開発用の指定を、いちばん先に使う", () => {
    expect(
      resolveTheme({ override: "dark", host: "light", prefersDark: false }),
    ).toBe("dark");
  });
});

describe("parseThemeParam", () => {
  it("light と dark だけを受け付ける", () => {
    expect(parseThemeParam("light")).toBe("light");
    expect(parseThemeParam("dark")).toBe("dark");
    expect(parseThemeParam("sepia")).toBeUndefined();
    expect(parseThemeParam(null)).toBeUndefined();
  });
});

describe("style.css", () => {
  // Vitest は CSS の import を空にするので、ファイルから読む
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  /** 最初に selector と一致したブロックで宣言している CSS 変数の名前 */
  const variablesIn = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    const block = css.slice(start, css.indexOf("}", start));
    return [...block.matchAll(/^\s*(--[\w-]+):/gm)].map(([, name]) => name);
  };

  it("ライトとダークで、同じ名前の変数を持つ", () => {
    const light = variablesIn(":root");
    expect(light).toContain("--app-bg");
    expect(variablesIn(':root[data-theme="dark"]')).toEqual(light);
  });
});
