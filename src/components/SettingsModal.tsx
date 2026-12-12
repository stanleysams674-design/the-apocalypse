import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  CloudRain,
  Film,
  Gamepad2,
  Keyboard,
  Maximize,
  Mic,
  MonitorSmartphone,
  RotateCcw,
  Settings,
  Sliders,
  Smartphone,
  Subtitles,
  Sun,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_KEY_BINDINGS, DEFAULT_MOBILE_LAYOUT } from '../game/data';
import {
  DrivingControlMode,
  GameSettings,
  GraphicsQuality,
  KeyBindings,
  LanguageCode,
} from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  inGame: boolean;
  onUpdate: (next: GameSettings) => void;
  onImportPlayerGlb: (file: File) => void;
  onOpenMobileLayoutEditor: () => void;
  onPlayIntroAgain: () => void;
  onOpenVoiceStudio: () => void;
  onReturnToMenu: () => void;
  onClose: () => void;
}

type SettingsTab = 'general' | 'controls' | 'keybinds' | 'mobile' | 'world';

const KEY_LABELS: { key: keyof KeyBindings; label: string }[] = [
  { key: 'forward', label: 'Move Forward / Accelerate' },
  { key: 'backward', label: 'Move Backward / Brake & Reverse' },
  { key: 'left', label: 'Strafe Left / Steer Left' },
  { key: 'right', label: 'Strafe Right / Steer Right' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'jump', label: 'Jump' },
  { key: 'crouch', label: 'Crouch (Toggle)' },
  { key: 'interact', label: 'Interact / Loot / Enter Vehicle' },
  { key: 'reload', label: 'Reload Weapon' },
  { key: 'weaponWheel', label: 'Open Weapon Wheel' },
  { key: 'switchWeapon', label: 'Quick Switch Weapon' },
  { key: 'grenade', label: 'Throw Frag Grenade' },
  { key: 'ability', label: 'Character Special Ability' },
  { key: 'camera', label: 'Switch Camera (3P/1P or Ext/Int)' },
  { key: 'flashlight', label: 'Toggle Tactical Flashlight' },
  { key: 'handbrake', label: 'Vehicle Handbrake / Drift' },
];

function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'Space') return 'SPACE';
  return code.toUpperCase();
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  inGame,
  onUpdate,
  onImportPlayerGlb,
  onOpenMobileLayoutEditor,
  onPlayIntroAgain,
  onOpenVoiceStudio,
  onReturnToMenu,
  onClose,
}) => {
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<SettingsTab>('general');
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);

  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKey(null);
        return;
      }
      onUpdate({
        ...settings,
        keyBindings: {
          ...settings.keyBindings,
          [listeningKey]: e.code,
        },
      });
      setListeningKey(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningKey, settings, onUpdate]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/78">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#0e1318] border border-white/15 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">Game Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-[#171e26] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 px-6 pt-3 border-b border-white/10 bg-[#0b1015] overflow-x-auto">
          {(
            [
              { id: 'general', label: 'General & Audio', icon: Volume2 },
              { id: 'controls', label: 'Controls & Driving', icon: Car },
              { id: 'keybinds', label: 'PC Key Bindings', icon: Keyboard },
              { id: 'mobile', label: 'Mobile HUD', icon: Smartphone },
              { id: 'world', label: 'World & Weather', icon: Sun },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setListeningKey(null);
                  setTab(t.id);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
                  tab === t.id
                    ? 'border-amber-500 text-amber-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm flex-1">
          {/* TAB 1: GENERAL & AUDIO */}
          {tab === 'general' && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-white">Graphics Quality</div>
                  <div className="text-xs text-slate-400">
                    Adjust shadow maps and resolution scaling
                  </div>
                </div>
                <div className="flex gap-1 bg-[#141a22] p-1 rounded border border-white/10">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      onClick={() => onUpdate({ ...settings, graphics: q })}
                      className={`px-3 py-1 rounded text-xs font-semibold capitalize cursor-pointer ${
                        settings.graphics === q
                          ? 'bg-amber-600 text-[#0B0E11]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                    <Volume2 className="w-3.5 h-3.5" /> Audio Mix
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                    Sound Always Enabled
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Sound Effects & Weapons Volume</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={Math.max(0.25, settings.sfxVolume)}
                      onChange={(e) => onUpdate({ ...settings, sfxVolume: Number(e.target.value) })}
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {Math.round(Math.max(0.25, settings.sfxVolume) * 100)}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Dialogue & Character Voices</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.55}
                      max={1}
                      step={0.05}
                      value={Math.max(0.55, settings.dialogueVolume)}
                      onChange={(e) =>
                        onUpdate({ ...settings, dialogueVolume: Number(e.target.value) })
                      }
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {Math.round(Math.max(0.55, settings.dialogueVolume) * 100)}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Music & Atmospheric Ambience</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={Math.max(0.2, settings.musicVolume)}
                      onChange={(e) =>
                        onUpdate({ ...settings, musicVolume: Number(e.target.value) })
                      }
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {Math.round(Math.max(0.2, settings.musicVolume) * 100)}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <span className="text-slate-300 text-xs">Language</span>
                <div className="flex gap-1 bg-[#141a22] p-1 rounded border border-white/10">
                  {(
                    [
                      { code: 'en', label: 'English' },
                      { code: 'es', label: 'Español' },
                      { code: 'fr', label: 'Français' },
                      { code: 'pt', label: 'Português' },
                    ] as { code: LanguageCode; label: string }[]
                  ).map((l) => (
                    <button
                      key={l.code}
                      onClick={() => onUpdate({ ...settings, language: l.code })}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                        settings.language === l.code
                          ? 'bg-amber-600 text-[#0B0E11] font-bold'
                          : 'text-slate-300'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Accessibility: Cinematic & Dialogue Subtitles */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div className="flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-white">Cinematic & Dialogue Subtitles</div>
                    <div className="text-[11px] text-slate-400">
                      Show synchronized spoken subtitles during the opening movie and gameplay
                    </div>
                  </div>
                </div>
                <button
                  onClick={() =>
                    onUpdate({ ...settings, subtitlesEnabled: !settings.subtitlesEnabled })
                  }
                  className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    settings.subtitlesEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#1a222b] text-slate-400'
                  }`}
                >
                  {settings.subtitlesEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Cinematic Opening Movie Replay & Voice Studio */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Cinematic Introduction & Character Voices
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={onPlayIntroAgain}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    <Film className="w-4 h-4" />
                    <span>PLAY INTRO AGAIN</span>
                  </button>
                  <button
                    onClick={onOpenVoiceStudio}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded bg-[#161f2b] hover:bg-[#1f2c3d] border border-white/15 text-slate-100 font-semibold text-xs cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-amber-400" />
                    <span>Character Voice Studio</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Replay the full 3D opening movie anytime, or preview all 50 permanent built-in voice assets and optionally record custom voice overrides.
                </p>
              </div>

              {/* Custom Rigged 3D Survivor Model Importer */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                <div>
                  <div className="font-semibold text-white text-xs">
                    Custom Rigged 3D Survivor Model (.glb)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Load a sculpted Blender, Mixamo, or MetaHuman .glb character with idle/walk/run animations
                  </div>
                </div>
                <input
                  ref={glbInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportPlayerGlb(file);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => glbInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#171e26] hover:bg-[#222c38] border border-white/15 text-amber-300 text-xs font-semibold rounded cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import .GLB
                </button>
              </div>

              <div className="p-3 bg-[#141a22] border border-white/10 rounded-md flex items-start gap-2.5 text-[11px] text-slate-400">
                <MonitorSmartphone className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Cross-Platform Ready: Runs natively on Windows PC, Android, and iOS with mouse/keyboard, touchscreen, tilt gyroscope, and plug-and-play Xbox/PlayStation controllers.
                </span>
              </div>
            </>
          )}

          {/* TAB 2: CONTROLS & DRIVING */}
          {tab === 'controls' && (
            <>
              <div className="space-y-3">
                <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                  Camera & Sensitivity
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Look Camera Sensitivity</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.1}
                      value={settings.sensitivity}
                      onChange={(e) =>
                        onUpdate({ ...settings, sensitivity: Number(e.target.value) })
                      }
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {settings.sensitivity.toFixed(1)}x
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Aiming (ADS) Sensitivity</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.2}
                      max={1.4}
                      step={0.05}
                      value={settings.aimSensitivity}
                      onChange={(e) =>
                        onUpdate({ ...settings, aimSensitivity: Number(e.target.value) })
                      }
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {settings.aimSensitivity.toFixed(2)}x
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Tilt Steering Sensitivity</span>
                  <div className="flex items-center gap-2 w-48">
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={settings.tiltSensitivity}
                      onChange={(e) =>
                        onUpdate({ ...settings, tiltSensitivity: Number(e.target.value) })
                      }
                      className="flex-1 accent-amber-500"
                    />
                    <span className="font-mono-nums text-xs w-9 text-right">
                      {settings.tiltSensitivity.toFixed(1)}x
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">On-Foot Perspective (V)</span>
                  <div className="flex gap-1 bg-[#141a22] p-1 rounded border border-white/10">
                    <button
                      onClick={() => onUpdate({ ...settings, cameraMode: 'third_person' })}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        settings.cameraMode === 'third_person'
                          ? 'bg-amber-600 text-[#0B0E11]'
                          : 'text-slate-300'
                      }`}
                    >
                      Third-Person
                    </button>
                    <button
                      onClick={() => onUpdate({ ...settings, cameraMode: 'first_person' })}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        settings.cameraMode === 'first_person'
                          ? 'bg-amber-600 text-[#0B0E11]'
                          : 'text-slate-300'
                      }`}
                    >
                      First-Person
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 text-xs">Vehicle Camera Perspective</span>
                  <div className="flex gap-1 bg-[#141a22] p-1 rounded border border-white/10">
                    <button
                      onClick={() => onUpdate({ ...settings, vehicleCameraMode: 'exterior' })}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        settings.vehicleCameraMode === 'exterior'
                          ? 'bg-amber-600 text-[#0B0E11]'
                          : 'text-slate-300'
                      }`}
                    >
                      Exterior Chase
                    </button>
                    <button
                      onClick={() => onUpdate({ ...settings, vehicleCameraMode: 'interior' })}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        settings.vehicleCameraMode === 'interior'
                          ? 'bg-amber-600 text-[#0B0E11]'
                          : 'text-slate-300'
                      }`}
                    >
                      Interior Cockpit
                    </button>
                  </div>
                </div>
              </div>

              {/* Driving Control Method Selector */}
              <div className="space-y-2.5 pt-4 border-t border-white/10">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                  <Car className="w-3.5 h-3.5" /> Vehicle Driving Controls
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'pad',
                        title: 'Option A: Button / Pad',
                        desc: 'Left & Right steering pads with dedicated Gas, Brake, Reverse, and Handbrake pedals.',
                      },
                      {
                        id: 'tilt',
                        title: 'Option B: Tilt Steering',
                        desc: 'Tilt your phone left or right to steer with live horizon gauge and on-screen pedals.',
                      },
                      {
                        id: 'wheel',
                        title: 'Option C: Steering Wheel',
                        desc: 'Rotatable on-screen steering wheel (±135°) with smooth auto-center and pedals.',
                      },
                    ] as { id: DrivingControlMode; title: string; desc: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onUpdate({ ...settings, drivingControlMode: opt.id })}
                      className={`p-3 rounded-md border text-left transition cursor-pointer ${
                        settings.drivingControlMode === opt.id
                          ? 'bg-amber-600/15 border-amber-500 text-white'
                          : 'bg-[#141a22] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold mb-1">{opt.title}</div>
                      <div className="text-[11px] text-slate-400 leading-snug">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Controller / Gamepad Support */}
              <div className="p-3.5 bg-[#141a22] border border-white/10 rounded-md flex items-start gap-2.5 text-xs text-slate-300">
                <Gamepad2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-white">Controller / Gamepad Support Active</div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">
                    Connect any Xbox or PlayStation controller: Left Stick Move/Steer · Right Stick Look · RT Fire/Gas · LT Aim/Brake · A Jump/Handbrake · B Crouch · X Reload/Interact · Y Switch Weapon · LB Weapon Wheel.
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: PC KEY BINDINGS */}
          {tab === 'keybinds' && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white text-xs">Customizable Keyboard Controls</div>
                  <div className="text-[11px] text-slate-400">
                    Click any key button and press a new key to rebind. Press Escape to cancel.
                  </div>
                </div>
                <button
                  onClick={() =>
                    onUpdate({ ...settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#171e26] hover:bg-[#222c38] border border-white/15 rounded text-xs text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {KEY_LABELS.map((item) => {
                  const isListening = listeningKey === item.key;
                  const code = settings.keyBindings[item.key] || DEFAULT_KEY_BINDINGS[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141a22] border border-white/10 rounded"
                    >
                      <span className="text-xs text-slate-200">{item.label}</span>
                      <button
                        onClick={() => setListeningKey(isListening ? null : item.key)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono-nums font-bold min-w-[72px] text-center cursor-pointer border ${
                          isListening
                            ? 'bg-amber-500 text-black border-amber-300 animate-pulse'
                            : 'bg-[#1c2530] text-amber-300 border-white/15 hover:border-amber-500/60'
                        }`}
                      >
                        {isListening ? 'PRESS...' : formatKeyCode(code)}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-[#141a22] border border-white/10 rounded text-[11px] text-slate-400 font-mono-nums grid grid-cols-2 gap-1.5">
                <span>Left Click — Fire / Melee Strike</span>
                <span>Right Click — Hold to Aim (ADS)</span>
                <span>Keys 1–6 — Select Weapon Slot</span>
                <span>Keys F1–F5 — AI Crew Commands</span>
                <span>Key H — Vehicle Horn</span>
                <span>I / B / M — Bag / Shelter / Story</span>
              </div>
            </>
          )}

          {/* TAB 4: MOBILE HUD */}
          {tab === 'mobile' && (
            <>
              <div className="flex items-center justify-between gap-4 p-4 bg-[#141a22] border border-white/10 rounded-md">
                <div>
                  <div className="text-white text-sm font-semibold">Touchscreen Mobile Controls</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Displays left virtual analog joystick, right camera drag zone, and separate Fire, Aim, Reload, Crouch, Jump, Sprint, Interact, Switch, Wheel, and Bag buttons.
                  </div>
                </div>
                <button
                  onClick={() =>
                    onUpdate({ ...settings, mobileControls: !settings.mobileControls })
                  }
                  className={`px-4 py-2 rounded text-xs font-bold cursor-pointer shrink-0 ${
                    settings.mobileControls
                      ? 'bg-amber-600 text-[#0B0E11]'
                      : 'bg-[#1c242e] text-slate-300 border border-white/15'
                  }`}
                >
                  {settings.mobileControls ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="p-4 bg-[#141a22] border border-amber-500/30 rounded-md space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  Customize Mobile Button Positions & Sizes
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Open the live on-screen HUD editor to drag every mobile button anywhere on screen and scale each control from 70% to 140%. Changes save automatically.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={onOpenMobileLayoutEditor}
                    disabled={!inGame}
                    className={`px-4 py-2 rounded text-xs font-bold cursor-pointer ${
                      inGame
                        ? 'bg-amber-600 hover:bg-amber-500 text-[#0B0E11]'
                        : 'bg-[#1b222c] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {inGame
                      ? 'Open Live Mobile HUD Editor'
                      : 'Enter World to Edit Live HUD'}
                  </button>
                  <button
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        mobileLayout: { ...DEFAULT_MOBILE_LAYOUT },
                      })
                    }
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1c242e] hover:bg-[#25303d] border border-white/10 rounded text-xs text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Layout Defaults
                  </button>
                </div>
              </div>
            </>
          )}

          {/* TAB 5: WORLD & WEATHER */}
          {tab === 'world' && (
            <>
              <div className="p-4 bg-[#141a22] border border-white/10 rounded-md space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sun className="w-4 h-4 text-amber-400" />
                  Daytime & Time of Day Override
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'dynamic', label: 'Dynamic (Cycle)' },
                      { id: 'morning', label: 'Morning (08:00)' },
                      { id: 'noon', label: 'Noon (12:00)' },
                      { id: 'sunset', label: 'Sunset (17:30)' },
                      { id: 'night', label: 'Night (22:00)' },
                    ] as const
                  ).map((to) => (
                    <button
                      key={to.id}
                      onClick={() => onUpdate({ ...settings, timeOfDayMode: to.id })}
                      className={`px-3 py-2 rounded text-xs font-semibold cursor-pointer border ${
                        (settings.timeOfDayMode || 'dynamic') === to.id
                          ? 'bg-amber-600 text-[#0B0E11] border-amber-400 font-bold'
                          : 'bg-[#1c242e] text-slate-300 border-white/10 hover:border-white/30'
                      }`}
                    >
                      {to.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-[#141a22] border border-white/10 rounded-md space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <CloudRain className="w-4 h-4 text-amber-400" />
                  Weather & Atmosphere Override
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'dynamic', label: 'Dynamic (Cycle)' },
                      { id: 'clear', label: 'Clear Sky' },
                      { id: 'fog', label: 'Heavy Fog' },
                      { id: 'rain', label: 'Rain Showers' },
                    ] as const
                  ).map((wm) => (
                    <button
                      key={wm.id}
                      onClick={() => onUpdate({ ...settings, weatherMode: wm.id })}
                      className={`px-3 py-2 rounded text-xs font-semibold cursor-pointer border ${
                        (settings.weatherMode || 'dynamic') === wm.id
                          ? 'bg-amber-600 text-[#0B0E11] border-amber-400 font-bold'
                          : 'bg-[#1c242e] text-slate-300 border-white/10 hover:border-white/30'
                      }`}
                    >
                      {wm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-[#141a22] border border-white/10 rounded-md">
                <div>
                  <div className="text-white text-sm font-semibold">Full Screen Mode</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Expand the game view to fill your entire screen for immersive play.
                  </div>
                </div>
                <button
                  onClick={() => {
                    if (!document.fullscreenElement) {
                      document.documentElement.requestFullscreen().catch(() => {});
                    } else {
                      document.exitFullscreen().catch(() => {});
                    }
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] rounded text-xs font-bold cursor-pointer"
                >
                  <Maximize className="w-3.5 h-3.5" /> Toggle Full Screen
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {inGame && (
          <div className="flex justify-between px-6 py-4 border-t border-white/10 bg-[#0b1015]">
            <button
              onClick={onReturnToMenu}
              className="px-4 py-2 bg-red-950/80 hover:bg-red-900 text-red-100 text-xs font-semibold rounded cursor-pointer"
            >
              Save & Return to Main Menu
            </button>
            <button
              onClick={onClose}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
            >
              Resume Game
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
