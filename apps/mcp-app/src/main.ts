import type { DiscoveryCollection } from "@alterneko/contracts";
import { Actor } from "./avatar/actor.ts";
import {
  resolveAppearance,
  type ResolvedAppearance,
} from "./avatar/appearance.ts";
import { loadVrm, loadVrmAnimation } from "./avatar/loader.ts";
import {
  MOTION_ROLES,
  motionUrl,
  resolveAssetConfig,
  type MotionRole,
} from "./config.ts";
import {
  renderDiscoveries,
  renderError,
  renderGreeting,
} from "./discovery/view.ts";
import { fixtureFor } from "./mocks/fixtures.ts";
import { canUseWebGL, createStage, type Stage } from "./scene/stage.ts";
import {
  connectToHost,
  parseCollection,
  type CollectionResult,
} from "./tools/host.ts";
import "./style.css";

const query = <T extends HTMLElement>(selector: string) => {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`${selector} がありません`);
  return node;
};
const stageElement = query("#stage");
const greetingElement = query("#greeting");
const discoveriesElement = query("#discoveries");

// iframe の外 (開発サーバーを直接開いたとき) だけ、fixture と URL パラメーターを使う
const isStandalone = window.parent === window;
const config = resolveAssetConfig({
  envBaseUrl: import.meta.env.VITE_AVATAR_URL,
  isDev: import.meta.env.DEV,
  isStandalone,
  location: window.location,
});
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let stage: Stage | null = null;
let actors: Actor[] = [];

/** VRM と VRMA を読み、最初のモーションを始める。失敗してもシルエットか静止の姿勢で残す */
const dress = async (
  actor: Actor,
  appearance: ResolvedAppearance,
  firstRole: MotionRole,
  currentStage: Stage,
) => {
  if (!appearance.vrmUrl) return;
  try {
    const vrm = await loadVrm(appearance.vrmUrl);
    // 読み込みのあいだに別の結果が届いて舞台が作り直されていたら、何もしない
    if (stage !== currentStage) return;
    actor.setVrm(vrm, currentStage.camera);
  } catch (error) {
    console.warn("VRM を読めなかったので、シルエットで出します", error);
    return;
  }
  await Promise.all(
    MOTION_ROLES.map(async (role) => {
      const url = motionUrl(config, role);
      if (!url) return;
      try {
        actor.addMotion(role, await loadVrmAnimation(url));
      } catch (error) {
        console.warn(`VRMA (${role}) を読めませんでした`, error);
      }
    }),
  );
  if (stage !== currentStage || reducedMotion.matches) return;
  if (!actor.play(firstRole)) actor.play("idle");
};

const showStage = (collection: DiscoveryCollection) => {
  stage?.dispose();
  stage = null;
  actors = [];
  if (!canUseWebGL()) {
    stageElement.hidden = true;
    return;
  }
  stageElement.hidden = false;
  const currentStage = createStage(stageElement);
  stage = currentStage;

  const viewerAppearance = resolveAppearance(
    collection.viewerAvatar.appearancePresetId,
    config,
  );
  // いまは最初の相手 1 体だけを描く (#46)。2 体目以降は一覧の場面で扱う
  const [first] = collection.discoveries;
  const partnerAppearance = resolveAppearance(
    first?.sourceAvatar.appearancePresetId ?? "",
    config,
  );

  const viewer = new Actor(viewerAppearance.label);
  viewer.root.position.copy(currentStage.world.viewerSpot);
  const partner = new Actor(partnerAppearance.label);
  partner.root.position.copy(currentStage.world.partnerSpot);
  actors = [viewer, partner];
  for (const actor of actors) currentStage.scene.add(actor.root);
  currentStage.onFrame((delta) => {
    for (const actor of actors) actor.update(delta);
  });

  // 本人の猫は帰ってきて手を振り、相手の猫は奥で待つ (ADR-015 の「ただいま」)
  void dress(viewer, viewerAppearance, "wave", currentStage);
  void dress(partner, partnerAppearance, "idle", currentStage);
};

const show = (result: CollectionResult) => {
  if (!result.ok) {
    stage?.dispose();
    stage = null;
    stageElement.hidden = true;
    greetingElement.replaceChildren();
    renderError(discoveriesElement, result.reason);
    return;
  }
  const { collection } = result;
  renderGreeting(greetingElement, collection.discoveries.length);
  renderDiscoveries(
    discoveriesElement,
    collection,
    (presetId) => resolveAppearance(presetId, config).label,
  );
  showStage(collection);
};

reducedMotion.addEventListener("change", () => {
  for (const actor of actors) {
    if (reducedMotion.matches) actor.stopMotion();
    else actor.play("idle");
  }
});

if (isStandalone) {
  show(
    parseCollection(
      fixtureFor(new URLSearchParams(window.location.search).get("fixture")),
    ),
  );
} else {
  connectToHost(show).catch((error: unknown) => {
    console.error("ホストとの初期化に失敗しました", error);
    renderError(discoveriesElement, "発見を表示できませんでした");
  });
}
