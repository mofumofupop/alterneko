import { it, expect } from "vitest";
import { paintIris, paintFabric } from "./palette.ts";

it("虹彩のグラデーションを変えても光点と肌とまつげには触れない", () => {
  const fixed = [48, 54, 65, 255, 255, 255, 252, 255, 255, 237, 221, 255];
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
it.each([
  [217, 35, 61],
  [0, 0, 0],
  [8, 8, 8],
  [113, 69, 216],
])("虹彩が %i,%i,%i でも縁と瞳孔は同系の暗色になる", (r, g, b) => {
  const pixels = new Uint8ClampedArray([
    51, 86, 95, 255, 36, 95, 103, 255, 64, 147, 155, 255, 117, 218, 208, 255,
  ]);
  paintIris(pixels, [r, g, b]);
  for (let k = 0; k < 3; k++) {
    expect(pixels[k]).toBeLessThan(pixels[4 + k]);
    expect(pixels[4 + k]).toBeLessThan(pixels[8 + k]);
    expect(pixels[8 + k]).toBeLessThan(pixels[12 + k]);
  }
  for (const i of [0, 4]) {
    expect(Math.sign(pixels[i] - pixels[i + 2])).toBe(Math.sign(r - b));
  }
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
