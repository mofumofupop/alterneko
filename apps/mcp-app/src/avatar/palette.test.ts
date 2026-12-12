import { it, expect } from "vitest";
import { paintIris, paintFabric } from "./palette.ts";

it("虹彩のグラデーションを変えても瞳孔と光点と肌には触れない", () => {
  const fixed = [36, 95, 103, 255, 255, 255, 252, 255, 255, 237, 221, 255];
  const data = new Uint8ClampedArray([
    ...fixed,
    64,
    147,
    155,
    255,
    117,
    218,
    208,
    255,
    182,
    249,
    218,
    255,
  ]);
  paintIris(data, [220, 60, 100]);
  expect(Array.from(data.subarray(0, 12))).toEqual(fixed);
  expect(data[12]).toBeLessThan(data[16]);
  expect(data[16]).toBeLessThan(data[20]);
  expect(data[16]).toBeGreaterThan(data[17]);
});
it("ポケットの印と耳のラインだけを同じ色にする", () => {
  const data = new Uint8ClampedArray([
    37, 212, 200, 255, 2, 219, 201, 255, 218, 235, 241, 255,
  ]);
  paintFabric(data, [0, 0, 0], [218, 235, 241], [255, 120, 80], false, true);
  expect([...data]).toEqual([
    255, 120, 80, 255, 255, 120, 80, 255, 218, 235, 241, 255,
  ]);
});
