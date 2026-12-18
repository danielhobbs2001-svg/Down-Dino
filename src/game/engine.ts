import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import {
  type AudioSettings,
  CHAPTER_DEFS,
  type ConsoleTabId,
  DEFAULT_AUDIO,
  DEFAULT_DINO_CONFIG,
  DEFAULT_GRAPHICS,
  DIFFICULTY_LIST,
  type DifficultyDef,
  type DifficultyId,
  type DinoConfig,
  type GamePhase,
  type GraphicsSettings,
  type HudSnapshot,
  RESHADE_PRESETS,
  type StanceLabel,
  type SurfaceType,
} from './types';
import { ProceduralAudioEngine } from './audio';
import { createProceduralTextureLibrary, type ProceduralTextureLibrary } from './textures';
import {
  createSharedShaderUniforms,
  ReShadeMasterShader,
  type SharedShaderUniforms,
} from './shaders';
import { DinosaurRig } from './dinoModel';
import { buildRainforestWorld, type PlatformNode, type WorldData } from './worldBuilder';

// Module-scope scratch math helpers (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _localPt = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _quatTmp = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

const STORAGE_KEY = 'down_dino_save_v1';

interface SavedProgress {
  bestAltitude: number;
  unlockedChapters: number;
  dino: DinoConfig;
  difficulty: DifficultyId;
  graphics: GraphicsSettings;
  audio: AudioSettings;
  speedrunTimerEnabled: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly reshadePass: ShaderPass;
  private readonly envTexture: THREE.Texture;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly studioFillLight: THREE.PointLight;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;

  private readonly textures: ProceduralTextureLibrary;
  private readonly sharedUniforms: SharedShaderUniforms;
  public readonly audio: ProceduralAudioEngine;
  private readonly world: WorldData;
  private readonly dino: DinosaurRig;

  // Ground-projected soft contact shadow & claw landing ring
  private readonly contactShadowMesh: THREE.Mesh;
  private readonly landingRingMesh: THREE.Mesh;

  // Dino Sense 3D golden particle ribbon
  private readonly sensePoints: THREE.Points;
  private readonly sensePositions: Float32Array;
  private senseActiveTimer = 0;
  private senseCooldownTimer = 0;

  // Swirling Leaf Dissolve particle cloud
  private readonly leafBurstPoints: THREE.Points;
  private readonly leafBurstPositions: Float32Array;
  private readonly leafBurstVels: Float32Array;
  private leafDissolveTimer = 0;

  // State
  private phase: GamePhase = 'intro';
  private activeMenuTab: ConsoleTabId = 'play';
  private dinoConfig: DinoConfig = { ...DEFAULT_DINO_CONFIG };
  private difficulty: DifficultyId = 'normal';
  private graphics: GraphicsSettings = { ...DEFAULT_GRAPHICS };
  private audioSettings: AudioSettings = { ...DEFAULT_AUDIO };
  private speedrunTimerEnabled = true;

  // Cinematic & Handover state
  private introTime = 0;
  private introSnoreFired = false;
  private introCrackFired = false;
  private introWakeRoarFired = false;
  private cinematicScale = 1.35;
  private targetCinematicScale = 1.35;
  private handoverBlend = 0; // 0..1 smooth 0.45s scale/camera handover
  private camPos = new THREE.Vector3(0, 306, -18);
  private camLook = new THREE.Vector3(0, 302, -5);
  private creatorOrbitAngle = 0.65;
  private isDraggingOrbit = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Gameplay Player Physics State (always evaluated at strict 1.0x scale)
  private playerPos = new THREE.Vector3(0, 300.05, 0);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private prevPlayerYaw = 0;
  private turnVelocity = 0;
  private camYaw = 0;
  private camPitch = 0.34;
  private camShake = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpAnticipationTimer = 0;
  private pendingJump = false;
  private standingPlatform: PlatformNode | null = null;
  private standingLocalX = 0;
  private standingSurface: SurfaceType = 'wood';
  private lastGroundedY = 300;
  private stepDistAccum = 0;

  // Foot-Edge Balance & Chaos Ragdoll
  private teeterTimer = 0;
  private teeterDirWorld = new THREE.Vector3();
  private isRagdoll = false;
  private ragdollQuat = new THREE.Quaternion();
  private ragdollAngVel = new THREE.Vector3();
  private ragdollSettleTimer = 0;
  private ragdollFallStartY = 300;

  // Abilities & Run Metrics
  private lives = 9;
  private maxLives = 9;
  private bulletTimeRemaining = 4.0;
  private bulletTimeActive = false;
  private bulletTimeAvailable = true;
  private roarTimer = 0;
  private runTimeSec = 0;
  private hasActiveRun = false;
  private bestAltitude = 300;
  private unlockedChapters = 1;
  private currentChapterIndex = 1;
  private activeCheckpointChapter = 1;
  private lastCheckpointPos = new THREE.Vector3(0, 300.08, 0);
  private lastCheckpointYaw = 0;
  private chapterBannerText: string | null = null;
  private chapterBannerTimer = 0;
  private checkpointNotice: string | null = null;
  private checkpointNoticeTimer = 0;
  private fallsCount = 0;

  // Inputs
  private readonly keys = new Set<string>();
  private pointerLocked = false;

  // Loop management
  private frameId = 0;
  private lastPerfTime = performance.now();
  private elapsedTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    this.loadSavedProgress();
    this.audio = new ProceduralAudioEngine(this.audioSettings);

    // 1. Renderer setup with Software-WebGL guard & HDR ACES pipeline
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.applyResolutionScale();
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Sky Dome & Studio PMREM Environment Map (mandatory on all devices)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2c4b44');
    this.scene.fog = new THREE.FogExp2('#4e6f56', 0.0068);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Procedural Gradient Rainforest Sky Dome
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color('#244b57') },
        uBottom: { value: new THREE.Color('#8fb48c') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          gl_FragColor = vec4(mix(uBottom, uTop, pow(h, 0.72)), 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(240, 20, 14), this.skyMat);
    this.scene.add(this.skyMesh);

    // 3. Camera
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / Math.max(1, h), 0.2, 420);

    // 4. Lighting Rig (Warm Sun Key with dynamic vertical shadow frustum + Cool Hemi + Cinematic Rim + Studio Fill)
    this.hemiLight = new THREE.HemisphereLight('#b7e2d9', '#3d3320', 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffe0a3', 2.8);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#ffd080', 1.25);
    this.scene.add(this.rimLight, this.rimLight.target);

    this.studioFillLight = new THREE.PointLight('#d8f3e8', 2.4, 24, 1.4);
    this.scene.add(this.studioFillLight);

    // 5. Procedural PBR Textures, Shared Uniforms, Rainforest World & Hero Dinosaur
    this.textures = createProceduralTextureLibrary(this.renderer);
    this.sharedUniforms = createSharedShaderUniforms();
    this.world = buildRainforestWorld(this.textures, this.sharedUniforms);
    this.scene.add(this.world.root);

    this.dino = new DinosaurRig(this.dinoConfig, this.textures, this.sharedUniforms);
    this.dino.setVisualScale(1.35);
    this.scene.add(this.dino.root);

    // 6. Ground-Projected Soft Contact Shadow + Claw-Placement Landing Ring
    const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMesh = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadowMap,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    this.scene.add(this.contactShadowMesh);

    const ringGeo = new THREE.PlaneGeometry(2.35, 2.35);
    ringGeo.rotateX(-Math.PI / 2);
    this.landingRingMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        map: this.textures.landingRingMap,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    this.scene.add(this.landingRingMesh);

    // 7. Dino Sense 3D Golden Particle Ribbon
    const senseCount = 72;
    this.sensePositions = new Float32Array(senseCount * 3);
    const senseGeo = new THREE.BufferGeometry();
    senseGeo.setAttribute('position', new THREE.BufferAttribute(this.sensePositions, 3));
    this.sensePoints = new THREE.Points(
      senseGeo,
      new THREE.PointsMaterial({
        map: this.textures.sparkMap,
        color: '#fbbf24',
        size: 1.05,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.sensePoints.frustumCulled = false;
    this.scene.add(this.sensePoints);

    // 8. Leaf Dissolve Burst Particles
    const burstCount = 120;
    this.leafBurstPositions = new Float32Array(burstCount * 3);
    this.leafBurstVels = new Float32Array(burstCount * 3);
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.leafBurstPositions, 3));
    this.leafBurstPoints = new THREE.Points(
      burstGeo,
      new THREE.PointsMaterial({
        map: this.textures.fernMap,
        color: '#52c46a',
        size: 1.45,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.leafBurstPoints.frustumCulled = false;
    this.scene.add(this.leafBurstPoints);

    // 9. Post-Processing Pipeline (RenderPass -> UnrealBloomPass -> Custom GLSL ReShade Master)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.45, 0.78);
    this.composer.addPass(this.bloomPass);

    this.reshadePass = new ShaderPass(ReShadeMasterShader);
    this.reshadePass.uniforms.uResolution.value.set(w, h);
    this.composer.addPass(this.reshadePass);

    // Apply initial difficulty & graphics
    this.applyDifficulty(this.difficulty, false);
    this.applyGraphics(this.graphics);

    // Start Cold Open Intro cleanly
    this.startIntroCinematic();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.tick();
  }

  // =========================================================================
  // PUBLIC API FOR REACT CONSOLE UI & HUD
  // =========================================================================
  public getDinoConfig(): DinoConfig {
    return { ...this.dinoConfig };
  }
  public getGraphicsSettings(): GraphicsSettings {
    return { ...this.graphics };
  }
  public getAudioSettings(): AudioSettings {
    return { ...this.audioSettings };
  }
  public getDifficulty(): DifficultyId {
    return this.difficulty;
  }
  public getSpeedrunTimerEnabled(): boolean {
    return this.speedrunTimerEnabled;
  }

  public setActiveMenuTab(tab: ConsoleTabId): void {
    this.activeMenuTab = tab;
    this.audio.unlock();
  }

  public updateDinoConfig(next: DinoConfig): void {
    this.dinoConfig = { ...next };
    this.dino.applyConfig(this.dinoConfig);
    this.saveProgress();
  }

  public updateGraphics(next: GraphicsSettings): void {
    this.graphics = { ...next };
    this.applyGraphics(this.graphics);
    this.saveProgress();
  }

  public updateAudio(next: AudioSettings): void {
    this.audioSettings = { ...next };
    this.audio.unlock();
    this.audio.updateSettings(this.audioSettings);
    this.saveProgress();
  }

  public setDifficulty(diff: DifficultyId): void {
    this.applyDifficulty(diff, true);
    this.saveProgress();
    this.emitHud();
  }

  public setSpeedrunTimerEnabled(enabled: boolean): void {
    this.speedrunTimerEnabled = enabled;
    this.saveProgress();
    this.emitHud();
  }

  public skipIntro(): void {
    if (this.phase !== 'intro') return;
    this.audio.unlock();
    this.audio.playUiSelect();
    this.finishIntroToMenu();
  }

  public replayIntro(): void {
    this.audio.unlock();
    this.audio.playUiSelect();
    this.startIntroCinematic();
    this.emitHud();
  }

  public startNewRun(startChapter = 1): void {
    this.audio.unlock();
    this.audio.playUiSelect();

    const diffDef = this.getDifficultyDef();
    this.lives = diffDef.lives;
    this.maxLives = diffDef.lives;
    this.runTimeSec = 0;
    this.fallsCount = 0;
    this.hasActiveRun = true;
    this.world.resetBreakaways();
    this.world.setActiveCheckpoints(diffDef.checkpoints);

    const clampedChapter = Math.max(1, Math.min(this.unlockedChapters, startChapter));
    const cp = this.world.checkpoints.find((c) => c.chapter === clampedChapter) ?? this.world.checkpoints[0];
    this.activeCheckpointChapter = clampedChapter;
    this.lastCheckpointPos.copy(cp.spawnPos);
    this.lastCheckpointYaw = cp.spawnYaw;

    this.placePlayerAt(cp.spawnPos, cp.spawnYaw);
    this.camYaw = cp.spawnYaw + Math.PI;
    this.camPitch = 0.36;

    this.bulletTimeRemaining = 4.0;
    this.bulletTimeActive = false;
    this.bulletTimeAvailable = true;

    this.triggerChapterBanner(clampedChapter);
    this.beginSeamlessGameplayHandover();
  }

  public resumeRun(): void {
    if (!this.hasActiveRun) {
      this.startNewRun(1);
      return;
    }
    this.audio.unlock();
    this.audio.playUiSelect();
    this.beginSeamlessGameplayHandover();
  }

  public pauseToMenu(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.bulletTimeActive = false;
    this.targetCinematicScale = 1.35;
    this.releasePointerLock();
    this.audio.playUiBack();
    this.emitHud();
  }

  public returnToMainMenu(): void {
    this.phase = 'menu';
    this.activeMenuTab = 'play';
    this.bulletTimeActive = false;
    this.isRagdoll = false;
    this.targetCinematicScale = 1.35;
    this.releasePointerLock();
    this.placePlayerAt(new THREE.Vector3(0, 300.05, 0), 0);
    this.audio.playUiBack();
    this.emitHud();
  }

  public triggerRoar(): void {
    this.audio.unlock();
    if (this.roarTimer > 0.25) return;
    this.roarTimer = 1.15;
    this.camShake = Math.max(this.camShake, 0.35);
    this.audio.playRoar(this.dino.getSpeciesDef().roarPitch);
  }

  // =========================================================================
  // INTERNAL SETUP & CINEMATICS
  // =========================================================================
  private getDifficultyDef(): DifficultyDef {
    return DIFFICULTY_LIST.find((d) => d.id === this.difficulty) ?? DIFFICULTY_LIST[1];
  }

  private applyDifficulty(diff: DifficultyId, resetLives: boolean): void {
    this.difficulty = diff;
    const def = this.getDifficultyDef();
    this.maxLives = def.lives;
    if (resetLives) this.lives = def.lives;
    this.world.setActiveCheckpoints(def.checkpoints);
  }

  private applyResolutionScale(): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const pr = Math.min(2.25, Math.max(0.65, baseDpr * this.graphics.resolutionScale));
    this.renderer.setPixelRatio(pr);
  }

  private applyGraphics(g: GraphicsSettings): void {
    const preset = RESHADE_PRESETS[g.reshadePreset] ?? RESHADE_PRESETS.canopy_natural;
    this.applyResolutionScale();

    this.bloomPass.enabled = g.bloomEnabled && !this.isSoftwareGl;
    this.bloomPass.strength = preset.bloomStrength;
    this.bloomPass.threshold = preset.bloomThreshold;

    const u = this.reshadePass.uniforms;
    u.uSharpen.value = preset.sharpen;
    u.uContrast.value = preset.contrast;
    u.uSaturation.value = preset.saturation;
    u.uExposure.value = preset.exposure;
    u.uWarmth.value = preset.warmth;
    u.uTint.value.set(preset.tint[0], preset.tint[1], preset.tint[2]);
    u.uVignette.value = preset.vignette;
    u.uGrainEnabled.value = g.filmGrainVignette ? 1.0 : 0.0;

    this.world.godRayGroup.visible = g.godRaysEnabled;
    this.contactShadowMesh.visible = g.contactShadowsEnabled;
    this.renderer.toneMappingExposure = preset.exposure;
  }

  private startIntroCinematic(): void {
    this.phase = 'intro';
    this.introTime = 0;
    this.introSnoreFired = false;
    this.introCrackFired = false;
    this.introWakeRoarFired = false;
    this.world.resetIntroNest();
    this.cinematicScale = 1.35;
    this.targetCinematicScale = 1.35;
    this.dino.setVisualScale(1.35);
    this.isRagdoll = false;
    this.teeterTimer = 0;
    this.sharedUniforms.uDissolve.value = 0;

    // Place hero dinosaur sleeping inside the summit fern nest
    this.playerPos.set(0, 300.28, -5.8);
    this.playerYaw = 0.22;
    this.dino.root.position.copy(this.playerPos);
    this.dino.root.rotation.set(0, this.playerYaw, 0);

    // Beat 1 establishing telephoto frame
    this.camPos.set(9.5, 305.5, -16.5);
    this.camLook.set(0, 301.8, -5.8);
    this.camera.fov = 36;
    this.camera.updateProjectionMatrix();
  }

  private finishIntroToMenu(): void {
    this.phase = 'menu';
    this.activeMenuTab = 'play';
    this.targetCinematicScale = 1.35;
    // Settle hero dinosaur perched dramatically on the summit ironwood bough
    this.playerPos.set(0, 300.05, 0);
    this.playerYaw = 0.15;
    this.dino.root.position.copy(this.playerPos);
    this.dino.root.rotation.set(0, this.playerYaw, 0);
    // Keep broken nest tumbled away
    this.world.deadwoodGroup.visible = false;
    this.world.nestGroup.visible = false;
    this.emitHud();
  }

  private beginSeamlessGameplayHandover(): void {
    this.phase = 'playing';
    this.targetCinematicScale = 1.0;
    this.handoverBlend = 0; // Smooth 0.45s scale + camera swoop!
    this.isRagdoll = false;
    this.teeterTimer = 0;
    this.sharedUniforms.uDissolve.value = 0;
    this.emitHud();
  }

  private placePlayerAt(pos: THREE.Vector3, yaw: number): void {
    this.playerPos.copy(pos);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = yaw;
    this.prevPlayerYaw = yaw;
    this.grounded = true;
    this.coyoteTimer = 0.1;
    this.teeterTimer = 0;
    this.isRagdoll = false;
    this.ragdollSettleTimer = 0;
    this.lastGroundedY = pos.y;
    this.leafDissolveTimer = 0;
    this.sharedUniforms.uDissolve.value = 0;
    this.dino.root.position.copy(pos);
    this.dino.root.rotation.set(0, yaw, 0);
    this.dino.root.quaternion.setFromEuler(this.dino.root.rotation);
  }

  private triggerChapterBanner(chapterIdx: number): void {
    const ch = CHAPTER_DEFS[chapterIdx - 1];
    if (!ch) return;
    this.chapterBannerText = `CHAPTER ${ch.roman} · ${ch.name}`;
    this.chapterBannerTimer = 3.2;
  }

  // =========================================================================
  // PHYSICS, 4-RAY FOOT-EDGE BALANCE & RAGDOLL ENGINE
  // =========================================================================
  /**
   * Tests a single downward vertical ray at (wx, wy, wz) against all intact platforms.
   * Returns highest valid hit below rayOriginY within maxDist.
   */
  private samplePlatformBelow(
    wx: number,
    rayOriginY: number,
    wz: number,
    maxDist: number,
  ): { platform: PlatformNode; hitY: number; localX: number } | null {
    let bestHitY = -Infinity;
    let bestPlatform: PlatformNode | null = null;
    let bestLocalX = 0;

    for (let i = 0; i < this.world.platforms.length; i++) {
      const p = this.world.platforms[i];
      if (p.breakState === 'fallen') continue;

      // Coarse vertical & radial reject
      if (p.pos.y > rayOriginY + 2.5 || p.pos.y < rayOriginY - maxDist - 3.0) continue;
      const dx = wx - p.pos.x;
      const dz = wz - p.pos.z;
      const maxR = p.halfW + p.halfL + 1.5;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      // Transform probe into platform's local OBB space
      _localPt.set(wx - p.pos.x, rayOriginY - p.pos.y, wz - p.pos.z).applyQuaternion(p.invQuat);

      if (Math.abs(_localPt.x) <= p.halfW && Math.abs(_localPt.z) <= p.halfL) {
        // Compute world surface elevation at this local (x, z) on top face (local y = 0)
        _v4.set(_localPt.x, 0, _localPt.z).applyQuaternion(p.quat).add(p.pos);
        const surfY = _v4.y;
        const drop = rayOriginY - surfY;
        if (drop >= -0.65 && drop <= maxDist && surfY > bestHitY) {
          bestHitY = surfY;
          bestPlatform = p;
          bestLocalX = _localPt.x;
        }
      }
    }

    if (!bestPlatform) return null;
    return { platform: bestPlatform, hitY: bestHitY, localX: bestLocalX };
  }

  private stepGameplayPhysics(dt: number): void {
    // Handle Swirling Leaf Dissolve respawn transition
    if (this.leafDissolveTimer > 0) {
      this.leafDissolveTimer -= dt;
      const prog = 1 - Math.max(0, this.leafDissolveTimer) / 0.85;
      this.sharedUniforms.uDissolve.value = Math.min(1, prog * 1.15);
      this.updateLeafBurst(dt);
      if (this.leafDissolveTimer <= 0) {
        (this.leafBurstPoints.material as THREE.PointsMaterial).opacity = 0;
        this.handleFatalRespawn();
      }
      return;
    }

    if (this.isRagdoll) {
      this.stepRagdollPhysics(dt);
      return;
    }

    const diffDef = this.getDifficultyDef();
    const stalking = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('ControlLeft');

    // 1. Directional input relative to zero-lag third-person camera yaw
    let inX = 0;
    let inZ = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inZ -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;

    // Optional keyboard camera orbit (J / L)
    if (this.keys.has('KeyJ')) this.camYaw += 1.9 * dt;
    if (this.keys.has('KeyL')) this.camYaw -= 1.9 * dt;

    const hasInput = inX !== 0 || inZ !== 0;
    const camFwdX = -Math.sin(this.camYaw);
    const camFwdZ = -Math.cos(this.camYaw);
    const camRightX = Math.cos(this.camYaw);
    const camRightZ = -Math.sin(this.camYaw);

    let wishX = camFwdX * inZ + camRightX * inX;
    let wishZ = camFwdZ * inZ + camRightZ * inX;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    // 2. Signature 90% Instant Snap Rotation from idle (10% smooth damping while moving)
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (hasInput) {
      const targetYaw = Math.atan2(wishX, wishZ);
      let deltaYaw = targetYaw - this.playerYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

      if (horizSpeed < 1.35) {
        // 90% instant snap turn from idle so you never walk off a narrow bough while turning!
        this.playerYaw += deltaYaw * 0.9;
      } else {
        this.playerYaw += deltaYaw * Math.min(1, 1 - Math.pow(0.08, dt * 12));
      }
    }

    // Compute angular turn velocity for counter-balancing tail whip
    let rawTurn = this.playerYaw - this.prevPlayerYaw;
    while (rawTurn > Math.PI) rawTurn -= Math.PI * 2;
    while (rawTurn < -Math.PI) rawTurn += Math.PI * 2;
    this.turnVelocity = dt > 0.0001 ? rawTurn / dt : 0;
    this.prevPlayerYaw = this.playerYaw;

    // 3. Horizontal acceleration & Wet Basalt slippery surface friction
    const maxSpeed = stalking ? 3.7 : 10.4;
    const surfaceFriction = this.grounded && this.standingPlatform ? this.standingPlatform.friction : 1.0;

    if (this.grounded) {
      const accel = (hasInput ? 24 : 18) * surfaceFriction;
      const targetVx = hasInput ? wishX * maxSpeed : 0;
      const targetVz = hasInput ? wishZ * maxSpeed : 0;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, accel, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, accel, dt);

      // Add subtle sideways pull on tilted liana logs
      if (this.standingPlatform && Math.abs(this.standingPlatform.roll) > 0.03) {
        const tiltPush = Math.sin(this.standingPlatform.roll) * 14.5 * dt;
        this.playerVel.x += Math.cos(this.standingPlatform.baseYaw) * tiltPush;
        this.playerVel.z -= Math.sin(this.standingPlatform.baseYaw) * tiltPush;
      }
    } else {
      // 85% responsive mid-air directional steering!
      if (hasInput) {
        this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, wishX * maxSpeed * 0.95, 7.8, dt);
        this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, wishZ * maxSpeed * 0.95, 7.8, dt);
      } else {
        this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, 0, 1.4, dt);
        this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, 0, 1.4, dt);
      }
    }

    // 4. Jump with 0.08s anticipation crouch + high gravity hangtime
    if (this.grounded) {
      this.coyoteTimer = 0.09;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.pendingJump) {
      this.jumpAnticipationTimer -= dt;
      if (this.jumpAnticipationTimer <= 0) {
        this.pendingJump = false;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.teeterTimer = 0;
        this.playerVel.y = 14.8;
        this.standingPlatform = null;
        this.audio.playJump();
      }
    }

    // 5. Gravity & Position Integration
    this.playerVel.y -= 32.0 * dt;
    this.playerVel.y = Math.max(this.playerVel.y, -58);

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // 6. Signature 4-Ray Precision Foot-Edge Balance System (always evaluated at strict 1.0x dimensions!)
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const footProbes: [number, number][] = [
      [-0.78, 0.28], // Left outer claw
      [-0.32, -0.18], // Left inner claw
      [0.32, -0.18], // Right inner claw
      [0.78, 0.28], // Right outer claw
    ];

    let hits = 0;
    let highestHitY = -Infinity;
    let hitPlatform: PlatformNode | null = null;
    let hitLocalX = 0;
    let missVecX = 0;
    let missVecZ = 0;

    const probeOriginY = this.playerPos.y + 1.15;
    const probeMaxDist = this.grounded ? 1.85 : 1.45;

    for (let i = 0; i < 4; i++) {
      const lx = footProbes[i][0];
      const lz = footProbes[i][1];
      const wx = this.playerPos.x + lx * cosY + lz * sinY;
      const wz = this.playerPos.z - lx * sinY + lz * cosY;

      const res = this.samplePlatformBelow(wx, probeOriginY, wz, probeMaxDist);
      if (res && this.playerVel.y <= 1.2) {
        hits++;
        if (res.hitY > highestHitY) {
          highestHitY = res.hitY;
          hitPlatform = res.platform;
          hitLocalX = res.localX;
        }
      } else {
        missVecX += wx - this.playerPos.x;
        missVecZ += wz - this.playerPos.z;
      }
    }

    // Center ray backup for crisp landing
    const centerRes = this.samplePlatformBelow(this.playerPos.x, probeOriginY, this.playerPos.z, probeMaxDist);
    const shouldLand =
      this.playerVel.y <= 1.2 &&
      ((hits >= 1 && highestHitY >= this.playerPos.y - 0.55) ||
        (centerRes !== null && centerRes.hitY >= this.playerPos.y - 0.55));

    if (shouldLand) {
      const targetY = Math.max(highestHitY, centerRes ? centerRes.hitY : -Infinity);
      const landPlat = hitPlatform ?? centerRes!.platform;

      if (!this.grounded && this.playerVel.y < -5) {
        const impact = Math.abs(this.playerVel.y);
        const dropHeight = this.lastGroundedY - targetY;
        this.audio.playLand(impact, landPlat.surface);
        this.camShake = Math.max(this.camShake, Math.min(0.45, impact / 45));

        // Massive uncontrolled high-velocity drop (>26m) causes tumble impact!
        if (dropHeight > 26 && landPlat.kind !== 'shrine') {
          this.enterRagdollOrDissolve(
            new THREE.Vector3(this.playerVel.x * 0.5, 4.5, this.playerVel.z * 0.5),
            dropHeight,
          );
          return;
        }
      }

      this.playerPos.y = targetY;
      this.playerVel.y = 0;
      this.grounded = true;
      this.standingPlatform = landPlat;
      this.standingLocalX = hitLocalX;
      this.standingSurface = landPlat.surface;
      this.lastGroundedY = targetY;

      // Footstep cadence audio
      if (horizSpeed > 0.8) {
        this.stepDistAccum += horizSpeed * dt;
        const strideLen = stalking ? 1.85 : 2.95;
        if (this.stepDistAccum >= strideLen) {
          this.stepDistAccum = 0;
          this.audio.playFootstep(this.standingSurface, stalking);
        }
      }

      // Check Victory on Ancient Ground Shrine (Y = 0m)
      if (landPlat.kind === 'shrine') {
        this.triggerVictoryCinematic();
        return;
      }

      // Check Balance-Loss Teeter Condition: >= 50% of 4 foot rays lose surface contact!
      if (hits <= 2) {
        const teeterRate = stalking ? 0.62 : 1.0;
        this.teeterTimer += dt * teeterRate;
        this.audio.playTeeterCreak();

        const missLen = Math.hypot(missVecX, missVecZ);
        if (missLen > 0.01) {
          this.teeterDirWorld.set(missVecX / missLen, 0, missVecZ / missLen);
        }

        if (this.teeterTimer >= diffDef.teeterGrace) {
          // Footing lost -> Chaos Ragdoll Tumble or Leaf Dissolve!
          const pushVel = new THREE.Vector3(
            this.teeterDirWorld.x * 5.2 + this.playerVel.x * 0.45,
            2.4,
            this.teeterDirWorld.z * 5.2 + this.playerVel.z * 0.45,
          );
          this.enterRagdollOrDissolve(pushVel, 0);
          return;
        }
      } else {
        this.teeterTimer = Math.max(0, this.teeterTimer - dt * 2.4);
      }
    } else {
      this.grounded = false;
      this.standingPlatform = null;
      this.teeterTimer = 0;
    }

    // 7. Check Amber Totem Checkpoint Activation & Chapter Progression
    const alt = Math.max(0, Math.min(300, this.playerPos.y));
    if (alt < this.bestAltitude) {
      this.bestAltitude = alt;
    }

    const newChap = Math.min(6, Math.max(1, Math.floor((300 - alt) / 50) + 1));
    if (newChap !== this.currentChapterIndex) {
      this.currentChapterIndex = newChap;
      if (newChap > this.unlockedChapters) {
        this.unlockedChapters = newChap;
        this.saveProgress();
      }
      this.triggerChapterBanner(newChap);
    }

    for (const cp of this.world.checkpoints) {
      if (!cp.enabled || cp.activated) continue;
      if (this.playerPos.distanceTo(cp.pos) < 5.2) {
        this.world.activateCheckpoint(cp.chapter);
        this.activeCheckpointChapter = cp.chapter;
        this.lastCheckpointPos.copy(cp.spawnPos);
        this.lastCheckpointYaw = cp.spawnYaw;
        this.bulletTimeRemaining = 4.0;
        this.bulletTimeAvailable = true;
        this.checkpointNotice = `AMBER TOTEM ACTIVATED · CHAPTER ${CHAPTER_DEFS[cp.chapter - 1].roman}`;
        this.checkpointNoticeTimer = 2.8;
        this.audio.playCheckpoint();
        if (cp.chapter > this.unlockedChapters) {
          this.unlockedChapters = cp.chapter;
          this.saveProgress();
        }
      }
    }

    // Abyss floor out-of-bounds rescue
    if (this.playerPos.y < -10) {
      this.handleFatalRespawn();
      return;
    }

    // Update Dino visual root transform
    this.dino.root.position.copy(this.playerPos);
    this.dino.root.rotation.set(0, this.playerYaw, 0);
  }

  private enterRagdollOrDissolve(launchVel: THREE.Vector3, preFallHeight: number): void {
    this.fallsCount++;
    this.bulletTimeActive = false;
    this.grounded = false;
    this.standingPlatform = null;
    this.teeterTimer = 0;
    this.audio.playRoar(this.dino.getSpeciesDef().roarPitch * 1.15);

    if (this.graphics.fallEffectMode === 'leaf_dissolve') {
      // Swirling Leaf Dissolve mode
      this.leafDissolveTimer = 0.85;
      this.spawnLeafBurst(this.playerPos);
      return;
    }

    // Full Chaos Ragdoll Tumble!
    this.isRagdoll = true;
    this.ragdollSettleTimer = 0;
    this.ragdollFallStartY = this.playerPos.y + preFallHeight;
    this.playerVel.copy(launchVel);
    this.ragdollQuat.setFromEuler(new THREE.Euler(0, this.playerYaw, 0, 'YXZ'));
    this.ragdollAngVel.set(
      (Math.random() - 0.5) * 6.5 + 3.0,
      (Math.random() - 0.5) * 5.0,
      (Math.random() - 0.5) * 6.5,
    );
  }

  private stepRagdollPhysics(dt: number): void {
    this.playerVel.y -= 31.0 * dt;
    this.playerVel.y = Math.max(this.playerVel.y, -58);

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Spin ragdoll body
    _eulerTmp.set(
      this.ragdollAngVel.x * dt,
      this.ragdollAngVel.y * dt,
      this.ragdollAngVel.z * dt,
    );
    _quatTmp.setFromEuler(_eulerTmp);
    this.ragdollQuat.premultiply(_quatTmp);
    this.ragdollAngVel.multiplyScalar(Math.pow(0.85, dt));

    // Collide & bounce realistically off lower branches and platforms!
    const hit = this.samplePlatformBelow(this.playerPos.x, this.playerPos.y + 1.6, this.playerPos.z, 2.2);
    if (hit && this.playerPos.y <= hit.hitY + 0.5 && this.playerVel.y < 0) {
      const impact = Math.abs(this.playerVel.y);
      this.playerPos.y = hit.hitY + 0.45;
      if (impact > 5.5) {
        this.audio.playRagdollHit(impact / 22);
        this.camShake = Math.max(this.camShake, Math.min(0.55, impact / 32));
        this.playerVel.y = impact * 0.34;
        this.playerVel.x = this.playerVel.x * 0.65 + (Math.random() - 0.5) * 4.5;
        this.playerVel.z = this.playerVel.z * 0.65 + (Math.random() - 0.5) * 4.5;
        this.ragdollAngVel.set(
          (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 8,
        );
      } else {
        this.playerVel.y = 0;
        this.playerVel.x *= Math.pow(0.15, dt);
        this.playerVel.z *= Math.pow(0.15, dt);
        this.ragdollAngVel.multiplyScalar(Math.pow(0.1, dt));
      }

      // Check if dinosaur settled on a lower branch!
      if (this.playerVel.length() < 2.1) {
        this.ragdollSettleTimer += dt;
        if (this.ragdollSettleTimer > 0.65) {
          const totalDrop = this.ragdollFallStartY - this.playerPos.y;
          if (hit.platform.kind === 'shrine') {
            this.isRagdoll = false;
            this.triggerVictoryCinematic();
            return;
          }
          if (totalDrop > 52) {
            this.handleFatalRespawn();
          } else {
            // Miraculous survival on a lower branch — get back up and keep descending!
            this.isRagdoll = false;
            this.playerPos.y = hit.hitY;
            this.playerVel.set(0, 0, 0);
            this.grounded = true;
            this.lastGroundedY = hit.hitY;
            this.dino.root.quaternion.setFromEuler(new THREE.Euler(0, this.playerYaw, 0));
          }
          return;
        }
      }
    } else {
      this.ragdollSettleTimer = 0;
    }

    if (this.playerPos.y < -12) {
      this.handleFatalRespawn();
      return;
    }

    this.dino.root.position.copy(this.playerPos);
    this.dino.root.quaternion.copy(this.ragdollQuat);
  }

  private handleFatalRespawn(): void {
    const diffDef = this.getDifficultyDef();
    if (Number.isFinite(diffDef.lives)) {
      this.lives = Math.max(0, this.lives - 1);
      if (this.lives <= 0) {
        this.phase = 'gameover';
        this.isRagdoll = false;
        this.bulletTimeActive = false;
        this.releasePointerLock();
        this.emitHud();
        return;
      }
    }

    // No Chance mode: zero checkpoints — always resets to Y = 300m!
    if (diffDef.checkpoints.length === 0) {
      this.lastCheckpointPos.set(0, 300.08, 0);
      this.lastCheckpointYaw = 0;
      this.activeCheckpointChapter = 1;
    }

    this.world.resetBreakaways();
    this.placePlayerAt(this.lastCheckpointPos, this.lastCheckpointYaw);
    this.camYaw = this.lastCheckpointYaw + Math.PI;
    this.bulletTimeRemaining = 4.0;
    this.bulletTimeAvailable = true;
    this.bulletTimeActive = false;
    this.checkpointNotice =
      diffDef.checkpoints.length === 0
        ? 'NO CHANCE · RETURNED TO SUMMIT (300m)'
        : `RESPAWNED AT CHAPTER ${CHAPTER_DEFS[this.activeCheckpointChapter - 1].roman} TOTEM`;
    this.checkpointNoticeTimer = 2.2;
    this.emitHud();
  }

  private triggerVictoryCinematic(): void {
    this.phase = 'victory';
    this.isRagdoll = false;
    this.bulletTimeActive = false;
    this.bestAltitude = 0;
    this.unlockedChapters = 6;
    this.targetCinematicScale = 1.35;
    this.roarTimer = 1.4;
    this.playerPos.set(0, 0.05, 0);
    this.dino.root.position.copy(this.playerPos);
    this.dino.root.rotation.set(0, 0, 0);
    this.releasePointerLock();
    this.audio.playVictory();
    this.audio.playRoar(this.dino.getSpeciesDef().roarPitch);
    this.saveProgress();
    this.emitHud();
  }

  // =========================================================================
  // ABILITIES: DINO SENSE RIBBON, BULLET-TIME, CONTACT SHADOW, LEAF BURST
  // =========================================================================
  private triggerDinoSense(): void {
    if (this.senseCooldownTimer > 0) return;
    this.senseActiveTimer = 3.8;
    this.senseCooldownTimer = 5.5;
    this.audio.playDinoSense();
  }

  private toggleBulletTime(): void {
    if (this.bulletTimeActive) {
      this.bulletTimeActive = false;
      this.audio.playBulletTime(false);
      return;
    }
    if (!this.bulletTimeAvailable || this.bulletTimeRemaining <= 0.05) return;
    this.bulletTimeActive = true;
    this.audio.playBulletTime(true);
  }

  private updateDinoSenseRibbon(dt: number): void {
    if (this.senseCooldownTimer > 0) {
      this.senseCooldownTimer = Math.max(0, this.senseCooldownTimer - dt);
    }
    const mat = this.sensePoints.material as THREE.PointsMaterial;
    if (this.senseActiveTimer <= 0) {
      mat.opacity = THREE.MathUtils.damp(mat.opacity, 0, 6, dt);
      return;
    }
    this.senseActiveTimer = Math.max(0, this.senseActiveTimer - dt);
    mat.opacity = THREE.MathUtils.damp(mat.opacity, 0.95, 8, dt);

    // Find next 2 safe lower platforms beneath the dinosaur to thread the golden ribbon!
    const candidates = this.world.platforms
      .filter((p) => p.breakState !== 'fallen' && p.pos.y < this.playerPos.y - 1.2 && p.pos.y > this.playerPos.y - 24)
      .sort((a, b) => a.pos.distanceToSquared(this.playerPos) - b.pos.distanceToSquared(this.playerPos));

    const p0 = _v1.copy(this.playerPos).add(new THREE.Vector3(0, 2.4, 0));
    const p1 = candidates[0]
      ? _v2.copy(candidates[0].pos).add(new THREE.Vector3(0, 1.4, 0))
      : _v2.set(0, Math.max(0, this.playerPos.y - 8), 0);
    const p2 = candidates[1]
      ? _v3.copy(candidates[1].pos).add(new THREE.Vector3(0, 1.4, 0))
      : _v3.copy(p1).add(new THREE.Vector3(0, -6, 0));

    const count = this.sensePositions.length / 3;
    for (let i = 0; i < count; i++) {
      const t = ((i / count) + this.elapsedTime * 0.42) % 1;
      // Quadratic Bezier interpolation p0 -> p1 -> p2 with flowing helical ribbon shimmer
      const inv = 1 - t;
      const bx = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
      const by = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y;
      const bz = inv * inv * p0.z + 2 * inv * t * p1.z + t * t * p2.z;
      const swirl = Math.sin(t * 18 + this.elapsedTime * 5) * 0.38;
      this.sensePositions[i * 3] = bx + swirl;
      this.sensePositions[i * 3 + 1] = by + Math.cos(t * 14 + this.elapsedTime * 4) * 0.25;
      this.sensePositions[i * 3 + 2] = bz - swirl;
    }
    (this.sensePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateContactShadowAndLandingRing(): void {
    if (!this.graphics.contactShadowsEnabled || this.phase === 'intro') {
      this.contactShadowMesh.visible = false;
      this.landingRingMesh.visible = false;
      return;
    }
    const below = this.samplePlatformBelow(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z, 26);
    if (!below) {
      this.contactShadowMesh.visible = false;
      this.landingRingMesh.visible = false;
      return;
    }
    const heightAbove = Math.max(0, this.playerPos.y - below.hitY);
    const fade = Math.max(0, 1 - heightAbove / 22);

    this.contactShadowMesh.visible = true;
    this.contactShadowMesh.position.set(this.playerPos.x, below.hitY + 0.04, this.playerPos.z);
    const sc = (0.9 + heightAbove * 0.04) * this.cinematicScale;
    this.contactShadowMesh.scale.set(sc, sc, sc);
    (this.contactShadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.62 * fade;

    // Show crisp amber claw-placement landing ring when airborne!
    const showRing = this.phase === 'playing' && !this.grounded && !this.isRagdoll;
    this.landingRingMesh.visible = showRing;
    if (showRing) {
      this.landingRingMesh.position.set(this.playerPos.x, below.hitY + 0.06, this.playerPos.z);
      this.landingRingMesh.rotation.y = this.elapsedTime * 1.4;
      const rScale = 0.85 + Math.min(1.0, heightAbove * 0.045);
      this.landingRingMesh.scale.set(rScale, rScale, rScale);
      (this.landingRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
    }
  }

  private spawnLeafBurst(origin: THREE.Vector3): void {
    const count = this.leafBurstPositions.length / 3;
    for (let i = 0; i < count; i++) {
      this.leafBurstPositions[i * 3] = origin.x + (Math.random() - 0.5) * 2.5;
      this.leafBurstPositions[i * 3 + 1] = origin.y + Math.random() * 4.0;
      this.leafBurstPositions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 2.5;
      const ang = Math.random() * Math.PI * 2;
      this.leafBurstVels[i * 3] = Math.cos(ang) * (3 + Math.random() * 5);
      this.leafBurstVels[i * 3 + 1] = 2 + Math.random() * 5;
      this.leafBurstVels[i * 3 + 2] = Math.sin(ang) * (3 + Math.random() * 5);
    }
    (this.leafBurstPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.leafBurstPoints.material as THREE.PointsMaterial).opacity = 1.0;
  }

  private updateLeafBurst(dt: number): void {
    const count = this.leafBurstPositions.length / 3;
    for (let i = 0; i < count; i++) {
      this.leafBurstPositions[i * 3] += this.leafBurstVels[i * 3] * dt;
      this.leafBurstPositions[i * 3 + 1] += this.leafBurstVels[i * 3 + 1] * dt;
      this.leafBurstPositions[i * 3 + 2] += this.leafBurstVels[i * 3 + 2] * dt;
      this.leafBurstVels[i * 3 + 1] -= 3.2 * dt;
    }
    (this.leafBurstPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.leafBurstPoints.material as THREE.PointsMaterial).opacity = Math.max(0, this.leafDissolveTimer / 0.85);
  }

  // =========================================================================
  // CAMERA CHOREOGRAPHY, ATMOSPHERE & MAIN TICK LOOP
  // =========================================================================
  private updateAtmosphere(dt: number): void {
    const alt = THREE.MathUtils.clamp(this.playerPos.y, 0, 300);
    // Smoothly blend lighting & volumetric fog between chapters based on exact altitude
    const chFloat = (300 - alt) / 50;
    const idxA = Math.min(5, Math.max(0, Math.floor(chFloat)));
    const idxB = Math.min(5, idxA + 1);
    const frac = THREE.MathUtils.clamp(chFloat - idxA, 0, 1);

    const cA = CHAPTER_DEFS[idxA];
    const cB = CHAPTER_DEFS[idxB];

    _colorA.set(cA.fogColor).lerp(_colorB.set(cB.fogColor), frac);
    (this.scene.fog as THREE.FogExp2).color.lerp(_colorA, dt * 3);
    (this.scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(cA.fogDensity, cB.fogDensity, frac);
    this.sharedUniforms.uFogColor.value.copy((this.scene.fog as THREE.FogExp2).color);
    this.sharedUniforms.uFogDensity.value = (this.scene.fog as THREE.FogExp2).density;

    _colorA.set(cA.skyTop).lerp(_colorB.set(cB.skyTop), frac);
    this.skyMat.uniforms.uTop.value.lerp(_colorA, dt * 3);
    _colorA.set(cA.skyBottom).lerp(_colorB.set(cB.skyBottom), frac);
    this.skyMat.uniforms.uBottom.value.lerp(_colorA, dt * 3);
    this.skyMesh.position.copy(this.playerPos);

    _colorA.set(cA.sunColor).lerp(_colorB.set(cB.sunColor), frac);
    this.sunLight.color.lerp(_colorA, dt * 3);
    this.sunLight.intensity = THREE.MathUtils.lerp(cA.sunIntensity, cB.sunIntensity, frac);

    _colorA.set(cA.hemiSky).lerp(_colorB.set(cB.hemiSky), frac);
    this.hemiLight.color.lerp(_colorA, dt * 3);
    _colorA.set(cA.hemiGround).lerp(_colorB.set(cB.hemiGround), frac);
    this.hemiLight.groundColor.lerp(_colorA, dt * 3);

    // Track cascaded shadow frustum & rim lights vertically with player dinosaur
    this.sunLight.position.set(this.playerPos.x + 26, this.playerPos.y + 44, this.playerPos.z + 22);
    this.sunLight.target.position.copy(this.playerPos);
    this.sunLight.target.updateMatrixWorld();

    this.rimLight.position.set(this.playerPos.x - 18, this.playerPos.y + 12, this.playerPos.z - 22);
    this.rimLight.target.position.copy(this.playerPos);
    this.rimLight.target.updateMatrixWorld();

    const isCreator = (this.phase === 'menu' || this.phase === 'paused') && this.activeMenuTab === 'creator';
    this.studioFillLight.intensity = THREE.MathUtils.damp(
      this.studioFillLight.intensity,
      isCreator ? 5.2 : this.phase === 'playing' ? 0.6 : 2.6,
      5,
      dt,
    );
    this.studioFillLight.position.set(this.playerPos.x + 6, this.playerPos.y + 5.5, this.playerPos.z + 6);
  }

  private updateCameraAndCinematics(rawDt: number): void {
    // 1. GTA V Hero Cinematic Scaling (1.35x in cinematics/menus -> 1.0x in 0.45s handover)
    const scaleSpeed = this.targetCinematicScale < this.cinematicScale ? 9.5 : 4.5;
    this.cinematicScale = THREE.MathUtils.damp(this.cinematicScale, this.targetCinematicScale, scaleSpeed, rawDt);
    this.dino.setVisualScale(this.cinematicScale);

    const isHeroCinematic = this.phase !== 'playing';
    this.sharedUniforms.uCinematicRim.value = THREE.MathUtils.damp(
      this.sharedUniforms.uCinematicRim.value,
      isHeroCinematic ? 1.0 : 0.0,
      5,
      rawDt,
    );

    // 2. Cold Open Intro Beat Choreography (0.0s -> 7.2s)
    if (this.phase === 'intro') {
      this.introTime += rawDt;

      if (this.introTime < 2.5) {
        // Beat 1: Wide telephoto establishing shot through golden canopy god-rays onto sleeping 1.35x dino
        if (!this.introSnoreFired && this.introTime > 0.4) {
          this.introSnoreFired = true;
          this.audio.playSnore();
        }
        const p = this.introTime / 2.5;
        _camTargetPos.set(11.5 - p * 3.5, 305.5 - p * 1.4, -15.5 + p * 3.2);
        _camTargetLook.set(0, 301.8, -5.8);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 36, 4, rawDt);
      } else if (this.introTime < 4.8) {
        // Beat 2: Tight low-angle snout/claw close-up + seismic rumble + deadwood cracks & snaps!
        const b2 = (this.introTime - 2.5) / 2.3;
        if (!this.introCrackFired && this.introTime > 3.15) {
          this.introCrackFired = true;
          this.camShake = 0.65;
          this.audio.playBranchCrack();
        }
        if (this.introTime > 3.2) {
          const fallT = this.introTime - 3.2;
          this.world.deadwoodGroup.position.y = 300.1 - fallT * fallT * 14;
          this.world.deadwoodGroup.rotation.x = fallT * 1.35;
          this.world.nestGroup.rotation.x = -Math.min(0.45, fallT * 0.42);
        }
        _camTargetPos.set(4.6 - b2 * 1.1, 301.6 + b2 * 0.6, -2.2 - b2 * 0.8);
        _camTargetLook.set(0, 302.1, -5.0);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 38, 5, rawDt);
      } else if (this.introTime < 7.2) {
        // Beat 3: Nest slides off rim, dino wakes with startled roar, scrabbles onto summit bough & looks into 300m abyss!
        const b3 = (this.introTime - 4.8) / 2.4;
        if (!this.introWakeRoarFired) {
          this.introWakeRoarFired = true;
          this.roarTimer = 1.25;
          this.camShake = 0.5;
          this.audio.playRoar(this.dino.getSpeciesDef().roarPitch);
        }
        // Slide nest into the abyss
        this.world.nestGroup.position.y = 300.12 - b3 * b3 * 24;
        this.world.nestGroup.position.z = -5.8 - b3 * 4.5;
        this.world.nestGroup.rotation.x = -0.45 - b3 * 1.6;

        // Dino scrabbles forward onto sturdy ironwood bough (0, 300.05, 0)
        const moveP = Math.min(1, b3 * 1.35);
        this.playerPos.set(0, 300.05 + Math.sin(moveP * Math.PI) * 0.45, THREE.MathUtils.lerp(-5.4, 0, moveP));
        this.playerYaw = THREE.MathUtils.lerp(0.22, 0.12, moveP);
        this.dino.root.position.copy(this.playerPos);
        this.dino.root.rotation.set(0, this.playerYaw, 0);

        // Swoop overhead to reveal dizzying 300m vertical forest abyss below!
        _camTargetPos.set(
          THREE.MathUtils.lerp(6.8, 10.5, b3),
          THREE.MathUtils.lerp(303.6, 307.2, b3),
          THREE.MathUtils.lerp(-4.5, -10.5, b3),
        );
        _camTargetLook.set(0, THREE.MathUtils.lerp(302.2, 297.5, b3), THREE.MathUtils.lerp(0, 6.5, b3));
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 4, rawDt);
      } else {
        this.finishIntroToMenu();
        return;
      }

      // Handheld subtle camera breathe
      const breatheX = Math.sin(this.elapsedTime * 1.4) * 0.14;
      const breatheY = Math.cos(this.elapsedTime * 1.9) * 0.11;
      this.camPos.lerp(_camTargetPos, 1 - Math.exp(-5.5 * rawDt));
      this.camLook.lerp(_camTargetLook, 1 - Math.exp(-6.5 * rawDt));
      this.camera.position.set(this.camPos.x + breatheX, this.camPos.y + breatheY, this.camPos.z);
    } else if (this.phase === 'menu' || this.phase === 'paused') {
      const isCreator = this.activeMenuTab === 'creator';
      if (isCreator) {
        // Live 3D Studio Hero Rig focused tightly on the 1.35x dinosaur (offset slightly left-of-center for right panel legibility)
        if (!this.isDraggingOrbit) {
          this.creatorOrbitAngle += rawDt * 0.24;
        }
        const radius = 10.8;
        _camTargetPos.set(
          this.playerPos.x + Math.sin(this.creatorOrbitAngle) * radius,
          this.playerPos.y + 4.2,
          this.playerPos.z + Math.cos(this.creatorOrbitAngle) * radius,
        );
        // Offset look target slightly so dino stands cleanly on the left/center-left viewport!
        const rightX = Math.cos(this.creatorOrbitAngle) * 2.1;
        const rightZ = -Math.sin(this.creatorOrbitAngle) * 2.1;
        _camTargetLook.set(this.playerPos.x + rightX, this.playerPos.y + 3.4, this.playerPos.z + rightZ);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 36, 5, rawDt);
      } else {
        // GTA V Style Live Title Screen Telephoto Orbit around the 1.35x Hero Dinosaur
        const orb = this.elapsedTime * 0.16 + 0.55;
        _camTargetPos.set(
          this.playerPos.x + Math.sin(orb) * 14.2,
          this.playerPos.y + 5.8 + Math.sin(this.elapsedTime * 0.5) * 0.6,
          this.playerPos.z + Math.cos(orb) * 14.2,
        );
        _camTargetLook.set(this.playerPos.x, this.playerPos.y + 3.2, this.playerPos.z);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 40, 5, rawDt);
      }

      this.camPos.lerp(_camTargetPos, 1 - Math.exp(-5.0 * rawDt));
      this.camLook.lerp(_camTargetLook, 1 - Math.exp(-6.0 * rawDt));
      this.camera.position.copy(this.camPos);
    } else if (this.phase === 'victory') {
      // 1.35x Hero Ground Shrine Victory Orbit
      const ang = this.elapsedTime * 0.32;
      _camTargetPos.set(Math.sin(ang) * 15.5, 6.2 + Math.sin(this.elapsedTime * 0.7) * 0.8, Math.cos(ang) * 15.5);
      _camTargetLook.set(0, 3.6, 0);
      this.camPos.lerp(_camTargetPos, 1 - Math.exp(-4.0 * rawDt));
      this.camLook.lerp(_camTargetLook, 1 - Math.exp(-5.0 * rawDt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 38, 4, rawDt);
      this.camera.position.copy(this.camPos);
    } else {
      // Zero-Lag Third-Person Gameplay Camera (with smooth 0.45s handover swoop from menu)
      this.handoverBlend = Math.min(1, this.handoverBlend + rawDt / 0.45);
      const camDist = 11.4;
      const sinYaw = Math.sin(this.camYaw);
      const cosYaw = Math.cos(this.camYaw);
      const cosPitch = Math.cos(this.camPitch);
      const sinPitch = Math.sin(this.camPitch);

      _camTargetLook.set(this.playerPos.x, this.playerPos.y + 2.85, this.playerPos.z);
      _camTargetPos.set(
        _camTargetLook.x + sinYaw * cosPitch * camDist,
        _camTargetLook.y + sinPitch * camDist + 1.2,
        _camTargetLook.z + cosYaw * cosPitch * camDist,
      );

      // Keep camera inside rainforest outer cylinder so giant trunks don't clip behind camera
      const camRad = Math.hypot(_camTargetPos.x, _camTargetPos.z);
      if (camRad > 28) {
        _camTargetPos.x *= 28 / camRad;
        _camTargetPos.z *= 28 / camRad;
      }

      const followRate = this.handoverBlend < 0.99 ? 9.5 : 22.0;
      this.camPos.lerp(_camTargetPos, 1 - Math.exp(-followRate * rawDt));
      this.camLook.lerp(_camTargetLook, 1 - Math.exp(-followRate * rawDt));
      this.camera.position.copy(this.camPos);

      // Dynamic FOV: expands on Dino Sense pulse and high-speed falls, tightens slightly in Bullet-Time
      const fallFov = Math.min(14, Math.max(0, -this.playerVel.y - 10) * 0.42);
      const senseFov = this.senseActiveTimer > 0 ? 9.5 : 0;
      const btFov = this.bulletTimeActive ? -6.0 : 0;
      const targetFov = 62 + fallFov + senseFov + btFov;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, rawDt);
    }

    // Apply tactile camera shake (roar, branch snap, heavy landings)
    if (this.camShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake;
      this.camShake = Math.max(0, this.camShake - rawDt * 2.2);
    }

    this.camera.lookAt(this.camLook);
    this.camera.updateProjectionMatrix();
  }

  private updateDinoVisualAnimation(simDt: number): void {
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const stalking = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('ControlLeft');
    const diffDef = this.getDifficultyDef();

    let mode: 'sleep' | 'wake' | 'idle' | 'move' | 'airborne' | 'teeter' | 'ragdoll' | 'victory' = 'idle';
    if (this.phase === 'intro') {
      mode = this.introTime < 4.7 ? 'sleep' : 'wake';
    } else if (this.phase === 'victory') {
      mode = 'victory';
    } else if (this.phase === 'playing') {
      if (this.isRagdoll) mode = 'ragdoll';
      else if (!this.grounded) mode = 'airborne';
      else if (this.teeterTimer > 0.03) mode = 'teeter';
      else if (horizSpeed > 0.45) mode = 'move';
      else mode = 'idle';
    }

    // Project teeter direction into dino's local frame so torso tilts toward the abyss edge!
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const teeterLocalX = this.teeterDirWorld.x * cosY - this.teeterDirWorld.z * sinY;
    const teeterLocalZ = this.teeterDirWorld.x * sinY + this.teeterDirWorld.z * cosY;

    this.dino.updateAnimation(simDt, {
      mode,
      speed: horizSpeed,
      velY: this.playerVel.y,
      stalking,
      turnVelocity: this.turnVelocity,
      teeterAmount: Math.min(1, this.teeterTimer / diffDef.teeterGrace),
      teeterDirLocalX: teeterLocalX,
      teeterDirLocalZ: teeterLocalZ,
      roarTimer: this.roarTimer,
      crouchAnticipation: this.pendingJump ? 1 - this.jumpAnticipationTimer / 0.08 : 0,
      isCinematic: this.phase !== 'playing',
      time: this.elapsedTime,
    });
  }

  private updateReShadeDynamicUniforms(rawDt: number): void {
    const u = this.reshadePass.uniforms;
    u.uTime.value = this.elapsedTime;

    const fallSpeed = Math.max(0, -this.playerVel.y);
    const targetBlur = this.phase === 'playing' ? Math.min(1.0, Math.max(0, (fallSpeed - 14) / 28)) : 0;
    u.uMotionBlur.value = THREE.MathUtils.damp(u.uMotionBlur.value, targetBlur, 8, rawDt);

    const diffDef = this.getDifficultyDef();
    const teeterNorm = this.phase === 'playing' ? Math.min(1, this.teeterTimer / diffDef.teeterGrace) : 0;
    const heartbeat = teeterNorm > 0.05 ? 0.55 + 0.45 * Math.sin(this.elapsedTime * 18) : 0;
    u.uDangerPulse.value = THREE.MathUtils.damp(u.uDangerPulse.value, teeterNorm * heartbeat, 14, rawDt);

    u.uBulletTime.value = THREE.MathUtils.damp(u.uBulletTime.value, this.bulletTimeActive ? 1.0 : 0.0, 9, rawDt);
    u.uChromatic.value = THREE.MathUtils.damp(
      u.uChromatic.value,
      this.isRagdoll ? 0.008 : 0.0,
      8,
      rawDt,
    );
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private readonly tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastPerfTime) / 1000));
    this.lastPerfTime = now;

    // Bullet-Time 0.35x time dilation
    if (this.phase === 'playing' && this.bulletTimeActive) {
      this.bulletTimeRemaining -= rawDt;
      if (this.bulletTimeRemaining <= 0) {
        this.bulletTimeRemaining = 0;
        this.bulletTimeActive = false;
        this.bulletTimeAvailable = false;
        this.audio.playBulletTime(false);
      }
    }

    const timeScale = this.phase === 'playing' && this.bulletTimeActive ? 0.35 : 1.0;
    const simDt = rawDt * timeScale;
    this.elapsedTime += simDt;

    if (this.roarTimer > 0) this.roarTimer = Math.max(0, this.roarTimer - rawDt);
    if (this.chapterBannerTimer > 0) {
      this.chapterBannerTimer -= rawDt;
      if (this.chapterBannerTimer <= 0) this.chapterBannerText = null;
    }
    if (this.checkpointNoticeTimer > 0) {
      this.checkpointNoticeTimer -= rawDt;
      if (this.checkpointNoticeTimer <= 0) this.checkpointNotice = null;
    }

    if (this.phase === 'playing') {
      this.runTimeSec += rawDt;
      this.stepGameplayPhysics(simDt);
    }

    // Update dynamic rainforest world & shared uniforms
    this.sharedUniforms.uTime.value = this.elapsedTime;
    this.sharedUniforms.uPlayerPos.value.copy(this.playerPos);
    this.world.updateDynamicWorld(
      simDt,
      this.elapsedTime,
      this.playerPos,
      this.standingPlatform ? this.standingPlatform.id : null,
      this.standingLocalX,
      () => this.audio.playStoneRumble(),
    );

    this.updateDinoSenseRibbon(rawDt);
    this.updateContactShadowAndLandingRing();
    this.updateDinoVisualAnimation(simDt);
    this.updateAtmosphere(rawDt);
    this.updateCameraAndCinematics(rawDt);
    this.updateReShadeDynamicUniforms(rawDt);
    this.audio.tick(rawDt, Math.max(0, this.playerPos.y), this.bulletTimeActive);

    // Render pass (Composer on GPU, direct render + afterDraw pacing on Software WebGL)
    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // Throttled HUD snapshot push (~20Hz) so React UI stays silky without per-frame re-renders
    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitHud(): void {
    const diffDef = this.getDifficultyDef();
    const stalking = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('ControlLeft');

    let stance: StanceLabel = 'STRIDING';
    if (this.isRagdoll || this.leafDissolveTimer > 0) stance = 'TUMBLING';
    else if (this.teeterTimer > 0.03) stance = 'BALANCE CRITICAL!';
    else if (!this.grounded) stance = 'AIRBORNE';
    else if (stalking) stance = 'STALKING (PRECISION)';

    const introBeat = this.introTime < 2.5 ? 0 : this.introTime < 4.8 ? 1 : 2;

    this.onHudUpdate({
      phase: this.phase,
      introBeat,
      introTime: this.introTime,
      altitude: Math.max(0, Math.min(300, this.playerPos.y)),
      bestAltitude: this.bestAltitude,
      fallSpeed: Math.max(0, -this.playerVel.y),
      chapterIndex: this.currentChapterIndex,
      chapterBannerText: this.chapterBannerText,
      difficulty: this.difficulty,
      lives: this.lives,
      maxLives: this.maxLives,
      stance,
      teeterProgress: Math.min(1, this.teeterTimer / diffDef.teeterGrace),
      bulletTimeRemaining: this.bulletTimeRemaining,
      bulletTimeActive: this.bulletTimeActive,
      bulletTimeAvailable: this.bulletTimeAvailable,
      dinoSenseCooldown: 1 - Math.min(1, this.senseCooldownTimer / 5.5),
      dinoSenseActive: this.senseActiveTimer > 0,
      runTimeSec: this.runTimeSec,
      speedrunTimerEnabled: this.speedrunTimerEnabled,
      unlockedChapters: this.unlockedChapters,
      hasActiveRun: this.hasActiveRun,
      pointerLocked: this.pointerLocked,
      checkpointNotice: this.checkpointNotice,
      fallsCount: this.fallsCount,
      isSoftwareGl: this.isSoftwareGl,
    });
  }

  // =========================================================================
  // EVENTS, POINTER LOCK & PERSISTENCE
  // =========================================================================
  private releasePointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private readonly onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
    this.reshadePass.uniforms.uResolution.value.set(w, h);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    this.keys.add(e.code);

    if (this.phase === 'intro') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        this.skipIntro();
      }
      return;
    }

    if (this.phase === 'playing') {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.pauseToMenu();
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if ((this.grounded || this.coyoteTimer > 0) && !this.pendingJump && !this.isRagdoll) {
          this.pendingJump = true;
          this.jumpAnticipationTimer = 0.08; // 0.08s anticipation crouch
        }
      } else if (e.code === 'KeyQ' && !e.repeat) {
        this.toggleBulletTime();
      } else if (e.code === 'KeyE' && !e.repeat) {
        this.triggerDinoSense();
      } else if (e.code === 'KeyR' && !e.repeat) {
        this.triggerRoar();
      } else if (e.code === 'KeyC' && !e.repeat) {
        this.handleFatalRespawn();
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    this.audio.unlock();
    if (this.phase === 'intro') {
      this.skipIntro();
      return;
    }
    if (this.phase === 'playing') {
      if (document.pointerLockElement !== this.renderer.domElement) {
        this.renderer.domElement.requestPointerLock?.();
      }
      this.isDraggingOrbit = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else if ((this.phase === 'menu' || this.phase === 'paused') && this.activeMenuTab === 'creator') {
      this.isDraggingOrbit = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (this.phase === 'playing') {
      if (document.pointerLockElement === this.renderer.domElement) {
        this.camYaw -= e.movementX * 0.0026;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0022, -0.35, 1.25);
      } else if (this.isDraggingOrbit) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.camYaw -= dx * 0.0055;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.35, 1.25);
      }
    } else if (this.isDraggingOrbit && this.activeMenuTab === 'creator') {
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.creatorOrbitAngle -= dx * 0.008;
    }
  };

  private readonly onMouseUp = (): void => {
    this.isDraggingOrbit = false;
  };

  private readonly onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private loadSavedProgress(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof parsed.bestAltitude === 'number') this.bestAltitude = parsed.bestAltitude;
      if (typeof parsed.unlockedChapters === 'number') {
        this.unlockedChapters = Math.max(1, Math.min(6, parsed.unlockedChapters));
      }
      if (parsed.dino) this.dinoConfig = { ...DEFAULT_DINO_CONFIG, ...parsed.dino };
      if (parsed.difficulty) this.difficulty = parsed.difficulty;
      if (parsed.graphics) this.graphics = { ...DEFAULT_GRAPHICS, ...parsed.graphics };
      if (parsed.audio) this.audioSettings = { ...DEFAULT_AUDIO, ...parsed.audio };
      if (typeof parsed.speedrunTimerEnabled === 'boolean') {
        this.speedrunTimerEnabled = parsed.speedrunTimerEnabled;
      }
    } catch {
      // Ignore storage errors
    }
  }

  private saveProgress(): void {
    try {
      const payload: SavedProgress = {
        bestAltitude: this.bestAltitude,
        unlockedChapters: this.unlockedChapters,
        dino: this.dinoConfig,
        difficulty: this.difficulty,
        graphics: this.graphics,
        audio: this.audioSettings,
        speedrunTimerEnabled: this.speedrunTimerEnabled,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.releasePointerLock();
    this.world.dispose();
    this.textures.dispose();
    this.envTexture.dispose();
    this.audio.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
