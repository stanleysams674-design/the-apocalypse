import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  LogOut,
  Play,
  RotateCcw,
  Settings,
  Users,
  UserCheck,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import { UI_TRANSLATIONS } from '../game/data';
import { LanguageCode } from '../game/types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';

interface MainMenuProps {
  hasSave: boolean;
  savedCharacterName: string;
  savedMissionTitle: string;
  language: LanguageCode;
  onNewGame: () => void;
  onContinue: () => void;
  onStoryMode: () => void;
  onMultiplayer: () => void;
  onCharacterSelect: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  hasSave,
  savedCharacterName,
  savedMissionTitle,
  language,
  onNewGame,
  onContinue,
  onStoryMode,
  onMultiplayer,
  onCharacterSelect,
  onOpenSettings,
  onExit,
}) => {
  const t = UI_TRANSLATIONS[language] || UI_TRANSLATIONS.en;
  const isOnline = useOnlineStatus();
  const [audioRunning, setAudioRunning] = useState<boolean>(() => gameAudio.isAudioRunning());

  useEffect(() => {
    const unsubscribe = gameAudio.subscribeAudioStatus(setAudioRunning);
    const unlockMenuAudio = () => {
      gameAudio.unlock();
      gameAudio.startMainMenuNightScore();
    };
    window.addEventListener('pointerdown', unlockMenuAudio, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockMenuAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockMenuAudio, { capture: true });
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', unlockMenuAudio, { capture: true });
      window.removeEventListener('touchstart', unlockMenuAudio, { capture: true });
      window.removeEventListener('keydown', unlockMenuAudio, { capture: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-6 lg:p-8 pointer-events-none select-none">
      {/* Subtle dark left vignette gradient so white typography is crisp while the right 3D Night Shelter remains 100% clear */}
      <div className="fixed inset-0 bg-gradient-to-r from-[#070a0f]/94 via-[#090d14]/50 to-transparent pointer-events-none" />

      {/* Top Branding Bar: Official App Icon + Title + Stanley Sams Credit */}
      <div className="relative z-10 flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-4 pointer-events-auto">
          <img
            src="/assets/aistudio/39D1E6E3-4D4E-4DF3-9A9E-2DDC4AD63492_2fd80f2e.png"
            alt="THE APOCALYPSE Official App Icon"
            className="w-11 h-11 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-xl object-cover border-2 border-amber-500/60 shadow-[0_0_24px_rgba(245,158,11,0.28)] shrink-0"
          />
          <div>
            <div className="flex items-center gap-1.5 sm:gap-2 mb-0.5">
              <span className="h-[2px] w-5 sm:w-7 bg-red-600" />
              <span className="text-[9px] sm:text-[11px] font-bold tracking-[0.22em] uppercase text-amber-400">
                Outpost Haven — Daylight Watch
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold tracking-wider text-white leading-none uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]">
              THE APOCALYPSE
            </h1>
            <p className="text-[10px] sm:text-xs font-medium text-amber-300/95 tracking-wide mt-0.5">
              Developed and Created by Stanley Sams
            </p>
          </div>
        </div>

        {/* Always-On Sound Badge / One-Click Browser Autoplay Unmute */}
        <div className="pointer-events-auto">
          {!audioRunning ? (
            <button
              onClick={() => {
                gameAudio.unlock();
                gameAudio.startMainMenuNightScore();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Enable Sound</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded border bg-[#0e141d]/90 border-amber-500/25 text-slate-200 text-[11px] sm:text-xs font-semibold">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Sound Always On</span>
            </div>
          )}
        </div>
      </div>

      {/* Navigation Grid: Adapts seamlessly to mobile landscape (2-col 4-row) and portrait (1-col 8-row) */}
      <div className="relative z-10 w-full portrait:max-w-[320px] landscape:max-w-[530px] lg:portrait:max-w-[340px] pointer-events-auto my-auto py-1.5 max-h-[calc(100dvh-95px)] overflow-y-auto pr-1">
        <div className="grid grid-cols-1 landscape:grid-cols-2 gap-1.5 sm:gap-2">
          {/* Row 1, Col 1: NEW GAME */}
          <button
            onClick={onNewGame}
            className="w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold rounded-md transition-colors cursor-pointer shadow-lg"
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm tracking-wider uppercase font-display truncate">
              <Play className="w-4 h-4 fill-current shrink-0" />
              NEW GAME
            </span>
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider opacity-85 shrink-0">
              Start Fresh
            </span>
          </button>

          {/* Row 1, Col 2: CONTINUE */}
          <button
            onClick={onContinue}
            disabled={!hasSave}
            className={`w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 rounded-md border transition-colors ${
              hasSave
                ? 'bg-[#10161f]/95 hover:bg-[#192331] border-amber-500/45 text-white cursor-pointer'
                : 'bg-[#0d1117]/75 border-white/10 text-slate-500 cursor-not-allowed'
            }`}
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
              CONTINUE
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-400 truncate max-w-[85px] sm:max-w-[110px]">
              {hasSave ? savedCharacterName : 'No Save Yet'}
            </span>
          </button>

          {/* Row 2, Col 1: STORY MODE */}
          <button
            onClick={onStoryMode}
            className="w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
              STORY MODE
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-400 truncate max-w-[85px] sm:max-w-[110px]">
              {hasSave ? savedMissionTitle : '11 Missions'}
            </span>
          </button>

          {/* Row 2, Col 2: MULTIPLAYER (Online Only) */}
          <button
            onClick={onMultiplayer}
            className={`w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 border rounded-md transition-colors cursor-pointer ${
              isOnline
                ? 'bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border-white/15'
                : 'bg-[#0e1218]/85 hover:bg-[#151c24] text-slate-400 border-white/10'
            }`}
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              {isOnline ? (
                <Users className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              MULTIPLAYER
            </span>
            <span
              className={`text-[9px] sm:text-[10px] font-medium shrink-0 ${
                isOnline ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {isOnline ? 'Co-op & Voice' : 'Online Only'}
            </span>
          </button>

          {/* Row 3, Col 1: CHARACTER SELECTION */}
          <button
            onClick={onCharacterSelect}
            className="w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
              SURVIVORS
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-400 shrink-0">11 Heroes</span>
          </button>

          {/* Row 3, Col 2: SETTINGS */}
          <button
            onClick={onOpenSettings}
            className="w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              <Settings className="w-4 h-4 text-slate-300 shrink-0" />
              SETTINGS
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-400 shrink-0">Controls · Audio</span>
          </button>

          {/* Row 4, Col 1: DOWNLOAD APP */}
          <PWAInstallButton />

          {/* Row 4, Col 2: EXIT GAME */}
          <button
            onClick={onExit}
            className="w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-[#12161c]/90 hover:bg-red-950/70 text-slate-300 hover:text-red-200 border border-white/10 hover:border-red-500/40 rounded-md transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase truncate">
              <LogOut className="w-4 h-4 text-red-400 shrink-0" />
              EXIT GAME
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-500 shrink-0">{t.exitGame}</span>
          </button>
        </div>
      </div>

      {/* Bottom Minimal Atmospheric Footer */}
      <div className="relative z-10 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400 shrink-0">
        <span>3D Open-World Survival · Playable Offline (Multiplayer Online)</span>
        <span className="hidden sm:inline text-slate-300">
          {isOnline ? 'Online · Co-op Ready' : 'Offline Mode · Solo & Story Ready'}
        </span>
      </div>
    </div>
  );
};
