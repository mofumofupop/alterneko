import * as THREE from "three";

/** 舞台の背景になるワールド。猫を立たせる位置もワールドの側で持つ */
export type StageWorld = {
  /** 本人の猫が立つ位置 (手前) */
  viewerSpot: THREE.Vector3;
  /** 相手の猫が立つ位置 (奥)。いまは 1 体だけ */
  partnerSpot: THREE.Vector3;
};

/**
 * #51 のワールドができるまでの仮のワールド。床 1 枚と光だけ。
 * #51 では、これと同じ形 (StageWorld) を返すものに差し替える。
 */
export const createPlaceholderWorld = (scene: THREE.Scene): StageWorld => {
  scene.background = new THREE.Color(0xf3eef8);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4, 48),
    new THREE.MeshLambertMaterial({ color: 0xe2dbe9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b0c4, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(1.5, 3, 2.5);
  scene.add(sun);

  return {
    viewerSpot: new THREE.Vector3(-0.45, 0, 0.9),
    partnerSpot: new THREE.Vector3(0.55, 0, -0.9),
  };
};
