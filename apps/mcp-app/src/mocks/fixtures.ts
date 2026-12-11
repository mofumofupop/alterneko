import single from "@alterneko/contracts/fixtures/discovery-collection-single.json";
import two from "@alterneko/contracts/fixtures/discovery-collection.json";
import five from "@alterneko/contracts/fixtures/discovery-collection-five.json";

/**
 * ホストの外で開いたときだけ使う、contracts の fixture。
 * `?fixture=single|two|five|invalid|unknown-preset` で切り替える。省くと single。
 * ホストの中ではここを読まない。
 */
export const fixtureFor = (name: string | null): unknown => {
  switch (name) {
    case "two":
      return two;
    case "five":
      return five;
    case "invalid":
      return { discoveries: "スキーマに合わない入力" };
    case "unknown-preset":
      return {
        ...single,
        discoveries: single.discoveries.map((discovery) => ({
          ...discovery,
          sourceAvatar: {
            ...discovery.sourceAvatar,
            appearancePresetId: "not-in-manifest",
          },
        })),
      };
    default:
      return single;
  }
};
