import {
  CharacterCustomization,
  ChatMessage,
  MultiplayerVehicleState,
  PackedHordeEvent,
  RemotePlayerState,
} from './types';

export interface MultiplayerCallbacks {
  onConnected: (playerId: string) => void;
  onDisconnected: () => void;
  onRoomJoined: (room: {
    code: string;
    name: string;
    isPublic: boolean;
    hostId: string;
    shelterUpgrades: Record<string, number>;
    players: RemotePlayerState[];
    vehicles: MultiplayerVehicleState[];
  }) => void;
  onRoomError: (error: string) => void;
  onPlayerJoined: (player: RemotePlayerState) => void;
  onPlayerLeft: (playerId: string) => void;
  onPlayerState: (player: RemotePlayerState) => void;
  onVehicleState: (vehicle: MultiplayerVehicleState) => void;
  onVehicleFull: (vehicleId: string, message: string) => void;
  onHordeSpawned: (horde: PackedHordeEvent) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onShelterUpgrade: (upgradeId: string, level: number, username: string) => void;
  onSharedResource: (itemId: string, quantity: number, fromName: string) => void;
  onRevived: (byName: string) => void;
  onPlayerTurned?: (playerId: string, username: string, x: number, z: number) => void;
  onTurnedKilled?: (targetId: string, targetName: string, killerId: string, killerName: string) => void;
  onVoiceStatusChange: (active: boolean, muted: boolean, error?: string) => void;
}

interface PeerVoiceChannel {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  gainNode: GainNode | null;
  mutedByUser: boolean;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  public playerId: string | null = null;
  public roomCode: string | null = null;
  private localStream: MediaStream | null = null;
  private voiceAudioCtx: AudioContext | null = null;
  private peers = new Map<string, PeerVoiceChannel>();
  private micMuted = true;
  private voiceChannel: 'proximity' | 'team' = 'proximity';
  private mutedPeerIds = new Set<string>();

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return Promise.reject(
        new Error('Internet connection required for Online Multiplayer. Solo & Story Mode work offline.')
      );
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => resolve();
      ws.onerror = () =>
        reject(new Error('Could not connect to multiplayer server. Check your internet connection.'));
      ws.onclose = () => {
        this.roomCode = null;
        this.cleanupVoice();
        this.callbacks.onDisconnected();
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        this.handleMessage(msg);
      };
    });
  }

  private handleMessage(msg: Record<string, unknown>) {
    const type = String(msg.type || '');
    if (type === 'welcome') {
      this.playerId = String(msg.playerId || '');
      this.callbacks.onConnected(this.playerId);
    } else if (type === 'room:joined') {
      const room = msg.room as {
        code: string;
        name: string;
        isPublic: boolean;
        hostId: string;
        shelterUpgrades: Record<string, number>;
        players: RemotePlayerState[];
        vehicles?: MultiplayerVehicleState[];
      };
      this.roomCode = room.code;
      this.callbacks.onRoomJoined({
        ...room,
        vehicles: room.vehicles || [],
      });
      // Initiate WebRTC voice offers to existing players if voice is active
      if (this.localStream) {
        room.players.forEach((p) => {
          if (p.id !== this.playerId) {
            this.createPeerConnection(p.id, true);
          }
        });
      }
    } else if (type === 'room:error') {
      this.callbacks.onRoomError(String(msg.error || 'Room error'));
    } else if (type === 'player:joined') {
      const player = msg.player as RemotePlayerState;
      this.callbacks.onPlayerJoined(player);
    } else if (type === 'player:left') {
      const pid = String(msg.playerId || '');
      this.closePeer(pid);
      this.callbacks.onPlayerLeft(pid);
    } else if (type === 'player:state') {
      this.callbacks.onPlayerState(msg.player as RemotePlayerState);
    } else if (type === 'vehicle:state') {
      this.callbacks.onVehicleState(msg.vehicle as MultiplayerVehicleState);
    } else if (type === 'vehicle:full') {
      this.callbacks.onVehicleFull(
        String(msg.vehicleId || ''),
        String(msg.message || 'Vehicle is full!')
      );
    } else if (type === 'horde:spawned') {
      this.callbacks.onHordeSpawned(msg.horde as PackedHordeEvent);
    } else if (type === 'chat:message') {
      this.callbacks.onChatMessage(msg as unknown as ChatMessage);
    } else if (type === 'world:shelter_upgrade') {
      this.callbacks.onShelterUpgrade(
        String(msg.upgradeId || ''),
        Number(msg.level) || 1,
        String(msg.username || 'Teammate')
      );
    } else if (type === 'world:share_resource') {
      this.callbacks.onSharedResource(
        String(msg.itemId || ''),
        Number(msg.quantity) || 1,
        String(msg.fromName || 'Teammate')
      );
    } else if (type === 'player:revived') {
      this.callbacks.onRevived(String(msg.byName || 'Teammate'));
    } else if (type === 'player:turned') {
      this.callbacks.onPlayerTurned?.(
        String(msg.playerId || ''),
        String(msg.username || 'Teammate'),
        Number(msg.x) || 0,
        Number(msg.z) || 0
      );
    } else if (type === 'player:turned_killed') {
      this.callbacks.onTurnedKilled?.(
        String(msg.targetId || ''),
        String(msg.targetName || 'Teammate'),
        String(msg.killerId || ''),
        String(msg.killerName || 'Teammate')
      );
    } else if (type === 'webrtc:offer') {
      this.handleOffer(String(msg.fromId || ''), msg.payload as RTCSessionDescriptionInit);
    } else if (type === 'webrtc:answer') {
      this.handleAnswer(String(msg.fromId || ''), msg.payload as RTCSessionDescriptionInit);
    } else if (type === 'webrtc:ice') {
      this.handleIce(String(msg.fromId || ''), msg.payload as RTCIceCandidateInit);
    }
  }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async createRoom(params: {
    username: string;
    roomName: string;
    isPublic: boolean;
    characterId: string;
    customization: CharacterCustomization;
  }) {
    await this.connect();
    this.send({ type: 'room:create', ...params });
  }

  public async joinRoom(params: {
    code: string;
    username: string;
    characterId: string;
    customization: CharacterCustomization;
  }) {
    await this.connect();
    this.send({ type: 'room:join', ...params });
  }

  public leaveRoom() {
    this.send({ type: 'room:leave' });
    this.roomCode = null;
    this.cleanupVoice();
  }

  public sendPlayerState(state: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    hp: number;
    maxHp: number;
    infected: boolean;
    inVehicleId: string | null;
    seatIndex?: number;
    characterId: string;
  }) {
    if (!this.roomCode) return;
    this.send({
      type: 'player:state',
      ...state,
      speaking: Boolean(this.localStream && !this.micMuted),
    });
  }

  public sendVehicleEnter(vehicleId: string) {
    if (!this.roomCode) return;
    this.send({ type: 'vehicle:enter', vehicleId });
  }

  public sendVehicleExit(vehicleId: string) {
    if (!this.roomCode) return;
    this.send({ type: 'vehicle:exit', vehicleId });
  }

  public sendVehicleState(state: {
    vehicleId: string;
    x: number;
    z: number;
    rotY: number;
    speed: number;
    steeringAngle: number;
    fuel: number;
    durability: number;
    handbrake: boolean;
  }) {
    if (!this.roomCode) return;
    this.send({ type: 'vehicle:state', ...state });
  }

  public triggerPackedHorde(centerX: number, centerZ: number, count = 40) {
    if (!this.roomCode) return;
    this.send({ type: 'horde:trigger', centerX, centerZ, count });
  }

  public sendChat(text: string) {
    if (!this.roomCode) return;
    this.send({ type: 'chat:message', text });
  }

  public sendShelterUpgrade(upgradeId: string, level: number) {
    if (!this.roomCode) return;
    this.send({ type: 'world:shelter_upgrade', upgradeId, level });
  }

  public shareResource(itemId: string, quantity = 1) {
    if (!this.roomCode) return;
    this.send({ type: 'world:share_resource', itemId, quantity });
  }

  public revivePlayer(targetId: string) {
    if (!this.roomCode) return;
    this.send({ type: 'player:revive', targetId });
  }

  public sendPlayerTurned() {
    if (!this.roomCode) return;
    this.send({ type: 'player:turned' });
  }

  public damageTurnedPlayer(targetId: string, damage: number) {
    if (!this.roomCode) return;
    this.send({ type: 'player:damage_turned', targetId, damage: Math.max(1, Math.round(damage)) });
  }

  public reportPlayer(targetId: string) {
    if (!this.roomCode) return;
    this.send({ type: 'player:report', targetId });
  }

  // --- Proximity Voice Chat via WebRTC ---
  public async enableVoice(remotePlayerIds: string[]) {
    if (this.localStream) {
      this.setMicMuted(false);
      return;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micMuted = false;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.voiceAudioCtx = new AudioCtx();
      this.callbacks.onVoiceStatusChange(true, false);
      remotePlayerIds.forEach((id) => {
        if (id !== this.playerId) {
          this.createPeerConnection(id, true);
        }
      });
    } catch {
      this.callbacks.onVoiceStatusChange(false, true, 'Microphone permission denied or unavailable.');
    }
  }

  public setMicMuted(muted: boolean) {
    this.micMuted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
    this.callbacks.onVoiceStatusChange(Boolean(this.localStream), this.micMuted);
  }

  public setVoiceChannel(channel: 'proximity' | 'team') {
    this.voiceChannel = channel;
  }

  public toggleMutePeer(peerId: string): boolean {
    if (this.mutedPeerIds.has(peerId)) {
      this.mutedPeerIds.delete(peerId);
    } else {
      this.mutedPeerIds.add(peerId);
    }
    const ch = this.peers.get(peerId);
    if (ch) {
      ch.mutedByUser = this.mutedPeerIds.has(peerId);
      ch.audioEl.muted = ch.mutedByUser;
    }
    return this.mutedPeerIds.has(peerId);
  }

  public updateProximityVolumes(localX: number, localZ: number, remotes: RemotePlayerState[]) {
    const maxHearingDist = 38;
    for (const remote of remotes) {
      const ch = this.peers.get(remote.id);
      if (!ch) continue;
      if (ch.mutedByUser) {
        ch.audioEl.volume = 0;
        if (ch.gainNode) ch.gainNode.gain.value = 0;
        continue;
      }
      if (this.voiceChannel === 'team') {
        ch.audioEl.volume = 1;
        if (ch.gainNode) ch.gainNode.gain.value = 1;
      } else {
        const dist = Math.hypot(remote.x - localX, remote.z - localZ);
        const vol = dist >= maxHearingDist ? 0 : Math.pow(1 - dist / maxHearingDist, 1.4);
        ch.audioEl.volume = Math.max(0, Math.min(1, vol));
        if (ch.gainNode) ch.gainNode.gain.value = vol;
      }
    }
  }

  private async createPeerConnection(peerId: string, initiator: boolean) {
    this.closePeer(peerId);
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        if (this.localStream) pc.addTrack(track, this.localStream);
      });
    }

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.muted = this.mutedPeerIds.has(peerId);

    const channel: PeerVoiceChannel = {
      pc,
      audioEl,
      gainNode: null,
      mutedByUser: this.mutedPeerIds.has(peerId),
    };
    this.peers.set(peerId, channel);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.send({ type: 'webrtc:ice', targetId: peerId, payload: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      audioEl.srcObject = stream;
      audioEl.play().catch(() => {});
      if (this.voiceAudioCtx) {
        try {
          const src = this.voiceAudioCtx.createMediaStreamSource(stream);
          const gain = this.voiceAudioCtx.createGain();
          src.connect(gain);
          gain.connect(this.voiceAudioCtx.destination);
          channel.gainNode = gain;
          audioEl.muted = true; // route through Web Audio GainNode
        } catch {
          // fallback to audioEl.volume
        }
      }
    };

    if (initiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.send({ type: 'webrtc:offer', targetId: peerId, payload: offer });
    }
  }

  private async handleOffer(fromId: string, offer: RTCSessionDescriptionInit) {
    await this.createPeerConnection(fromId, false);
    const ch = this.peers.get(fromId);
    if (!ch) return;
    await ch.pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await ch.pc.createAnswer();
    await ch.pc.setLocalDescription(answer);
    this.send({ type: 'webrtc:answer', targetId: fromId, payload: answer });
  }

  private async handleAnswer(fromId: string, answer: RTCSessionDescriptionInit) {
    const ch = this.peers.get(fromId);
    if (!ch) return;
    await ch.pc.setRemoteDescription(new RTCSessionDescription(answer));
  }

  private async handleIce(fromId: string, candidate: RTCIceCandidateInit) {
    const ch = this.peers.get(fromId);
    if (!ch) return;
    try {
      await ch.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore race
    }
  }

  private closePeer(peerId: string) {
    const ch = this.peers.get(peerId);
    if (ch) {
      ch.pc.close();
      ch.audioEl.srcObject = null;
      this.peers.delete(peerId);
    }
  }

  public cleanupVoice() {
    for (const id of Array.from(this.peers.keys())) {
      this.closePeer(id);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    if (this.voiceAudioCtx) {
      this.voiceAudioCtx.close().catch(() => {});
      this.voiceAudioCtx = null;
    }
    this.micMuted = true;
    this.callbacks.onVoiceStatusChange(false, true);
  }

  public disconnect() {
    this.cleanupVoice();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
