import two from "@alterneko/contracts/fixtures/discovery-collection.json";
import five from "@alterneko/contracts/fixtures/discovery-collection-five.json";
import single from "@alterneko/contracts/fixtures/discovery-collection-single.json";

/**
 * ホストの外でビューを開いたときに使う、contracts の fixture。
 * ホストの中では使わない (fixture を本物の発見として見せないため)。
 * `?fixture=single|two|five|invalid|unknown-preset` で切り替える。
 */
export const readMockCollection = (name: string | null): unknown => {
  switch (name) {
    case "two":
      return two;
    case "five":
      return five;
    case "invalid":
      // スキーマに合わない入力で、検証に落ちたときの表示を確かめる
      return { discoveries: [] };
    case "unknown-preset":
      // マニフェストにないプリセットでも文章が読めるかを確かめる
      return {
        ...single,
        discoveries: single.discoveries.map((item) => ({
          ...item,
          sourceAvatar: {
            ...item.sourceAvatar,
            appearancePresetId: "not-in-manifest",
          },
        })),
      };
    default:
      return single;
  }
};
