import React from 'react';
import {
  AlertTriangle,
  BedDouble,
  Hammer,
  HeartPulse,
  Shield,
  ShieldAlert,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { SHELTER_UPGRADES } from '../game/data';
import { CrewMemberStatus, ShelterDefenceHudState } from '../game/types';

interface ShelterModalProps {
  upgrades: Record<string, number>;
  materialsCount: number;
  money: number;
  hasAntidote: boolean;
  crew: CrewMemberStatus[];
  discount: number;
  shelterDefence: ShelterDefenceHudState;
  hordeWavesSurvived: number;
  eventMemory: string[];
  onBuildUpgrade: (upgradeId: string) => void;
  onRepairShelter: () => void;
  onTriggerHordeAttack: () => void;
  onRestAndHeal: () => void;
  onCureCrew: (crewId: string) => void;
  onClose: () => void;
}

export const ShelterModal: React.FC<ShelterModalProps> = ({
  upgrades,
  materialsCount,
  money,
  hasAntidote,
  crew,
  discount,
  shelterDefence,
  hordeWavesSurvived,
  eventMemory,
  onBuildUpgrade,
  onRepairShelter,
  onTriggerHordeAttack,
  onRestAndHeal,
  onCureCrew,
  onClose,
}) => {
  const { areas, phase, waveNumber, nextAttackSeconds } = shelterDefence;
  const totalHp = areas.gateHp + areas.wallsHp + areas.medicalHp + areas.storageHp;
  const totalMax = areas.gateMaxHp + areas.wallsMaxHp + areas.medicalMaxHp + areas.storageMaxHp;
  const needsRepair = totalHp < totalMax - 2;
  const overallPct = Math.round((totalHp / Math.max(1, totalMax)) * 100);
  const attackInProgress =
    phase === 'warning' || phase === 'cinematic_warning' || phase === 'under_attack';

  const vitalBars = [
    { label: 'Main Gate', hp: areas.gateHp, max: areas.gateMaxHp },
    { label: 'Perimeter Walls', hp: areas.wallsHp, max: areas.wallsMaxHp },
    { label: 'Medical Station', hp: areas.medicalHp, max: areas.medicalMaxHp },
    { label: 'Resource Storage', hp: areas.storageHp, max: areas.storageMaxHp },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/78">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0e1318] border border-white/15 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Hammer className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                Outpost Haven — Shelter Engineering & Defence Command
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono-nums">
                Scrap: {materialsCount} · Currency: ${money} · Waves Defended: {hordeWavesSurvived}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onRestAndHeal}
              disabled={attackInProgress}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 hover:bg-teal-600 disabled:opacity-45 text-white text-xs font-semibold rounded cursor-pointer"
            >
              <BedDouble className="w-3.5 h-3.5" />
              <span>Rest & Recover (+6h)</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white bg-[#171e26] rounded-md cursor-pointer"
              aria-label="Close Shelter Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left & Center Column: Structural Integrity + 8 Shelter Upgrades */}
          <div className="lg:col-span-2 space-y-5">
            {/* Structural Integrity, Repair & Siege Command */}
            <div className="p-4 bg-[#141a22] border border-white/12 rounded-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert
                    className={`w-4 h-4 ${
                      areas.breachedDirections.length > 0
                        ? 'text-red-400'
                        : overallPct < 75
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Shelter Integrity ({overallPct}%)
                  </span>
                  {areas.breachedDirections.length > 0 && (
                    <span className="px-2 py-0.5 bg-red-900/70 border border-red-500/60 text-red-200 text-[10px] font-bold uppercase rounded">
                      Breached: {areas.breachedDirections.join(', ')}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono-nums text-slate-400">
                  {attackInProgress
                    ? `WAVE ${waveNumber} IN PROGRESS`
                    : `Next Horde Estimate: ~${nextAttackSeconds}s`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {vitalBars.map((b) => {
                  const pct = Math.max(0, Math.min(100, Math.round((b.hp / Math.max(1, b.max)) * 100)));
                  const barColor =
                    pct > 60 ? 'bg-emerald-500' : pct > 30 ? 'bg-amber-500' : 'bg-red-500';
                  return (
                    <div key={b.label} className="p-2 bg-[#0d1218] border border-white/10 rounded">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300 font-medium truncate">{b.label}</span>
                        <span className="font-mono-nums text-slate-200 font-semibold">{pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 bg-black/75 rounded-sm overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="mt-1 text-[10px] font-mono-nums text-slate-400">
                        {b.hp}/{b.max} HP
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  onClick={onRepairShelter}
                  disabled={!needsRepair}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-[#1c232d] disabled:text-slate-500 text-white text-xs font-bold rounded cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>
                    {needsRepair ? 'Repair All Shelter Damage (1 Scrap or $45)' : 'All Structures Intact'}
                  </span>
                </button>
                <button
                  onClick={onTriggerHordeAttack}
                  disabled={attackInProgress}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-red-700 hover:bg-red-600 disabled:bg-[#1c232d] disabled:text-slate-500 text-white text-xs font-bold rounded cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {attackInProgress
                      ? 'Horde Attack Active'
                      : `Start Shelter Defence Wave #${waveNumber + 1}`}
                  </span>
                </button>
              </div>
            </div>

            {/* All 8 Functional Shelter Upgrades */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                <Shield className="w-3.5 h-3.5" />
                <span>8 Shelter Fortifications & Upgrades</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SHELTER_UPGRADES.map((u) => {
                  const lvl = upgrades[u.id] || 0;
                  const maxed = lvl >= u.maxLevel;
                  const matCost = u.baseCostMaterials + lvl * 2;
                  const moneyCost = Math.round((u.baseCostMoney + lvl * 90) * discount);
                  const canAfford = materialsCount >= matCost && money >= moneyCost;

                  return (
                    <div
                      key={u.id}
                      className="p-3.5 bg-[#141a22] border border-white/10 rounded-md flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-white">{u.name}</span>
                          <span className="font-mono-nums text-xs text-amber-400 font-semibold">
                            Lv.{lvl}/{u.maxLevel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{u.description}</p>
                        <p className="text-[11px] text-teal-400 mt-1.5 font-medium">{u.benefit}</p>
                      </div>
                      <button
                        onClick={() => onBuildUpgrade(u.id)}
                        disabled={maxed || !canAfford}
                        className="w-full py-2 bg-amber-600 hover:bg-amber-500 disabled:bg-[#1c232d] disabled:text-slate-500 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
                      >
                        {maxed
                          ? 'Fully Upgraded'
                          : `Build Lv.${lvl + 1} (${matCost} Scrap · $${moneyCost})`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: 10 AI Crew Defence Assignments & Event Memory */}
          <div className="space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-400 uppercase tracking-wider">
                <Users className="w-3.5 h-3.5" />
                <span>AI Survivor Crew ({crew.filter((c) => c.alive).length}/10)</span>
              </div>
              <div className="space-y-2">
                {crew.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-md border text-xs ${
                      m.infected
                        ? 'bg-red-950/50 border-red-500/60'
                        : 'bg-[#141a22] border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {m.name} <span className="text-slate-400 font-normal">· {m.title}</span>
                      </span>
                      <span className="font-mono-nums text-slate-300">
                        {m.alive ? `${m.hp}/${m.maxHp}` : 'Lost'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-1 text-[11px] text-slate-400">
                      <span>
                        {m.infected
                          ? `INFECTED (${m.infectionTimer}s left)`
                          : `${m.statusText} · ${m.distance}m away`}
                      </span>
                      {m.infected && m.alive && (
                        <button
                          onClick={() => onCureCrew(m.id)}
                          disabled={!hasAntidote}
                          className="flex items-center gap-1 px-2 py-1 bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white rounded text-[11px] font-semibold cursor-pointer"
                        >
                          <HeartPulse className="w-3 h-3" />
                          {hasAntidote ? 'Cure Now' : 'Need Serum'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {eventMemory.length > 0 && (
              <div className="p-3 bg-[#141a22] border border-white/10 rounded-md space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  Crew Siege Memory Log
                </div>
                <ul className="space-y-1 text-[11px] text-slate-300">
                  {eventMemory.slice(-4).reverse().map((entry, idx) => (
                    <li key={idx} className="leading-snug border-l-2 border-amber-500/50 pl-2">
                      {entry}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
