import * as THREE from "three";
import type { Actor } from "../avatar/actor.ts";
import type { Stage } from "./stage.ts";

const VIEWER_SPOT = new THREE.Vector3(-1.0, 0, 1.3);
const PARTNER_ROW_Z = -0.9;
const PARTNER_STEP_Z = -0.45;
const PARTNER_GAP = 0.75;
const PARTNER_ROW_CENTER_X = 0.6;

/**
 * 場面ごとの立ち位置と向き。handoff の「場面の流れ」の案を 3D に当てはめる。
 * 本人の猫の向きで、相手から得たこと (相手を向く) とご主人にとっての意味 (振り返る) を分ける。
 */
export class Choreography {
  private readonly partnerSpots: THREE.Vector3[];

  constructor(
    private readonly stage: Stage,
    private readonly viewer: Actor | undefined,
    private readonly partners: Actor[],
  ) {
    this.partnerSpots = partners.map(
      (_, index) =>
        new THREE.Vector3(
          PARTNER_ROW_CENTER_X +
            (index - (partners.length - 1) / 2) * PARTNER_GAP,
          0,
          PARTNER_ROW_Z,
        ),
    );
    if (viewer) {
      viewer.root.position.copy(VIEWER_SPOT);
      viewer.moveTo(VIEWER_SPOT);
    }
    partners.forEach((partner, index) => {
      const spot = this.partnerSpots[index];
      if (!spot) return;
      partner.root.position.copy(spot);
      partner.moveTo(spot);
    });
  }

  /** ① ただいま。本人の猫がこちらを向いて手を振る */
  welcome() {
    this.viewer?.faceToward(this.stage.viewerAnchor.position);
    if (this.viewer) this.viewer.lookTarget = this.stage.viewerAnchor;
    this.viewer?.play("wave");
    for (const partner of this.partners) {
      partner.faceToward(this.stage.viewerAnchor.position);
      partner.lookTarget = null;
    }
  }

  /** ② 一覧。本人の猫が振り返って、奥の相手たちを紹介する */
  showList() {
    this.resetPartners();
    if (!this.viewer) return;
    const center = new THREE.Vector3(PARTNER_ROW_CENTER_X, 0, PARTNER_ROW_Z);
    this.viewer.faceToward(center);
    this.viewer.lookTarget = null;
  }

  /** ③④ 選ぶ。選んだ相手が一歩前に出て会釈し、本人の猫はその相手を見る */
  select(index: number) {
    this.resetPartners();
    const partner = this.partners[index];
    const spot = this.partnerSpots[index];
    if (!partner || !spot) return;
    partner.moveTo(new THREE.Vector3(spot.x, 0, spot.z - PARTNER_STEP_Z));
    partner.lookTarget = this.stage.viewerAnchor;
    partner.play("bow");
    if (this.viewer) {
      this.viewer.faceToward(spot);
      this.viewer.lookTarget = partner.headAnchor;
    }
  }

  /** ④ の続き。ご主人にとっての意味を読むときは、本人の猫がご主人のほうへ振り返る */
  turnToViewer() {
    if (!this.viewer) return;
    this.viewer.faceToward(this.stage.viewerAnchor.position);
    this.viewer.lookTarget = this.stage.viewerAnchor;
  }

  private resetPartners() {
    this.partners.forEach((partner, index) => {
      const spot = this.partnerSpots[index];
      if (spot) partner.moveTo(spot);
      partner.faceToward(this.stage.viewerAnchor.position);
      partner.lookTarget = null;
    });
  }
}
