import React, { useState } from 'react';
import { ArrowUpCircle, Backpack, Palette, Share2, ShoppingBag, Trash2, X } from 'lucide-react';
import { ACCESSORIES, CHARACTERS, EQUIPMENT, HAIR_STYLES, ITEMS, WEAPON_COSMETICS } from '../game/data';
import {
  CharacterCustomization,
  InventoryEntry,
  ItemCategory,
  WeaponCosmeticId,
} from '../game/types';

interface InventoryModalProps {
  characterId: string;
  customization: CharacterCustomization;
  money: number;
  capacity: number;
  inventory: InventoryEntry[];
  ownedEquipment: string[];
  equippedWeaponId: string;
  weaponLevels: Record<string, number>;
  weaponCosmetics: Record<string, WeaponCosmeticId>;
  unlockedWeaponCosmetics: WeaponCosmeticId[];
  vehicleUpgradeLevel: number;
  inMultiplayer: boolean;
  onUseItem: (itemId: string) => void;
  onDropItem: (itemId: string) => void;
  onShareItem: (itemId: string) => void;
  onEquipWeapon: (weaponId: string) => void;
  onBuyWeapon: (weaponId: string) => void;
  onUpgradeWeapon: (weaponId: string) => void;
  onSelectWeaponCosmetic: (weaponId: string, cosmeticId: WeaponCosmeticId) => void;
  onBuyBackpackUpgrade: () => void;
  onBuyVehicleUpgrade: () => void;
  onBuyItem: (itemId: string) => void;
  onUpdateCustomization: (next: CharacterCustomization) => void;
  onClose: () => void;
}

const CATEGORIES: { id: 'all' | ItemCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food & Water' },
  { id: 'medicine', label: 'Medicine' },
  { id: 'crafting', label: 'Crafting' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'clothing', label: 'Clothing' },
  { id: 'quest', label: 'Quest' },
];

export const InventoryModal: React.FC<InventoryModalProps> = ({
  characterId,
  customization,
  money,
  capacity,
  inventory,
  ownedEquipment,
  equippedWeaponId,
  weaponLevels,
  weaponCosmetics,
  unlockedWeaponCosmetics,
  vehicleUpgradeLevel,
  inMultiplayer,
  onUseItem,
  onDropItem,
  onShareItem,
  onEquipWeapon,
  onBuyWeapon,
  onUpgradeWeapon,
  onSelectWeaponCosmetic,
  onBuyBackpackUpgrade,
  onBuyVehicleUpgrade,
  onBuyItem,
  onUpdateCustomization,
  onClose,
}) => {
  const [section, setSection] = useState<'backpack' | 'equipment' | 'appearance' | 'shop'>('backpack');
  const [catFilter, setCatFilter] = useState<'all' | ItemCategory>('all');

  const char = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const usedWeight = inventory.reduce(
    (sum, entry) => sum + (ITEMS[entry.itemId]?.weight || 1) * entry.quantity,
    0
  );

  const filteredItems = inventory.filter((entry) => {
    const def = ITEMS[entry.itemId];
    if (!def || entry.quantity <= 0) return false;
    return catFilter === 'all' || def.category === catFilter;
  });

  const isLewis = characterId === 'lewis';
  const discount = characterId === 'maryjane' ? 0.85 : isLewis ? 0.85 : 1.0;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75">
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-[#0e1318] border border-white/15 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Backpack className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                Survivor Backpack & Supply Exchange
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono-nums">
                Storage {usedWeight.toFixed(1)} / {capacity} kg · Currency ${money}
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

        {/* Section Tabs */}
        <div className="flex items-center gap-1 px-6 py-2.5 bg-[#121820] border-b border-white/10 overflow-x-auto">
          {(
            [
              { id: 'backpack', label: 'Backpack' },
              { id: 'equipment', label: 'Combat Equipment' },
              { id: 'appearance', label: 'Outfits & Hairstyles' },
              { id: 'shop', label: 'Upgrades & Trade' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSection(t.id)}
              className={`px-3.5 py-1.5 rounded text-xs font-semibold whitespace-nowrap cursor-pointer ${
                section === t.id
                  ? 'bg-amber-600 text-[#0B0E11]'
                  : 'text-slate-300 hover:bg-[#1a232e]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {section === 'backpack' && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCatFilter(c.id)}
                    className={`px-3 py-1 rounded text-xs cursor-pointer border ${
                      catFilter === c.id
                        ? 'bg-[#222d3a] text-white border-amber-500/60'
                        : 'bg-[#141a22] text-slate-400 border-white/5 hover:text-slate-200'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {filteredItems.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-white/10 rounded-md">
                  No supplies in this category. Explore abandoned buildings and press E near supply containers to scavenge.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredItems.map((entry) => {
                    const def = ITEMS[entry.itemId];
                    const usable = Boolean(
                      def.healAmount ||
                        def.foodAmount ||
                        def.waterAmount ||
                        def.infectionSlow ||
                        def.curesInfection ||
                        def.fuelAmount ||
                        def.repairAmount
                    );
                    return (
                      <div
                        key={entry.itemId}
                        className="p-3.5 bg-[#141a22] border border-white/10 rounded-md flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-white">{def.name}</span>
                            <span className="font-mono-nums text-xs text-amber-400">
                              x{entry.quantity} · {(def.weight * entry.quantity).toFixed(1)}kg
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1">{def.description}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {usable && (
                            <button
                              onClick={() => onUseItem(entry.itemId)}
                              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
                            >
                              Use
                            </button>
                          )}
                          {inMultiplayer && (
                            <button
                              onClick={() => onShareItem(entry.itemId)}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-900/60 hover:bg-sky-800 text-sky-200 text-xs rounded cursor-pointer"
                            >
                              <Share2 className="w-3 h-3" /> Share
                            </button>
                          )}
                          {def.category !== 'quest' && (
                            <button
                              onClick={() => onDropItem(entry.itemId)}
                              className="ml-auto flex items-center gap-1 px-2.5 py-1.5 bg-[#1c232d] hover:bg-red-950/70 text-slate-400 hover:text-red-300 text-xs rounded cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Drop
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {section === 'equipment' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-400">
                Upgrading weapons adds 3D optics, extended magazines (Tier 2), and tactical suppressors (Tier 3). Apply custom finishes below to customize your 3D firearm appearance.
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {EQUIPMENT.map((eq, idx) => {
                  const owned = ownedEquipment.includes(eq.id);
                  const equipped = equippedWeaponId === eq.id;
                  const lvl = weaponLevels[eq.id] || 1;
                  const activeCosId = weaponCosmetics[eq.id] || 'matte_black';
                  const upgPrice = Math.round(eq.upgradeCost * lvl * discount);
                  const buyPrice = Math.round(eq.cost * discount);

                  return (
                    <div
                      key={eq.id}
                      className={`p-4 rounded-md border flex flex-col justify-between gap-3 ${
                        equipped
                          ? 'bg-[#1a222c] border-amber-500/70'
                          : 'bg-[#141a22] border-white/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-[10px] font-mono-nums text-amber-400">
                              {idx + 1}
                            </span>
                            <span className="font-display text-lg font-bold text-white truncate">
                              {eq.name}
                            </span>
                          </div>
                          <span className="text-xs font-mono-nums text-amber-400 shrink-0">
                            {owned ? `Tier ${lvl}/3` : `$${buyPrice}`}
                          </span>
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                          {eq.category} · {eq.caliberLabel} · {eq.automatic ? 'AUTO' : 'SEMI'}
                        </div>
                        <p className="text-xs text-slate-400 mt-1.5">{eq.description}</p>
                        <div className="flex flex-wrap gap-3 mt-2.5 text-xs font-mono-nums text-slate-200">
                          <span>DMG {Math.round(eq.damage * (1 + (lvl - 1) * 0.25))}</span>
                          <span>ROF {eq.fireRate.toFixed(1)}/s</span>
                          <span>RNG {eq.range}m</span>
                          <span>{eq.slot === 'melee' ? 'MELEE' : `MAG ${eq.magSize + (lvl - 1) * 4}`}</span>
                        </div>
                        {owned && eq.slot === 'ranged' && (
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-mono-nums">
                            <span className={`px-1.5 py-0.5 rounded border ${lvl >= 2 ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-[#10151c] border-white/10 text-slate-500'}`}>
                              T2: Optic + Ext. Mag
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border ${lvl >= 3 ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-[#10151c] border-white/10 text-slate-500'}`}>
                              T3: Suppressor
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Weapon Cosmetic Finish Picker */}
                      {owned && (
                        <div className="pt-2 border-t border-white/10">
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 uppercase tracking-wider mb-1.5">
                            <Palette className="w-3 h-3 text-amber-400" />
                            <span>Finish: {WEAPON_COSMETICS.find((c) => c.id === activeCosId)?.name}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {WEAPON_COSMETICS.map((cos) => {
                              const unlocked = unlockedWeaponCosmetics.includes(cos.id) || cos.cost === 0;
                              const selected = activeCosId === cos.id;
                              const canAfford = money >= cos.cost;
                              return (
                                <button
                                  key={cos.id}
                                  title={
                                    unlocked
                                      ? `${cos.name} (Equipped/Unlocked)`
                                      : `Unlock ${cos.name} ($${cos.cost})`
                                  }
                                  disabled={!unlocked && !canAfford}
                                  onClick={() => onSelectWeaponCosmetic(eq.id, cos.id)}
                                  className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] border cursor-pointer disabled:opacity-40 ${
                                    selected
                                      ? 'border-amber-400 bg-amber-500/20 text-white'
                                      : 'border-white/10 bg-[#10151c] text-slate-300 hover:border-white/30'
                                  }`}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm border border-white/30"
                                    style={{ backgroundColor: cos.primaryColor }}
                                  />
                                  <span>{unlocked ? cos.name.split(' ')[0] : `$${cos.cost}`}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        {owned ? (
                          <>
                            <button
                              onClick={() => onEquipWeapon(eq.id)}
                              disabled={equipped}
                              className={`px-3.5 py-1.5 rounded text-xs font-bold cursor-pointer ${
                                equipped
                                  ? 'bg-emerald-700/40 text-emerald-300'
                                  : 'bg-amber-600 hover:bg-amber-500 text-[#0B0E11]'
                              }`}
                            >
                              {equipped ? 'Equipped' : 'Equip'}
                            </button>
                            {lvl < 3 && (
                              <button
                                onClick={() => onUpgradeWeapon(eq.id)}
                                disabled={money < upgPrice}
                                className="flex items-center gap-1 px-3 py-1.5 rounded text-xs font-semibold bg-[#1f2936] hover:bg-[#2a3748] disabled:opacity-40 text-white cursor-pointer"
                              >
                                <ArrowUpCircle className="w-3.5 h-3.5 text-amber-400" />
                                Upgrade (${upgPrice})
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            onClick={() => onBuyWeapon(eq.id)}
                            disabled={money < buyPrice}
                            className="px-3.5 py-1.5 rounded text-xs font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-[#0B0E11] cursor-pointer"
                          >
                            Unlock Weapon (${buyPrice})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'appearance' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <h3 className="text-xs font-semibold text-amber-400 uppercase tracking-wider mb-2.5">
                  {char.name} Outfits
                </h3>
                <div className="space-y-1.5">
                  {char.outfitPresets.map((o, idx) => (
                    <button
                      key={o.name}
                      onClick={() => onUpdateCustomization({ ...customization, outfitIndex: idx })}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-xs cursor-pointer border ${
                        customization.outfitIndex === idx
                          ? 'bg-amber-600/20 border-amber-500 text-white'
                          : 'bg-[#141a22] border-white/10 text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: o.torso }}
                      />
                      <span>{o.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-amber-400 uppercase tracking-wider mb-2.5">
                  Hairstyles
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {HAIR_STYLES.map((h, idx) => (
                    <button
                      key={h.id}
                      onClick={() => onUpdateCustomization({ ...customization, hairIndex: idx })}
                      className={`px-2.5 py-2 rounded text-xs text-left truncate cursor-pointer border ${
                        customization.hairIndex === idx
                          ? 'bg-amber-600/20 border-amber-500 text-white'
                          : 'bg-[#141a22] border-white/10 text-slate-300'
                      }`}
                    >
                      {h.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-amber-400 uppercase tracking-wider mb-2.5">
                  Accessories
                </h3>
                <div className="space-y-1.5">
                  {ACCESSORIES.map((acc, idx) => (
                    <button
                      key={acc.id}
                      onClick={() =>
                        onUpdateCustomization({ ...customization, accessoryIndex: idx })
                      }
                      className={`w-full px-3 py-2 rounded text-xs text-left cursor-pointer border ${
                        customization.accessoryIndex === idx
                          ? 'bg-amber-600/20 border-amber-500 text-white'
                          : 'bg-[#141a22] border-white/10 text-slate-300'
                      }`}
                    >
                      {acc.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'shop' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-4 bg-[#141a22] border border-white/10 rounded-md flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-sm text-white">Backpack Expansion (+15 kg)</div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Current capacity: {capacity} kg
                    </p>
                  </div>
                  <button
                    onClick={onBuyBackpackUpgrade}
                    disabled={money < Math.round(180 * discount)}
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-[#0B0E11] font-bold text-xs rounded whitespace-nowrap cursor-pointer"
                  >
                    Buy ${Math.round(180 * discount)}
                  </button>
                </div>

                <div className="p-4 bg-[#141a22] border border-white/10 rounded-md flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-sm text-white">
                      Vehicle Drivetrain Tune (Lv.{vehicleUpgradeLevel}/3)
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      +15% top speed and acceleration on all vehicles
                    </p>
                  </div>
                  <button
                    onClick={onBuyVehicleUpgrade}
                    disabled={
                      vehicleUpgradeLevel >= 3 ||
                      money < Math.round(240 * (vehicleUpgradeLevel + 1) * discount)
                    }
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-[#0B0E11] font-bold text-xs rounded whitespace-nowrap cursor-pointer"
                  >
                    {vehicleUpgradeLevel >= 3
                      ? 'Maxed'
                      : `Buy $${Math.round(240 * (vehicleUpgradeLevel + 1) * discount)}`}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-2.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                  <span>Emergency Supply Requisition (Earned In-Game Currency Only)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {[
                    'canned_food',
                    'bottled_water',
                    'medkit',
                    'antiviral_suppressant',
                    'building_materials',
                    'fuel_can',
                    'tool_kit',
                  ].map((id) => {
                    const item = ITEMS[id];
                    const price = Math.round(item.value * 1.4 * discount);
                    return (
                      <div
                        key={id}
                        className="p-3 bg-[#141a22] border border-white/10 rounded-md flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{item.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                            {item.description}
                          </div>
                        </div>
                        <button
                          onClick={() => onBuyItem(id)}
                          disabled={money < price}
                          className="w-full py-1.5 bg-[#1e2733] hover:bg-amber-600 hover:text-[#0B0E11] disabled:opacity-40 text-amber-300 font-semibold text-xs rounded cursor-pointer transition-colors"
                        >
                          Acquire (${price})
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
