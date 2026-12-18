import React from 'react';
import { CHAPTER_DEFS, type HudSnapshot } from '../game/types';
import { Infinity as InfinityIcon, Skull, RotateCcw, Home, Trophy } from 'lucide-react';

interface GameHudProps {
  hud: HudSnapshot;
  onSkipIntro: () => void;
  onPause: () => void;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

function formatTimer(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onSkipIntro,
  onPause,
  onPlayAgain,
  onMainMenu,
}) => {
  // 1. COLD OPEN INTRO CINEMATIC LETTERBOX OVERLAY
  if (hud.phase === 'intro') {
    const beatCaptions = [
      'SUMMIT CANOPY · 300 METERS ABOVE THE JUNGLE FLOOR',
      'SEISMIC CANOPY SHIFT · DEADWOOD FRACTURING',
      'ONLY WAY IS DOWN',
    ];
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
        <div className="w-full h-14 bg-black/92 border-b border-white/8" />
        <div className="w-full h-16 bg-black/92 border-t border-white/8 px-6 md:px-10 flex items-center justify-between pointer-events-auto">
          <div className="font-display text-sm md:text-base tracking-[0.22em] uppercase text-amber-300/95">
            {beatCaptions[hud.introBeat] ?? beatCaptions[0]}
          </div>
          <button
            onClick={onSkipIntro}
            className="px-3.5 py-1.5 border border-white/25 hover:border-amber-400 text-stone-200 hover:text-amber-300 font-mono-num text-xs tracking-[0.12em] uppercase transition-colors cursor-pointer"
          >
            [SPACE / CLICK] SKIP INTRO
          </button>
        </div>
      </div>
    );
  }

  // 2. VICTORY OVERLAY (1.35x HERO SHRINE ORBIT IN BACKGROUND)
  if (hud.phase === 'victory') {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
        <div className="console-glass px-6 py-4 max-w-xl">
          <div className="text-[11px] font-semibold tracking-[0.24em] uppercase text-emerald-400 flex items-center gap-2">
            <Trophy className="w-3.5 h-3.5" />
            <span>ANCIENT GROUND SHRINE REACHED · 0.0m</span>
          </div>
          <h2 className="font-display text-4xl md:text-5xl font-extrabold tracking-[0.08em] uppercase text-white mt-1">
            CANOPY CONQUERED
          </h2>
        </div>

        <div className="pointer-events-auto console-glass p-6 max-w-md space-y-4">
          <div className="grid grid-cols-3 gap-3 border-b border-white/10 pb-4 text-center">
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-stone-400">Run Time</div>
              <div className="font-mono-num text-lg font-bold text-amber-400 mt-0.5">
                {formatTimer(hud.runTimeSec)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-stone-400">Difficulty</div>
              <div className="font-display text-lg font-bold uppercase text-stone-100 mt-0.5">
                {hud.difficulty}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-stone-400">Slips</div>
              <div className="font-mono-num text-lg font-bold text-emerald-400 mt-0.5">
                {hud.fallsCount}
              </div>
            </div>
          </div>

          <div className="flex gap-2.5">
            <button
              onClick={onPlayAgain}
              className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-stone-950 font-display text-base font-extrabold tracking-[0.14em] uppercase flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>DESCEND AGAIN</span>
            </button>
            <button
              onClick={onMainMenu}
              className="px-5 py-3 bg-white/10 hover:bg-white/18 border border-white/15 text-stone-100 font-display text-base font-bold tracking-[0.14em] uppercase flex items-center gap-2 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>MENU</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. GAME OVER OVERLAY (OUT OF 9 LIVES)
  if (hud.phase === 'gameover') {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/55 p-6">
        <div className="console-glass p-7 max-w-md w-full space-y-5 text-center">
          <div className="text-xs font-mono-num tracking-[0.22em] uppercase text-red-400">
            EXTINCTION · 0 LIVES REMAINING
          </div>
          <h2 className="font-display text-4xl font-extrabold tracking-[0.1em] uppercase text-white">
            DESCENT ENDED
          </h2>
          <p className="text-xs text-stone-300">
            Deepest point reached:{' '}
            <span className="font-mono-num text-amber-400 font-semibold">
              {hud.bestAltitude.toFixed(1)}m
            </span>{' '}
            · Total time{' '}
            <span className="font-mono-num text-stone-100">{formatTimer(hud.runTimeSec)}</span>
          </p>
          <div className="flex gap-2.5 pt-2">
            <button
              onClick={onPlayAgain}
              className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-stone-950 font-display text-base font-extrabold tracking-[0.14em] uppercase cursor-pointer"
            >
              TRY AGAIN
            </button>
            <button
              onClick={onMainMenu}
              className="px-5 py-3 bg-white/10 hover:bg-white/18 border border-white/15 text-stone-100 font-display text-base font-bold tracking-[0.14em] uppercase cursor-pointer"
            >
              MAIN MENU
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Only render gameplay HUD while actively playing
  if (hud.phase !== 'playing') return null;

  const chapter = CHAPTER_DEFS[hud.chapterIndex - 1] ?? CHAPTER_DEFS[0];
  const isDanger = hud.stance === 'BALANCE CRITICAL!' || hud.stance === 'TUMBLING';
  const altPct = Math.max(0, Math.min(100, ((300 - hud.altitude) / 300) * 100));
  const bestPct = Math.max(0, Math.min(100, ((300 - hud.bestAltitude) / 300) * 100));

  // SVG circular gauge math
  const btCircum = 2 * Math.PI * 22;
  const btRatio = Math.max(0, Math.min(1, hud.bulletTimeRemaining / 4.0));
  const senseCircum = 2 * Math.PI * 18;
  const senseRatio = Math.max(0, Math.min(1, hud.dinoSenseCooldown));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Diegetic Balance-Critical Heartbeat Vignette */}
      {hud.teeterProgress > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-75"
          style={{
            opacity: Math.min(0.85, hud.teeterProgress * 0.95),
            boxShadow: 'inset 0 0 120px rgba(220, 38, 38, 0.85)',
          }}
        />
      )}

      {/* TOP-LEFT STATUS CLUSTER */}
      <div
        className={`fixed top-5 left-5 console-glass-subtle px-4 py-3 space-y-2 transition-opacity duration-300 ${
          isDanger ? 'opacity-100' : 'opacity-90'
        }`}
      >
        <div className="flex items-center gap-2.5 text-[11px] font-display font-bold tracking-[0.16em] uppercase">
          <span className="text-amber-400">CHAPTER {chapter.roman}</span>
          <span className="text-stone-500">·</span>
          <span className="text-stone-100">{chapter.name}</span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-[10px] font-mono-num uppercase tracking-[0.14em] text-stone-400">
            {hud.difficulty}
          </span>

          {/* Stylized Dino Skull Life Counter or Infinity */}
          <div className="flex items-center gap-1">
            {!Number.isFinite(hud.maxLives) ? (
              <span className="flex items-center gap-1 text-emerald-400 text-xs font-mono-num">
                <InfinityIcon className="w-4 h-4" />
                <span>LIVES</span>
              </span>
            ) : (
              Array.from({ length: hud.maxLives }).map((_, i) => {
                const alive = i < hud.lives;
                return (
                  <Skull
                    key={i}
                    className={`w-3.5 h-3.5 ${
                      alive ? 'text-amber-400' : 'text-stone-700'
                    }`}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* TOP-CENTER CHAPTER TRANSITION OR CHECKPOINT NOTICE */}
      {(hud.chapterBannerText || hud.checkpointNotice) && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
          {hud.chapterBannerText && (
            <div className="console-glass px-6 py-2.5 text-center">
              <div className="font-display text-xl md:text-2xl font-extrabold tracking-[0.18em] uppercase text-amber-300 whitespace-nowrap">
                {hud.chapterBannerText}
              </div>
            </div>
          )}
          {hud.checkpointNotice && (
            <div className="console-glass-subtle px-4 py-1.5 text-xs font-mono-num tracking-[0.12em] text-emerald-300 uppercase whitespace-nowrap">
              {hud.checkpointNotice}
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT QUICK PAUSE & SPEEDRUN TIMER */}
      <div className="fixed top-5 right-5 flex items-center gap-2.5 pointer-events-auto">
        {hud.speedrunTimerEnabled && (
          <div className="console-glass-subtle px-3.5 py-2 font-mono-num text-sm font-bold text-stone-100 tracking-wider">
            {formatTimer(hud.runTimeSec)}
          </div>
        )}
        <button
          onClick={onPause}
          className="console-glass-subtle hover:border-amber-400/60 px-3 py-2 text-[11px] font-mono-num text-stone-300 hover:text-white uppercase cursor-pointer"
        >
          [ESC] MENU
        </button>
      </div>

      {/* RIGHT-EDGE VERTICAL ALTITUDE GAUGE (300m -> 0m) */}
      <div className="fixed right-5 top-1/2 -translate-y-1/2 flex items-center gap-3">
        {/* Live Altitude & Fall Speed Readout */}
        <div className="text-right space-y-0.5">
          <div className="font-mono-num text-2xl font-bold text-white leading-none">
            {hud.altitude.toFixed(1)}
            <span className="text-xs text-stone-400 ml-0.5">m</span>
          </div>
          {hud.fallSpeed > 3.5 && (
            <div className="font-mono-num text-xs font-bold text-amber-400">
              ↓ {hud.fallSpeed.toFixed(1)} m/s
            </div>
          )}
        </div>

        {/* Sleek 300m Vertical Ruler */}
        <div className="console-glass-subtle w-7 h-72 relative py-2">
          {/* Spine track */}
          <div className="absolute left-1/2 -translate-x-1/2 top-2 bottom-2 w-0.5 bg-white/15" />

          {/* 6 Chapter milestone notches */}
          {CHAPTER_DEFS.map((ch) => {
            const topPct = ((300 - ch.startY) / 300) * 100;
            return (
              <div
                key={ch.index}
                className="absolute left-1 right-1 flex items-center justify-between"
                style={{ top: `calc(${topPct}% + 6px)` }}
              >
                <span className="w-1.5 h-px bg-white/45" />
                <span className="w-1.5 h-px bg-white/45" />
              </div>
            );
          })}

          {/* Ground Shrine 0m notch */}
          <div className="absolute left-1 right-1 bottom-2 h-0.5 bg-emerald-400" />

          {/* Personal Best Depth line */}
          {hud.bestAltitude < 298 && (
            <div
              className="absolute left-0 right-0 h-0.5 bg-emerald-400/80"
              style={{ top: `calc(${bestPct}% * 0.94 + 8px)` }}
              title="Personal Best Depth"
            />
          )}

          {/* Live Dinosaur Altitude Marker */}
          <div
            className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-2 bg-amber-400 border border-stone-950"
            style={{ top: `calc(${altPct}% * 0.94 + 8px)` }}
          />
        </div>
      </div>

      {/* BOTTOM-CENTER ABILITY & STANCE DOCK */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {!hud.pointerLocked && (
          <div className="text-[10px] font-mono-num tracking-[0.12em] uppercase text-stone-300/80 bg-black/55 px-3 py-1">
            Click viewport for Mouse Look · [WASD] Move · [SHIFT] Stalk · [SPACE] Jump · [C] Respawn
          </div>
        )}

        <div className="console-glass px-5 py-2.5 flex items-center gap-5">
          {/* Bullet-Time [Q] Arc Gauge */}
          <div className="flex items-center gap-2.5">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <svg className="w-12 h-12 -rotate-90" viewBox="0 0 52 52">
                <circle
                  cx="26"
                  cy="26"
                  r="22"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="26"
                  cy="26"
                  r="22"
                  fill="none"
                  stroke={hud.bulletTimeAvailable ? '#f59e0b' : '#57534e'}
                  strokeWidth="3.5"
                  strokeDasharray={btCircum}
                  strokeDashoffset={btCircum * (1 - btRatio)}
                  strokeLinecap="butt"
                />
              </svg>
              <span
                className={`absolute font-mono-num text-xs font-bold ${
                  hud.bulletTimeActive
                    ? 'text-amber-300'
                    : hud.bulletTimeAvailable
                      ? 'text-stone-100'
                      : 'text-stone-500'
                }`}
              >
                Q
              </span>
            </div>
            <div>
              <div className="font-display text-xs font-bold tracking-[0.14em] uppercase text-stone-200">
                BULLET-TIME
              </div>
              <div className="font-mono-num text-[11px] text-amber-400">
                {hud.bulletTimeAvailable ? `${hud.bulletTimeRemaining.toFixed(1)}s` : 'LOCKED'}
              </div>
            </div>
          </div>

          <div className="w-px h-8 bg-white/12" />

          {/* Stance Indicator */}
          <div className="min-w-[168px] text-center">
            <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-stone-400">
              STANCE
            </div>
            <div
              className={`font-display text-base font-extrabold tracking-[0.12em] uppercase mt-0.5 whitespace-nowrap ${
                hud.stance === 'BALANCE CRITICAL!'
                  ? 'text-red-400'
                  : hud.stance === 'TUMBLING'
                    ? 'text-orange-400'
                    : hud.stance === 'STALKING (PRECISION)'
                      ? 'text-emerald-400'
                      : hud.stance === 'AIRBORNE'
                        ? 'text-amber-300'
                        : 'text-stone-100'
              }`}
            >
              {hud.stance}
            </div>
          </div>

          <div className="w-px h-8 bg-white/12" />

          {/* Dino Sense [E] Sonar Gauge */}
          <div className="flex items-center gap-2.5">
            <div className="relative w-11 h-11 flex items-center justify-center">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="3"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke={hud.dinoSenseActive ? '#fbbf24' : '#10b981'}
                  strokeWidth="3"
                  strokeDasharray={senseCircum}
                  strokeDashoffset={senseCircum * (1 - senseRatio)}
                />
              </svg>
              <span className="absolute font-mono-num text-xs font-bold text-stone-100">E</span>
            </div>
            <div>
              <div className="font-display text-xs font-bold tracking-[0.14em] uppercase text-stone-200">
                DINO SENSE
              </div>
              <div className="font-mono-num text-[11px] text-emerald-400">
                {hud.dinoSenseActive ? 'ACTIVE' : senseRatio >= 0.99 ? 'READY' : 'CHARGING'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
