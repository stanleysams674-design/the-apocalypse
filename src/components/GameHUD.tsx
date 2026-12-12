import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Crosshair,
  Eye,
  FastForward,
  Flashlight,
  Hammer,
  Mic,
  MicOff,
  Moon,
  Settings,
  ShieldAlert,
  Skull,
  Sun,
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
  WeaponCategory,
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
}

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Crisp AAA white silhouette SVG for each firearm/melee class */
const WeaponSilhouetteSvg: React.FC<{ category: WeaponCategory; className?: string }> = ({
  category,
  className = 'w-28 h-8',
}) => {
  switch (category) {
    case 'sidearm':
      return (
        <svg viewBox="0 0 64 36" fill="currentColor" className={className} aria-hidden="true">
          <path d="M8 8h36v8H26l-3 15h-9l2-14H8V8zm36 2h6v4h-6v-4zm-24 6h5v4h-5v-4z" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 110 38" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 11h14v-3h26v3h22v2h18v3H74v3H58l3 14h-7l-4-14H37l-4 11h-7l2-11H12v-8z" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 130 34" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 17l18-5h28v-2h68v3H58v3h34v4H54l-6 4H26l-8 5-14-3v-9z" />
        </svg>
      );
    case 'marksman':
      return (
        <svg viewBox="0 0 140 38" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 16l20-3h18v-3h6V6h24v4h4v3h58v3H88v3H68l2 11h-8l-3-11H44l-5 12h-8l3-10H22l-18 4v-6z" />
        </svg>
      );
    case 'melee':
      return (
        <svg viewBox="0 0 74 28" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6 19l46-11c4-1 10-2 15-1 1 2 1 5-1 7-4 2-10 3-14 2L9 24c-3 1-5-3-3-5z" />
        </svg>
      );
    case 'assault':
    default:
      return (
        <svg viewBox="0 0 132 40" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 15l22-3h12v-3h14V7h16v2h18v3h40v3H96v3H76l4 15h-8l-5-14H50l-5 12h-8l3-11H24l-20 4v-6z" />
        </svg>
      );
  }
};

/** Crisp custom quick-use survival item icons matching the AAA hotbar */
const MedkitIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
    <rect x="13" y="6" width="14" height="5" rx="1.5" fill="none" stroke="#d1d5db" strokeWidth="2.4" />
    <rect x="6" y="10" width="28" height="22" rx="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1.5" />
    <rect x="17.5" y="14.5" width="5" height="13" rx="1" fill="#dc2626" />
    <rect x="13.5" y="18.5" width="13" height="5" rx="1" fill="#dc2626" />
  </svg>
);

const WaterBottleIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
    <rect x="16" y="4" width="8" height="4" rx="1" fill="#2563eb" />
    <path d="M16 8h8l2 5v20a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3V13l2-5z" fill="#60a5fa" stroke="#bfdbfe" strokeWidth="1.3" />
    <rect x="14" y="17" width="12" height="7" fill="#1d4ed8" />
    <path d="M17 13v18" stroke="#dbeafe" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
  </svg>
);

const CannedFoodIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
    <ellipse cx="20" cy="9" rx="10" ry="3" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
    <path d="M10 9v21c0 1.7 4.5 3 10 3s10-1.3 10-3V9" fill="#991b1b" stroke="#64748b" strokeWidth="1.2" />
    <rect x="10.5" y="14" width="19" height="11" fill="#b91c1c" />
    <circle cx="20" cy="19.5" r="4.2" fill="#f59e0b" />
    <ellipse cx="20" cy="30" rx="10" ry="2.8" fill="none" stroke="#94a3b8" strokeWidth="1.2" />
  </svg>
);

const TacticalAbilityIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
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
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
    <rect x="17" y="6" width="6" height="4" rx="1" fill="#94a3b8" />
    <path d="M23 7h5l2 5" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
    <circle cx="14" cy="9" r="2.2" fill="none" stroke="#e2e8f0" strokeWidth="1.4" />
    <ellipse cx="20" cy="22" rx="9" ry="11" fill="#4b5a3c" stroke="#84996c" strokeWidth="1.4" />
    <path d="M12 18h16M11.5 22h17M12 26h16M17 12v20M23 12v20" stroke="#2f3a25" strokeWidth="1.2" />
  </svg>
);

const TacticalBagIcon: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-8 h-8" aria-hidden="true">
    <path d="M15 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="#e5e7eb" strokeWidth="2.4" />
    <rect x="9" y="11" width="22" height="23" rx="4.5" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.5" />
    <rect x="13" y="21" width="14" height="9" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.4" />
    <line x1="14" y1="16" x2="26" y2="16" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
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
  activeMission,
  missionProgress,
  crewCommand,
  cameraMode,
  flashlightOn,
  mobileControls,
  mobileLayout,
  customizingMobileLayout,
  drivingControlMode,
  tiltSensitivity,
  weaponWheelOpen,
  dialogue,
  multiplayerRoomCode,
  voiceActive,
  voiceMuted,
  onSelectWeapon,
  onSwitchWeapon,
  onOpenWeaponWheel,
  onCloseWeaponWheel,
  onCrewCommand,
  onToggleCamera,
  onToggleFlashlight,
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
  onSkipHordeWarning,
  onDismissAssessment,
  onRallyToShelter,
  onRepairShelterFromAssessment,
  onTriggerPackedHorde,
}) => {
  const [rosterExpanded, setRosterExpanded] = useState(false);
  const [tacticalDrawerOpen, setTacticalDrawerOpen] = useState(false);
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
  const weaponTier = weaponLevels[weapon.id] || 1;
  const isNight = hud.timeOfDay < 5.5 || hud.timeOfDay > 19.5;
  const infectedCrew = hud.crew.find((c) => c.alive && c.infected);
  const showSniperScope =
    !hud.inVehicle &&
    weapon.category === 'marksman' &&
    cameraMode === 'first_person' &&
    hud.isAiming;

  // Cached portraits for all 11 survivors
  const portraits = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of CHARACTERS) {
      map[c.id] = getCharacterPortraitDataUrl(c);
    }
    return map;
  }, []);

  // Build ordered squad rows: Player first, then preferred companions (Maryjane, Victor, Vincent, etc.)
  const squadRows = useMemo(() => {
    const priorityIds = ['maryjane', 'victor', 'vincent', 'samantha', 'patrice', 'shiesty', 'pranyx', 'mk', 'lewis', 'abigail'];
    const sortedCrew = [...hud.crew].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      const pa = priorityIds.indexOf(a.id);
      const pb = priorityIds.indexOf(b.id);
      return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
    });

    const playerRow = {
      id: char.id,
      name: char.name,
      hp: hud.hp,
      maxHp: hud.maxHp,
      infected: hud.infected,
      alive: true,
      isPlayer: true,
    };

    const crewRows = sortedCrew.map((c) => ({
      id: c.id,
      name: c.name,
      hp: c.hp,
      maxHp: c.maxHp,
      infected: c.infected,
      alive: c.alive,
      isPlayer: false,
    }));

    return [playerRow, ...crewRows];
  }, [char.id, char.name, hud.crew, hud.hp, hud.infected, hud.maxHp]);

  const visibleSquad = rosterExpanded ? squadRows : squadRows.slice(0, 4);
  const hiddenSquadCount = Math.max(0, squadRows.length - 4);

  // Secondary quick-swap weapons (sidearm + melee/alternate) for top-right loadout box
  const ownedDefs = useMemo(
    () => EQUIPMENT.filter((e) => ownedEquipment.includes(e.id)),
    [ownedEquipment]
  );
  const secondaryTileWeapons = useMemo(() => {
    const others = ownedDefs.filter((e) => e.id !== weapon.id);
    const sidearmOrRanged =
      others.find((e) => e.category === 'sidearm') ||
      others.find((e) => e.slot === 'ranged') ||
      others[0];
    const meleeOrAlt =
      others.find((e) => e.id !== sidearmOrRanged?.id && e.slot === 'melee') ||
      others.find((e) => e.id !== sidearmOrRanged?.id);
    return [sidearmOrRanged, meleeOrAlt].filter(Boolean) as typeof EQUIPMENT;
  }, [ownedDefs, weapon.id]);

  // Quick-use item counts from live inventory
  const medkitQty = inventory.find((i) => i.itemId === 'medkit')?.quantity || 0;
  const waterQty = inventory.find((i) => i.itemId === 'bottled_water')?.quantity || 0;
  const foodQty = inventory.find((i) => i.itemId === 'canned_food')?.quantity || 0;
  const grenadeQty = inventory.find((i) => i.itemId === 'frag_grenade')?.quantity || 0;

  // Dynamic crosshair gap
  const reticleGap = hud.isAiming ? 4 : hud.isCrouching ? 7 : weapon.category === 'shotgun' ? 14 : 10;

  // Circular Radar Geometry
  const mapDiameter = 126;
  const mapRadius = mapDiameter / 2;
  const mapRange = 118;
  const playerArrowDeg = ((-hud.playerRotY * 180) / Math.PI + 360) % 360;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Infection Warning Border Vignette */}
      {(hud.infected || infectedCrew) && (
        <div className="fixed inset-0 pointer-events-none border-4 border-emerald-500/45" />
      )}

      {/* STAGE 2: CINEMATIC HORDE WARNING OVERLAY (Skippable Camera Pan) */}
      {hud.shelterDefence.phase === 'cinematic_warning' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
          <div className="w-full h-16 bg-black/92 border-b border-red-500/45 flex items-center justify-between px-6">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              <div>
                <div className="font-display text-lg font-bold tracking-wider text-red-400 uppercase leading-none">
                  Horde Approaching Outpost Haven — Wave {hud.shelterDefence.waveNumber}
                </div>
                <div className="text-[11px] font-mono-nums text-slate-300 mt-0.5">
                  Approaching from: {hud.shelterDefence.approachDirections.map((d) => d.toUpperCase()).join(' · ')}
                </div>
              </div>
            </div>
            <button
              onClick={onSkipHordeWarning}
              className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip Warning</span>
            </button>
          </div>
          <div className="w-full h-14 bg-black/92 border-t border-white/15 flex items-center justify-center px-6">
            <p className="text-xs text-slate-200 font-medium tracking-wide">
              All 10 survivors are scrambling to perimeter gates, walls, watchtowers, and the medical station.
            </p>
          </div>
        </div>
      )}

      {/* PACKED ZOMBIE HORDE ESCAPE PURSUIT BANNER */}
      {hud.hordeEscape?.active && hud.shelterDefence.phase !== 'cinematic_warning' && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(92vw,440px)] bg-[#170909]/94 border border-red-500/75 rounded-md px-3.5 py-2 pointer-events-none ${
            hud.shelterDefence.phase === 'warning' || hud.shelterDefence.phase === 'under_attack'
              ? 'top-[106px]'
              : 'top-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-display font-bold tracking-wider text-red-400 uppercase">
              <Skull className="w-3.5 h-3.5 text-red-400" />
              PACKED HORDE PURSUIT
            </span>
            <span className="font-mono-nums text-[11px] font-bold text-amber-300">
              {hud.hordeEscape.remaining}/{hud.hordeEscape.total} Zombies · {hud.hordeEscape.nearestDist}m / {hud.hordeEscape.escapeGoalDist}m
            </span>
          </div>
          <div className="mt-1 h-1.5 bg-black/80 border border-white/10 rounded-sm overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 transition-all duration-150"
              style={{
                width: `${Math.max(4, Math.min(100, (hud.hordeEscape.nearestDist / Math.max(1, hud.hordeEscape.escapeGoalDist)) * 100))}%`,
              }}
            />
          </div>
          <div className="mt-1 text-[10px] font-medium text-slate-200 flex items-center justify-between">
            <span>
              {hud.hordeEscape.inCarTogether
                ? 'SQUAD IN VEHICLE — Floor it to outrun the horde!'
                : hud.inVehicle
                  ? 'Drive fast & clear 95m — teammates can press E to hop in!'
                  : 'Get in the same vehicle together and drive 95m away to escape!'}
            </span>
          </div>
        </div>
      )}

      {/* STAGES 1 & 3-8: SHELTER UNDER ATTACK / PERIMETER ALARM TACTICAL BANNER */}
      {(hud.shelterDefence.phase === 'warning' || hud.shelterDefence.phase === 'under_attack') && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,440px)] bg-[#0e1318]/94 border border-red-500/70 rounded-md px-3.5 py-2.5 shadow-lg pointer-events-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-display text-sm sm:text-base font-bold tracking-wider uppercase text-red-400 leading-none truncate">
                  {hud.shelterDefence.phase === 'warning'
                    ? `PERIMETER ALARM — WAVE ${hud.shelterDefence.waveNumber} (${hud.shelterDefence.warningSecondsLeft}s)`
                    : `SHELTER UNDER ATTACK — WAVE ${hud.shelterDefence.waveNumber}`}
                </div>
                <div className="text-[10px] font-mono-nums text-slate-300 mt-0.5 truncate">
                  Approaches: {hud.shelterDefence.approachDirections.map((d) => d.toUpperCase()).join(' · ')}
                  {hud.shelterDefence.areas.breachedDirections.length > 0 && (
                    <span className="ml-2 text-red-400 font-bold">
                      BREACHED: {hud.shelterDefence.areas.breachedDirections.map((d) => d.toUpperCase()).join(', ')}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-nums text-xs font-bold text-amber-300">
                {hud.shelterDefence.zombiesRemaining}/{hud.shelterDefence.zombiesTotal}
              </span>
              <button
                onClick={onRallyToShelter}
                className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-[10px] uppercase rounded cursor-pointer"
                title="Order all crew to defend Outpost Haven"
              >
                Rally
              </button>
            </div>
          </div>

          {/* 4 Vital Shelter Areas Integrity Strip */}
          <div className="grid grid-cols-4 gap-1.5 mt-2">
            {[
              { lbl: 'Gate', hp: hud.shelterDefence.areas.gateHp, max: hud.shelterDefence.areas.gateMaxHp },
              { lbl: 'Walls', hp: hud.shelterDefence.areas.wallsHp, max: hud.shelterDefence.areas.wallsMaxHp },
              { lbl: 'Med Bay', hp: hud.shelterDefence.areas.medicalHp, max: hud.shelterDefence.areas.medicalMaxHp },
              { lbl: 'Storage', hp: hud.shelterDefence.areas.storageHp, max: hud.shelterDefence.areas.storageMaxHp },
            ].map((s) => {
              const pct = Math.max(0, Math.min(100, Math.round((s.hp / Math.max(1, s.max)) * 100)));
              const col = pct > 55 ? 'bg-emerald-500' : pct > 25 ? 'bg-amber-400' : 'bg-red-500';
              return (
                <div key={s.lbl} className="bg-black/60 border border-white/10 rounded px-1.5 py-1">
                  <div className="flex items-center justify-between text-[9px] font-mono-nums text-slate-300">
                    <span>{s.lbl}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="mt-0.5 h-1 bg-black/80 rounded-sm overflow-hidden">
                    <div className={`h-full ${col}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RARE TOWERING BOSS ZOMBIE HEALTH BAR */}
      {hud.nearbyBoss && hud.shelterDefence.phase !== 'cinematic_warning' && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(86vw,380px)] bg-[#0e1318]/94 border border-red-500/75 rounded-md px-3.5 py-2 pointer-events-none ${
            hud.shelterDefence.phase === 'warning' || hud.shelterDefence.phase === 'under_attack'
              ? 'top-[106px]'
              : 'top-3.5'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="flex items-center gap-1.5 font-display font-bold tracking-wider text-red-400 uppercase">
              <Skull className="w-3.5 h-3.5" />
              {hud.nearbyBoss.name}
            </span>
            <span className="font-mono-nums text-[11px] font-bold text-white">
              {hud.nearbyBoss.hp} / {hud.nearbyBoss.maxHp}
            </span>
          </div>
          <div className="h-2 bg-black/80 border border-white/15 rounded-sm overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-red-700 via-red-500 to-amber-500 transition-all duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.nearbyBoss.hp / Math.max(1, hud.nearbyBoss.maxHp)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* STAGE 9: POST-ATTACK DAMAGE ASSESSMENT & REPAIR MODAL */}
      {hud.shelterDefence.phase === 'assessment' && hud.shelterDefence.lastSummary && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/72 pointer-events-auto">
          <div className="w-full max-w-md bg-[#0e1318] border border-amber-500/50 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                  Outpost Haven Survived
                </div>
                <h3 className="font-display text-2xl font-bold text-white leading-tight">
                  Wave {hud.shelterDefence.lastSummary.waveNumber} Damage Assessment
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
                <div className="text-slate-400 text-[10px] uppercase">Bosses Defeated</div>
                <div className="font-mono-nums text-lg font-bold text-amber-400 mt-0.5">
                  {hud.shelterDefence.lastSummary.bossesDefeated}
                </div>
              </div>
              <div className="p-2.5 bg-[#141a22] border border-white/10 rounded">
                <div className="text-slate-400 text-[10px] uppercase">Structural Damage</div>
                <div
                  className={`font-mono-nums text-lg font-bold mt-0.5 ${
                    hud.shelterDefence.lastSummary.breached ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {hud.shelterDefence.lastSummary.damageTakenPct}%
                  {hud.shelterDefence.lastSummary.breached ? ' (Breached)' : ''}
                </div>
              </div>
              <div className="p-2.5 bg-[#141a22] border border-white/10 rounded">
                <div className="text-slate-400 text-[10px] uppercase">Salvage Earned</div>
                <div className="font-mono-nums text-sm font-bold text-teal-300 mt-1">
                  +${hud.shelterDefence.lastSummary.rewardMoney} · +{hud.shelterDefence.lastSummary.rewardScrap} Scrap
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed bg-[#141a22] border-l-2 border-amber-500 px-3 py-2 rounded-r">
              “{hud.shelterDefence.lastSummary.crewNote}”
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={onDismissAssessment}
                className="px-3.5 py-2 bg-[#1a222c] hover:bg-[#242f3d] text-slate-200 text-xs font-semibold rounded cursor-pointer"
              >
                Continue Exploring
              </button>
              <button
                onClick={onRepairShelterFromAssessment}
                className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] text-xs font-bold rounded cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Repair & Upgrade Shelter</span>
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
          <div className="absolute top-1/2 -translate-y-1/2 left-[calc(50%-64px)] w-12 h-0.5 bg-black/90" />
          <div className="absolute top-1/2 -translate-y-1/2 left-[calc(50%+16px)] w-12 h-0.5 bg-black/90" />
          <div className="absolute left-1/2 -translate-x-1/2 top-[calc(50%+24px)] w-0.5 h-10 bg-black/90" />
          <div className="absolute bottom-[28%] left-1/2 -translate-x-1/2 text-[10px] font-mono-nums text-emerald-400/90 tracking-widest">
            OPTIC 4.0X · {weapon.caliberLabel}
          </div>
        </div>
      )}

      {/* Dynamic Tactical Reticle (on foot OR vehicle passenger shooting out window) */}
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

            {/* Crisp Diagonal X Hitmarker Flash (Red/Gold on Headshot Crit) */}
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

          {hitFlash.active && hitFlash.crit && (
            <span className="mt-0.5 text-[10px] font-display font-bold tracking-widest uppercase text-red-400 drop-shadow">
              HEADSHOT x2
            </span>
          )}

          {hud.reloading && (
            <div className="mt-1 flex flex-col items-center gap-0.5">
              <div className="w-16 h-1 bg-black/80 border border-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                />
              </div>
              <span className="text-[9px] font-mono-nums uppercase tracking-wider text-amber-300 font-bold">
                Reloading
              </span>
            </div>
          )}
        </div>
      )}

      {/* TOP HUD ROW: Squad Roster + Mission Tracker (Left) | Weapon Loadout + Circular Radar + Settings (Right) */}
      <div className="flex items-start justify-between p-2.5 sm:p-3.5 gap-3">
        {/* LEFT CLUSTER: Squad Portraits + Main Mission Tracker */}
        <div className="flex items-start gap-3 sm:gap-5 max-w-[60vw]">
          {/* TOP-LEFT SQUAD ROSTER */}
          <div className="pointer-events-auto flex flex-col gap-1.5 w-[144px] sm:w-[162px]">
            <div
              className={`flex flex-col gap-1.5 ${
                rosterExpanded ? 'max-h-[46vh] overflow-y-auto pr-1' : ''
              }`}
            >
              {visibleSquad.map((member) => {
                const hpPct = Math.max(0, Math.min(100, (member.hp / Math.max(1, member.maxHp)) * 100));
                const hpColor = !member.alive
                  ? 'bg-slate-600'
                  : member.infected
                    ? 'bg-emerald-400'
                    : hpPct > 55
                      ? 'bg-[#76b926]'
                      : hpPct > 28
                        ? 'bg-amber-400'
                        : 'bg-red-500';

                return (
                  <div
                    key={member.id}
                    className={`flex items-center gap-2 pr-1.5 py-0.5 rounded bg-gradient-to-r from-[#090c10]/78 via-[#090c10]/55 to-transparent ${
                      !member.alive ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-[3px] overflow-hidden border border-white/30 bg-[#141920] shrink-0">
                      <img
                        src={portraits[member.id]}
                        alt={member.name}
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                      {member.infected && (
                        <div className="absolute inset-0 border-2 border-emerald-400 pointer-events-none" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 leading-none mb-1">
                        <span className="text-[12px] sm:text-[13px] font-semibold text-white truncate drop-shadow-sm">
                          {member.name}
                        </span>
                        {member.isPlayer && (
                          <span className="text-[10px] font-mono-nums text-amber-300 font-semibold">
                            ${money}
                          </span>
                        )}
                      </div>
                      <div className="h-[5px] bg-black/70 border border-white/15 rounded-[1px] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${hpColor}`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                      {member.isPlayer && (
                        <div className="mt-[2px] h-[2.5px] bg-black/60 rounded-[1px] overflow-hidden">
                          <div
                            className="h-full bg-amber-400/90 transition-all duration-150"
                            style={{
                              width: `${Math.max(0, Math.min(100, (hud.stamina / Math.max(1, hud.maxStamina)) * 100))}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* +6 more... Squad Expander */}
            {hiddenSquadCount > 0 && (
              <button
                onClick={() => setRosterExpanded((v) => !v)}
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#090c10]/65 hover:bg-[#141a22]/85 border border-white/15 text-[11px] font-semibold text-slate-200 w-fit cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-slate-300" />
                <span>{rosterExpanded ? 'Show less' : `+${hiddenSquadCount} more...`}</span>
              </button>
            )}

            {/* Compact Survival Vitals & Day/Clock Micro Strip */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 px-2 py-1 rounded bg-[#090c10]/65 border border-white/10 text-[10px] font-mono-nums text-slate-300 w-fit">
              <span className={hud.hunger < 30 ? 'text-amber-400 font-bold' : ''}>
                F {hud.hunger}%
              </span>
              <span className={hud.thirst < 30 ? 'text-sky-300 font-bold' : ''}>
                W {hud.thirst}%
              </span>
              <span className="flex items-center gap-1 text-slate-100">
                {hud.weather === 'rain' ? (
                  <CloudRain className="w-3 h-3 text-sky-400" />
                ) : isNight ? (
                  <Moon className="w-3 h-3 text-indigo-300" />
                ) : (
                  <Sun className="w-3 h-3 text-amber-400" />
                )}
                D{hud.dayCount} {formatClock(hud.timeOfDay)}
              </span>
            </div>

            {/* Emergency Infection Alerts */}
            {hud.infected && (
              <div className="p-2 bg-emerald-950/90 border border-emerald-400/60 rounded text-[10px] text-emerald-100">
                <div className="flex items-center justify-between font-bold">
                  <span className="flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-emerald-400" />
                    INFECTED
                  </span>
                  <span className="font-mono-nums text-white">{hud.infectionTimer}s</span>
                </div>
                <div className="text-[9px] text-emerald-300 mt-0.5">
                  Use Antidote or reach St. Mercy Hospital!
                </div>
              </div>
            )}

            {infectedCrew && (
              <div className="p-2 bg-red-950/90 border border-red-400/60 rounded text-[10px] text-red-100">
                <div className="flex items-center justify-between font-bold">
                  <span>{infectedCrew.name} INFECTED</span>
                  <span className="font-mono-nums text-white">{infectedCrew.infectionTimer}s</span>
                </div>
                <div className="text-[9px] text-red-300 mt-0.5">
                  Synthesize Antidote at Hospital Lab!
                </div>
              </div>
            )}
          </div>

          {/* TOP-LEFT-CENTER MAIN MISSION TRACKER */}
          <div className="hidden sm:flex flex-col items-start gap-2 max-w-[270px] md:max-w-[330px]">
            <button
              onClick={onOpenMissions}
              className="pointer-events-auto text-left px-3 py-2 rounded bg-gradient-to-r from-[#090c10]/76 via-[#090c10]/52 to-transparent hover:from-[#121820]/88 border-l-2 border-amber-400/90 cursor-pointer"
              title="Open Story Missions (M)"
            >
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-amber-400 leading-tight">
                <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-amber-400 text-[#090c10] text-[10px] font-extrabold leading-none">
                  !
                </span>
                <span>Main Mission</span>
                {multiplayerRoomCode && (
                  <span className="ml-1 text-[10px] font-mono-nums text-sky-300">
                    · ROOM {multiplayerRoomCode}
                  </span>
                )}
              </div>

              {activeMission ? (
                <div className="mt-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold text-white leading-tight drop-shadow-sm">
                    <span className="text-amber-400 text-xs">◇</span>
                    <span>{activeMission.title}</span>
                  </div>
                  <div className="flex items-center gap-2 pl-4 text-[11px] text-slate-200 font-mono-nums">
                    {hud.objectiveDistance !== null && (
                      <span className="text-slate-100 font-semibold">
                        • {hud.objectiveDistance}m
                      </span>
                    )}
                    <span className="text-slate-300 truncate">
                      {activeMission.objective} ({Math.min(missionProgress, activeMission.requiredCount)}/
                      {activeMission.requiredCount})
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-200">{hud.districtName}</div>
              )}
            </button>

            {dialogue && (
              <div className="pointer-events-auto bg-[#090c10]/86 border border-amber-500/35 rounded px-3 py-1.5 text-xs text-slate-100 max-w-sm">
                <span className="font-bold text-amber-400 mr-1.5">{dialogue.speaker}:</span>
                <span>“{dialogue.text}”</span>
              </div>
            )}
          </div>
        </div>

        {/* TOP-RIGHT CLUSTER: Weapon Loadout Box + Circular Radar Minimap + Settings Gear */}
        <div className="pointer-events-auto flex items-start gap-2.5 sm:gap-3">
          {/* WEAPON LOADOUT BOX (Visible on foot or as vehicle passenger) */}
          {(!hud.inVehicle || !hud.inVehicle.isDriver) && (
            <div className="flex flex-col gap-1 w-[132px] sm:w-[154px]">
              {/* Primary Equipped Weapon Silhouette + Ammo */}
              <button
                onClick={() => (weapon.slot === 'ranged' ? onTriggerReload() : onOpenWeaponWheel())}
                className="w-full bg-[#090d12]/72 hover:bg-[#131a23]/85 border border-white/25 rounded-[4px] px-2.5 py-1.5 text-left cursor-pointer"
                title={`${weapon.name} (Tier ${weaponTier}) · Click to Reload or press G for Wheel`}
              >
                <div className="flex items-center justify-between gap-1">
                  <WeaponSilhouetteSvg
                    category={weapon.category}
                    className="w-24 sm:w-28 h-7 text-white/95"
                  />
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    {hud.isAiming && (
                      <span className="text-[8px] font-bold text-amber-300 tracking-wider">ADS</span>
                    )}
                    {hud.isCrouching && (
                      <span className="text-[8px] font-bold text-sky-300 tracking-wider">CRH</span>
                    )}
                  </div>
                </div>

                <div className="flex items-baseline justify-between mt-0.5">
                  {weapon.slot === 'melee' ? (
                    <span className="font-mono-nums text-sm font-bold text-amber-400">MELEE</span>
                  ) : (
                    <div className="flex items-baseline gap-1 font-mono-nums leading-none">
                      <span
                        className={`text-lg font-bold ${
                          hud.ammo === 0
                            ? 'text-red-400'
                            : hud.ammo <= Math.ceil(hud.maxAmmo * 0.25)
                              ? 'text-amber-300'
                              : 'text-white'
                        }`}
                      >
                        {hud.ammo}
                      </span>
                      <span className="text-[11px] text-slate-300">/ {hud.maxAmmo}</span>
                    </div>
                  )}
                  <span className="text-[9px] text-slate-400 font-mono-nums truncate max-w-[58px]">
                    T{weaponTier} · {weapon.shortName.split(' ')[0]}
                  </span>
                </div>

                {hud.reloading && (
                  <div className="mt-1 h-1 bg-black/70 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-75"
                      style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                    />
                  </div>
                )}
              </button>

              {/* Secondary Quick-Switch Silhouette Tiles (Pistol & Melee/Alt) */}
              {secondaryTileWeapons.length > 0 && (
                <div className="grid grid-cols-2 gap-1">
                  {secondaryTileWeapons.map((alt) => (
                    <button
                      key={alt.id}
                      onClick={() => onSelectWeapon(alt.id)}
                      className="bg-[#090d12]/65 hover:bg-[#161e28]/85 border border-white/20 rounded-[4px] px-1.5 py-1 flex flex-col items-center justify-center cursor-pointer"
                      title={`Switch to ${alt.name}`}
                    >
                      <WeaponSilhouetteSvg
                        category={alt.category}
                        className="w-11 h-5 text-slate-200/90"
                      />
                      <span className="text-[9px] font-mono-nums text-slate-300 leading-none mt-0.5">
                        {alt.slot === 'melee' ? 'MELEE' : `${alt.magSize}/${alt.magSize * 3}`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CIRCULAR TACTICAL RADAR MINIMAP + SETTINGS GEAR */}
          <div className="relative flex flex-col items-center gap-1">
            <div
              className="relative rounded-full bg-[#0d1410]/82 border border-white/40 overflow-hidden shadow-lg"
              style={{ width: mapDiameter, height: mapDiameter }}
            >
              {/* Radar Rings & Street Grid Crosshairs */}
              <div className="absolute inset-[14px] rounded-full border border-white/12 pointer-events-none" />
              <div className="absolute inset-[34px] rounded-full border border-white/10 pointer-events-none" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/12 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/12 pointer-events-none" />
              <div
                className="absolute inset-x-0 top-1/2 h-px bg-white/8 pointer-events-none"
                style={{ transform: 'rotate(45deg)' }}
              />
              <div
                className="absolute inset-x-0 top-1/2 h-px bg-white/8 pointer-events-none"
                style={{ transform: 'rotate(-45deg)' }}
              />

              {/* Radar Blips Clamped Inside Circle */}
              {hud.blips.map((b, i) => {
                const dx = ((b.x - hud.playerX) / mapRange) * mapRadius;
                const dz = ((b.z - hud.playerZ) / mapRange) * mapRadius;
                if (Math.hypot(dx, dz) > mapRadius - 5) return null;
                let color = '#ef4444';
                let size = 4.5;
                if (b.kind === 'crew') {
                  color = '#38bdf8';
                  size = 5;
                } else if (b.kind === 'remote') {
                  color = '#a855f7';
                  size = 6;
                } else if (b.kind === 'vehicle') {
                  color = '#e2e8f0';
                  size = 4.5;
                } else if (b.kind === 'shelter') {
                  color = '#22c55e';
                  size = 6.5;
                } else if (b.kind === 'objective') {
                  color = '#f59e0b';
                  size = 7.5;
                } else if (b.kind === 'airdrop') {
                  color = '#34d399';
                  size = 8;
                } else if (b.kind === 'boss') {
                  color = '#dc2626';
                  size = 7.5;
                }
                return (
                  <div
                    key={i}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                      b.kind === 'airdrop' ? 'rotate-45 rounded-[1px] ring-1 ring-white/80' : 'rounded-full'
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

              {/* Directional Player Navigation Arrow */}
              <svg
                viewBox="0 0 20 20"
                className="absolute left-1/2 top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{ transform: `translate(-50%, -50%) rotate(${playerArrowDeg}deg)` }}
                aria-hidden="true"
              >
                <polygon points="10,2 16,17 10,13.5 4,17" fill="#ffffff" stroke="#090c10" strokeWidth="1.2" />
              </svg>

              {/* North Compass Label */}
              <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-bold text-white/90 font-mono-nums leading-none">
                N
              </span>
            </div>

            {/* Settings Gear Button Tucked at Upper-Right of Radar */}
            <button
              onClick={onOpenPause}
              className="absolute -top-1 -right-1 w-8 h-8 rounded-full bg-[#0a0e13]/85 hover:bg-[#19222d] border border-white/35 text-white flex items-center justify-center cursor-pointer"
              title="Settings & Menu (Esc)"
              aria-label="Open Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Compact Kills Counter Under Radar */}
            <div className="text-[10px] text-slate-200 bg-[#090d12]/72 px-2 py-0.5 rounded border border-white/15 font-mono-nums">
              Kills {hud.kills} · {hud.districtName.split(' ')[0]}
            </div>

            {hud.airdropActive && (
              <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300 bg-[#071610]/85 px-2 py-0.5 rounded border border-emerald-400/50 font-mono-nums">
                Air-Drop Active
              </div>
            )}

            {hud.comboCount >= 2 && (
              <div className="w-full max-w-[126px] bg-[#160b09]/88 border border-amber-500/60 rounded px-2 py-1 text-center">
                <div className="font-display text-xs font-bold tracking-wider text-amber-300 leading-none tabular-nums">
                  {hud.comboCount}x STREAK
                </div>
                <div className="mt-1 h-1 bg-black/70 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-100"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.comboTimer / 6.2) * 100))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Contextual Interaction Prompt (E) */}
      {hud.nearbyPrompt && !hud.inVehicle && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            onClick={onTriggerInteract}
            className="flex items-center gap-3 px-4 py-2 bg-[#0a0e13]/92 hover:bg-[#18212c] border border-amber-400/70 rounded-md text-left cursor-pointer"
          >
            <span className="px-2 py-0.5 bg-amber-500 text-[#0B0E11] font-mono-nums font-bold text-xs rounded-sm">
              E
            </span>
            <div>
              <div className="text-sm font-semibold text-white leading-tight">
                {hud.nearbyPrompt.label}
              </div>
              {hud.nearbyPrompt.sublabel && (
                <div className="text-[11px] text-slate-300">{hud.nearbyPrompt.sublabel}</div>
              )}
            </div>
          </button>
        </div>
      )}

      {/* DEDICATED VEHICLE CONTROLS OVERLAY */}
      {hud.inVehicle && (
        <VehicleControlsOverlay
          vehicle={hud.inVehicle}
          controlMode={drivingControlMode}
          tiltSensitivity={tiltSensitivity}
          hordeEscapeActive={Boolean(hud.hordeEscape?.active)}
          onChangeControlMode={onChangeDrivingMode}
          onVehicleInput={onVehicleInput}
          onToggleVehicleCamera={onToggleVehicleCamera}
          onHonkHorn={onHonkHorn}
          onRefuel={onRefuelVehicle}
          onRepair={onRepairVehicle}
          onTriggerPackedHorde={onTriggerPackedHorde}
          onExitVehicle={onTriggerInteract}
        />
      )}

      {/* TRANSLUCENT CIRCULAR MOBILE PLAYER CONTROLS */}
      {!hud.inVehicle && (mobileControls || customizingMobileLayout) && (
        <MobileControls
          hud={hud}
          layout={mobileLayout}
          customizing={customizingMobileLayout}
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
          onThrowGrenade={onThrowGrenade}
          grenadeCount={grenadeQty}
          onOpenInventory={onOpenInventory}
        />
      )}

      {/* RADIAL WEAPON SELECTION WHEEL */}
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

      {/* BOTTOM-CENTER QUICK-USE SURVIVAL HOTBAR + EXPANDABLE TACTICAL DRAWER */}
      {!hud.inVehicle && !customizingMobileLayout && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none max-w-[94vw]">
          {/* Expandable Tactical Drawer (Crew Commands, Shelter, Story, Camera, Flashlight, Weapons, MP) */}
          {tacticalDrawerOpen && (
            <div className="pointer-events-auto bg-[#0a0e13]/92 border border-white/20 rounded-md px-3 py-2 flex flex-wrap items-center justify-center gap-2 max-w-[min(860px,94vw)]">
              {/* Quick Weapon Slots */}
              <div className="flex items-center gap-1 flex-wrap">
                {EQUIPMENT.map((eq, idx) => {
                  if (!ownedEquipment.includes(eq.id)) return null;
                  return (
                    <button
                      key={eq.id}
                      onClick={() => onSelectWeapon(eq.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer border ${
                        eq.id === weapon.id
                          ? 'bg-amber-500 text-[#0B0E11] border-amber-300 font-bold'
                          : 'bg-[#161e28] text-slate-200 border-white/10 hover:text-white'
                      }`}
                    >
                      <span className="font-mono-nums opacity-70 mr-1">{idx + 1}</span>
                      {eq.shortName.split(' ')[0]}
                    </button>
                  );
                })}
                <button
                  onClick={onOpenWeaponWheel}
                  className="flex items-center gap-1 px-2 py-1 bg-[#161e28] hover:bg-[#222d3a] text-amber-300 border border-amber-500/35 rounded text-[11px] font-semibold cursor-pointer"
                  title="Weapon Wheel (G)"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Wheel</span>
                </button>
                <button
                  onClick={onToggleCrouch}
                  className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer border ${
                    hud.isCrouching
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-[#161e28] text-slate-200 border-white/10 hover:text-white'
                  }`}
                >
                  Crouch
                </button>
              </div>

              {/* Crew Orders (F1-F5) */}
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'follow', label: 'F1 Follow' },
                    { id: 'stay', label: 'F2 Stay' },
                    { id: 'search', label: 'F3 Search' },
                    { id: 'shelter', label: 'F4 Shelter' },
                    { id: 'protect', label: 'F5 Protect' },
                  ] as { id: CrewCommand; label: string }[]
                ).map((cmd) => (
                  <button
                    key={cmd.id}
                    onClick={() => onCrewCommand(cmd.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      crewCommand === cmd.id
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#161e28] text-slate-300 hover:text-white'
                    }`}
                  >
                    {cmd.label}
                  </button>
                ))}
              </div>

              {/* Tactical Utilities */}
              <div className="flex items-center gap-1">
                <button
                  onClick={onToggleFlashlight}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer ${
                    flashlightOn
                      ? 'bg-amber-500 text-[#0B0E11] font-bold'
                      : 'bg-[#161e28] text-slate-300'
                  }`}
                  title="Flashlight (F)"
                >
                  <Flashlight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={onToggleCamera}
                  className="flex items-center gap-1 px-2 py-1 bg-[#161e28] hover:bg-[#222d3a] text-slate-200 rounded text-xs cursor-pointer"
                  title="Switch 3P / 1P Camera (V)"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{cameraMode === 'third_person' ? '3P' : '1P'}</span>
                </button>
                <button
                  onClick={onOpenShelter}
                  className="flex items-center gap-1 px-2 py-1 bg-[#161e28] hover:bg-[#222d3a] text-slate-200 rounded text-xs cursor-pointer"
                  title="Shelter Builder (B)"
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>Shelter</span>
                </button>
                <button
                  onClick={onOpenMissions}
                  className="flex items-center gap-1 px-2 py-1 bg-[#161e28] hover:bg-[#222d3a] text-slate-200 rounded text-xs cursor-pointer"
                  title="Story Missions (M)"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Story</span>
                </button>
                <button
                  onClick={onOpenMultiplayer}
                  className="flex items-center gap-1 px-2 py-1 bg-[#161e28] hover:bg-[#222d3a] text-slate-200 rounded text-xs cursor-pointer"
                  title="Multiplayer Lobby"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Co-op</span>
                </button>
                {onTriggerPackedHorde && !hud.hordeEscape?.active && (
                  <button
                    onClick={onTriggerPackedHorde}
                    className="flex items-center gap-1 px-2 py-1 bg-red-950/85 hover:bg-red-800 border border-red-500/45 text-red-200 rounded text-xs font-semibold cursor-pointer"
                    title="Spawn a packed zombie horde behind your squad to escape by car"
                  >
                    <Skull className="w-3.5 h-3.5 text-red-400" />
                    <span>Horde Chase</span>
                  </button>
                )}
                {multiplayerRoomCode && (
                  <button
                    onClick={onToggleVoiceMic}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer ${
                      voiceActive && !voiceMuted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#161e28] text-slate-300'
                    }`}
                    title="Proximity Voice Mic"
                  >
                    {voiceActive && !voiceMuted ? (
                      <Mic className="w-3.5 h-3.5" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 5-SLOT AAA SURVIVAL HOTBAR + COMPACT TACTICAL DRAWER TOGGLE */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {/* Slot 1: Medkit */}
            <button
              onClick={() => onQuickUseItem('medkit')}
              disabled={medkitQty === 0}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                medkitQty > 0
                  ? 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-amber-400/75'
                  : 'bg-[#0a0d12]/50 border-white/12 opacity-55 cursor-not-allowed'
              }`}
              title={`Use Medkit (${medkitQty} left)`}
            >
              <MedkitIcon />
              <span className="absolute bottom-0.5 right-1.5 text-[11px] font-mono-nums font-bold text-white drop-shadow">
                {medkitQty}
              </span>
            </button>

            {/* Slot 2: Bottled Water */}
            <button
              onClick={() => onQuickUseItem('bottled_water')}
              disabled={waterQty === 0}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                waterQty > 0
                  ? 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-sky-400/75'
                  : 'bg-[#0a0d12]/50 border-white/12 opacity-55 cursor-not-allowed'
              }`}
              title={`Drink Bottled Water (${waterQty} left)`}
            >
              <WaterBottleIcon />
              <span className="absolute bottom-0.5 right-1.5 text-[11px] font-mono-nums font-bold text-white drop-shadow">
                {waterQty}
              </span>
            </button>

            {/* Slot 3: Canned Food */}
            <button
              onClick={() => onQuickUseItem('canned_food')}
              disabled={foodQty === 0}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                foodQty > 0
                  ? 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-amber-400/75'
                  : 'bg-[#0a0d12]/50 border-white/12 opacity-55 cursor-not-allowed'
              }`}
              title={`Eat Canned Food (${foodQty} left)`}
            >
              <CannedFoodIcon />
              <span className="absolute bottom-0.5 right-1.5 text-[11px] font-mono-nums font-bold text-white drop-shadow">
                {foodQty}
              </span>
            </button>

            {/* Slot 4: Character Special Ability [Q] */}
            <button
              onClick={onTriggerAbility}
              disabled={hud.abilityCooldown > 0}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                hud.abilityCooldown > 0
                  ? 'bg-[#0a0d12]/55 border-white/15 opacity-60'
                  : 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-emerald-400/80'
              }`}
              title={`${char.abilityName} (Q)`}
            >
              <TacticalAbilityIcon />
              <span className="absolute bottom-0.5 right-1.5 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {hud.abilityCooldown > 0 ? `${hud.abilityCooldown}s` : 'Q'}
              </span>
            </button>

            {/* Slot 5: Frag Grenade [G] */}
            <button
              onClick={() => onThrowGrenade?.()}
              disabled={grenadeQty === 0}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                grenadeQty > 0
                  ? 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-orange-400/85'
                  : 'bg-[#0a0d12]/50 border-white/12 opacity-55 cursor-not-allowed'
              }`}
              title={`Throw Frag Grenade [G] (${grenadeQty} left)`}
            >
              <FragGrenadeIcon />
              <span className="absolute top-0.5 left-1.5 text-[9px] font-mono-nums font-bold text-orange-300/90">
                G
              </span>
              <span className="absolute bottom-0.5 right-1.5 text-[11px] font-mono-nums font-bold text-white drop-shadow">
                {grenadeQty}
              </span>
            </button>

            {/* Slot 6: Tactical Dodge Roll [Z] */}
            <button
              onClick={() => onTriggerDodge?.()}
              disabled={hud.dodgeCooldown > 0 || hud.stamina < 22}
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] border flex items-center justify-center cursor-pointer transition-colors ${
                hud.isDodging
                  ? 'bg-sky-600/80 border-sky-300 text-white'
                  : hud.dodgeCooldown > 0 || hud.stamina < 22
                    ? 'bg-[#0a0d12]/50 border-white/12 opacity-55 cursor-not-allowed'
                    : 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 hover:border-sky-400/80 text-sky-300'
              }`}
              title="Tactical Combat Dodge Roll (Z)"
            >
              <Wind className="w-5 h-5" />
              <span className="absolute bottom-0.5 right-1.5 text-[10px] font-mono-nums font-bold text-white drop-shadow">
                {hud.dodgeCooldown > 0 ? `${hud.dodgeCooldown.toFixed(1)}` : 'Z'}
              </span>
            </button>

            {/* Slot 7: Tactical Backpack / Armory [I] */}
            <button
              onClick={onOpenInventory}
              className="relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[5px] bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border border-white/25 hover:border-amber-400/75 flex items-center justify-center cursor-pointer transition-colors"
              title="Open Backpack & Armory (I)"
            >
              <TacticalBagIcon />
            </button>

            {/* Subtle Tactical Drawer Toggle for Crew Commands / Shelter / Story / Co-op */}
            <button
              onClick={() => setTacticalDrawerOpen((o) => !o)}
              className={`w-9 h-12 sm:h-[52px] rounded-[5px] border flex flex-col items-center justify-center text-[9px] font-semibold cursor-pointer transition-colors ${
                tacticalDrawerOpen
                  ? 'bg-amber-500 border-amber-300 text-[#090c10]'
                  : 'bg-[#0a0d12]/72 hover:bg-[#171f29]/88 border-white/25 text-slate-200'
              }`}
              title="Crew Orders, Shelter, Story & Co-op"
            >
              {tacticalDrawerOpen ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
              <span>CMD</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
