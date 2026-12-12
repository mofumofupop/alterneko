import {
  readPalette,
  type AvatarPreview,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import {
  applyDocumentTheme,
  type McpUiTheme,
} from "@modelcontextprotocol/ext-apps";
import { Actor } from "./avatar/actor.ts";
import {
  SAMPLE_APPEARANCE_PRESET_ID,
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
import type { Spot, StageLayout } from "./scene/world.ts";
import { applyPalette } from "./preview/apply-palette.ts";
import { renderPreviewActions } from "./preview/view.ts";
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
  parseToolResult,
  type ToolResult,
} from "./tools/host.ts";
import "./style.css";

const query = <T extends HTMLElement>(selector: string) => {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`${selector} がありません`);
  return node;
};
const listElement = query("#list");
const stageElement = query("#stage");
const rowsElement = query("#rows");
const previewActionsElement = query("#preview-actions");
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
// 「この色にする」も同時に 1 件だけ送る。プレビューを描き直しても、送っている途中の 1 件と重ならないようにする
const sendPalette = singleFlight(
  applyPalette,
  "ほかの配色をチャットに送っているところです",
);

// WebGL が使えなければ、アイコンは色の四角のままにする
const portraits = canUseWebGL() ? createPortraits() : null;

let stage: Stage | null = null;
let actors: Actor[] = [];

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

/**
 * 舞台を作り直す。WebGL が使えなければ、舞台の場所に 3D を出せないことを書いて null を返す。
 * place は、猫をワールドの場所に立たせ、足元に影を付ける。
 */
const resetStage = (layout: StageLayout) => {
  stage?.dispose();
  stage = null;
  actors = [];
  stageElement.hidden = false;
  // WebGL がなくても舞台の場所は残し、3D を出せないことを伝える (Figma の UI 決定版の ③)
  if (!canUseWebGL()) {
    stageElement.classList.add("is-unsupported");
    stageElement.removeAttribute("aria-hidden");
    stageElement.textContent = STAGE_UNSUPPORTED_TEXT;
    return null;
  }
  stageElement.classList.remove("is-unsupported");
  stageElement.setAttribute("aria-hidden", "true");
  stageElement.replaceChildren();

  const currentStage = createStage(stageElement, layout, currentTheme());
  stage = currentStage;
  currentStage.onFrame((delta) => {
    for (const actor of actors) actor.update(delta);
  });
  const place = (actor: Actor, spot: Spot) => {
    actor.root.position.copy(spot.position);
    actor.root.rotation.y = spot.yaw;
    currentStage.world.addBlobShadow(actor.root);
    currentStage.scene.add(actor.root);
    actors.push(actor);
    return actor;
  };
  return { currentStage, place };
};

const showStage = (collection: DiscoveryCollection) => {
  // 出会った相手も掲示板の書き手も見分けず、一覧と同じ順に立たせる。同じ猫は 1 匹にまとめる (#112、ADR-033)
  // 見本には猫がいないので、App の中だけで初期配色の猫として立たせる。見本どうしも 1 匹にまとめる
  const cast = new Map<string, string>();
  for (const discovery of collection.discoveries) {
    const [key, presetId] =
      discovery.origin === "sample"
        ? ["sample", SAMPLE_APPEARANCE_PRESET_ID]
        : [
            discovery.sourceAvatar.avatarId,
            discovery.sourceAvatar.appearancePresetId,
          ];
    if (!cast.has(key)) cast.set(key, presetId);
  }
  const partners = [...cast.values()];
  const prepared = resetStage({
    kind: "encounter",
    partnerCount: partners.length,
  });
  if (!prepared) return;
  const { currentStage, place } = prepared;
  const { world } = currentStage;

  const viewerAppearance = resolveAppearance(
    collection.viewerAvatar.appearancePresetId,
    config,
  );
  const viewer = place(new Actor(viewerAppearance.label), world.viewerSpot);
  const partnerSpots = world.partnerSpots(partners.length);
  const partnerCasts = partners.map((presetId, index) => {
    const appearance = resolveAppearance(presetId, config);
    const spot = partnerSpots[index];
    if (!spot) throw new Error("相手の猫の場所が足りません");
    return { actor: place(new Actor(appearance.label), spot), appearance };
  });

  // 本人の猫は帰ってきて手を振り、相手の猫は奥で待つ (ADR-015 の「ただいま」)
  void dress(viewer, viewerAppearance, "wave", currentStage);
  for (const { actor, appearance } of partnerCasts) {
    void dress(actor, appearance, "idle", currentStage);
  }
};

/**
 * 配色のプレビュー (#119)。ワールドの中心に、提案した配色の猫 1 体を待機のモーションで立たせ、
 * 舞台の下に「この色にする」だけを置く。保存はしない。
 */
const showPreview = (preview: AvatarPreview, chat: ChatBridge | null) => {
  const parts = readPalette(preview.appearancePresetId);
  if (!parts) {
    showError("猫の配色を読めませんでした");
    return;
  }
  listElement.setAttribute("aria-label", "猫の配色のプレビュー");
  rowsElement.replaceChildren();
  rowsElement.hidden = true;
  renderPreviewActions(
    previewActionsElement,
    chat ? () => sendPalette(chat, parts) : undefined,
  );

  const prepared = resetStage({ kind: "center" });
  if (!prepared) return;
  const { currentStage, place } = prepared;
  const appearance = resolveAppearance(preview.appearancePresetId, config);
  const actor = place(
    new Actor(appearance.label),
    currentStage.world.centerSpot,
  );
  void dress(actor, appearance, "idle", currentStage);
};

const showError = (reason: string) => {
  stage?.dispose();
  stage = null;
  actors = [];
  stageElement.hidden = true;
  rowsElement.hidden = false;
  renderPreviewActions(previewActionsElement, undefined);
  renderError(rowsElement, reason);
};

const showDiscoveries = (
  collection: DiscoveryCollection,
  chat: ChatBridge | null,
) => {
  listElement.setAttribute("aria-label", "持ち帰った発見");
  rowsElement.hidden = false;
  renderPreviewActions(previewActionsElement, undefined);
  renderDiscoveryCards(rowsElement, collection, {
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

const show = (result: ToolResult, chat: ChatBridge | null = null) => {
  if (!result.ok) {
    showError(result.reason);
    return;
  }
  if (result.view === "avatar-preview") showPreview(result.preview, chat);
  else showDiscoveries(result.collection, chat);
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
      parseToolResult(fixtureFor(params.get("fixture"))),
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
    showError("表示できませんでした");
  });
}
