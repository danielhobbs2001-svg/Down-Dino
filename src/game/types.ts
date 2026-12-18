export type SpeciesId =
  | 'velociraptor'
  | 'allosaurus'
  | 'carnotaurus'
  | 'dilophosaurus'
  | 'baryonyx';

export type SkinId =
  | 'emerald'
  | 'mossy'
  | 'obsidian'
  | 'amber'
  | 'ochre'
  | 'albino';

export type HeadgearId =
  | 'none'
  | 'bone_helmet'
  | 'leafy_crown'
  | 'amber_monocle'
  | 'safari_hat'
  | 'tribal_mask'
  | 'mushroom_cap'
  | 'golden_crown'
  | 'navigator_goggles'
  | 'war_plume'
  | 'obsidian_horns'
  | 'straw_hat'
  | 'crystal_diadem'
  | 'vine_bandana'
  | 'fossil_visor'
  | 'lantern_antlers'
  | 'flower_wreath';

export type DifficultyId = 'casual' | 'normal' | 'insane' | 'nochance';
export type ReShadePresetId =
  | 'canopy_natural'
  | 'golden_hour'
  | 'emerald_mist'
  | 'crisp_daylight';
export type FallEffectMode = 'ragdoll' | 'leaf_dissolve';
export type ConsoleTabId = 'play' | 'creator' | 'difficulty' | 'graphics' | 'controls';
export type GamePhase = 'intro' | 'menu' | 'playing' | 'paused' | 'victory' | 'gameover';

export type StanceLabel =
  | 'STALKING (PRECISION)'
  | 'STRIDING'
  | 'AIRBORNE'
  | 'BALANCE CRITICAL!'
  | 'TUMBLING';

export type SurfaceType = 'wood' | 'stone' | 'wet_stone' | 'root' | 'shrine';

export interface DinoConfig {
  species: SpeciesId;
  skin: SkinId;
  eyeColor: string;
  chonkiness: number; // 0.7 to 1.6
  headgear: HeadgearId;
}

export interface GraphicsSettings {
  resolutionScale: number; // 0.75, 1.0, 1.25, 1.5, 2.0
  reshadePreset: ReShadePresetId;
  bloomEnabled: boolean;
  godRaysEnabled: boolean;
  filmGrainVignette: boolean;
  contactShadowsEnabled: boolean;
  fallEffectMode: FallEffectMode;
}

export interface AudioSettings {
  master: number;
  sfx: number;
  roar: number;
  music: number;
}

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  tagline: string;
  snoutLength: number;
  snoutWidth: number;
  jawDepth: number;
  tailLength: number;
  neckLength: number;
  crestType: 'feathers' | 'brow' | 'bull_horns' | 'twin_frill' | 'croc_ridge';
  stancePitch: number;
  roarPitch: number;
}

export interface SkinDef {
  id: SkinId;
  name: string;
  primary: string;
  secondary: string;
  belly: string;
  stripe: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
}

export interface HeadgearDef {
  id: HeadgearId;
  name: string;
  category: string;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  subtitle: string;
  lives: number; // Infinity for casual
  checkpoints: number[]; // chapter indices 1..6 that have active totems
  teeterGrace: number; // seconds before losing balance
  description: string;
}

export interface ChapterDef {
  index: number; // 1..6
  roman: string;
  name: string;
  startY: number;
  endY: number;
  fogColor: string;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  fogDensity: number;
}

export interface ReShadePresetDef {
  id: ReShadePresetId;
  name: string;
  description: string;
  sharpen: number;
  contrast: number;
  saturation: number;
  exposure: number;
  warmth: number;
  tint: [number, number, number];
  bloomStrength: number;
  bloomThreshold: number;
  vignette: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  introBeat: number; // 0, 1, 2
  introTime: number;
  altitude: number; // 0..300
  bestAltitude: number; // lowest Y reached (0 = best, 300 = start)
  fallSpeed: number; // m/s downward
  chapterIndex: number;
  chapterBannerText: string | null;
  difficulty: DifficultyId;
  lives: number;
  maxLives: number;
  stance: StanceLabel;
  teeterProgress: number; // 0..1
  bulletTimeRemaining: number; // 0..4.0
  bulletTimeActive: boolean;
  bulletTimeAvailable: boolean;
  dinoSenseCooldown: number; // 0..1 (1 = ready)
  dinoSenseActive: boolean;
  runTimeSec: number;
  speedrunTimerEnabled: boolean;
  unlockedChapters: number; // 1..6
  hasActiveRun: boolean;
  pointerLocked: boolean;
  checkpointNotice: string | null;
  fallsCount: number;
  isSoftwareGl: boolean;
}

export const SPECIES_LIST: SpeciesDef[] = [
  {
    id: 'velociraptor',
    name: 'Velociraptor',
    tagline: 'Feathered crest, agile high-speed silhouette',
    snoutLength: 1.05,
    snoutWidth: 0.78,
    jawDepth: 0.85,
    tailLength: 1.2,
    neckLength: 1.15,
    crestType: 'feathers',
    stancePitch: 0.12,
    roarPitch: 1.38,
  },
  {
    id: 'allosaurus',
    name: 'Allosaurus',
    tagline: 'Sculpted brow ridges, balanced apex predator',
    snoutLength: 1.0,
    snoutWidth: 1.0,
    jawDepth: 1.05,
    tailLength: 1.05,
    neckLength: 1.0,
    crestType: 'brow',
    stancePitch: 0.04,
    roarPitch: 1.0,
  },
  {
    id: 'carnotaurus',
    name: 'Carnotaurus',
    tagline: 'Twin bull horns, heavy armored skull',
    snoutLength: 0.76,
    snoutWidth: 1.18,
    jawDepth: 1.22,
    tailLength: 0.96,
    neckLength: 0.92,
    crestType: 'bull_horns',
    stancePitch: -0.02,
    roarPitch: 0.78,
  },
  {
    id: 'dilophosaurus',
    name: 'Dilophosaurus',
    tagline: 'Twin cranial crests, rainforest stalker',
    snoutLength: 1.12,
    snoutWidth: 0.82,
    jawDepth: 0.88,
    tailLength: 1.14,
    neckLength: 1.12,
    crestType: 'twin_frill',
    stancePitch: 0.08,
    roarPitch: 1.24,
  },
  {
    id: 'baryonyx',
    name: 'Baryonyx',
    tagline: 'Elongated crocodile snout, river-gorge hunter',
    snoutLength: 1.48,
    snoutWidth: 0.74,
    jawDepth: 0.82,
    tailLength: 1.1,
    neckLength: 1.08,
    crestType: 'croc_ridge',
    stancePitch: 0.06,
    roarPitch: 0.88,
  },
];

export const SKIN_LIST: SkinDef[] = [
  {
    id: 'emerald',
    name: 'Rainforest Emerald',
    primary: '#236647',
    secondary: '#143c2c',
    belly: '#8db58c',
    stripe: '#d99a2b',
    roughness: 0.56,
    metalness: 0.06,
    clearcoat: 0.25,
  },
  {
    id: 'mossy',
    name: 'Mossy Camo',
    primary: '#4b5d33',
    secondary: '#2d3920',
    belly: '#9fa882',
    stripe: '#697c47',
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.1,
  },
  {
    id: 'obsidian',
    name: 'Volcanic Obsidian',
    primary: '#1f2228',
    secondary: '#111317',
    belly: '#443b39',
    stripe: '#e85d22',
    roughness: 0.34,
    metalness: 0.24,
    clearcoat: 0.55,
  },
  {
    id: 'amber',
    name: 'Amber Striker',
    primary: '#b85c1b',
    secondary: '#6b2e0e',
    belly: '#e7c38f',
    stripe: '#221712',
    roughness: 0.5,
    metalness: 0.08,
    clearcoat: 0.3,
  },
  {
    id: 'ochre',
    name: 'Sunlit Ochre',
    primary: '#b9923d',
    secondary: '#76571f',
    belly: '#efe0b8',
    stripe: '#4a3a1d',
    roughness: 0.62,
    metalness: 0.04,
    clearcoat: 0.15,
  },
  {
    id: 'albino',
    name: 'Albino Ghost',
    primary: '#e4e7e2',
    secondary: '#bfc7c0',
    belly: '#f8faf7',
    stripe: '#9fa9a2',
    roughness: 0.44,
    metalness: 0.05,
    clearcoat: 0.4,
  },
];

export const EYE_COLOR_SWATCHES = [
  { name: 'Amber Gold', hex: '#ffb703' },
  { name: 'Emerald Venom', hex: '#22e58b' },
  { name: 'Crimson Fury', hex: '#ff3b30' },
  { name: 'Glacier Cyan', hex: '#38bdf8' },
  { name: 'Solar White', hex: '#fff4d6' },
  { name: 'Violet Dusk', hex: '#c084fc' },
];

export const HEADGEAR_LIST: HeadgearDef[] = [
  { id: 'none', name: 'None', category: 'Natural' },
  { id: 'bone_helmet', name: 'Prehistoric Bone Helmet', category: 'Armor' },
  { id: 'leafy_crown', name: 'Woven Leafy Crown', category: 'Canopy' },
  { id: 'amber_monocle', name: 'Amber Monocle', category: 'Eyewear' },
  { id: 'safari_hat', name: 'Safari Explorer Hat', category: 'Expedition' },
  { id: 'tribal_mask', name: 'Tribal Skull Mask', category: 'Relic' },
  { id: 'mushroom_cap', name: 'Glowing Mushroom Cap', category: 'Fungi' },
  { id: 'golden_crown', name: 'Golden Crown', category: 'Royal' },
  { id: 'navigator_goggles', name: 'Navigator Goggles', category: 'Eyewear' },
  { id: 'war_plume', name: 'Feathered War Plume', category: 'Canopy' },
  { id: 'obsidian_horns', name: 'Obsidian Horns', category: 'Relic' },
  { id: 'straw_hat', name: 'Bamboo Straw Hat', category: 'Expedition' },
  { id: 'crystal_diadem', name: 'Crystal Diadem', category: 'Royal' },
  { id: 'vine_bandana', name: 'Vine Bandana', category: 'Canopy' },
  { id: 'fossil_visor', name: 'Fossil Crest Visor', category: 'Armor' },
  { id: 'lantern_antlers', name: 'Lantern Antlers', category: 'Fungi' },
  { id: 'flower_wreath', name: 'Jungle Flower Wreath', category: 'Canopy' },
];

export const DIFFICULTY_LIST: DifficultyDef[] = [
  {
    id: 'casual',
    name: 'CASUAL',
    subtitle: 'Infinite Lives · 6 Checkpoints',
    lives: Infinity,
    checkpoints: [1, 2, 3, 4, 5, 6],
    teeterGrace: 0.65,
    description:
      'Explore the 300m rainforest at your own pace with infinite lives, every Amber Totem active, and a forgiving 0.65s balance recovery window.',
  },
  {
    id: 'normal',
    name: 'NORMAL',
    subtitle: '9 Lives · 6 Checkpoints',
    lives: 9,
    checkpoints: [1, 2, 3, 4, 5, 6],
    teeterGrace: 0.45,
    description:
      'The intended Only Way is Down descent. Nine lives, all six chapter checkpoints, crisp 0.45s balance teeter, and official run timer.',
  },
  {
    id: 'insane',
    name: 'INSANE',
    subtitle: '9 Lives · 2 Checkpoints Only',
    lives: 9,
    checkpoints: [3, 5],
    teeterGrace: 0.42,
    description:
      'Only two Amber Totems survive on the entire 300m drop (Ch. III & Ch. V). Every high-canopy slip can erase 100 meters of progress.',
  },
  {
    id: 'nochance',
    name: 'NO CHANCE',
    subtitle: '9 Lives · Zero Checkpoints',
    lives: 9,
    checkpoints: [],
    teeterGrace: 0.38,
    description:
      'Pure summit-to-shrine survival. Zero checkpoints exist—one fatal slip sends you all the way back to the 300m ironwood bough.',
  },
];

export const RESHADE_PRESETS: Record<ReShadePresetId, ReShadePresetDef> = {
  canopy_natural: {
    id: 'canopy_natural',
    name: 'Canopy Natural',
    description: 'Balanced tropical daylight, rich foliage greens, crisp bark clarity.',
    sharpen: 0.42,
    contrast: 1.06,
    saturation: 1.12,
    exposure: 1.08,
    warmth: 0.06,
    tint: [1.0, 1.02, 0.98],
    bloomStrength: 0.42,
    bloomThreshold: 0.78,
    vignette: 0.24,
  },
  golden_hour: {
    id: 'golden_hour',
    name: 'Golden Hour Cinematic',
    description: 'Warm amber bloom, dramatic filmic contrast, rich sunset sunbeams.',
    sharpen: 0.48,
    contrast: 1.14,
    saturation: 1.22,
    exposure: 1.12,
    warmth: 0.24,
    tint: [1.07, 1.0, 0.9],
    bloomStrength: 0.62,
    bloomThreshold: 0.7,
    vignette: 0.34,
  },
  emerald_mist: {
    id: 'emerald_mist',
    name: 'Emerald Mist',
    description: 'Cool atmospheric jungle haze, deep Tasmanian emerald tones.',
    sharpen: 0.38,
    contrast: 1.08,
    saturation: 1.15,
    exposure: 1.02,
    warmth: -0.1,
    tint: [0.92, 1.05, 1.02],
    bloomStrength: 0.46,
    bloomThreshold: 0.76,
    vignette: 0.3,
  },
  crisp_daylight: {
    id: 'crisp_daylight',
    name: 'Crisp Daylight',
    description: 'High-clarity luma sharpening and neutral studio exposure for speedruns.',
    sharpen: 0.72,
    contrast: 1.1,
    saturation: 1.06,
    exposure: 1.14,
    warmth: 0.0,
    tint: [1.0, 1.0, 1.0],
    bloomStrength: 0.26,
    bloomThreshold: 0.86,
    vignette: 0.14,
  },
};

export const CHAPTER_DEFS: ChapterDef[] = [
  {
    index: 1,
    roman: 'I',
    name: 'SUNLIT HIGH CANOPY',
    startY: 300,
    endY: 250,
    fogColor: '#4e6f56',
    skyTop: '#244b57',
    skyBottom: '#8fb48c',
    sunColor: '#ffe0a3',
    sunIntensity: 2.8,
    hemiSky: '#b7e2d9',
    hemiGround: '#3d3320',
    fogDensity: 0.0068,
  },
  {
    index: 2,
    roman: 'II',
    name: 'MISTY MID-CANOPY',
    startY: 250,
    endY: 200,
    fogColor: '#37584d',
    skyTop: '#1c3b3d',
    skyBottom: '#5e8878',
    sunColor: '#e8d7a8',
    sunIntensity: 2.3,
    hemiSky: '#8fc5b8',
    hemiGround: '#2b3322',
    fogDensity: 0.0085,
  },
  {
    index: 3,
    roman: 'III',
    name: 'TANGLED VINE CHASM',
    startY: 200,
    endY: 150,
    fogColor: '#29483b',
    skyTop: '#162f2b',
    skyBottom: '#436954',
    sunColor: '#d8cb97',
    sunIntensity: 1.95,
    hemiSky: '#73a895',
    hemiGround: '#24291b',
    fogDensity: 0.0092,
  },
  {
    index: 4,
    roman: 'IV',
    name: 'MOSSY RUIN CLIFFS',
    startY: 150,
    endY: 100,
    fogColor: '#2c3d3b',
    skyTop: '#1a272a',
    skyBottom: '#4a5d58',
    sunColor: '#f2ca93',
    sunIntensity: 1.85,
    hemiSky: '#87a3a6',
    hemiGround: '#2a2621',
    fogDensity: 0.009,
  },
  {
    index: 5,
    roman: 'V',
    name: 'WATERFALL GORGE',
    startY: 100,
    endY: 50,
    fogColor: '#1f3640',
    skyTop: '#10212b',
    skyBottom: '#3c5d6b',
    sunColor: '#c7e3f5',
    sunIntensity: 1.75,
    hemiSky: '#7fb5cf',
    hemiGround: '#1a2429',
    fogDensity: 0.0102,
  },
  {
    index: 6,
    roman: 'VI',
    name: 'DARK JUNGLE FLOOR',
    startY: 50,
    endY: 0,
    fogColor: '#11211d',
    skyTop: '#091412',
    skyBottom: '#203c35',
    sunColor: '#9ce6c7',
    sunIntensity: 1.45,
    hemiSky: '#4ea88a',
    hemiGround: '#121a14',
    fogDensity: 0.0112,
  },
];

export const DEFAULT_DINO_CONFIG: DinoConfig = {
  species: 'allosaurus',
  skin: 'emerald',
  eyeColor: '#ffb703',
  chonkiness: 1.0,
  headgear: 'none',
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  resolutionScale: 1.0,
  reshadePreset: 'canopy_natural',
  bloomEnabled: true,
  godRaysEnabled: true,
  filmGrainVignette: true,
  contactShadowsEnabled: true,
  fallEffectMode: 'ragdoll',
};

export const DEFAULT_AUDIO: AudioSettings = {
  master: 0.78,
  sfx: 0.85,
  roar: 0.88,
  music: 0.65,
};
