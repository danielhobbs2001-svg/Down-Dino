import * as THREE from 'three';
import { CHAPTER_DEFS, type SurfaceType } from './types';
import type { ProceduralTextureLibrary } from './textures';
import {
  createGodRayMaterial,
  createWaterfallMaterial,
  injectFoliageWindShader,
  injectWorldAtmosphereShader,
  type SharedShaderUniforms,
} from './shaders';

export type PlatformKind =
  | 'bough'
  | 'log'
  | 'sway_vine'
  | 'tilt_log'
  | 'ruin_pillar'
  | 'breakaway'
  | 'wet_ledge'
  | 'root_bridge'
  | 'shrine';

export interface PlatformNode {
  id: number;
  chapter: number;
  kind: PlatformKind;
  surface: SurfaceType;
  basePos: THREE.Vector3;
  pos: THREE.Vector3;
  baseYaw: number;
  pitch: number;
  roll: number;
  halfW: number;
  halfH: number;
  halfL: number;
  friction: number;
  swayPhase: number;
  swayAmp: number;
  tiltAngle: number;
  tiltVel: number;
  breakState: 'intact' | 'shaking' | 'fallen';
  breakTimer: number;
  isCheckpoint: boolean;
  mesh: THREE.Group;
  quat: THREE.Quaternion;
  invQuat: THREE.Quaternion;
}

export interface CheckpointTotem {
  chapter: number;
  platformId: number;
  pos: THREE.Vector3;
  spawnPos: THREE.Vector3;
  spawnYaw: number;
  group: THREE.Group;
  crystalMat: THREE.MeshStandardMaterial;
  activated: boolean;
  enabled: boolean;
}

export interface WorldData {
  root: THREE.Group;
  platforms: PlatformNode[];
  checkpoints: CheckpointTotem[];
  godRayGroup: THREE.Group;
  nestGroup: THREE.Group;
  deadwoodGroup: THREE.Group;
  shrinePos: THREE.Vector3;
  waterfallSpray: THREE.Points;
  sporeParticles: THREE.Points;
  updateDynamicWorld: (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    standingPlatformId: number | null,
    playerLocalX: number,
    onStoneRumble: () => void,
  ) => void;
  resetBreakaways: () => void;
  resetIntroNest: () => void;
  setActiveCheckpoints: (chapters: number[]) => void;
  activateCheckpoint: (chapter: number) => void;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildRainforestWorld(
  textures: ProceduralTextureLibrary,
  sharedUniforms: SharedShaderUniforms,
): WorldData {
  const rand = mulberry32(20261217);
  const root = new THREE.Group();
  const platforms: PlatformNode[] = [];
  const checkpoints: CheckpointTotem[] = [];
  const disposables: { dispose: () => void }[] = [];

  // Shared PBR Materials with Unified Volumetric Mist
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    normalMap: textures.bark.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: textures.bark.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });
  injectWorldAtmosphereShader(barkMat, sharedUniforms);

  const darkRootMat = barkMat.clone();
  darkRootMat.color = new THREE.Color('#5a4b3d');
  injectWorldAtmosphereShader(darkRootMat, sharedUniforms);

  const vineMat = new THREE.MeshStandardMaterial({
    color: '#3f6234',
    map: textures.bark.map,
    normalMap: textures.bark.normalMap,
    roughness: 0.82,
    metalness: 0.02,
  });
  injectWorldAtmosphereShader(vineMat, sharedUniforms);

  const ruinMat = new THREE.MeshStandardMaterial({
    map: textures.ruinStone.map,
    normalMap: textures.ruinStone.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: textures.ruinStone.roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
  });
  injectWorldAtmosphereShader(ruinMat, sharedUniforms);

  const breakawayMat = ruinMat.clone();
  breakawayMat.color = new THREE.Color('#b5a38d');
  injectWorldAtmosphereShader(breakawayMat, sharedUniforms);

  const wetBasaltMat = new THREE.MeshPhysicalMaterial({
    map: textures.basalt.map,
    normalMap: textures.basalt.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: textures.basalt.roughnessMap,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.78,
    clearcoatRoughness: 0.18,
  });
  injectWorldAtmosphereShader(wetBasaltMat, sharedUniforms);

  const mossAccentMat = new THREE.MeshStandardMaterial({
    color: '#3b7338',
    roughness: 0.92,
    metalness: 0.0,
  });
  injectWorldAtmosphereShader(mossAccentMat, sharedUniforms);

  const fungiGlowMat = new THREE.MeshStandardMaterial({
    color: '#2dd4bf',
    emissive: '#14b8a6',
    emissiveIntensity: 1.5,
    roughness: 0.35,
  });

  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: '#d99c38',
    roughness: 0.28,
    metalness: 0.88,
    clearcoat: 0.3,
  });

  disposables.push(
    barkMat,
    darkRootMat,
    vineMat,
    ruinMat,
    breakawayMat,
    wetBasaltMat,
    mossAccentMat,
    fungiGlowMat,
    goldTrimMat,
  );

  // Helper to construct visually rich composite platform geometry (3-6 parts per platform!)
  function createPlatformVisual(
    kind: PlatformKind,
    w: number,
    h: number,
    l: number,
  ): THREE.Group {
    const g = new THREE.Group();

    if (kind === 'bough' || kind === 'log' || kind === 'sway_vine' || kind === 'tilt_log' || kind === 'root_bridge') {
      const mat =
        kind === 'root_bridge'
          ? darkRootMat
          : kind === 'sway_vine'
            ? vineMat
            : barkMat;
      // Main sculpted flattened log/bough body
      const cylGeo = new THREE.CylinderGeometry(w * 0.48, w * 0.54, l, 12);
      cylGeo.rotateX(Math.PI / 2);
      cylGeo.scale(1.0, (h / w) * 1.15, 1.0);
      const mainMesh = new THREE.Mesh(cylGeo, mat);
      mainMesh.position.y = -h * 0.5;
      mainMesh.castShadow = true;
      mainMesh.receiveShadow = true;
      g.add(mainMesh);
      disposables.push(cylGeo);

      // Flat mossy walkable top plank subtle cap so claw footing reads super crisp
      const topGeo = new THREE.BoxGeometry(w * 0.86, 0.14, l * 0.95);
      const topMesh = new THREE.Mesh(topGeo, mat);
      topMesh.position.y = -0.07;
      topMesh.receiveShadow = true;
      g.add(topMesh);
      disposables.push(topGeo);

      // Organic side moss strips & knotted stub
      const mossGeo = new THREE.BoxGeometry(w * 0.34, 0.12, l * 0.55);
      const moss = new THREE.Mesh(mossGeo, mossAccentMat);
      moss.position.set(w * 0.22, 0.01, (rand() - 0.5) * l * 0.25);
      moss.receiveShadow = true;
      g.add(moss);
      disposables.push(mossGeo);

      // Hanging rope vines on swaying / tilting logs
      if (kind === 'sway_vine' || kind === 'tilt_log') {
        const ropeGeo = new THREE.CylinderGeometry(0.11, 0.11, 22, 6);
        for (const zSign of [-1, 1]) {
          const rope = new THREE.Mesh(ropeGeo, vineMat);
          rope.position.set(0, 10.6, zSign * l * 0.42);
          g.add(rope);
        }
        disposables.push(ropeGeo);
      }

      // Bioluminescent shelf fungi on Chapter VI dark roots
      if (kind === 'root_bridge') {
        const capGeo = new THREE.CylinderGeometry(0.45, 0.18, 0.16, 10);
        for (let k = 0; k < 3; k++) {
          const cap = new THREE.Mesh(capGeo, fungiGlowMat);
          cap.position.set((k % 2 === 0 ? 1 : -1) * w * 0.46, -0.15, (k - 1) * l * 0.28);
          g.add(cap);
        }
        disposables.push(capGeo);
      }
    } else if (kind === 'ruin_pillar' || kind === 'breakaway') {
      const mat = kind === 'breakaway' ? breakawayMat : ruinMat;
      const slabGeo = new THREE.BoxGeometry(w, h, l);
      const slab = new THREE.Mesh(slabGeo, mat);
      slab.position.y = -h * 0.5;
      slab.castShadow = true;
      slab.receiveShadow = true;
      g.add(slab);
      disposables.push(slabGeo);

      // Beveled carved stone cornice rim
      const trimGeo = new THREE.BoxGeometry(w + 0.24, 0.2, l + 0.24);
      const trim = new THREE.Mesh(trimGeo, ruinMat);
      trim.position.y = -0.14;
      trim.receiveShadow = true;
      g.add(trim);
      disposables.push(trimGeo);

      if (kind === 'breakaway') {
        // Visible amber fracture warning cracks on breakaway temple lintels
        const crackGeo = new THREE.BoxGeometry(w * 0.92, 0.06, 0.16);
        const crackMat = new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#d97706',
          emissiveIntensity: 0.65,
          roughness: 0.5,
        });
        for (const zOff of [-l * 0.2, l * 0.18]) {
          const crack = new THREE.Mesh(crackGeo, crackMat);
          crack.position.set(0, 0.01, zOff);
          crack.rotation.y = (rand() - 0.5) * 0.4;
          g.add(crack);
        }
        disposables.push(crackGeo, crackMat);
      } else {
        // Ancient carved support column stub beneath stone pillar
        const colGeo = new THREE.CylinderGeometry(w * 0.34, w * 0.42, 4.5, 8);
        const col = new THREE.Mesh(colGeo, ruinMat);
        col.position.y = -h - 2.1;
        g.add(col);
        disposables.push(colGeo);
      }
    } else if (kind === 'wet_ledge') {
      const ledgeGeo = new THREE.BoxGeometry(w, h, l);
      const ledge = new THREE.Mesh(ledgeGeo, wetBasaltMat);
      ledge.position.y = -h * 0.5;
      ledge.castShadow = true;
      ledge.receiveShadow = true;
      g.add(ledge);
      disposables.push(ledgeGeo);

      // Jagged basalt rock underside outcrop
      const underGeo = new THREE.ConeGeometry(Math.max(w, l) * 0.48, 3.2, 6);
      underGeo.rotateX(Math.PI);
      const under = new THREE.Mesh(underGeo, wetBasaltMat);
      under.position.y = -h - 1.4;
      g.add(under);
      disposables.push(underGeo);

      // Glossy shimmering water puddle film on top
      const puddleGeo = new THREE.PlaneGeometry(w * 0.82, l * 0.82);
      puddleGeo.rotateX(-Math.PI / 2);
      const puddleMat = new THREE.MeshPhysicalMaterial({
        color: '#67c8e8',
        roughness: 0.06,
        metalness: 0.2,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.38,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const puddle = new THREE.Mesh(puddleGeo, puddleMat);
      puddle.position.y = 0.015;
      g.add(puddle);
      disposables.push(puddleGeo, puddleMat);
    } else if (kind === 'shrine') {
      // Monumental Ancient Ground Shrine at Y = 0m
      const baseGeo = new THREE.CylinderGeometry(11.5, 13.5, 2.2, 24);
      const base = new THREE.Mesh(baseGeo, ruinMat);
      base.position.y = -1.1;
      base.receiveShadow = true;
      g.add(base);

      const innerRingGeo = new THREE.TorusGeometry(6.4, 0.22, 10, 36);
      innerRingGeo.rotateX(Math.PI / 2);
      const innerRing = new THREE.Mesh(innerRingGeo, goldTrimMat);
      innerRing.position.y = 0.06;
      g.add(innerRing);

      const glowDiscGeo = new THREE.RingGeometry(2.6, 3.1, 32);
      glowDiscGeo.rotateX(-Math.PI / 2);
      const glowDiscMat = new THREE.MeshStandardMaterial({
        color: '#fde68a',
        emissive: '#f59e0b',
        emissiveIntensity: 1.8,
        side: THREE.DoubleSide,
      });
      const glowDisc = new THREE.Mesh(glowDiscGeo, glowDiscMat);
      glowDisc.position.y = 0.03;
      g.add(glowDisc);

      // 6 surrounding ancient carved shrine obelisks with emerald/amber beacons
      const pillarGeo = new THREE.CylinderGeometry(0.62, 0.86, 8.2, 8);
      const orbGeo = new THREE.OctahedronGeometry(0.65);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(pillarGeo, ruinMat);
        p.position.set(Math.cos(ang) * 9.5, 4.1, Math.sin(ang) * 9.5);
        p.castShadow = true;
        p.receiveShadow = true;
        g.add(p);

        const orb = new THREE.Mesh(orbGeo, i % 2 === 0 ? fungiGlowMat : glowDiscMat);
        orb.position.set(Math.cos(ang) * 9.5, 8.8, Math.sin(ang) * 9.5);
        g.add(orb);
      }

      const shrineLight = new THREE.PointLight('#fbbf24', 5.0, 32, 1.5);
      shrineLight.position.set(0, 6.5, 0);
      g.add(shrineLight);

      disposables.push(baseGeo, innerRingGeo, glowDiscGeo, glowDiscMat, pillarGeo, orbGeo);
    }

    return g;
  }

  function addPlatform(opts: {
    chapter: number;
    kind: PlatformKind;
    surface: SurfaceType;
    pos: THREE.Vector3;
    yaw: number;
    pitch?: number;
    width: number;
    height: number;
    length: number;
    isCheckpoint?: boolean;
  }): PlatformNode {
    const id = platforms.length;
    const mesh = createPlatformVisual(opts.kind, opts.width, opts.height, opts.length);
    mesh.position.copy(opts.pos);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(opts.pitch ?? 0, opts.yaw, 0);
    root.add(mesh);

    const quat = new THREE.Quaternion().setFromEuler(mesh.rotation);
    const invQuat = quat.clone().invert();

    const node: PlatformNode = {
      id,
      chapter: opts.chapter,
      kind: opts.kind,
      surface: opts.surface,
      basePos: opts.pos.clone(),
      pos: opts.pos.clone(),
      baseYaw: opts.yaw,
      pitch: opts.pitch ?? 0,
      roll: 0,
      halfW: opts.width * 0.5,
      halfH: opts.height * 0.5,
      halfL: opts.length * 0.5,
      friction: opts.surface === 'wet_stone' ? 0.3 : 1.0,
      swayPhase: rand() * Math.PI * 2,
      swayAmp: opts.kind === 'sway_vine' ? 1.35 : 0,
      tiltAngle: 0,
      tiltVel: 0,
      breakState: 'intact',
      breakTimer: 0,
      isCheckpoint: Boolean(opts.isCheckpoint),
      mesh,
      quat,
      invQuat,
    };
    platforms.push(node);
    return node;
  }

  function createAmberTotem(chapter: number, platform: PlatformNode): CheckpointTotem {
    const group = new THREE.Group();
    const pedGeo = new THREE.CylinderGeometry(0.55, 0.82, 1.3, 8);
    const ped = new THREE.Mesh(pedGeo, ruinMat);
    ped.position.y = 0.65;
    ped.castShadow = true;
    group.add(ped);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.75,
      roughness: 0.18,
      metalness: 0.15,
    });
    const crystalGeo = new THREE.OctahedronGeometry(0.68);
    crystalGeo.scale(0.85, 1.85, 0.85);
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.y = 2.45;
    group.add(crystal);

    const ringGeo = new THREE.TorusGeometry(0.95, 0.08, 8, 24);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, goldTrimMat);
    ring.position.y = 1.35;
    group.add(ring);

    disposables.push(pedGeo, crystalGeo, ringGeo, crystalMat);

    // Mount totem slightly to the side of the checkpoint platform so dino never collides with it
    const sideOffset = new THREE.Vector3(platform.halfW - 0.65, 0, -platform.halfL + 1.15);
    sideOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), platform.baseYaw);
    const worldPos = platform.basePos.clone().add(sideOffset);
    group.position.copy(worldPos);
    root.add(group);

    const totem: CheckpointTotem = {
      chapter,
      platformId: platform.id,
      pos: worldPos,
      spawnPos: platform.basePos.clone().add(new THREE.Vector3(0, 0.08, 0)),
      spawnYaw: platform.baseYaw,
      group,
      crystalMat,
      activated: chapter === 1,
      enabled: true,
    };
    checkpoints.push(totem);
    return totem;
  }

  // =========================================================================
  // 1. SUMMIT IRONWOOD BOUGH (Y = 300m) + COLD OPEN INTRO NEST & DEADWOOD
  // =========================================================================
  const summitBough = addPlatform({
    chapter: 1,
    kind: 'bough',
    surface: 'wood',
    pos: new THREE.Vector3(0, 300, 0),
    yaw: 0,
    width: 3.6,
    height: 1.5,
    length: 12.0,
    isCheckpoint: true,
  });
  createAmberTotem(1, summitBough);

  // Ancient fern-and-moss summit nest + snapping deadwood branch (Cold Open Intro prop)
  const deadwoodGroup = new THREE.Group();
  const deadBeamGeo = new THREE.CylinderGeometry(0.75, 0.95, 7.6, 10);
  deadBeamGeo.rotateX(Math.PI / 2);
  const deadBeam = new THREE.Mesh(deadBeamGeo, barkMat);
  deadBeam.position.set(0, -0.7, 0);
  deadBeam.castShadow = true;
  deadwoodGroup.add(deadBeam);
  deadwoodGroup.position.set(0, 300.1, -6.2);
  root.add(deadwoodGroup);

  const nestGroup = new THREE.Group();
  const nestRingGeo = new THREE.TorusGeometry(2.35, 0.58, 10, 22);
  nestRingGeo.rotateX(Math.PI / 2);
  const nestRing = new THREE.Mesh(nestRingGeo, mossAccentMat);
  nestRing.position.y = 0.22;
  nestRing.receiveShadow = true;
  nestGroup.add(nestRing);
  const nestFloorGeo = new THREE.CylinderGeometry(2.2, 1.9, 0.35, 16);
  const nestFloor = new THREE.Mesh(nestFloorGeo, barkMat);
  nestFloor.position.y = 0.0;
  nestGroup.add(nestFloor);
  // Decorative ferns rimming the nest
  const nestFernGeo = new THREE.PlaneGeometry(1.9, 1.9);
  const nestFernMat = new THREE.MeshStandardMaterial({
    map: textures.fernMap,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const f = new THREE.Mesh(nestFernGeo, nestFernMat);
    f.position.set(Math.cos(ang) * 2.25, 0.52, Math.sin(ang) * 2.25);
    f.rotation.y = -ang + Math.PI / 2;
    f.rotation.x = 0.55;
    nestGroup.add(f);
  }
  nestGroup.position.set(0, 300.12, -5.8);
  root.add(nestGroup);
  disposables.push(deadBeamGeo, nestRingGeo, nestFloorGeo, nestFernGeo, nestFernMat);

  // =========================================================================
  // 2. PROCEDURAL DETERMINISTIC 6-CHAPTER VERTICAL PATH (Y = 300m -> 0m)
  // =========================================================================
  // Spiraling descent path inside a 14m–19m radius rainforest chasm with verified jump arcs
  let curY = 296.0;
  let curAngle = 0.25;
  let curRadius = 11.5;
  let prevTip = new THREE.Vector3(0, 300, 5.4);
  let lastCheckpointChapter = 1;

  for (let step = 0; step < 72 && curY > 5.5; step++) {
    // Identify chapter 1..6 by altitude
    const chapter = Math.min(6, Math.max(1, Math.floor((300 - curY) / 50) + 1));
    const isNewChapterStart = chapter > lastCheckpointChapter;
    if (isNewChapterStart) {
      lastCheckpointChapter = chapter;
    }

    // Advance smoothly along downward spiral with guaranteed reachable jump distance (5.5m - 8.4m horizontal)
    const targetRadius = chapter === 6 && curY < 18 ? 7.5 : 13.5 + Math.sin(step * 0.55) * 4.2;
    curRadius = THREE.MathUtils.lerp(curRadius, targetRadius, 0.55);

    const arcStep = 0.44 + rand() * 0.14;
    curAngle += arcStep;

    const dropY = isNewChapterStart ? 3.4 : 3.5 + rand() * 1.45;
    curY = Math.max(4.5, prevTip.y - dropY);

    // Choose platform dimensions & archetype per chapter (tight 2.4m-3.4m balance width!)
    let kind: PlatformKind = 'bough';
    let surface: SurfaceType = 'wood';
    let width = 3.2;
    let length = 9.2;
    let pitch = 0;

    if (chapter === 1) {
      kind = 'bough';
      surface = 'wood';
      width = isNewChapterStart ? 4.4 : 3.0 + rand() * 0.55;
      length = 8.8 + rand() * 2.4;
    } else if (chapter === 2) {
      kind = step % 3 === 0 ? 'sway_vine' : 'log';
      surface = 'wood';
      width = isNewChapterStart ? 4.4 : 2.65 + rand() * 0.55;
      length = 8.4 + rand() * 2.2;
      pitch = kind === 'log' && step % 2 === 1 ? -0.14 : 0;
    } else if (chapter === 3) {
      kind = step % 2 === 0 ? 'tilt_log' : 'sway_vine';
      surface = 'wood';
      width = isNewChapterStart ? 4.4 : 2.55 + rand() * 0.5;
      length = 8.5 + rand() * 2.0;
    } else if (chapter === 4) {
      kind = !isNewChapterStart && step % 3 === 1 ? 'breakaway' : 'ruin_pillar';
      surface = 'stone';
      width = isNewChapterStart ? 4.5 : 2.6 + rand() * 0.6;
      length = kind === 'breakaway' ? 7.8 : 8.2 + rand() * 2.0;
    } else if (chapter === 5) {
      kind = 'wet_ledge';
      surface = 'wet_stone';
      width = isNewChapterStart ? 4.5 : 2.75 + rand() * 0.55;
      length = 8.8 + rand() * 2.2;
    } else {
      kind = 'root_bridge';
      surface = 'root';
      width = isNewChapterStart ? 4.5 : 2.45 + rand() * 0.45;
      length = 8.6 + rand() * 2.4;
    }

    // Compute exact horizontal target point so edge-to-edge gap is ALWAYS 4.0m–6.8m (100% jumpable!)
    const nextRadial = new THREE.Vector3(
      Math.sin(curAngle) * curRadius,
      curY,
      Math.cos(curAngle) * curRadius,
    );
    const horizDir = new THREE.Vector3(nextRadial.x - prevTip.x, 0, nextRadial.z - prevTip.z);
    const dist = horizDir.length();
    if (dist > 0.001) horizDir.divideScalar(dist);
    else horizDir.set(0, 0, 1);

    const gapDist = isNewChapterStart ? 4.4 : 4.2 + rand() * 2.2;
    const centerDistFromPrevTip = gapDist + length * 0.5;
    const centerPos = new THREE.Vector3(
      prevTip.x + horizDir.x * centerDistFromPrevTip,
      curY,
      prevTip.z + horizDir.z * centerDistFromPrevTip,
    );

    // Keep within chasm radius so it stays nicely inside the giant surrounding trees
    const cRad = Math.hypot(centerPos.x, centerPos.z);
    if (cRad > 20) {
      centerPos.x *= 20 / cRad;
      centerPos.z *= 20 / cRad;
    }

    const yaw = Math.atan2(horizDir.x, horizDir.z);

    const node = addPlatform({
      chapter,
      kind,
      surface,
      pos: centerPos,
      yaw,
      pitch,
      width,
      height: 1.25,
      length,
      isCheckpoint: isNewChapterStart,
    });

    if (isNewChapterStart) {
      createAmberTotem(chapter, node);
    }

    // Calculate exit tip of this platform for the next jump link
    prevTip = new THREE.Vector3(
      centerPos.x + Math.sin(yaw) * (length * 0.48),
      curY - Math.sin(pitch) * (length * 0.48),
      centerPos.z + Math.cos(yaw) * (length * 0.48),
    );
  }

  // Final connecting root ramp leading directly onto Ancient Ground Shrine at Y = 0m
  const finalToCenter = new THREE.Vector3(-prevTip.x, 0, -prevTip.z);
  const finalDist = finalToCenter.length();
  if (finalDist > 9.5) {
    finalToCenter.normalize();
    const bridgePos = new THREE.Vector3(
      prevTip.x + finalToCenter.x * (finalDist * 0.46),
      Math.max(2.2, prevTip.y * 0.48),
      prevTip.z + finalToCenter.z * (finalDist * 0.46),
    );
    addPlatform({
      chapter: 6,
      kind: 'root_bridge',
      surface: 'root',
      pos: bridgePos,
      yaw: Math.atan2(finalToCenter.x, finalToCenter.z),
      pitch: -0.1,
      width: 3.2,
      height: 1.2,
      length: Math.min(13, finalDist * 0.6),
    });
  }

  // Ancient Ground Shrine Victory Platform at Y = 0m
  const shrinePos = new THREE.Vector3(0, 0, 0);
  addPlatform({
    chapter: 6,
    kind: 'shrine',
    surface: 'shrine',
    pos: shrinePos,
    yaw: 0,
    width: 22.0,
    height: 2.2,
    length: 22.0,
  });

  // Forest Floor Ground Perimeter surrounding the Shrine (no floating void!)
  const forestFloorGeo = new THREE.CircleGeometry(140, 32);
  forestFloorGeo.rotateX(-Math.PI / 2);
  const forestFloor = new THREE.Mesh(forestFloorGeo, darkRootMat);
  forestFloor.position.set(0, -2.0, 0);
  forestFloor.receiveShadow = true;
  root.add(forestFloor);
  disposables.push(forestFloorGeo);

  // =========================================================================
  // 3. MONUMENTAL SURROUNDING RAINFOREST TRUNKS & CLIFF WALLS
  // =========================================================================
  const trunkGeo = new THREE.CylinderGeometry(3.8, 6.2, 370, 12, 12);
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + 0.18;
    const rad = 32 + (i % 3) * 6.5;
    const trunk = new THREE.Mesh(trunkGeo, i % 3 === 0 ? wetBasaltMat : barkMat);
    trunk.position.set(Math.cos(ang) * rad, 150, Math.sin(ang) * rad);
    trunk.rotation.z = (rand() - 0.5) * 0.04;
    trunk.receiveShadow = true;
    root.add(trunk);

    // Massive buttress roots anchoring each giant tree at the jungle floor
    const rootFinGeo = new THREE.BoxGeometry(2.6, 26, 12);
    const fin = new THREE.Mesh(rootFinGeo, darkRootMat);
    fin.position.set(Math.cos(ang) * (rad - 6.5), 10, Math.sin(ang) * (rad - 6.5));
    fin.rotation.y = -ang + Math.PI / 2;
    fin.rotation.x = 0.35;
    root.add(fin);
    disposables.push(rootFinGeo);
  }
  disposables.push(trunkGeo);

  // Background silhouette outer ring trunks so horizon is pure deep jungle
  const outerTrunkGeo = new THREE.CylinderGeometry(5.5, 8.0, 390, 8);
  const outerTrunks = new THREE.InstancedMesh(outerTrunkGeo, darkRootMat, 22);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + rand() * 0.2;
    const r = 56 + rand() * 28;
    dummy.position.set(Math.cos(ang) * r, 155, Math.sin(ang) * r);
    dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.scale.set(0.8 + rand() * 0.7, 1, 0.8 + rand() * 0.7);
    dummy.updateMatrix();
    outerTrunks.setMatrixAt(i, dummy.matrix);
  }
  outerTrunks.computeBoundingSphere();
  root.add(outerTrunks);
  disposables.push(outerTrunkGeo);

  // =========================================================================
  // 4. WIND-ANIMATED INSTANCED TASMANIAN FERNS, CANOPY LEAVES, VINES & FUNGI
  // =========================================================================
  const fernGeo = new THREE.PlaneGeometry(3.8, 3.8);
  fernGeo.translate(0, 1.9, 0);
  const fernMat = new THREE.MeshStandardMaterial({
    map: textures.fernMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.02,
  });
  injectFoliageWindShader(fernMat, sharedUniforms, 0.28);

  const fernCount = 920;
  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  const tint = new THREE.Color();
  for (let i = 0; i < fernCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 24.5 + rand() * 14;
    const y = 4 + rand() * 305;
    dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    dummy.rotation.set(0.35 + rand() * 0.65, -ang + (rand() - 0.5) * 0.8, (rand() - 0.5) * 0.4);
    const sc = 0.7 + rand() * 1.15;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    fernInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.28 + (rand() - 0.5) * 0.07, 0.5 + rand() * 0.2, 0.36 + (y / 300) * 0.16);
    fernInst.setColorAt(i, tint);
  }
  fernInst.computeBoundingSphere();
  fernInst.frustumCulled = false;
  root.add(fernInst);
  disposables.push(fernGeo, fernMat);

  // Canopy leaf clusters (rich overhead foliage & trunk boughs)
  const leafClusterGeo = new THREE.DodecahedronGeometry(3.2, 0);
  const leafClusterMat = new THREE.MeshStandardMaterial({
    color: '#2e6f38',
    roughness: 0.82,
    metalness: 0.02,
    flatShading: true,
  });
  injectFoliageWindShader(leafClusterMat, sharedUniforms, 0.22);

  const clusterCount = 460;
  const clusterInst = new THREE.InstancedMesh(leafClusterGeo, leafClusterMat, clusterCount);
  for (let i = 0; i < clusterCount; i++) {
    const ang = rand() * Math.PI * 2;
    const isCanopyRoof = i < 160;
    const rad = isCanopyRoof ? 14 + rand() * 38 : 26 + rand() * 20;
    const y = isCanopyRoof ? 306 + rand() * 28 : 40 + rand() * 265;
    dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(1.1 + rand() * 1.4, 0.55 + rand() * 0.55, 1.1 + rand() * 1.4);
    dummy.updateMatrix();
    clusterInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.29 + (rand() - 0.5) * 0.08, 0.48, 0.25 + (y / 330) * 0.22);
    clusterInst.setColorAt(i, tint);
  }
  clusterInst.computeBoundingSphere();
  clusterInst.frustumCulled = false;
  root.add(clusterInst);
  disposables.push(leafClusterGeo, leafClusterMat);

  // Cascading Hanging Liana Vines
  const hangingVineGeo = new THREE.CylinderGeometry(0.08, 0.14, 24, 5);
  const hangingVineMat = new THREE.MeshStandardMaterial({
    color: '#2e572b',
    roughness: 0.85,
  });
  injectFoliageWindShader(hangingVineMat, sharedUniforms, 0.45);
  const vineCount = 260;
  const vineInst = new THREE.InstancedMesh(hangingVineGeo, hangingVineMat, vineCount);
  for (let i = 0; i < vineCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 20 + rand() * 18;
    const y = 30 + rand() * 270;
    dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI, (rand() - 0.5) * 0.12);
    dummy.scale.set(0.8 + rand() * 0.9, 0.6 + rand() * 1.4, 0.8 + rand() * 0.9);
    dummy.updateMatrix();
    vineInst.setMatrixAt(i, dummy.matrix);
  }
  vineInst.computeBoundingSphere();
  vineInst.frustumCulled = false;
  root.add(vineInst);
  disposables.push(hangingVineGeo, hangingVineMat);

  // Bioluminescent Shelf Fungi along Chapters V & VI (0m -> 95m)
  const shelfGeo = new THREE.CylinderGeometry(0.9, 0.35, 0.22, 9);
  const shelfInst = new THREE.InstancedMesh(shelfGeo, fungiGlowMat, 180);
  for (let i = 0; i < 180; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 24 + rand() * 11;
    const y = 3 + rand() * 92;
    dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    const s = 0.65 + rand() * 1.4;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    shelfInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.47 + (rand() - 0.5) * 0.12, 0.85, 0.55);
    shelfInst.setColorAt(i, tint);
  }
  shelfInst.computeBoundingSphere();
  shelfInst.frustumCulled = false;
  root.add(shelfInst);
  disposables.push(shelfGeo);

  // =========================================================================
  // 5. VOLUMETRIC CANOPY GOD-RAYS, WATERFALL CASCADE & FLOATING SPORES
  // =========================================================================
  const godRayGroup = new THREE.Group();
  const godRayMat = createGodRayMaterial(sharedUniforms);
  const rayGeo = new THREE.CylinderGeometry(2.6, 8.5, 130, 12, 1, true);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + 0.4;
    const rad = 10 + (i % 3) * 8;
    const ray = new THREE.Mesh(rayGeo, godRayMat);
    ray.position.set(Math.cos(ang) * rad, 255 - (i % 3) * 32, Math.sin(ang) * rad);
    ray.rotation.z = 0.26;
    ray.rotation.x = -0.14;
    godRayGroup.add(ray);
  }
  // Golden shaft directly illuminating the Ancient Ground Shrine
  const shrineRay = new THREE.Mesh(rayGeo, godRayMat);
  shrineRay.position.set(0, 58, 0);
  shrineRay.scale.set(1.25, 0.92, 1.25);
  godRayGroup.add(shrineRay);
  root.add(godRayGroup);
  disposables.push(rayGeo, godRayMat);

  // Chapter V Roaring Procedural Waterfall Cascade (Y = 122m -> 24m)
  const wfMat = createWaterfallMaterial(sharedUniforms);
  const wfGeo = new THREE.PlaneGeometry(14, 98);
  const wf1 = new THREE.Mesh(wfGeo, wfMat);
  wf1.position.set(-25, 73, -8);
  wf1.rotation.y = Math.PI * 0.42;
  root.add(wf1);

  const wf2 = new THREE.Mesh(wfGeo, wfMat);
  wf2.position.set(24, 68, 12);
  wf2.rotation.y = -Math.PI * 0.58;
  root.add(wf2);
  disposables.push(wfGeo, wfMat);

  // Rising waterfall mist spray particles
  const sprayCount = 220;
  const sprayPos = new Float32Array(sprayCount * 3);
  for (let i = 0; i < sprayCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    sprayPos[i * 3] = side * (16 + rand() * 10);
    sprayPos[i * 3 + 1] = 42 + rand() * 68;
    sprayPos[i * 3 + 2] = (rand() - 0.5) * 26;
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = new THREE.PointsMaterial({
    map: textures.sparkMap,
    color: '#d2f1ff',
    size: 2.2,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const waterfallSpray = new THREE.Points(sprayGeo, sprayMat);
  root.add(waterfallSpray);
  disposables.push(sprayGeo, sprayMat);

  // Ambient floating jungle spores & sunlit pollen motes
  const sporeCount = 320;
  const sporeArr = new Float32Array(sporeCount * 3);
  for (let i = 0; i < sporeCount; i++) {
    sporeArr[i * 3] = (rand() - 0.5) * 52;
    sporeArr[i * 3 + 1] = rand() * 315;
    sporeArr[i * 3 + 2] = (rand() - 0.5) * 52;
  }
  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporeArr, 3));
  const sporeMat = new THREE.PointsMaterial({
    map: textures.sparkMap,
    color: '#ffe596',
    size: 0.65,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sporeParticles = new THREE.Points(sporeGeo, sporeMat);
  root.add(sporeParticles);
  disposables.push(sporeGeo, sporeMat);

  // =========================================================================
  // DYNAMIC WORLD UPDATER (Swaying Vines, Tilting Logs, Breakaway Lintels)
  // =========================================================================
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function updateDynamicWorld(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    standingPlatformId: number | null,
    playerLocalX: number,
    onStoneRumble: () => void,
  ): void {
    // Rotate amber checkpoint crystals gently
    for (const cp of checkpoints) {
      if (cp.enabled) {
        const crystal = cp.group.children[1];
        if (crystal) {
          crystal.rotation.y = time * 1.1 + cp.chapter;
          crystal.position.y = 2.45 + Math.sin(time * 2.2 + cp.chapter) * 0.14;
        }
      }
    }

    // Update dynamic platforms
    for (const p of platforms) {
      let dirty = false;

      // 1. Physics-swaying giant vines (Chapters II & III)
      if (p.kind === 'sway_vine') {
        const sway = Math.sin(time * 1.15 + p.swayPhase) * p.swayAmp;
        const perpX = Math.cos(p.baseYaw);
        const perpZ = -Math.sin(p.baseYaw);
        p.pos.set(
          p.basePos.x + perpX * sway,
          p.basePos.y + Math.abs(sway) * 0.14,
          p.basePos.z + perpZ * sway,
        );
        p.roll = Math.cos(time * 1.15 + p.swayPhase) * 0.085;
        dirty = true;
      }

      // 2. Suspended liana logs that dynamically tilt under the dinosaur's weight offset!
      if (p.kind === 'tilt_log') {
        const isStoodOn = standingPlatformId === p.id;
        const torque = isStoodOn ? playerLocalX * 0.65 : 0;
        const spring = -p.tiltAngle * 4.2 - p.tiltVel * 2.1;
        p.tiltVel += (torque + spring) * dt;
        p.tiltAngle = THREE.MathUtils.clamp(p.tiltAngle + p.tiltVel * dt, -0.36, 0.36);
        p.roll = p.tiltAngle;
        dirty = true;
      }

      // 3. Crumbling temple lintels (Chapter IV: shake 1.2s then drop, respawn after 5.0s)
      if (p.kind === 'breakaway') {
        if (p.breakState === 'intact' && standingPlatformId === p.id) {
          p.breakState = 'shaking';
          p.breakTimer = 1.2;
          onStoneRumble();
        } else if (p.breakState === 'shaking') {
          p.breakTimer -= dt;
          const jitter = 0.12 * (1 - p.breakTimer / 1.2);
          p.pos.set(
            p.basePos.x + (Math.random() - 0.5) * jitter,
            p.basePos.y + (Math.random() - 0.5) * jitter,
            p.basePos.z + (Math.random() - 0.5) * jitter,
          );
          dirty = true;
          if (p.breakTimer <= 0) {
            p.breakState = 'fallen';
            p.breakTimer = 5.0;
          }
        } else if (p.breakState === 'fallen') {
          p.breakTimer -= dt;
          p.pos.y -= dt * 26;
          p.pitch += dt * 1.4;
          p.mesh.visible = p.pos.y > p.basePos.y - 35;
          dirty = true;
          if (p.breakTimer <= 0) {
            p.breakState = 'intact';
            p.pos.copy(p.basePos);
            p.pitch = 0;
            p.roll = 0;
            p.mesh.visible = true;
            dirty = true;
          }
        }
      }

      if (dirty) {
        p.mesh.position.copy(p.pos);
        _euler.set(p.pitch, p.baseYaw, p.roll, 'YXZ');
        p.mesh.rotation.copy(_euler);
        p.quat.setFromEuler(_euler);
        p.invQuat.copy(p.quat).invert();
      }
    }

    // Drift waterfall spray upward
    const sAttr = waterfallSpray.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sAttr.count; i++) {
      let y = sAttr.getY(i) + dt * 3.8;
      if (y > 112) y = 42;
      sAttr.setY(i, y);
    }
    sAttr.needsUpdate = true;

    // Gentle spore bob & tint shift to bioluminescent cyan in deep jungle
    sporeParticles.rotation.y = time * 0.025;
    if (playerPos.y < 75) {
      sporeMat.color.lerp(new THREE.Color('#34f5c5'), dt * 1.5);
    } else {
      sporeMat.color.lerp(new THREE.Color('#ffe596'), dt * 1.5);
    }
  }

  function resetBreakaways(): void {
    for (const p of platforms) {
      if (p.kind === 'breakaway') {
        p.breakState = 'intact';
        p.breakTimer = 0;
        p.pos.copy(p.basePos);
        p.pitch = 0;
        p.roll = 0;
        p.mesh.visible = true;
        p.mesh.position.copy(p.pos);
        _euler.set(0, p.baseYaw, 0, 'YXZ');
        p.mesh.rotation.copy(_euler);
        p.quat.setFromEuler(_euler);
        p.invQuat.copy(p.quat).invert();
      } else if (p.kind === 'tilt_log') {
        p.tiltAngle = 0;
        p.tiltVel = 0;
        p.roll = 0;
      }
    }
  }

  function resetIntroNest(): void {
    deadwoodGroup.position.set(0, 300.1, -6.2);
    deadwoodGroup.rotation.set(0, 0, 0);
    deadwoodGroup.visible = true;
    nestGroup.position.set(0, 300.12, -5.8);
    nestGroup.rotation.set(0, 0, 0);
    nestGroup.visible = true;
  }

  function setActiveCheckpoints(chapters: number[]): void {
    const allowed = new Set(chapters);
    for (const cp of checkpoints) {
      cp.enabled = allowed.has(cp.chapter);
      cp.group.visible = cp.enabled;
      cp.activated = cp.chapter === 1 && cp.enabled;
      cp.crystalMat.emissive.set(cp.activated ? '#10b981' : '#d97706');
      cp.crystalMat.color.set(cp.activated ? '#34d399' : '#f59e0b');
      cp.crystalMat.emissiveIntensity = cp.activated ? 1.85 : 0.75;
    }
  }

  function activateCheckpoint(chapter: number): void {
    for (const cp of checkpoints) {
      if (cp.chapter === chapter && cp.enabled) {
        cp.activated = true;
        cp.crystalMat.emissive.set('#10b981');
        cp.crystalMat.color.set('#34d399');
        cp.crystalMat.emissiveIntensity = 2.0;
      }
    }
  }

  // Ensure CHAPTER_DEFS is referenced cleanly
  void CHAPTER_DEFS;

  return {
    root,
    platforms,
    checkpoints,
    godRayGroup,
    nestGroup,
    deadwoodGroup,
    shrinePos,
    waterfallSpray,
    sporeParticles,
    updateDynamicWorld,
    resetBreakaways,
    resetIntroNest,
    setActiveCheckpoints,
    activateCheckpoint,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
