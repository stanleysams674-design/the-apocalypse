import * as THREE from 'three';
import { gameAudio } from './audio';
import { applyFacialExpressionAndLipSync } from './cinematics';
import { CHARACTERS, HAIR_STYLES, ACCESSORIES } from './data';
import {
  ArticulatedHumanRig,
  createCharacterModel,
  createRustedWreckCarModel,
  createZombieModel,
  equipWeaponOnRig,
  ModelSharedMaps,
} from './models';
import {
  CharacterCustomization,
  FacialExpression,
  OpeningIntroSceneId,
  OpeningIntroSnapshot,
  WeaponCategory,
  ZombieArchetype,
} from './types';
import {
  OPENING_INTRO_VOICE_LINES,
  OpeningVoiceLineDef,
  preloadOpeningIntroVoices,
  resolveCharacterVoiceAudio,
} from './voiceStorage';

const INTRO_TOTAL_DURATION = 74.0;

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetCamLook = new THREE.Vector3();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

interface IntroActor {
  id: string;
  name: string;
  rig: ArticulatedHumanRig;
  weaponCategory: WeaponCategory;
  // Formation offsets during street run (Scene 2, 3, 4) & escape (Scene 5)
  runOffsetX: number;
  runOffsetZ: number;
  escapeOffsetX: number;
  escapeOffsetZ: number;
  stridePhase: number;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  fireCooldown: number;
}

interface IntroZombie {
  rig: ArticulatedHumanRig;
  archetype: ZombieArchetype;
  group: 'city' | 'attack' | 'chase';
  baseX: number;
  baseZ: number;
  speed: number;
  phase: number;
  staggerTimer: number;
}

interface IntroTracer {
  mesh: THREE.Mesh;
  life: number;
}

interface SmokePlumePuff {
  mesh: THREE.Mesh;
  originX: number;
  originZ: number;
  baseY: number;
  riseSpeed: number;
  phase: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class OpeningIntroDirector {
  public readonly root = new THREE.Group();
  private actors = new Map<string, IntroActor>();
  private actorList: IntroActor[] = [];
  private zombies: IntroZombie[] = [];
  private smokePuffs: SmokePlumePuff[] = [];
  private emergencyBeacons: {
    redLight: THREE.PointLight;
    blueLight: THREE.PointLight;
    redMesh: THREE.Mesh;
    blueMesh: THREE.Mesh;
    phase: number;
  }[] = [];
  private tracers: IntroTracer[] = [];
  private fireGlowLights: { light: THREE.PointLight; base: number; phase: number }[] = [];

  // Animated Heavy Double-Leaf Shelter Gate mounted at Outpost Haven (-60, 0, 71)
  private gateLeftPivot = new THREE.Group();
  private gateRightPivot = new THREE.Group();
  private gateCrossbar: THREE.Mesh | null = null;
  private gateSlamSoundPlayed = false;
  private gateOpenRatio = 1; // 1 = wide open, 0 = slammed shut

  private elapsed = 0;
  private active = false;
  private titleImpactPlayed = false;
  private finaleImpactPlayed = false;
  private sirenTimer = 0;
  private zombieGrowlTimer = 0;
  private activeIntensity: number = -1;
  private triggeredLineIds = new Set<string>();
  private activeVoiceLine: OpeningIntroSnapshot['activeLine'] = null;
  private activeSpeakerId: string | null = null;
  private activeSpeakerExpression: FacialExpression = 'determined';
  private lastCutSceneKey = '';
  private cameraShake = 0;
  private voicesDecoded = false;
  private wasAudioReady = false;
  private preloadedBlobs = new Map<string, Blob>();
  private spokenAudiblyIds = new Set<string>();
  private inflightLineIds = new Set<string>();

  private built = false;
  private maps: ModelSharedMaps;
  private customizations: Record<string, CharacterCustomization>;

  private tracerGeo: THREE.BufferGeometry = (() => {
    const g = new THREE.CylinderGeometry(0.008, 0.002, 1.4, 6);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private tracerMat = new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private introSlugGeo: THREE.BufferGeometry = (() => {
    const pts = [
      new THREE.Vector2(0.0, -0.05),
      new THREE.Vector2(0.016, -0.05),
      new THREE.Vector2(0.017, 0.015),
      new THREE.Vector2(0.0, 0.08),
    ];
    const g = new THREE.LatheGeometry(pts, 8);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private introCopperMat = new THREE.MeshStandardMaterial({
    color: '#d4843e',
    metalness: 0.9,
    roughness: 0.24,
  });

  constructor(
    maps: ModelSharedMaps,
    customizations: Record<string, CharacterCustomization>
  ) {
    this.maps = maps;
    this.customizations = customizations;
    this.root.visible = false;
  }

  private ensureBuilt() {
    if (this.built) return;
    this.built = true;

    const concreteMat = new THREE.MeshStandardMaterial({
      color: '#2c3138',
      roughness: 0.9,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1e252e',
      roughness: 0.44,
      metalness: 0.78,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      roughness: 0.45,
      metalness: 0.62,
    });
    const smokeMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    const addSmokeColumn = (x: number, z: number, puffs = 6, scale = 1.0) => {
      for (let i = 0; i < puffs; i++) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry((0.75 + i * 0.35) * scale, 9, 7),
          smokeMat
        );
        const baseY = 0.8 + i * 1.65 * scale;
        mesh.position.set(x, baseY, z);
        this.root.add(mesh);
        this.smokePuffs.push({
          mesh,
          originX: x,
          originZ: z,
          baseY,
          riseSpeed: 1.4 + (i % 3) * 0.45,
          phase: i * 1.15 + x * 0.1,
        });
      }
    };

    const addEmergencyWreck = (x: number, z: number, rotY: number, color: string, withSirens: boolean) => {
      const car = createRustedWreckCarModel(color);
      car.position.set(x, 0, z);
      car.rotation.y = rotY;
      this.root.add(car);

      if (withSirens) {
        const barGroup = new THREE.Group();
        barGroup.position.set(x, 1.56, z);
        barGroup.rotation.y = rotY;

        const redMat = new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: new THREE.Color('#ef4444'),
          emissiveIntensity: 2.5,
        });
        const blueMat = new THREE.MeshStandardMaterial({
          color: '#2563eb',
          emissive: new THREE.Color('#3b82f6'),
          emissiveIntensity: 2.5,
        });
        const redMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.18), redMat);
        redMesh.position.set(-0.28, 0, 0);
        const blueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.18), blueMat);
        blueMesh.position.set(0.28, 0, 0);
        barGroup.add(redMesh, blueMesh);

        const redLight = new THREE.PointLight('#ef4444', 5.0, 22, 1.5);
        redLight.position.set(-0.4, 0.55, 0);
        const blueLight = new THREE.PointLight('#3b82f6', 5.0, 22, 1.5);
        blueLight.position.set(0.4, 0.55, 0);
        barGroup.add(redLight, blueLight);

        this.root.add(barGroup);
        this.emergencyBeacons.push({
          redLight,
          blueLight,
          redMesh,
          blueMesh,
          phase: x * 0.3 + z * 0.2,
        });
      }
    };

    // 1. Outbreak City Street Set Pieces along Main Avenue (x = -24, z = -34..42)
    addEmergencyWreck(-28.4, -14.5, 0.42, '#1e293b', true);
    addEmergencyWreck(-19.2, -3.0, -0.35, '#991b1b', false);
    addEmergencyWreck(-27.8, 12.5, 0.28, '#e2e8f0', true);
    // Roadblock crash pile at z = 34 blocking the straight avenue ("The road ahead is blocked!")
    addEmergencyWreck(-25.8, 34.5, 1.28, '#7c2d12', false);
    addEmergencyWreck(-21.2, 35.8, -1.05, '#1e293b', true);

    // Concrete roadblock barricades at z = 33
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.95, 0.65), concreteMat);
      b.position.set(-28.2 + i * 2.65, 0.48, 32.8 + (i % 2) * 0.4);
      b.rotation.y = (i - 1.5) * 0.14;
      this.root.add(b);
    }

    // Smoke columns rising from wrecked cars & damaged buildings across the skyline
    addSmokeColumn(-25.8, 34.5, 7, 1.15);
    addSmokeColumn(-19.2, -3.0, 6, 1.0);
    addSmokeColumn(-38.0, -24.0, 7, 1.6);
    addSmokeColumn(-8.0, -10.0, 7, 1.5);
    addSmokeColumn(-44.0, 18.0, 6, 1.4);
    addSmokeColumn(-74.0, 82.0, 5, 1.2);

    // Flickering firelight from burning wrecks
    const fireCoords: [number, number, number][] = [
      [-25.5, 1.4, 34.0],
      [-19.2, 1.3, -3.0],
      [-37.0, 2.2, -22.0],
    ];
    fireCoords.forEach(([fx, fy, fz], idx) => {
      const fl = new THREE.PointLight('#ff6a1a', 6.2, 26, 1.4);
      fl.position.set(fx, fy, fz);
      this.root.add(fl);
      this.fireGlowLights.push({ light: fl, base: 6.2, phase: idx * 2.1 });
    });

    // 2. All 11 Accurate 3D Survivors in choreographed formation!
    // Swisha leads, Victor scouts slightly ahead, Samantha right next to Swisha,
    // Vincent scans the route, Patrice covers the rear flank, plus Maryjane, Shiesty, Prany X, MK, Lewis, Abigail
    const formation: Record<
      string,
      { rx: number; rz: number; ex: number; ez: number }
    > = {
      victor:   { rx:  0.65, rz:  3.2, ex:  0.8, ez:  3.6 },
      swisha:   { rx: -0.35, rz:  1.4, ex: -0.3, ez:  1.2 },
      samantha: { rx: -1.45, rz:  0.7, ex: -1.35, ez: 1.9 },
      vincent:  { rx:  1.65, rz:  0.9, ex:  1.5, ez:  2.2 },
      maryjane: { rx: -2.45, rz: -0.4, ex: -2.1, ez:  0.4 },
      pranyx:   { rx:  2.55, rz: -0.6, ex:  2.2, ez:  0.2 },
      abigail:  { rx: -1.55, rz: -1.6, ex: -1.4, ez: -0.8 },
      shiesty:  { rx:  1.45, rz: -1.7, ex:  1.3, ez: -1.0 },
      mk:       { rx: -2.65, rz: -2.5, ex: -2.2, ez: -1.8 },
      lewis:    { rx:  2.45, rz: -2.6, ex:  2.0, ez: -2.0 },
      patrice:  { rx:  0.0,  rz: -3.5, ex:  0.0, ez: -3.2 },
    };

    const flashGeo = new THREE.SphereGeometry(0.14, 7, 7);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.95,
    });

    CHARACTERS.forEach((def, idx) => {
      const saved = this.customizations[def.id] || {
        outfitIndex: 0,
        hairIndex: Math.max(0, HAIR_STYLES.findIndex((h) => h.id === def.defaultHair)),
        accessoryIndex: Math.max(0, ACCESSORIES.findIndex((a) => a.id === def.defaultAccessory)),
      };
      const rig = createCharacterModel(def, saved, this.maps);
      const weaponCat: WeaponCategory =
        def.signatureWeapon === 'melee' ? 'sidearm' : def.signatureWeapon;
      equipWeaponOnRig(rig, weaponCat, 'matte_black', 2);

      const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlash.position.set(0, -0.02, 0.72);
      muzzleFlash.visible = false;
      rig.weaponMount.add(muzzleFlash);

      const muzzleLight = new THREE.PointLight('#ffaa33', 0, 8, 1.8);
      muzzleLight.position.set(0, 0.05, 0.75);
      rig.weaponMount.add(muzzleLight);

      const f = formation[def.id] || { rx: 0, rz: -idx * 0.6, ex: 0, ez: -idx * 0.5 };
      const actor: IntroActor = {
        id: def.id,
        name: def.name,
        rig,
        weaponCategory: weaponCat,
        runOffsetX: f.rx,
        runOffsetZ: f.rz,
        escapeOffsetX: f.ex,
        escapeOffsetZ: f.ez,
        stridePhase: idx * 0.73,
        muzzleFlash,
        muzzleLight,
        fireCooldown: 0.15 + (idx % 4) * 0.14,
      };
      this.actors.set(def.id, actor);
      this.actorList.push(actor);
      this.root.add(rig.root);
    });

    // 3. Large Cinematic Zombie Horde (City Outbreak + Street Ambush + Shelter Escape Chasers)
    const archetypes: ZombieArchetype[] = [
      'normal', 'fast', 'normal', 'strong', 'normal', 'armoured', 'fast', 'special',
    ];

    // City outbreak zombies roaming in Scene 1
    for (let i = 0; i < 14; i++) {
      const arch = archetypes[i % archetypes.length];
      const rig = createZombieModel(arch, this.maps);
      const bx = -33 + (i % 7) * 3.1;
      const bz = -28 + Math.floor(i / 7) * 14 + (i % 3) * 2.5;
      rig.root.position.set(bx, 0, bz);
      this.root.add(rig.root);
      this.zombies.push({
        rig,
        archetype: arch,
        group: 'city',
        baseX: bx,
        baseZ: bz,
        speed: arch === 'fast' ? 3.2 : 1.7,
        phase: i * 0.9,
        staggerTimer: 0,
      });
    }

    // Attack horde converging from rear and side alleys in Scene 3 & 4 (22 zombies including a towering brute)
    for (let i = 0; i < 22; i++) {
      const arch: ZombieArchetype =
        i === 0 ? 'boss' : archetypes[(i + 1) % archetypes.length];
      const rig = createZombieModel(arch, this.maps);
      // Spawn behind and on flanks of the survivors at z = 6..26
      const lane = i % 3;
      const bx =
        lane === 0
          ? -24 + ((i % 7) - 3) * 1.9 // rear avenue
          : lane === 1
            ? -34.5 - (i % 4) * 1.4 // west alley
            : -13.5 + (i % 4) * 1.4; // east alley
      const bz = lane === 0 ? 4.5 - (i % 6) * 2.1 : 17.5 + (i % 5) * 2.4;
      rig.root.position.set(bx, 0, bz);
      this.root.add(rig.root);
      this.zombies.push({
        rig,
        archetype: arch,
        group: 'attack',
        baseX: bx,
        baseZ: bz,
        speed: arch === 'fast' ? 3.6 : arch === 'boss' ? 2.1 : 2.3,
        phase: i * 0.65,
        staggerTimer: 0,
      });
    }

    // Chasing horde surging toward Outpost Haven in Scene 5 (18 zombies)
    for (let i = 0; i < 18; i++) {
      const arch: ZombieArchetype = i === 2 ? 'strong' : archetypes[i % archetypes.length];
      const rig = createZombieModel(arch, this.maps);
      const bx = -60 + ((i % 7) - 3) * 1.85;
      const bz = 104 + Math.floor(i / 7) * 3.8 + (i % 3) * 1.1;
      rig.root.position.set(bx, 0, bz);
      this.root.add(rig.root);
      this.zombies.push({
        rig,
        archetype: arch,
        group: 'chase',
        baseX: bx,
        baseZ: bz,
        speed: arch === 'fast' ? 5.6 : 4.4,
        phase: i * 0.8,
        staggerTimer: 0,
      });
    }

    // 4. Dedicated Heavy Steel Double-Leaf Shelter Gate at Outpost Haven South Entrance (-60, 0, 71)
    // Opens wide for the 11 survivors to sprint through, then SLAMS SHUT!
    const gateFrame = new THREE.Group();
    gateFrame.position.set(-60, 0, 71.0);

    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.7), steelMat);
    postL.position.set(-3.7, 1.9, 0);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.7), steelMat);
    postR.position.set(3.7, 1.9, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.55, 0.8), hazardMat);
    lintel.position.set(0, 3.75, 0);
    gateFrame.add(postL, postR, lintel);

    // Floodlight glow lighting the shelter entrance for Scene 5
    const entranceLight = new THREE.PointLight('#fbbf24', 7.5, 28, 1.35);
    entranceLight.position.set(0, 4.4, 2.2);
    gateFrame.add(entranceLight);

    const innerLight = new THREE.PointLight('#f59e0b', 5.2, 24, 1.4);
    innerLight.position.set(0, 3.8, -5.5);
    gateFrame.add(innerLight);

    // Left gate leaf pivoted at x = -3.4
    this.gateLeftPivot.position.set(-3.4, 0, 0);
    const leafL = new THREE.Mesh(new THREE.BoxGeometry(3.35, 3.3, 0.28), steelMat);
    leafL.position.set(1.68, 1.65, 0);
    const braceL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 0.36), hazardMat);
    braceL.position.set(1.68, 1.75, 0.05);
    this.gateLeftPivot.add(leafL, braceL);
    gateFrame.add(this.gateLeftPivot);

    // Right gate leaf pivoted at x = +3.4
    this.gateRightPivot.position.set(3.4, 0, 0);
    const leafR = new THREE.Mesh(new THREE.BoxGeometry(3.35, 3.3, 0.28), steelMat);
    leafR.position.set(-1.68, 1.65, 0);
    const braceR = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 0.36), hazardMat);
    braceR.position.set(-1.68, 1.75, 0.05);
    this.gateRightPivot.add(leafR, braceR);
    gateFrame.add(this.gateRightPivot);

    // Dropping steel lock bar
    this.gateCrossbar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.22, 0.42), hazardMat);
    this.gateCrossbar.position.set(0, 1.8, -0.26);
    this.gateCrossbar.visible = false;
    gateFrame.add(this.gateCrossbar);

    this.root.add(gateFrame);
  }

  public start() {
    this.ensureBuilt();
    this.active = true;
    this.elapsed = 0;
    this.titleImpactPlayed = false;
    this.finaleImpactPlayed = false;
    this.gateSlamSoundPlayed = false;
    this.gateOpenRatio = 1;
    this.activeIntensity = -1;
    this.sirenTimer = 1.6;
    this.zombieGrowlTimer = 12;
    this.triggeredLineIds.clear();
    this.spokenAudiblyIds.clear();
    this.inflightLineIds.clear();
    this.activeVoiceLine = null;
    this.activeSpeakerId = null;
    this.lastCutSceneKey = '';
    this.cameraShake = 0;
    this.voicesDecoded = false;
    this.root.visible = true;

    // Pre-warm and cache the 6 opening dialogue voices in memory, IndexedDB & WebAudio buffer cache
    preloadOpeningIntroVoices((lineId, blob) => {
      this.preloadedBlobs.set(lineId, blob);
      gameAudio.preloadVoiceBlob(lineId, blob);
    });

    // Start music, ambience, and voice preloading immediately without requiring a user tap
    gameAudio.unlock();
    this.wasAudioReady = gameAudio.isAudioRunning();
    gameAudio.startCinematicAmbience(['wind', 'helicopter']);
    gameAudio.startOpeningIntroScore(0);
    if (this.wasAudioReady) {
      gameAudio.playEmergencySiren(0.085);
    }
  }

  public stop() {
    this.active = false;
    this.root.visible = false;
    this.activeVoiceLine = null;
    this.activeSpeakerId = null;
    this.inflightLineIds.clear();
    gameAudio.stopOpeningIntroScore();
    gameAudio.stopCinematicAmbience();
    gameAudio.stopCharacterVoicePreview();
    this.clearTracers();
  }

  public isActive(): boolean {
    return this.active;
  }

  private clearTracers() {
    for (const tr of this.tracers) {
      this.root.remove(tr.mesh);
    }
    this.tracers = [];
  }

  private triggerOpeningLine(line: OpeningVoiceLineDef, forceReplay = false) {
    if (this.inflightLineIds.has(line.id)) return;
    if (!forceReplay && this.triggeredLineIds.has(line.id)) return;
    this.triggeredLineIds.add(line.id);
    this.inflightLineIds.add(line.id);

    this.activeSpeakerId = line.characterId;
    this.activeSpeakerExpression = line.expression;
    this.activeVoiceLine = {
      id: line.id,
      speakerId: line.characterId,
      speakerName: line.speakerName,
      text: line.text,
      voiceLabel: 'Synthesized Character Voice',
      voiceOrigin: 'synthesized',
    };

    const durationSec = Math.max(1.8, line.endSec - line.startSec);

    // Zero-latency synchronous path when pre-decoded buffer is ready and AudioContext is running
    if (gameAudio.isAudioRunning() && gameAudio.playCachedVoiceSync(line.id)) {
      this.spokenAudiblyIds.add(line.id);
      this.inflightLineIds.delete(line.id);
      return;
    }

    const cachedBlob = this.preloadedBlobs.get(line.id);
    if (cachedBlob) {
      gameAudio
        .playVoiceAudioBlob(cachedBlob, undefined, undefined, line.id)
        .then((ok) => {
          if (ok) this.spokenAudiblyIds.add(line.id);
        })
        .catch(() => {})
        .finally(() => {
          this.inflightLineIds.delete(line.id);
        });
      return;
    }

    resolveCharacterVoiceAudio(line.characterId, line.lineKey)
      .then((resolved) => {
        if (!this.active) return;
        if (this.activeVoiceLine && this.activeVoiceLine.id === line.id) {
          this.activeVoiceLine = {
            ...this.activeVoiceLine,
            voiceLabel: resolved.label,
            voiceOrigin: resolved.isSynthesized ? 'synthesized' : 'custom_human',
          };
        }
        if (resolved.blob) {
          this.preloadedBlobs.set(line.id, resolved.blob);
          return gameAudio.playVoiceAudioBlob(resolved.blob, undefined, undefined, line.id).then((ok) => {
            if (ok) this.spokenAudiblyIds.add(line.id);
          });
        } else {
          gameAudio.playDialogueAudioCue(durationSec);
          return undefined;
        }
      })
      .catch(() => {})
      .finally(() => {
        this.inflightLineIds.delete(line.id);
      });
  }

  private animateHumanRun(rig: ArticulatedHumanRig, phase: number, speedMult = 1.0, aimWeapon = false) {
    const swing = Math.sin(phase) * 0.78 * speedMult;
    const bounce = Math.abs(Math.sin(phase)) * 0.085 * speedMult;
    rig.root.position.y = bounce;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftKnee.rotation.x = Math.max(0, -swing * 0.95);
    rig.rightKnee.rotation.x = Math.max(0, swing * 0.95);
    rig.spineGroup.rotation.x = 0.14 * speedMult;
    rig.spineGroup.rotation.y = Math.sin(phase) * 0.09;

    if (aimWeapon) {
      rig.rightArm.rotation.x = -1.48;
      rig.rightElbow.rotation.x = -0.25;
      rig.leftArm.rotation.x = -1.28;
      rig.leftElbow.rotation.x = -0.62;
    } else {
      rig.leftArm.rotation.x = -swing * 0.75;
      rig.leftElbow.rotation.x = -0.78;
      rig.rightArm.rotation.x = -0.58 + swing * 0.35;
      rig.rightElbow.rotation.x = -0.75;
    }
  }

  private animateZombieStride(rig: ArticulatedHumanRig, phase: number, aggressive = false) {
    const s = Math.sin(phase);
    rig.leftLeg.rotation.x = s * 0.62;
    rig.rightLeg.rotation.x = -s * 0.62;
    rig.leftKnee.rotation.x = Math.max(0, -s * 0.7);
    rig.rightKnee.rotation.x = Math.max(0, s * 0.7);
    rig.spineGroup.rotation.x = aggressive ? 0.28 : 0.18;
    rig.spineGroup.rotation.z = Math.sin(phase * 0.5) * 0.08;
    rig.leftArm.rotation.x = (aggressive ? -1.65 : -1.25) + s * 0.24;
    rig.rightArm.rotation.x = (aggressive ? -1.72 : -1.32) - s * 0.24;
    rig.leftElbow.rotation.x = -0.45;
    rig.rightElbow.rotation.x = -0.42;
    rig.headGroup.rotation.z = Math.sin(phase * 0.7) * 0.16;
  }

  private spawnMuzzleTracer(actor: IntroActor, targetPos: THREE.Vector3) {
    actor.muzzleFlash.visible = true;
    actor.muzzleLight.intensity = 4.8;
    actor.rig.weaponMount.getWorldPosition(_vecA);
    const dir = _vecB.copy(targetPos).sub(_vecA);
    const dist = Math.min(26, Math.max(2, dir.length()));
    dir.normalize();

    const group = new THREE.Group();
    const slug = new THREE.Mesh(this.introSlugGeo, this.introCopperMat);
    const streak = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    streak.scale.set(1, 1, Math.min(2.8, dist * 0.35));
    streak.position.z = -0.8;
    group.add(slug, streak);

    group.position.copy(_vecA).addScaledVector(dir, dist * 0.35);
    group.lookAt(targetPos);
    this.root.add(group);
    this.tracers.push({ mesh: group as unknown as THREE.Mesh, life: 0.08 });
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    helicopterGroup?: THREE.Group | null,
    shelterGateToHide?: THREE.Group | null
  ): OpeningIntroSnapshot {
    this.ensureBuilt();
    const audioReady = gameAudio.isAudioRunning();
    if (audioReady && !this.wasAudioReady) {
      this.wasAudioReady = true;
      if (this.elapsed < 6 && !this.titleImpactPlayed) {
        this.titleImpactPlayed = true;
        gameAudio.playOpeningTitleImpact();
      }
      if (this.elapsed < 20) {
        gameAudio.playEmergencySiren(0.085);
      }
    }
    this.elapsed += dt;

    const t = this.elapsed;

    // Hide the normal gameplay shelter gate while the animated double-leaf intro gate is active
    if (shelterGateToHide) {
      shelterGateToHide.visible = false;
    }

    // 1. Update environmental VFX: smoke columns, emergency red/blue beacons, firelight flicker, bullet tracers
    for (const p of this.smokePuffs) {
      const cycle = ((t * p.riseSpeed + p.phase) % 9.0) / 9.0;
      p.mesh.position.y = 0.6 + cycle * 11.5;
      p.mesh.position.x = p.originX + Math.sin(t * 0.7 + p.phase) * (0.6 + cycle * 2.4);
      p.mesh.position.z = p.originZ + Math.cos(t * 0.55 + p.phase) * (0.4 + cycle * 1.4);
      const s = 0.8 + cycle * 1.4;
      p.mesh.scale.setScalar(s);
    }

    for (const b of this.emergencyBeacons) {
      const pulse = Math.sin(t * 11.0 + b.phase);
      const redOn = pulse > 0;
      b.redLight.intensity = redOn ? 6.4 : 0.25;
      b.blueLight.intensity = redOn ? 0.25 : 6.4;
      (b.redMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redOn ? 3.5 : 0.2;
      (b.blueMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redOn ? 0.2 : 3.5;
    }

    for (const f of this.fireGlowLights) {
      f.light.intensity = f.base + Math.sin(t * 9.5 + f.phase) * 1.6 + Math.cos(t * 15.0) * 0.8;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.root.remove(this.tracers[i].mesh);
        this.tracers.splice(i, 1);
      }
    }

    // Reset muzzle flashes quickly
    for (const a of this.actorList) {
      if (a.muzzleLight.intensity > 0) {
        a.muzzleLight.intensity = Math.max(0, a.muzzleLight.intensity - dt * 55);
        if (a.muzzleLight.intensity < 0.2) a.muzzleFlash.visible = false;
      }
    }

    // Once audio is running, ensure all 6 voice MP3s are decoded into WebAudio buffers for 0ms trigger latency
    if (!this.voicesDecoded && audioReady) {
      this.voicesDecoded = true;
      this.preloadedBlobs.forEach((blob, lineId) => {
        gameAudio.preloadVoiceBlob(lineId, blob);
      });
      preloadOpeningIntroVoices((lineId, blob) => {
        this.preloadedBlobs.set(lineId, blob);
        gameAudio.preloadVoiceBlob(lineId, blob);
      });
    }

    // Periodic ambient emergency sirens & distant zombie growls (suppressed during Scene 4 spoken dialogue!)
    const inDialogueScene = t >= 41.8 && t <= 59.6;
    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0 && t < 38 && audioReady) {
      gameAudio.playEmergencySiren(t < 20 ? 0.08 : 0.055);
      this.sirenTimer = 7.5 + Math.random() * 3.5;
    }
    this.zombieGrowlTimer -= dt;
    if (this.zombieGrowlTimer <= 0 && t > 11 && t < 67 && !inDialogueScene && audioReady) {
      gameAudio.playZombieGrowl(t > 32);
      this.zombieGrowlTimer = t > 32 ? 2.4 : 4.5;
    }

    // Position circling helicopter dramatically over the active intro street / shelter
    if (helicopterGroup) {
      if (t < 59.6) {
        helicopterGroup.position.set(
          -24 + Math.cos(t * 0.22) * 34,
          30 + Math.sin(t * 0.4) * 2.5,
          6 + Math.sin(t * 0.22) * 32
        );
        helicopterGroup.rotation.y = -t * 0.22;
      } else {
        helicopterGroup.position.set(
          -58 + Math.cos(t * 0.3) * 24,
          28,
          76 + Math.sin(t * 0.3) * 20
        );
        helicopterGroup.rotation.y = -t * 0.3;
      }
    }

    // 2. Determine Scene Phase, Music Intensity, Audio Triggers & Overlays
    let sceneId: OpeningIntroSceneId = 'title_reveal';
    let sceneTitle = 'THE APOCALYPSE';
    let sceneSubtitle = 'Outbreak Night — City Core';
    let fadeBlack = 0;
    let titleOpacity = 0;
    let finaleOpacity = 0;
    let targetFov = 48;
    let hardCut = false;

    const setScoreIntensity = (lvl: 0 | 1 | 2 | 3 | 4) => {
      if (this.activeIntensity !== lvl) {
        this.activeIntensity = lvl;
        gameAudio.startOpeningIntroScore(lvl);
      }
    };

    // Trigger active voice line (and retry cleanly once if audio woke up mid-line, never cancelling an in-flight decode or pending flush)
    const currentScriptLine = OPENING_INTRO_VOICE_LINES.find(
      (l) => t >= l.startSec && t <= l.endSec + 0.25
    );
    if (currentScriptLine) {
      if (!this.triggeredLineIds.has(currentScriptLine.id)) {
        this.triggerOpeningLine(currentScriptLine, false);
      } else if (
        audioReady &&
        !this.spokenAudiblyIds.has(currentScriptLine.id) &&
        !this.inflightLineIds.has(currentScriptLine.id) &&
        !gameAudio.isVoicePlaying() &&
        !gameAudio.hasPendingVoice() &&
        t < currentScriptLine.endSec - 0.5
      ) {
        this.triggerOpeningLine(currentScriptLine, true);
      }
    } else if (this.activeVoiceLine && t > 59.6) {
      this.activeVoiceLine = null;
      this.activeSpeakerId = null;
    }

    // =========================================================================
    // SCENE 0: OPENING TITLE REVEAL (0.0s – 8.0s)
    // =========================================================================
    if (t < 8.0) {
      sceneId = 'title_reveal';
      sceneTitle = 'THE APOCALYPSE';
      sceneSubtitle = 'Developed and Created by Stanley Sams';
      setScoreIntensity(0);

      if (t >= 1.2 && !this.titleImpactPlayed) {
        this.titleImpactPlayed = true;
        gameAudio.playOpeningTitleImpact();
      }

      // Fade in slowly from full darkness, reveal bold title, brief dip before Scene 1
      const bgReveal = smoothstep(0.4, 3.8, t);
      const endFade = smoothstep(7.2, 8.0, t);
      fadeBlack = Math.max(1 - bgReveal * 0.65, endFade * 0.7);
      titleOpacity = smoothstep(1.1, 2.8, t) * (1 - smoothstep(6.2, 7.6, t));

      // Slow ominous aerial push over the burning city skyline
      _targetCamPos.set(-24 + Math.sin(t * 0.14) * 6, 20 - t * 0.65, -48 + t * 2.2);
      _targetCamLook.set(-24, 3.5, 16);
      targetFov = 50;

      // Keep actors positioned quietly off-frame at north end of avenue
      this.positionSurvivorsOnAvenue(-26, t, false, false);
    }
    // =========================================================================
    // SCENE 1: THE CITY FALLS (8.0s – 20.0s)
    // =========================================================================
    else if (t < 20.0) {
      sceneId = 'city_falls';
      sceneTitle = 'SCENE I — THE CITY FALLS';
      sceneSubtitle = 'Emergency Collapse — Downtown Avenue';
      setScoreIntensity(1);

      const p = (t - 8.0) / 12.0;
      fadeBlack = (1 - smoothstep(8.0, 9.1, t)) * 0.7;

      // Sweeping wide cinematic camera descending from rooftop level down into the burning street
      _targetCamPos.set(
        THREE.MathUtils.lerp(-6.0, -16.5, p),
        THREE.MathUtils.lerp(18.5, 4.2, smoothstep(0, 0.85, p)),
        THREE.MathUtils.lerp(-28.0, 22.0, p)
      );
      _targetCamLook.set(-24.0, THREE.MathUtils.lerp(4.0, 1.8, p), THREE.MathUtils.lerp(-4.0, 10.0, p));
      targetFov = 52;

      // Animate city zombies emerging & shambling across intersections
      for (const z of this.zombies) {
        if (z.group === 'city') {
          z.rig.root.visible = true;
          const march = (t - 8.0) * z.speed * 0.7;
          z.rig.root.position.set(
            z.baseX + Math.sin(t * 0.5 + z.phase) * 1.4,
            0,
            z.baseZ + march
          );
          z.rig.root.rotation.y = Math.sin(t * 0.4 + z.phase) * 0.35;
          this.animateZombieStride(z.rig, t * 4.5 + z.phase, false);
        } else {
          z.rig.root.visible = false;
        }
      }

      // Survivors begin running in the distance at tail of Scene 1
      this.positionSurvivorsOnAvenue(THREE.MathUtils.lerp(-36, -18, p), t, true, false);
    }
    // =========================================================================
    // SCENE 2: THE SURVIVORS (20.0s – 32.0s)
    // =========================================================================
    else if (t < 32.0) {
      sceneId = 'the_survivors';
      sceneTitle = 'SCENE II — THE SURVIVORS';
      sceneSubtitle = 'All 11 Friends Fighting Through the Outbreak';
      setScoreIntensity(2);
      if (this.lastCutSceneKey !== 'scene2') {
        this.lastCutSceneKey = 'scene2';
        hardCut = true;
      }

      const p = (t - 20.0) / 12.0;
      const leadZ = THREE.MathUtils.lerp(-14.0, 21.0, p);

      this.positionSurvivorsOnAvenue(leadZ, t, true, false);

      // Show distant pursuing city zombies behind them
      for (const z of this.zombies) {
        if (z.group === 'city') {
          z.rig.root.visible = true;
          z.rig.root.position.set(z.baseX * 0.45 - 13, 0, leadZ - 14 - (z.phase % 7));
          z.rig.root.rotation.y = 0;
          this.animateZombieStride(z.rig, t * 6.5 + z.phase, true);
        } else {
          z.rig.root.visible = false;
        }
      }

      // Dynamic low tracking shot racing backward in front of Swisha, Samantha, Victor, Vincent, Patrice & the full crew!
      const lateralSweep = Math.sin(p * Math.PI * 1.35) * 4.2;
      _targetCamPos.set(-24.0 + lateralSweep, 1.85 + Math.sin(t * 2.2) * 0.08, leadZ + 7.8);
      _targetCamLook.set(-24.0, 1.38, leadZ - 0.5);
      targetFov = 45;
    }
    // =========================================================================
    // SCENE 3: THE ZOMBIE ATTACK (32.0s – 42.2s)
    // =========================================================================
    else if (t < 42.2) {
      sceneId = 'zombie_attack';
      sceneTitle = 'SCENE III — THE ZOMBIE ATTACK';
      sceneSubtitle = 'Surrounded at the Barricaded Intersection';
      setScoreIntensity(3);
      if (this.lastCutSceneKey !== 'scene3') {
        this.lastCutSceneKey = 'scene3';
        hardCut = true;
      }

      const p = (t - 32.0) / 10.2;
      const centerZ = 24.5;

      // Survivors halt near the burning roadblock and spin into a defensive firing perimeter!
      this.positionSurvivorsForDefense(centerZ, t, dt);

      // Zombies pour in from north avenue & east/west side alleys
      this.updateAttackHorde(centerZ, p, t, dt, true);

      // Dynamic action camera switching between wide ambush angle and over-shoulder combat framing
      if (p < 0.48) {
        // Dramatic sweeping high-angle crane over the closing horde & flashing gunfire
        const a = THREE.MathUtils.lerp(-0.55, 0.48, p / 0.48);
        _targetCamPos.set(-24 + Math.sin(a) * 14.5, 4.6 - p * 1.4, centerZ + Math.cos(a) * 13.5);
        _targetCamLook.set(-24, 1.45, centerZ - 2.5);
        targetFov = 48;
      } else {
        // Gritty low action-cam behind Swisha & Patrice firing into the surging horde
        const sub = (p - 0.48) / 0.52;
        _targetCamPos.set(
          THREE.MathUtils.lerp(-20.2, -27.8, sub),
          1.72,
          centerZ + 4.8 - sub * 1.8
        );
        _targetCamLook.set(-24.0, 1.4, centerZ - 8.5);
        targetFov = 43;
      }
    }
    // =========================================================================
    // SCENE 4: SWISHA'S COMMAND — SYNCHRONIZED VOICE & FACIAL CLOSE-UPS (42.2s – 59.6s)
    // =========================================================================
    else if (t < 59.6) {
      sceneId = 'swisha_command';
      sceneTitle = "SCENE IV — SWISHA'S COMMAND";
      sceneSubtitle = 'Holding the Line Together';
      setScoreIntensity(3);

      const centerZ = 24.8;
      this.positionSurvivorsForDefense(centerZ, t, dt, true);
      this.updateAttackHorde(centerZ, 0.82 + ((t - 42.2) / 17.4) * 0.28, t, dt, true);

      // Cut camera cleanly onto whoever is currently speaking!
      const speakerKey = this.activeSpeakerId || 'swisha';
      const cutKey = `cmd_${this.activeVoiceLine?.id || speakerKey}`;
      if (this.lastCutSceneKey !== cutKey) {
        this.lastCutSceneKey = cutKey;
        hardCut = true;
      }

      const actor = this.actors.get(speakerKey) || this.actors.get('swisha')!;
      const ax = actor.rig.root.position.x;
      const az = actor.rig.root.position.z;

      // Orient speaker dynamically toward camera / teammates & animate facial expression + real-time lip-sync!
      if (speakerKey === 'swisha') {
        actor.rig.root.rotation.y = 0.25;
        // Heroic gesturing arm rallying the squad
        actor.rig.leftArm.rotation.x = -1.65 + Math.sin(t * 6.5) * 0.22;
        actor.rig.leftElbow.rotation.x = -0.35;
      } else if (speakerKey === 'victor') {
        actor.rig.root.rotation.y = Math.PI - 0.35;
        actor.rig.leftArm.rotation.x = -1.45;
      } else if (speakerKey === 'vincent') {
        actor.rig.root.rotation.y = -0.4;
        actor.rig.leftArm.rotation.x = -1.55; // pointing west toward alternate alley
      } else if (speakerKey === 'patrice') {
        actor.rig.root.rotation.y = Math.PI + 0.15;
      } else if (speakerKey === 'samantha') {
        actor.rig.root.rotation.y = 0.35;
      }

      const rot = actor.rig.root.rotation.y;
      const fwdX = Math.sin(rot);
      const fwdZ = Math.cos(rot);
      const sideX = Math.cos(rot);
      const sideZ = -Math.sin(rot);

      // Intimate AAA cinema medium close-up framing the speaker's face & upper torso
      const camDist = 2.05;
      const subtleDrift = Math.sin(t * 1.4) * 0.14;
      _targetCamPos.set(
        ax + fwdX * camDist + sideX * (0.36 + subtleDrift),
        1.56,
        az + fwdZ * camDist + sideZ * (0.36 + subtleDrift)
      );
      _targetCamLook.set(ax, 1.52, az);
      targetFov = 35;

      // Apply real-time voice lip-sync & expressive eyebrows to the speaking survivor
      const mouthLevel = Math.max(
        gameAudio.getVoiceMouthLevel(),
        this.activeVoiceLine ? 0.18 + Math.abs(Math.sin(t * 13.5)) * 0.38 : 0
      );
      applyFacialExpressionAndLipSync(
        actor.rig,
        this.activeSpeakerExpression,
        mouthLevel,
        t
      );
    }
    // =========================================================================
    // SCENE 5: THE ESCAPE TO OUTPOST HAVEN & HEAVY GATE SLAM (59.6s – 69.0s)
    // =========================================================================
    else if (t < 69.0) {
      sceneId = 'the_escape';
      sceneTitle = 'SCENE V — THE ESCAPE';
      sceneSubtitle = 'Outpost Haven Perimeter';
      setScoreIntensity(4);
      if (this.lastCutSceneKey !== 'scene5') {
        this.lastCutSceneKey = 'scene5';
        hardCut = true;
      }

      const p = (t - 59.6) / 9.4;
      // All 11 sprint north along x = -60 straight from z = 96 through Outpost Haven gate at z = 71 into z = 62!
      const sprintZ = THREE.MathUtils.lerp(96.0, 62.5, smoothstep(0, 0.72, p));

      for (const actor of this.actorList) {
        const ax = -60 + actor.escapeOffsetX * (sprintZ < 74 ? 0.62 : 1.0);
        const az = Math.max(58.5, sprintZ - actor.escapeOffsetZ);
        actor.rig.root.position.set(ax, 0, az);
        actor.rig.root.rotation.y = Math.PI; // Facing north (-Z) into the shelter!

        if (az > 64.0) {
          this.animateHumanRun(actor.rig, t * 11.8 + actor.stridePhase, 1.15, false);
        } else {
          // Safely inside courtyard, spinning back with weapons raised toward the closing gate!
          actor.rig.root.rotation.y = 0;
          actor.rig.root.position.y = 0;
          actor.rig.leftLeg.rotation.x = 0;
          actor.rig.rightLeg.rotation.x = 0;
          actor.rig.spineGroup.rotation.x = 0.05;
          actor.rig.rightArm.rotation.x = -1.38;
          actor.rig.leftArm.rotation.x = -1.18;
        }
      }

      // Chasing horde pounding down the approach avenue right behind the survivors!
      const hordeLeadZ = THREE.MathUtils.lerp(106.0, 72.1, smoothstep(0, 0.78, p));
      for (const z of this.zombies) {
        if (z.group === 'chase') {
          z.rig.root.visible = true;
          const clampedZ = Math.max(71.85, hordeLeadZ + (z.baseZ - 104));
          z.rig.root.position.set(z.baseX, 0, clampedZ);
          z.rig.root.rotation.y = Math.PI;
          const poundingGate = clampedZ <= 72.6;
          this.animateZombieStride(
            z.rig,
            t * (poundingGate ? 9.5 : 7.8) + z.phase,
            true
          );
          if (poundingGate) {
            // Zombies slamming fists against the closed steel gate
            z.rig.leftArm.rotation.x = -1.8 + Math.sin(t * 14 + z.phase) * 0.45;
            z.rig.rightArm.rotation.x = -1.8 - Math.sin(t * 14 + z.phase) * 0.45;
          }
        } else {
          z.rig.root.visible = false;
        }
      }

      // Heavy 3D Steel Shelter Gate slams shut at t = 64.6s..65.12s!
      if (t < 64.6) {
        this.gateOpenRatio = 1.0;
        if (this.gateCrossbar) this.gateCrossbar.visible = false;
      } else {
        const slamP = smoothstep(64.6, 65.12, t);
        this.gateOpenRatio = 1.0 - slamP;
        if (slamP > 0.82 && !this.gateSlamSoundPlayed) {
          this.gateSlamSoundPlayed = true;
          this.cameraShake = 0.48;
          gameAudio.playHeavyGateSlam();
          if (this.gateCrossbar) this.gateCrossbar.visible = true;
        }
      }
      this.gateLeftPivot.rotation.y = this.gateOpenRatio * 1.48;
      this.gateRightPivot.rotation.y = -this.gateOpenRatio * 1.48;

      // Sweeping cinema camera: tracks the sprint up to the gate, then swings inside the shelter as the heavy doors slam shut!
      if (t < 64.0) {
        const sub = (t - 59.6) / 4.4;
        _targetCamPos.set(
          -53.0 - sub * 3.5,
          2.6 - sub * 0.35,
          sprintZ - 7.5
        );
        _targetCamLook.set(-60.0, 1.5, sprintZ + 4.0);
        targetFov = 50;
      } else {
        if (this.lastCutSceneKey !== 'scene5_gate') {
          this.lastCutSceneKey = 'scene5_gate';
          hardCut = true;
        }
        const sub = (t - 64.0) / 5.0;
        _targetCamPos.set(-60.0 + Math.sin(sub * 1.2) * 1.6, 2.05, 65.2 - sub * 1.2);
        _targetCamLook.set(-60.0, 1.75, 72.5);
        targetFov = 46;
      }

      // Smooth fade to black at end of Scene 5
      fadeBlack = smoothstep(67.7, 69.0, t);
    }
    // =========================================================================
    // FINALE CARD: "THE FIGHT FOR SURVIVAL BEGINS." (69.0s – 74.0s)
    // =========================================================================
    else {
      sceneId = 'finale';
      sceneTitle = 'THE FIGHT FOR SURVIVAL BEGINS.';
      sceneSubtitle = 'Outpost Haven Secured';
      fadeBlack = 1.0;
      finaleOpacity = smoothstep(69.2, 70.3, t) * (1 - smoothstep(73.0, 73.9, t));

      if (!this.finaleImpactPlayed) {
        this.finaleImpactPlayed = true;
        gameAudio.playFinaleImpact();
      }
    }

    // Smooth cinematic camera damping (or crisp editorial cut between shots)
    if (hardCut || this.elapsed < 0.08) {
      _camPos.copy(_targetCamPos);
      _camLook.copy(_targetCamLook);
    } else {
      const k = 1 - Math.exp(-4.2 * dt);
      _camPos.lerp(_targetCamPos, k);
      _camLook.lerp(_targetCamLook, k);
    }

    // Apply subtle impact camera shake on heavy gate slam
    if (this.cameraShake > 0.005) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.45);
      camera.position.set(
        _camPos.x + (Math.random() - 0.5) * this.cameraShake * 0.5,
        _camPos.y + (Math.random() - 0.5) * this.cameraShake * 0.45,
        _camPos.z
      );
    } else {
      camera.position.copy(_camPos);
    }
    camera.lookAt(_camLook);
    if (Math.abs(camera.fov - targetFov) > 0.08) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.5, dt);
      camera.updateProjectionMatrix();
    }

    const finished = t >= INTRO_TOTAL_DURATION;
    if (finished) {
      this.stop();
    }

    return {
      elapsed: Math.min(t, INTRO_TOTAL_DURATION),
      duration: INTRO_TOTAL_DURATION,
      sceneId,
      sceneTitle,
      sceneSubtitle,
      fadeBlack,
      titleOpacity,
      finaleOpacity,
      activeLine: this.activeVoiceLine,
      gateSlammed: this.gateSlamSoundPlayed,
      finished,
    };
  }

  private positionSurvivorsOnAvenue(
    leadZ: number,
    t: number,
    running: boolean,
    aimWeapon: boolean
  ) {
    for (const actor of this.actorList) {
      actor.rig.root.visible = true;
      actor.rig.root.position.set(
        -24.0 + actor.runOffsetX,
        0,
        leadZ + actor.runOffsetZ
      );
      actor.rig.root.rotation.y = 0; // Running south (+Z) toward camera

      if (running) {
        const speed = actor.id === 'victor' ? 11.8 : actor.id === 'patrice' ? 9.6 : 10.6;
        this.animateHumanRun(actor.rig, t * speed + actor.stridePhase, 1.0, aimWeapon);
        // Vincent scans surroundings, Patrice glances backward covering the rear
        if (actor.id === 'vincent') {
          actor.rig.headGroup.rotation.y = Math.sin(t * 2.4) * 0.52;
        } else if (actor.id === 'patrice') {
          actor.rig.headGroup.rotation.y = Math.sin(t * 1.8) * 0.65;
        } else if (actor.id === 'samantha') {
          actor.rig.headGroup.rotation.y = 0.25 + Math.sin(t * 2.1) * 0.18;
        } else {
          actor.rig.headGroup.rotation.y = Math.sin(t * 1.6 + actor.stridePhase) * 0.16;
        }
      }
      applyFacialExpressionAndLipSync(actor.rig, 'tense', 0, t);
    }
  }

  private positionSurvivorsForDefense(
    centerZ: number,
    t: number,
    dt: number,
    dialogueMode = false
  ) {
    const spots: Record<string, [number, number, number]> = {
      swisha:   [-24.0, centerZ + 0.5, Math.PI],
      samantha: [-25.1, centerZ + 1.2, Math.PI + 0.2],
      victor:   [-23.2, centerZ + 3.4, 0.25], // Looking ahead at the blocked road
      vincent:  [-22.2, centerZ + 1.4, -Math.PI * 0.5], // Looking west down escape avenue
      patrice:  [-24.2, centerZ - 2.2, Math.PI], // Rear guard facing the horde
      maryjane: [-26.2, centerZ - 0.6, Math.PI + 0.45],
      pranyx:   [-21.8, centerZ - 0.8, Math.PI - 0.45],
      shiesty:  [-25.6, centerZ - 1.9, Math.PI + 0.3],
      abigail:  [-22.6, centerZ - 1.8, Math.PI - 0.28],
      mk:       [-26.0, centerZ + 2.1, Math.PI + 0.55],
      lewis:    [-22.2, centerZ + 2.3, Math.PI - 0.5],
    };

    for (const actor of this.actorList) {
      actor.rig.root.visible = true;
      const [sx, sz, rotY] = spots[actor.id] || [-24, centerZ, Math.PI];
      actor.rig.root.position.set(sx, 0, sz);
      actor.rig.root.rotation.y = rotY;

      // Braced tactical combat stance
      actor.rig.leftLeg.rotation.x = -0.18;
      actor.rig.rightLeg.rotation.x = 0.22;
      actor.rig.leftKnee.rotation.x = 0.24;
      actor.rig.rightKnee.rotation.x = 0.12;
      actor.rig.spineGroup.rotation.x = 0.08;
      actor.rig.rightArm.rotation.x = -1.48 + Math.sin(t * 4 + actor.stridePhase) * 0.04;
      actor.rig.rightElbow.rotation.x = -0.18;
      actor.rig.leftArm.rotation.x = -1.28;
      actor.rig.leftElbow.rotation.x = -0.58;

      if (actor.id !== this.activeSpeakerId) {
        applyFacialExpressionAndLipSync(actor.rig, 'determined', 0, t);
      }

      // Choreographed gunfire bursts (quieter/sparser during dialogue so voices stay crystal clear)
      actor.fireCooldown -= dt;
      const canShoot =
        !dialogueMode || actor.id === 'patrice' || actor.id === 'pranyx' || actor.id === 'shiesty';
      if (canShoot && actor.fireCooldown <= 0) {
        actor.fireCooldown = dialogueMode
          ? 1.15 + Math.random() * 1.1
          : 0.38 + Math.random() * 0.55;
        // Aim at a live attacking zombie
        const attackZombies = this.zombies.filter((z) => z.group === 'attack' && z.rig.root.visible);
        if (attackZombies.length > 0) {
          const target = attackZombies[Math.floor(Math.random() * attackZombies.length)];
          _vecB.copy(target.rig.root.position);
          _vecB.y = 1.35;
          this.spawnMuzzleTracer(actor, _vecB);
          target.staggerTimer = 0.42;
          if (!dialogueMode) {
            gameAudio.playWeaponFire(actor.weaponCategory, false);
          }
        }
      }
    }
  }

  private updateAttackHorde(
    centerZ: number,
    progress01: number,
    t: number,
    dt: number,
    visible: boolean
  ) {
    const p = Math.max(0, Math.min(1.15, progress01));
    for (const z of this.zombies) {
      if (z.group !== 'attack') {
        z.rig.root.visible = false;
        continue;
      }
      z.rig.root.visible = visible;
      if (!visible) continue;

      if (z.staggerTimer > 0) {
        z.staggerTimer = Math.max(0, z.staggerTimer - dt);
      }

      // Close in steadily toward the survivor ring around (-24, centerZ)
      const targetX = -24.0 + Math.sin(z.phase * 2.1) * 5.2;
      const targetZ = centerZ - 6.8 + Math.cos(z.phase * 1.7) * 2.2;
      const curX = THREE.MathUtils.lerp(z.baseX, targetX, Math.min(0.92, p * 0.85));
      const curZ = THREE.MathUtils.lerp(z.baseZ, targetZ, Math.min(0.92, p * 0.85));

      z.rig.root.position.set(curX, 0, curZ);
      z.rig.root.rotation.y = Math.atan2(-24.0 - curX, centerZ - curZ);
      this.animateZombieStride(z.rig, t * (z.speed * 2.3) + z.phase, true);
      if (z.staggerTimer > 0) {
        z.rig.spineGroup.rotation.x = -0.25;
      }
    }
  }

  public dispose() {
    this.stop();
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.introSlugGeo.dispose();
    this.introCopperMat.dispose();
  }
}
