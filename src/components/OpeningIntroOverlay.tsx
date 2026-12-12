import React, { useEffect, useState } from 'react';
import { FastForward, Volume2, VolumeX } from 'lucide-react';
import { gameAudio } from '../game/audio';
import { OpeningIntroSnapshot } from '../game/types';

interface OpeningIntroOverlayProps {
  snapshot: OpeningIntroSnapshot | null;
  subtitlesEnabled: boolean;
  onSkip: () => void;
}

export const OpeningIntroOverlay: React.FC<OpeningIntroOverlayProps> = ({
  snapshot,
  subtitlesEnabled,
  onSkip,
}) => {
  const [audioRunning, setAudioRunning] = useState<boolean>(() => gameAudio.isAudioRunning());

  useEffect(() => {
    const unsubscribe = gameAudio.subscribeAudioStatus(setAudioRunning);
    gameAudio.unlock();
    const unlockNow = () => {
      gameAudio.unlock();
    };
    const onKey = (e: KeyboardEvent) => {
      unlockNow();
      if (e.code === 'Escape') {
        onSkip();
      }
    };

    window.addEventListener('pointerdown', unlockNow, { capture: true, passive: true });
    window.addEventListener('mousedown', unlockNow, { capture: true, passive: true });
    window.addEventListener('click', unlockNow, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockNow, { capture: true, passive: true });
    window.addEventListener('mousemove', unlockNow, { capture: true, passive: true });
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', unlockNow, { capture: true });
      window.removeEventListener('mousedown', unlockNow, { capture: true });
      window.removeEventListener('click', unlockNow, { capture: true });
      window.removeEventListener('touchstart', unlockNow, { capture: true });
      window.removeEventListener('mousemove', unlockNow, { capture: true });
      window.removeEventListener('keydown', onKey, { capture: true });
    };
  }, [onSkip]);

  const fadeBlack = snapshot ? snapshot.fadeBlack : 1;
  const titleOpacity = snapshot ? snapshot.titleOpacity : 0;
  const finaleOpacity = snapshot ? snapshot.finaleOpacity : 0;
  const progressPct = snapshot
    ? Math.min(100, Math.max(0, (snapshot.elapsed / Math.max(1, snapshot.duration)) * 100))
    : 0;
  const activeLine = snapshot?.activeLine || null;

  return (
    <div
      onPointerDown={!audioRunning ? () => gameAudio.unlock() : undefined}
      onClick={!audioRunning ? () => gameAudio.unlock() : undefined}
      className={`fixed inset-0 z-30 flex flex-col justify-between select-none overflow-hidden ${
        audioRunning ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'
      }`}
    >
      {/* Dynamic Cinematic Darkness Fade Layer (no backdrop-filter over WebGL) */}
      <div
        className="absolute inset-0 bg-black transition-opacity duration-200 pointer-events-none"
        style={{ opacity: Math.max(0, Math.min(1, fadeBlack)) }}
      />

      {/* Top Widescreen Letterbox Bar + Controls */}
      <div className="relative z-20 flex items-center justify-between px-4 sm:px-8 h-12 sm:h-14 bg-black/95 border-b border-white/10 pointer-events-auto">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/39D1E6E3-4D4E-4DF3-9A9E-2DDC4AD63492_2fd80f2e.png"
            alt="THE APOCALYPSE"
            className="w-7 h-7 rounded object-cover border border-amber-500/40 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] font-bold tracking-[0.22em] text-amber-400 uppercase truncate">
              {snapshot ? snapshot.sceneTitle : 'INITIALIZING 3D WORLD…'}
            </div>
            <div className="text-[10px] text-slate-400 truncate hidden sm:block">
              {snapshot ? snapshot.sceneSubtitle : 'Preparing Outpost Haven & City Core'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!audioRunning ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                gameAudio.unlock();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Enable Sound &amp; Voices</span>
            </button>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141a22] border border-amber-500/25 text-[10px] text-slate-200">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Sound Always On</span>
            </div>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              gameAudio.unlock();
              onSkip();
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#18202b] hover:bg-amber-600 hover:text-[#0B0E11] text-white border border-white/20 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <span>Skip Intro</span>
            <FastForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center Theatrical Title Reveal & Finale Typography */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-6 text-center pointer-events-none">
        {/* Opening Title Reveal: THE APOCALYPSE */}
        {titleOpacity > 0.01 && (
          <div
            className="max-w-4xl mx-auto space-y-4"
            style={{
              opacity: titleOpacity,
              transform: `scale(${0.96 + titleOpacity * 0.04})`,
            }}
          >
            <div className="text-[11px] sm:text-xs font-semibold tracking-[0.42em] uppercase text-amber-400/90">
              A Survival Story
            </div>
            <h1 className="font-display text-5xl sm:text-7xl md:text-8xl font-bold tracking-[0.14em] text-white uppercase drop-shadow-[0_6px_32px_rgba(220,38,38,0.45)]">
              THE APOCALYPSE
            </h1>
            <div className="w-40 sm:w-56 h-[2px] mx-auto bg-gradient-to-r from-transparent via-red-600 to-transparent" />
            <p className="text-xs sm:text-sm font-medium tracking-[0.22em] uppercase text-slate-300">
              Developed and Created by Stanley Sams
            </p>
          </div>
        )}

        {/* Finale Card: THE FIGHT FOR SURVIVAL BEGINS. */}
        {finaleOpacity > 0.01 && (
          <div
            className="max-w-4xl mx-auto space-y-4"
            style={{
              opacity: finaleOpacity,
              transform: `scale(${0.97 + finaleOpacity * 0.03})`,
            }}
          >
            <div className="w-24 h-[2px] mx-auto bg-amber-500" />
            <h2 className="font-display text-3xl sm:text-5xl md:text-6xl font-bold tracking-[0.16em] text-white uppercase drop-shadow-[0_4px_24px_rgba(245,158,11,0.35)]">
              THE FIGHT FOR SURVIVAL BEGINS.
            </h2>
            <p className="text-xs tracking-[0.28em] uppercase text-amber-400/90">
              Outpost Haven — Night One
            </p>
          </div>
        )}

        {/* Brief engine-ready state if snapshot not yet emitted */}
        {!snapshot && (
          <div className="space-y-2">
            <div className="font-display text-3xl font-bold tracking-[0.22em] text-white uppercase">
              THE APOCALYPSE
            </div>
            <div className="text-xs tracking-[0.2em] uppercase text-slate-400">
              Loading 3D City &amp; Survivors…
            </div>
          </div>
        )}
      </div>

      {/* Bottom Letterbox Bar + Synchronized Dialogue Subtitles + Progress Bar */}
      <div className="relative z-20 bg-black/95 border-t border-white/10 px-4 sm:px-8 pt-2.5 pb-3 pointer-events-none">
        {subtitlesEnabled && activeLine && (
          <div className="max-w-2xl mx-auto mb-2.5 px-4 py-2.5 rounded bg-[#0c1118]/95 border border-amber-500/40 text-center">
            <div className="flex items-center justify-center gap-2 mb-0.5">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-xs font-bold tracking-[0.2em] uppercase text-amber-400">
                {activeLine.speakerName}
              </span>
            </div>
            <p className="text-sm sm:text-base font-medium text-white leading-snug">
              “{activeLine.text}”
            </p>
          </div>
        )}

        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
            {snapshot ? `${Math.floor(snapshot.elapsed)}s` : '0s'}
          </span>
          <div className="flex-1 h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
            {snapshot ? `${Math.round(snapshot.duration)}s` : '74s'}
          </span>
        </div>
      </div>
    </div>
  );
};
