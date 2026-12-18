import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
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

  return (
    <div
      className="fixed top-12 right-2.5 z-30 w-[238px] sm:w-[264px] max-h-[64vh] flex flex-col bg-[#0b1017]/94 border border-white/20 rounded-xl shadow-2xl pointer-events-auto select-none overflow-hidden"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Compact Header with Close Button */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <span className="font-display text-xs font-bold tracking-wider uppercase text-white">
          Weapons
        </span>
        <button
          onClick={onClose}
          aria-label="Close Weapons"
          className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Compact 2-Column Weapon Grid */}
      <div className="p-2 grid grid-cols-2 gap-1.5 overflow-y-auto">
        {EQUIPMENT.map((eq, idx) => {
          const owned = ownedEquipment.includes(eq.id);
          const active = eq.id === equippedWeaponId;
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
                if (!owned) {
                  setHoveredId(eq.id);
                  return;
                }
                onSelectWeapon(eq.id);
                onClose();
              }}
              className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
                !owned
                  ? 'bg-[#10161e] border-white/10 text-slate-500 cursor-not-allowed'
                  : active
                    ? 'bg-amber-500/25 border-amber-400 text-white cursor-pointer'
                    : 'bg-[#141c26] border-white/12 text-slate-200 hover:border-amber-400/65 hover:bg-[#1a2431] cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono-nums leading-none">
                <span className={active ? 'font-bold text-amber-300' : 'font-semibold text-amber-400/90'}>
                  {idx + 1}
                </span>
                {owned ? (
                  <span className="flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-[2px] border border-white/30 inline-block"
                      style={{ backgroundColor: cos.primaryColor }}
                    />
                    <span className="text-slate-400">T{lvl}</span>
                  </span>
                ) : (
                  <Lock className="w-2.5 h-2.5 text-slate-500" />
                )}
              </div>
              <div className="font-display text-xs font-bold leading-tight mt-1 truncate">
                {eq.shortName}
              </div>
              <div className="text-[9px] text-slate-400 truncate mt-0.5">
                {owned ? eq.caliberLabel : `$${eq.cost} in Bag`}
              </div>
            </button>
          );
        })}
      </div>

      {/* Slim 1-Line Selected Weapon Info Strip */}
      <div className="px-3 py-1.5 bg-[#080c12] border-t border-white/10 flex items-center justify-between gap-2 text-[10px] text-slate-300">
        <span className="font-semibold text-white truncate">{previewEq.shortName}</span>
        <span className="font-mono-nums text-slate-400 whitespace-nowrap shrink-0">
          {previewOwned
            ? `DMG ${Math.round(previewEq.damage * (1 + (previewLvl - 1) * 0.25))} · ${previewEq.range}m · ${previewCos.name}`
            : `Locked · $${previewEq.cost}`}
        </span>
      </div>
    </div>
  );
};
