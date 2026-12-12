import React, { useRef, useState } from 'react';
import {
  Backpack,
  Check,
  Hand,
  Repeat,
  RotateCcw,
  Sliders,
  Target,
} from 'lucide-react';
import { DEFAULT_MOBILE_LAYOUT } from '../game/data';
import {
  EngineHudSnapshot,
  MobileControlId,
  MobileControlLayout,
} from '../game/types';

interface MobileControlsProps {
  hud: EngineHudSnapshot;
  layout: MobileControlLayout;
  customizing: boolean;
  onUpdateLayout: (next: MobileControlLayout) => void;
  onFinishCustomize: () => void;
  onTouchMove: (x: number, y: number, sprinting: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onFire: (active: boolean) => void;
  onToggleAim: () => void;
  onReload: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onInteract: () => void;
  onSwitchWeapon: () => void;
  onOpenWeaponWheel: () => void;
  onThrowGrenade?: () => void;
  grenadeCount?: number;
  onOpenInventory: () => void;
}

const CONTROL_LABELS: Record<MobileControlId, string> = {
  joystick: 'Move Joystick',
  fire: 'Fire',
  aim: 'Aim',
  reload: 'Reload',
  jump: 'Jump',
  crouch: 'Crouch',
  sprint: 'Sprint',
  interact: 'Interact',
  switchWeapon: 'Switch Weapon',
  weaponWheel: 'Weapon Wheel',
  grenade: 'Throw Grenade',
  inventory: 'Inventory',
};

/** Custom crisp AAA white silhouette icons matching the translucent circular touch aesthetic */
const SprintRunnerIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-7 h-7" aria-hidden="true">
    <circle cx="22" cy="8" r="3.1" />
    <path d="M19.5 12.2l-5.2 2.4-3.3 4.2 2.1 1.6 2.5-3.1 2.2-.9-1.6 5.2-6.2 2.7 1.2 2.7 7.6-3.1 1.2-3.4 3.4 2.5-1.1 5.8 2.9.6 1.6-7.6-4.4-3.6 1.1-3.3 2.5 1.8 3.6-1.4-1-2.5-2.3.8-3.8-2.9c-.6-.4-1.4-.5-2-.2z" />
  </svg>
);

const BulletFireIcon: React.FC = () => (
  <svg viewBox="0 0 44 44" fill="currentColor" className="w-10 h-10 -rotate-45" aria-hidden="true">
    <path d="M22 4c3.5 0 6.2 5.4 6.2 11.5v16.5H15.8V15.5C15.8 9.4 18.5 4 22 4zm-6.8 30.5h13.6v3.2c0 1.2-.9 2.1-2.1 2.1h-9.4c-1.2 0-2.1-.9-2.1-2.1v-3.2z" />
  </svg>
);

const CrosshairAimIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.3" className="w-7 h-7" aria-hidden="true">
    <circle cx="18" cy="18" r="9.5" />
    <line x1="18" y1="4" x2="18" y2="11" strokeLinecap="round" />
    <line x1="18" y1="25" x2="18" y2="32" strokeLinecap="round" />
    <line x1="4" y1="18" x2="11" y2="18" strokeLinecap="round" />
    <line x1="25" y1="18" x2="32" y2="18" strokeLinecap="round" />
    <circle cx="18" cy="18" r="1.8" fill="currentColor" stroke="none" />
  </svg>
);

const ReloadArrowsIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-6 h-6" aria-hidden="true">
    <path d="M27.5 14.5A10 10 0 0 0 10 12.2" strokeLinecap="round" />
    <polyline points="24,14.5 28.5,15.2 28.2,10.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8.5 21.5A10 10 0 0 0 26 23.8" strokeLinecap="round" />
    <polyline points="12,21.5 7.5,20.8 7.8,25.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CrouchShooterIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-7 h-7" aria-hidden="true">
    <circle cx="19" cy="9.5" r="2.9" />
    <path d="M7 15.2h10.5l2.8 1.5v5.5l4.2 2.4v5.4h-3v-3.7l-4.7-2.2-2.6 5.9h-3.1l2.8-6.9-1.1-3.9H7v-4z" />
  </svg>
);

const VaultJumpIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-7 h-7" aria-hidden="true">
    <circle cx="17.5" cy="8.5" r="2.9" />
    <path d="M13 13l5.8-1 4.8 3.2-1.5 2.2-3.2-1.9-1.2 4.3 4.8 3.8-1.9 2.3-4.3-3.4-2.4 6.2-2.8-1.1 2.8-7.4-.9-4.1-3.1 2.2-1.6-2.1L13 13z" />
  </svg>
);

const GrenadePinIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-6 h-6" aria-hidden="true">
    <rect x="15" y="5" width="6" height="3.5" rx="1" />
    <path d="M21 6.5h4.5l1.5 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12.5" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <ellipse cx="18" cy="20" rx="7.5" ry="9.5" />
  </svg>
);

export const MobileControls: React.FC<MobileControlsProps> = ({
  hud,
  layout,
  customizing,
  onUpdateLayout,
  onFinishCustomize,
  onTouchMove,
  onTouchLook,
  onFire,
  onToggleAim,
  onReload,
  onJump,
  onToggleCrouch,
  onInteract,
  onSwitchWeapon,
  onOpenWeaponWheel,
  onThrowGrenade,
  grenadeCount = 0,
  onOpenInventory,
}) => {
  const [selectedControl, setSelectedControl] = useState<MobileControlId>('fire');
  const [sprinting, setSprinting] = useState(false);
  const [firingPressed, setFiringPressed] = useState(false);
  const [joyVisual, setJoyVisual] = useState({ x: 0, y: 0 });
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const joyVecRef = useRef({ x: 0, y: 0 });
  const lookPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const dragControlRef = useRef<{ id: MobileControlId; pointerId: number } | null>(null);

  const safeLayout = (id: MobileControlId) =>
    layout[id] || DEFAULT_MOBILE_LAYOUT[id];

  const handleControlDragStart = (id: MobileControlId, e: React.PointerEvent) => {
    if (!customizing) return;
    e.stopPropagation();
    setSelectedControl(id);
    dragControlRef.current = { id, pointerId: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleControlDragMove = (id: MobileControlId, e: React.PointerEvent) => {
    if (!customizing || !dragControlRef.current || dragControlRef.current.id !== id) return;
    e.stopPropagation();
    const nx = Math.max(5, Math.min(95, (e.clientX / window.innerWidth) * 100));
    const ny = Math.max(12, Math.min(92, (e.clientY / window.innerHeight) * 100));
    onUpdateLayout({
      ...layout,
      [id]: { ...safeLayout(id), x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 },
    });
  };

  const handleControlDragEnd = (id: MobileControlId, e: React.PointerEvent) => {
    if (dragControlRef.current?.id === id) {
      dragControlRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const renderPositioned = (
    id: MobileControlId,
    content: React.ReactNode,
    zIndex = 'z-20'
  ) => {
    const item = safeLayout(id);
    const isSel = customizing && selectedControl === id;
    return (
      <div
        key={id}
        style={{
          left: `${item.x}%`,
          top: `${item.y}%`,
          transform: `translate(-50%, -50%) scale(${item.scale})`,
        }}
        onPointerDown={(e) => handleControlDragStart(id, e)}
        onPointerMove={(e) => handleControlDragMove(id, e)}
        onPointerUp={(e) => handleControlDragEnd(id, e)}
        onPointerCancel={(e) => handleControlDragEnd(id, e)}
        className={`fixed ${zIndex} pointer-events-auto touch-none select-none ${
          customizing
            ? isSel
              ? 'ring-2 ring-amber-400 rounded-full cursor-move'
              : 'ring-1 ring-white/45 rounded-full cursor-move opacity-95'
            : ''
        }`}
      >
        {content}
      </div>
    );
  };

  const selectedItem = safeLayout(selectedControl);

  return (
    <>
      {/* Right-side invisible Camera Rotation Touch Pad (disabled during layout editor) */}
      {!customizing && (
        <div
          className="fixed top-16 right-0 bottom-0 left-[42%] z-10 pointer-events-auto touch-none"
          onPointerDown={(e) => {
            if (lookPointerRef.current) return;
            lookPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!lookPointerRef.current || lookPointerRef.current.id !== e.pointerId) return;
            const dx = e.clientX - lookPointerRef.current.x;
            const dy = e.clientY - lookPointerRef.current.y;
            lookPointerRef.current.x = e.clientX;
            lookPointerRef.current.y = e.clientY;
            onTouchLook(dx, dy);
          }}
          onPointerUp={(e) => {
            if (lookPointerRef.current?.id === e.pointerId) {
              lookPointerRef.current = null;
            }
          }}
          onPointerCancel={() => {
            lookPointerRef.current = null;
          }}
        />
      )}

      {/* Customization Editor Toolbar */}
      {customizing && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-auto bg-[#0c1117]/95 border border-amber-500/60 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs text-white max-w-[94vw]">
          <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
            <Sliders className="w-3.5 h-3.5" />
            <span>HUD Layout Editor</span>
          </div>
          <span className="text-slate-300">
            Drag buttons · Selected:{' '}
            <strong className="text-white">{CONTROL_LABELS[selectedControl]}</strong>
          </span>
          <label className="flex items-center gap-2 text-slate-300">
            <span>Size {Math.round(selectedItem.scale * 100)}%</span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={selectedItem.scale}
              onChange={(e) =>
                onUpdateLayout({
                  ...layout,
                  [selectedControl]: {
                    ...selectedItem,
                    scale: Number(e.target.value),
                  },
                })
              }
              className="w-24 accent-amber-500"
            />
          </label>
          <button
            onClick={() => onUpdateLayout({ ...DEFAULT_MOBILE_LAYOUT })}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#18212c] hover:bg-[#222f3e] border border-white/15 text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
          <button
            onClick={onFinishCustomize}
            className="flex items-center gap-1 px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" /> Done
          </button>
        </div>
      )}

      {/* 1. Left Virtual Analogue Joystick (Translucent Ring + 4 Directional Chevrons) */}
      {renderPositioned(
        'joystick',
        <div
          className="relative w-32 h-32 rounded-full bg-black/38 border-2 border-white/45 flex items-center justify-center"
          onPointerDown={(e) => {
            if (customizing) return;
            e.stopPropagation();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            joyOriginRef.current = {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (customizing || !joyOriginRef.current) return;
            e.stopPropagation();
            const maxR = 44;
            const dx = e.clientX - joyOriginRef.current.x;
            const dy = e.clientY - joyOriginRef.current.y;
            const dist = Math.hypot(dx, dy);
            const clamped = Math.min(dist, maxR);
            const nx = dist > 1 ? (dx / dist) * (clamped / maxR) : 0;
            const ny = dist > 1 ? (dy / dist) * (clamped / maxR) : 0;
            joyVecRef.current = { x: nx, y: ny };
            setJoyVisual({ x: nx * maxR, y: ny * maxR });
            onTouchMove(nx, ny, sprinting);
          }}
          onPointerUp={() => {
            if (customizing) return;
            joyOriginRef.current = null;
            joyVecRef.current = { x: 0, y: 0 };
            setJoyVisual({ x: 0, y: 0 });
            onTouchMove(0, 0, sprinting);
          }}
          onPointerCancel={() => {
            joyOriginRef.current = null;
            joyVecRef.current = { x: 0, y: 0 };
            setJoyVisual({ x: 0, y: 0 });
            onTouchMove(0, 0, sprinting);
          }}
        >
          {/* 4 Directional Triangle Arrows */}
          <span className="absolute top-2 left-1/2 -translate-x-1/2 text-[9px] text-white/45 pointer-events-none">▲</span>
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] text-white/45 pointer-events-none">▼</span>
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[9px] text-white/45 pointer-events-none">◀</span>
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-white/45 pointer-events-none">▶</span>
          {/* Inner Thumb Knob */}
          <div
            style={{ transform: `translate(${joyVisual.x}px, ${joyVisual.y}px)` }}
            className="w-12 h-12 rounded-full bg-white/40 border-2 border-white/75 pointer-events-none shadow-md"
          />
        </div>
      )}

      {/* 2. SPRINT Circular Translucent Button */}
      {renderPositioned(
        'sprint',
        <button
          onClick={() => {
            if (customizing) return;
            const next = !sprinting;
            setSprinting(next);
            onTouchMove(joyVecRef.current.x, joyVecRef.current.y, next);
          }}
          aria-label="Toggle Sprint"
          className={`w-14 h-14 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            sprinting
              ? 'bg-emerald-600/75 border-emerald-200 text-white'
              : 'bg-black/42 border-white/55 text-white hover:border-white'
          }`}
        >
          <SprintRunnerIcon />
        </button>
      )}

      {/* 3. FIRE Circular Translucent Button (Press & Hold, Angled Bullet Silhouette) */}
      {renderPositioned(
        'fire',
        <button
          onPointerDown={(e) => {
            if (customizing) return;
            e.stopPropagation();
            setFiringPressed(true);
            onFire(true);
          }}
          onPointerUp={(e) => {
            if (customizing) return;
            e.stopPropagation();
            setFiringPressed(false);
            onFire(false);
          }}
          onPointerLeave={() => {
            if (!customizing) {
              setFiringPressed(false);
              onFire(false);
            }
          }}
          onPointerCancel={() => {
            if (!customizing) {
              setFiringPressed(false);
              onFire(false);
            }
          }}
          aria-label="Fire Weapon"
          className={`w-20 h-20 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors shadow-lg ${
            firingPressed
              ? 'bg-amber-600/80 border-amber-200 text-white scale-95'
              : 'bg-black/48 border-white/70 text-white'
          }`}
        >
          <BulletFireIcon />
        </button>,
        'z-20'
      )}

      {/* 4. AIM Circular Translucent Button (Over-the-Shoulder / ADS Toggle) */}
      {renderPositioned(
        'aim',
        <button
          onClick={() => {
            if (!customizing) onToggleAim();
          }}
          aria-label="Toggle Aim"
          className={`w-14 h-14 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            hud.isAiming
              ? 'bg-amber-500/85 border-amber-200 text-[#090c10]'
              : 'bg-black/42 border-white/55 text-white'
          }`}
        >
          <CrosshairAimIcon />
        </button>
      )}

      {/* 5. RELOAD Circular Translucent Button (with Live SVG Progress Ring) */}
      {renderPositioned(
        'reload',
        <button
          onClick={() => {
            if (!customizing) onReload();
          }}
          aria-label="Reload Weapon"
          className="relative w-13 h-13 rounded-full bg-black/42 active:bg-amber-600/75 border-2 border-white/55 text-white flex items-center justify-center cursor-pointer"
        >
          {hud.reloading && (
            <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 56 56">
              <circle
                cx="28"
                cy="28"
                r="25"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="3.5"
                strokeDasharray={157}
                strokeDashoffset={157 * (1 - hud.reloadProgress)}
              />
            </svg>
          )}
          <ReloadArrowsIcon />
        </button>
      )}

      {/* 6. JUMP Circular Translucent Button */}
      {renderPositioned(
        'jump',
        <button
          onClick={() => {
            if (!customizing) onJump();
          }}
          aria-label="Jump"
          className="w-14 h-14 rounded-full bg-black/42 active:bg-white/25 border-2 border-white/55 text-white flex items-center justify-center cursor-pointer"
        >
          <VaultJumpIcon />
        </button>
      )}

      {/* 7. CROUCH Circular Translucent Button */}
      {renderPositioned(
        'crouch',
        <button
          onClick={() => {
            if (!customizing) onToggleCrouch();
          }}
          aria-label="Toggle Crouch"
          className={`w-14 h-14 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            hud.isCrouching
              ? 'bg-sky-600/80 border-sky-200 text-white'
              : 'bg-black/42 border-white/55 text-white'
          }`}
        >
          <CrouchShooterIcon />
        </button>
      )}

      {/* 8. INTERACT Button */}
      {renderPositioned(
        'interact',
        <button
          onClick={() => {
            if (!customizing) onInteract();
          }}
          aria-label="Interact"
          className={`w-13 h-13 rounded-full border-2 flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer ${
            hud.nearbyPrompt
              ? 'bg-amber-500/85 border-amber-200 text-[#090c10]'
              : 'bg-black/38 border-white/40 text-white/90'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span>USE</span>
        </button>
      )}

      {/* 9. SWITCH WEAPON Button */}
      {renderPositioned(
        'switchWeapon',
        <button
          onClick={() => {
            if (!customizing) onSwitchWeapon();
          }}
          aria-label="Switch Weapon"
          className="w-12 h-12 rounded-full bg-black/38 active:bg-amber-600/75 border-2 border-white/40 text-white flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer"
        >
          <Repeat className="w-4 h-4 text-amber-300" />
          <span>SWP</span>
        </button>
      )}

      {/* 10. WEAPON SELECTION WHEEL Button */}
      {renderPositioned(
        'weaponWheel',
        <button
          onClick={() => {
            if (!customizing) onOpenWeaponWheel();
          }}
          aria-label="Weapon Wheel"
          className="w-12 h-12 rounded-full bg-black/38 active:bg-amber-600/75 border-2 border-amber-400/55 text-amber-300 flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer"
        >
          <Target className="w-4 h-4" />
          <span>ARM</span>
        </button>
      )}

      {/* 11. THROW FRAG GRENADE Button */}
      {renderPositioned(
        'grenade',
        <button
          onClick={() => {
            if (!customizing && grenadeCount > 0) onThrowGrenade?.();
          }}
          aria-label="Throw Frag Grenade"
          className={`relative w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer transition-colors ${
            grenadeCount > 0
              ? 'bg-black/42 active:bg-orange-600/80 border-orange-400/70 text-orange-200'
              : 'bg-black/25 border-white/25 text-white/40 opacity-60'
          }`}
        >
          <GrenadePinIcon />
          <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-orange-600 text-white rounded-full text-[9px] font-mono-nums">
            {grenadeCount}
          </span>
        </button>
      )}

      {/* 12. INVENTORY Shortcut Button */}
      {renderPositioned(
        'inventory',
        <button
          onClick={() => {
            if (!customizing) onOpenInventory();
          }}
          aria-label="Backpack"
          className="w-12 h-12 rounded-full bg-black/38 active:bg-white/20 border-2 border-white/40 text-white/90 flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer"
        >
          <Backpack className="w-4 h-4" />
          <span>BAG</span>
        </button>
      )}
    </>
  );
};
