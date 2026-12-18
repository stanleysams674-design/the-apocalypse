import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  LogOut,
  Smartphone,
  Volume2,
} from 'lucide-react';
import {
  DrivingControlMode,
  VehicleControlInput,
  VehicleHudState,
} from '../game/types';

interface VehicleControlsOverlayProps {
  vehicle: VehicleHudState;
  controlMode: DrivingControlMode;
  tiltSensitivity: number;
  hordeEscapeActive?: boolean;
  onChangeControlMode: (mode: DrivingControlMode) => void;
  onVehicleInput: (partial: Partial<VehicleControlInput>) => void;
  onToggleVehicleCamera: () => void;
  onHonkHorn: () => void;
  onRefuel: () => void;
  onRepair: () => void;
  onTriggerPackedHorde?: () => void;
  onExitVehicle: () => void;
}

type HoldControlKey =
  | 'left'
  | 'right'
  | 'gas'
  | 'brake'
  | 'reverse'
  | 'handbrake'
  | 'turret';

interface PressedVisualState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  reverse: boolean;
  handbrake: boolean;
  turret: boolean;
}

const INITIAL_PRESSED: PressedVisualState = {
  left: false,
  right: false,
  gas: false,
  brake: false,
  reverse: false,
  handbrake: false,
  turret: false,
};

const ZERO_INPUT: VehicleControlInput = {
  throttle: 0,
  brake: 0,
  reverse: 0,
  steer: 0,
  handbrake: false,
  fireTurret: false,
};

const SUPPORTS_POINTER =
  typeof window !== 'undefined' && 'PointerEvent' in window;

export const VehicleControlsOverlay: React.FC<VehicleControlsOverlayProps> = ({
  vehicle,
  controlMode,
  tiltSensitivity,
  onChangeControlMode,
  onVehicleInput,
  onToggleVehicleCamera,
  onHonkHorn,
  onExitVehicle,
}) => {
  const [pressed, setPressed] = useState<PressedVisualState>(INITIAL_PRESSED);

  // Tilt Controls state
  const [tiltAvailable, setTiltAvailable] = useState(false);
  const [tiltPermissionNeeded, setTiltPermissionNeeded] = useState(false);
  const [tiltSteer, setTiltSteer] = useState(0);

  // Virtual Steering Wheel state (-1..1 mapped to ±135 deg)
  const [wheelSteer, setWheelSteer] = useState(0);

  // Stable refs so high-frequency HUD re-renders NEVER reset or drop held inputs
  const onVehicleInputRef = useRef(onVehicleInput);
  onVehicleInputRef.current = onVehicleInput;

  const controlModeRef = useRef(controlMode);
  controlModeRef.current = controlMode;

  // Per-control active pointer/touch IDs so multi-touch (e.g. LEFT + GAS + FIRE MG) works seamlessly
  const activeIdsRef = useRef<Record<HoldControlKey, Set<number>>>({
    left: new Set<number>(),
    right: new Set<number>(),
    gas: new Set<number>(),
    brake: new Set<number>(),
    reverse: new Set<number>(),
    handbrake: new Set<number>(),
    turret: new Set<number>(),
  });
  // Track which pointer IDs came from touch so a window touchend (touches.length === 0) can sweep any missed iOS pointerup
  const touchPointerIdsRef = useRef<Set<number>>(new Set<number>());

  const wheelPointerIdRef = useRef<number | null>(null);
  const wheelIsTouchRef = useRef(false);
  const wheelCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const wheelStartAngleRef = useRef(0);
  const wheelBaseSteerRef = useRef(0);
  const wheelSteerRef = useRef(0);

  // Refs to continuous-hold touch zones so we can attach non-passive touchstart/touchmove preventDefault (iOS Safari)
  const leftZoneRef = useRef<HTMLDivElement | null>(null);
  const rightZoneRef = useRef<HTMLDivElement | null>(null);
  const turretZoneRef = useRef<HTMLDivElement | null>(null);

  const emitHoldStateToEngine = useCallback((onlyKey?: HoldControlKey) => {
    const sets = activeIdsRef.current;
    const leftActive = sets.left.size > 0;
    const rightActive = sets.right.size > 0;
    const gasActive = sets.gas.size > 0;
    const brakeActive = sets.brake.size > 0;
    const reverseActive = sets.reverse.size > 0;
    const handbrakeActive = sets.handbrake.size > 0;
    const turretActive = sets.turret.size > 0;

    setPressed((prev) => {
      if (
        prev.left === leftActive &&
        prev.right === rightActive &&
        prev.gas === gasActive &&
        prev.brake === brakeActive &&
        prev.reverse === reverseActive &&
        prev.handbrake === handbrakeActive &&
        prev.turret === turretActive
      ) {
        return prev;
      }
      return {
        left: leftActive,
        right: rightActive,
        gas: gasActive,
        brake: brakeActive,
        reverse: reverseActive,
        handbrake: handbrakeActive,
        turret: turretActive,
      };
    });

    const partial: Partial<VehicleControlInput> = {};

    if (!onlyKey || onlyKey === 'left' || onlyKey === 'right') {
      if (controlModeRef.current === 'pad') {
        partial.steer = (rightActive ? 1 : 0) - (leftActive ? 1 : 0);
      }
    }
    if (!onlyKey || onlyKey === 'gas') {
      partial.throttle = gasActive ? 1 : 0;
    }
    if (!onlyKey || onlyKey === 'brake') {
      partial.brake = brakeActive ? 1 : 0;
    }
    if (!onlyKey || onlyKey === 'reverse') {
      partial.reverse = reverseActive ? 1 : 0;
    }
    if (!onlyKey || onlyKey === 'handbrake') {
      partial.handbrake = handbrakeActive;
    }
    if (!onlyKey || onlyKey === 'turret') {
      partial.fireTurret = turretActive;
    }

    onVehicleInputRef.current(partial);
  }, []);

  const pressControl = useCallback(
    (key: HoldControlKey, pointerId: number, isTouch: boolean) => {
      activeIdsRef.current[key].add(pointerId);
      if (isTouch) {
        touchPointerIdsRef.current.add(pointerId);
      }
      emitHoldStateToEngine(key);
    },
    [emitHoldStateToEngine]
  );

  const releaseControl = useCallback(
    (key: HoldControlKey, pointerId: number) => {
      const set = activeIdsRef.current[key];
      if (!set.has(pointerId)) return;
      set.delete(pointerId);
      touchPointerIdsRef.current.delete(pointerId);
      emitHoldStateToEngine(key);
    },
    [emitHoldStateToEngine]
  );

  const releasePointerEverywhere = useCallback(
    (pointerId: number) => {
      let changed = false;
      const sets = activeIdsRef.current;
      (Object.keys(sets) as HoldControlKey[]).forEach((key) => {
        if (sets[key].delete(pointerId)) {
          changed = true;
        }
      });
      touchPointerIdsRef.current.delete(pointerId);
      if (changed) {
        emitHoldStateToEngine();
      }
      if (wheelPointerIdRef.current === pointerId) {
        wheelPointerIdRef.current = null;
        wheelIsTouchRef.current = false;
        wheelSteerRef.current = 0;
        setWheelSteer(0);
        onVehicleInputRef.current({ steer: 0 });
      }
    },
    [emitHoldStateToEngine]
  );

  const releaseAllControls = useCallback(() => {
    const sets = activeIdsRef.current;
    (Object.keys(sets) as HoldControlKey[]).forEach((key) => {
      sets[key].clear();
    });
    touchPointerIdsRef.current.clear();
    wheelPointerIdRef.current = null;
    wheelIsTouchRef.current = false;
    wheelSteerRef.current = 0;
    setPressed(INITIAL_PRESSED);
    setWheelSteer(0);
    setTiltSteer(0);
    onVehicleInputRef.current(ZERO_INPUT);
  }, []);

  // Reset controls cleanly ONLY when switching controlMode or unmounting (exiting vehicle)
  useEffect(() => {
    releaseAllControls();
    return () => {
      releaseAllControls();
    };
  }, [controlMode, releaseAllControls]);

  // Prevent iOS Safari & Android Chrome scroll/zoom/callout gestures on continuous driving zones
  useEffect(() => {
    const zones = [leftZoneRef.current, rightZoneRef.current, turretZoneRef.current].filter(
      (el): el is HTMLDivElement => Boolean(el)
    );
    const preventNativeGesture = (e: TouchEvent) => {
      // Allow range input slider in Tilt mode to remain draggable
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.cancelable) {
        e.preventDefault();
      }
    };
    zones.forEach((zone) => {
      zone.addEventListener('touchstart', preventNativeGesture, { passive: false });
      zone.addEventListener('touchmove', preventNativeGesture, { passive: false });
    });
    return () => {
      zones.forEach((zone) => {
        zone.removeEventListener('touchstart', preventNativeGesture);
        zone.removeEventListener('touchmove', preventNativeGesture);
      });
    };
  }, [controlMode, vehicle.isDriver, vehicle.hasMountedGun]);

  // Global safety net: handle pointer up/cancel outside element, lost focus, tab switch, or iOS edge-swipe touch end
  useEffect(() => {
    const onWindowPointerUp = (e: PointerEvent) => {
      releasePointerEverywhere(e.pointerId);
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      // If NO touches remain on screen at all, sweep any lingering touch-originated driving holds
      if (e.touches.length === 0) {
        if (touchPointerIdsRef.current.size > 0) {
          const toRelease = Array.from(touchPointerIdsRef.current);
          toRelease.forEach((id) => releasePointerEverywhere(id));
        }
        if (wheelIsTouchRef.current && wheelPointerIdRef.current !== null) {
          releasePointerEverywhere(wheelPointerIdRef.current);
        }
      }
    };

    const onWindowBlur = () => {
      releaseAllControls();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAllControls();
      }
    };

    window.addEventListener('pointerup', onWindowPointerUp, { passive: true });
    window.addEventListener('pointercancel', onWindowPointerUp, { passive: true });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onWindowTouchEnd, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pagehide', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pagehide', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [releaseAllControls, releasePointerEverywhere]);

  // Option B: Real DeviceOrientationEvent listener for phone tilt steering
  useEffect(() => {
    if (controlMode !== 'tilt') return;

    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE?.requestPermission === 'function') {
      setTiltPermissionNeeded(true);
    }

    const onOrient = (ev: DeviceOrientationEvent) => {
      const isLandscape = window.innerWidth > window.innerHeight;
      const rawDeg = isLandscape ? ev.beta ?? 0 : ev.gamma ?? 0;
      if (ev.gamma !== null || ev.beta !== null) {
        setTiltAvailable(true);
        const norm = Math.max(-1, Math.min(1, (rawDeg / 28) * tiltSensitivity));
        setTiltSteer(norm);
        onVehicleInputRef.current({ steer: norm });
      }
    };

    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [controlMode, tiltSensitivity]);

  const requestIosTiltPermission = async () => {
    try {
      const DOE = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE?.requestPermission === 'function') {
        const res = await DOE.requestPermission();
        if (res === 'granted') {
          setTiltPermissionNeeded(false);
          setTiltAvailable(true);
        }
      }
    } catch {
      setTiltPermissionNeeded(false);
    }
  };

  // Helper to bind rock-solid continuous press-and-hold pointer + fallback touch events to any driving button
  const makeHoldButtonHandlers = (key: HoldControlKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic / unsupported pointer capture
      }
      pressControl(key, e.pointerId, e.pointerType === 'touch');
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      releaseControl(key, e.pointerId);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      releaseControl(key, e.pointerId);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      releaseControl(key, e.pointerId);
    },
    // Touch fallback only for environments without PointerEvent support
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (SUPPORTS_POINTER) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        pressControl(key, 10000 + e.changedTouches[i].identifier, true);
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (SUPPORTS_POINTER) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        releaseControl(key, 10000 + e.changedTouches[i].identifier);
      }
    },
    onTouchCancel: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (SUPPORTS_POINTER) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        releaseControl(key, 10000 + e.changedTouches[i].identifier);
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
    },
  });

  // Option C: Rotatable On-Screen Virtual Steering Wheel pointer handlers
  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    wheelCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    wheelStartAngleRef.current = Math.atan2(
      e.clientY - wheelCenterRef.current.y,
      e.clientX - wheelCenterRef.current.x
    );
    wheelBaseSteerRef.current = wheelSteerRef.current;
    wheelPointerIdRef.current = e.pointerId;
    wheelIsTouchRef.current = e.pointerType === 'touch';
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const curAngle = Math.atan2(
      e.clientY - wheelCenterRef.current.y,
      e.clientX - wheelCenterRef.current.x
    );
    let delta = curAngle - wheelStartAngleRef.current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const nextSteer = Math.max(-1, Math.min(1, wheelBaseSteerRef.current + delta / 2.2));
    wheelSteerRef.current = nextSteer;
    setWheelSteer(nextSteer);
    onVehicleInputRef.current({ steer: nextSteer });
  };

  const handleWheelUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    wheelPointerIdRef.current = null;
    wheelIsTouchRef.current = false;
    wheelSteerRef.current = 0;
    setWheelSteer(0);
    onVehicleInputRef.current({ steer: 0 });
  };

  const visualAngleDeg =
    controlMode === 'wheel'
      ? wheelSteer * 135
      : vehicle.steeringAngle * 135;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Slim Top-Center Driving Bar (Leaves road view completely wide open) */}
      <div className="fixed top-2 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center gap-1 max-w-[92vw]">
        <div className="bg-[#0b1016]/85 border border-amber-500/35 rounded-md px-3 py-1 flex items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-amber-500/20 border border-amber-400/60 flex items-center justify-center font-display text-sm font-bold text-amber-300">
              {vehicle.gear}
            </div>
            <div className="font-display text-base font-bold text-white leading-none font-mono-nums">
              {vehicle.speedKmh} <span className="text-[9px] text-slate-400 font-sans">KM/H</span>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono-nums text-[10px]">
            <div className="w-12 h-1.5 bg-black/60 rounded overflow-hidden" title="Fuel">
              <div
                className={`h-full ${vehicle.fuel < 20 ? 'bg-red-500' : 'bg-amber-400'}`}
                style={{ width: `${(vehicle.fuel / vehicle.maxFuel) * 100}%` }}
              />
            </div>
            <div className="w-12 h-1.5 bg-black/60 rounded overflow-hidden" title="Hull">
              <div
                className={`h-full ${vehicle.durability < 30 ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${(vehicle.durability / vehicle.maxDurability) * 100}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleVehicleCamera}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-[10px] text-white cursor-pointer"
              title="Toggle Camera (V)"
            >
              <Camera className="w-3 h-3 text-sky-400" />
              <span className="hidden sm:inline">{vehicle.cameraMode === 'interior' ? 'In' : 'Out'}</span>
            </button>
            <button
              type="button"
              onClick={onHonkHorn}
              className="p-1 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-amber-300 cursor-pointer"
              title="Horn (H)"
            >
              <Volume2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onExitVehicle}
              className="flex items-center gap-1 px-2 py-1 rounded bg-red-900/80 hover:bg-red-700 border border-red-400/40 text-[10px] font-bold text-white cursor-pointer"
              title="Exit Vehicle (E)"
            >
              <LogOut className="w-3 h-3" /> Exit
            </button>
          </div>
        </div>

        {/* Compact Steering Mode Switcher */}
        {vehicle.isDriver && (
          <div className="flex items-center gap-1 bg-[#0b1016]/80 border border-white/15 rounded px-1 py-0.5 text-[9px]">
            {(
              [
                { id: 'pad', label: 'Pad' },
                { id: 'tilt', label: 'Tilt' },
                { id: 'wheel', label: 'Wheel' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeControlMode(m.id)}
                className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                  controlMode === m.id
                    ? 'bg-amber-500 text-[#0B0E11]'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* MOUNTED HEAVY MACHINE GUN TRIGGER FOR OPEN TRUCKS (Driver & Passengers!) */}
      {vehicle.hasMountedGun && (
        <div
          ref={turretZoneRef}
          className="fixed bottom-36 right-4 pointer-events-auto drive-control-surface"
        >
          <button
            type="button"
            {...makeHoldButtonHandlers('turret')}
            className={`drive-control-surface w-20 h-16 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-xs tracking-wider cursor-pointer shadow-lg transition-transform ${
              pressed.turret
                ? 'bg-amber-500 border-amber-200 text-[#0B0E11] scale-95'
                : 'bg-red-950/90 border-amber-400/75 text-amber-200 hover:bg-red-900'
            }`}
            title="Hold to Fire Mounted .50-Cal Machine Gun (Click / F)"
          >
            <span className="text-base leading-none pointer-events-none">⊕</span>
            <span className="mt-0.5 pointer-events-none">FIRE MG</span>
          </button>
        </div>
      )}

      {/* LEFT SIDE STEERING INTERFACE (Continuous press-and-hold Left / Right, Tilt, or Virtual Wheel) */}
      {vehicle.isDriver && (
        <>
          <div
            ref={leftZoneRef}
            className="fixed bottom-4 left-4 pointer-events-auto drive-control-surface"
          >
            {controlMode === 'pad' && (
              <div className="flex items-center gap-3 drive-control-surface">
                <button
                  type="button"
                  aria-label="Steer Left"
                  {...makeHoldButtonHandlers('left')}
                  className={`drive-control-surface w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-bold text-xs cursor-pointer transition-transform ${
                    pressed.left
                      ? 'bg-amber-500 border-amber-200 text-[#0B0E11] scale-95 shadow-[0_0_16px_rgba(245,158,11,0.5)]'
                      : 'bg-[#0e141c]/90 border-white/25 text-white'
                  }`}
                >
                  <ChevronLeft className="w-8 h-8 pointer-events-none" />
                  <span className="pointer-events-none">LEFT</span>
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  {...makeHoldButtonHandlers('right')}
                  className={`drive-control-surface w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-bold text-xs cursor-pointer transition-transform ${
                    pressed.right
                      ? 'bg-amber-500 border-amber-200 text-[#0B0E11] scale-95 shadow-[0_0_16px_rgba(245,158,11,0.5)]'
                      : 'bg-[#0e141c]/90 border-white/25 text-white'
                  }`}
                >
                  <ChevronRight className="w-8 h-8 pointer-events-none" />
                  <span className="pointer-events-none">RIGHT</span>
                </button>
              </div>
            )}

            {controlMode === 'tilt' && (
              <div className="w-56 bg-[#0d131a]/92 border border-amber-500/40 rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between text-amber-400 font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4" /> Tilt Steering
                  </span>
                  <span className="font-mono-nums text-[10px] text-slate-300">
                    {Math.round(tiltSteer * 45)}°
                  </span>
                </div>
                {tiltPermissionNeeded && (
                  <button
                    type="button"
                    onClick={requestIosTiltPermission}
                    className="w-full py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-[11px] cursor-pointer"
                  >
                    Enable Phone Tilt Sensor
                  </button>
                )}
                <div className="relative h-3 bg-black/70 rounded-full border border-white/15 overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white/30" />
                  <div
                    className="absolute top-0 bottom-0 w-4 rounded-full bg-amber-400 -translate-x-1/2"
                    style={{ left: `${50 + tiltSteer * 44}%` }}
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>{tiltAvailable ? 'Gyro Active' : 'Tilt or Slide to Steer'}</span>
                    <span>L / R</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={tiltSteer}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setTiltSteer(v);
                      onVehicleInputRef.current({ steer: v });
                    }}
                    onPointerUp={() => {
                      if (!tiltAvailable) {
                        setTiltSteer(0);
                        onVehicleInputRef.current({ steer: 0 });
                      }
                    }}
                    onPointerCancel={() => {
                      if (!tiltAvailable) {
                        setTiltSteer(0);
                        onVehicleInputRef.current({ steer: 0 });
                      }
                    }}
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>
            )}

            {controlMode === 'wheel' && (
              <div className="flex flex-col items-center gap-1.5 drive-control-surface">
                <div
                  onPointerDown={handleWheelDown}
                  onPointerMove={handleWheelMove}
                  onPointerUp={handleWheelUp}
                  onPointerCancel={handleWheelUp}
                  onLostPointerCapture={handleWheelUp}
                  onContextMenu={(e) => e.preventDefault()}
                  className="drive-control-surface w-36 h-36 rounded-full bg-[#0c1118]/85 border border-white/15 flex items-center justify-center cursor-grab active:cursor-grabbing"
                >
                  <svg
                    viewBox="0 0 140 140"
                    className="w-32 h-32 pointer-events-none"
                    style={{ transform: `rotate(${visualAngleDeg}deg)` }}
                  >
                    <circle cx="70" cy="70" r="56" fill="none" stroke="#1f2937" strokeWidth="14" />
                    <circle cx="70" cy="70" r="56" fill="none" stroke="#475569" strokeWidth="2" />
                    <rect x="65" y="7" width="10" height="14" rx="2" fill="#dc2626" />
                    <line x1="20" y1="70" x2="120" y2="70" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                    <line x1="70" y1="70" x2="70" y2="120" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                    <circle cx="70" cy="70" r="18" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.5" />
                    <circle cx="70" cy="70" r="6" fill="#f59e0b" />
                  </svg>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-slate-300 bg-[#0b1016]/85 px-2 py-0.5 rounded border border-white/10 pointer-events-none">
                  <Compass className="w-3 h-3 text-amber-400" /> Drag Wheel to Steer
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SIDE PEDALS: Continuous Hold-to-Drive GAS, BRAKE, REV, DRIFT */}
          <div
            ref={rightZoneRef}
            className="fixed bottom-4 right-4 pointer-events-auto drive-control-surface flex items-end gap-2"
          >
            <div className="flex flex-col gap-2 drive-control-surface">
              <button
                type="button"
                aria-label="Handbrake Drift"
                {...makeHoldButtonHandlers('handbrake')}
                className={`drive-control-surface w-16 h-12 rounded-lg border-2 font-display font-bold text-xs tracking-wider cursor-pointer transition-transform ${
                  pressed.handbrake
                    ? 'bg-red-600 border-red-200 text-white scale-95 shadow-[0_0_14px_rgba(239,68,68,0.5)]'
                    : 'bg-[#121820]/92 border-red-500/50 text-red-300'
                }`}
              >
                <span className="pointer-events-none">DRIFT</span>
              </button>
              <button
                type="button"
                aria-label="Reverse"
                {...makeHoldButtonHandlers('reverse')}
                className={`drive-control-surface w-16 h-14 rounded-lg border-2 font-display font-bold text-xs tracking-wider cursor-pointer transition-transform ${
                  pressed.reverse
                    ? 'bg-amber-500 border-amber-200 text-[#0B0E11] scale-95 shadow-[0_0_14px_rgba(245,158,11,0.5)]'
                    : 'bg-[#121820]/92 border-amber-500/45 text-amber-300'
                }`}
              >
                <span className="pointer-events-none">REV</span>
              </button>
            </div>

            {/* Hold-to-Brake Pedal */}
            <button
              type="button"
              aria-label="Brake"
              {...makeHoldButtonHandlers('brake')}
              className={`drive-control-surface w-16 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-xs tracking-wider cursor-pointer transition-transform ${
                pressed.brake
                  ? 'bg-red-600 border-red-200 text-white scale-95 shadow-[0_0_16px_rgba(239,68,68,0.55)]'
                  : 'bg-[#141b24]/92 border-white/25 text-slate-200'
              }`}
              title="Press and hold to brake smoothly"
            >
              <span className="text-lg leading-none pointer-events-none">■</span>
              <span className="mt-1 pointer-events-none">BRAKE</span>
            </button>

            {/* Hold-to-Accelerate GAS Pedal */}
            <button
              type="button"
              aria-label="Accelerate"
              {...makeHoldButtonHandlers('gas')}
              className={`drive-control-surface w-18 h-28 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-sm tracking-wider cursor-pointer transition-transform ${
                pressed.gas
                  ? 'bg-emerald-500 border-emerald-200 text-[#0B0E11] scale-95 shadow-[0_0_18px_rgba(16,185,129,0.6)]'
                  : 'bg-emerald-950/90 border-emerald-400/60 text-emerald-300'
              }`}
              title="Press and hold to accelerate continuously"
            >
              <span className="text-xl leading-none pointer-events-none">▲</span>
              <span className="mt-1 pointer-events-none">GAS</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
