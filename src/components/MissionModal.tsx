import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Droplets,
  Fuel,
  HeartPulse,
  Package,
  ShieldAlert,
  Target,
  TrainFront,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { CHARACTERS, ITEMS, LANDMARKS, STORY_MISSIONS, SUPPLY_MISSIONS } from '../game/data';
import { MissionChoice, MissionDef, SupplyMissionDef } from '../game/types';

interface MissionModalProps {
  currentMissionIndex: number;
  missionProgress: number;
  storyChoices: Record<number, string>;
  pendingChoiceMission: MissionDef | null;
  activeSupplyMissionId: string | null;
  supplyMissionProgress: number;
  completedSupplyMissions: Record<string, number>;
  onSelectSupplyMission: (missionId: string | null) => void;
  onSelectChoice: (missionId: number, choice: MissionChoice) => void;
  onClose: () => void;
}

function getSupplyIcon(category: SupplyMissionDef['category']) {
  switch (category) {
    case 'food':
      return <Utensils className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'medicine':
      return <HeartPulse className="w-4 h-4 text-teal-400 shrink-0" />;
    case 'water':
      return <Droplets className="w-4 h-4 text-sky-400 shrink-0" />;
    case 'fuel':
      return <Fuel className="w-4 h-4 text-orange-400 shrink-0" />;
    case 'cargo':
      return <TrainFront className="w-4 h-4 text-yellow-400 shrink-0" />;
    case 'materials':
      return <Wrench className="w-4 h-4 text-slate-300 shrink-0" />;
    default:
      return <Package className="w-4 h-4 text-amber-400 shrink-0" />;
  }
}

export const MissionModal: React.FC<MissionModalProps> = ({
  currentMissionIndex,
  missionProgress,
  storyChoices,
  pendingChoiceMission,
  activeSupplyMissionId,
  supplyMissionProgress,
  completedSupplyMissions,
  onSelectSupplyMission,
  onSelectChoice,
  onClose,
}) => {
  const [tab, setTab] = useState<'supply' | 'story'>('supply');

  if (pendingChoiceMission && pendingChoiceMission.choices) {
    const speaker = CHARACTERS.find((c) => c.id === pendingChoiceMission.dialogueSpeakerId);
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/82">
        <div className="w-full max-w-xl bg-[#0e1318] border border-amber-500/40 rounded-lg p-6 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
              Story Decision — {pendingChoiceMission.title}
            </p>
            <h2 className="font-display text-3xl font-bold text-white mt-1">
              {pendingChoiceMission.subtitle}
            </h2>
          </div>

          <div className="p-4 bg-[#151c24] border border-white/10 rounded-md text-sm text-slate-200 leading-relaxed">
            <span className="font-bold text-amber-400">{speaker?.name || 'Survivor'}: </span>
            “{pendingChoiceMission.introLine}”
          </div>

          <div className="space-y-2.5">
            {pendingChoiceMission.choices.map((ch) => (
              <button
                key={ch.id}
                onClick={() => onSelectChoice(pendingChoiceMission.id, ch)}
                className="w-full p-4 bg-[#161e28] hover:bg-amber-600/20 border border-white/10 hover:border-amber-500 rounded-md text-left transition-colors cursor-pointer"
              >
                <div className="font-semibold text-sm text-white">{ch.label}</div>
                <div className="text-xs text-slate-400 mt-1">{ch.consequence}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-[#0e1318] border border-white/15 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Target className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                Survival Missions & Supply Runs
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Pick a food, medicine, water, fuel, or train station scavenging run—grab a car at base and follow the beacon.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-[#171e26] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-Tab Switcher */}
        <div className="flex border-b border-white/10 bg-[#121820] px-6 gap-2 pt-2.5">
          <button
            onClick={() => setTab('supply')}
            className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
              tab === 'supply'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Supply Runs (Food, Medicine & Gear)
          </button>
          <button
            onClick={() => setTab('story')}
            className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
              tab === 'story'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Story Campaign (11 Chapters)
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-2.5">
          {tab === 'supply' ? (
            <>
              <div className="p-3.5 bg-amber-950/30 border border-amber-500/30 rounded-md flex items-start gap-3 text-xs text-amber-100 mb-3">
                <Package className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Mission-Ready Garage:</span> Your Ford F-150 Raptor, Range SUV, and Charger GT are parked right outside Outpost Haven's east carport bay. Select any supply mission below to lock the golden beacon on its target location.
                </div>
              </div>

              {SUPPLY_MISSIONS.map((sm) => {
                const isActive = activeSupplyMissionId === sm.id;
                const timesDone = completedSupplyMissions[sm.id] || 0;
                const landmark = LANDMARKS.find((l) => l.id === sm.targetLandmarkId);
                const bonusItem = sm.bonusItemId ? ITEMS[sm.bonusItemId] : null;

                return (
                  <div
                    key={sm.id}
                    className={`p-4 rounded-md border transition-colors ${
                      isActive
                        ? 'bg-[#17202b] border-amber-500/70'
                        : 'bg-[#11161d] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        {getSupplyIcon(sm.category)}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-white">{sm.title}</span>
                            {timesDone > 0 && (
                              <span className="text-[11px] text-emerald-400 font-mono-nums">
                                Done x{timesDone}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Target: {landmark?.name || 'City District'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <div className="font-mono-nums text-xs text-amber-400 font-semibold">
                            +${sm.rewardMoney}
                          </div>
                          {bonusItem && (
                            <div className="text-[10px] text-slate-400">
                              +{sm.bonusItemQty || 1} {bonusItem.name}
                            </div>
                          )}
                        </div>
                        {isActive ? (
                          <button
                            onClick={() => onSelectSupplyMission(null)}
                            className="px-3 py-1.5 text-xs font-semibold rounded bg-amber-500/20 text-amber-300 border border-amber-500/50 hover:bg-amber-500/30 cursor-pointer"
                          >
                            Tracking ({Math.min(supplyMissionProgress, sm.requiredCount)}/{sm.requiredCount})
                          </button>
                        ) : (
                          <button
                            onClick={() => onSelectSupplyMission(sm.id)}
                            className="px-3 py-1.5 text-xs font-semibold rounded bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer"
                          >
                            Start Run
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 mt-2">{sm.objective}</p>
                  </div>
                );
              })}
            </>
          ) : (
            <>
              <div className="p-3.5 bg-teal-950/40 border border-teal-500/30 rounded-md flex items-start gap-3 text-xs text-teal-100 mb-4">
                <ShieldAlert className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Hospital Antidote Protocol:</span> If you or any crew member gets bitten, medicine delays the timer—only the Antidote Synthesizer inside{' '}
                  <span className="font-semibold text-white">St. Mercy Central Hospital</span> (Northeast Medical District) produces the permanent cure.
                </div>
              </div>

              {STORY_MISSIONS.map((m, idx) => {
                const done = idx < currentMissionIndex;
                const active = idx === currentMissionIndex;
                const landmark = LANDMARKS.find((l) => l.id === m.targetLandmarkId);
                const chosenId = storyChoices[m.id];
                const chosenObj = m.choices?.find((c) => c.id === chosenId);

                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-md border ${
                      active
                        ? 'bg-[#17202b] border-amber-500/60'
                        : done
                          ? 'bg-[#12181f] border-emerald-500/25 opacity-80'
                          : 'bg-[#11161d] border-white/5 opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Compass
                            className={`w-4 h-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-500'}`}
                          />
                        )}
                        <span className="font-semibold text-sm text-white">{m.title}</span>
                        <span className="text-xs text-slate-400">· {m.subtitle}</span>
                      </div>
                      <span className="font-mono-nums text-xs text-amber-400">
                        +${m.rewardMoney}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1.5">{m.objective}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-400">
                      <span>Location: {landmark?.name || 'City'}</span>
                      {active && (
                        <span className="font-mono-nums text-amber-300 font-semibold">
                          Progress: {Math.min(missionProgress, m.requiredCount)} / {m.requiredCount}
                        </span>
                      )}
                      {chosenObj && (
                        <span className="text-teal-300">Decision: {chosenObj.label}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
