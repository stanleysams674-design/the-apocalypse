import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomPlayer {
  id: string;
  username: string;
  characterId: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  infected: boolean;
  turned: boolean;
  turnedHp: number;
  turnedMaxHp: number;
  inVehicleId: string | null;
  seatIndex: number;
  speaking: boolean;
  customization: {
    outfitIndex: number;
    hairIndex: number;
    accessoryIndex: number;
  };
  ws: WebSocket;
}

interface VehicleOccupant {
  playerId: string;
  username: string;
  characterId: string;
  seatIndex: number;
}

interface ServerVehicleState {
  id: string;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  steeringAngle: number;
  fuel: number;
  durability: number;
  handbrake: boolean;
  driverId: string | null;
  driverName: string | null;
  maxSeats: number;
  occupants: VehicleOccupant[];
}

interface RoomState {
  code: string;
  name: string;
  isPublic: boolean;
  hostId: string;
  createdAt: number;
  shelterUpgrades: Record<string, number>;
  players: Map<string, RoomPlayer>;
  vehicles: Map<string, ServerVehicleState>;
}

const INITIAL_ROOM_VEHICLES: Omit<
  ServerVehicleState,
  'speed' | 'steeringAngle' | 'fuel' | 'durability' | 'handbrake' | 'driverId' | 'driverName' | 'occupants'
>[] = [
  // Outpost Haven Shelter Mission-Ready Fleet
  { id: 'veh_raptor_base', x: -43, z: 54, rotY: Math.PI / 2, maxSeats: 6 },
  { id: 'veh_suv_base', x: -43, z: 62, rotY: Math.PI / 2, maxSeats: 6 },
  { id: 'veh_muscle_base', x: -43, z: 70, rotY: Math.PI / 2, maxSeats: 6 },
  // City Streets, Dealership, Train Station & Medical District Fleet
  { id: 'veh_sedan', x: -24, z: -24, rotY: 0, maxSeats: 6 },
  { id: 'veh_pickup', x: -16, z: -48, rotY: Math.PI / 2, maxSeats: 6 },
  { id: 'veh_van', x: 16, z: 70, rotY: -Math.PI / 2, maxSeats: 6 },
  { id: 'veh_offroad', x: 52, z: -52, rotY: Math.PI, maxSeats: 6 },
  { id: 'veh_raptor_dealer', x: 64, z: -52, rotY: Math.PI, maxSeats: 6 },
  { id: 'veh_police', x: 66, z: 32, rotY: -Math.PI / 2, maxSeats: 6 },
  { id: 'veh_ambulance', x: 88, z: -76, rotY: 0, maxSeats: 6 },
  { id: 'veh_suv_station', x: 10, z: 112, rotY: Math.PI / 2, maxSeats: 6 },
];

function createRoomVehicles(): Map<string, ServerVehicleState> {
  const map = new Map<string, ServerVehicleState>();
  for (const v of INITIAL_ROOM_VEHICLES) {
    map.set(v.id, {
      ...v,
      speed: 0,
      steeringAngle: 0,
      fuel: 85,
      durability: 100,
      handbrake: false,
      driverId: null,
      driverName: null,
      occupants: [],
    });
  }
  return map;
}

const rooms = new Map<string, RoomState>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializePlayer(p: RoomPlayer) {
  return {
    id: p.id,
    username: p.username,
    characterId: p.characterId,
    x: p.x,
    y: p.y,
    z: p.z,
    rotY: p.rotY,
    hp: p.hp,
    maxHp: p.maxHp,
    infected: p.infected,
    turned: p.turned,
    turnedHp: p.turnedHp,
    turnedMaxHp: p.turnedMaxHp,
    inVehicleId: p.inVehicleId,
    seatIndex: p.seatIndex,
    speaking: p.speaking,
    customization: p.customization,
  };
}

function serializeVehicle(v: ServerVehicleState) {
  return {
    id: v.id,
    x: v.x,
    z: v.z,
    rotY: v.rotY,
    speed: v.speed,
    steeringAngle: v.steeringAngle,
    fuel: v.fuel,
    durability: v.durability,
    handbrake: v.handbrake,
    driverId: v.driverId,
    driverName: v.driverName,
    maxSeats: v.maxSeats,
    occupants: v.occupants,
  };
}

function broadcastToRoom(room: RoomState, payload: unknown, excludeId?: string) {
  const data = JSON.stringify(payload);
  for (const [pid, player] of room.players.entries()) {
    if (excludeId && pid === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(data);
    }
  }
}

function removePlayerFromVehicles(room: RoomState, playerId: string, player?: RoomPlayer) {
  for (const veh of room.vehicles.values()) {
    const idx = veh.occupants.findIndex((o) => o.playerId === playerId);
    if (idx === -1) continue;
    const wasDriver = veh.driverId === playerId;
    veh.occupants.splice(idx, 1);

    if (wasDriver) {
      // Promote lowest-seat passenger to driver so the shared car never stalls mid-horde!
      veh.occupants.sort((a, b) => a.seatIndex - b.seatIndex);
      if (veh.occupants.length > 0) {
        const nextDriver = veh.occupants[0];
        nextDriver.seatIndex = 0;
        veh.driverId = nextDriver.playerId;
        veh.driverName = nextDriver.username;
        const promotedPlayer = room.players.get(nextDriver.playerId);
        if (promotedPlayer) {
          promotedPlayer.seatIndex = 0;
          broadcastToRoom(room, { type: 'player:state', player: serializePlayer(promotedPlayer) });
        }
      } else {
        veh.driverId = null;
        veh.driverName = null;
        veh.speed = 0;
      }
    }

    if (player) {
      player.inVehicleId = null;
      player.seatIndex = -1;
    }

    broadcastToRoom(room, {
      type: 'vehicle:state',
      vehicle: serializeVehicle(veh),
    });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // REST API: list public multiplayer rooms
  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => r.isPublic && r.players.size > 0)
      .map((r) => ({
        code: r.code,
        name: r.name,
        playerCount: r.players.size,
        maxPlayers: 11,
        createdAt: r.createdAt,
      }));
    res.json({ rooms: publicRooms });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (pathname !== '/__vite_hmr') {
      socket.destroy();
    }
  });

  const aliveSockets = new WeakMap<WebSocket, boolean>();
  const wsHeartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 30000);

  wss.on('connection', (ws) => {
    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });
    const playerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    let currentRoom: RoomState | null = null;

    ws.send(JSON.stringify({ type: 'welcome', playerId }));

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:create' || type === 'room:join') {
        // Leave existing room if any
        if (currentRoom) {
          removePlayerFromVehicles(currentRoom, playerId, currentRoom.players.get(playerId));
          currentRoom.players.delete(playerId);
          broadcastToRoom(currentRoom, { type: 'player:left', playerId });
          if (currentRoom.players.size === 0) {
            rooms.delete(currentRoom.code);
          }
          currentRoom = null;
        }

        const username = String(msg.username || 'Survivor').slice(0, 20).trim() || 'Survivor';
        const characterId = String(msg.characterId || 'swisha');
        const customization = (msg.customization as RoomPlayer['customization']) || {
          outfitIndex: 0,
          hairIndex: 0,
          accessoryIndex: 0,
        };

        let room: RoomState | undefined;
        if (type === 'room:create') {
          const code = generateRoomCode();
          const name = String(msg.roomName || `${username}'s Outpost`).slice(0, 32).trim();
          const isPublic = msg.isPublic !== false;
          room = {
            code,
            name,
            isPublic,
            hostId: playerId,
            createdAt: Date.now(),
            shelterUpgrades: {},
            players: new Map(),
            vehicles: createRoomVehicles(),
          };
          rooms.set(code, room);
        } else {
          const code = String(msg.code || '').toUpperCase().trim();
          room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', error: `Room "${code}" not found.` }));
            return;
          }
          if (room.players.size >= 11) {
            ws.send(JSON.stringify({ type: 'room:error', error: 'Room is full (11/11 survivors).' }));
            return;
          }
        }

        const player: RoomPlayer = {
          id: playerId,
          username,
          characterId,
          x: -55 + (Math.random() - 0.5) * 6,
          y: 0,
          z: 55 + (Math.random() - 0.5) * 6,
          rotY: 0,
          hp: 100,
          maxHp: 100,
          infected: false,
          turned: false,
          turnedHp: 0,
          turnedMaxHp: 220,
          inVehicleId: null,
          seatIndex: -1,
          speaking: false,
          customization,
          ws,
        };

        room.players.set(playerId, player);
        currentRoom = room;

        ws.send(
          JSON.stringify({
            type: 'room:joined',
            room: {
              code: room.code,
              name: room.name,
              isPublic: room.isPublic,
              hostId: room.hostId,
              shelterUpgrades: room.shelterUpgrades,
              players: Array.from(room.players.values()).map(serializePlayer),
              vehicles: Array.from(room.vehicles.values()).map(serializeVehicle),
            },
          })
        );

        broadcastToRoom(
          room,
          {
            type: 'player:joined',
            player: serializePlayer(player),
          },
          playerId
        );
        return;
      }

      if (!currentRoom) return;
      const self = currentRoom.players.get(playerId);
      if (!self) return;

      if (type === 'room:leave') {
        removePlayerFromVehicles(currentRoom, playerId, self);
        currentRoom.players.delete(playerId);
        broadcastToRoom(currentRoom, { type: 'player:left', playerId });
        if (currentRoom.players.size === 0) {
          rooms.delete(currentRoom.code);
        }
        currentRoom = null;
        return;
      }

      if (type === 'vehicle:enter') {
        const vehicleId = String(msg.vehicleId || '');
        const veh = currentRoom.vehicles.get(vehicleId);
        if (!veh) return;

        // Already inside this vehicle? Confirm current state
        if (veh.occupants.some((o) => o.playerId === playerId)) {
          ws.send(JSON.stringify({ type: 'vehicle:state', vehicle: serializeVehicle(veh) }));
          return;
        }

        // Exit any previous vehicle first
        removePlayerFromVehicles(currentRoom, playerId, self);

        // Pick lowest available seat (0 = driver, 1..maxSeats-1 = passenger)
        const takenSeats = new Set(veh.occupants.map((o) => o.seatIndex));
        let assignedSeat = -1;
        for (let s = 0; s < veh.maxSeats; s++) {
          if (!takenSeats.has(s)) {
            assignedSeat = s;
            break;
          }
        }
        if (assignedSeat === -1) {
          ws.send(
            JSON.stringify({
              type: 'vehicle:full',
              vehicleId: veh.id,
              message: 'Vehicle is full — no open passenger seats left!',
            })
          );
          return;
        }

        if (assignedSeat === 0) {
          veh.driverId = playerId;
          veh.driverName = self.username;
        }
        veh.occupants.push({
          playerId,
          username: self.username,
          characterId: self.characterId,
          seatIndex: assignedSeat,
        });
        self.inVehicleId = veh.id;
        self.seatIndex = assignedSeat;

        broadcastToRoom(currentRoom, {
          type: 'vehicle:state',
          vehicle: serializeVehicle(veh),
        });
        broadcastToRoom(currentRoom, {
          type: 'player:state',
          player: serializePlayer(self),
        });
        return;
      }

      if (type === 'vehicle:exit') {
        removePlayerFromVehicles(currentRoom, playerId, self);
        broadcastToRoom(currentRoom, {
          type: 'player:state',
          player: serializePlayer(self),
        });
        return;
      }

      if (type === 'vehicle:state') {
        const vehicleId = String(msg.vehicleId || '');
        const veh = currentRoom.vehicles.get(vehicleId);
        if (!veh || veh.driverId !== playerId) return;

        const nx = Number(msg.x);
        const nz = Number(msg.z);
        const nrot = Number(msg.rotY);
        const nspd = Number(msg.speed);
        const nstr = Number(msg.steeringAngle);
        const nfuel = Number(msg.fuel);
        const ndur = Number(msg.durability);
        if (Number.isFinite(nx)) veh.x = nx;
        if (Number.isFinite(nz)) veh.z = nz;
        if (Number.isFinite(nrot)) veh.rotY = nrot;
        if (Number.isFinite(nspd)) veh.speed = nspd;
        if (Number.isFinite(nstr)) veh.steeringAngle = nstr;
        if (Number.isFinite(nfuel)) veh.fuel = nfuel;
        if (Number.isFinite(ndur)) veh.durability = ndur;
        veh.handbrake = Boolean(msg.handbrake);

        broadcastToRoom(
          currentRoom,
          {
            type: 'vehicle:state',
            vehicle: serializeVehicle(veh),
          },
          playerId
        );
        return;
      }

      if (type === 'horde:trigger') {
        const cx = Number(msg.centerX);
        const cz = Number(msg.centerZ);
        const rawCount = Number(msg.count);
        const hordeEvent = {
          id: `horde_${Date.now().toString(36)}`,
          centerX: Number.isFinite(cx) ? cx : self.x,
          centerZ: Number.isFinite(cz) ? cz : self.z,
          count: Number.isFinite(rawCount) ? Math.max(24, Math.min(54, Math.floor(rawCount))) : 38,
          triggeredBy: self.username,
          seed: Math.floor(Math.random() * 100000),
        };
        broadcastToRoom(currentRoom, {
          type: 'horde:spawned',
          horde: hordeEvent,
        });
        return;
      }

      if (type === 'player:state') {
        const nextX = Number(msg.x);
        const nextY = Number(msg.y);
        const nextZ = Number(msg.z);
        const nextRotY = Number(msg.rotY);
        const nextHp = Number(msg.hp);
        const nextMaxHp = Number(msg.maxHp);
        if (Number.isFinite(nextX)) self.x = nextX;
        if (Number.isFinite(nextY)) self.y = nextY;
        if (Number.isFinite(nextZ)) self.z = nextZ;
        if (Number.isFinite(nextRotY)) self.rotY = nextRotY;
        if (!self.turned) {
          if (Number.isFinite(nextMaxHp) && nextMaxHp >= 1) self.maxHp = nextMaxHp;
          if (Number.isFinite(nextHp)) self.hp = Math.max(0, Math.min(self.maxHp, nextHp));
          self.infected = Boolean(msg.infected);
          self.inVehicleId = msg.inVehicleId ? String(msg.inVehicleId) : null;
          if (Number.isFinite(Number(msg.seatIndex))) {
            self.seatIndex = Number(msg.seatIndex);
          } else if (!self.inVehicleId) {
            self.seatIndex = -1;
          }
        }
        self.speaking = Boolean(msg.speaking);
        if (msg.characterId) self.characterId = String(msg.characterId);
        broadcastToRoom(
          currentRoom,
          {
            type: 'player:state',
            player: serializePlayer(self),
          },
          playerId
        );
        return;
      }

      if (type === 'player:turned') {
        if (!self.turned) {
          self.turned = true;
          self.infected = true;
          self.hp = 0;
          self.turnedMaxHp = 220;
          self.turnedHp = 220;
          removePlayerFromVehicles(currentRoom, playerId, self);
          broadcastToRoom(currentRoom, {
            type: 'player:turned',
            playerId,
            username: self.username,
            x: self.x,
            z: self.z,
          });
          broadcastToRoom(currentRoom, {
            type: 'player:state',
            player: serializePlayer(self),
          });
          broadcastToRoom(currentRoom, {
            type: 'chat:message',
            id: `sys_${Date.now().toString(36)}`,
            playerId: 'system',
            username: 'ALERT',
            characterId: self.characterId,
            text: `${self.username} turned into a ZOMBIE! Find and eliminate them so they can respawn!`,
            timestamp: Date.now(),
          });
        }
        return;
      }

      if (type === 'player:damage_turned') {
        const targetId = String(msg.targetId || '');
        const rawDamage = Number(msg.damage);
        if (!targetId || targetId === playerId || !Number.isFinite(rawDamage) || rawDamage <= 0) {
          return;
        }
        const target = currentRoom.players.get(targetId);
        if (!target || !target.turned) return;

        const dmg = Math.max(1, Math.min(500, Math.round(rawDamage)));
        target.turnedHp = Math.max(0, target.turnedHp - dmg);

        if (target.turnedHp <= 0) {
          // Server-authoritative respawn: once teammates kill their turned zombie body, they respawn cured at base!
          target.turned = false;
          target.infected = false;
          target.turnedHp = 0;
          target.hp = target.maxHp;
          target.x = -60;
          target.y = 0;
          target.z = 62.5;
          broadcastToRoom(currentRoom, {
            type: 'player:turned_killed',
            targetId: target.id,
            targetName: target.username,
            killerId: playerId,
            killerName: self.username,
          });
          broadcastToRoom(currentRoom, {
            type: 'player:state',
            player: serializePlayer(target),
          });
          broadcastToRoom(currentRoom, {
            type: 'chat:message',
            id: `sys_${Date.now().toString(36)}`,
            playerId: 'system',
            username: 'ALERT',
            characterId: self.characterId,
            text: `${self.username} eliminated turned teammate ${target.username}! Respawning at Outpost Haven.`,
            timestamp: Date.now(),
          });
        } else {
          broadcastToRoom(currentRoom, {
            type: 'player:state',
            player: serializePlayer(target),
          });
        }
        return;
      }

      if (type === 'chat:message') {
        const text = String(msg.text || '').slice(0, 240).trim();
        if (!text) return;
        broadcastToRoom(currentRoom, {
          type: 'chat:message',
          id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          playerId,
          username: self.username,
          characterId: self.characterId,
          text,
          timestamp: Date.now(),
        });
        return;
      }

      if (type === 'world:shelter_upgrade') {
        const upgradeId = String(msg.upgradeId || '').trim();
        const rawLevel = Number(msg.level);
        const level = Number.isFinite(rawLevel) ? Math.max(1, Math.min(5, Math.floor(rawLevel))) : 1;
        if (upgradeId) {
          currentRoom.shelterUpgrades[upgradeId] = level;
          broadcastToRoom(
            currentRoom,
            {
              type: 'world:shelter_upgrade',
              playerId,
              username: self.username,
              upgradeId,
              level,
            },
            playerId
          );
        }
        return;
      }

      if (type === 'world:share_resource') {
        const itemId = String(msg.itemId || '').trim();
        const rawQty = Number(msg.quantity);
        const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(10, Math.floor(rawQty))) : 1;
        if (itemId) {
          broadcastToRoom(
            currentRoom,
            {
              type: 'world:share_resource',
              fromId: playerId,
              fromName: self.username,
              itemId,
              quantity,
            },
            playerId
          );
        }
        return;
      }

      if (type === 'player:revive') {
        const targetId = String(msg.targetId || '');
        const target = currentRoom.players.get(targetId);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'player:revived',
              byId: playerId,
              byName: self.username,
            })
          );
        }
        return;
      }

      if (type === 'player:report') {
        // Record moderation flag acknowledgement
        ws.send(
          JSON.stringify({
            type: 'player:report_ack',
            targetId: String(msg.targetId || ''),
          })
        );
        return;
      }

      // WebRTC signaling for real proximity voice chat
      if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice') {
        const targetId = String(msg.targetId || '');
        const target = currentRoom.players.get(targetId);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type,
              fromId: playerId,
              payload: msg.payload,
            })
          );
        }
      }
    });

    ws.on('close', () => {
      if (currentRoom) {
        removePlayerFromVehicles(currentRoom, playerId);
        currentRoom.players.delete(playerId);
        broadcastToRoom(currentRoom, { type: 'player:left', playerId });
        if (currentRoom.hostId === playerId && currentRoom.players.size > 0) {
          const nextHost = currentRoom.players.keys().next().value;
          if (nextHost) {
            currentRoom.hostId = nextHost;
            broadcastToRoom(currentRoom, { type: 'room:host', hostId: nextHost });
          }
        }
        if (currentRoom.players.size === 0) {
          rooms.delete(currentRoom.code);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
        hmr: disableHmr ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.endsWith('.mp3')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`THE APOCALYPSE server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    clearInterval(wsHeartbeat);
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer();
