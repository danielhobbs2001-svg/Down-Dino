import * as THREE from 'three';
import {
  type DinoConfig,
  type HeadgearId,
  SKIN_LIST,
  SPECIES_LIST,
  type SpeciesDef,
} from './types';
import type { ProceduralTextureLibrary } from './textures';
import { injectCharacterDitherShader, type SharedShaderUniforms } from './shaders';

export interface DinoAnimInput {
  mode: 'sleep' | 'wake' | 'idle' | 'move' | 'airborne' | 'teeter' | 'ragdoll' | 'victory';
  speed: number; // horizontal speed m/s
  velY: number;
  stalking: boolean;
  turnVelocity: number; // rad/s
  teeterAmount: number; // 0..1
  teeterDirLocalX: number; // -1..1 tilt lean left/right
  teeterDirLocalZ: number; // -1..1 tilt lean front/back
  roarTimer: number; // >0 when roaring
  crouchAnticipation: number; // 0..1 pre-jump crouch
  isCinematic: boolean;
  time: number;
}

interface LegRig {
  hip: THREE.Group;
  thighMesh: THREE.Mesh;
  knee: THREE.Group;
  ankle: THREE.Group;
  foot: THREE.Group;
}

export class DinosaurRig {
  public readonly root = new THREE.Group();
  private readonly visualGroup = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly chestGroup = new THREE.Group();
  private readonly bellyMesh: THREE.Mesh;
  private readonly neckBase = new THREE.Group();
  private readonly neckMid = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly upperSkullGroup = new THREE.Group();
  private readonly lowerJaw = new THREE.Group();
  private readonly crestGroup = new THREE.Group();
  private readonly headgearMount = new THREE.Group();

  private readonly tailSegs: THREE.Group[] = [];
  private readonly tailMeshes: THREE.Mesh[] = [];
  private readonly leftLeg: LegRig;
  private readonly rightLeg: LegRig;
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly eyelids: THREE.Mesh[] = [];

  private readonly primaryMat: THREE.MeshPhysicalMaterial;
  private readonly secondaryMat: THREE.MeshPhysicalMaterial;
  private readonly bellyMat: THREE.MeshPhysicalMaterial;
  private readonly stripeMat: THREE.MeshPhysicalMaterial;
  private readonly clawMat: THREE.MeshStandardMaterial;
  private readonly toothMat: THREE.MeshStandardMaterial;
  private readonly eyeIrisMat: THREE.MeshStandardMaterial;

  private config: DinoConfig;
  private currentScale = 1.35;
  private walkPhase = 0;
  private blinkTimer = 3.0;
  private blinkValue = 0;
  private smoothTurn = 0;

  constructor(
    initialConfig: DinoConfig,
    textures: ProceduralTextureLibrary,
    sharedUniforms: SharedShaderUniforms,
  ) {
    this.config = { ...initialConfig };

    // Shared PBR scale materials with Near-Camera Bayer Dither & 1.35x Hero Rim Light
    this.primaryMat = new THREE.MeshPhysicalMaterial({
      color: '#236647',
      map: textures.scale.map,
      normalMap: textures.scale.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.scale.roughnessMap,
      roughness: 0.55,
      metalness: 0.06,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
    });
    this.secondaryMat = this.primaryMat.clone();
    this.bellyMat = this.primaryMat.clone();
    this.stripeMat = this.primaryMat.clone();

    injectCharacterDitherShader(this.primaryMat, sharedUniforms);
    injectCharacterDitherShader(this.secondaryMat, sharedUniforms);
    injectCharacterDitherShader(this.bellyMat, sharedUniforms);
    injectCharacterDitherShader(this.stripeMat, sharedUniforms);

    this.clawMat = new THREE.MeshStandardMaterial({
      color: '#1b1714',
      roughness: 0.24,
      metalness: 0.18,
    });
    injectCharacterDitherShader(this.clawMat, sharedUniforms);

    this.toothMat = new THREE.MeshStandardMaterial({
      color: '#f3ebd8',
      roughness: 0.28,
      metalness: 0.05,
    });

    this.eyeIrisMat = new THREE.MeshStandardMaterial({
      color: '#ffb703',
      emissive: '#ffb703',
      emissiveIntensity: 1.55,
      roughness: 0.12,
      metalness: 0.1,
    });

    this.root.add(this.visualGroup);

    // 1. Pelvis & Torso (1.0x gameplay scale: hip height ~2.32m, total height ~4.8m, length ~9.0m)
    this.pelvis.position.set(0, 2.32, 0);
    this.visualGroup.add(this.pelvis);

    const hipCore = this.makeShadowMesh(
      new THREE.SphereGeometry(0.86, 18, 14),
      this.primaryMat,
    );
    hipCore.scale.set(0.84, 0.92, 1.18);
    this.pelvis.add(hipCore);

    this.torsoGroup.position.set(0, 0.18, 0.65);
    this.pelvis.add(this.torsoGroup);

    // Muscular sculpted ribcage & back
    const chestGeo = new THREE.SphereGeometry(0.96, 20, 16);
    const chestMesh = this.makeShadowMesh(chestGeo, this.primaryMat);
    chestMesh.scale.set(0.86, 0.94, 1.48);
    chestMesh.position.set(0, 0.18, 0.45);
    this.chestGroup.add(chestMesh);
    this.torsoGroup.add(this.chestGroup);

    // Underside belly (scales with chonkiness!)
    this.bellyMesh = this.makeShadowMesh(
      new THREE.SphereGeometry(0.88, 18, 14),
      this.bellyMat,
    );
    this.bellyMesh.scale.set(0.8, 0.74, 1.56);
    this.bellyMesh.position.set(0, -0.22, 0.36);
    this.chestGroup.add(this.bellyMesh);

    // Dorsal stripe ridge plates along back
    for (let i = 0; i < 6; i++) {
      const spine = this.makeShadowMesh(
        new THREE.ConeGeometry(0.14 - i * 0.008, 0.34, 5),
        this.stripeMat,
      );
      spine.position.set(0, 1.04 - i * 0.03, 1.25 - i * 0.36);
      spine.rotation.x = -0.35;
      this.chestGroup.add(spine);
    }

    // 2. Neck & Head Hierarchy
    this.neckBase.position.set(0, 0.56, 1.42);
    this.chestGroup.add(this.neckBase);

    const neckLowerMesh = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.46, 0.66, 1.15, 14),
      this.primaryMat,
    );
    neckLowerMesh.position.set(0, 0.45, 0.25);
    neckLowerMesh.rotation.x = 0.46;
    this.neckBase.add(neckLowerMesh);

    const neckUnder = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.34, 0.48, 1.05, 12),
      this.bellyMat,
    );
    neckUnder.position.set(0, 0.32, 0.42);
    neckUnder.rotation.x = 0.48;
    this.neckBase.add(neckUnder);

    this.neckMid.position.set(0, 0.94, 0.48);
    this.neckBase.add(this.neckMid);

    const neckUpperMesh = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.38, 0.46, 0.92, 14),
      this.primaryMat,
    );
    neckUpperMesh.position.set(0, 0.36, 0.12);
    neckUpperMesh.rotation.x = 0.28;
    this.neckMid.add(neckUpperMesh);

    this.headGroup.position.set(0, 0.78, 0.25);
    this.neckMid.add(this.headGroup);
    this.headGroup.add(this.upperSkullGroup);
    this.headGroup.add(this.lowerJaw);
    this.headGroup.add(this.crestGroup);
    this.headGroup.add(this.headgearMount);

    // 3. Articulated 5-Segment Counter-Balancing Tail
    let parentTail: THREE.Group = this.pelvis;
    const segLengths = [1.05, 1.0, 0.95, 0.88, 0.82];
    const segRadii = [0.64, 0.48, 0.35, 0.23, 0.13];
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Group();
      if (i === 0) {
        seg.position.set(0, 0.08, -0.78);
      } else {
        seg.position.set(0, 0, -segLengths[i - 1] * 0.92);
      }
      parentTail.add(seg);

      const tailGeo = new THREE.CylinderGeometry(
        segRadii[i] * 0.72,
        segRadii[i],
        segLengths[i] * 1.12,
        12,
      );
      tailGeo.rotateX(Math.PI / 2);
      const mesh = this.makeShadowMesh(tailGeo, i % 2 === 0 ? this.primaryMat : this.secondaryMat);
      mesh.position.set(0, 0, -segLengths[i] * 0.5);
      seg.add(mesh);

      // Tail ridge scute
      const scute = this.makeShadowMesh(
        new THREE.ConeGeometry(0.08 * (1 - i * 0.14), 0.22 * (1 - i * 0.12), 4),
        this.stripeMat,
      );
      scute.position.set(0, segRadii[i] * 0.88, -segLengths[i] * 0.45);
      scute.rotation.x = -0.5;
      seg.add(scute);

      this.tailSegs.push(seg);
      this.tailMeshes.push(mesh);
      parentTail = seg;
    }

    // 4. Forearms with 3 curved claws each
    this.buildArm(this.leftArm, -1);
    this.buildArm(this.rightArm, 1);
    this.leftArm.position.set(-0.76, -0.15, 1.2);
    this.rightArm.position.set(0.76, -0.15, 1.2);
    this.chestGroup.add(this.leftArm, this.rightArm);

    // 5. Articulated Bipedal Legs (hip -> thigh -> knee -> shin -> ankle -> 3-claw foot)
    this.leftLeg = this.buildLeg(-1);
    this.rightLeg = this.buildLeg(1);
    this.pelvis.add(this.leftLeg.hip, this.rightLeg.hip);

    // Build initial species head, skin, chonkiness, and headgear
    this.applyConfig(this.config);
  }

  private makeShadowMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildArm(armGroup: THREE.Group, side: -1 | 1): void {
    const upper = this.makeShadowMesh(new THREE.CylinderGeometry(0.14, 0.18, 0.58, 10), this.primaryMat);
    upper.position.set(side * 0.08, -0.24, 0.08);
    upper.rotation.x = 0.52;
    upper.rotation.z = side * -0.18;
    armGroup.add(upper);

    const fore = this.makeShadowMesh(new THREE.CylinderGeometry(0.1, 0.13, 0.48, 10), this.secondaryMat);
    fore.position.set(side * 0.14, -0.52, 0.34);
    fore.rotation.x = 1.05;
    armGroup.add(fore);

    for (let c = -1; c <= 1; c++) {
      const claw = this.makeShadowMesh(new THREE.ConeGeometry(0.04, 0.24, 6), this.clawMat);
      claw.position.set(side * 0.14 + c * 0.06, -0.68, 0.56);
      claw.rotation.x = 2.15;
      armGroup.add(claw);
    }
  }

  private buildLeg(side: -1 | 1): LegRig {
    const hip = new THREE.Group();
    hip.position.set(side * 0.62, -0.04, -0.06);

    const thighMesh = this.makeShadowMesh(
      new THREE.SphereGeometry(0.56, 16, 14),
      this.primaryMat,
    );
    thighMesh.scale.set(0.76, 1.38, 0.94);
    thighMesh.position.set(side * 0.04, -0.54, 0.06);
    thighMesh.rotation.x = -0.22;
    hip.add(thighMesh);

    const knee = new THREE.Group();
    knee.position.set(side * 0.05, -1.16, 0.24);
    hip.add(knee);

    const shinMesh = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.2, 0.3, 1.04, 12),
      this.secondaryMat,
    );
    shinMesh.position.set(0, -0.44, -0.18);
    shinMesh.rotation.x = 0.36;
    knee.add(shinMesh);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.88, -0.36);
    knee.add(ankle);

    const metatarsal = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.16, 0.19, 0.42, 10),
      this.primaryMat,
    );
    metatarsal.position.set(0, -0.14, 0.14);
    metatarsal.rotation.x = -0.65;
    ankle.add(metatarsal);

    const foot = new THREE.Group();
    foot.position.set(0, -0.24, 0.26);
    ankle.add(foot);

    // Foot pad
    const pad = this.makeShadowMesh(new THREE.BoxGeometry(0.46, 0.14, 0.48), this.secondaryMat);
    pad.position.set(0, 0.04, 0.1);
    foot.add(pad);

    // 3 sculpted splayed toes + curved talon claws
    const toeAngles = [-0.28, 0, 0.28];
    const toeLengths = [0.42, 0.56, 0.42];
    toeAngles.forEach((ang, idx) => {
      const toeGroup = new THREE.Group();
      toeGroup.position.set((idx - 1) * 0.15, 0.02, 0.24);
      toeGroup.rotation.y = ang;
      const toe = this.makeShadowMesh(
        new THREE.CylinderGeometry(0.065, 0.09, toeLengths[idx], 8),
        this.primaryMat,
      );
      toe.rotation.x = Math.PI / 2;
      toe.position.z = toeLengths[idx] * 0.5;
      toeGroup.add(toe);

      const claw = this.makeShadowMesh(new THREE.ConeGeometry(0.065, 0.28, 7), this.clawMat);
      claw.rotation.x = Math.PI / 2 + 0.35;
      claw.position.set(0, -0.02, toeLengths[idx] + 0.11);
      toeGroup.add(claw);

      foot.add(toeGroup);
    });

    return { hip, thighMesh, knee, ankle, foot };
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
    }
  }

  private rebuildHeadAndSpecies(spec: SpeciesDef): void {
    this.clearGroup(this.upperSkullGroup);
    this.clearGroup(this.lowerJaw);
    this.clearGroup(this.crestGroup);
    this.eyelids.length = 0;

    const sLen = spec.snoutLength;
    const sWid = spec.snoutWidth;
    const jDep = spec.jawDepth;

    // Cranium rear dome
    const cranium = this.makeShadowMesh(new THREE.SphereGeometry(0.5, 16, 14), this.primaryMat);
    cranium.scale.set(0.88 * sWid, 0.86 * jDep, 1.05);
    cranium.position.set(0, 0.12, 0.1);
    this.upperSkullGroup.add(cranium);

    // Sculpted upper snout
    const snoutGeo = new THREE.BoxGeometry(0.68 * sWid, 0.48 * jDep, 1.18 * sLen);
    const snout = this.makeShadowMesh(snoutGeo, this.primaryMat);
    snout.position.set(0, 0.07, 0.62 * sLen);
    this.upperSkullGroup.add(snout);

    // Tapered nose tip
    const tip = this.makeShadowMesh(
      new THREE.CylinderGeometry(0.2 * sWid, 0.34 * sWid, 0.56 * sLen, 10),
      this.secondaryMat,
    );
    tip.rotation.x = Math.PI / 2;
    tip.scale.set(1.0, 1.0, 0.78 * jDep);
    tip.position.set(0, 0.04, 1.24 * sLen);
    this.upperSkullGroup.add(tip);

    // Upper teeth row
    const toothCount = spec.id === 'baryonyx' ? 7 : 5;
    for (let side of [-1, 1]) {
      for (let i = 0; i < toothCount; i++) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.15, 5), this.toothMat);
        tooth.rotation.x = Math.PI;
        tooth.position.set(
          side * (0.26 * sWid - i * 0.015),
          -0.18 * jDep,
          0.32 + i * (0.18 * sLen),
        );
        this.upperSkullGroup.add(tooth);
      }
    }

    // Glowing reptilian eyes + vertical slit pupils + blink eyelids
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#050505' });
    for (const side of [-1, 1]) {
      const eyeSocket = new THREE.Group();
      eyeSocket.position.set(side * 0.38 * sWid, 0.24 * jDep, 0.35);

      const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), this.eyeIrisMat);
      eyeSocket.add(eyeBall);

      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.06), pupilMat);
      pupil.position.set(side * 0.088, 0, 0.04);
      eyeSocket.add(pupil);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
        this.secondaryMat,
      );
      lid.rotation.z = side * -0.15;
      lid.scale.set(1, 0.05, 1);
      eyeSocket.add(lid);
      this.eyelids.push(lid);

      this.upperSkullGroup.add(eyeSocket);
    }

    // Articulated lower jaw
    this.lowerJaw.position.set(0, -0.14 * jDep, 0.16);
    const jawMesh = this.makeShadowMesh(
      new THREE.BoxGeometry(0.56 * sWid, 0.22 * jDep, 1.15 * sLen),
      this.bellyMat,
    );
    jawMesh.position.set(0, -0.06, 0.52 * sLen);
    this.lowerJaw.add(jawMesh);

    for (let side of [-1, 1]) {
      for (let i = 0; i < toothCount - 1; i++) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 5), this.toothMat);
        tooth.position.set(
          side * (0.21 * sWid - i * 0.012),
          0.07,
          0.26 + i * (0.18 * sLen),
        );
        this.lowerJaw.add(tooth);
      }
    }

    // Species-specific cranial crests/horns/feathers
    if (spec.crestType === 'feathers') {
      const featherColors = [this.stripeMat, this.secondaryMat, this.primaryMat];
      for (let i = 0; i < 9; i++) {
        const plume = this.makeShadowMesh(
          new THREE.ConeGeometry(0.07, 0.68 - i * 0.03, 5),
          featherColors[i % featherColors.length],
        );
        plume.position.set(((i % 3) - 1) * 0.14, 0.48 - i * 0.02, -0.05 - i * 0.06);
        plume.rotation.x = -1.08 - i * 0.05;
        plume.rotation.z = ((i % 3) - 1) * 0.25;
        this.crestGroup.add(plume);
      }
    } else if (spec.crestType === 'brow') {
      for (const side of [-1, 1]) {
        const ridge = this.makeShadowMesh(
          new THREE.ConeGeometry(0.11, 0.44, 6),
          this.stripeMat,
        );
        ridge.position.set(side * 0.34, 0.46, 0.44);
        ridge.rotation.x = -0.35;
        ridge.rotation.z = side * -0.25;
        this.crestGroup.add(ridge);
      }
    } else if (spec.crestType === 'bull_horns') {
      for (const side of [-1, 1]) {
        const horn = this.makeShadowMesh(
          new THREE.ConeGeometry(0.14, 0.68, 8),
          this.clawMat,
        );
        horn.position.set(side * 0.46, 0.56, 0.22);
        horn.rotation.z = side * -0.68;
        horn.rotation.x = 0.22;
        this.crestGroup.add(horn);
      }
    } else if (spec.crestType === 'twin_frill') {
      const crestShape = new THREE.Shape();
      crestShape.moveTo(0, 0);
      crestShape.quadraticCurveTo(0.35, 0.58, 0.92, 0.36);
      crestShape.quadraticCurveTo(0.85, 0.05, 0.1, 0);
      const crestGeo = new THREE.ExtrudeGeometry(crestShape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
      });
      crestGeo.rotateY(Math.PI / 2);
      for (const side of [-1, 1]) {
        const fin = this.makeShadowMesh(crestGeo, this.stripeMat);
        fin.position.set(side * 0.22 - 0.02, 0.3, 0.92);
        fin.rotation.z = side * -0.18;
        this.crestGroup.add(fin);
      }
    } else if (spec.crestType === 'croc_ridge') {
      for (let i = 0; i < 4; i++) {
        const bump = this.makeShadowMesh(
          new THREE.ConeGeometry(0.08, 0.2, 5),
          this.stripeMat,
        );
        bump.position.set(0, 0.34 - i * 0.02, 0.3 + i * 0.28);
        bump.rotation.x = -0.25;
        this.crestGroup.add(bump);
      }
    }

    // Position headgear mount on top of cranium
    this.headgearMount.position.set(0, 0.48 * jDep, 0.22);
    this.rebuildHeadgear(this.config.headgear, sWid, sLen);
  }

  private rebuildHeadgear(id: HeadgearId, sWid: number, sLen: number): void {
    this.clearGroup(this.headgearMount);
    if (id === 'none') return;

    const boneMat = new THREE.MeshStandardMaterial({ color: '#e8dec8', roughness: 0.58, metalness: 0.04 });
    const goldMat = new THREE.MeshPhysicalMaterial({ color: '#f5b82e', roughness: 0.18, metalness: 0.94, clearcoat: 0.4 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f8c44', roughness: 0.64, side: THREE.DoubleSide });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#6b4728', roughness: 0.72 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#c48d3b', roughness: 0.28, metalness: 0.85 });
    const lensMat = new THREE.MeshPhysicalMaterial({ color: '#ffae2b', emissive: '#ff8c00', emissiveIntensity: 0.45, roughness: 0.08, transparent: true, opacity: 0.72 });
    const glowCapMat = new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 1.3, roughness: 0.35 });
    const crystalMat = new THREE.MeshPhysicalMaterial({ color: '#99f6e4', emissive: '#14b8a6', emissiveIntensity: 0.85, roughness: 0.1, metalness: 0.2 });

    const g = this.headgearMount;

    switch (id) {
      case 'bone_helmet': {
        const dome = this.makeShadowMesh(new THREE.SphereGeometry(0.56 * sWid, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), boneMat);
        dome.scale.set(1.02, 0.92, 1.35);
        dome.position.set(0, -0.08, 0.18);
        g.add(dome);
        for (const side of [-1, 1]) {
          const tusk = this.makeShadowMesh(new THREE.ConeGeometry(0.08, 0.52, 7), boneMat);
          tusk.position.set(side * 0.45 * sWid, 0.16, 0.3);
          tusk.rotation.z = side * -0.75;
          tusk.rotation.x = 0.35;
          g.add(tusk);
        }
        break;
      }
      case 'leafy_crown': {
        const ring = this.makeShadowMesh(new THREE.TorusGeometry(0.42 * sWid, 0.07, 8, 18), leatherMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, 0.04, 0.06);
        g.add(ring);
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const leaf = this.makeShadowMesh(new THREE.ConeGeometry(0.12, 0.38, 4), leafMat);
          leaf.position.set(Math.cos(ang) * 0.42 * sWid, 0.18, 0.06 + Math.sin(ang) * 0.42 * sWid);
          leaf.rotation.z = -Math.cos(ang) * 0.42;
          leaf.rotation.x = Math.sin(ang) * 0.42;
          g.add(leaf);
        }
        break;
      }
      case 'amber_monocle': {
        const frame = this.makeShadowMesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), goldMat);
        frame.rotation.y = Math.PI / 2;
        frame.position.set(0.46 * sWid, -0.22, 0.14);
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), lensMat);
        glass.rotation.y = Math.PI / 2;
        glass.position.copy(frame.position);
        const chain = this.makeShadowMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.48, 6), goldMat);
        chain.position.set(0.45 * sWid, -0.42, 0.02);
        chain.rotation.x = 0.42;
        g.add(frame, glass, chain);
        break;
      }
      case 'safari_hat': {
        const brim = this.makeShadowMesh(new THREE.CylinderGeometry(0.84 * sWid, 0.9 * sWid, 0.06, 20), leatherMat);
        brim.position.set(0, 0.08, 0.06);
        const crown = this.makeShadowMesh(new THREE.CylinderGeometry(0.42 * sWid, 0.52 * sWid, 0.36, 16), leatherMat);
        crown.position.set(0, 0.28, 0.06);
        const band = this.makeShadowMesh(new THREE.CylinderGeometry(0.53 * sWid, 0.53 * sWid, 0.08, 16), goldMat);
        band.position.set(0, 0.14, 0.06);
        g.add(brim, crown, band);
        break;
      }
      case 'tribal_mask': {
        const plate = this.makeShadowMesh(new THREE.BoxGeometry(0.82 * sWid, 0.62, 0.18), boneMat);
        plate.position.set(0, -0.14, 0.52 * sLen);
        plate.rotation.x = -0.35;
        const stripe = this.makeShadowMesh(new THREE.BoxGeometry(0.14, 0.52, 0.2), new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.6 }));
        stripe.position.copy(plate.position);
        stripe.rotation.copy(plate.rotation);
        g.add(plate, stripe);
        for (let i = -2; i <= 2; i++) {
          const feather = this.makeShadowMesh(new THREE.ConeGeometry(0.06, 0.54, 5), i % 2 === 0 ? goldMat : leafMat);
          feather.position.set(i * 0.16, 0.34, 0.34 * sLen);
          feather.rotation.z = -i * 0.22;
          g.add(feather);
        }
        break;
      }
      case 'mushroom_cap': {
        const cap = this.makeShadowMesh(new THREE.SphereGeometry(0.76 * sWid, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), glowCapMat);
        cap.scale.set(1.1, 0.72, 1.15);
        cap.position.set(0, 0.04, 0.05);
        const gills = this.makeShadowMesh(new THREE.CylinderGeometry(0.68 * sWid, 0.22, 0.16, 16), boneMat);
        gills.position.set(0, 0.03, 0.05);
        g.add(cap, gills);
        break;
      }
      case 'golden_crown': {
        const base = this.makeShadowMesh(new THREE.CylinderGeometry(0.42 * sWid, 0.38 * sWid, 0.22, 16, 1, true), goldMat);
        base.position.set(0, 0.14, 0.05);
        g.add(base);
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * Math.PI * 2;
          const spire = this.makeShadowMesh(new THREE.ConeGeometry(0.08, 0.32, 4), goldMat);
          spire.position.set(Math.cos(ang) * 0.4 * sWid, 0.34, 0.05 + Math.sin(ang) * 0.4 * sWid);
          g.add(spire);
        }
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#10b981', emissiveIntensity: 1.1 }));
        gem.position.set(0, 0.18, 0.05 + 0.41 * sWid);
        g.add(gem);
        break;
      }
      case 'navigator_goggles': {
        const strap = this.makeShadowMesh(new THREE.TorusGeometry(0.44 * sWid, 0.055, 8, 20), leatherMat);
        strap.rotation.x = Math.PI / 2;
        strap.position.set(0, 0.06, 0.06);
        g.add(strap);
        for (const side of [-1, 1]) {
          const rim = this.makeShadowMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 14), brassMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(side * 0.24 * sWid, 0.1, 0.44);
          const l = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), lensMat);
          l.position.set(side * 0.24 * sWid, 0.1, 0.52);
          g.add(rim, l);
        }
        break;
      }
      case 'war_plume': {
        const colors = ['#dc2626', '#f59e0b', '#fef08a', '#10b981'];
        for (let i = 0; i < 11; i++) {
          const mat = new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.55 });
          const f = this.makeShadowMesh(new THREE.ConeGeometry(0.07, 0.72, 5), mat);
          const t = (i - 5) / 5;
          f.position.set(t * 0.52 * sWid, 0.34 - Math.abs(t) * 0.16, -0.06);
          f.rotation.z = -t * 0.78;
          f.rotation.x = -0.35;
          g.add(f);
        }
        break;
      }
      case 'obsidian_horns': {
        const obsMat = new THREE.MeshPhysicalMaterial({ color: '#14171f', roughness: 0.14, metalness: 0.45, clearcoat: 0.9, emissive: '#ea580c', emissiveIntensity: 0.22 });
        for (const side of [-1, 1]) {
          const h1 = this.makeShadowMesh(new THREE.ConeGeometry(0.14, 0.85, 7), obsMat);
          h1.position.set(side * 0.36 * sWid, 0.35, -0.05);
          h1.rotation.z = side * -0.58;
          h1.rotation.x = -0.45;
          g.add(h1);
        }
        break;
      }
      case 'straw_hat': {
        const strawMat = new THREE.MeshStandardMaterial({ color: '#d4b46a', roughness: 0.85 });
        const cone = this.makeShadowMesh(new THREE.ConeGeometry(0.95 * sWid, 0.42, 20), strawMat);
        cone.position.set(0, 0.24, 0.08);
        g.add(cone);
        break;
      }
      case 'crystal_diadem': {
        for (let i = -2; i <= 2; i++) {
          const h = 0.54 - Math.abs(i) * 0.11;
          const shard = this.makeShadowMesh(new THREE.OctahedronGeometry(0.12), crystalMat);
          shard.scale.set(0.75, h * 3.4, 0.75);
          shard.position.set(i * 0.16 * sWid, 0.18 + h * 0.35, 0.22 - Math.abs(i) * 0.08);
          shard.rotation.z = -i * 0.2;
          g.add(shard);
        }
        break;
      }
      case 'vine_bandana': {
        const redCloth = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.78 });
        const band = this.makeShadowMesh(new THREE.TorusGeometry(0.45 * sWid, 0.085, 8, 18), redCloth);
        band.rotation.x = Math.PI / 2;
        band.position.set(0, 0.04, 0.08);
        const tail1 = this.makeShadowMesh(new THREE.BoxGeometry(0.1, 0.04, 0.75), redCloth);
        tail1.position.set(-0.12, 0.04, -0.55);
        tail1.rotation.y = 0.25;
        const tail2 = this.makeShadowMesh(new THREE.BoxGeometry(0.1, 0.04, 0.65), redCloth);
        tail2.position.set(0.12, 0.0, -0.5);
        tail2.rotation.y = -0.3;
        g.add(band, tail1, tail2);
        break;
      }
      case 'fossil_visor': {
        const visor = this.makeShadowMesh(new THREE.CylinderGeometry(0.5 * sWid, 0.56 * sWid, 0.24, 14, 1, true, -Math.PI * 0.45, Math.PI * 0.9), boneMat);
        visor.position.set(0, 0.04, 0.22);
        const trim = this.makeShadowMesh(new THREE.TorusGeometry(0.52 * sWid, 0.035, 6, 16, Math.PI * 0.9), goldMat);
        trim.rotation.x = Math.PI / 2;
        trim.rotation.z = -Math.PI * 0.45;
        trim.position.set(0, 0.16, 0.22);
        g.add(visor, trim);
        break;
      }
      case 'lantern_antlers': {
        for (const side of [-1, 1]) {
          const branch = this.makeShadowMesh(new THREE.CylinderGeometry(0.04, 0.08, 0.85, 7), leatherMat);
          branch.position.set(side * 0.36 * sWid, 0.36, 0.0);
          branch.rotation.z = side * -0.55;
          const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 1.9 }));
          orb.position.set(side * 0.68 * sWid, 0.48, 0.02);
          g.add(branch, orb);
        }
        break;
      }
      case 'flower_wreath': {
        const vine = this.makeShadowMesh(new THREE.TorusGeometry(0.44 * sWid, 0.055, 8, 20), leafMat);
        vine.rotation.x = Math.PI / 2;
        vine.position.set(0, 0.06, 0.06);
        g.add(vine);
        const petals = ['#f43f5e', '#fbbf24', '#f97316', '#e879f9', '#38bdf8'];
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const blossom = this.makeShadowMesh(
            new THREE.DodecahedronGeometry(0.11),
            new THREE.MeshStandardMaterial({ color: petals[i % petals.length], roughness: 0.45 }),
          );
          blossom.position.set(Math.cos(ang) * 0.45 * sWid, 0.14, 0.06 + Math.sin(ang) * 0.45 * sWid);
          g.add(blossom);
        }
        break;
      }
    }
  }

  public applyConfig(next: DinoConfig): void {
    const speciesChanged = next.species !== this.config.species;
    const headgearChanged = next.headgear !== this.config.headgear;
    this.config = { ...next };

    const spec = SPECIES_LIST.find((s) => s.id === next.species) ?? SPECIES_LIST[1];
    const skin = SKIN_LIST.find((s) => s.id === next.skin) ?? SKIN_LIST[0];

    this.primaryMat.color.set(skin.primary);
    this.primaryMat.roughness = skin.roughness;
    this.primaryMat.metalness = skin.metalness;
    this.primaryMat.clearcoat = skin.clearcoat;

    this.secondaryMat.color.set(skin.secondary);
    this.secondaryMat.roughness = Math.min(1, skin.roughness + 0.08);
    this.secondaryMat.metalness = skin.metalness;
    this.secondaryMat.clearcoat = skin.clearcoat * 0.7;

    this.bellyMat.color.set(skin.belly);
    this.bellyMat.roughness = Math.min(1, skin.roughness + 0.14);
    this.bellyMat.metalness = 0.02;

    this.stripeMat.color.set(skin.stripe);
    this.stripeMat.roughness = Math.max(0.2, skin.roughness - 0.1);

    this.eyeIrisMat.color.set(next.eyeColor);
    this.eyeIrisMat.emissive.set(next.eyeColor);

    // Real-time chonkiness morph (0.7 -> 1.6) — scales belly, torso, neck, thighs, and tail girth
    // WITHOUT touching the 1.0x gameplay foot-edge raycast hitboxes!
    const c = next.chonkiness;
    this.bellyMesh.scale.set(0.8 * (0.72 + c * 0.46), 0.74 * (0.68 + c * 0.5), 1.56 * (0.9 + c * 0.12));
    this.chestGroup.scale.set(0.85 + c * 0.22, 0.9 + c * 0.14, 1.0);
    this.neckBase.scale.set(0.82 + c * 0.22, spec.neckLength, 0.82 + c * 0.22);
    this.leftLeg.thighMesh.scale.set(0.76 * (0.76 + c * 0.34), 1.38, 0.94 * (0.78 + c * 0.3));
    this.rightLeg.thighMesh.scale.set(0.76 * (0.76 + c * 0.34), 1.38, 0.94 * (0.78 + c * 0.3));
    for (let i = 0; i < this.tailMeshes.length; i++) {
      const girth = 0.78 + c * 0.28;
      this.tailMeshes[i].scale.set(girth, girth, spec.tailLength);
    }

    if (speciesChanged || this.upperSkullGroup.children.length === 0) {
      this.rebuildHeadAndSpecies(spec);
    } else if (headgearChanged) {
      this.rebuildHeadgear(next.headgear, spec.snoutWidth, spec.snoutLength);
    }
  }

  public setVisualScale(scale: number): void {
    this.currentScale = scale;
    this.visualGroup.scale.setScalar(scale);
  }

  public getVisualScale(): number {
    return this.currentScale;
  }

  public getSpeciesDef(): SpeciesDef {
    return SPECIES_LIST.find((s) => s.id === this.config.species) ?? SPECIES_LIST[1];
  }

  public updateAnimation(dt: number, input: DinoAnimInput): void {
    const spec = this.getSpeciesDef();
    const t = input.time;
    const breathFreq = input.isCinematic ? 2.4 : 1.75;
    const breathAmp = input.isCinematic ? 0.048 : 0.028;

    // Blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = input.isCinematic ? 2.4 + Math.random() * 2.2 : 3.2 + Math.random() * 3.5;
      this.blinkValue = 1.0;
    }
    if (this.blinkValue > 0) {
      this.blinkValue = Math.max(0, this.blinkValue - dt * 7.5);
    }
    const lidScale = input.mode === 'sleep' ? 1.0 : Math.sin(this.blinkValue * Math.PI);
    for (const lid of this.eyelids) {
      lid.scale.y = Math.max(0.05, lidScale * 1.15);
    }

    // Smooth turn velocity for counter-balancing tail whip
    this.smoothTurn = THREE.MathUtils.damp(this.smoothTurn, input.turnVelocity, 8, dt);

    // Chest breathing scale pulse
    const breath = Math.sin(t * breathFreq);
    const c = this.config.chonkiness;
    this.chestGroup.scale.y = (0.9 + c * 0.14) * (1 + breath * breathAmp);

    // Reset base transforms smoothly
    let targetPelvisY = 2.32;
    let targetPelvisPitch = spec.stancePitch;
    let targetPelvisRoll = 0;
    let targetNeckPitch = -0.18;
    let targetNeckYaw = 0;
    let targetJawOpen = 0.05;
    let leftHipPitch = 0;
    let rightHipPitch = 0;
    let leftKneePitch = 0;
    let rightKneePitch = 0;
    let leftAnklePitch = 0;
    let rightAnklePitch = 0;
    let tailYawBase = -THREE.MathUtils.clamp(this.smoothTurn * 0.24, -0.55, 0.55);
    let tailPitchBase = 0.06;
    let tailWaveFreq = input.isCinematic ? 2.8 : 2.0;
    let tailWaveAmp = input.isCinematic ? 0.14 : 0.08;

    if (input.mode === 'sleep') {
      // Curled down fast asleep in the summit fern nest
      targetPelvisY = 1.12;
      targetPelvisPitch = 0.22;
      targetNeckPitch = 0.72 + Math.sin(t * 1.35) * 0.06;
      targetNeckYaw = 0.58;
      targetJawOpen = 0.08 + Math.max(0, Math.sin(t * 1.35)) * 0.12;
      leftHipPitch = -0.95;
      rightHipPitch = -0.95;
      leftKneePitch = 1.45;
      rightKneePitch = 1.45;
      tailYawBase = -0.45;
      tailPitchBase = -0.22;
      tailWaveAmp = 0.04;
    } else if (input.mode === 'wake') {
      // Startled wake-up scrabbling claws onto ironwood bough
      targetPelvisY = 2.22 + Math.sin(t * 14) * 0.08;
      targetPelvisPitch = -0.16;
      targetNeckPitch = -0.42;
      targetJawOpen = 0.62;
      leftHipPitch = Math.sin(t * 16) * 0.45;
      rightHipPitch = -Math.sin(t * 16) * 0.45;
      tailWaveFreq = 9.0;
      tailWaveAmp = 0.28;
    } else if (input.mode === 'ragdoll') {
      // Chaotic multi-limb tumble flailing!
      targetPelvisY = 2.1;
      targetPelvisPitch = Math.sin(t * 12) * 0.35;
      targetNeckPitch = Math.cos(t * 11) * 0.5;
      targetNeckYaw = Math.sin(t * 9) * 0.6;
      targetJawOpen = 0.65;
      leftHipPitch = Math.sin(t * 17) * 0.95;
      rightHipPitch = Math.cos(t * 17) * 0.95;
      leftKneePitch = 0.6 + Math.sin(t * 19) * 0.55;
      rightKneePitch = 0.6 + Math.cos(t * 19) * 0.55;
      tailWaveFreq = 13.0;
      tailWaveAmp = 0.38;
    } else if (input.mode === 'teeter') {
      // Signature "Only Way is Down" precarious balance-loss windmill!
      const panic = input.teeterAmount;
      targetPelvisY = 2.26 - panic * 0.14;
      targetPelvisRoll = input.teeterDirLocalX * (0.28 + panic * 0.42) + Math.sin(t * 18) * 0.08;
      targetPelvisPitch = input.teeterDirLocalZ * (0.22 + panic * 0.34);
      targetNeckPitch = -0.25 - panic * 0.2;
      targetJawOpen = 0.32 + panic * 0.25;
      leftHipPitch = Math.sin(t * 15) * 0.25;
      rightHipPitch = -Math.sin(t * 15) * 0.25;
      tailWaveFreq = 16.0;
      tailWaveAmp = 0.45;
      tailPitchBase = 0.38;
    } else if (input.mode === 'airborne') {
      const climb = THREE.MathUtils.clamp(input.velY / 15, -1, 1);
      targetPelvisY = 2.28;
      targetPelvisPitch = -climb * 0.22;
      targetNeckPitch = climb > 0 ? -0.35 : 0.22;
      leftHipPitch = climb > 0 ? -0.62 : 0.26;
      rightHipPitch = climb > 0 ? -0.35 : -0.18;
      leftKneePitch = climb > 0 ? 0.95 : 0.24;
      rightKneePitch = climb > 0 ? 0.65 : 0.42;
      tailPitchBase = -climb * 0.24;
      tailWaveFreq = 5.5;
      tailWaveAmp = 0.18;
    } else if (input.mode === 'victory') {
      // Triumphant hero pose at Ground Shrine
      targetPelvisY = 2.42 + Math.sin(t * 2.5) * 0.05;
      targetPelvisPitch = -0.14;
      targetNeckPitch = -0.52 + Math.sin(t * 3.0) * 0.08;
      targetNeckYaw = Math.sin(t * 1.1) * 0.25;
      targetJawOpen = input.roarTimer > 0 ? 0.68 : 0.18;
      tailWaveFreq = 3.2;
      tailWaveAmp = 0.22;
    } else {
      // Grounded idle / move / slow-stalk
      const moveRatio = THREE.MathUtils.clamp(input.speed / 10.0, 0, 1);
      const strideFreq = input.stalking ? 5.2 : 8.8;
      this.walkPhase += dt * strideFreq * Math.max(0.25, moveRatio);

      if (input.stalking) {
        // Low center-of-gravity precision stalk stance
        targetPelvisY = 1.94 + Math.abs(Math.sin(this.walkPhase)) * 0.06 * moveRatio;
        targetPelvisPitch = 0.26;
        targetNeckPitch = -0.14;
        leftKneePitch = 0.42;
        rightKneePitch = 0.42;
        leftAnklePitch = -0.25;
        rightAnklePitch = -0.25;
      } else {
        targetPelvisY = 2.32 + Math.abs(Math.sin(this.walkPhase)) * 0.15 * moveRatio;
        targetPelvisPitch = spec.stancePitch + moveRatio * 0.14;
      }

      if (moveRatio > 0.04) {
        const s = Math.sin(this.walkPhase);
        const c2 = Math.cos(this.walkPhase);
        const amp = (input.stalking ? 0.36 : 0.68) * moveRatio;
        leftHipPitch = s * amp;
        rightHipPitch = -s * amp;
        leftKneePitch += Math.max(0, -c2) * amp * 0.9;
        rightKneePitch += Math.max(0, c2) * amp * 0.9;
        targetPelvisRoll = s * 0.07 * moveRatio;
      } else {
        // Subtle live breathing & idle gaze scan
        targetPelvisY += breath * 0.04;
        targetNeckYaw = Math.sin(t * 0.65) * 0.18;
        targetNeckPitch = -0.18 + Math.sin(t * 1.1) * 0.05;
      }

      // Pre-jump 0.08s anticipation crouch
      if (input.crouchAnticipation > 0.01) {
        const cr = input.crouchAnticipation;
        targetPelvisY -= cr * 0.48;
        leftHipPitch -= cr * 0.55;
        rightHipPitch -= cr * 0.55;
        leftKneePitch += cr * 0.92;
        rightKneePitch += cr * 0.92;
      }
    }

    // Roar jaw & head toss override
    if (input.roarTimer > 0) {
      const rPhase = Math.sin(Math.min(1, input.roarTimer) * Math.PI);
      targetJawOpen = Math.max(targetJawOpen, 0.72 * rPhase);
      targetNeckPitch -= 0.32 * rPhase;
    }

    // Smoothly damp joints
    const dRate = input.mode === 'ragdoll' ? 18 : 13;
    this.pelvis.position.y = THREE.MathUtils.damp(this.pelvis.position.y, targetPelvisY, dRate, dt);
    this.pelvis.rotation.x = THREE.MathUtils.damp(this.pelvis.rotation.x, targetPelvisPitch, dRate, dt);
    this.pelvis.rotation.z = THREE.MathUtils.damp(this.pelvis.rotation.z, targetPelvisRoll, dRate, dt);

    // Wider claw stance when stalking
    const stanceX = input.stalking ? 0.76 : 0.62;
    this.leftLeg.hip.position.x = THREE.MathUtils.damp(this.leftLeg.hip.position.x, -stanceX, 10, dt);
    this.rightLeg.hip.position.x = THREE.MathUtils.damp(this.rightLeg.hip.position.x, stanceX, 10, dt);

    this.leftLeg.hip.rotation.x = THREE.MathUtils.damp(this.leftLeg.hip.rotation.x, leftHipPitch, dRate, dt);
    this.rightLeg.hip.rotation.x = THREE.MathUtils.damp(this.rightLeg.hip.rotation.x, rightHipPitch, dRate, dt);
    this.leftLeg.knee.rotation.x = THREE.MathUtils.damp(this.leftLeg.knee.rotation.x, leftKneePitch, dRate, dt);
    this.rightLeg.knee.rotation.x = THREE.MathUtils.damp(this.rightLeg.knee.rotation.x, rightKneePitch, dRate, dt);
    this.leftLeg.ankle.rotation.x = THREE.MathUtils.damp(this.leftLeg.ankle.rotation.x, leftAnklePitch, dRate, dt);
    this.rightLeg.ankle.rotation.x = THREE.MathUtils.damp(this.rightLeg.ankle.rotation.x, rightAnklePitch, dRate, dt);

    // Keep feet visually horizontal while grounded
    const footLevel = input.mode === 'airborne' || input.mode === 'ragdoll' ? 0.25 : 0;
    this.leftLeg.foot.rotation.x = THREE.MathUtils.damp(
      this.leftLeg.foot.rotation.x,
      footLevel - (leftHipPitch + leftKneePitch + leftAnklePitch) * 0.45,
      dRate,
      dt,
    );
    this.rightLeg.foot.rotation.x = THREE.MathUtils.damp(
      this.rightLeg.foot.rotation.x,
      footLevel - (rightHipPitch + rightKneePitch + rightAnklePitch) * 0.45,
      dRate,
      dt,
    );

    // Neck & jaw
    this.neckBase.rotation.x = THREE.MathUtils.damp(this.neckBase.rotation.x, targetNeckPitch * 0.55, 11, dt);
    this.neckMid.rotation.x = THREE.MathUtils.damp(this.neckMid.rotation.x, targetNeckPitch * 0.45, 11, dt);
    this.neckBase.rotation.y = THREE.MathUtils.damp(this.neckBase.rotation.y, targetNeckYaw * 0.5, 10, dt);
    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, targetNeckYaw * 0.5, 10, dt);
    this.lowerJaw.rotation.x = THREE.MathUtils.damp(this.lowerJaw.rotation.x, targetJawOpen, 16, dt);

    // Forearms counter-sway
    this.leftArm.rotation.x = Math.sin(this.walkPhase) * 0.22 + (input.mode === 'teeter' ? Math.sin(t * 16) * 0.65 : 0);
    this.rightArm.rotation.x = -Math.sin(this.walkPhase) * 0.22 + (input.mode === 'teeter' ? -Math.sin(t * 16) * 0.65 : 0);

    // Articulated 5-segment tail wave + counter-balance whip
    for (let i = 0; i < this.tailSegs.length; i++) {
      const lag = i * 0.58;
      const segYaw =
        tailYawBase * (0.45 + i * 0.14) +
        Math.sin(t * tailWaveFreq - lag) * tailWaveAmp * (0.6 + i * 0.25);
      const segPitch =
        tailPitchBase * (0.5 - i * 0.08) +
        Math.cos(t * tailWaveFreq * 0.65 - lag) * tailWaveAmp * 0.35;
      this.tailSegs[i].rotation.y = THREE.MathUtils.damp(this.tailSegs[i].rotation.y, segYaw, 10, dt);
      this.tailSegs[i].rotation.x = THREE.MathUtils.damp(this.tailSegs[i].rotation.x, segPitch, 10, dt);
    }
  }
}
