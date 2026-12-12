import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FastForward,
  HeartHandshake,
  Mic,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Shirt,
  Sliders,
  Square,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import { ACCESSORIES, CHARACTERS, HAIR_STYLES } from '../game/data';
import { getCharacterPortraitDataUrl } from '../game/textures';
import { CharacterCustomization, VoiceSourceType } from '../game/types';
import { listCustomVoiceRecordings, resolveCharacterVoiceAudio } from '../game/voiceStorage';
import { HumanVoiceStudioModal } from './HumanVoiceStudioModal';

interface CharacterSelectProps {
  selectedId: string;
  customizations: Record<string, CharacterCustomization>;
  money: number;
  sfxVolume: number;
  musicVolume: number;
  dialogueVolume: number;
  onUpdateAudioMix: (next: { sfxVolume?: number; musicVolume?: number; dialogueVolume?: number }) => void;
  onSelect: (characterId: string) => void;
  onUpdateCustomization: (characterId: string, next: CharacterCustomization) => void;
  onConfirmDeploy: () => void;
  onBack: () => void;
  onRotateModel: (deltaRad: number) => void;
  onResetModelAngle: () => void;
  onSetCameraFocus: (focus: 'full' | 'closeup' | 'confirm' | 'confirm_squad') => void;
  onReplayIntro: () => void;
  onSkipIntro: () => void;
  onStartConfirmSquadCinematic: () => void;
  onStopConfirmSquadCinematic: () => void;
}

type VoiceLineKey = 'intro' | 'combat' | 'shelter' | 'night';
type SelectPhase = 'intro' | 'inspect' | 'customize' | 'confirm_cinematic';

export const CharacterSelect: React.FC<CharacterSelectProps> = ({
  selectedId,
  customizations,
  money,
  sfxVolume,
  musicVolume,
  dialogueVolume,
  onUpdateAudioMix,
  onSelect,
  onUpdateCustomization,
  onConfirmDeploy,
  onBack,
  onRotateModel,
  onResetModelAngle,
  onSetCameraFocus,
  onReplayIntro,
  onSkipIntro,
  onStartConfirmSquadCinematic,
  onStopConfirmSquadCinematic,
}) => {
  const [phase, setPhase] = useState<SelectPhase>('intro');
  const [dossierTab, setDossierTab] = useState<'overview' | 'relationships' | 'customize'>('overview');
  const [cameraZoom, setCameraZoom] = useState<'full' | 'closeup'>('full');

  // Cinematic timeline & synchronized dialogue subtitle state
  const [introElapsed, setIntroElapsed] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [activeVoiceKey, setActiveVoiceKey] = useState<VoiceLineKey>('intro');
  const [voiceSource, setVoiceSource] = useState<VoiceSourceType>('permanent_synthesized');
  const [voiceSourceLabel, setVoiceSourceLabel] = useState('Synthesized Character Voice');
  const [voiceActorName, setVoiceActorName] = useState<string | undefined>(undefined);
  const [customRecordedIds, setCustomRecordedIds] = useState<Record<string, boolean>>({});

  // Popovers / Modals
  const [dossierOpen, setDossierOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [voiceStudioOpen, setVoiceStudioOpen] = useState(false);
  const [confirmCountdown, setConfirmCountdown] = useState(4.8);

  const carouselRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const playSessionIdRef = useRef(0);
  const introTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const dialogueTriggeredRef = useRef(false);

  const charIndex = Math.max(
    0,
    CHARACTERS.findIndex((c) => c.id === selectedId)
  );
  const char = CHARACTERS[charIndex] || CHARACTERS[0];
  const otherCrew = useMemo(
    () => CHARACTERS.filter((c) => c.id !== char.id),
    [char.id]
  );

  const portraits = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of CHARACTERS) {
      map[c.id] = getCharacterPortraitDataUrl(c);
    }
    return map;
  }, []);

  const custom = customizations[char.id] || {
    outfitIndex: 0,
    hairIndex: Math.max(0, HAIR_STYLES.findIndex((h) => h.id === char.defaultHair)),
    accessoryIndex: Math.max(0, ACCESSORIES.findIndex((a) => a.id === char.defaultAccessory)),
  };

  const refreshCustomVoiceStatus = useCallback(async () => {
    const all = await listCustomVoiceRecordings();
    const map: Record<string, boolean> = {};
    for (const c of CHARACTERS) {
      map[c.id] = Boolean(all[`${c.id}:intro`]);
    }
    setCustomRecordedIds(map);
  }, []);

  useEffect(() => {
    refreshCustomVoiceStatus();
  }, [refreshCustomVoiceStatus]);

  const getVoiceLineText = useCallback(
    (key: VoiceLineKey) => {
      if (key === 'intro') return char.voiceProfile.introQuote;
      if (key === 'combat') return char.dialogue.combat;
      if (key === 'shelter') return char.dialogue.shelter;
      return char.dialogue.night;
    },
    [char]
  );

  const stopVoice = useCallback(() => {
    playSessionIdRef.current++;
    gameAudio.stopCharacterVoicePreview();
    setSpeaking(false);
    setVoiceLoading(false);
    setVoiceProgress(0);
  }, []);

  const triggerAudibleDialogue = useCallback(
    async (key: VoiceLineKey) => {
      const sessionId = ++playSessionIdRef.current;
      setActiveVoiceKey(key);
      setVoiceProgress(0);
      setVoiceLoading(true);
      gameAudio.unlock();

      const resolved = await resolveCharacterVoiceAudio(char.id, key);
      if (playSessionIdRef.current !== sessionId) return;

      setVoiceLoading(false);
      setVoiceSource(resolved.source);
      setVoiceSourceLabel(resolved.label);
      setVoiceActorName(resolved.actorName);
      setSpeaking(true);

      if (resolved.blob) {
        const ok = await gameAudio.playVoiceAudioBlob(
          resolved.blob,
          (p) => {
            if (playSessionIdRef.current === sessionId) setVoiceProgress(p);
          },
          () => {
            if (playSessionIdRef.current === sessionId) {
              setSpeaking(false);
              setVoiceProgress(1);
            }
          }
        );
        if (!ok && playSessionIdRef.current === sessionId) {
          setSpeaking(true);
          gameAudio.playDialogueAudioCue(
            3.2,
            (p) => {
              if (playSessionIdRef.current === sessionId) setVoiceProgress(p);
            },
            () => {
              if (playSessionIdRef.current === sessionId) setSpeaking(false);
            },
            gameAudio.hasPendingVoice()
          );
        }
      } else {
        // Resilient non-robotic fallback cue if browser audio decoding fails
        gameAudio.playDialogueAudioCue(
          3.4,
          (p) => {
            if (playSessionIdRef.current === sessionId) setVoiceProgress(p);
          },
          () => {
            if (playSessionIdRef.current === sessionId) setSpeaking(false);
          }
        );
      }
    },
    [char.id]
  );

  // Start the full 10-15s character introduction cinematic (audio theme, ambience, 3D camera, synced dialogue)
  const startCharacterIntroSequence = useCallback(() => {
    if (introTimerRef.current) window.clearInterval(introTimerRef.current);
    stopVoice();
    dialogueTriggeredRef.current = false;
    setPhase('intro');
    setCameraZoom('full');
    setIntroElapsed(0);
    setActiveVoiceKey('intro');

    gameAudio.unlock();
    gameAudio.playCinematicTransition();
    gameAudio.startCharacterTheme(char.cinematic.musicMood);
    gameAudio.startCinematicAmbience(char.cinematic.ambientCues);
    onReplayIntro();

    const startedAt = performance.now();
    const totalSec = char.cinematic.durationSec;
    const speakAt = char.cinematic.dialogueStartSec;

    introTimerRef.current = window.setInterval(() => {
      const elapsed = (performance.now() - startedAt) / 1000;
      setIntroElapsed(Math.min(totalSec, elapsed));

      if (!dialogueTriggeredRef.current && elapsed >= speakAt) {
        dialogueTriggeredRef.current = true;
        triggerAudibleDialogue('intro');
      }

      if (elapsed >= totalSec) {
        if (introTimerRef.current) {
          window.clearInterval(introTimerRef.current);
          introTimerRef.current = null;
        }
        setPhase('inspect');
      }
    }, 60);
  }, [char, onReplayIntro, stopVoice, triggerAudibleDialogue]);

  // Auto-start cinematic introduction whenever selected character changes
  useEffect(() => {
    carouselRefs.current[char.id]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
    startCharacterIntroSequence();
    return () => {
      if (introTimerRef.current) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, [char.id, startCharacterIntroSequence]);

  // Cleanup all cinematic audio & timers on unmount
  useEffect(() => {
    return () => {
      if (introTimerRef.current) window.clearInterval(introTimerRef.current);
      if (confirmTimerRef.current) window.clearInterval(confirmTimerRef.current);
      gameAudio.stopCharacterVoicePreview();
      gameAudio.stopCharacterTheme();
      gameAudio.stopCinematicAmbience();
    };
  }, []);

  // Sync camera focus when inspecting or customizing
  useEffect(() => {
    if (phase === 'inspect' || phase === 'customize') {
      onSetCameraFocus(cameraZoom);
    }
  }, [phase, cameraZoom, onSetCameraFocus]);

  const handleSkipIntro = useCallback(() => {
    if (introTimerRef.current) {
      window.clearInterval(introTimerRef.current);
      introTimerRef.current = null;
    }
    stopVoice();
    onSkipIntro();
    setIntroElapsed(char.cinematic.durationSec);
    setPhase('inspect');
  }, [char.cinematic.durationSec, onSkipIntro, stopVoice]);

  const handlePrevCharacter = useCallback(() => {
    if (phase === 'confirm_cinematic') return;
    const prevIdx = (charIndex - 1 + CHARACTERS.length) % CHARACTERS.length;
    onSelect(CHARACTERS[prevIdx].id);
  }, [charIndex, onSelect, phase]);

  const handleNextCharacter = useCallback(() => {
    if (phase === 'confirm_cinematic') return;
    const nextIdx = (charIndex + 1) % CHARACTERS.length;
    onSelect(CHARACTERS[nextIdx].id);
  }, [charIndex, onSelect, phase]);

  // Keyboard navigation across all 11 survivors (Left/Right arrows, Space/Esc to skip intro)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (voiceStudioOpen || phase === 'confirm_cinematic') return;
      if (e.key === 'ArrowLeft') {
        handlePrevCharacter();
      } else if (e.key === 'ArrowRight') {
        handleNextCharacter();
      } else if (e.key === 'Escape' && phase === 'intro') {
        handleSkipIntro();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleNextCharacter, handlePrevCharacter, handleSkipIntro, phase, voiceStudioOpen]);

  // Step 3: Selection Confirmation Cinematic showing chosen character + all 10 AI crew standing together!
  const handleSelectCharacterConfirm = () => {
    if (introTimerRef.current) {
      window.clearInterval(introTimerRef.current);
      introTimerRef.current = null;
    }
    stopVoice();
    setMixerOpen(false);
    setPhase('confirm_cinematic');
    setConfirmCountdown(4.8);
    onStartConfirmSquadCinematic();
    gameAudio.stopCinematicAmbience();
    gameAudio.playConfirmSquadTheme();

    const startMs = performance.now();
    confirmTimerRef.current = window.setInterval(() => {
      const rem = Math.max(0, 4.8 - (performance.now() - startMs) / 1000);
      setConfirmCountdown(rem);
      if (rem <= 0) {
        if (confirmTimerRef.current) {
          window.clearInterval(confirmTimerRef.current);
          confirmTimerRef.current = null;
        }
        gameAudio.stopCharacterTheme();
        onStopConfirmSquadCinematic();
        onConfirmDeploy();
      }
    }, 60);
  };

  const handleFinishConfirmNow = () => {
    if (confirmTimerRef.current) {
      window.clearInterval(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    gameAudio.stopCharacterTheme();
    onStopConfirmSquadCinematic();
    onConfirmDeploy();
  };

  const handleCancelConfirm = () => {
    if (confirmTimerRef.current) {
      window.clearInterval(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    onStopConfirmSquadCinematic();
    gameAudio.startCharacterTheme(char.cinematic.musicMood);
    setPhase('inspect');
  };

  const introProgressPct = Math.min(
    100,
    Math.round((introElapsed / Math.max(1, char.cinematic.durationSec)) * 100)
  );
  const isCustomVoiceActive = voiceSource === 'custom_recording';
  const charHasCustomVoice = Boolean(customRecordedIds[char.id]) || isCustomVoiceActive;

  // Determine active synchronized subtitle highlight beat
  const currentSubtitleLine = getVoiceLineText(activeVoiceKey);
  const subtitleBeats = activeVoiceKey === 'intro' ? char.cinematic.subtitleBeats : [];

  // =========================================================================
  // PHASE 3: SELECTION CONFIRMATION CINEMATIC (11-SURVIVOR 3D LINEUP)
  // =========================================================================
  if (phase === 'confirm_cinematic') {
    return (
      <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none select-none">
        {/* Top Cinematic Letterbox Bar */}
        <div className="w-full h-14 sm:h-16 bg-[#06080c]/95 border-b border-white/10 px-5 flex items-center justify-between pointer-events-auto">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-amber-400">
            <Users className="w-4 h-4" />
            <span>THE APOCALYPSE · SURVIVAL CREW ASSEMBLED</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCancelConfirm}
              className="px-3 py-1.5 rounded bg-[#141c27] hover:bg-[#1e2a3b] border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Change Character
            </button>
            <button
              onClick={handleFinishConfirmNow}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[#090c10] text-xs font-bold cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>START MISSION ({Math.ceil(confirmCountdown)}s)</span>
            </button>
          </div>
        </div>

        {/* Center Open 3D Stage showing Chosen Hero + All 10 AI Crew */}
        <div className="flex-1" />

        {/* Bottom Cinematic Banner */}
        <div className="w-full bg-[#06080c]/95 border-t border-white/10 px-6 py-5 pointer-events-auto">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.26em] text-emerald-400">
                Character Confirmed & Saved · Opening Story Mission Ready
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold uppercase text-white leading-tight mt-1">
                {char.name} — {char.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Standing with {otherCrew.map((m) => m.name).join(', ')} — all 10 survivors now join you in the open world as autonomous AI crew members.
              </p>
            </div>
            <button
              onClick={handleFinishConfirmNow}
              className="shrink-0 flex items-center gap-2 px-6 py-3 rounded-md bg-amber-500 hover:bg-amber-400 text-[#090c10] font-bold text-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>ENTER THE APOCALYPSE</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none select-none">
      {/* Subtle top-only scrim solely for header legibility; keeps the 3D character completely clear */}
      <div
        className="fixed inset-x-0 top-0 h-24 pointer-events-none -z-10"
        style={{
          background: 'linear-gradient(180deg, rgba(6,9,13,0.72) 0%, rgba(6,9,13,0) 100%)',
        }}
      />

      {/* TOP BAR */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-2.5 pointer-events-auto">
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              stopVoice();
              gameAudio.stopCharacterTheme();
              gameAudio.stopCinematicAmbience();
              onBack();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0e131a]/88 hover:bg-[#19222e] text-slate-200 border border-white/15 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          {/* Audio Mixer Toggle (Music / Dialogue / SFX separate sliders) */}
          <div className="relative">
            <button
              onClick={() => setMixerOpen((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                mixerOpen
                  ? 'bg-amber-500 text-[#090c10] border-amber-300'
                  : 'bg-[#0e131a]/88 hover:bg-[#19222e] text-slate-200 border-white/15'
              }`}
              title="Audio Mixer (Music, Dialogue, SFX)"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Audio Mix</span>
            </button>

            {mixerOpen && (
              <div className="absolute left-0 top-11 w-64 bg-[#0b1017] border border-white/20 rounded-lg p-3.5 shadow-2xl space-y-3 z-40">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Cinematic Audio Mix
                  </span>
                  <span className="text-[10px] text-emerald-400">Auto-Ducking On</span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Dialogue & Voices</span>
                    <span className="font-mono tabular-nums text-white">{Math.round(Math.max(0.55, dialogueVolume) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.55}
                    max={1}
                    step={0.05}
                    value={Math.max(0.55, dialogueVolume)}
                    onChange={(e) => onUpdateAudioMix({ dialogueVolume: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Cinematic Music</span>
                    <span className="font-mono tabular-nums text-white">{Math.round(Math.max(0.2, musicVolume) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={Math.max(0.2, musicVolume)}
                    onChange={(e) => onUpdateAudioMix({ musicVolume: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Sound Effects & Ambience</span>
                    <span className="font-mono tabular-nums text-white">{Math.round(Math.max(0.25, sfxVolume) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={Math.max(0.25, sfxVolume)}
                    onChange={(e) => onUpdateAudioMix({ sfxVolume: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => {
              stopVoice();
              setVoiceStudioOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer bg-[#0e131a]/88 hover:bg-[#19222e] text-slate-200 border-white/15"
          >
            <Mic className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden md:inline">Voice Studio</span>
          </button>
        </div>

        {/* Top-Right Primary Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {phase === 'intro' ? (
            <button
              onClick={handleSkipIntro}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#151d28]/90 hover:bg-[#1f2c3d] text-white border border-white/20 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 text-amber-400" />
              <span>Skip Intro</span>
            </button>
          ) : (
            <button
              onClick={startCharacterIntroSequence}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-[#151d28]/90 hover:bg-[#1f2c3d] text-amber-300 border border-amber-400/35 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Replay Intro</span>
            </button>
          )}

          <button
            onClick={() => {
              if (phase === 'intro') handleSkipIntro();
              setDossierOpen((v) => !v);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              dossierOpen && phase !== 'intro'
                ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                : 'bg-[#0e131a]/88 hover:bg-[#19222e] text-slate-200 border-white/15'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{dossierOpen && phase !== 'intro' ? 'Hide Details' : 'Details & Look'}</span>
          </button>

          <button
            onClick={handleSelectCharacterConfirm}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-[#090c10] font-bold rounded-md text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Select Character</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* OPEN 3D CHARACTER STAGE WITH SMALL ABILITIES TEXT DIRECTLY ABOVE      */}
      {/* ===================================================================== */}
      <div className="flex-1 flex flex-col justify-between px-3 sm:px-5 pb-1.5 relative min-h-0">
        {/* Ultra-Compact Small Info & Ability Strip Above Character (keeps 100% of 3D hero unobstructed) */}
        <div className="mx-auto max-w-md text-center px-3 py-1 rounded-md bg-[#070a0f]/75 border border-white/10">
          <div className="flex flex-wrap items-baseline justify-center gap-x-1.5">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-wide text-white leading-none">
              {char.name}
            </h1>
            <span className="text-[11px] font-semibold text-amber-400">{char.title}</span>
            <span className="text-[10px] text-slate-400 tabular-nums">
              · {char.role} ({charIndex + 1}/{CHARACTERS.length})
            </span>
          </div>

          <p className="text-[11px] text-slate-200 mt-0.5 leading-tight line-clamp-2">
            <span className="font-semibold text-amber-400">{char.abilityName}:</span>{' '}
            {char.abilityDesc}
          </p>

          <div className="text-[10px] text-slate-400 mt-0.5 leading-none tabular-nums">
            HP {char.stats.health} · Combat {char.stats.combat} · Spd {Math.round(char.stats.speed * 10)} · {char.strengths[0]}
          </div>
        </div>

        {/* Left / Right Character Navigation Arrows */}
        <button
          onClick={handlePrevCharacter}
          aria-label="Previous Character"
          className="pointer-events-auto absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-10 h-12 rounded-md bg-[#0a0f15]/78 hover:bg-[#192330] border border-white/15 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button
          onClick={handleNextCharacter}
          aria-label="Next Character"
          className={`pointer-events-auto absolute top-1/2 -translate-y-1/2 w-10 h-12 rounded-md bg-[#0a0f15]/78 hover:bg-[#192330] border border-white/15 text-white flex items-center justify-center cursor-pointer ${
            phase !== 'intro' && dossierOpen ? 'right-3 lg:right-[368px]' : 'right-3 sm:right-5'
          }`}
        >
          <ChevronRight className="w-6 h-6" />
        </button>

        {/* Bottom Floating Row: Compact Subtitles + Slim Camera / Voice Controls */}
        <div className="flex flex-col items-center gap-1.5 mt-auto">
          {/* Synchronised Spoken Dialogue Subtitles (Intro or Live Speak) */}
          {(speaking ||
            voiceLoading ||
            (phase === 'intro' && introElapsed >= char.cinematic.dialogueStartSec - 0.2)) && (
            <div className="w-full max-w-lg bg-[#070a0f]/82 border border-white/12 rounded-md px-3 py-1.5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-slate-300 mb-0.5">
                <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
                  <Volume2 className="w-3 h-3" />
                  <span>{char.name}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className={isCustomVoiceActive ? 'text-emerald-300' : 'text-slate-400'}>
                  {isCustomVoiceActive && voiceActorName
                    ? `Custom Voice · ${voiceActorName}`
                    : voiceSourceLabel}
                </span>
              </div>

              <p className="text-xs sm:text-sm font-medium text-white leading-snug">
                {phase === 'intro' && subtitleBeats.length > 0 ? (
                  <>
                    “
                    {subtitleBeats.map((beat, idx) => {
                      const reached = voiceProgress >= beat.startRatio || !speaking;
                      return (
                        <span
                          key={idx}
                          className={`transition-colors duration-200 ${
                            reached ? 'text-white' : 'text-slate-500'
                          }`}
                        >
                          {idx > 0 ? ' ' : ''}
                          {beat.text}
                        </span>
                      );
                    })}
                    ”
                  </>
                ) : (
                  `“${currentSubtitleLine}”`
                )}
              </p>
            </div>
          )}

          {phase === 'intro' ? (
            <div className="w-full max-w-sm flex items-center gap-2.5 text-[10px] font-mono tabular-nums text-slate-300">
              <span>{introElapsed.toFixed(1)}s</span>
              <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-[width] duration-75"
                  style={{ width: `${introProgressPct}%` }}
                />
              </div>
              <span>{char.cinematic.durationSec.toFixed(0)}s</span>
            </div>
          ) : (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
              <button
                onClick={() => onRotateModel(-0.55)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0d1219]/82 hover:bg-[#192330] border border-white/15 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rotate L</span>
              </button>
              <button
                onClick={onResetModelAngle}
                className="px-2.5 py-1.5 rounded bg-[#0d1219]/82 hover:bg-[#192330] border border-white/15 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Front
              </button>
              <button
                onClick={() => onRotateModel(0.55)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0d1219]/82 hover:bg-[#192330] border border-white/15 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rotate R</span>
              </button>
              <button
                onClick={() => setCameraZoom((z) => (z === 'full' ? 'closeup' : 'full'))}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  cameraZoom === 'closeup'
                    ? 'bg-amber-500 text-[#090c10] border-amber-300'
                    : 'bg-[#0d1219]/82 hover:bg-[#192330] text-slate-200 border-white/15'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{cameraZoom === 'closeup' ? 'Full Body' : 'Close-Up'}</span>
              </button>
              <button
                onClick={() => (speaking ? stopVoice() : triggerAudibleDialogue(activeVoiceKey))}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  speaking
                    ? 'bg-red-600 text-white border-red-400'
                    : 'bg-[#0d1219]/82 hover:bg-[#192330] text-amber-300 border-amber-500/40'
                }`}
              >
                {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{voiceLoading ? 'Loading…' : speaking ? 'Stop Voice' : 'Hear Voice'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Optional Collapsible Right Drawer: Full Dossier, Relationships & Appearance Customizer */}
        {phase !== 'intro' && dossierOpen && (
          <div className="pointer-events-auto absolute right-3 sm:right-5 top-2 bottom-2 w-[310px] sm:w-[340px] bg-[#0b1017]/94 border border-white/15 rounded-lg p-3.5 overflow-y-auto flex flex-col gap-3 z-20">
            {/* Portrait & Tabs */}
            <div className="flex items-center gap-3 pb-2.5 border-b border-white/10">
              <div className="w-12 h-12 rounded-md overflow-hidden border border-amber-400/60 bg-[#141a22] shrink-0">
                <img
                  src={portraits[char.id]}
                  alt={char.name}
                  className="w-full h-full object-cover"
                  draggable={false}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-white leading-none truncate">
                    {char.name}
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-[11px] text-amber-400">${money}</span>
                    <button
                      onClick={() => setDossierOpen(false)}
                      aria-label="Hide Details"
                      className="p-1 text-slate-400 hover:text-white rounded bg-[#141b24] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                  {char.title} · {char.role}
                </p>
                <div className="flex gap-1 mt-2">
                  {(
                    [
                      { id: 'overview', label: 'Dossier' },
                      { id: 'relationships', label: 'Crew' },
                      { id: 'customize', label: 'Look' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setDossierTab(t.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        dossierTab === t.id
                          ? 'bg-amber-500 text-[#090c10]'
                          : 'bg-[#161e28] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Audible Dialogue Bar with Honest Human vs Temporary Placeholder Indicator */}
            <div className="p-2.5 rounded-md bg-[#121923] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 truncate">
                    <Volume2 className={`w-3.5 h-3.5 shrink-0 ${speaking ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span className="truncate">{char.voiceProfile.toneLabel}</span>
                  </div>
                  <div
                    className={`text-[9px] font-semibold uppercase tracking-wider mt-0.5 ${
                      charHasCustomVoice ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {charHasCustomVoice
                      ? 'Custom Voice Override Active'
                      : 'Permanent Synthesized Voice Built-In'}
                  </div>
                </div>
                <button
                  onClick={() => (speaking ? stopVoice() : triggerAudibleDialogue(activeVoiceKey))}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer shrink-0 ${
                    speaking
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 text-[#090c10]'
                  }`}
                >
                  {speaking ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{voiceLoading ? '...' : speaking ? 'Stop' : 'Speak'}</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { key: 'intro', label: 'Intro' },
                    { key: 'combat', label: 'Combat' },
                    { key: 'shelter', label: 'Shelter' },
                    { key: 'night', label: 'Night' },
                  ] as { key: VoiceLineKey; label: string }[]
                ).map((item) => (
                  <button
                    key={item.key}
                    onClick={() => triggerAudibleDialogue(item.key)}
                    className={`py-1 rounded text-[10px] font-semibold cursor-pointer border ${
                      activeVoiceKey === item.key
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                        : 'bg-[#18212d] border-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {dossierTab === 'overview' && (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Biography & Personal Story
                  </div>
                  <p className="text-slate-200 leading-relaxed">{char.storyBackground}</p>
                </div>

                <div className="p-2.5 bg-[#131b25] rounded-md border border-amber-500/25">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Special Ability (Q): {char.abilityName}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                    {char.abilityDesc}
                  </p>
                </div>

                <div className="space-y-1 p-2.5 rounded-md bg-[#111720] border border-white/10">
                  <div>
                    <span className="text-emerald-400 font-bold uppercase text-[10px] tracking-wider">
                      Strengths:{' '}
                    </span>
                    <span className="text-slate-200">{char.strengths.join(' · ')}</span>
                  </div>
                  <div>
                    <span className="text-red-400 font-bold uppercase text-[10px] tracking-wider">
                      Weakness:{' '}
                    </span>
                    <span className="text-slate-300">{char.weakness}</span>
                  </div>
                </div>

                {/* Stats */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Character Statistics
                  </div>
                  {[
                    { label: 'Health', val: char.stats.health, max: 165, bar: 'bg-emerald-500' },
                    { label: 'Stamina', val: char.stats.stamina, max: 155, bar: 'bg-amber-400' },
                    { label: 'Speed', val: Math.round(char.stats.speed * 10), max: 100, bar: 'bg-sky-400' },
                    { label: 'Combat', val: char.stats.combat, max: 100, bar: 'bg-red-500' },
                    { label: 'Tech & Craft', val: char.stats.tech, max: 100, bar: 'bg-teal-400' },
                    { label: 'Scavenging', val: char.stats.scavenging, max: 100, bar: 'bg-amber-500' },
                  ].map((s) => (
                    <div key={s.label}>
                      <div className="flex justify-between text-[11px] mb-0.5">
                        <span className="text-slate-300">{s.label}</span>
                        <span className="font-mono tabular-nums text-white font-semibold">{s.val}</span>
                      </div>
                      <div className="h-1.5 bg-[#1a222e] rounded-sm overflow-hidden">
                        <div
                          className={`h-full ${s.bar}`}
                          style={{ width: `${Math.min(100, (s.val / s.max) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dossierTab === 'relationships' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <HeartHandshake className="w-3.5 h-3.5 text-amber-400" />
                  <span>Survivor Relationships (Click to Watch Intro)</span>
                </div>
                {char.relationships.map((rel) => (
                  <button
                    key={rel.targetId}
                    onClick={() => onSelect(rel.targetId)}
                    className="w-full text-left flex items-start gap-2.5 p-2.5 rounded-md bg-[#121923] hover:bg-[#1a2433] border border-white/10 hover:border-amber-400/50 cursor-pointer"
                  >
                    <img
                      src={portraits[rel.targetId]}
                      alt={rel.targetName}
                      className="w-10 h-10 rounded object-cover border border-white/25 shrink-0"
                      draggable={false}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{rel.targetName}</span>
                        <span className="text-[10px] font-semibold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                          {rel.relation}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 leading-snug">{rel.note}</p>
                    </div>
                  </button>
                ))}
                <div className="p-2.5 rounded-md bg-[#0f161f] border border-white/10 text-[11px] text-slate-400">
                  Relationships dynamically shape in-game crew conversations, shelter exchanges, and story missions.
                </div>
              </div>
            )}

            {dossierTab === 'customize' && (
              <div className="space-y-3.5 text-xs">
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-200 mb-1.5">
                    <Shirt className="w-3.5 h-3.5 text-amber-400" />
                    <span>Clothing & Outfit</span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {char.outfitPresets.map((preset, idx) => (
                      <button
                        key={preset.name}
                        onClick={() => {
                          setCameraZoom('full');
                          onUpdateCustomization(char.id, { ...custom, outfitIndex: idx });
                        }}
                        className={`flex items-center justify-between px-3 py-2 rounded cursor-pointer border ${
                          custom.outfitIndex === idx
                            ? 'bg-amber-500/20 border-amber-400 text-white font-semibold'
                            : 'bg-[#131b25] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-white/30"
                            style={{ backgroundColor: preset.torso }}
                          />
                          <span>{preset.name}</span>
                        </div>
                        {custom.outfitIndex === idx && <Check className="w-3.5 h-3.5 text-amber-400" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-200 mb-1.5">
                    <Scissors className="w-3.5 h-3.5 text-amber-400" />
                    <span>Hairstyle</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HAIR_STYLES.map((h, idx) => (
                      <button
                        key={h.id}
                        onClick={() => {
                          setCameraZoom('closeup');
                          onUpdateCustomization(char.id, { ...custom, hairIndex: idx });
                        }}
                        className={`px-2.5 py-1.5 rounded text-left truncate cursor-pointer border ${
                          custom.hairIndex === idx
                            ? 'bg-amber-500/20 border-amber-400 text-white font-semibold'
                            : 'bg-[#131b25] border-white/10 text-slate-300'
                        }`}
                      >
                        {h.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-200 mb-1.5">Accessory & Gear</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ACCESSORIES.map((acc, idx) => (
                      <button
                        key={acc.id}
                        onClick={() => {
                          setCameraZoom('closeup');
                          onUpdateCustomization(char.id, { ...custom, accessoryIndex: idx });
                        }}
                        className={`px-2.5 py-1.5 rounded text-left truncate cursor-pointer border ${
                          custom.accessoryIndex === idx
                            ? 'bg-amber-500/20 border-amber-400 text-white font-semibold'
                            : 'bg-[#131b25] border-white/10 text-slate-300'
                        }`}
                      >
                        {acc.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM 11-CHARACTER CAROUSEL + PREVIOUS / NEXT NAVIGATION */}
      <div className="pointer-events-auto bg-[#070a0f]/94 border-t border-white/12 px-3 sm:px-4 py-1.5 flex items-center gap-1.5">
        <button
          onClick={handlePrevCharacter}
          className="shrink-0 flex items-center gap-1 px-2 h-10 rounded-md bg-[#141c27] hover:bg-[#1e2a3a] border border-white/12 text-[11px] font-semibold text-slate-200 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden md:inline">PREV</span>
        </button>

        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto py-0.5">
          {CHARACTERS.map((c) => {
            const active = c.id === char.id;
            const hasCustom = Boolean(customRecordedIds[c.id]);
            return (
              <button
                key={c.id}
                ref={(el) => {
                  carouselRefs.current[c.id] = el;
                }}
                onClick={() => onSelect(c.id)}
                className={`shrink-0 flex items-center gap-2 px-2 py-1 rounded-md text-left transition-colors cursor-pointer border min-w-[126px] ${
                  active
                    ? 'bg-amber-500 text-[#090c10] border-amber-300'
                    : 'bg-[#131a24] text-slate-200 border-white/10 hover:border-white/30'
                }`}
              >
                <div className="relative shrink-0">
                  <img
                    src={portraits[c.id]}
                    alt={c.name}
                    className={`w-7 h-7 rounded object-cover border ${
                      active ? 'border-[#090c10]/40' : 'border-white/20'
                    }`}
                    draggable={false}
                  />
                  {hasCustom && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0b1017]"
                      title="Custom Voice Override Active"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xs font-bold leading-none truncate">
                    {c.name}
                  </div>
                  <div
                    className={`text-[9px] truncate mt-0.5 ${
                      active ? 'text-[#090c10]/80 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {c.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          onClick={handleNextCharacter}
          className="shrink-0 flex items-center gap-1 px-2.5 h-10 rounded-md bg-[#141c27] hover:bg-[#1e2a3a] border border-white/12 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <span className="hidden md:inline">NEXT</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* OPTIONAL CUSTOM VOICE STUDIO MODAL */}
      {voiceStudioOpen && (
        <HumanVoiceStudioModal
          initialCharacterId={char.id}
          onVoiceUpdated={refreshCustomVoiceStatus}
          onClose={() => setVoiceStudioOpen(false)}
        />
      )}
    </div>
  );
};
