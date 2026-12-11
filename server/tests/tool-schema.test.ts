import { describe, expect, it, vi } from "vitest";
import * as z from "zod/v4";
import { cacheToolSchema } from "../src/mcp/tool-schema.ts";

const TARGET = { target: "draft-2020-12" } as const;

// MCP の SDK はリクエストごとにサーバーを作り、tools/list と tools/call のたびにスキーマを JSON Schema に変換する (#61)。
describe("cacheToolSchema", () => {
  it("同じスキーマには同じものを返すので、リクエストごとに作ったサーバーでも変換の結果を使い回す", () => {
    const schema = z.strictObject({ encounterId: z.string() });
    const convert = vi.spyOn(schema["~standard"].jsonSchema, "input");

    const first = cacheToolSchema(schema);
    const second = cacheToolSchema(schema);
    const json = second["~standard"].jsonSchema.input(TARGET);
    first["~standard"].jsonSchema.input(TARGET);

    expect(second).toBe(first);
    expect(convert).toHaveBeenCalledTimes(1);
    expect(json).toEqual(schema["~standard"].jsonSchema.input(TARGET));
  });

  it("入力の検証は元のスキーマのまま行う", async () => {
    const schema = z.strictObject({ text: z.string().min(1) });
    const cached = cacheToolSchema(schema);

    expect(await cached["~standard"].validate({ text: "" })).toHaveProperty(
      "issues",
    );
    expect(await cached["~standard"].validate({ text: "a" })).toEqual({
      value: { text: "a" },
    });
  });
});
