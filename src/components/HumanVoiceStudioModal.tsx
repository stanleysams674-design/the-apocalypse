import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import { CHARACTERS } from '../game/data';
import {
  CustomVoiceRecord,
  deleteCustomVoiceRecording,
  getPermanentVoiceAssetUrl,
  listCustomVoiceRecordings,
  OPENING_INTRO_VOICE_LINES,
  resolveCharacterVoiceAudio,
  saveCustomVoiceRecording,
  VoiceLineKey,
} from '../game/voiceStorage';

interface HumanVoiceStudioModalProps {
  initialCharacterId: string;
  onVoiceUpdated: () => void;
  onClose: () => void;
}

export const HumanVoiceStudioModal: React.FC<HumanVoiceStudioModalProps> = ({
  initialCharacterId,
  onVoiceUpdated,
  onClose,
}) => {
  const [slotTab, setSlotTab] = useState<'characters' | 'opening'>('characters');
  const [activeCharId, setActiveCharId] = useState(initialCharacterId);
  const [activeOpeningLineId, setActiveOpeningLineId] = useState(OPENING_INTRO_VOICE_LINES[0].id);
  const [recordings, setRecordings] = useState<Record<string, CustomVoiceRecord>>({});
  const [actorName, setActorName] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playingPreview, setPlayingPreview] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openingLine =
    OPENING_INTRO_VOICE_LINES.find((l) => l.id === activeOpeningLineId) ||
    OPENING_INTRO_VOICE_LINES[0];
  const char =
    slotTab === 'opening'
      ? CHARACTERS.find((c) => c.id === openingLine.characterId) || CHARACTERS[0]
      : CHARACTERS.find((c) => c.id === activeCharId) || CHARACTERS[0];
  const activeLineKey: VoiceLineKey = slotTab === 'opening' ? openingLine.lineKey : 'intro';
  const activeScriptText =
    slotTab === 'opening' ? openingLine.text : char.voiceProfile.introQuote;
  const recordKey = `${char.id}:${activeLineKey}`;
  const existingRec = recordings[recordKey];

  const refreshList = async () => {
    const map = await listCustomVoiceRecordings();
    setRecordings(map);
  };

  useEffect(() => {
    refreshList();
    return () => {
      stopMicRecording(true);
      gameAudio.stopCharacterVoicePreview();
    };
  }, []);

  const stopMicRecording = (discard = false) => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      if (discard) {
        recorderRef.current.onstop = null;
      }
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const startMicRecording = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    gameAudio.stopCharacterVoicePreview();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microphone recording is not available on this device. Upload an MP3/WAV file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 500) {
          await saveCustomVoiceRecording(
            char.id,
            activeLineKey,
            blob,
            actorName.trim() || `${char.name} Custom Voice`
          );
          await refreshList();
          onVoiceUpdated();
          setStatusMsg(`Saved custom voice recording for ${char.name} (${activeLineKey}).`);
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Microphone permission was denied. Allow mic access or upload a recorded audio file.');
    }
  };

  const handleUploadAudio = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name)) {
      setErrorMsg('Please select a valid audio file (.mp3, .wav, .m4a, .ogg, or .webm).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Audio file is over 15 MB. Please compress to MP3 or WAV for fast mobile playback.');
      return;
    }
    await saveCustomVoiceRecording(
      char.id,
      activeLineKey,
      file,
      actorName.trim() || file.name.replace(/\.[^.]+$/, '')
    );
    await refreshList();
    onVoiceUpdated();
    setStatusMsg(`Imported custom voice file "${file.name}" for ${char.name} (${activeLineKey}).`);
  };

  const handleDeleteTake = async () => {
    await deleteCustomVoiceRecording(char.id, activeLineKey);
    await refreshList();
    onVoiceUpdated();
    setStatusMsg(`Restored permanent built-in voice asset for ${char.name} (${activeLineKey}).`);
  };

  const handlePlayActiveVoice = async () => {
    if (playingPreview) {
      gameAudio.stopCharacterVoicePreview();
      setPlayingPreview(false);
      return;
    }
    setPlayingPreview(true);
    const resolved = await resolveCharacterVoiceAudio(char.id, activeLineKey);
    if (resolved.blob) {
      await gameAudio.playVoiceAudioBlob(resolved.blob, undefined, () =>
        setPlayingPreview(false)
      );
    } else {
      setPlayingPreview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/82 pointer-events-auto">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#0c1118] border border-white/15 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#090d13]">
          <div className="flex items-center gap-2.5">
            <Mic className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-xl font-bold text-white uppercase tracking-wide leading-tight">
                Character Voice Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                All 50 synthesized character & cinematic voice assets are built in permanently — optionally record or import custom overrides
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopMicRecording(true);
              gameAudio.stopCharacterVoicePreview();
              onClose();
            }}
            className="p-2 rounded bg-[#161e29] hover:bg-[#222f40] text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Left: Voice Slot Selector (Character Intros + Opening Movie Lines) */}
          <div className="md:col-span-5 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5 mb-2">
              <button
                onClick={() => {
                  stopMicRecording(true);
                  gameAudio.stopCharacterVoicePreview();
                  setPlayingPreview(false);
                  setSlotTab('characters');
                }}
                className={`px-2 py-1.5 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer ${
                  slotTab === 'characters'
                    ? 'bg-amber-500 text-[#090c10]'
                    : 'bg-[#121923] text-slate-300 border border-white/10'
                }`}
              >
                Characters (11)
              </button>
              <button
                onClick={() => {
                  stopMicRecording(true);
                  gameAudio.stopCharacterVoicePreview();
                  setPlayingPreview(false);
                  setSlotTab('opening');
                }}
                className={`px-2 py-1.5 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer ${
                  slotTab === 'opening'
                    ? 'bg-amber-500 text-[#090c10]'
                    : 'bg-[#121923] text-slate-300 border border-white/10'
                }`}
              >
                Opening Movie (6)
              </button>
            </div>

            {slotTab === 'characters'
              ? CHARACTERS.map((c) => {
                  const hasCustom = Boolean(recordings[`${c.id}:intro`]);
                  const active = c.id === char.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => {
                        stopMicRecording(true);
                        gameAudio.stopCharacterVoicePreview();
                        setPlayingPreview(false);
                        setActiveCharId(c.id);
                        setStatusMsg(null);
                        setErrorMsg(null);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded border text-left cursor-pointer ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-[#121923] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{c.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {c.voiceProfile.toneLabel}
                        </div>
                      </div>
                      {hasCustom ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-bold text-emerald-300 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          CUSTOM
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-[9px] font-bold text-sky-300 shrink-0">
                          BUILT-IN
                        </span>
                      )}
                    </button>
                  );
                })
              : OPENING_INTRO_VOICE_LINES.map((line, idx) => {
                  const hasCustom = Boolean(recordings[`${line.characterId}:${line.lineKey}`]);
                  const active = line.id === openingLine.id;
                  return (
                    <button
                      key={line.id}
                      onClick={() => {
                        stopMicRecording(true);
                        gameAudio.stopCharacterVoicePreview();
                        setPlayingPreview(false);
                        setActiveOpeningLineId(line.id);
                        setStatusMsg(null);
                        setErrorMsg(null);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded border text-left cursor-pointer ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-[#121923] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-bold truncate">
                          #{idx + 1} · {line.speakerName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          “{line.text}”
                        </div>
                      </div>
                      {hasCustom ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-bold text-emerald-300 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          CUSTOM
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-[9px] font-bold text-sky-300 shrink-0">
                          BUILT-IN
                        </span>
                      )}
                    </button>
                  );
                })}
          </div>

          {/* Right: Active Character Script, Built-In Preview & Optional Custom Override */}
          <div className="md:col-span-7 flex flex-col gap-3.5">
            <div className="p-3.5 rounded-md bg-[#121923] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-bold text-white uppercase">
                  {char.name} · {slotTab === 'opening' ? 'Opening Movie' : char.title}
                </span>
                <span className="text-[10px] font-mono-nums text-slate-400">
                  {getPermanentVoiceAssetUrl(char.id, activeLineKey)}
                </span>
              </div>

              <div className="p-3 rounded bg-[#0a0f15] border-l-2 border-amber-400">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                  {slotTab === 'opening' ? 'Opening Cinematic Line' : 'Scripted Introduction Line'}
                </div>
                <p className="text-sm font-semibold text-white italic">
                  “{activeScriptText}”
                </p>
              </div>

              <div className="text-xs text-slate-300">
                <span className="text-slate-400 font-semibold">Voice Profile: </span>
                {char.voiceProfile.toneLabel}
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                <span className="text-slate-400 font-semibold">Performance Style: </span>
                {char.voiceProfile.actorDirection}
              </div>
            </div>

            {/* Active Voice Status & Instant Preview */}
            <div
              className={`p-3 rounded-md border flex items-center justify-between gap-3 ${
                existingRec
                  ? 'bg-emerald-950/50 border-emerald-500/40'
                  : 'bg-sky-950/35 border-sky-500/35'
              }`}
            >
              <div className="min-w-0">
                <div
                  className={`flex items-center gap-1.5 text-xs font-bold ${
                    existingRec ? 'text-emerald-300' : 'text-sky-300'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {existingRec
                      ? 'Custom Voice Override Active'
                      : 'Permanent Synthesized Voice Active'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate mt-0.5">
                  {existingRec
                    ? `Custom recording by ${existingRec.actorName} · Synced with 3D lip-sync`
                    : 'Bundled permanent MP3 voice asset (generated neural speech, ready offline)'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={handlePlayActiveVoice}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-[#090c10] text-xs font-bold cursor-pointer"
                >
                  {playingPreview ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{playingPreview ? 'Stop' : 'Play'}</span>
                </button>
                {existingRec && (
                  <button
                    onClick={handleDeleteTake}
                    className="p-1.5 rounded bg-red-900/60 hover:bg-red-800 text-red-200 cursor-pointer"
                    title="Restore permanent built-in voice"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Optional Custom Override Controls */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Optional Custom Voice Label
              </label>
              <input
                type="text"
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                placeholder={`Optional label for custom ${char.name} recording`}
                className="w-full px-3 py-2 rounded bg-[#141c27] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => (isRecording ? stopMicRecording(false) : startMicRecording())}
                className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded font-bold text-xs cursor-pointer ${
                  isRecording
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-[#090c10]'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>STOP RECORDING ({recordSeconds}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>RECORD CUSTOM VOICE</span>
                  </>
                )}
              </button>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#1a2433] hover:bg-[#243247] border border-white/15 text-xs font-bold text-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span>IMPORT AUDIO (.MP3 / .WAV)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadAudio(file);
                  e.target.value = '';
                }}
              />
            </div>

            {statusMsg && (
              <div className="px-3 py-2 rounded bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="px-3 py-2 rounded bg-red-950/60 border border-red-500/40 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
