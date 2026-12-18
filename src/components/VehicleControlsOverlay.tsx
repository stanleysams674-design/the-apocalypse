import React, { useEffect, useRef, useState } from 'react';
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

export const VehicleControlsOverlay: React.FC<VehicleControlsOverlayProps> = ({
  vehicle,
  controlMode,
  tiltSensitivity,
  hordeEscapeActive,
  onChangeControlMode,
  onVehicleInput,
  onToggleVehicleCamera,
  onHonkHorn,
  onRefuel,
  onRepair,
  onTriggerPackedHorde,
  onExitVehicle,
}) => {
  const [padLeft, setPadLeft] = useState(false);
  const [padRight, setPadRight] = useState(false);
  const [driveCruise, setDriveCruise] = useState(false);
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [revHeld, setRevHeld] = useState(false);
  const [handbrakeHeld, setHandbrakeHeld] = useState(false);
  const [turretHeld, setTurretHeld] = useState(false);

  // Tilt Controls state
  const [tiltAvailable, setTiltAvailable] = useState(false);
  const [tiltPermissionNeeded, setTiltPermissionNeeded] = useState(false);
  const [tiltSteer, setTiltSteer] = useState(0);

  // Virtual Steering Wheel state (-1..1 mapped to ±135 deg)
  const [wheelSteer, setWheelSteer] = useState(0);
  const wheelDraggingRef = useRef(false);
  const wheelCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const wheelStartAngleRef = useRef(0);
  const wheelBaseSteerRef = useRef(0);
  const gasDownAtRef = useRef(0);

  // Sync Option A Pad steering whenever left/right pad changes
  useEffect(() => {
    if (controlMode !== 'pad') return;
    const steer = (padRight ? 1 : 0) - (padLeft ? 1 : 0);
    onVehicleInput({ steer });
  }, [controlMode, padLeft, padRight, onVehicleInput]);

  // Reset controls cleanly when switching modes or exiting vehicle
  useEffect(() => {
    onVehicleInput({ throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false, fireTurret: false });
    setPadLeft(false);
    setPadRight(false);
    setDriveCruise(false);
    setGasHeld(false);
    setBrakeHeld(false);
    setRevHeld(false);
    setHandbrakeHeld(false);
    setTurretHeld(false);
    setWheelSteer(0);
    setTiltSteer(0);
    return () => {
      onVehicleInput({ throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false, fireTurret: false });
    };
  }, [controlMode, onVehicleInput]);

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
        onVehicleInput({ steer: norm });
      }
    };

    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [controlMode, tiltSensitivity, onVehicleInput]);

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

  // Option C: Rotatable On-Screen Virtual Steering Wheel pointer handlers
  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
    wheelBaseSteerRef.current = wheelSteer;
    wheelDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelDraggingRef.current) return;
    e.stopPropagation();
    const curAngle = Math.atan2(
      e.clientY - wheelCenterRef.current.y,
      e.clientX - wheelCenterRef.current.x
    );
    let delta = curAngle - wheelStartAngleRef.current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const nextSteer = Math.max(-1, Math.min(1, wheelBaseSteerRef.current + delta / 2.2));
    setWheelSteer(nextSteer);
    onVehicleInput({ steer: nextSteer });
  };

  const handleWheelUp = () => {
    wheelDraggingRef.current = false;
    setWheelSteer(0);
    onVehicleInput({ steer: 0 });
  };

  // Smooth Tap-to-Drive GAS: a single tap engages continuous smooth forward driving (no tap-tap-tap!).
  // Tapping GAS again while cruising OR pressing BRAKE / REV / DRIFT disengages cleanly.
  const handleGasDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    gasDownAtRef.current = performance.now();
    if (driveCruise) {
      // Tapping GAS while already cruising smoothly toggles cruise off
      setDriveCruise(false);
      setGasHeld(false);
      onVehicleInput({ throttle: 0 });
    } else {
      setDriveCruise(true);
      setGasHeld(true);
      setBrakeHeld(false);
      setRevHeld(false);
      onVehicleInput({ throttle: 1, brake: 0, reverse: 0 });
    }
  };

  const handleGasUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setGasHeld(false);
    // Keep cruise engaged after tapping GAS so the car glides forward effortlessly without tap-tap-tap!
    // Only if held for a long press (>650ms) and released, keep cruising smoothly until brake/stop is pressed.
    if (driveCruise) {
      onVehicleInput({ throttle: 1 });
    }
  };

  const setPedal = (
    pedal: 'brake' | 'reverse' | 'handbrake',
    active: boolean
  ) => {
    if (active) {
      // Any brake, reverse, or drift pedal immediately cancels cruise gas
      setDriveCruise(false);
      setGasHeld(false);
    }
    if (pedal === 'brake') {
      setBrakeHeld(active);
      onVehicleInput({ brake: active ? 1 : 0, throttle: active ? 0 : driveCruise ? 1 : 0 });
    } else if (pedal === 'reverse') {
      setRevHeld(active);
      onVehicleInput({ reverse: active ? 1 : 0, throttle: active ? 0 : driveCruise ? 1 : 0 });
    } else {
      setHandbrakeHeld(active);
      onVehicleInput({ handbrake: active, throttle: active ? 0 : driveCruise ? 1 : 0 });
    }
  };

  const setTurretFire = (active: boolean) => {
    setTurretHeld(active);
    onVehicleInput({ fireTurret: active });
  };

  const visualAngleDeg =
    controlMode === 'wheel'
      ? wheelSteer * 135
      : vehicle.steeringAngle * 135;

  const gasActive = driveCruise || gasHeld;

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
              onClick={onToggleVehicleCamera}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-[10px] text-white cursor-pointer"
              title="Toggle Camera (V)"
            >
              <Camera className="w-3 h-3 text-sky-400" />
              <span className="hidden sm:inline">{vehicle.cameraMode === 'interior' ? 'In' : 'Out'}</span>
            </button>
            <button
              onClick={onHonkHorn}
              className="p-1 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-amber-300 cursor-pointer"
              title="Horn (H)"
            >
              <Volume2 className="w-3 h-3" />
            </button>
            <button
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
        <div className="fixed bottom-36 right-4 pointer-events-auto touch-none">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setTurretFire(true);
            }}
            onPointerUp={() => setTurretFire(false)}
            onPointerCancel={() => setTurretFire(false)}
            className={`w-20 h-16 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-xs tracking-wider cursor-pointer shadow-lg ${
              turretHeld
                ? 'bg-amber-500 border-amber-200 text-[#0B0E11]'
                : 'bg-red-950/90 border-amber-400/75 text-amber-200 hover:bg-red-900'
            }`}
            title="Fire Mounted .50-Cal Machine Gun (Click / F)"
          >
            <span className="text-base leading-none">⊕</span>
            <span className="mt-0.5">FIRE MG</span>
          </button>
        </div>
      )}

      {/* LEFT SIDE STEERING INTERFACE (Tucked neatly at bottom-left corner) */}
      {vehicle.isDriver && (
      <>
      <div className="fixed bottom-4 left-4 pointer-events-auto touch-none">
        {controlMode === 'pad' && (
          <div className="flex items-center gap-3">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                setPadLeft(true);
              }}
              onPointerUp={() => setPadLeft(false)}
              onPointerCancel={() => setPadLeft(false)}
              className={`w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-bold text-xs cursor-pointer ${
                padLeft
                  ? 'bg-amber-500 border-amber-200 text-[#0B0E11]'
                  : 'bg-[#0e141c]/90 border-white/25 text-white'
              }`}
            >
              <ChevronLeft className="w-8 h-8" />
              <span>LEFT</span>
            </button>
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                setPadRight(true);
              }}
              onPointerUp={() => setPadRight(false)}
              onPointerCancel={() => setPadRight(false)}
              className={`w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-bold text-xs cursor-pointer ${
                padRight
                  ? 'bg-amber-500 border-amber-200 text-[#0B0E11]'
                  : 'bg-[#0e141c]/90 border-white/25 text-white'
              }`}
            >
              <ChevronRight className="w-8 h-8" />
              <span>RIGHT</span>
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
                  onVehicleInput({ steer: v });
                }}
                onPointerUp={() => {
                  if (!tiltAvailable) {
                    setTiltSteer(0);
                    onVehicleInput({ steer: 0 });
                  }
                }}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        )}

        {controlMode === 'wheel' && (
          <div className="flex flex-col items-center gap-1.5">
            <div
              onPointerDown={handleWheelDown}
              onPointerMove={handleWheelMove}
              onPointerUp={handleWheelUp}
              onPointerCancel={handleWheelUp}
              className="w-36 h-36 rounded-full bg-[#0c1118]/85 border border-white/15 flex items-center justify-center cursor-grab active:cursor-grabbing"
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
            <div className="flex items-center gap-1 text-[10px] text-slate-300 bg-[#0b1016]/85 px-2 py-0.5 rounded border border-white/10">
              <Compass className="w-3 h-3 text-amber-400" /> Drag Wheel to Steer
            </div>
          </div>
        )}
      </div>

      {/* RIGHT SIDE PEDALS: Smooth Tap-to-Drive GAS, Brake, Reverse, Drift */}
      <div className="fixed bottom-4 right-4 pointer-events-auto touch-none flex items-end gap-2">
        <div className="flex flex-col gap-2">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setPedal('handbrake', true);
            }}
            onPointerUp={() => setPedal('handbrake', false)}
            onPointerCancel={() => setPedal('handbrake', false)}
            className={`w-16 h-12 rounded-lg border-2 font-display font-bold text-xs tracking-wider cursor-pointer ${
              handbrakeHeld
                ? 'bg-red-600 border-red-200 text-white'
                : 'bg-[#121820]/92 border-red-500/50 text-red-300'
            }`}
          >
            DRIFT
          </button>
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setPedal('reverse', true);
            }}
            onPointerUp={() => setPedal('reverse', false)}
            onPointerCancel={() => setPedal('reverse', false)}
            className={`w-16 h-14 rounded-lg border-2 font-display font-bold text-xs tracking-wider cursor-pointer ${
              revHeld
                ? 'bg-amber-500 border-amber-200 text-[#0B0E11]'
                : 'bg-[#121820]/92 border-amber-500/45 text-amber-300'
            }`}
          >
            REV
          </button>
        </div>

        {/* Brake / Stop Pedal */}
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            setPedal('brake', true);
          }}
          onPointerUp={() => setPedal('brake', false)}
          onPointerCancel={() => setPedal('brake', false)}
          className={`w-16 h-20 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-xs tracking-wider cursor-pointer ${
            brakeHeld
              ? 'bg-red-600 border-red-200 text-white'
              : 'bg-[#141b24]/92 border-white/25 text-slate-200'
          }`}
        >
          <span className="text-lg leading-none">■</span>
          <span className="mt-1">BRAKE</span>
        </button>

        {/* Tap-Once-To-Drive Accelerator Pedal */}
        <button
          onPointerDown={handleGasDown}
          onPointerUp={handleGasUp}
          onPointerCancel={handleGasUp}
          className={`w-18 h-28 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-sm tracking-wider cursor-pointer transition-colors ${
            gasActive
              ? 'bg-emerald-500 border-emerald-200 text-[#0B0E11] shadow-[0_0_18px_rgba(16,185,129,0.55)]'
              : 'bg-emerald-950/90 border-emerald-400/60 text-emerald-300'
          }`}
          title="Tap once to drive smoothly — tap again or Brake to stop"
        >
          <span className="text-xl leading-none">▲</span>
          <span className="mt-1">{gasActive ? 'DRIVE' : 'GAS'}</span>
        </button>
      </div>
      </>
      )}
    </div>
  );
};
