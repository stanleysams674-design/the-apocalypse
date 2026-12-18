import React, { useEffect, useState } from 'react';
import {
  Copy,
  Flag,
  HeartPulse,
  Lock,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Send,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { CHARACTERS } from '../game/data';
import { ChatMessage, PublicRoomSummary, RemotePlayerState } from '../game/types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface MultiplayerModalProps {
  playerId: string | null;
  roomCode: string | null;
  roomName: string;
  isPublicRoom: boolean;
  remotePlayers: RemotePlayerState[];
  chatMessages: ChatMessage[];
  voiceActive: boolean;
  voiceMuted: boolean;
  voiceChannel: 'proximity' | 'team';
  voiceError: string | null;
  roomError: string | null;
  onCreateRoom: (username: string, roomName: string, isPublic: boolean) => void;
  onJoinRoom: (username: string, code: string) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onEnableOrToggleMic: () => void;
  onChangeVoiceChannel: (ch: 'proximity' | 'team') => void;
  onToggleMutePeer: (peerId: string) => boolean;
  onRevivePeer: (peerId: string) => void;
  onReportPeer: (peerId: string) => void;
  onTriggerPackedHorde?: () => void;
  onEnterWorld: () => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  playerId,
  roomCode,
  roomName,
  isPublicRoom,
  remotePlayers,
  chatMessages,
  voiceActive,
  voiceMuted,
  voiceChannel,
  voiceError,
  roomError,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendChat,
  onEnableOrToggleMic,
  onChangeVoiceChannel,
  onToggleMutePeer,
  onRevivePeer,
  onReportPeer,
  onTriggerPackedHorde,
  onEnterWorld,
  onClose,
}) => {
  const isOnline = useOnlineStatus();
  const [username, setUsername] = useState('Survivor_' + Math.floor(100 + Math.random() * 899));
  const [newRoomName, setNewRoomName] = useState('Outpost Haven Squad');
  const [newIsPublic, setNewIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [mutedMap, setMutedMap] = useState<Record<string, boolean>>({});
  const [reportedMap, setReportedMap] = useState<Record<string, boolean>>({});

  const fetchRooms = async () => {
    if (!isOnline) {
      setPublicRooms([]);
      return;
    }
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = await res.json();
        setPublicRooms(data.rooms || []);
      }
    } catch {
      // ignore offline or unreachable server errors
    }
  };

  useEffect(() => {
    fetchRooms();
  }, [roomCode, isOnline]);

  const copyRoomCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/78">
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-[#0e1318] border border-white/15 rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                Online Co-Op Multiplayer & Proximity Voice
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Real-time WebSocket rooms with live 3D survivor sync, resource sharing, and WebRTC proximity audio.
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

        <div className="p-6 overflow-y-auto flex-1">
          {!isOnline ? (
            <div className="flex flex-col items-center justify-center text-center py-10 px-4 max-w-md mx-auto space-y-4">
              <div className="w-14 h-14 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <WifiOff className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-bold text-white uppercase">
                  You Are Currently Offline
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                  Online Co-Op Multiplayer requires an active internet connection. All single-player modes—Story Mode, Free Survival, Vehicles, Shelter Building, and Character Customization—work 100% offline.
                </p>
              </div>
              <button
                onClick={onEnterWorld}
                className="px-6 py-2.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs uppercase tracking-wider rounded-md cursor-pointer"
              >
                Play Offline Solo Mode
              </button>
            </div>
          ) : !roomCode ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left: Create or Join */}
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Survivor Username
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={20}
                    className="w-full px-3 py-2 bg-[#141a22] border border-white/15 rounded text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="p-4 bg-[#141a22] border border-white/10 rounded-md space-y-3">
                  <h3 className="text-sm font-semibold text-white">Create Multiplayer Room</h3>
                  <input
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Room Name"
                    maxLength={32}
                    className="w-full px-3 py-2 bg-[#0e1318] border border-white/10 rounded text-sm text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => setNewIsPublic(true)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded text-xs font-medium cursor-pointer border ${
                        newIsPublic
                          ? 'bg-amber-600/20 border-amber-500 text-white'
                          : 'bg-[#0e1318] border-white/10 text-slate-400'
                      }`}
                    >
                      <Unlock className="w-3.5 h-3.5" /> Public Room
                    </button>
                    <button
                      onClick={() => setNewIsPublic(false)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded text-xs font-medium cursor-pointer border ${
                        !newIsPublic
                          ? 'bg-amber-600/20 border-amber-500 text-white'
                          : 'bg-[#0e1318] border-white/10 text-slate-400'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" /> Private Room
                    </button>
                  </div>
                  <button
                    onClick={() => onCreateRoom(username, newRoomName, newIsPublic)}
                    className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-sm rounded cursor-pointer"
                  >
                    Create & Enter Room
                  </button>
                </div>

                <div className="p-4 bg-[#141a22] border border-white/10 rounded-md space-y-3">
                  <h3 className="text-sm font-semibold text-white">Join by 6-Character Room Code</h3>
                  <div className="flex gap-2">
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="e.g. A7K9P2"
                      maxLength={6}
                      className="flex-1 px-3 py-2 bg-[#0e1318] border border-white/10 rounded text-sm font-mono-nums tracking-widest text-white uppercase"
                    />
                    <button
                      onClick={() => onJoinRoom(username, joinCode)}
                      disabled={joinCode.trim().length < 4}
                      className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-semibold text-sm rounded cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                  {roomError && <p className="text-xs text-red-400">{roomError}</p>}
                </div>
              </div>

              {/* Right: Active Public Rooms */}
              <div className="flex flex-col bg-[#141a22] border border-white/10 rounded-md p-4">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <span className="text-sm font-semibold text-white">Public Rooms</span>
                  <button
                    onClick={fetchRooms}
                    className="flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
                <div className="mt-3 space-y-2 flex-1">
                  {publicRooms.length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">
                      No active public rooms yet. Create a room and share your 6-character code with friends to play together in real time.
                    </p>
                  ) : (
                    publicRooms.map((r) => (
                      <div
                        key={r.code}
                        className="p-3 bg-[#0e1318] border border-white/10 rounded flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{r.name}</div>
                          <div className="text-xs text-slate-400 font-mono-nums">
                            Code {r.code} · {r.playerCount}/{r.maxPlayers} survivors
                          </div>
                        </div>
                        <button
                          onClick={() => onJoinRoom(username, r.code)}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
                        >
                          Join
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* ACTIVE ROOM VIEW */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="p-4 bg-[#141a22] border border-amber-500/40 rounded-md flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-amber-400 font-semibold">
                      {isPublicRoom ? 'Public Room' : 'Private Room'}
                    </div>
                    <div className="font-display text-2xl font-bold text-white">{roomName}</div>
                    <div className="text-xs text-slate-300 font-mono-nums mt-0.5">
                      Invite Code: <span className="text-white font-bold">{roomCode}</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <button
                      onClick={copyRoomCode}
                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#1e2733] hover:bg-[#2a3647] text-white text-xs rounded cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? 'Copied' : 'Copy Code'}
                    </button>
                    <button
                      onClick={onLeaveRoom}
                      className="px-3 py-1.5 bg-red-950/70 hover:bg-red-900 text-red-200 text-xs rounded cursor-pointer"
                    >
                      Leave Room
                    </button>
                  </div>
                </div>

                {/* Proximity Voice Controls */}
                <div className="p-4 bg-[#141a22] border border-white/10 rounded-md space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white flex items-center gap-2">
                      <Radio className="w-4 h-4 text-teal-400" />
                      Proximity Voice Chat
                    </span>
                    <button
                      onClick={onEnableOrToggleMic}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                        voiceActive && !voiceMuted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#1f2936] text-slate-200'
                      }`}
                    >
                      {voiceActive && !voiceMuted ? (
                        <>
                          <Mic className="w-3.5 h-3.5" /> Mic Live
                        </>
                      ) : (
                        <>
                          <MicOff className="w-3.5 h-3.5" />{' '}
                          {voiceActive ? 'Muted' : 'Enable Mic'}
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => onChangeVoiceChannel('proximity')}
                      className={`flex-1 py-1.5 rounded text-xs font-medium cursor-pointer border ${
                        voiceChannel === 'proximity'
                          ? 'bg-teal-600/25 border-teal-500 text-white'
                          : 'bg-[#0e1318] border-white/10 text-slate-400'
                      }`}
                    >
                      Proximity Range (38m)
                    </button>
                    <button
                      onClick={() => onChangeVoiceChannel('team')}
                      className={`flex-1 py-1.5 rounded text-xs font-medium cursor-pointer border ${
                        voiceChannel === 'team'
                          ? 'bg-teal-600/25 border-teal-500 text-white'
                          : 'bg-[#0e1318] border-white/10 text-slate-400'
                      }`}
                    >
                      Full Team Radio
                    </button>
                  </div>
                  {voiceError && <p className="text-xs text-red-400">{voiceError}</p>}
                </div>

                {/* Connected Survivors Roster */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Survivors in Room ({remotePlayers.length}/11)
                  </div>
                  {remotePlayers.map((p) => {
                    const c = CHARACTERS.find((ch) => ch.id === p.characterId);
                    const isSelf = p.id === playerId;
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 bg-[#141a22] border border-white/10 rounded flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">
                            {p.username} {isSelf && '(You)'}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            {c?.name || p.characterId} · HP {p.hp}/{p.maxHp}
                            {p.inVehicleId
                              ? p.seatIndex === 0
                                ? ' · Driving Vehicle'
                                : ` · Car Seat ${(p.seatIndex ?? 1) + 1}`
                              : ''}
                            {p.speaking ? ' · Speaking' : ''}
                          </div>
                        </div>
                        {!isSelf && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => onRevivePeer(p.id)}
                              className="p-1.5 bg-teal-900/60 hover:bg-teal-800 text-teal-200 rounded cursor-pointer"
                              title="Assist / Revive Teammate"
                            >
                              <HeartPulse className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                const m = onToggleMutePeer(p.id);
                                setMutedMap((prev) => ({ ...prev, [p.id]: m }));
                              }}
                              className="p-1.5 bg-[#1e2733] hover:bg-[#2a3647] text-slate-200 rounded cursor-pointer"
                              title="Mute Player Voice"
                            >
                              {mutedMap[p.id] ? (
                                <VolumeX className="w-3.5 h-3.5 text-red-400" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => {
                                onReportPeer(p.id);
                                setReportedMap((prev) => ({ ...prev, [p.id]: true }));
                              }}
                              className="p-1.5 bg-[#1e2733] hover:bg-red-950 text-slate-400 hover:text-red-300 rounded cursor-pointer"
                              title="Report Player"
                            >
                              <Flag
                                className={`w-3.5 h-3.5 ${reportedMap[p.id] ? 'text-red-400' : ''}`}
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 bg-[#121922] border border-amber-500/30 rounded text-[11px] text-slate-300 space-y-2">
                  <div>
                    <span className="font-bold text-amber-300">Shared Getaway Vehicles:</span>{' '}
                    Walk up to any car or pickup truck (even with a teammate driving) and press{' '}
                    <span className="font-mono-nums font-bold text-white">E</span> to hop into a passenger seat and shoot zombies while escaping together!
                  </div>
                  {onTriggerPackedHorde && (
                    <button
                      onClick={onTriggerPackedHorde}
                      className="w-full py-2 bg-red-900/80 hover:bg-red-700 border border-red-400/50 text-white font-bold text-xs rounded cursor-pointer"
                    >
                      Launch Packed Zombie Horde Escape
                    </button>
                  )}
                </div>

                <button
                  onClick={onEnterWorld}
                  className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-sm rounded cursor-pointer"
                >
                  Return to 3D World
                </button>
              </div>

              {/* Room Live Chat */}
              <div className="flex flex-col h-[400px] bg-[#141a22] border border-white/10 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-300">
                  Team Radio Chat
                </div>
                <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
                  {chatMessages.length === 0 ? (
                    <p className="text-slate-500 text-center py-6">
                      Send coordinates, trade supplies, or coordinate hospital runs.
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="leading-relaxed">
                        <span className="font-semibold text-amber-400">{m.username}: </span>
                        <span className="text-slate-200">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    onSendChat(chatInput);
                    setChatInput('');
                  }}
                  className="p-2 border-t border-white/10 flex gap-2"
                >
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message squad..."
                    className="flex-1 px-3 py-1.5 bg-[#0e1318] border border-white/10 rounded text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] rounded cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
