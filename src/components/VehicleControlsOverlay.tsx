import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Fuel,
  LogOut,
  Skull,
  Smartphone,
  Users,
  Volume2,
  Wrench,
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
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [revHeld, setRevHeld] = useState(false);
  const [handbrakeHeld, setHandbrakeHeld] = useState(false);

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

  // Sync Option A Pad steering whenever left/right pad changes
  useEffect(() => {
    if (controlMode !== 'pad') return;
    const steer = (padRight ? 1 : 0) - (padLeft ? 1 : 0);
    onVehicleInput({ steer });
  }, [controlMode, padLeft, padRight, onVehicleInput]);

  // Reset steer when switching modes or unmounting
  useEffect(() => {
    onVehicleInput({ throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false });
    setPadLeft(false);
    setPadRight(false);
    setWheelSteer(0);
    setTiltSteer(0);
    return () => {
      onVehicleInput({ throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false });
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
      // Handle both portrait (gamma) and landscape (beta) orientation gracefully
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

  const setPedal = (
    pedal: 'throttle' | 'brake' | 'reverse' | 'handbrake',
    active: boolean
  ) => {
    if (pedal === 'throttle') {
      setGasHeld(active);
      onVehicleInput({ throttle: active ? 1 : 0 });
    } else if (pedal === 'brake') {
      setBrakeHeld(active);
      onVehicleInput({ brake: active ? 1 : 0 });
    } else if (pedal === 'reverse') {
      setRevHeld(active);
      onVehicleInput({ reverse: active ? 1 : 0 });
    } else {
      setHandbrakeHeld(active);
      onVehicleInput({ handbrake: active });
    }
  };

  const visualAngleDeg =
    controlMode === 'wheel'
      ? wheelSteer * 135
      : vehicle.steeringAngle * 135;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Top-Center Automotive Telemetry Cluster & Quick Mode Switcher */}
      <div className="fixed top-14 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center gap-2 max-w-[94vw]">
        <div className="bg-[#0b1016]/92 border border-amber-500/40 rounded-lg px-4 py-2 flex flex-wrap items-center justify-center gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-amber-500/20 border border-amber-400/60 flex items-center justify-center font-display text-lg font-bold text-amber-300">
              {vehicle.gear}
            </div>
            <div>
              <div className="font-display text-lg font-bold text-white leading-none font-mono-nums">
                {vehicle.speedKmh} <span className="text-[10px] text-slate-400 font-sans">KM/H</span>
              </div>
              <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                {vehicle.name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono-nums text-[11px]">
            <div>
              <div className="text-[9px] text-slate-400 uppercase">Fuel</div>
              <div className="w-16 h-1.5 bg-black/60 rounded overflow-hidden mt-0.5">
                <div
                  className={`h-full ${vehicle.fuel < 20 ? 'bg-red-500' : 'bg-amber-400'}`}
                  style={{ width: `${(vehicle.fuel / vehicle.maxFuel) * 100}%` }}
                />
              </div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 uppercase">Hull</div>
              <div className="w-16 h-1.5 bg-black/60 rounded overflow-hidden mt-0.5">
                <div
                  className={`h-full ${vehicle.durability < 30 ? 'bg-red-500' : 'bg-emerald-400'}`}
                  style={{ width: `${(vehicle.durability / vehicle.maxDurability) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Vehicle Seat & Squad Occupants Indicator */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141c25] border border-white/10 text-[11px] text-slate-200">
            <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-mono-nums font-semibold text-emerald-300">
              {vehicle.occupants.length > 0
                ? `${vehicle.occupants.length}/${vehicle.maxSeats}`
                : `${1 + vehicle.passengers.length}/${vehicle.maxSeats}`}
            </span>
            <span className="hidden sm:inline text-slate-300 truncate max-w-[180px]">
              {vehicle.occupants.length > 0
                ? vehicle.occupants
                    .map((o) => (o.seatIndex === 0 ? `${o.username} (Driver)` : o.username))
                    .join(', ')
                : vehicle.passengers.length > 0
                  ? `You + ${vehicle.passengers.slice(0, 2).join(', ')}`
                  : 'Driver Seat (1/4)'}
            </span>
          </div>

          {/* Vehicle Utility Actions */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToggleVehicleCamera}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-[11px] text-white cursor-pointer"
              title="Toggle Interior / Exterior Camera (V)"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>{vehicle.cameraMode === 'interior' ? 'Interior' : 'Exterior'}</span>
            </button>
            <button
              onClick={onHonkHorn}
              className="p-1.5 rounded bg-[#18222d] hover:bg-[#223040] border border-white/15 text-amber-300 cursor-pointer"
              title="Horn (H)"
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onRefuel}
              className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#18222d] hover:bg-amber-600 hover:text-[#0B0E11] border border-white/15 text-[11px] text-amber-300 cursor-pointer"
              title="Use Fuel Can"
            >
              <Fuel className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onRepair}
              className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#18222d] hover:bg-sky-600 hover:text-white border border-white/15 text-[11px] text-sky-300 cursor-pointer"
              title="Use Repair Tool Kit"
            >
              <Wrench className="w-3.5 h-3.5" />
            </button>
            {onTriggerPackedHorde && !hordeEscapeActive && (
              <button
                onClick={onTriggerPackedHorde}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-red-950/85 hover:bg-red-800 border border-red-400/50 text-[11px] font-bold text-red-200 cursor-pointer"
                title="Spawn a packed zombie horde behind your vehicle to outrun!"
              >
                <Skull className="w-3.5 h-3.5 text-red-400" />
                <span className="hidden sm:inline">Horde Chase</span>
              </button>
            )}
            <button
              onClick={onExitVehicle}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-red-900/75 hover:bg-red-700 border border-red-400/40 text-[11px] font-bold text-white cursor-pointer"
              title="Exit Vehicle (E)"
            >
              <LogOut className="w-3.5 h-3.5" /> Exit
            </button>
          </div>
        </div>

        {/* Driver Mode Switcher OR Passenger Combat Banner */}
        {vehicle.isDriver ? (
          <div className="flex items-center gap-1 bg-[#0b1016]/90 border border-white/15 rounded-md p-1 text-[10px]">
            {(
              [
                { id: 'pad', label: 'A: Pad Controls' },
                { id: 'tilt', label: 'B: Tilt Steering' },
                { id: 'wheel', label: 'C: Virtual Wheel' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => onChangeControlMode(m.id)}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  controlMode === m.id
                    ? 'bg-amber-500 text-[#0B0E11]'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="px-3 py-1 bg-[#0b1016]/92 border border-sky-400/45 rounded-md text-[11px] text-sky-200 font-medium">
            PASSENGER SEAT {vehicle.seatIndex + 1} · Driver:{' '}
            <span className="font-bold text-white">{vehicle.driverName || 'Teammate'}</span> — Click to shoot & press G to throw grenades out the window!
          </div>
        )}
      </div>

      {/* LEFT SIDE STEERING INTERFACE (Driver Only — Changes cleanly by Option A / B / C) */}
      {vehicle.isDriver && (
      <>
      <div className="fixed bottom-16 left-5 pointer-events-auto touch-none">
        {controlMode === 'pad' && (
          <div className="flex items-center gap-3">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                setPadLeft(true);
              }}
              onPointerUp={() => setPadLeft(false)}
              onPointerLeave={() => setPadLeft(false)}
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
                setPadRight(true);
              }}
              onPointerUp={() => setPadRight(false)}
              onPointerLeave={() => setPadRight(false)}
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
            {/* Visual Tilt Horizon Bar */}
            <div className="relative h-3 bg-black/70 rounded-full border border-white/15 overflow-hidden">
              <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white/30" />
              <div
                className="absolute top-0 bottom-0 w-4 rounded-full bg-amber-400 -translate-x-1/2"
                style={{ left: `${50 + tiltSteer * 44}%` }}
              />
            </div>
            {/* Interactive fallback slider for desktop / non-gyro devices */}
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
                {/* Outer Steering Rim */}
                <circle
                  cx="70"
                  cy="70"
                  r="56"
                  fill="none"
                  stroke="#1f2937"
                  strokeWidth="14"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="56"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="2"
                />
                {/* Top Red Center Marker */}
                <rect x="65" y="7" width="10" height="14" rx="2" fill="#dc2626" />
                {/* 3 Tactical Spokes */}
                <line x1="20" y1="70" x2="120" y2="70" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                <line x1="70" y1="70" x2="70" y2="120" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                {/* Center Horn Hub */}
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

      {/* RIGHT SIDE PEDALS: Accelerate, Brake, Reverse, Handbrake */}
      <div className="fixed bottom-16 right-5 pointer-events-auto touch-none flex items-end gap-2.5">
        <div className="flex flex-col gap-2">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              setPedal('handbrake', true);
            }}
            onPointerUp={() => setPedal('handbrake', false)}
            onPointerLeave={() => setPedal('handbrake', false)}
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
              setPedal('reverse', true);
            }}
            onPointerUp={() => setPedal('reverse', false)}
            onPointerLeave={() => setPedal('reverse', false)}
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

        {/* Brake Pedal */}
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            setPedal('brake', true);
          }}
          onPointerUp={() => setPedal('brake', false)}
          onPointerLeave={() => setPedal('brake', false)}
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

        {/* Accelerator Pedal */}
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            setPedal('throttle', true);
          }}
          onPointerUp={() => setPedal('throttle', false)}
          onPointerLeave={() => setPedal('throttle', false)}
          onPointerCancel={() => setPedal('throttle', false)}
          className={`w-18 h-28 rounded-xl border-2 flex flex-col items-center justify-center font-display font-bold text-sm tracking-wider cursor-pointer ${
            gasHeld
              ? 'bg-emerald-500 border-emerald-200 text-[#0B0E11]'
              : 'bg-emerald-950/90 border-emerald-400/60 text-emerald-300'
          }`}
        >
          <span className="text-xl leading-none">▲</span>
          <span className="mt-1">GAS</span>
        </button>
      </div>
      </>
      )}
    </div>
  );
};
