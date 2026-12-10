import type { DiscoveryCollection } from "@alterneko/contracts";
import type { App, McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { Actor } from "./avatar/actor.ts";
import { resolveAppearance } from "./avatar/appearance.ts";
import { SharedVrmSource } from "./avatar/vrm-loader.ts";
import { readConfig } from "./config.ts";
import { DiscoveryView, type ViewState } from "./discovery/view.ts";
import { readMockCollection } from "./mocks/mock-source.ts";
import { Choreography } from "./scene/choreography.ts";
import { Stage, type FrameStats } from "./scene/stage.ts";
import {
  connectToHost,
  parseCollection,
  type CollectionResult,
} from "./tools/host.ts";

/** ① ただいま の手を振る時間。終わったら一覧か詳細へ進む */
const WELCOME_SECONDS = 2.4;

const config = readConfig();
const reducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

const stageElement = document.getElementById("stage") as HTMLElement;
const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const statusElement = document.getElementById("status") as HTMLElement;
const discoveryElement = document.getElementById("discovery") as HTMLElement;
const debugElement = document.getElementById("debug") as HTMLElement;
const displayModeButton = document.getElementById(
  "display-mode",
) as HTMLButtonElement;

document.documentElement.style.setProperty(
  "--stage-height",
  `${config.stageHeight}px`,
);

const debugLines = new Map<string, string>();
let debugVisible = config.debug;
const setDebug = (key: string, value: string) => {
  debugLines.set(key, value);
  if (!debugVisible) return;
  debugElement.hidden = false;
  debugElement.textContent = [...debugLines]
    .map(([name, line]) => `${name}: ${line}`)
    .join("\n");
};
// ホストの中では URL パラメーターを使えないので、Shift+D で計測の表示を切り替える
document.addEventListener("keydown", (event) => {
  if (event.key === "D" && event.shiftKey) {
    debugVisible = !debugVisible;
    debugElement.hidden = !debugVisible;
    setDebug("debug", "on");
  }
});

let started = false;

const start = (result: CollectionResult) => {
  // Claude などは同じビューに結果を 1 回だけ渡す想定。2 回目以降は無視する
  if (started) return;
  started = true;
  if (!result.ok) {
    // 舞台は出さず、文章の場所に理由だけを出す。発見の中身を推測で補わない
    stageElement.hidden = true;
    const message = document.createElement("p");
    message.textContent = result.reason;
    discoveryElement.replaceChildren(message);
    return;
  }
  statusElement.textContent = "";
  // 文章は 3D の読み込みを待たずに最初から出す
  const view = new DiscoveryView(discoveryElement, result.collection);
  void startStage(result.collection, view).catch((error: unknown) => {
    // WebGL が使えないなど。文章は残し、舞台だけを隠す
    console.error(error);
    stageElement.hidden = true;
    setDebug("stage", `失敗: ${String(error)}`);
  });
};

const startStage = async (
  collection: DiscoveryCollection,
  view: DiscoveryView,
) => {
  const stage = new Stage(canvas);
  stage.onStats = (stats: FrameStats) =>
    setDebug(
      "frame",
      `${stats.running ? "描画中" : "停止中"} ${stats.fps.toFixed(0)}fps calls=${stats.calls} tris=${stats.triangles} tex=${stats.textures} geo=${stats.geometries}`,
    );

  const viewer = new Actor(
    resolveAppearance(collection.viewerAvatar.appearancePresetId),
    reducedMotion,
  );
  const partners = collection.discoveries.map(
    (item) =>
      new Actor(
        resolveAppearance(item.sourceAvatar.appearancePresetId),
        reducedMotion,
      ),
  );
  // 負荷テスト用の猫。本物の発見とは関係なく、ホストの外でだけ出す
  const extras = config.isEmbedded
    ? []
    : Array.from(
        { length: config.stressCount },
        (_, index) =>
          new Actor(
            resolveAppearance(index % 2 === 0 ? "white-plain" : "pink-ribbon"),
            reducedMotion,
          ),
      );
  extras.forEach((actor, index) => {
    actor.root.position.set(
      -2.2 + (index % 6) * 0.9,
      0,
      -2.2 - Math.floor(index / 6) * 0.9,
    );
  });
  const actors = [viewer, ...partners, ...extras];
  actors.forEach((actor) => stage.add(actor));

  const choreography = new Choreography(stage, viewer, partners);
  const applyState = (state: ViewState) => {
    if (state.kind === "list") {
      choreography.showList();
    } else if (state.relevanceShown) {
      choreography.select(state.index);
      choreography.turnToViewer();
    } else {
      choreography.select(state.index);
    }
  };
  stage.onPick = (actor) => {
    const index = partners.indexOf(actor);
    if (index >= 0) view.select(index);
  };

  await loadAvatars(actors);

  // ① ただいま → ② 一覧 か ④ 詳細
  choreography.welcome();
  let welcomeDone = false;
  view.onChange = (state) => {
    // ただいまの途中で選ばれたら、すぐにその場面へ進む
    welcomeDone = true;
    applyState(state);
  };
  window.setTimeout(
    () => {
      if (!welcomeDone) applyState(view.current);
      welcomeDone = true;
    },
    reducedMotion ? 0 : WELCOME_SECONDS * 1000,
  );
};

const loadAvatars = async (actors: Actor[]) => {
  if (!config.avatarUrl) {
    actors.forEach((actor) => actor.showSilhouette());
    setDebug("vrm", "なし (シルエット)");
    return;
  }
  const source = new SharedVrmSource(config.avatarUrl);
  try {
    statusElement.textContent = "猫を呼んでいます…";
    await source.fetch((ratio) => {
      statusElement.textContent = `猫を呼んでいます… ${Math.round(ratio * 100)}%`;
    });
    for (const actor of actors) {
      actor.setVrm(
        await source.instantiate(actor.appearance, config.accessoryOverride),
      );
    }
    statusElement.textContent = "";
    const { bytes, fetchMs, parseMs, sharedTextures } = source.stats;
    setDebug(
      "vrm",
      `${(bytes / 1048576).toFixed(2)}MB fetch=${fetchMs.toFixed(0)}ms parse=${parseMs.map((ms) => ms.toFixed(0)).join("/")}ms 共有したテクスチャ=${sharedTextures}`,
    );
  } catch (error) {
    // 読めなかったら、プリセットの色のシルエットにする。文章は変えない
    console.error(error);
    statusElement.textContent = "";
    actors.forEach((actor) => actor.showSilhouette());
    setDebug("vrm", `失敗 (シルエット): ${String(error)}`);
  }
};

const applyHostContext = (app: App, context: McpUiHostContext) => {
  if (context.theme) document.documentElement.dataset.theme = context.theme;
  if (context.availableDisplayModes) {
    displayModeButton.hidden =
      !context.availableDisplayModes.includes("fullscreen");
  }
  if (context.displayMode) {
    const isFullscreen = context.displayMode === "fullscreen";
    document.body.classList.toggle("fullscreen", isFullscreen);
    displayModeButton.textContent = isFullscreen ? "元に戻す" : "全画面";
  }
  setDebug(
    "host",
    `mode=${context.displayMode ?? "?"} container=${JSON.stringify(context.containerDimensions ?? {})}`,
  );
  displayModeButton.onclick = async () => {
    const isFullscreen = document.body.classList.contains("fullscreen");
    const result = await app.requestDisplayMode({
      mode: isFullscreen ? "inline" : "fullscreen",
    });
    applyHostContext(app, { displayMode: result.mode });
  };
};

if (config.isEmbedded) {
  statusElement.textContent = "持ち帰ったものを確かめています…";
  await connectToHost(start, applyHostContext);
} else {
  const params = new URLSearchParams(location.search);
  start(parseCollection(readMockCollection(params.get("fixture"))));
}
