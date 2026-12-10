import { describe, expect, it } from "vitest";
import { OwnerIdSchema } from "../src/index.ts";

describe("OwnerIdSchema", () => {
  it("own_ と UUID の ID を受け付ける", () => {
    expect(
      OwnerIdSchema.safeParse("own_0f8fad5b-d9cb-469f-a165-70867728950e")
        .success,
    ).toBe(true);
  });

  it.each(["", "own_", "user-123", "av_mike"])(
    "接頭辞が own_ でない %j は受け付けない",
    (value) => {
      expect(OwnerIdSchema.safeParse(value).success).toBe(false);
    },
  );
});
