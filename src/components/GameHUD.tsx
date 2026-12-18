import React, { useEffect, useMemo, useState } from 'react';
import {
  Backpack,
  Crosshair,
  Eye,
  Hammer,
  Mic,
  MicOff,
  Settings,
  ShieldAlert,
  Skull,
  Target,
  Users,
  Wind,
  Wrench,
} from 'lucide-react';
import { CHARACTERS, EQUIPMENT } from '../game/data';
import { getCharacterPortraitDataUrl } from '../game/textures';
import {
  CameraMode,
  CrewCommand,
  DrivingControlMode,
  EngineHudSnapshot,
  InventoryEntry,
  MissionDef,
  MobileControlLayout,
  VehicleControlInput,
  WeaponCosmeticId,
} from '../game/types';
import { MobileControls } from './MobileControls';
import { VehicleControlsOverlay } from './VehicleControlsOverlay';
import { WeaponWheel } from './WeaponWheel';

interface GameHUDProps {
  hud: EngineHudSnapshot;
  characterId: string;
  money: number;
  inventory: InventoryEntry[];
  equippedWeaponId: string;
  ownedEquipment: string[];
  weaponLevels: Record<string, number>;
  weaponCosmetics: Record<string, WeaponCosmeticId>;
  activeMission: MissionDef | null;
  missionProgress: number;
  crewCommand: CrewCommand;
  cameraMode: CameraMode;
  flashlightOn: boolean;
  mobileControls: boolean;
  mobileLayout: MobileControlLayout;
  customizingMobileLayout: boolean;
  drivingControlMode: DrivingControlMode;
  tiltSensitivity: number;
  weaponWheelOpen: boolean;
  dialogue: { speaker: string; text: string } | null;
  multiplayerRoomCode: string | null;
  voiceActive: boolean;
  voiceMuted: boolean;
  onSelectWeapon: (id: string) => void;
  onSwitchWeapon: () => void;
  onOpenWeaponWheel: () => void;
  onCloseWeaponWheel: () => void;
  onCrewCommand: (cmd: CrewCommand) => void;
  onToggleCamera: () => void;
  onToggleFlashlight: () => void;
  onToggleAim: () => void;
  onToggleCrouch: () => void;
  onOpenInventory: () => void;
  onQuickUseItem: (itemId: string) => void;
  onOpenShelter: () => void;
  onOpenMissions: () => void;
  onOpenMultiplayer: () => void;
  onOpenPause: () => void;
  onTriggerInteract: () => void;
  onTriggerReload: () => void;
  onTriggerAbility: () => void;
  onTriggerDodge?: () => void;
  onThrowGrenade?: () => void;
  onTriggerJump: () => void;
  onFireChange: (active: boolean) => void;
  onTouchMove: (x: number, y: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onUpdateMobileLayout: (next: MobileControlLayout) => void;
  onFinishCustomizeMobileLayout: () => void;
  onChangeDrivingMode: (mode: DrivingControlMode) => void;
  onVehicleInput: (partial: Partial<VehicleControlInput>) => void;
  onToggleVehicleCamera: () => void;
  onHonkHorn: () => void;
  onToggleVoiceMic: () => void;
  onRefuelVehicle: () => void;
  onRepairVehicle: () => void;
  onSkipHordeWarning: () => void;
  onDismissAssessment: () => void;
  onRallyToShelter: () => void;
  onRepairShelterFromAssessment: () => void;
  onTriggerPackedHorde?: () => void;
  cleanScreenMode?: boolean;
  onToggleCleanScreen?: () => void;
}

const MedkitIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-6 h-6" aria-hidden="true">
    <rect x="13" y="6" width="14" height="5" rx="1.5" fill="none" stroke="#d1d5db" strokeWidth="2.4" />
    <rect x="6" y="10" width="28" height="22" rx="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1.5" />
    <rect x="17.5" y="14.5" width="5" height="13" rx="1" fill="#dc2626" />
    <rect x="13.5" y="18.5" width="13" height="5" rx="1" fill="#dc2626" />
  </svg>
);

const WaterBottleIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-6 h-6" aria-hidden="true">
    <rect x="16" y="4" width="8" height="4" rx="1" fill="#2563eb" />
    <path d="M16 8h8l2 5v20a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3V13l2-5z" fill="#60a5fa" stroke="#bfdbfe" strokeWidth="1.3" />
    <rect x="14" y="17" width="12" height="7" fill="#1d4ed8" />
  </svg>
);

const CannedFoodIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-6 h-6" aria-hidden="true">
    <ellipse cx="20" cy="9" rx="10" ry="3" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
    <path d="M10 9v21c0 1.7 4.5 3 10 3s10-1.3 10-3V9" fill="#991b1b" stroke="#64748b" strokeWidth="1.2" />
    <rect x="10.5" y="14" width="19" height="11" fill="#b91c1c" />
    <circle cx="20" cy="19.5" r="4.2" fill="#f59e0b" />
  </svg>
);

const TacticalAbilityIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-6 h-6" aria-hidden="true">
    <path
      d="M22 5L11 22h8l-2 13 12-18h-8l1-12z"
      fill="#34d399"
      stroke="#a7f3d0"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

const FragGrenadeIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-6 h-6" aria-hidden="true">
    <rect x="17" y="6" width="6" height="4" rx="1" fill="#94a3b8" />
    <path d="M23 7h5l2 5" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
    <circle cx="14" cy="9" r="2.2" fill="none" stroke="#e2e8f0" strokeWidth="1.4" />
    <ellipse cx="20" cy="22" rx="9" ry="11" fill="#4b5a3c" stroke="#84996c" strokeWidth="1.4" />
  </svg>
);

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  characterId,
  money,
  inventory,
  equippedWeaponId,
  ownedEquipment,
  weaponLevels,
  weaponCosmetics,
  cameraMode,
  mobileControls,
  mobileLayout,
  customizingMobileLayout,
  drivingControlMode,
  tiltSensitivity,
  weaponWheelOpen,
  multiplayerRoomCode,
  voiceActive,
  voiceMuted,
  onSelectWeapon,
  onSwitchWeapon,
  onOpenWeaponWheel,
  onCloseWeaponWheel,
  onToggleCamera,
  onToggleAim,
  onToggleCrouch,
  onOpenInventory,
  onQuickUseItem,
  onOpenShelter,
  onOpenMissions,
  onOpenMultiplayer,
  onOpenPause,
  onTriggerInteract,
  onTriggerReload,
  onTriggerAbility,
  onTriggerDodge,
  onThrowGrenade,
  onTriggerJump,
  onFireChange,
  onTouchMove,
  onTouchLook,
  onUpdateMobileLayout,
  onFinishCustomizeMobileLayout,
  onChangeDrivingMode,
  onVehicleInput,
  onToggleVehicleCamera,
  onHonkHorn,
  onToggleVoiceMic,
  onRefuelVehicle,
  onRepairVehicle,
  onDismissAssessment,
  onRepairShelterFromAssessment,
}) => {
  const [squadPanelOpen, setSquadPanelOpen] = useState(false);
  const [hitFlash, setHitFlash] = useState<{ active: boolean; crit: boolean }>({
    active: false,
    crit: false,
  });

  useEffect(() => {
    if (hud.hitMarkerSeq <= 0) return;
    setHitFlash({ active: true, crit: hud.hitMarkerCrit });
    const t = window.setTimeout(() => {
      setHitFlash((prev) => (prev.active ? { active: false, crit: false } : prev));
    }, 185);
    return () => window.clearTimeout(t);
  }, [hud.hitMarkerSeq, hud.hitMarkerCrit]);

  const char = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const weapon = EQUIPMENT.find((e) => e.id === equippedWeaponId) || EQUIPMENT[0];
  const infectedCrew = hud.crew.find((c) => c.alive && c.infected);
  const showSniperScope =
    !hud.inVehicle &&
    weapon.category === 'marksman' &&
    cameraMode === 'first_person' &&
    hud.isAiming;

  const portraits = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of CHARACTERS) {
      map[c.id] = getCharacterPortraitDataUrl(c);
    }
    return map;
  }, []);

  const medkitQty = inventory.find((i) => i.itemId === 'medkit')?.quantity || 0;
  const waterQty = inventory.find((i) => i.itemId === 'bottled_water')?.quantity || 0;
  const foodQty = inventory.find((i) => i.itemId === 'canned_food')?.quantity || 0;
  const grenadeQty = inventory.find((i) => i.itemId === 'frag_grenade')?.quantity || 0;

  const reticleGap = hud.isAiming ? 4 : hud.isCrouching ? 7 : weapon.category === 'shotgun' ? 14 : 10;

  // Compact radar geometry tucked cleanly into top-right corner
  const mapDiameter = 88;
  const mapRadius = mapDiameter / 2;
  const mapRange = 118;
  const playerArrowDeg = ((-hud.playerRotY * 180) / Math.PI + 360) % 360;

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / Math.max(1, hud.maxStamina)) * 100));
  const hpColor = hud.infected
    ? 'bg-emerald-400'
    : hpPct > 55
      ? 'bg-[#76b926]'
      : hpPct > 28
        ? 'bg-amber-400'
        : 'bg-red-500';

  const hasQuickConsumables = medkitQty > 0 || waterQty > 0 || foodQty > 0 || grenadeQty > 0;

  const formatCountdown = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Visceral Zombie Bite Blood Splatter & Crimson Trauma Screen Overlay */}
      {hud.biteBloodAlpha > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none z-20 transition-opacity duration-100"
          style={{ opacity: Math.min(1, hud.biteBloodAlpha) }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 38%, rgba(145, 10, 18, 0.45) 72%, rgba(92, 4, 10, 0.88) 100%)',
            }}
          />
          <svg
            viewBox="0 0 1000 600"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
          >
            {/* Top-left & bottom-left organic crimson bite blood splatter droplets */}
            <g fill="#991b1b" fillOpacity="0.72">
              <circle cx="84" cy="78" r="24" />
              <circle cx="118" cy="54" r="10" />
              <circle cx="52" cy="118" r="14" />
              <ellipse cx="86" cy="112" rx="7" ry="26" />
              <circle cx="152" cy="96" r="6" />
              <circle cx="96" cy="520" r="28" />
              <circle cx="144" cy="548" r="13" />
              <circle cx="56" cy="482" r="11" />
              <ellipse cx="96" cy="554" rx="9" ry="24" />
            </g>
            {/* Top-right & bottom-right arterial splatter arcs */}
            <g fill="#7f1d1d" fillOpacity="0.78">
              <circle cx="912" cy="86" r="26" />
              <circle cx="870" cy="64" r="11" />
              <circle cx="944" cy="132" r="15" />
              <ellipse cx="914" cy="126" rx="8" ry="28" />
              <circle cx="896" cy="516" r="30" />
              <circle cx="846" cy="542" r="12" />
              <circle cx="938" cy="472" r="14" />
              <circle cx="820" cy="508" r="6" />
            </g>
            {/* Fine arterial droplets along top & bottom edges */}
            <g fill="#dc2626" fillOpacity="0.62">
              <circle cx="310" cy="32" r="8" />
              <circle cx="332" cy="48" r="4" />
              <circle cx="688" cy="28" r="9" />
              <circle cx="662" cy="46" r="5" />
              <circle cx="445" cy="574" r="10" />
              <circle cx="578" cy="566" r="8" />
            </g>
          </svg>
        </div>
      )}

      {/* Subtle Infection Border Vignette */}
      {(hud.infected || infectedCrew) && !hud.playerTurned && (
        <div className="fixed inset-0 pointer-events-none border-4 border-emerald-500/45" />
      )}

      {/* Turned Into Zombie Crimson Border Vignette */}
      {hud.playerTurned && (
        <div className="fixed inset-0 pointer-events-none border-[6px] border-red-600/75" />
      )}

      {/* Top-Center Critical Status Stack: Turned State, Hunt Turned Teammate, or Infection Countdown */}
      <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none w-[min(86vw,380px)]">
        {hud.playerTurned && (
          <div className="w-full bg-[#1a0508]/92 border-2 border-red-500 rounded-md px-3.5 py-2 text-center shadow-xl">
            <div className="flex items-center justify-center gap-1.5 text-xs font-display font-bold uppercase tracking-wider text-red-400">
              <Skull className="w-4 h-4 animate-pulse" />
              <span>You Turned Into a Zombie!</span>
            </div>
            <div className="text-[11px] text-red-100 mt-0.5 leading-snug">
              {multiplayerRoomCode
                ? 'Your team must find and kill your zombie body so you can respawn at Outpost Haven.'
                : 'The virus took over — respawning back at Outpost Haven Base...'}
            </div>
          </div>
        )}

        {!hud.playerTurned && hud.infected && (
          <div
            className={`w-full bg-[#0c1410]/90 border rounded-md px-3 py-1.5 flex items-center justify-between gap-2 shadow-lg ${
              hud.infectionTimer <= 30
                ? 'border-red-500/85 text-red-300'
                : 'border-emerald-400/75 text-emerald-300'
            }`}
          >
            <span className="text-[11px] font-bold uppercase tracking-wider truncate">
              Bitten! Find Antidote Cure
            </span>
            <span className="font-mono-nums text-xs font-bold text-white bg-black/55 px-1.5 py-0.5 rounded">
              {formatCountdown(hud.infectionTimer)}
            </span>
          </div>
        )}

        {hud.turnedTeammates.length > 0 && (
          <div className="w-full bg-[#19080c]/92 border border-red-500/80 rounded-md px-3 py-1.5 space-y-1 shadow-lg">
            {hud.turnedTeammates.slice(0, 2).map((t) => (
              <div key={t.id} className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="flex items-center gap-1 font-bold uppercase tracking-wider text-red-400 truncate">
                    <Skull className="w-3 h-3 shrink-0" />
                    <span>Kill Turned: {t.username}</span>
                  </span>
                  <span className="font-mono-nums text-[10px] font-bold text-amber-300 shrink-0">
                    {t.distance}m · {t.hp}/{t.maxHp}
                  </span>
                </div>
                <div className="h-1 bg-black/80 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-red-500 transition-all duration-100"
                    style={{ width: `${Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Boss Health Bar (slim top bar only when fighting a boss) */}
        {hud.nearbyBoss && (
          <div className="w-[min(60vw,280px)] bg-[#0e1318]/85 border border-red-500/65 rounded px-2.5 py-1">
            <div className="flex items-center justify-between text-[10px] mb-0.5">
              <span className="flex items-center gap-1 font-display font-bold tracking-wider text-red-400 uppercase">
                <Skull className="w-3 h-3" />
                {hud.nearbyBoss.name}
              </span>
              <span className="font-mono-nums text-[10px] font-bold text-white">
                {hud.nearbyBoss.hp}/{hud.nearbyBoss.maxHp}
              </span>
            </div>
            <div className="h-1.5 bg-black/80 rounded-sm overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-red-700 via-red-500 to-amber-500 transition-all duration-100"
                style={{
                  width: `${Math.max(0, Math.min(100, (hud.nearbyBoss.hp / Math.max(1, hud.nearbyBoss.maxHp)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Post-Attack Shelter Assessment Modal (interactive summary when wave finishes) */}
      {hud.shelterDefence.phase === 'assessment' && hud.shelterDefence.lastSummary && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/72 pointer-events-auto">
          <div className="w-full max-w-md bg-[#0e1318] border border-amber-500/50 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                  Outpost Haven Survived
                </div>
                <h3 className="font-display text-2xl font-bold text-white leading-tight">
                  Wave {hud.shelterDefence.lastSummary.waveNumber} Summary
                </h3>
              </div>
              <ShieldAlert className="w-6 h-6 text-amber-400" />
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 bg-[#141a22] border border-white/10 rounded">
                <div className="text-slate-400 text-[10px] uppercase">Horde Eliminated</div>
                <div className="font-mono-nums text-lg font-bold text-white mt-0.5">
                  {hud.shelterDefence.lastSummary.kills}
                </div>
              </div>
              <div className="p-2.5 bg-[#141a22] border border-white/10 rounded">
                <div className="text-slate-400 text-[10px] uppercase">Salvage Earned</div>
                <div className="font-mono-nums text-sm font-bold text-teal-300 mt-1">
                  +${hud.shelterDefence.lastSummary.rewardMoney} · +{hud.shelterDefence.lastSummary.rewardScrap} Scrap
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={onDismissAssessment}
                className="px-3.5 py-2 bg-[#1a222c] hover:bg-[#242f3d] text-slate-200 text-xs font-semibold rounded cursor-pointer"
              >
                Continue
              </button>
              <button
                onClick={onRepairShelterFromAssessment}
                className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] text-xs font-bold rounded cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Repair Shelter</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1P Marksman Sniper Scope Overlay */}
      {showSniperScope && (
        <div className="fixed inset-0 pointer-events-none z-10 flex items-center justify-center">
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 27%, rgba(4, 7, 10, 0.96) 34%, #020406 60%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-px bg-black/80" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-black/80" />
          <div className="absolute w-3 h-3 rounded-full border border-red-500/90" />
          <div className="absolute w-1 h-1 rounded-full bg-red-500" />
        </div>
      )}

      {/* Crisp Center Aiming Reticle */}
      {(!hud.inVehicle || !hud.inVehicle.isDriver) && !showSniperScope && !weaponWheelOpen && (
        <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div
              className={`w-1 h-1 rounded-full ${
                hud.isAiming ? 'bg-amber-400' : 'bg-white/90'
              }`}
            />
            <div
              className={`absolute left-1/2 -translate-x-1/2 w-0.5 h-2.5 transition-all duration-100 ${
                hud.isAiming ? 'bg-amber-400' : 'bg-white/85'
              }`}
              style={{ bottom: `calc(50% + ${reticleGap}px)` }}
            />
            <div
              className={`absolute left-1/2 -translate-x-1/2 w-0.5 h-2.5 transition-all duration-100 ${
                hud.isAiming ? 'bg-amber-400' : 'bg-white/85'
              }`}
              style={{ top: `calc(50% + ${reticleGap}px)` }}
            />
            <div
              className={`absolute top-1/2 -translate-y-1/2 h-0.5 w-2.5 transition-all duration-100 ${
                hud.isAiming ? 'bg-amber-400' : 'bg-white/85'
              }`}
              style={{ right: `calc(50% + ${reticleGap}px)` }}
            />
            <div
              className={`absolute top-1/2 -translate-y-1/2 h-0.5 w-2.5 transition-all duration-100 ${
                hud.isAiming ? 'bg-amber-400' : 'bg-white/85'
              }`}
              style={{ left: `calc(50% + ${reticleGap}px)` }}
            />

            {hitFlash.active && (
              <svg
                viewBox="0 0 36 36"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <g
                  stroke={hitFlash.crit ? '#ef4444' : '#ffffff'}
                  strokeWidth={hitFlash.crit ? 2.4 : 1.7}
                  strokeLinecap="round"
                >
                  <line x1="7" y1="7" x2="13" y2="13" />
                  <line x1="29" y1="7" x2="23" y2="13" />
                  <line x1="7" y1="29" x2="13" y2="23" />
                  <line x1="29" y1="29" x2="23" y2="23" />
                </g>
              </svg>
            )}
          </div>

          {hud.reloading && (
            <div className="mt-1 w-14 h-1 bg-black/80 border border-white/25 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* MINIMAL EDGE-TUCKED TOP HUD (Leaves >90% of viewport wide open!) */}
      <div className="flex items-start justify-between p-2 sm:p-2.5 gap-2">
        {/* TOP-LEFT: Compact Player Vitals + Essential Working Menu Icons */}
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            {/* Slim Player Avatar + HP/Stamina Bar */}
            <button
              onClick={() => setSquadPanelOpen((v) => !v)}
              className="flex items-center gap-2 pr-2.5 pl-1 py-1 rounded-md bg-[#090c10]/70 hover:bg-[#121820]/85 border border-white/20 cursor-pointer"
              title="Tap to view squad health"
            >
              <div className="relative w-7 h-7 rounded overflow-hidden border border-white/30 bg-[#141920] shrink-0">
                <img
                  src={portraits[char.id]}
                  alt={char.name}
                  className="w-full h-full object-cover"
                  draggable={false}
                />
              </div>
              <div className="w-[86px] sm:w-[104px]">
                <div className="flex items-center justify-between text-[10px] leading-none mb-1">
                  <span className="font-semibold text-white truncate">{char.name}</span>
                  <span className="font-mono-nums text-amber-300 font-bold">${money}</span>
                </div>
                <div className="h-[5px] bg-black/75 rounded-sm overflow-hidden">
                  <div className={`h-full transition-all duration-150 ${hpColor}`} style={{ width: `${hpPct}%` }} />
                </div>
                <div className="mt-[2px] h-[2.5px] bg-black/60 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-400/90 transition-all duration-150"
                    style={{ width: `${staminaPct}%` }}
                  />
                </div>
              </div>
            </button>

            {/* Compact Working Quick-Open Buttons: Missions, Bag, Shelter, Camera */}
            <div className="flex items-center gap-1">
              <button
                onClick={onOpenMissions}
                className="w-8 h-8 rounded-md bg-[#090c10]/70 hover:bg-[#161f2a]/90 border border-white/20 text-amber-300 flex items-center justify-center cursor-pointer"
                title="Open Missions (M)"
                aria-label="Open Missions"
              >
                <Target className="w-4 h-4" />
              </button>
              <button
                onClick={onOpenInventory}
                className="w-8 h-8 rounded-md bg-[#090c10]/70 hover:bg-[#161f2a]/90 border border-white/20 text-slate-100 flex items-center justify-center cursor-pointer"
                title="Backpack & Shop (I)"
                aria-label="Open Backpack"
              >
                <Backpack className="w-4 h-4" />
              </button>
              <button
                onClick={onOpenShelter}
                className="w-8 h-8 rounded-md bg-[#090c10]/70 hover:bg-[#161f2a]/90 border border-white/20 text-slate-100 flex items-center justify-center cursor-pointer"
                title="Shelter Upgrades (B)"
                aria-label="Open Shelter"
              >
                <Hammer className="w-4 h-4" />
              </button>
              {!hud.inVehicle && (
                <button
                  onClick={onToggleCamera}
                  className="px-2 h-8 rounded-md bg-[#090c10]/70 hover:bg-[#161f2a]/90 border border-white/20 text-slate-100 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  title="Switch 3P / 1P Camera (V)"
                >
                  <Eye className="w-3.5 h-3.5 text-sky-300" />
                  <span>{cameraMode === 'third_person' ? '3P' : '1P'}</span>
                </button>
              )}
              {multiplayerRoomCode && (
                <button
                  onClick={onToggleVoiceMic}
                  className={`w-8 h-8 rounded-md border flex items-center justify-center cursor-pointer ${
                    voiceActive && !voiceMuted
                      ? 'bg-emerald-600/90 border-emerald-300 text-white'
                      : 'bg-[#090c10]/70 border-white/20 text-slate-300'
                  }`}
                  title="Toggle Voice Mic"
                >
                  {voiceActive && !voiceMuted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>
              )}
              <button
                onClick={onOpenMultiplayer}
                className="w-8 h-8 rounded-md bg-[#090c10]/70 hover:bg-[#161f2a]/90 border border-white/20 text-emerald-300 flex items-center justify-center cursor-pointer"
                title="Multiplayer Co-op"
                aria-label="Open Multiplayer"
              >
                <Users className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* On-Demand Expandable Squad Health List (Hidden by default for huge clear screen) */}
          {squadPanelOpen && (
            <div className="bg-[#090c10]/88 border border-white/15 rounded-md p-2 w-[176px] max-h-[38vh] overflow-y-auto space-y-1">
              {hud.crew.map((member) => {
                const mPct = Math.max(0, Math.min(100, (member.hp / Math.max(1, member.maxHp)) * 100));
                return (
                  <div key={member.id} className={`flex items-center gap-1.5 ${!member.alive ? 'opacity-45' : ''}`}>
                    <img
                      src={portraits[member.id]}
                      alt={member.name}
                      className="w-5 h-5 rounded object-cover border border-white/20 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] text-white truncate leading-none mb-0.5">{member.name}</div>
                      <div className="h-1 bg-black/75 rounded-sm overflow-hidden">
                        <div
                          className={`h-full ${member.infected ? 'bg-emerald-400' : mPct > 45 ? 'bg-emerald-500' : 'bg-red-500'}`}
                          style={{ width: `${mPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Compact Weapons Trigger (opens Weapon Wheel on demand) + Slim Radar + Settings */}
        <div className="pointer-events-auto flex items-start gap-2">
          {/* Compact On-Demand Weapons Toggle Button */}
          {(!hud.inVehicle || !hud.inVehicle.isDriver) && (
            <button
              onClick={onOpenWeaponWheel}
              className={`flex items-center gap-1.5 px-2.5 h-8 rounded-md border text-white cursor-pointer transition-colors ${
                weaponWheelOpen
                  ? 'bg-amber-600/85 border-amber-300 text-[#090c10]'
                  : 'bg-[#090d12]/75 hover:bg-[#17212c]/90 border-white/25 hover:border-amber-400/70'
              }`}
              title={weaponWheelOpen ? 'Close Weapons' : 'Open Weapons'}
            >
              <Crosshair className={`w-3.5 h-3.5 shrink-0 ${weaponWheelOpen ? 'text-[#090c10]' : 'text-amber-400'}`} />
              {weapon.slot === 'melee' ? (
                <span className={`text-[10px] font-bold tracking-wider ${weaponWheelOpen ? 'text-[#090c10]' : 'text-amber-300'}`}>
                  {weaponWheelOpen ? 'CLOSE' : 'GUNS'}
                </span>
              ) : (
                <span className="font-mono-nums text-xs font-bold">
                  <span className={weaponWheelOpen ? 'text-[#090c10]' : hud.ammo === 0 ? 'text-red-400' : 'text-white'}>{hud.ammo}</span>
                  <span className={`text-[10px] ${weaponWheelOpen ? 'text-[#090c10]/75' : 'text-slate-400'}`}>/{hud.maxAmmo}</span>
                </span>
              )}
            </button>
          )}

          {/* Compact Circular Radar Minimap + Settings Gear */}
          <div className="relative">
            <div
              className="relative rounded-full bg-[#0d1410]/78 border border-white/35 overflow-hidden shadow-md"
              style={{ width: mapDiameter, height: mapDiameter }}
            >
              <div className="absolute inset-[12px] rounded-full border border-white/10 pointer-events-none" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/10 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/10 pointer-events-none" />

              {hud.blips.map((b, i) => {
                const dx = ((b.x - hud.playerX) / mapRange) * mapRadius;
                const dz = ((b.z - hud.playerZ) / mapRange) * mapRadius;
                if (Math.hypot(dx, dz) > mapRadius - 4) return null;
                let color = '#ef4444';
                let size = 4;
                if (b.kind === 'crew') {
                  color = '#38bdf8';
                  size = 4.5;
                } else if (b.kind === 'remote') {
                  color = '#a855f7';
                  size = 5;
                } else if (b.kind === 'vehicle') {
                  color = '#e2e8f0';
                  size = 4;
                } else if (b.kind === 'shelter') {
                  color = '#22c55e';
                  size = 5.5;
                } else if (b.kind === 'objective') {
                  color = '#f59e0b';
                  size = 6.5;
                } else if (b.kind === 'airdrop') {
                  color = '#34d399';
                  size = 6.5;
                } else if (b.kind === 'boss') {
                  color = '#dc2626';
                  size = 6.5;
                } else if (b.kind === 'turned_player') {
                  color = '#ff1e42';
                  size = 7.5;
                }
                return (
                  <div
                    key={i}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                      b.kind === 'airdrop'
                        ? 'rotate-45 rounded-[1px]'
                        : b.kind === 'turned_player'
                          ? 'rotate-45 rounded-[1px] ring-2 ring-amber-300/90 animate-pulse'
                          : 'rounded-full'
                    }`}
                    style={{
                      left: mapRadius + dx,
                      top: mapRadius + dz,
                      width: size,
                      height: size,
                      backgroundColor: color,
                    }}
                  />
                );
              })}

              <svg
                viewBox="0 0 20 20"
                className="absolute left-1/2 top-1/2 w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{ transform: `translate(-50%, -50%) rotate(${playerArrowDeg}deg)` }}
                aria-hidden="true"
              >
                <polygon points="10,2 16,17 10,13.5 4,17" fill="#ffffff" stroke="#090c10" strokeWidth="1.2" />
              </svg>

              <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[8px] font-bold text-white/85 font-mono-nums leading-none">
                N
              </span>
            </div>

            <button
              onClick={onOpenPause}
              className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-[#0a0e13]/88 hover:bg-[#19222d] border border-white/35 text-white flex items-center justify-center cursor-pointer"
              title="Settings & Menu (Esc)"
              aria-label="Open Settings"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Contextual Interaction Prompt (Only appears when next to a car, loot, door, or shelter) */}
      {hud.nearbyPrompt && !hud.inVehicle && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 pointer-events-auto z-20">
          <button
            onClick={onTriggerInteract}
            className="flex items-center gap-2.5 px-3.5 py-1.5 bg-[#0a0e13]/90 hover:bg-[#18212c] border border-amber-400/75 rounded-md text-left cursor-pointer shadow-lg"
          >
            <span className="px-1.5 py-0.5 bg-amber-500 text-[#0B0E11] font-mono-nums font-bold text-[11px] rounded-sm">
              E
            </span>
            <span className="text-xs font-semibold text-white">{hud.nearbyPrompt.label}</span>
          </button>
        </div>
      )}

      {/* DEDICATED VEHICLE CONTROLS OVERLAY */}
      {hud.inVehicle && (
        <VehicleControlsOverlay
          vehicle={hud.inVehicle}
          controlMode={drivingControlMode}
          tiltSensitivity={tiltSensitivity}
          onChangeControlMode={onChangeDrivingMode}
          onVehicleInput={onVehicleInput}
          onToggleVehicleCamera={onToggleVehicleCamera}
          onHonkHorn={onHonkHorn}
          onRefuel={onRefuelVehicle}
          onRepair={onRepairVehicle}
          onExitVehicle={onTriggerInteract}
        />
      )}

      {/* STREAMLINED MOBILE PLAY CONTROLS (Only active working controls) */}
      {!hud.inVehicle && (mobileControls || customizingMobileLayout) && (
        <MobileControls
          hud={hud}
          layout={mobileLayout}
          customizing={customizingMobileLayout}
          isMeleeWeapon={weapon.slot === 'melee'}
          onUpdateLayout={onUpdateMobileLayout}
          onFinishCustomize={onFinishCustomizeMobileLayout}
          onTouchMove={onTouchMove}
          onTouchLook={onTouchLook}
          onFire={onFireChange}
          onToggleAim={onToggleAim}
          onReload={onTriggerReload}
          onJump={onTriggerJump}
          onToggleCrouch={onToggleCrouch}
          onInteract={onTriggerInteract}
          onSwitchWeapon={onSwitchWeapon}
          onOpenWeaponWheel={onOpenWeaponWheel}
          weaponWheelOpen={weaponWheelOpen}
          onThrowGrenade={onThrowGrenade}
          grenadeCount={grenadeQty}
          onOpenInventory={onOpenInventory}
        />
      )}

      {/* ON-DEMAND RADIAL WEAPON SELECTOR (Only shown when player opens Weapons) */}
      {weaponWheelOpen && (
        <WeaponWheel
          ownedEquipment={ownedEquipment}
          equippedWeaponId={equippedWeaponId}
          weaponLevels={weaponLevels}
          weaponCosmetics={weaponCosmetics}
          onSelectWeapon={(id) => {
            onSelectWeapon(id);
            onCloseWeaponWheel();
          }}
          onClose={onCloseWeaponWheel}
        />
      )}

      {/* MINIMAL BOTTOM QUICK-USE BAR (Only shows items you actually own + active working abilities) */}
      {!hud.inVehicle && !customizingMobileLayout && (hasQuickConsumables || !mobileControls) && (
        <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-1.5 z-10">
          {medkitQty > 0 && (
            <button
              onClick={() => onQuickUseItem('medkit')}
              className="relative w-10 h-10 rounded-md bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border border-white/25 hover:border-amber-400/75 flex items-center justify-center cursor-pointer"
              title={`Use Medkit (${medkitQty})`}
            >
              <MedkitIcon />
              <span className="absolute bottom-0 right-1 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {medkitQty}
              </span>
            </button>
          )}

          {waterQty > 0 && (
            <button
              onClick={() => onQuickUseItem('bottled_water')}
              className="relative w-10 h-10 rounded-md bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border border-white/25 hover:border-sky-400/75 flex items-center justify-center cursor-pointer"
              title={`Drink Water (${waterQty})`}
            >
              <WaterBottleIcon />
              <span className="absolute bottom-0 right-1 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {waterQty}
              </span>
            </button>
          )}

          {foodQty > 0 && (
            <button
              onClick={() => onQuickUseItem('canned_food')}
              className="relative w-10 h-10 rounded-md bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border border-white/25 hover:border-amber-400/75 flex items-center justify-center cursor-pointer"
              title={`Eat Food (${foodQty})`}
            >
              <CannedFoodIcon />
              <span className="absolute bottom-0 right-1 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {foodQty}
              </span>
            </button>
          )}

          {!mobileControls && grenadeQty > 0 && (
            <button
              onClick={() => onThrowGrenade?.()}
              className="relative w-10 h-10 rounded-md bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border border-white/25 hover:border-orange-400/85 flex items-center justify-center cursor-pointer"
              title={`Throw Frag Grenade [G] (${grenadeQty})`}
            >
              <FragGrenadeIcon />
              <span className="absolute bottom-0 right-1 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {grenadeQty}
              </span>
            </button>
          )}

          {!mobileControls && (
            <>
              <button
                onClick={onTriggerAbility}
                disabled={hud.abilityCooldown > 0}
                className={`relative w-10 h-10 rounded-md border flex items-center justify-center cursor-pointer ${
                  hud.abilityCooldown > 0
                    ? 'bg-[#0a0d12]/45 border-white/15 opacity-55 cursor-not-allowed'
                    : 'bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border-white/25 hover:border-emerald-400/80'
                }`}
                title={`${char.abilityName} (Q)`}
              >
                <TacticalAbilityIcon />
                <span className="absolute bottom-0 right-1 text-[9px] font-mono-nums font-bold text-white">
                  {hud.abilityCooldown > 0 ? `${hud.abilityCooldown}s` : 'Q'}
                </span>
              </button>

              <button
                onClick={() => onTriggerDodge?.()}
                disabled={hud.dodgeCooldown > 0 || hud.stamina < 22}
                className={`relative w-10 h-10 rounded-md border flex items-center justify-center cursor-pointer ${
                  hud.dodgeCooldown > 0 || hud.stamina < 22
                    ? 'bg-[#0a0d12]/45 border-white/15 opacity-55 cursor-not-allowed'
                    : 'bg-[#0a0d12]/72 hover:bg-[#171f29]/90 border-white/25 hover:border-sky-400/80 text-sky-300'
                }`}
                title="Dodge Roll (Z)"
              >
                <Wind className="w-4 h-4" />
                <span className="absolute bottom-0 right-1 text-[9px] font-mono-nums font-bold text-white">
                  {hud.dodgeCooldown > 0 ? `${hud.dodgeCooldown.toFixed(0)}s` : 'Z'}
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
