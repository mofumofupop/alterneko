import type { DiscoveryCollection } from "@alterneko/contracts";
import {
  applyDocumentTheme,
  type McpUiTheme,
} from "@modelcontextprotocol/ext-apps";
import { Actor } from "./avatar/actor.ts";
import {
  resolveAppearance,
  type ResolvedAppearance,
} from "./avatar/appearance.ts";
import { loadVrm, loadVrmAnimation } from "./avatar/loader.ts";
import {
  fontStylesheetUrl,
  MOTION_ROLES,
  motionUrl,
  readAssetOriginMeta,
  resolveAssetConfig,
  type MotionRole,
} from "./config.ts";
import { createPortraits } from "./avatar/portrait.ts";
import { mountLogo } from "./brand/logo.ts";
import { renderDiscoveryCards, renderError } from "./discovery/view.ts";
import { consoleChatBridge, fixtureFor } from "./mocks/fixtures.ts";
import { canUseWebGL, createStage, type Stage } from "./scene/stage.ts";
import { partnersOnStage } from "./scene/cast.ts";
import type { Spot } from "./scene/world.ts";
import { parseThemeParam, resolveTheme } from "./theme.ts";
import {
  continueInChat,
  singleFlight,
  toContinuedDiscovery,
  type ChatBridge,
  type ContinuedDiscovery,
} from "./tools/continue-in-chat.ts";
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
const rowsElement = query("#rows");
mountLogo(query("#logo"));

// iframe の外 (開発サーバーを直接開いたとき) だけ、fixture と URL パラメーターを使う
const isStandalone = window.parent === window;
const config = resolveAssetConfig({
  metaOrigin: readAssetOriginMeta(document),
  envBaseUrl: import.meta.env.VITE_AVATAR_URL,
  isDev: import.meta.env.DEV,
  isStandalone,
  location: window.location,
});
// LINE Seed JP は App の HTML に埋め込まず、server から読む (ADR-036)。
// 読めなくても (取得元がない、ホストの CSP が止めた、など)、style.css の後ろの書体で出る。
// fontsource の CSS は font-display: swap なので、読み込みのあいだも文字は出る。
const fontUrl = fontStylesheetUrl(config);
if (fontUrl) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = fontUrl.href;
  link.addEventListener("error", () => {
    console.warn("LINE Seed JP を読めなかったので、端末の書体で出します");
  });
  document.head.append(link);
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// 一覧を描き直しても、チャットに送るのは同時に 1 件だけにする (updateModelContext は前の文脈を上書きする)
const sendToChat = singleFlight(
  (chat: ChatBridge, discovery: ContinuedDiscovery) =>
    continueInChat(chat, discovery),
);

// WebGL が使えなければ、アイコンは色の四角のままにする
const portraits = canUseWebGL() ? createPortraits() : null;

let stage: Stage | null = null;
let actors: Actor[] = [];
/** 発見の id から、その発見を持ち帰った相手の猫を引く。舞台に立たない発見 (掲示板と見本) は入らない */
let partnerActors = new Map<string, Actor>();

const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
const themeOverride =
  import.meta.env.DEV && isStandalone
    ? parseThemeParam(new URLSearchParams(window.location.search).get("theme"))
    : undefined;
let hostTheme: McpUiTheme | undefined;
const currentTheme = () =>
  resolveTheme({
    override: themeOverride,
    host: hostTheme,
    prefersDark: prefersDark.matches,
  });
/** 画面の色と 3D の舞台をいまのテーマに合わせる。舞台は作り直さず、色だけを変える */
const applyTheme = () => {
  const theme = currentTheme();
  applyDocumentTheme(theme);
  stage?.world.setTheme(theme);
};
applyTheme();
prefersDark.addEventListener("change", applyTheme);

/** VRM と VRMA を読み、最初のモーションを始める。失敗してもシルエットか静止の姿勢で残す */
const dress = async (
  actor: Actor,
  appearance: ResolvedAppearance,
  firstRole: MotionRole,
  currentStage: Stage,
) => {
  if (!appearance.vrmUrl) return;
  try {
    const vrm = await loadVrm(appearance.vrmUrl, appearance.parts);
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

const STAGE_UNSUPPORTED_TEXT = "この環境では 3D を表示できません";

const showStage = (collection: DiscoveryCollection) => {
  stage?.dispose();
  stage = null;
  actors = [];
  partnerActors = new Map();
  stageElement.hidden = false;
  // WebGL がなくても舞台の場所は残し、3D を出せないことを伝える (Figma の UI 決定版の ③)
  if (!canUseWebGL()) {
    stageElement.classList.add("is-unsupported");
    stageElement.removeAttribute("aria-hidden");
    stageElement.textContent = STAGE_UNSUPPORTED_TEXT;
    return;
  }
  stageElement.classList.remove("is-unsupported");
  stageElement.setAttribute("aria-hidden", "true");
  stageElement.replaceChildren();

  const viewerAppearance = resolveAppearance(
    collection.viewerAvatar.appearancePresetId,
    config,
  );
  const partners = partnersOnStage(collection);
  const currentStage = createStage(
    stageElement,
    partners.length,
    currentTheme(),
  );
  stage = currentStage;
  const { world } = currentStage;

  /** 猫をワールドの場所に立たせ、足元に影を付ける */
  const place = (actor: Actor, spot: Spot) => {
    actor.root.position.copy(spot.position);
    actor.root.rotation.y = spot.yaw;
    world.addBlobShadow(actor.root);
    currentStage.scene.add(actor.root);
    return actor;
  };

  const viewer = place(new Actor(viewerAppearance.label), world.viewerSpot);
  const partnerSpots = world.partnerSpots(partners.length);
  const partnerCasts = partners.map((discovery, index) => {
    const appearance = resolveAppearance(
      discovery.sourceAvatar.appearancePresetId,
      config,
    );
    const spot = partnerSpots[index];
    if (!spot) throw new Error("相手の猫の場所が足りません");
    return {
      discoveryId: discovery.id,
      actor: place(new Actor(appearance.label), spot),
      appearance,
    };
  });
  actors = [viewer, ...partnerCasts.map(({ actor }) => actor)];
  partnerActors = new Map(
    partnerCasts.map(({ discoveryId, actor }) => [discoveryId, actor]),
  );
  currentStage.onFrame((delta) => {
    for (const actor of actors) actor.update(delta);
  });

  // 本人の猫は帰ってきて手を振り、相手の猫は奥で待つ (ADR-015 の「ただいま」)
  void dress(viewer, viewerAppearance, "wave", currentStage);
  for (const { actor, appearance } of partnerCasts) {
    void dress(actor, appearance, "idle", currentStage);
  }
};

/**
 * カードを開いたら、その発見を持ち帰った相手の猫が手を振る (ADR-041)。
 * 会話の再生ではなく、ご主人の操作に応える演出。掲示板と見本の発見には舞台の猫がいないので、何もしない。
 * VRM や VRMA をまだ読めていないときも、play が何もしないだけで済む
 */
const greetFrom = (discovery: DiscoveryCollection["discoveries"][number]) => {
  if (reducedMotion.matches) return;
  partnerActors.get(discovery.id)?.play("wave");
};

const showError = (reason: string) => {
  stage?.dispose();
  stage = null;
  actors = [];
  partnerActors = new Map();
  stageElement.hidden = true;
  renderError(rowsElement, reason);
};

const show = (result: CollectionResult, chat: ChatBridge | null = null) => {
  if (!result.ok) {
    showError(result.reason);
    return;
  }
  const { collection } = result;
  renderDiscoveryCards(rowsElement, collection, {
    onOpen: greetFrom,
    onContinue: chat
      ? (discovery) => sendToChat(chat, toContinuedDiscovery(discovery))
      : undefined,
    portraitOf: portraits
      ? (discovery) => {
          // 見本には猫がいないので、アイコンは置き場所の色だけにする
          if (discovery.origin === "sample") return null;
          const { vrmUrl, parts } = resolveAppearance(
            discovery.sourceAvatar.appearancePresetId,
            config,
          );
          return vrmUrl ? portraits(vrmUrl, parts) : null;
        }
      : undefined,
  });
  showStage(collection);
};

reducedMotion.addEventListener("change", () => {
  for (const actor of actors) {
    if (reducedMotion.matches) actor.stopMotion();
    else actor.play("idle");
  }
});

if (isStandalone) {
  // fixture は開発サーバーで開いたときだけ読む。本番のビルドで出すと、起きていない発見が本物に見える (AGENTS.md)
  if (import.meta.env.DEV) {
    const params = new URLSearchParams(window.location.search);
    show(
      parseCollection(fixtureFor(params.get("fixture"))),
      // ?chat=mock で「話し続ける」のボタンを出し、ホストに送る中身をコンソールに出す
      params.get("chat") === "mock" ? consoleChatBridge : null,
    );
  } else {
    // 親のウィンドウがないので、ホストと初期化できない
    showError("AI チャットの中で開いてください");
  }
} else {
  connectToHost(show, (theme) => {
    hostTheme = theme;
    applyTheme();
  }).catch((error: unknown) => {
    console.error("ホストとの初期化に失敗しました", error);
    showError("発見を表示できませんでした");
  });
}
