import React, { useRef, useState } from 'react';
import {
  Check,
  Hand,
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
  isMeleeWeapon?: boolean;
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
  weaponWheelOpen?: boolean;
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
  weaponWheel: 'Weapons',
  grenade: 'Grenade',
  inventory: 'Inventory',
};

const SprintRunnerIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-6 h-6" aria-hidden="true">
    <circle cx="22" cy="8" r="3.1" />
    <path d="M19.5 12.2l-5.2 2.4-3.3 4.2 2.1 1.6 2.5-3.1 2.2-.9-1.6 5.2-6.2 2.7 1.2 2.7 7.6-3.1 1.2-3.4 3.4 2.5-1.1 5.8 2.9.6 1.6-7.6-4.4-3.6 1.1-3.3 2.5 1.8 3.6-1.4-1-2.5-2.3.8-3.8-2.9c-.6-.4-1.4-.5-2-.2z" />
  </svg>
);

const BulletFireIcon: React.FC = () => (
  <svg viewBox="0 0 44 44" fill="currentColor" className="w-9 h-9 -rotate-45" aria-hidden="true">
    <path d="M22 4c3.5 0 6.2 5.4 6.2 11.5v16.5H15.8V15.5C15.8 9.4 18.5 4 22 4zm-6.8 30.5h13.6v3.2c0 1.2-.9 2.1-2.1 2.1h-9.4c-1.2 0-2.1-.9-2.1-2.1v-3.2z" />
  </svg>
);

const CrosshairAimIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.3" className="w-6 h-6" aria-hidden="true">
    <circle cx="18" cy="18" r="9.5" />
    <line x1="18" y1="4" x2="18" y2="11" strokeLinecap="round" />
    <line x1="18" y1="25" x2="18" y2="32" strokeLinecap="round" />
    <line x1="4" y1="18" x2="11" y2="18" strokeLinecap="round" />
    <line x1="25" y1="18" x2="32" y2="18" strokeLinecap="round" />
    <circle cx="18" cy="18" r="1.8" fill="currentColor" stroke="none" />
  </svg>
);

const ReloadArrowsIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-5 h-5" aria-hidden="true">
    <path d="M27.5 14.5A10 10 0 0 0 10 12.2" strokeLinecap="round" />
    <polyline points="24,14.5 28.5,15.2 28.2,10.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8.5 21.5A10 10 0 0 0 26 23.8" strokeLinecap="round" />
    <polyline points="12,21.5 7.5,20.8 7.8,25.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CrouchShooterIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-6 h-6" aria-hidden="true">
    <circle cx="19" cy="9.5" r="2.9" />
    <path d="M7 15.2h10.5l2.8 1.5v5.5l4.2 2.4v5.4h-3v-3.7l-4.7-2.2-2.6 5.9h-3.1l2.8-6.9-1.1-3.9H7v-4z" />
  </svg>
);

const VaultJumpIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-6 h-6" aria-hidden="true">
    <circle cx="17.5" cy="8.5" r="2.9" />
    <path d="M13 13l5.8-1 4.8 3.2-1.5 2.2-3.2-1.9-1.2 4.3 4.8 3.8-1.9 2.3-4.3-3.4-2.4 6.2-2.8-1.1 2.8-7.4-.9-4.1-3.1 2.2-1.6-2.1L13 13z" />
  </svg>
);

const GrenadePinIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="currentColor" className="w-5 h-5" aria-hidden="true">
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
  isMeleeWeapon = false,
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
  onOpenWeaponWheel,
  weaponWheelOpen = false,
  onThrowGrenade,
  grenadeCount = 0,
}) => {
  const [selectedControl, setSelectedControl] = useState<MobileControlId>('fire');
  const [sprinting, setSprinting] = useState(false);
  const [firingPressed, setFiringPressed] = useState(false);
  const [fireDragOffset, setFireDragOffset] = useState({ x: 0, y: 0 });
  const [joyVisual, setJoyVisual] = useState({ x: 0, y: 0 });
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const joyVecRef = useRef({ x: 0, y: 0 });
  const lookPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const firePointerRef = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(null);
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
      {/* Wide Open Camera Rotation Touch Pad */}
      {!customizing && (
        <div
          className="fixed top-12 right-0 bottom-0 left-[32%] z-10 pointer-events-auto touch-none"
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
            Selected: <strong className="text-white">{CONTROL_LABELS[selectedControl]}</strong>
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

      {/* 1. Left Virtual Analogue Joystick */}
      {renderPositioned(
        'joystick',
        <div
          className="relative w-28 h-28 rounded-full bg-black/32 border-2 border-white/40 flex items-center justify-center"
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
            const maxR = 40;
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
          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[8px] text-white/40 pointer-events-none">▲</span>
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[8px] text-white/40 pointer-events-none">▼</span>
          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[8px] text-white/40 pointer-events-none">◀</span>
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[8px] text-white/40 pointer-events-none">▶</span>
          <div
            style={{ transform: `translate(${joyVisual.x}px, ${joyVisual.y}px)` }}
            className="w-11 h-11 rounded-full bg-white/40 border-2 border-white/75 pointer-events-none shadow-md"
          />
        </div>
      )}

      {/* 2. SPRINT Toggle Button */}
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
          className={`w-12 h-12 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            sprinting
              ? 'bg-emerald-600/75 border-emerald-200 text-white'
              : 'bg-black/36 border-white/50 text-white'
          }`}
        >
          <SprintRunnerIcon />
        </button>
      )}

      {/* 3. FIRE + DRAG-TO-AIM Button (slide finger while shooting to point the gun!) */}
      {renderPositioned(
        'fire',
        <button
          onPointerDown={(e) => {
            if (customizing) return;
            e.stopPropagation();
            firePointerRef.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              startX: e.clientX,
              startY: e.clientY,
            };
            try {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            } catch {
              // ignore if synthetic pointer
            }
            setFiringPressed(true);
            setFireDragOffset({ x: 0, y: 0 });
            onFire(true);
          }}
          onPointerMove={(e) => {
            if (customizing || !firePointerRef.current || firePointerRef.current.id !== e.pointerId) return;
            e.stopPropagation();
            const dx = e.clientX - firePointerRef.current.x;
            const dy = e.clientY - firePointerRef.current.y;
            firePointerRef.current.x = e.clientX;
            firePointerRef.current.y = e.clientY;
            if (dx !== 0 || dy !== 0) {
              onTouchLook(dx, dy);
            }
            // Subtle tactile directional feedback on the fire icon
            const ox = e.clientX - firePointerRef.current.startX;
            const oy = e.clientY - firePointerRef.current.startY;
            const dist = Math.hypot(ox, oy);
            const maxShift = 8;
            const scale = dist > maxShift ? maxShift / dist : 1;
            setFireDragOffset({ x: ox * scale, y: oy * scale });
          }}
          onPointerUp={(e) => {
            if (customizing) return;
            e.stopPropagation();
            if (firePointerRef.current?.id === e.pointerId) {
              try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              firePointerRef.current = null;
            }
            setFiringPressed(false);
            setFireDragOffset({ x: 0, y: 0 });
            onFire(false);
          }}
          onPointerCancel={(e) => {
            if (!customizing) {
              if (firePointerRef.current?.id === e.pointerId) {
                firePointerRef.current = null;
              }
              setFiringPressed(false);
              setFireDragOffset({ x: 0, y: 0 });
              onFire(false);
            }
          }}
          aria-label="Fire and Drag to Aim"
          className={`w-18 h-18 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors shadow-lg touch-none ${
            firingPressed
              ? 'bg-amber-600/85 border-amber-200 text-white'
              : 'bg-black/45 border-white/70 text-white'
          }`}
        >
          <span
            className="pointer-events-none inline-flex items-center justify-center"
            style={{ transform: `translate(${fireDragOffset.x}px, ${fireDragOffset.y}px)` }}
          >
            <BulletFireIcon />
          </span>
        </button>,
        'z-20'
      )}

      {/* 4. AIM Button */}
      {renderPositioned(
        'aim',
        <button
          onClick={() => {
            if (!customizing) onToggleAim();
          }}
          aria-label="Toggle Aim"
          className={`w-12 h-12 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            hud.isAiming
              ? 'bg-amber-500/85 border-amber-200 text-[#090c10]'
              : 'bg-black/36 border-white/50 text-white'
          }`}
        >
          <CrosshairAimIcon />
        </button>
      )}

      {/* 5. RELOAD Button (Only shown for ranged weapons where reload works) */}
      {(customizing || !isMeleeWeapon) &&
        renderPositioned(
          'reload',
          <button
            onClick={() => {
              if (!customizing) onReload();
            }}
            aria-label="Reload Weapon"
            className="relative w-12 h-12 rounded-full bg-black/36 active:bg-amber-600/75 border-2 border-white/50 text-white flex items-center justify-center cursor-pointer"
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

      {/* 6. JUMP Button */}
      {renderPositioned(
        'jump',
        <button
          onClick={() => {
            if (!customizing) onJump();
          }}
          aria-label="Jump"
          className="w-12 h-12 rounded-full bg-black/36 active:bg-white/25 border-2 border-white/50 text-white flex items-center justify-center cursor-pointer"
        >
          <VaultJumpIcon />
        </button>
      )}

      {/* 7. CROUCH Button */}
      {renderPositioned(
        'crouch',
        <button
          onClick={() => {
            if (!customizing) onToggleCrouch();
          }}
          aria-label="Toggle Crouch"
          className={`w-12 h-12 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
            hud.isCrouching
              ? 'bg-sky-600/80 border-sky-200 text-white'
              : 'bg-black/36 border-white/50 text-white'
          }`}
        >
          <CrouchShooterIcon />
        </button>
      )}

      {/* 8. CONTEXTUAL INTERACT Button (Only appears when near something usable) */}
      {(customizing || Boolean(hud.nearbyPrompt)) &&
        renderPositioned(
          'interact',
          <button
            onClick={() => {
              if (!customizing) onInteract();
            }}
            aria-label="Interact"
            className="w-12 h-12 rounded-full border-2 bg-amber-500/90 border-amber-200 text-[#090c10] flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer shadow-lg"
          >
            <Hand className="w-4 h-4" />
            <span>USE</span>
          </button>
        )}

      {/* 9. ON-DEMAND WEAPONS TOGGLE Button (Opens and closes compact Weapons drawer) */}
      {renderPositioned(
        'weaponWheel',
        <button
          onClick={() => {
            if (!customizing) onOpenWeaponWheel();
          }}
          aria-label={weaponWheelOpen ? 'Close Weapons' : 'Open Weapons'}
          className={`w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center text-[8px] font-bold cursor-pointer transition-colors ${
            weaponWheelOpen
              ? 'bg-amber-500/90 border-amber-200 text-[#090c10]'
              : 'bg-black/36 active:bg-amber-600/75 border-amber-400/55 text-amber-300'
          }`}
        >
          <Target className="w-4 h-4" />
          <span>{weaponWheelOpen ? 'CLOSE' : 'GUNS'}</span>
        </button>
      )}

      {/* 10. CONTEXTUAL FRAG GRENADE Button (Only appears when you actually have grenades) */}
      {(customizing || grenadeCount > 0) &&
        renderPositioned(
          'grenade',
          <button
            onClick={() => {
              if (!customizing && grenadeCount > 0) onThrowGrenade?.();
            }}
            aria-label="Throw Frag Grenade"
            className="relative w-11 h-11 rounded-full border-2 bg-black/40 active:bg-orange-600/80 border-orange-400/70 text-orange-200 flex items-center justify-center cursor-pointer"
          >
            <GrenadePinIcon />
            <span className="absolute -top-1 -right-1 px-1.5 bg-orange-600 text-white rounded-full text-[9px] font-mono-nums">
              {grenadeCount}
            </span>
          </button>
        )}
    </>
  );
};
