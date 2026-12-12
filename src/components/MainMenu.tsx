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
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import { UI_TRANSLATIONS } from '../game/data';
import { LanguageCode } from '../game/types';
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
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-10 pointer-events-none">
      {/* Subtle dark left vignette gradient so white typography is crisp while the right 3D Night Shelter remains 100% clear */}
      <div className="fixed inset-0 bg-gradient-to-r from-[#070a0f]/92 via-[#090d14]/45 to-transparent pointer-events-none" />

      {/* Top Branding Bar: Official App Icon + Title + Stanley Sams Credit */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 sm:gap-4 pointer-events-auto">
          <img
            src="/assets/aistudio/39D1E6E3-4D4E-4DF3-9A9E-2DDC4AD63492_2fd80f2e.png"
            alt="THE APOCALYPSE Official App Icon"
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-amber-500/60 shadow-[0_0_28px_rgba(245,158,11,0.28)] shrink-0"
          />
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <span className="h-[2px] w-7 bg-red-600" />
              <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.26em] uppercase text-amber-400">
                Outpost Haven — Night Watch
              </span>
            </div>
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-wider text-white leading-none uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]">
              THE APOCALYPSE
            </h1>
            <p className="text-xs sm:text-sm font-medium text-amber-300/95 tracking-wide mt-1">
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Enable Sound</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded border bg-[#0e141d]/90 border-amber-500/25 text-slate-200 text-xs font-semibold">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Sound Always On</span>
            </div>
          )}
        </div>
      </div>

      {/* Left-Aligned 7-Button Navigation Column */}
      <div className="relative z-10 w-full max-w-[310px] sm:max-w-[330px] space-y-2 pointer-events-auto my-auto py-3">
        {/* 1. NEW GAME */}
        <button
          onClick={onNewGame}
          className="w-full flex items-center justify-between px-4 py-3 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold rounded-md transition-colors cursor-pointer shadow-lg"
        >
          <span className="flex items-center gap-3 text-sm sm:text-base tracking-wider uppercase font-display">
            <Play className="w-4 h-4 fill-current" />
            NEW GAME
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
            Start Fresh
          </span>
        </button>

        {/* 2. CONTINUE */}
        <button
          onClick={onContinue}
          disabled={!hasSave}
          className={`w-full flex items-center justify-between px-4 py-2.5 rounded-md border transition-colors ${
            hasSave
              ? 'bg-[#10161f]/95 hover:bg-[#192331] border-amber-500/45 text-white cursor-pointer'
              : 'bg-[#0d1117]/75 border-white/10 text-slate-500 cursor-not-allowed'
          }`}
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <RotateCcw className="w-4 h-4 text-amber-400" />
            CONTINUE
          </span>
          <span className="text-[10px] text-slate-400 truncate max-w-[125px]">
            {hasSave ? savedCharacterName : 'No Save Yet'}
          </span>
        </button>

        {/* 3. STORY MODE */}
        <button
          onClick={onStoryMode}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <BookOpen className="w-4 h-4 text-amber-400" />
            STORY MODE
          </span>
          <span className="text-[10px] text-slate-400 truncate max-w-[125px]">
            {hasSave ? savedMissionTitle : '11 Missions'}
          </span>
        </button>

        {/* 4. MULTIPLAYER */}
        <button
          onClick={onMultiplayer}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <Users className="w-4 h-4 text-emerald-400" />
            MULTIPLAYER
          </span>
          <span className="text-[10px] text-emerald-400 font-medium">Co-op & Voice</span>
        </button>

        {/* 5. CHARACTER SELECTION */}
        <button
          onClick={onCharacterSelect}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <UserCheck className="w-4 h-4 text-sky-400" />
            CHARACTER SELECTION
          </span>
          <span className="text-[10px] text-slate-400">11 Survivors</span>
        </button>


        {/* PWA Download / Install App */}
        <PWAInstallButton />

        {/* 6. SETTINGS */}
        <button
          onClick={onOpenSettings}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-[#10161f]/95 hover:bg-[#192331] text-slate-100 border border-white/15 rounded-md transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <Settings className="w-4 h-4 text-slate-300" />
            SETTINGS
          </span>
          <span className="text-[10px] text-slate-400">Audio · Graphics · Intro</span>
        </button>

        {/* 7. EXIT GAME */}
        <button
          onClick={onExit}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-[#12161c]/90 hover:bg-red-950/70 text-slate-300 hover:text-red-200 border border-white/10 hover:border-red-500/40 rounded-md transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold tracking-wider uppercase">
            <LogOut className="w-4 h-4 text-red-400" />
            EXIT GAME
          </span>
          <span className="text-[10px] text-slate-500">{t.exitGame}</span>
        </button>
      </div>

      {/* Bottom Minimal Atmospheric Footer */}
      <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400">
        <span>3D Open-World Survival · PC, Android & iOS</span>
        <span className="hidden sm:inline text-slate-500">
          Outpost Haven Perimeter Live
        </span>
      </div>
    </div>
  );
};
