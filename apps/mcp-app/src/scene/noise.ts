// ワールドの配置に使う、決まった並びの乱数。
// 読み込むたびに景色が変わらないよう、Math.random は使わない。

/** 決まった並びの乱数 (0 以上 1 未満) */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
