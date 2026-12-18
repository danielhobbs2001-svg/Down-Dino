import React, { useEffect } from 'react';
import {
  AudioSettings,
  CHAPTER_DEFS,
  type ConsoleTabId,
  DIFFICULTY_LIST,
  type DifficultyId,
  type DinoConfig,
  EYE_COLOR_SWATCHES,
  type GraphicsSettings,
  HEADGEAR_LIST,
  type HudSnapshot,
  RESHADE_PRESETS,
  type ReShadePresetId,
  SKIN_LIST,
  SPECIES_LIST,
} from '../game/types';
import { Play, RotateCcw, Volume2, Sliders, Shield, Sparkles, Gamepad2 } from 'lucide-react';

interface ConsoleMenuProps {
  hud: HudSnapshot;
  activeTab: ConsoleTabId;
  onTabChange: (tab: ConsoleTabId) => void;
  dinoConfig: DinoConfig;
  onDinoChange: (next: DinoConfig) => void;
  difficulty: DifficultyId;
  onDifficultyChange: (next: DifficultyId) => void;
  graphics: GraphicsSettings;
  onGraphicsChange: (next: GraphicsSettings) => void;
  audio: AudioSettings;
  onAudioChange: (next: AudioSettings) => void;
  onPlay: (startChapter?: number) => void;
  onResume: () => void;
  onReplayIntro: () => void;
  onToggleSpeedrunTimer: (enabled: boolean) => void;
  onRoarPreview: () => void;
  onHoverSfx: () => void;
  onSelectSfx: () => void;
}

const TABS: { id: ConsoleTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'play', label: 'PLAY', icon: <Play className="w-3.5 h-3.5" /> },
  { id: 'creator', label: 'DINO CREATOR', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'difficulty', label: 'DIFFICULTY', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'graphics', label: 'GRAPHICS & RESHADE', icon: <Sliders className="w-3.5 h-3.5" /> },
  { id: 'controls', label: 'CONTROLS & AUDIO', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
];

const RES_SCALES = [
  { value: 0.75, label: '0.75x Perf' },
  { value: 1.0, label: '1.0x Native' },
  { value: 1.25, label: '1.25x Crisp' },
  { value: 1.5, label: '1.5x Super' },
  { value: 2.0, label: '2.0x Ultra SSAA' },
];

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const ConsoleMenu: React.FC<ConsoleMenuProps> = ({
  hud,
  activeTab,
  onTabChange,
  dinoConfig,
  onDinoChange,
  difficulty,
  onDifficultyChange,
  graphics,
  onGraphicsChange,
  audio,
  onAudioChange,
  onPlay,
  onResume,
  onReplayIntro,
  onToggleSpeedrunTimer,
  onRoarPreview,
  onHoverSfx,
  onSelectSfx,
}) => {
  const isPaused = hud.phase === 'paused';

  // Native Console Keyboard Navigation: Q / E switches tabs, Esc resumes when paused, Enter launches from Play tab
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hud.phase !== 'menu' && hud.phase !== 'paused') return;
      const idx = TABS.findIndex((t) => t.id === activeTab);
      if (e.code === 'KeyQ' || e.code === 'ArrowLeft') {
        const nextIdx = (idx - 1 + TABS.length) % TABS.length;
        onSelectSfx();
        onTabChange(TABS[nextIdx].id);
      } else if (e.code === 'KeyE' || e.code === 'ArrowRight') {
        const nextIdx = (idx + 1) % TABS.length;
        onSelectSfx();
        onTabChange(TABS[nextIdx].id);
      } else if (e.code === 'Escape' && isPaused) {
        e.preventDefault();
        onResume();
      } else if (e.code === 'Enter' && activeTab === 'play') {
        e.preventDefault();
        if (isPaused) onResume();
        else onPlay(1);
      } else if (e.code === 'KeyR' && activeTab === 'creator') {
        onRoarPreview();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, hud.phase, isPaused, onPlay, onResume, onRoarPreview, onSelectSfx, onTabChange]);

  const selectedSpecies = SPECIES_LIST.find((s) => s.id === dinoConfig.species) ?? SPECIES_LIST[1];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 md:p-7">
      {/* TOP HORIZONTAL CONSOLE TAB BAR */}
      <header className="pointer-events-auto w-full max-w-6xl mx-auto">
        <div className="console-glass px-5 py-3 flex items-center justify-between gap-6">
          {/* Brand Title */}
          <div className="flex items-baseline gap-3 shrink-0">
            <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-[0.14em] uppercase text-stone-100 whitespace-nowrap leading-none">
              DOWN DINO
            </h1>
            <span className="hidden lg:inline text-[11px] font-semibold tracking-[0.22em] uppercase text-amber-400/90 whitespace-nowrap">
              CANOPY DESCENT
            </span>
          </div>

          {/* Horizontal Console Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            <span className="hidden xl:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono-num text-stone-400 border border-white/15 mr-1">
              Q
            </span>
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onMouseEnter={onHoverSfx}
                  onClick={() => {
                    onSelectSfx();
                    onTabChange(tab.id);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 text-xs font-display font-bold tracking-[0.14em] uppercase whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
            <span className="hidden xl:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono-num text-stone-400 border border-white/15 ml-1">
              E
            </span>
          </nav>

          {/* Primary Action */}
          <button
            onMouseEnter={onHoverSfx}
            onClick={() => (isPaused ? onResume() : onPlay(1))}
            className="hidden sm:flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-display font-extrabold tracking-[0.15em] uppercase whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isPaused ? 'RESUME' : 'DESCEND'}</span>
          </button>
        </div>
      </header>

      {/* ACTIVE CONSOLE TAB CONTENT */}
      <main className="flex-1 flex items-end md:items-center justify-between w-full max-w-6xl mx-auto my-4 min-h-0">
        {/* TAB 1: PLAY */}
        {activeTab === 'play' && (
          <div className="pointer-events-auto w-full flex flex-col md:flex-row items-end justify-between gap-6">
            <div className="console-glass p-6 w-full max-w-md space-y-5">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-amber-400">
                  {isPaused ? 'DESCENT PAUSED' : '300M VERTICAL RAINFOREST'}
                </p>
                <h2 className="font-display text-4xl font-extrabold tracking-[0.06em] uppercase text-white mt-1 leading-none">
                  {isPaused ? 'RESUME DESCENT' : 'ONLY WAY IS DOWN'}
                </h2>
                <p className="text-xs text-stone-300 mt-2.5 leading-relaxed">
                  Command a 5-meter apex dinosaur across narrow ironwood boughs, tilting liana logs,
                  crumbling temple lintels, and slick waterfall basalt to reach the Ancient Ground Shrine at 0m.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                {isPaused && (
                  <button
                    onMouseEnter={onHoverSfx}
                    onClick={onResume}
                    className="w-full py-3.5 px-5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-display text-lg font-extrabold tracking-[0.14em] uppercase flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span>CONTINUE ACTIVE RUN</span>
                    <span className="font-mono-num text-xs font-bold">{hud.altitude.toFixed(0)}m</span>
                  </button>
                )}

                <button
                  onMouseEnter={onHoverSfx}
                  onClick={() => onPlay(1)}
                  className={`w-full py-3.5 px-5 font-display text-lg font-extrabold tracking-[0.14em] uppercase flex items-center justify-between transition-colors cursor-pointer ${
                    isPaused
                      ? 'bg-white/10 hover:bg-white/18 text-white border border-white/15'
                      : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                  }`}
                >
                  <span>{isPaused ? 'RESTART FROM SUMMIT' : 'PLAY FROM SUMMIT'}</span>
                  <span className="font-mono-num text-xs font-bold">300m → 0m</span>
                </button>
              </div>

              {/* Chapter Quick-Start */}
              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-[11px] text-stone-400 mb-2">
                  <span className="tracking-[0.16em] uppercase font-semibold">Chapter Quick-Start</span>
                  <span className="font-mono-num text-emerald-400">
                    {hud.unlockedChapters}/6 Unlocked
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CHAPTER_DEFS.map((ch) => {
                    const unlocked = ch.index <= hud.unlockedChapters;
                    return (
                      <button
                        key={ch.index}
                        disabled={!unlocked}
                        onMouseEnter={() => unlocked && onHoverSfx()}
                        onClick={() => unlocked && onPlay(ch.index)}
                        className={`px-2.5 py-2 text-left border transition-colors ${
                          unlocked
                            ? 'bg-white/6 hover:bg-amber-500/20 border-white/15 hover:border-amber-400/60 text-stone-100 cursor-pointer'
                            : 'bg-white/2 border-white/6 text-stone-600 cursor-not-allowed'
                        }`}
                      >
                        <div className="font-display text-xs font-bold tracking-[0.12em]">
                          CH {ch.roman}
                        </div>
                        <div className="font-mono-num text-[10px] text-stone-400">
                          {ch.startY}m
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Speedrun Timer Toggle & Personal Best */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer text-stone-200">
                  <input
                    type="checkbox"
                    checked={hud.speedrunTimerEnabled}
                    onChange={(e) => {
                      onSelectSfx();
                      onToggleSpeedrunTimer(e.target.checked);
                    }}
                    className="accent-amber-500 w-3.5 h-3.5"
                  />
                  <span>Speedrun Timer HUD</span>
                </label>
                <div className="font-mono-num text-stone-300">
                  PB Depth:{' '}
                  <span className="text-amber-400 font-semibold">
                    {hud.bestAltitude <= 1 ? 'SHRINE (0m)' : `${hud.bestAltitude.toFixed(0)}m`}
                  </span>
                </div>
              </div>
            </div>

            {/* Active loadout summary (quiet typographic strip bottom-right) */}
            <div className="hidden md:block console-glass-subtle px-5 py-3.5 text-right space-y-1">
              <div className="text-[11px] uppercase tracking-[0.18em] text-stone-400">
                Active Loadout
              </div>
              <div className="font-display text-xl font-bold tracking-[0.1em] uppercase text-stone-100">
                {selectedSpecies.name} · {difficulty.toUpperCase()}
              </div>
              <div className="text-xs text-stone-400 font-mono-num">
                {isPaused
                  ? `Run Time ${formatTime(hud.runTimeSec)} · Falls ${hud.fallsCount}`
                  : 'Press ENTER to swoop into 1.0x gameplay'}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DINO CREATOR (Left viewport 100% open to admire live 1.35x Dinosaur!) */}
        {activeTab === 'creator' && (
          <div className="w-full flex items-center justify-between h-full min-h-0">
            <div className="hidden lg:flex flex-col justify-end h-full pb-4 pointer-events-none">
              <div className="console-glass-subtle px-4 py-2.5 text-xs text-stone-300 space-y-0.5">
                <div className="font-display text-sm tracking-[0.14em] uppercase text-amber-400">
                  LIVE 1.35x HERO STUDIO RIG
                </div>
                <div>Drag anywhere on the viewport to orbit · Press [R] to test species roar</div>
              </div>
            </div>

            <aside className="pointer-events-auto console-glass w-full max-w-md max-h-[calc(100vh-148px)] overflow-y-auto console-scroll p-5 space-y-5 ml-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="font-display text-2xl font-extrabold tracking-[0.1em] uppercase text-white">
                    DINO CREATOR
                  </h2>
                  <p className="text-[11px] text-stone-400">
                    Changes update the live 3D rig in real time
                  </p>
                </div>
                <button
                  onMouseEnter={onHoverSfx}
                  onClick={onRoarPreview}
                  className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-300 text-xs font-display font-bold tracking-[0.12em] uppercase cursor-pointer"
                >
                  TEST ROAR [R]
                </button>
              </div>

              {/* Species Archetype */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-stone-400">
                  <span>Species Archetype</span>
                  <span className="text-amber-400 font-semibold">{selectedSpecies.name}</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SPECIES_LIST.map((sp) => {
                    const active = dinoConfig.species === sp.id;
                    return (
                      <button
                        key={sp.id}
                        onMouseEnter={onHoverSfx}
                        onClick={() => {
                          onSelectSfx();
                          onDinoChange({ ...dinoConfig, species: sp.id });
                        }}
                        className={`px-3 py-2 text-left border transition-colors cursor-pointer flex items-center justify-between ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                        }`}
                      >
                        <span className="font-display text-sm font-bold tracking-[0.1em] uppercase">
                          {sp.name}
                        </span>
                        <span className="text-[11px] text-stone-400 truncate max-w-[205px]">
                          {sp.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scale & Skin Shader */}
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400">
                  Procedural Scale & Skin Shader
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SKIN_LIST.map((sk) => {
                    const active = dinoConfig.skin === sk.id;
                    return (
                      <button
                        key={sk.id}
                        onMouseEnter={onHoverSfx}
                        onClick={() => {
                          onSelectSfx();
                          onDinoChange({ ...dinoConfig, skin: sk.id });
                        }}
                        className={`px-2.5 py-2 border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="w-4 h-4 shrink-0 border border-white/30"
                          style={{
                            background: `linear-gradient(135deg, ${sk.primary} 55%, ${sk.stripe} 55%)`,
                          }}
                        />
                        <span className="text-xs font-medium truncate">{sk.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Eye Glow Color Picker */}
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400">
                  Iris / Eye Glow Color
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {EYE_COLOR_SWATCHES.map((sw) => {
                    const active = dinoConfig.eyeColor.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onMouseEnter={onHoverSfx}
                        onClick={() => {
                          onSelectSfx();
                          onDinoChange({ ...dinoConfig, eyeColor: sw.hex });
                        }}
                        className={`w-7 h-7 border-2 transition-transform cursor-pointer ${
                          active ? 'border-white scale-110' : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    aria-label="Custom eye glow color"
                    value={dinoConfig.eyeColor}
                    onChange={(e) => onDinoChange({ ...dinoConfig, eyeColor: e.target.value })}
                    className="w-7 h-7 bg-transparent border border-white/25 cursor-pointer"
                  />
                </div>
              </div>

              {/* Chonkiness Real-Time Morph Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em]">
                  <span className="text-stone-400">Chonkiness Morph</span>
                  <span className="font-mono-num text-amber-400 font-semibold">
                    {dinoConfig.chonkiness.toFixed(2)}x{' '}
                    {dinoConfig.chonkiness < 0.85
                      ? '(Lean)'
                      : dinoConfig.chonkiness > 1.35
                        ? '(Absolute Unit)'
                        : '(Balanced)'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.6}
                  step={0.02}
                  value={dinoConfig.chonkiness}
                  onChange={(e) =>
                    onDinoChange({ ...dinoConfig, chonkiness: parseFloat(e.target.value) })
                  }
                  className="console-slider w-full"
                />
                <div className="flex justify-between text-[10px] text-stone-500 font-mono-num">
                  <span>0.7x Lean</span>
                  <span>1.0x Standard (1.0x Hitbox Locked)</span>
                  <span>1.6x Unit</span>
                </div>
              </div>

              {/* 16 Unlockable Procedural Headgear & Cosmetics */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-stone-400">
                  <span>Headgear & Cosmetics</span>
                  <span className="font-mono-num text-emerald-400">16 Props</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {HEADGEAR_LIST.map((item) => {
                    const active = dinoConfig.headgear === item.id;
                    return (
                      <button
                        key={item.id}
                        onMouseEnter={onHoverSfx}
                        onClick={() => {
                          onSelectSfx();
                          onDinoChange({ ...dinoConfig, headgear: item.id });
                        }}
                        className={`px-2.5 py-2 text-left border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-xs font-medium truncate">{item.name}</div>
                        <div className="text-[10px] text-stone-500">{item.category}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 3: DIFFICULTY & MODES */}
        {activeTab === 'difficulty' && (
          <div className="pointer-events-auto w-full console-glass p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] tracking-[0.2em] uppercase text-amber-400 font-semibold">
                  DESCENT RULESET
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-[0.08em] uppercase text-white">
                  DIFFICULTY & MODES
                </h2>
              </div>
              <p className="text-xs text-stone-400">
                Checkpoints and balance recovery grace update immediately in the live world.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {DIFFICULTY_LIST.map((d) => {
                const active = difficulty === d.id;
                return (
                  <button
                    key={d.id}
                    onMouseEnter={onHoverSfx}
                    onClick={() => {
                      onSelectSfx();
                      onDifficultyChange(d.id);
                    }}
                    className={`p-5 text-left border transition-colors flex flex-col justify-between gap-4 cursor-pointer ${
                      active
                        ? 'bg-amber-500/18 border-amber-400 text-white'
                        : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-2xl font-extrabold tracking-[0.1em]">
                          {d.name}
                        </span>
                        {active && (
                          <span className="text-[10px] font-display font-bold tracking-[0.16em] uppercase text-amber-400">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono-num text-emerald-400">{d.subtitle}</div>
                      <p className="text-xs text-stone-300 leading-relaxed">{d.description}</p>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-mono-num text-stone-400">
                      <span>Teeter Grace</span>
                      <span className="text-stone-100">{d.teeterGrace.toFixed(2)}s</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: GRAPHICS & RESHADE */}
        {activeTab === 'graphics' && (
          <div className="pointer-events-auto w-full console-glass p-6 space-y-5 max-h-[calc(100vh-148px)] overflow-y-auto console-scroll">
            <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] tracking-[0.2em] uppercase text-emerald-400 font-semibold">
                  REAL-TIME WEBGL RENDER PIPELINE
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-[0.08em] uppercase text-white">
                  GRAPHICS & RESHADE
                </h2>
              </div>
              <div className="text-xs font-mono-num text-stone-400">
                {hud.isSoftwareGl
                  ? 'Software WebGL Safe-Pacing Active'
                  : 'HDR ACESFilmic · EffectComposer + CAS ReShade'}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: ReShade Presets + Super-Sampling */}
              <div className="space-y-5">
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400">
                    ReShade Post-Processing Preset
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(Object.keys(RESHADE_PRESETS) as ReShadePresetId[]).map((key) => {
                      const pr = RESHADE_PRESETS[key];
                      const active = graphics.reshadePreset === key;
                      return (
                        <button
                          key={key}
                          onMouseEnter={onHoverSfx}
                          onClick={() => {
                            onSelectSfx();
                            onGraphicsChange({ ...graphics, reshadePreset: key });
                          }}
                          className={`p-3 text-left border transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                          }`}
                        >
                          <div className="font-display text-sm font-bold tracking-[0.1em] uppercase">
                            {pr.name}
                          </div>
                          <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                            {pr.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-stone-400">
                    <span>Resolution Upscaling / Super-Sampling (SSAA)</span>
                    <span className="font-mono-num text-amber-400">
                      {graphics.resolutionScale.toFixed(2)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {RES_SCALES.map((r) => {
                      const active = Math.abs(graphics.resolutionScale - r.value) < 0.01;
                      return (
                        <button
                          key={r.value}
                          onMouseEnter={onHoverSfx}
                          onClick={() => {
                            onSelectSfx();
                            onGraphicsChange({ ...graphics, resolutionScale: r.value });
                          }}
                          className={`py-2 px-1 text-center text-[11px] font-mono-num border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-500 text-stone-950 font-bold border-emerald-300'
                              : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Shader Toggles & Fall Effect Mode */}
              <div className="space-y-4">
                <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400">
                  Individual Shader & World Toggles
                </div>
                <div className="space-y-2">
                  {(
                    [
                      ['bloomEnabled', 'UnrealBloom Pass', 'Luminous sun-speckled foliage, amber totems & Dino Sense ribbons'],
                      ['godRaysEnabled', 'Volumetric God-Rays', 'Animated golden sunlight shafts piercing the high canopy'],
                      ['filmGrainVignette', 'Film Grain + Vignette', 'Filmic edge darkening & tactile subtle optical grain'],
                      ['contactShadowsEnabled', 'Contact Shadow & Landing Ring', 'Ground-projected shadow & airborne claw landing target'],
                    ] as const
                  ).map(([field, label, desc]) => {
                    const checked = graphics[field];
                    return (
                      <button
                        key={field}
                        onMouseEnter={onHoverSfx}
                        onClick={() => {
                          onSelectSfx();
                          onGraphicsChange({ ...graphics, [field]: !checked });
                        }}
                        className="w-full px-3.5 py-2.5 bg-white/4 hover:bg-white/8 border border-white/10 flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-stone-100">{label}</div>
                          <div className="text-[11px] text-stone-400">{desc}</div>
                        </div>
                        <span
                          className={`font-mono-num text-[11px] font-bold px-2.5 py-1 shrink-0 ${
                            checked
                              ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                              : 'bg-white/6 text-stone-500 border border-white/10'
                          }`}
                        >
                          {checked ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Fall Effect Mode */}
                <div className="pt-2 space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-stone-400">
                    Fall Effect Mode
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onMouseEnter={onHoverSfx}
                      onClick={() => {
                        onSelectSfx();
                        onGraphicsChange({ ...graphics, fallEffectMode: 'ragdoll' });
                      }}
                      className={`p-3 border text-left cursor-pointer ${
                        graphics.fallEffectMode === 'ragdoll'
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="font-display text-sm font-bold tracking-[0.08em] uppercase">
                        Full Chaos Ragdoll Tumble
                      </div>
                      <div className="text-[11px] text-stone-400">
                        Bounce realistically off lower branches and survive dramatic drops
                      </div>
                    </button>
                    <button
                      onMouseEnter={onHoverSfx}
                      onClick={() => {
                        onSelectSfx();
                        onGraphicsChange({ ...graphics, fallEffectMode: 'leaf_dissolve' });
                      }}
                      className={`p-3 border text-left cursor-pointer ${
                        graphics.fallEffectMode === 'leaf_dissolve'
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-white/4 border-white/10 text-stone-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="font-display text-sm font-bold tracking-[0.08em] uppercase">
                        Swirling Leaf Dissolve
                      </div>
                      <div className="text-[11px] text-stone-400">
                        Dissolve into rainforest leaves and reform instantly at checkpoint
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: CONTROLS & AUDIO */}
        {activeTab === 'controls' && (
          <div className="pointer-events-auto w-full console-glass p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-h-[calc(100vh-148px)] overflow-y-auto console-scroll">
            {/* Control Layout */}
            <div className="space-y-4">
              <div className="border-b border-white/10 pb-2.5">
                <p className="text-[11px] tracking-[0.2em] uppercase text-amber-400 font-semibold">
                  PRECISION TRAVERSAL BINDINGS
                </p>
                <h2 className="font-display text-2xl font-extrabold tracking-[0.08em] uppercase text-white">
                  CONTROLS
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  ['WASD / Arrows', 'Move (90% instant turn snap from idle)'],
                  ['Mouse / Drag / J-L', 'Zero-lag 3rd-person orbit camera'],
                  ['SPACE', 'Jump (0.08s crouch + 85% air steering)'],
                  ['SHIFT / CTRL', 'Slow-Stalk precision walk (35% speed)'],
                  ['Q', '4-Second Bullet-Time (0.35x slow-mo)'],
                  ['E', 'Dino Sense (golden lower-branch path)'],
                  ['R', 'Apex Dinosaur Roar'],
                  ['C', 'Respawn at last Amber Totem'],
                  ['ESC', 'Pause / Console Menu'],
                ].map(([key, action]) => (
                  <div
                    key={key}
                    className="px-3 py-2 bg-white/4 border border-white/10 flex flex-col gap-0.5"
                  >
                    <span className="font-mono-num text-[11px] font-bold text-amber-400">
                      {key}
                    </span>
                    <span className="text-stone-300">{action}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Procedural Audio Mixer + Replay Intro */}
            <div className="space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="border-b border-white/10 pb-2.5 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] tracking-[0.2em] uppercase text-emerald-400 font-semibold">
                      WEB AUDIO PROCEDURAL ENGINE
                    </p>
                    <h2 className="font-display text-2xl font-extrabold tracking-[0.08em] uppercase text-white">
                      AUDIO MIXER
                    </h2>
                  </div>
                  <Volume2 className="w-5 h-5 text-emerald-400" />
                </div>

                {(
                  [
                    ['master', 'Master Volume'],
                    ['sfx', 'Footsteps, Foliage & UI SFX'],
                    ['roar', 'Dinosaur Roar & Breathing'],
                    ['music', 'Ambient Piano, Marimba & Rainforest'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-200">{label}</span>
                      <span className="font-mono-num text-amber-400">
                        {Math.round(audio[key] * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={audio[key]}
                      onChange={(e) =>
                        onAudioChange({ ...audio, [key]: parseFloat(e.target.value) })
                      }
                      className="console-slider w-full"
                    />
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                <div className="text-xs text-stone-400">
                  Rewatch the real-time 1.35x Cold Open Intro with your current custom dinosaur.
                </div>
                <button
                  onMouseEnter={onHoverSfx}
                  onClick={onReplayIntro}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-display text-sm font-extrabold tracking-[0.12em] uppercase flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>REPLAY INTRO CINEMATIC</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* BOTTOM QUIET CONSOLE KEY HINT BAR */}
      <footer className="w-full max-w-6xl mx-auto flex items-center justify-between text-[11px] text-stone-400 font-mono-num">
        <div>[Q / E] Switch Tabs · [ENTER] Launch · [ESC] Pause / Back</div>
        <div className="hidden sm:block">
          Scale Calibration: 1.35x Hero Cinematic → 1.0x Exact Claw Raycast
        </div>
      </footer>
    </div>
  );
};
