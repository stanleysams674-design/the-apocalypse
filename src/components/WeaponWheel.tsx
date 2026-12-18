import React, { useState } from 'react';
import { Crosshair, Lock, Shield, X } from 'lucide-react';
import { EQUIPMENT, WEAPON_COSMETICS } from '../game/data';
import { WeaponCosmeticId } from '../game/types';

interface WeaponWheelProps {
  ownedEquipment: string[];
  equippedWeaponId: string;
  weaponLevels: Record<string, number>;
  weaponCosmetics: Record<string, WeaponCosmeticId>;
  onSelectWeapon: (weaponId: string) => void;
  onClose: () => void;
}

export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  ownedEquipment,
  equippedWeaponId,
  weaponLevels,
  weaponCosmetics,
  onSelectWeapon,
  onClose,
}) => {
  const [hoveredId, setHoveredId] = useState<string>(equippedWeaponId);
  const previewEq = EQUIPMENT.find((e) => e.id === hoveredId) || EQUIPMENT[0];
  const previewOwned = ownedEquipment.includes(previewEq.id);
  const previewLvl = weaponLevels[previewEq.id] || 1;
  const previewCos =
    WEAPON_COSMETICS.find((c) => c.id === (weaponCosmetics[previewEq.id] || 'matte_black')) ||
    WEAPON_COSMETICS[0];

  const count = EQUIPMENT.length;
  const radius = 148;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 select-none"
      onClick={onClose}
    >
      <div
        className="relative w-[380px] h-[380px] sm:w-[440px] sm:h-[440px] scale-[0.76] sm:scale-95 md:scale-100 flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Radial SVG ring sectors */}
        <svg
          viewBox="0 0 420 420"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <circle
            cx="210"
            cy="210"
            r="196"
            fill="#0b0f14"
            fillOpacity="0.92"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.5"
          />
          <circle
            cx="210"
            cy="210"
            r="90"
            fill="#111720"
            stroke="rgba(245,158,11,0.35)"
            strokeWidth="1.5"
          />
          {EQUIPMENT.map((eq, i) => {
            const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
            const sepAngle = angle - Math.PI / count;
            const x1 = 210 + Math.cos(sepAngle) * 90;
            const y1 = 210 + Math.sin(sepAngle) * 90;
            const x2 = 210 + Math.cos(sepAngle) * 196;
            const y2 = 210 + Math.sin(sepAngle) * 196;
            return (
              <line
                key={`sep_${eq.id}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
            );
          })}
        </svg>

        {/* 6 Weapon Slots around the radial ring */}
        {EQUIPMENT.map((eq, idx) => {
          const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          const owned = ownedEquipment.includes(eq.id);
          const active = eq.id === equippedWeaponId;
          const hovered = eq.id === hoveredId;
          const lvl = weaponLevels[eq.id] || 1;
          const cos =
            WEAPON_COSMETICS.find((c) => c.id === (weaponCosmetics[eq.id] || 'matte_black')) ||
            WEAPON_COSMETICS[0];

          return (
            <button
              key={eq.id}
              onMouseEnter={() => setHoveredId(eq.id)}
              onFocus={() => setHoveredId(eq.id)}
              onClick={() => {
                if (!owned) return;
                onSelectWeapon(eq.id);
                onClose();
              }}
              style={{
                transform: `translate(${x}px, ${y}px)`,
              }}
              className={`absolute w-[108px] sm:w-[118px] px-2.5 py-2 rounded-md border text-left transition-colors ${
                !owned
                  ? 'bg-[#10151b]/95 border-white/10 text-slate-500 cursor-not-allowed'
                  : active
                    ? 'bg-amber-600/25 border-amber-400 text-white cursor-pointer'
                    : hovered
                      ? 'bg-[#1b2430] border-amber-400/70 text-white cursor-pointer'
                      : 'bg-[#131a22] border-white/15 text-slate-200 hover:border-amber-400/60 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono-nums">
                <span className="font-bold text-amber-400">[{idx + 1}]</span>
                {owned ? (
                  <span className="flex items-center gap-1">
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-white/30 inline-block"
                      style={{ backgroundColor: cos.primaryColor }}
                    />
                    <span className="text-slate-400">T{lvl}</span>
                  </span>
                ) : (
                  <Lock className="w-3 h-3 text-slate-500" />
                )}
              </div>
              <div className="font-display text-sm font-bold leading-tight mt-0.5 truncate">
                {eq.shortName}
              </div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wider truncate">
                {eq.caliberLabel}
              </div>
            </button>
          );
        })}

        {/* Center Weapon Telemetry Hub */}
        <div className="relative z-10 w-[166px] h-[166px] rounded-full flex flex-col items-center justify-center text-center px-3">
          <div className="text-[10px] uppercase tracking-widest text-amber-400 font-semibold">
            {previewEq.category}
          </div>
          <div className="font-display text-base font-bold text-white leading-tight mt-0.5">
            {previewEq.shortName}
          </div>
          <div className="text-[11px] font-mono-nums text-slate-300 mt-1">
            DMG {Math.round(previewEq.damage * (1 + (previewLvl - 1) * 0.25))} · RNG {previewEq.range}m
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {previewOwned
              ? `${previewCos.name} · Tier ${previewLvl}`
              : `Locked · Unlock in Armory ($${previewEq.cost})`}
          </div>
          <button
            onClick={onClose}
            className="mt-2 px-2.5 py-1 rounded bg-[#1b232e] hover:bg-[#263140] border border-white/15 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3 h-3" /> Close
          </button>
        </div>

        {/* Bottom quick legend */}
        <div className="absolute -bottom-9 left-1/2 -translate-x-1/2 flex items-center gap-3 px-3 py-1 bg-[#0e1318] border border-white/15 rounded text-[11px] text-slate-300 whitespace-nowrap">
          <span className="flex items-center gap-1">
            <Crosshair className="w-3 h-3 text-amber-400" /> Click weapon or press 1-6
          </span>
          <span className="flex items-center gap-1 text-slate-400">
            <Shield className="w-3 h-3" /> Upgrade & paint in Bag
          </span>
        </div>
      </div>
    </div>
  );
};
