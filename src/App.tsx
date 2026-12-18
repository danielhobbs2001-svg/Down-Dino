import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/engine';
import {
  type AudioSettings,
  type ConsoleTabId,
  DEFAULT_AUDIO,
  DEFAULT_DINO_CONFIG,
  DEFAULT_GRAPHICS,
  type DifficultyId,
  type DinoConfig,
  type GraphicsSettings,
  type HudSnapshot,
} from './game/types';
import { ConsoleMenu } from './components/ConsoleMenu';
import { GameHud } from './components/GameHud';

const INITIAL_HUD: HudSnapshot = {
  phase: 'intro',
  introBeat: 0,
  introTime: 0,
  altitude: 300,
  bestAltitude: 300,
  fallSpeed: 0,
  chapterIndex: 1,
  chapterBannerText: null,
  difficulty: 'normal',
  lives: 9,
  maxLives: 9,
  stance: 'STRIDING',
  teeterProgress: 0,
  bulletTimeRemaining: 4.0,
  bulletTimeActive: false,
  bulletTimeAvailable: true,
  dinoSenseCooldown: 1,
  dinoSenseActive: false,
  runTimeSec: 0,
  speedrunTimerEnabled: true,
  unlockedChapters: 1,
  hasActiveRun: false,
  pointerLocked: false,
  checkpointNotice: null,
  fallsCount: 0,
  isSoftwareGl: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeTab, setActiveTab] = useState<ConsoleTabId>('play');
  const [dinoConfig, setDinoConfig] = useState<DinoConfig>(DEFAULT_DINO_CONFIG);
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [graphics, setGraphics] = useState<GraphicsSettings>(DEFAULT_GRAPHICS);
  const [audio, setAudio] = useState<AudioSettings>(DEFAULT_AUDIO);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    // Sync loaded persisted settings back to React controls
    setDinoConfig(engine.getDinoConfig());
    setDifficulty(engine.getDifficulty());
    setGraphics(engine.getGraphicsSettings());
    setAudio(engine.getAudioSettings());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTabChange = useCallback((tab: ConsoleTabId) => {
    setActiveTab(tab);
    engineRef.current?.setActiveMenuTab(tab);
  }, []);

  const handleDinoChange = useCallback((next: DinoConfig) => {
    setDinoConfig(next);
    engineRef.current?.updateDinoConfig(next);
  }, []);

  const handleDifficultyChange = useCallback((next: DifficultyId) => {
    setDifficulty(next);
    engineRef.current?.setDifficulty(next);
  }, []);

  const handleGraphicsChange = useCallback((next: GraphicsSettings) => {
    setGraphics(next);
    engineRef.current?.updateGraphics(next);
  }, []);

  const handleAudioChange = useCallback((next: AudioSettings) => {
    setAudio(next);
    engineRef.current?.updateAudio(next);
  }, []);

  const handlePlay = useCallback((startChapter = 1) => {
    engineRef.current?.startNewRun(startChapter);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeRun();
  }, []);

  const handleReplayIntro = useCallback(() => {
    setActiveTab('play');
    engineRef.current?.replayIntro();
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseToMenu();
  }, []);

  const handleMainMenu = useCallback(() => {
    setActiveTab('play');
    engineRef.current?.returnToMainMenu();
  }, []);

  const handleToggleSpeedrun = useCallback((enabled: boolean) => {
    engineRef.current?.setSpeedrunTimerEnabled(enabled);
  }, []);

  const handleRoarPreview = useCallback(() => {
    engineRef.current?.triggerRoar();
  }, []);

  const handleHoverSfx = useCallback(() => {
    engineRef.current?.audio.playUiHover();
  }, []);

  const handleSelectSfx = useCallback(() => {
    engineRef.current?.audio.playUiSelect();
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#080c0b]">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={canvasMountRef}
        className="w-full h-full cursor-crosshair"
        aria-label="Down Dino 3D Rainforest Viewport"
      />

      {/* Native Console Menu (Title Orbit & Pause Overlay) */}
      {(hud.phase === 'menu' || hud.phase === 'paused') && (
        <ConsoleMenu
          hud={hud}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          dinoConfig={dinoConfig}
          onDinoChange={handleDinoChange}
          difficulty={difficulty}
          onDifficultyChange={handleDifficultyChange}
          graphics={graphics}
          onGraphicsChange={handleGraphicsChange}
          audio={audio}
          onAudioChange={handleAudioChange}
          onPlay={handlePlay}
          onResume={handleResume}
          onReplayIntro={handleReplayIntro}
          onToggleSpeedrunTimer={handleToggleSpeedrun}
          onRoarPreview={handleRoarPreview}
          onHoverSfx={handleHoverSfx}
          onSelectSfx={handleSelectSfx}
        />
      )}

      {/* Minimalist Gameplay HUD, Cold Open Intro Bars, Victory & Game Over */}
      <GameHud
        hud={hud}
        onSkipIntro={handleSkipIntro}
        onPause={handlePause}
        onPlayAgain={() => handlePlay(1)}
        onMainMenu={handleMainMenu}
      />
    </div>
  );
}
