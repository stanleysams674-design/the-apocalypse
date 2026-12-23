import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import {
  applyFacialExpressionAndLipSync,
  buildCharacterCinematicSet,
  buildConfirmationSquadLineup,
  CinematicSceneContext,
  computeIntroCinematicCamera,
} from './cinematics';
import { CHARACTERS, EQUIPMENT, HORDE_ZONES, LANDMARKS, SHELTER_APPROACH_ROUTES } from './data';
import { LoadedGlbAsset, studioAssetPipeline } from './assetLoader';
import {
  applyVehicleSeatPose,
  ArticulatedHumanRig,
  computeSeatedScaleForSeat,
  createAbandonedBusModel,
  createCharacterModel,
  createHelicopterModel,
  createHospitalSignModel,
  createLootCrateModel,
  createNaturalBushGeometry,
  createNaturalRockGeometry,
  createPineTreeGeometries,
  createRealisticTreeGeometries,
  createRustedWreckCarModel,
  createSupplyAirdropModel,
  createSurviveBannerModel,
  createTrainConsistModel,
  createVehicleModel,
  createVineClusterModel,
  createWelcomeSignModel,
  createWildGrassGeometry,
  createZombieModel,
  equipWeaponOnRig,
  HelicopterRig,
  ModelSharedMaps,
  resetStandingCharacterRig,
  SupplyAirdropRig,
  VehicleRig,
} from './models';
import { OpeningIntroDirector } from './openingIntro';
import { createProceduralTextures, getOrCreateBuildingSignTexture, ProceduralTextures } from './textures';
import {
  CameraMode,
  CharacterCustomization,
  CompassDirection,
  CrewCommand,
  CrewMemberStatus,
  EngineHudSnapshot,
  GameSettings,
  MinimapBlip,
  MultiplayerVehicleOccupant,
  MultiplayerVehicleState,
  NearbyPrompt,
  OpeningIntroSnapshot,
  RemotePlayerState,
  ShelterAreaHealth,
  ShelterAttackSummary,
  ShelterDefencePhase,
  VehicleCameraMode,
  VehicleControlInput,
  VehicleType,
  WeaponCategory,
  WeaponCosmeticId,
  WeatherType,
  ZombieArchetype,
} from './types';
import { createFirstPersonViewmodel, WeaponModelRig } from './weapons';

interface VehicleHandlingProfile {
  accel: number;
  brake: number;
  coastDrag: number;
  steerTurn: number;
  steerCenter: number;
  maxYawRate: number;
  highSpeedSteerDamp: number;
}

const VEHICLE_HANDLING_PROFILES: Record<VehicleType, VehicleHandlingProfile> = {
  muscle: { accel: 26.5, brake: 34.0, coastDrag: 2.0, steerTurn: 8.6, steerCenter: 6.4, maxYawRate: 2.55, highSpeedSteerDamp: 0.021 },
  police: { accel: 25.5, brake: 35.0, coastDrag: 2.1, steerTurn: 8.5, steerCenter: 6.4, maxYawRate: 2.5, highSpeedSteerDamp: 0.02 },
  sedan: { accel: 22.5, brake: 32.0, coastDrag: 2.1, steerTurn: 8.2, steerCenter: 6.2, maxYawRate: 2.42, highSpeedSteerDamp: 0.019 },
  raptor: { accel: 23.0, brake: 30.5, coastDrag: 2.35, steerTurn: 7.4, steerCenter: 5.8, maxYawRate: 2.28, highSpeedSteerDamp: 0.018 },
  suv: { accel: 21.5, brake: 30.0, coastDrag: 2.35, steerTurn: 7.5, steerCenter: 5.8, maxYawRate: 2.25, highSpeedSteerDamp: 0.018 },
  offroad: { accel: 21.0, brake: 29.5, coastDrag: 2.45, steerTurn: 7.6, steerCenter: 5.8, maxYawRate: 2.32, highSpeedSteerDamp: 0.018 },
  pickup: { accel: 20.5, brake: 29.0, coastDrag: 2.4, steerTurn: 7.3, steerCenter: 5.7, maxYawRate: 2.22, highSpeedSteerDamp: 0.018 },
  emergency: { accel: 20.0, brake: 29.0, coastDrag: 2.45, steerTurn: 7.2, steerCenter: 5.7, maxYawRate: 2.18, highSpeedSteerDamp: 0.018 },
  van: { accel: 18.0, brake: 27.0, coastDrag: 2.55, steerTurn: 6.8, steerCenter: 5.4, maxYawRate: 2.05, highSpeedSteerDamp: 0.019 },
};

interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY: number;
  stamp?: number;
}

interface FloorPlatform {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

interface ElevatorUnit {
  id: string;
  landmarkId: string;
  buildingName: string;
  x: number;
  z: number;
  floors: { label: string; y: number }[];
  currentFloorIdx: number;
  targetFloorIdx: number;
  currentY: number;
  moving: boolean;
  passengerRiding: boolean;
  doorOpen01: number;
  cabGroup: THREE.Group;
  doorLeft: THREE.Mesh;
  doorRight: THREE.Mesh;
}

interface FlickeringFixture {
  mat: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
  phase: number;
  speed: number;
  isRed: boolean;
}

interface LootNode {
  id: string;
  landmarkId: string;
  x: number;
  y: number;
  z: number;
  itemIds: string[];
  collected: boolean;
  mesh: THREE.Group;
}

interface ZombieEntity {
  id: string;
  archetype: ZombieArchetype;
  rig: ArticulatedHumanRig;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackCooldown: number;
  wanderAngle: number;
  wanderTimer: number;
  hitFlash: number;
  animPhase: number;
  rewardMoney: number;
  baseScale: number;
  role: 'zone_wanderer' | 'street_horde' | 'shelter_raider' | 'indoor_lurker';
  hordeGroupId: string | null;
  zoneId: string | null;
  indoorLandmarkId?: string | null;
  homeX: number;
  homeZ: number;
  approachDir?: CompassDirection;
  waypointIndex: number;
  alertTimer: number;
  roarPlayed?: boolean;
  staggerTimer: number;
  staggerDirX: number;
  staggerDirZ: number;
  isDead: boolean;
  fallState: 'alive' | 'falling' | 'ground';
  fallTimer: number;
  fallDuration: number;
  fallType: 'back' | 'forward' | 'blast';
  decayTimer: number;
  soundTimer: number;
  shadowEnabled?: boolean;
}

interface CrewEntity {
  id: string;
  rig: ArticulatedHumanRig;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  infected: boolean;
  infectionTimer: number;
  attackCooldown: number;
  searchCooldown: number;
  healCooldown: number;
  animPhase: number;
  alive: boolean;
  inVehicleId: string | null;
  seatIndex: number;
  watchtowerIndex: number;
  postLabel: string;
  // Independent autonomous movement & combat aiming state
  roamX: number;
  roamZ: number;
  roamTimer: number;
  strafeDir: number;
  strafeTimer: number;
  aimHoldTimer: number;
  aimTargetX: number;
  aimTargetY: number;
  aimTargetZ: number;
}

interface VehicleEntity {
  id: string;
  type: VehicleType;
  name: string;
  rig: VehicleRig;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  maxSpeed: number;
  fuel: number;
  maxFuel: number;
  durability: number;
  maxDurability: number;
  steeringAngle: number;
  handbrake: boolean;
  passengers: string[];
  driverId: string | null;
  driverName: string | null;
  maxSeats: number;
  occupants: MultiplayerVehicleOccupant[];
  netTargetX?: number;
  netTargetZ?: number;
  netTargetRotY?: number;
}

interface Projectile {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
  fromPlayer: boolean;
  pierce: boolean;
  isBuckshot?: boolean;
}

interface GrenadeEntity {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuseTimer: number;
  bounceCount: number;
  spinRate: number;
}

interface ExplosionVfx {
  light?: THREE.PointLight | null;
  flashMesh: THREE.Mesh;
  shockwaveMesh: THREE.Mesh;
  fireballMesh: THREE.Mesh;
  smokeMeshes: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[];
  debrisMeshes: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[];
  age: number;
  maxAge: number;
}

interface ScorchMark {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface MuzzleSmokePuff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startScale: number;
}

interface ImpactSparkParticle {
  mesh: THREE.Mesh;
  tierMats: THREE.MeshBasicMaterial[];
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  bounced: boolean;
  age: number;
  maxAge: number;
}

interface RemoteVisual {
  id: string;
  username: string;
  characterId: string;
  rig: ArticulatedHumanRig;
  targetX: number;
  targetZ: number;
  targetRotY: number;
  curX: number;
  curZ: number;
  curRotY: number;
  inVehicleId: string | null;
  seatIndex: number;
  turned: boolean;
  turnedHp: number;
  turnedMaxHp: number;
  animPhase: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: EngineHudSnapshot) => void;
  onLootCollected: (itemIds: string[], landmarkId: string) => void;
  onZombieKilled: (archetype: ZombieArchetype, rewardMoney: number) => void;
  onDialogue: (speakerId: string, text: string) => void;
  onOpenShelter: () => void;
  onSynthesizeAntidote: () => void;
  onCureCrewMember: (crewId: string) => void;
  onPlayerDowned: (reason?: 'combat' | 'fall') => void;
  onLandmarkReached: (landmarkId: string, inVehicle: boolean) => void;
  onSelectWeaponSlot?: (slotIndex: number) => void;
  onToggleWeaponWheel?: () => void;
  onCycleWeapon?: () => void;
  onUseGrenade?: () => boolean;
  onCameraModeChanged?: (mode: CameraMode) => void;
  onVehicleCameraChanged?: (mode: VehicleCameraMode) => void;
  onShelterAttackResolved?: (summary: ShelterAttackSummary) => void;
  onOpeningIntroUpdate?: (snapshot: OpeningIntroSnapshot) => void;
  onVehicleEnterRequest?: (vehicleId: string) => void;
  onVehicleExitRequest?: (vehicleId: string) => void;
  onLocalVehicleSync?: (state: {
    vehicleId: string;
    x: number;
    z: number;
    rotY: number;
    speed: number;
    steeringAngle: number;
    fuel: number;
    durability: number;
    handbrake: boolean;
  }) => void;
  onPackedHordeTriggered?: (centerX: number, centerZ: number, count: number) => void;
  onHordeEscaped?: (rewardMoney: number) => void;
  onLocalTurned?: () => void;
  onDamageTurnedPlayer?: (targetId: string, damage: number) => void;
  onLocalTransformSync: (state: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    hp: number;
    maxHp: number;
    infected: boolean;
    inVehicleId: string | null;
    seatIndex: number;
  }) => void;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _cSky = new THREE.Color();
const _cFog = new THREE.Color();
const _cSun = new THREE.Color();
const _cLightning = new THREE.Color('#cbd5e1');

const SKY_DAY = new THREE.Color('#8ec2e8');
const SKY_SUNSET = new THREE.Color('#d49b6a');
const SKY_NIGHT = new THREE.Color('#0c121b');
const SKY_DAWN = new THREE.Color('#7fa3bf');

const SUN_DAY = new THREE.Color('#fff8e6');
const SUN_SUNSET = new THREE.Color('#ffbd72');
const SUN_NIGHT = new THREE.Color('#476591');

const CHARACTER_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const EQUIPMENT_BY_ID = new Map(EQUIPMENT.map((e) => [e.id, e]));

const GRID_MIN = -208;
const GRID_CELL_SIZE = 16;
const GRID_DIM = 26; // 26 * 16 = 416m covering [-208, +208]

export class ApocalypseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Lights & Atmosphere
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private showcaseSpot: THREE.SpotLight;
  private showcaseRimLight: THREE.PointLight;
  private showcaseFillLight: THREE.PointLight;
  private showcaseStageGroup = new THREE.Group();
  private flashlightSpot: THREE.SpotLight | null = null;
  private muzzleLight: THREE.PointLight | null = null;
  private explosionLight: THREE.PointLight | null = null;
  private flashlightCone: THREE.Mesh;
  private flashlightEnabled = true;
  private skyDome: THREE.Mesh | null = null;
  private roadMaterials: THREE.MeshStandardMaterial[] = [];
  private grassWindUniform = { value: 0 };
  private tabHidden = false;
  private lastFrameTimeMs = 0;
  private avgWorkMs = 8.0;
  private drsSampleFrames = 0;
  private thermalStepDownDone = false;
  private baseTargetPixelRatio = 1.0;
  private renderFrameCounter = 0;
  private lightningTimer = 11;
  private lightningFlash = 0;
  private rainPoints: THREE.Points | null = null;
  private emberPoints: THREE.Points | null = null;
  private bloodMoonGroup = new THREE.Group();
  private helicopter: HelicopterRig | null = null;
  private heliAngle = 0.6;
  private menuDioramaGroup = new THREE.Group();
  private menuDioramaZombies: { rig: ArticulatedHumanRig; baseX: number; baseZ: number; speed: number; phase: number }[] = [];
  private menuDioramaGuards: { id: string; rig: ArticulatedHumanRig; baseX: number; baseY: number; baseZ: number; baseRotY: number; role: 'watch' | 'patrol' | 'tower' | 'triage' }[] = [];
  private menuFireLight: THREE.PointLight | null = null;
  private menuSmokePuffs: THREE.Mesh[] = [];
  private openingIntroDirector: OpeningIntroDirector | null = null;
  private openingIntroSyncTimer = 0;
  private lampBulbMat: THREE.MeshStandardMaterial;
  private shelterGroup = new THREE.Group();
  private shelterFloodLights: THREE.PointLight[] = [];
  private customPlayerGlb: LoadedGlbAsset | null = null;
  private playerAnimPhase = 0;

  // Mode & Camera
  private mode: 'opening_intro' | 'menu' | 'character_select' | 'story_intro' | 'playing' = 'menu';
  private cameraMode: CameraMode = 'third_person';
  private vehicleCameraMode: VehicleCameraMode = 'exterior';
  private camYaw = 0;
  private camPitch = 0.24;
  private camPos = new THREE.Vector3(-48, 8, 72);
  private camLook = new THREE.Vector3(-60, 1.5, 60);
  private menuOrbitAngle = 0;
  private showcaseAngle = 0.16;
  private showcaseIntroTimer = 0;
  private showcaseIntroDuration = 12.0;
  private showcaseIntroElapsed = 0;
  private showcaseIntroActive = false;
  private showcaseIdleTime = 0;
  private showcaseCameraFocus: 'full' | 'closeup' | 'confirm' | 'confirm_squad' = 'full';
  private showcaseAutoSpinPaused = 0;
  private showcaseCamPos = new THREE.Vector3(-55, 1.85, 69.2);
  private showcaseCamLook = new THREE.Vector3(-55.2, 1.05, 65);
  private showcaseTargetPos = new THREE.Vector3();
  private showcaseTargetLook = new THREE.Vector3();
  private cinematicCtx: CinematicSceneContext | null = null;
  private cinematicSetCharId: string | null = null;
  private confirmSquadGroup: THREE.Group | null = null;
  private confirmSquadRigs: ArticulatedHumanRig[] = [];
  private confirmSquadElapsed = 0;
  private isAiming = false;
  private aimHoldTimer = 0;
  private currentAimPoint = new THREE.Vector3();
  private muzzleWorldPos = new THREE.Vector3();
  private crewAimVec = new THREE.Vector3();
  private crewMuzzleVec = new THREE.Vector3();
  private isCrouching = false;
  private aimBlend = 0;
  private crouchBlend = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private aimSwayYaw = 0;
  private aimSwayPitch = 0;
  private canvasTouchId: number | null = null;
  private buildingWindowMatrices: THREE.Matrix4[] = [];
  private buildingSillMatrices: THREE.Matrix4[] = [];

  // World Data
  private colliders: ColliderBox[] = [];
  private colliderGrid: ColliderBox[][] = Array.from({ length: GRID_DIM * GRID_DIM }, () => []);
  private colliderQueryStamp = 0;
  private shelterColliders: ColliderBox[] = [];
  private floorPlatforms: FloorPlatform[] = [];
  private elevators: ElevatorUnit[] = [];
  private flickeringFixtures: FlickeringFixture[] = [];
  private interiorCreepLight: THREE.PointLight | null = null;
  private packAlertsMap = new Map<string, number>();
  private rigsToAnimate: WeaponModelRig[] = [];
  private lootNodes: LootNode[] = [];
  private zombies: ZombieEntity[] = [];
  private deadZombiesList: ZombieEntity[] = [];
  private crew: CrewEntity[] = [];
  private vehicles: VehicleEntity[] = [];
  private projectiles: Projectile[] = [];
  private grenades: GrenadeEntity[] = [];
  private explosions: ExplosionVfx[] = [];
  private scorchMarks: ScorchMark[] = [];
  private muzzleSmokePuffs: MuzzleSmokePuff[] = [];
  private impactParticles: ImpactSparkParticle[] = [];
  private shellCasings: ShellCasing[] = [];
  private remoteVisuals = new Map<string, RemoteVisual>();
  private objectiveBeacon: THREE.Mesh;
  private objectiveLandmarkId: string = 'res_garage';
  private shelterUpgrades: Record<string, number> = {};

  // Player State
  private selectedCharId = 'swisha';
  private customizations: Record<string, CharacterCustomization> = {};
  private playerRig: ArticulatedHumanRig | null = null;
  private showcaseRig: ArticulatedHumanRig | null = null;
  private fpRigRoot = new THREE.Group();
  private fpViewmodel: {
    container: THREE.Group;
    weaponRig: WeaponModelRig;
    leftHand: THREE.Group;
    rightHand: THREE.Group;
  } | null = null;
  private playerX = -60;
  private playerY = 0;
  private playerZ = 64;
  private playerVelY = 0;
  private playerFallPeakY = 0;
  private lastDownReason: 'combat' | 'fall' = 'combat';
  private prevVehicleSpeed = 0;
  private playerRotY = Math.PI;
  private playerHp = 130;
  private playerMaxHp = 130;
  private playerStamina = 110;
  private playerMaxStamina = 110;
  private hunger = 96;
  private thirst = 96;
  private playerInfected = false;
  private playerInfectionTimer = 0;
  private playerTurned = false;
  private preTurnCameraMode: CameraMode | null = null;
  private soloTurnedRespawnTimer = 0;
  private respawnInvulnTimer = 0;
  private biteBloodAlpha = 0;
  private turnedGrowlTimer = 0;
  private kills = 0;
  private activeVehicle: VehicleEntity | null = null;
  private localSeatIndex = -1;
  private inMultiplayerRoom = false;
  private localPlayerId: string | null = null;
  private pendingVehicleEnterId: string | null = null;
  private vehicleNetSyncTimer = 0;
  private packedHordeActive = false;
  private packedHordeId: string | null = null;
  private packedHordeTotal = 0;
  private packedHordeCenterX = 0;
  private packedHordeCenterZ = 0;
  private autoHordeTriggerTimer = 0;
  private autoHordeDone = false;
  private crewCommand: CrewCommand = 'follow';
  private equippedWeaponId = 'pulse_carbine';
  private weaponLevels: Record<string, number> = {};
  private weaponCosmetics: Record<string, WeaponCosmeticId> = {};
  private ammo = 30;
  private maxAmmo = 30;
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.9;
  private weaponSwitchTimer = 0;
  private pendingWeaponSwap: {
    weaponId: string;
    levels: Record<string, number>;
    cosmetics: Record<string, WeaponCosmeticId>;
  } | null = null;
  private recoilKick = 0;
  private cameraShake = 0;
  private muzzleFlashTimer = 0;
  private meleeSwingTimer = 0;
  private grenadeThrowAnimTimer = 0;
  private semiAutoFired = false;
  private fireCooldown = 0;
  private abilityCooldown = 0;
  private abilityBuffTimer = 0;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 0;
  private hitMarkerSeq = 0;
  private hitMarkerCrit = false;
  private comboCount = 0;
  private comboTimer = 0;
  private activeAirdrop: {
    id: string;
    x: number;
    z: number;
    y: number;
    landed: boolean;
    rig: SupplyAirdropRig;
    flareSmokeTimer: number;
  } | null = null;
  private nextAirdropTimer = 38;
  private adsLaserBeam: THREE.Mesh;
  private adsLaserDot: THREE.Mesh;
  private adsLaserMat: THREE.MeshBasicMaterial;
  private vehicleUpgradeLevel = 0;
  private footstepTimer = 0;
  private brakeScreechCooldown = 0;
  private spatialZombieAudioTimer = 0.8;

  // Time & Weather (Bright daylight-only cycle — night time removed)
  private timeOfDay = 11.5;
  private dayCount = 1;
  private weather: WeatherType = 'clear';
  private weatherTimer = 95;
  private turretCooldown = 0;
  private zombieSpawnTimer = 4;
  private hudEmitTimer = 0;
  private netSyncTimer = 0;
  private reachedLandmarks = new Set<string>();

  // Shelter Defence, Horde Waves, Sound Alerting & Crew Event Memory
  private shelterPhase: ShelterDefencePhase = 'calm';
  private hordeWaveNumber = 0;
  private nextHordeTimer = 95;
  private warningTimer = 0;
  private cinematicWarnTimer = 0;
  private cinematicWarnDir: CompassDirection = 'south';
  private hordeRemainingToSpawn = 0;
  private hordeTotalInWave = 0;
  private hordeKillsInWave = 0;
  private hordeBossesKilledInWave = 0;
  private hordeSpawnInterval = 0;
  private hordeApproachDirs: CompassDirection[] = [];
  private hordeBossActive = false;
  private hordeBossSpawnedInWave = false;
  private lastAttackSummary: ShelterAttackSummary | null = null;
  private shelterAreas: ShelterAreaHealth = {
    gateHp: 320,
    gateMaxHp: 320,
    wallsHp: 420,
    wallsMaxHp: 420,
    medicalHp: 260,
    medicalMaxHp: 260,
    storageHp: 260,
    storageMaxHp: 260,
    breachedDirections: [],
  };
  private hordeStartTotalHp = 1260;
  private shelterAlarmLights: { beacon: THREE.Mesh; light?: THREE.PointLight }[] = [];
  private shelterWatchtowerPositions: THREE.Vector3[] = [];
  private shelterGatePanel: THREE.Group | null = null;
  private soundNoisePos: THREE.Vector3 | null = null;
  private soundNoiseRadius = 0;
  private soundNoiseTimer = 0;
  private crewBanterTimer = 26;
  private inGameSpeakerId: string | null = null;
  private eventMemory: string[] = [];
  private lodFrameCounter = 0;

  // Controls
  private keys = new Set<string>();
  private mouseDown = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprinting = false;
  private vehicleControlInput: VehicleControlInput = {
    throttle: 0,
    brake: 0,
    reverse: 0,
    steer: 0,
    handbrake: false,
    fireTurret: false,
  };
  private vehicleThrottleSmooth = 0;
  private vehicleBrakeSmooth = 0;
  private vehicleTurretCooldown = 0;
  private vehicleTurretFlashTimer = 0;
  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadSprint = false;
  private gamepadVehThrottle = 0;
  private gamepadVehBrake = 0;
  private gamepadVehSteer = 0;
  private gamepadVehHandbrake = false;
  private gamepadPrevButtons: boolean[] = [];
  private settings: GameSettings;

  // Cached shared geometries & real-life bullet/casing assets
  private bulletSlugGeo: THREE.BufferGeometry = (() => {
    const pts = [
      new THREE.Vector2(0.0, -0.055),
      new THREE.Vector2(0.015, -0.055),
      new THREE.Vector2(0.017, -0.01),
      new THREE.Vector2(0.016, 0.022),
      new THREE.Vector2(0.009, 0.056),
      new THREE.Vector2(0.0, 0.084),
    ];
    const g = new THREE.LatheGeometry(pts, 10);
    g.rotateX(Math.PI / 2);
    return g;
  })();
  private bulletTracerGeo: THREE.BufferGeometry = (() => {
    const g = new THREE.CylinderGeometry(0.0065, 0.002, 1.35, 6);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -0.73);
    return g;
  })();
  private buckshotGeo = new THREE.SphereGeometry(0.022, 6, 5);
  private bulletCopperMat = new THREE.MeshStandardMaterial({
    color: '#d4843e',
    metalness: 0.9,
    roughness: 0.22,
    emissive: new THREE.Color('#7c3a12'),
    emissiveIntensity: 0.35,
  });
  private bulletTracerMat = new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private buckshotLeadMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    metalness: 0.85,
    roughness: 0.32,
  });
  private shellCasingGeo: THREE.BufferGeometry = (() => {
    const g = new THREE.CylinderGeometry(0.011, 0.011, 0.044, 7);
    g.rotateZ(Math.PI / 2);
    return g;
  })();
  private shellBrassMat = new THREE.MeshStandardMaterial({
    color: '#d4a238',
    metalness: 0.92,
    roughness: 0.22,
  });
  private shotgunHullMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    metalness: 0.25,
    roughness: 0.45,
  });
  private smokePuffGeo = new THREE.SphereGeometry(0.14, 7, 6);
  private smokeTierMats: THREE.MeshBasicMaterial[] = [0.42, 0.34, 0.25, 0.16, 0.09, 0.04].map(
    (opacity) =>
      new THREE.MeshBasicMaterial({
        color: '#cbd5e1',
        transparent: true,
        opacity,
        depthWrite: false,
      })
  );
  private impactParticleGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  private makeSparkTierMats = (colorHex: string) =>
    [0.92, 0.68, 0.42, 0.18].map(
      (opacity) =>
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity,
        })
    );
  private sparkAmberMats = this.makeSparkTierMats('#fbbf24');
  private sparkStoneMats = this.makeSparkTierMats('#d6d3d1');
  private sparkCritMats = this.makeSparkTierMats('#fde047');
  private fleshRedMats = this.makeSparkTierMats('#7f1d1d');
  private fleshDarkMats = this.makeSparkTierMats('#57534e');
  private debrisCharMat = new THREE.MeshBasicMaterial({ color: '#292524' });
  private debrisEmberMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
  private scorchMarkMat = new THREE.MeshBasicMaterial({
    color: '#111111',
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  private grenadeBodyGeo = new THREE.SphereGeometry(0.115, 10, 8);
  private grenadeCollarGeo = new THREE.CylinderGeometry(0.045, 0.052, 0.06, 8);
  private grenadeLeverGeo = new THREE.BoxGeometry(0.032, 0.14, 0.018);
  private grenadeBodyMat = new THREE.MeshStandardMaterial({ color: '#3b4a33', roughness: 0.55, metalness: 0.45 });
  private grenadeCollarMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.3, metalness: 0.85 });
  private grenadeLeverMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.35, metalness: 0.8 });
  private explosionSphereGeo = new THREE.SphereGeometry(1, 14, 10);
  private shockwaveGeo = new THREE.RingGeometry(0.65, 1.0, 28);
  private scorchMarkGeo = new THREE.CircleGeometry(3.8, 22);

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.cameraMode = initialSettings.cameraMode;
    this.vehicleCameraMode = initialSettings.vehicleCameraMode || 'exterior';
    this.callbacks = callbacks;

    // 1. Software WebGL detection
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.isMobileDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 900);

    // 2. Renderer (thermal-friendly powerPreference, paced shadows & pixel-ratio cap for cool laptops & phones)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: 'default',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.baseTargetPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.0 : 1.35);
    this.renderer.setPixelRatio(this.baseTargetPixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isMobileDevice && initialSettings.graphics !== 'low';
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type =
      initialSettings.graphics === 'high' && !this.isMobileDevice
        ? THREE.PCFSoftShadowMap
        : THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // 3. Scene & PMREM Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8ec2e8');
    this.scene.fog = new THREE.FogExp2('#9bc6e6', 0.0038);

    try {
      if (!this.isSoftwareGl) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.96;
        pmrem.dispose();
      }
    } catch (e) {
      console.warn('PMREM RoomEnvironment skipped/failed:', e);
    }

    // 4. Camera (added to scene so 1P weapon viewmodel renders in camera space)
    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.08,
      460
    );
    this.camera.add(this.fpRigRoot);
    this.scene.add(this.camera);

    // 5. Procedural Textures
    this.textures = createProceduralTextures(Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));

    // 5b. Panoramic Natural Daylight Sky Dome (azure sky, sunlit cumulus clouds & warm horizon)
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(390, 28, 18),
      new THREE.MeshBasicMaterial({
        map: this.textures.sunsetSky,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
        color: new THREE.Color('#ffffff'),
      })
    );
    this.scene.add(this.skyDome);

    // 6. Lighting Rig (natural crisp daylight sun + cool sky / sunlit meadow ground bounce)
    this.hemiLight = new THREE.HemisphereLight(0xc2e0f7, 0x4b5d3f, 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8e6, 1.88);
    this.sunLight.position.set(60, 74, -85);
    this.sunLight.castShadow = !this.isSoftwareGl && !this.isMobileDevice && initialSettings.graphics !== 'low';
    const smSize = this.isMobileDevice ? 512 : initialSettings.graphics === 'high' ? 1024 : 768;
    this.sunLight.shadow.mapSize.width = smSize;
    this.sunLight.shadow.mapSize.height = smSize;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 195;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3-Point Cinematic Character Selection Studio Lighting Rig (Key + Cool Rim + Warm Fill)
    this.showcaseSpot = new THREE.SpotLight(0xfff0dc, 0, 28, Math.PI / 4.2, 0.55, 1.15);
    this.showcaseSpot.position.set(-53.2, 6.2, 69.2);
    this.scene.add(this.showcaseSpot);
    this.scene.add(this.showcaseSpot.target);

    this.showcaseRimLight = new THREE.PointLight(0x7cc4ff, 0, 18, 1.35);
    this.showcaseRimLight.position.set(-56.8, 3.2, 62.6);
    this.scene.add(this.showcaseRimLight);

    this.showcaseFillLight = new THREE.PointLight(0xffb47d, 0, 14, 1.5);
    this.showcaseFillLight.position.set(-52.4, 1.4, 67.2);
    this.scene.add(this.showcaseFillLight);

    // Tactical Survival Flashlight, Muzzle Flash & Reusable Explosion Light (zero shader recompilation!)
    if (!this.isSoftwareGl) {
      this.flashlightSpot = new THREE.SpotLight(0xfff6e0, 0, 42, Math.PI / 5.2, 0.62, 1.45);
      this.flashlightSpot.position.set(-56, 1.6, 56);
      this.scene.add(this.flashlightSpot);
      this.scene.add(this.flashlightSpot.target);

      this.muzzleLight = new THREE.PointLight(0xff9b3d, 0, 14, 1.8);
      this.scene.add(this.muzzleLight);

      this.explosionLight = new THREE.PointLight(0xff8c2b, 0, 30, 1.5);
      this.scene.add(this.explosionLight);
    }
    const coneGeo = new THREE.ConeGeometry(3.2, 14, 18, 1, true);
    coneGeo.translate(0, -7, 0);
    coneGeo.rotateX(-Math.PI / 2);
    this.flashlightCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: '#fef3c7',
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.flashlightCone.visible = false;
    this.scene.add(this.flashlightCone);

    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });

    // Objective beacon pillar
    this.objectiveBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 28, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.objectiveBeacon.position.set(-62, 14, 10);
    this.scene.add(this.objectiveBeacon);

    // Tactical Weapon Red Laser Sight (ADS active)
    this.adsLaserMat = new THREE.MeshBasicMaterial({
      color: '#ff2b2b',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const laserGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 1, 5);
    laserGeo.rotateX(Math.PI / 2);
    laserGeo.translate(0, 0, 0.5);
    this.adsLaserBeam = new THREE.Mesh(laserGeo, this.adsLaserMat);
    this.adsLaserBeam.visible = false;
    this.scene.add(this.adsLaserBeam);

    this.adsLaserDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 6, 5),
      this.adsLaserMat
    );
    this.adsLaserDot.visible = false;
    this.scene.add(this.adsLaserDot);

    // 7. Build World & Spatial Hash Grid
    this.buildCityWorld();
    this.rebuildColliderGrid();
    this.buildIconSignatureVisuals();
    this.buildShowcaseStage();
    this.scene.add(this.shelterGroup);
    this.spawnInitialVehicles();
    this.createRainSystem();
    this.rebuildPlayerModel();
    this.spawnCrewMembers();
    this.spawnInitialZombies();
    this.rebuildShowcaseCharacter();

    // 8. Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 9. Attach Listeners
    this.attachEvents();
    this.applyGraphicsQuality(this.settings.graphics);

    // 10. Start Render Loop
    this.clock.start();
    this.tick();
  }

  private getModelMaps(): ModelSharedMaps {
    return {
      contactShadow: this.textures.contactShadow,
      fabricNormal: this.textures.fabricNormal,
      skinNormal: this.textures.skinNormal,
    };
  }

  private buildCityWorld() {
    // Extended sunlit meadow & natural earth ground with normal detail
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(920, 920),
      new THREE.MeshStandardMaterial({
        map: this.textures.terrain,
        normalMap: this.textures.terrainNormal,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughness: 0.92,
        metalness: 0.01,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Lightweight PBR Asphalt Road Network (single shared material & texture repeat -> minimal GPU cost)
    const repeatLen = Math.round(340 / 14);
    const roadMap = this.textures.asphalt.clone();
    roadMap.needsUpdate = true;
    roadMap.repeat.set(1, repeatLen);
    const roadNorm = this.textures.asphaltNormal.clone();
    roadNorm.needsUpdate = true;
    roadNorm.repeat.set(1, repeatLen);
    const roadRough = this.textures.asphaltRoughness.clone();
    roadRough.needsUpdate = true;
    roadRough.repeat.set(1, repeatLen);

    const sharedRoadMat = new THREE.MeshStandardMaterial({
      map: roadMap,
      normalMap: roadNorm,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: roadRough,
      roughness: 0.68,
      metalness: 0.12,
      envMapIntensity: 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.roadMaterials.push(sharedRoadMat);

    const addRoad = (x: number, z: number, w: number, l: number, rotate = false) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), sharedRoadMat);
      mesh.rotation.x = -Math.PI / 2;
      if (rotate) mesh.rotation.z = Math.PI / 2;
      mesh.position.set(x, 0.03, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // North-South avenues
    addRoad(-82, 0, 12, 340, false);
    addRoad(-24, 0, 14, 340, false);
    addRoad(32, 0, 14, 340, false);
    addRoad(82, 0, 12, 340, false);

    // East-West streets
    addRoad(0, -76, 12, 340, true);
    addRoad(0, -18, 14, 340, true);
    addRoad(0, 36, 14, 340, true);
    addRoad(0, 108, 12, 340, true);

    // Sunlit Sky-Reflecting Rainwater Puddles on Avenues (lightweight StandardMaterial)
    const puddleGeo = new THREE.CircleGeometry(1, 14);
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMat = new THREE.MeshStandardMaterial({
      color: '#5c7c96',
      roughness: 0.08,
      metalness: 0.54,
      envMapIntensity: 1.75,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const puddleCoords: [number, number, number, number, number][] = [
      [-24, 42, 3.8, 2.2, 0.2], [-22, 16, 4.4, 2.5, -0.3], [-25, -8, 3.6, 2.0, 0.4],
      [-23, -46, 4.2, 2.4, -0.15], [30, 32, 4.6, 2.7, 0.25], [33, -12, 3.9, 2.3, -0.2],
      [31, -64, 4.8, 2.6, 0.1], [78, -62, 4.4, 2.8, 0.3], [82, -88, 5.2, 2.8, -0.2],
      [-52, 37, 4.1, 2.2, 0.15], [-40, 35, 3.5, 2.0, -0.35], [4, 37, 4.6, 2.4, 0.1],
      [54, -75, 4.8, 2.5, -0.1], [12, -18, 4.2, 2.2, 0.25], [-56, 48, 3.4, 2.1, 0.4],
    ];
    const puddles = new THREE.InstancedMesh(puddleGeo, puddleMat, puddleCoords.length);
    const pDummy = new THREE.Object3D();
    puddleCoords.forEach(([px, pz, sx, sz, rot], idx) => {
      pDummy.position.set(px, 0.042, pz);
      pDummy.rotation.set(0, rot, 0);
      pDummy.scale.set(sx, 1, sz);
      pDummy.updateMatrix();
      puddles.setMatrixAt(idx, pDummy.matrix);
    });
    puddles.computeBoundingSphere();
    this.scene.add(puddles);

    // Rolling Natural Sunlit Hills & Distant Mountain Ridge encircling the valley (1 draw call!)
    const hillGeo = new THREE.SphereGeometry(1, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const hillMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    const hillCount = 34;
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
    const hillTint = new THREE.Color();
    for (let i = 0; i < hillCount; i++) {
      const angle = (i / hillCount) * Math.PI * 2 + (i % 2) * 0.09;
      const outer = i % 2 === 0;
      const dist = outer ? 255 + (i % 3) * 24 : 206 + (i % 4) * 14;
      const rx = outer ? 58 + (i % 5) * 14 : 38 + (i % 4) * 11;
      const ry = outer ? 28 + (i % 6) * 8 : 13 + (i % 5) * 4.5;
      const rz = outer ? 44 + (i % 4) * 12 : 30 + (i % 3) * 9;
      pDummy.position.set(Math.cos(angle) * dist, -1.8, Math.sin(angle) * dist);
      pDummy.rotation.set(0, angle + 0.4, 0);
      pDummy.scale.set(rx, ry, rz);
      pDummy.updateMatrix();
      hills.setMatrixAt(i, pDummy.matrix);
      if (outer) {
        // Distant atmospheric blue-sage mountain ridges
        hillTint.setHSL(0.36 + (i % 3) * 0.04, 0.22, 0.42 + (i % 3) * 0.04);
      } else {
        // Closer sunlit woodland foothills
        hillTint.setHSL(0.28 + (i % 4) * 0.02, 0.32, 0.34 + (i % 3) * 0.04);
      }
      hills.setColorAt(i, hillTint);
    }
    hills.instanceMatrix.needsUpdate = true;
    if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
    hills.computeBoundingSphere();
    this.scene.add(hills);

    // Subtle Distant Weathered City Skyline tucked softly along one side of the valley
    const skylineGeo = new THREE.BoxGeometry(1, 1, 1);
    const skylineMat = new THREE.MeshLambertMaterial({ color: '#6b7d8c' });
    const skylineCount = 24;
    const skyline = new THREE.InstancedMesh(skylineGeo, skylineMat, skylineCount);
    for (let i = 0; i < skylineCount; i++) {
      const angle = (i / skylineCount) * Math.PI * 2;
      const dist = 212 + (i % 3) * 20;
      const bw = 12 + (i % 4) * 5;
      const bh = 16 + (i % 6) * 8;
      pDummy.position.set(Math.cos(angle) * dist, bh * 0.5, Math.sin(angle) * dist);
      pDummy.rotation.set(0, angle, 0);
      pDummy.scale.set(bw, bh, bw * 0.82);
      pDummy.updateMatrix();
      skyline.setMatrixAt(i, pDummy.matrix);
    }
    skyline.computeBoundingSphere();
    this.scene.add(skyline);

    // Build all named Landmarks with detailed architecture, creepy interiors, elevators & loot containers
    this.buildingWindowMatrices = [];
    this.buildingSillMatrices = [];
    this.floorPlatforms = [];
    this.elevators = [];
    this.flickeringFixtures = [];
    if (!this.interiorCreepLight) {
      this.interiorCreepLight = new THREE.PointLight('#7ee8c4', 0, 18, 1.8);
      this.interiorCreepLight.castShadow = false;
      this.scene.add(this.interiorCreepLight);
    }
    for (const lm of LANDMARKS) {
      this.buildLandmark(lm);
    }

    // Batched 3D Architectural Windows across all city buildings (only 3 draw calls total for smooth FPS!)
    if (this.buildingWindowMatrices.length > 0) {
      const winCount = this.buildingWindowMatrices.length;
      const winFrameGeo = new THREE.BoxGeometry(1.72, 1.88, 0.16);
      const winFrameMat = new THREE.MeshStandardMaterial({
        color: '#25303d',
        roughness: 0.42,
        metalness: 0.48,
      });
      const winFrames = new THREE.InstancedMesh(winFrameGeo, winFrameMat, winCount);

      const winGlassGeo = new THREE.BoxGeometry(1.48, 1.62, 0.2);
      const winGlassMat = new THREE.MeshStandardMaterial({
        color: '#7ec4ea',
        emissive: new THREE.Color('#1d4f73'),
        emissiveIntensity: 0.28,
        roughness: 0.14,
        metalness: 0.58,
      });
      const winGlass = new THREE.InstancedMesh(winGlassGeo, winGlassMat, winCount);

      const winSillGeo = new THREE.BoxGeometry(1.94, 0.18, 0.34);
      const winSillMat = new THREE.MeshStandardMaterial({
        color: '#cfd8e3',
        roughness: 0.72,
        metalness: 0.06,
      });
      const winSills = new THREE.InstancedMesh(winSillGeo, winSillMat, winCount);

      for (let i = 0; i < winCount; i++) {
        winFrames.setMatrixAt(i, this.buildingWindowMatrices[i]);
        winGlass.setMatrixAt(i, this.buildingWindowMatrices[i]);
        winSills.setMatrixAt(i, this.buildingSillMatrices[i]);
      }
      winFrames.computeBoundingSphere();
      winGlass.computeBoundingSphere();
      winSills.computeBoundingSphere();
      this.scene.add(winFrames, winGlass, winSills);
      this.buildingWindowMatrices = [];
      this.buildingSillMatrices = [];
    }

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const castFoliageShadows = !this.isSoftwareGl && !this.isMobileDevice;

    // 1. Multi-Branch Instanced Deciduous Trees (root-flared bark trunks + sunlit vertex-AO leaf canopies)
    const treeCount = this.isMobileDevice ? 78 : 105;
    const { trunkGeo, foliageGeo } = createRealisticTreeGeometries();
    const barkMat = new THREE.MeshStandardMaterial({
      map: this.textures.bark,
      normalMap: this.textures.barkNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.92,
      metalness: 0.01,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeCount);
    const crowns = new THREE.InstancedMesh(
      foliageGeo,
      new THREE.MeshStandardMaterial({
        map: this.textures.foliageLeaf,
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.02,
      }),
      treeCount
    );
    trunks.castShadow = castFoliageShadows;
    crowns.castShadow = castFoliageShadows;
    crowns.receiveShadow = true;

    let placed = 0;
    for (let attempt = 0; attempt < 550 && placed < treeCount; attempt++) {
      const tx = (Math.random() - 0.5) * 320;
      const tz = (Math.random() - 0.5) * 320;
      if (this.isPointOnRoadOrBuilding(tx, tz, 4.8)) continue;
      const s = 0.85 + Math.random() * 0.45;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.05);
      dummy.scale.set(s, s * (0.92 + Math.random() * 0.28), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      // Sunlit vibrant natural deciduous greens with occasional warm sunlit olive/autumn gold
      const isWarm = Math.random() < 0.14;
      if (isWarm) {
        tint.setHSL(0.14 + Math.random() * 0.06, 0.45, 0.56 + Math.random() * 0.12);
      } else {
        tint.setHSL(0.26 + (Math.random() - 0.5) * 0.06, 0.36 + Math.random() * 0.12, 0.54 + Math.random() * 0.16);
      }
      crowns.setColorAt(placed, tint);
      // Solid tree trunk collider so players & vehicles obey physics
      const trRad = 0.52 * s;
      this.colliders.push({
        minX: tx - trRad,
        maxX: tx + trRad,
        minZ: tz - trRad,
        maxZ: tz + trRad,
        minY: 0,
        maxY: 6.5,
      });
      placed++;
    }
    trunks.count = placed;
    crowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.scene.add(trunks, crowns);

    // 2. Evergreen Conifer Pine Groves framing parks & outer natural woodlands
    const pineCount = this.isMobileDevice ? 64 : 96;
    const { trunkGeo: pineTrunkGeo, foliageGeo: pineFoliageGeo } = createPineTreeGeometries();
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, barkMat, pineCount);
    const pineCrowns = new THREE.InstancedMesh(
      pineFoliageGeo,
      new THREE.MeshStandardMaterial({
        map: this.textures.foliageLeaf,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.01,
      }),
      pineCount
    );
    pineCrowns.castShadow = castFoliageShadows;
    pineCrowns.receiveShadow = true;

    let pinePlaced = 0;
    for (let attempt = 0; attempt < 520 && pinePlaced < pineCount; attempt++) {
      // Favor outer natural belt and green park corners
      const onRim = attempt % 3 !== 0;
      let px: number;
      let pz: number;
      if (onRim) {
        const a = Math.random() * Math.PI * 2;
        const r = 128 + Math.random() * 58;
        px = Math.cos(a) * r;
        pz = Math.sin(a) * r;
      } else {
        px = (Math.random() - 0.5) * 290;
        pz = (Math.random() - 0.5) * 290;
      }
      if (this.isPointOnRoadOrBuilding(px, pz, 4.6)) continue;
      const s = 0.85 + Math.random() * 0.52;
      dummy.position.set(px, 0, pz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.04);
      dummy.scale.set(s, s * (0.95 + Math.random() * 0.3), s);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(pinePlaced, dummy.matrix);
      pineCrowns.setMatrixAt(pinePlaced, dummy.matrix);
      tint.setHSL(0.34 + (Math.random() - 0.5) * 0.04, 0.34, 0.48 + Math.random() * 0.14);
      pineCrowns.setColorAt(pinePlaced, tint);
      const pRad = 0.48 * s;
      this.colliders.push({
        minX: px - pRad,
        maxX: px + pRad,
        minZ: pz - pRad,
        maxZ: pz + pRad,
        minY: 0,
        maxY: 7.0,
      });
      pinePlaced++;
    }
    pineTrunks.count = pinePlaced;
    pineCrowns.count = pinePlaced;
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineCrowns.instanceMatrix.needsUpdate = true;
    if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
    pineTrunks.computeBoundingSphere();
    pineCrowns.computeBoundingSphere();
    this.scene.add(pineTrunks, pineCrowns);

    // 3. Organic Leafy Shrubs & Hedges (fast MeshLambertMaterial, 1 draw call)
    const bushCount = this.isMobileDevice ? 95 : 145;
    const bushGeo = createNaturalBushGeometry();
    const bushes = new THREE.InstancedMesh(
      bushGeo,
      new THREE.MeshLambertMaterial({
        map: this.textures.foliageLeaf,
        vertexColors: true,
      }),
      bushCount
    );
    bushes.receiveShadow = true;
    let bushPlaced = 0;
    for (let attempt = 0; attempt < 600 && bushPlaced < bushCount; attempt++) {
      const bx = (Math.random() - 0.5) * 300;
      const bz = (Math.random() - 0.5) * 300;
      if (this.isPointOnRoadOrBuilding(bx, bz, 2.2)) continue;
      const sx = 0.72 + Math.random() * 0.72;
      const sy = 0.65 + Math.random() * 0.55;
      dummy.position.set(bx, 0, bz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx * (0.85 + Math.random() * 0.3));
      dummy.updateMatrix();
      bushes.setMatrixAt(bushPlaced, dummy.matrix);
      tint.setHSL(0.27 + (Math.random() - 0.5) * 0.05, 0.38, 0.56 + Math.random() * 0.16);
      bushes.setColorAt(bushPlaced, tint);
      bushPlaced++;
    }
    bushes.count = bushPlaced;
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.computeBoundingSphere();
    this.scene.add(bushes);

    // 4. Weathered Mossy Granite Boulders & Natural Rock Outcrops (1 draw call)
    const rockCount = this.isMobileDevice ? 48 : 74;
    const rockGeo = createNaturalRockGeometry();
    const rocks = new THREE.InstancedMesh(
      rockGeo,
      new THREE.MeshStandardMaterial({
        map: this.textures.rock,
        normalMap: this.textures.rockNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.9,
        metalness: 0.03,
      }),
      rockCount
    );
    rocks.receiveShadow = true;
    let rockPlaced = 0;
    for (let attempt = 0; attempt < 420 && rockPlaced < rockCount; attempt++) {
      const rx = (Math.random() - 0.5) * 310;
      const rz = (Math.random() - 0.5) * 310;
      if (this.isPointOnRoadOrBuilding(rx, rz, 2.6)) continue;
      const s = 0.55 + Math.random() * 0.95;
      dummy.position.set(rx, -0.05, rz);
      dummy.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.2);
      dummy.scale.set(s * (0.9 + Math.random() * 0.5), s * (0.55 + Math.random() * 0.45), s * (0.85 + Math.random() * 0.45));
      dummy.updateMatrix();
      rocks.setMatrixAt(rockPlaced, dummy.matrix);
      tint.setHSL(0.14 + Math.random() * 0.08, 0.08, 0.72 + Math.random() * 0.18);
      rocks.setColorAt(rockPlaced, tint);
      const rRad = 0.72 * s;
      this.colliders.push({
        minX: rx - rRad,
        maxX: rx + rRad,
        minZ: rz - rRad,
        maxZ: rz + rRad,
        minY: 0,
        maxY: Math.max(0.95, s * 1.15),
      });
      rockPlaced++;
    }
    rocks.count = rockPlaced;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);

    // 5. Swaying Sunlit Wild Meadow Grass Tufts (1 draw call + GPU vertex wind sway!)
    const grassCount = this.isMobileDevice ? 220 : 380;
    const grassGeo = createWildGrassGeometry();
    const grassMat = new THREE.MeshLambertMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
    });
    const windUniform = this.grassWindUniform;
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sway = sin(uWindTime * 2.1 + instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.25) * 0.12 * position.y;
        transformed.x += sway;
        transformed.z += sway * 0.45;`
      );
    };
    const grassTufts = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    let grassPlaced = 0;
    for (let attempt = 0; attempt < 1100 && grassPlaced < grassCount; attempt++) {
      const gx = (Math.random() - 0.5) * 260;
      const gz = (Math.random() - 0.5) * 260;
      if (this.isPointOnRoadOrBuilding(gx, gz, 1.4)) continue;
      const gs = 0.8 + Math.random() * 0.75;
      dummy.position.set(gx, 0, gz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(gs, gs * (0.85 + Math.random() * 0.45), gs);
      dummy.updateMatrix();
      grassTufts.setMatrixAt(grassPlaced, dummy.matrix);
      tint.setHSL(0.24 + (Math.random() - 0.5) * 0.06, 0.44 + Math.random() * 0.12, 0.36 + Math.random() * 0.14);
      grassTufts.setColorAt(grassPlaced, tint);
      grassPlaced++;
    }
    grassTufts.count = grassPlaced;
    grassTufts.instanceMatrix.needsUpdate = true;
    if (grassTufts.instanceColor) grassTufts.instanceColor.needsUpdate = true;
    grassTufts.computeBoundingSphere();
    this.scene.add(grassTufts);

    // Instanced Concrete Quarantine Jersey Barriers & Street Debris along avenues
    const barrierShape = new THREE.Shape();
    barrierShape.moveTo(-0.34, 0);
    barrierShape.lineTo(0.34, 0);
    barrierShape.lineTo(0.24, 0.28);
    barrierShape.lineTo(0.14, 0.92);
    barrierShape.lineTo(-0.14, 0.92);
    barrierShape.lineTo(-0.24, 0.28);
    barrierShape.closePath();
    const barrierGeo = new THREE.ExtrudeGeometry(barrierShape, { depth: 2.4, bevelEnabled: false });
    barrierGeo.translate(0, 0, -1.2);
    const barrierMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazardBarrier,
      normalMap: this.textures.terrainNormal,
      roughness: 0.88,
    });
    const barrierCoords: [number, number, number][] = [
      [-31, 18, 0.12], [-31, -46, -0.08], [-17, -5, 0.2], [-17, 58, -0.15],
      [25, -40, 0.18], [39, 12, -0.1], [39, 68, 0.25], [-74, -28, 1.5],
      [74, -64, 1.4], [12, -11, 1.6], [-48, 43, 1.48], [62, 43, 1.62],
      [88, -68, 0.25], [92, -71, -0.18], [-44, 41, 0.12], [-37, 32, -0.22],
    ];
    const barriers = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierCoords.length);
    barriers.castShadow = !this.isSoftwareGl;
    barriers.receiveShadow = true;
    barrierCoords.forEach(([bx, bz, rot], idx) => {
      dummy.position.set(bx, 0, bz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barriers.setMatrixAt(idx, dummy.matrix);
      const cA = Math.abs(Math.cos(rot));
      const sA = Math.abs(Math.sin(rot));
      const halfX = 0.36 * cA + 1.22 * sA;
      const halfZ = 0.36 * sA + 1.22 * cA;
      this.colliders.push({
        minX: bx - halfX,
        maxX: bx + halfX,
        minZ: bz - halfZ,
        maxZ: bz + halfZ,
        minY: 0,
        maxY: 1.05,
      });
    });
    barriers.computeBoundingSphere();
    this.scene.add(barriers);

    // Abandoned Weathered City Transit Buses (matching visual reference boulevard flank!)
    const busCoords: [number, number, number][] = [
      [-32, 42, 0.24],
      [70, -68, -0.32],
      [24, 18, 1.48],
    ];
    for (const [bx, bz, brot] of busCoords) {
      const bus = createAbandonedBusModel();
      bus.position.set(bx, 0, bz);
      bus.rotation.y = brot;
      this.scene.add(bus);
      this.colliders.push({
        minX: bx - 2.4,
        maxX: bx + 2.4,
        minZ: bz - 5.2,
        maxZ: bz + 5.2,
        maxY: 3.4,
      });
    }

    // Rusted Abandoned Wrecked Sedans scattered along streets & hospital perimeter
    const wreckCoords: [number, number, number, string][] = [
      [-41, 31, 0.55, '#6e2822'],
      [88, -63, -0.42, '#6b2520'],
      [-17, 24, 0.18, '#3b4248'],
      [39, -24, -0.28, '#5a3a26'],
      [62, -79, 1.32, '#4a2a24'],
      [-76, 12, 0.38, '#2f3a40'],
      [18, 42, 1.72, '#6d2a22'],
      [-28, -56, -0.14, '#3f453e'],
    ];
    for (const [wx, wz, wrot, wcol] of wreckCoords) {
      const wreck = createRustedWreckCarModel(wcol);
      wreck.position.set(wx, 0, wz);
      wreck.rotation.y = wrot;
      this.scene.add(wreck);
      this.colliders.push({
        minX: wx - 1.5,
        maxX: wx + 1.5,
        minZ: wz - 2.3,
        maxZ: wz + 2.3,
        maxY: 1.5,
      });
    }

    // Realistic Curved Gooseneck Streetlamps along main roads
    const lampCoords: [number, number, number][] = [];
    for (let z = -128; z <= 128; z += 32) {
      lampCoords.push([-32, z, Math.PI / 2], [-16, z, -Math.PI / 2], [24, z, Math.PI / 2], [40, z, -Math.PI / 2]);
    }
    const poleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 5.6, 0),
      new THREE.Vector3(0, 6.45, 0.45),
      new THREE.Vector3(0, 6.55, 1.55),
    ]);
    const poleGeo = new THREE.TubeGeometry(poleCurve, 12, 0.11, 7, false);
    const bulbGeo = new THREE.CapsuleGeometry(0.12, 0.42, 4, 8);
    bulbGeo.rotateX(Math.PI / 2);
    bulbGeo.translate(0, 6.46, 1.65);

    const poles = new THREE.InstancedMesh(
      poleGeo,
      new THREE.MeshStandardMaterial({ color: '#262b32', roughness: 0.42, metalness: 0.74 }),
      lampCoords.length
    );
    const bulbs = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, lampCoords.length);

    lampCoords.forEach(([lx, lz, rotY], idx) => {
      dummy.position.set(lx, 0, lz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    poles.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    this.scene.add(poles, bulbs);

    // Build East-West Double-Track City Railway Corridor, Crossings & Detailed 3D Trains
    this.buildRailwayCorridor();
  }

  private buildRailwayCorridor() {
    const railGroup = new THREE.Group();
    const ballastMat = new THREE.MeshStandardMaterial({
      color: '#5c5852',
      normalMap: this.textures.terrainNormal,
      roughness: 0.95,
      metalness: 0.02,
    });
    const steelRailMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.34,
      metalness: 0.82,
    });
    const tieMat = new THREE.MeshStandardMaterial({
      color: '#3e2d20',
      roughness: 0.9,
      metalness: 0.04,
    });

    // Gravel railway ballast bed running east-west south of 108 Ave (z = 135..147)
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(340, 0.14, 12.5), ballastMat);
    ballast.position.set(0, 0.05, 141);
    ballast.receiveShadow = true;
    railGroup.add(ballast);

    const trackZs = [138, 144];
    // Continuous polished steel rails (4 bars total, super lightweight)
    for (const tz of trackZs) {
      for (const offset of [-0.74, 0.74]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(340, 0.14, 0.1), steelRailMat);
        rail.position.set(0, 0.2, tz + offset);
        railGroup.add(rail);
      }
    }

    // Instanced creosote wooden sleeper ties across both tracks (1 single draw call!)
    const tieStep = 1.45;
    const tiesPerTrack = Math.floor(332 / tieStep);
    const tieGeo = new THREE.BoxGeometry(0.24, 0.12, 2.35);
    const ties = new THREE.InstancedMesh(tieGeo, tieMat, tiesPerTrack * trackZs.length);
    const tDummy = new THREE.Object3D();
    let tIdx = 0;
    for (const tz of trackZs) {
      for (let i = 0; i < tiesPerTrack; i++) {
        tDummy.position.set(-166 + i * tieStep, 0.13, tz);
        tDummy.updateMatrix();
        ties.setMatrixAt(tIdx++, tDummy.matrix);
      }
    }
    ties.count = tIdx;
    ties.computeBoundingSphere();
    railGroup.add(ties);

    // Railway Grade Crossing Warning Posts at each North-South Avenue
    const postMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5, metalness: 0.35 });
    const redGlowMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: new THREE.Color('#dc2626'),
      emissiveIntensity: 1.4,
    });
    for (const roadX of [-82, -24, 32, 82]) {
      for (const [ox, oz] of [[-7.2, 134.2], [7.2, 147.8]]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 4.2, 8), postMat);
        pole.position.set(roadX + ox, 2.1, oz);
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.08), postMat);
        cross1.position.set(roadX + ox, 3.45, oz);
        cross1.rotation.z = 0.55;
        const cross2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.08), postMat);
        cross2.position.set(roadX + ox, 3.45, oz);
        cross2.rotation.z = -0.55;
        const lampL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.14, 8), redGlowMat);
        lampL.rotation.x = Math.PI / 2;
        lampL.position.set(roadX + ox - 0.36, 2.7, oz);
        const lampR = lampL.clone();
        lampR.position.x = roadX + ox + 0.36;
        railGroup.add(pole, cross1, cross2, lampL, lampR);
      }
    }

    // Spawn Detailed 3D Passenger Trains at Union Central Station, Westside Station & East Yard (clear of roads!)
    const trainConfigs: { x: number; z: number; rotY: number; coaches: number; accent: string }[] = [
      { x: 16, z: 138, rotY: 0, coaches: 1, accent: '#d97706' }, // Union Central Express (X: -7.2..24.1)
      { x: -114, z: 144, rotY: Math.PI, coaches: 1, accent: '#2563eb' }, // Westside Metro Commuter (X: -122.1..-90.8)
      { x: 68, z: 144, rotY: 0, coaches: 1, accent: '#16a34a' }, // Eastbound Relief Train (X: 44.8..76.1)
    ];
    for (const tc of trainConfigs) {
      const consist = createTrainConsistModel(tc.coaches, tc.accent);
      consist.position.set(tc.x, 0.22, tc.z);
      consist.rotation.y = tc.rotY;
      railGroup.add(consist);

      const tailExtent = 7.6 + tc.coaches * 16.05;
      const noseExtent = 8.1;
      const minX = tc.rotY === 0 ? tc.x - tailExtent : tc.x - noseExtent;
      const maxX = tc.rotY === 0 ? tc.x + noseExtent : tc.x + tailExtent;
      this.colliders.push({
        minX,
        maxX,
        minZ: tc.z - 1.65,
        maxZ: tc.z + 1.65,
        minY: 0,
        maxY: 4.35,
      });
    }

    this.scene.add(railGroup);
  }

  private registerBuildingWindows(lm: (typeof LANDMARKS)[number], skipFrontDoorW: number) {
    const winDummy = new THREE.Object3D();
    const sillDummy = new THREE.Object3D();
    const floorStep = 3.5;
    const minY = 2.6;
    const maxY = lm.height - 1.65;
    if (maxY < minY) return;

    const pushWindow = (wx: number, wy: number, wz: number, rotY: number) => {
      winDummy.position.set(wx, wy, wz);
      winDummy.rotation.set(0, rotY, 0);
      winDummy.scale.set(1, 1, 1);
      winDummy.updateMatrix();
      this.buildingWindowMatrices.push(winDummy.matrix.clone());

      sillDummy.position.set(wx, wy - 0.96, wz);
      sillDummy.rotation.set(0, rotY, 0);
      sillDummy.scale.set(1, 1, 1);
      sillDummy.updateMatrix();
      this.buildingSillMatrices.push(sillDummy.matrix.clone());
    };

    const maxFloors = this.isMobileDevice ? 4 : 6;
    let floorCount = 0;
    for (let y = minY; y <= maxY && floorCount < maxFloors; y += floorStep, floorCount++) {
      // Front (+Z) & Back (-Z) walls
      const xSpan = lm.width - 3.6;
      if (xSpan >= 1.2) {
        const colsX = Math.max(1, Math.min(5, Math.floor(xSpan / 3.4) + 1));
        for (let c = 0; c < colsX; c++) {
          const frac = colsX === 1 ? 0 : c / (colsX - 1) - 0.5;
          const lx = frac * xSpan;
          // Front wall (+Z): skip ground-floor entrance doorway & signboard zone
          const blockedFront =
            skipFrontDoorW > 0 && y < 4.9 && Math.abs(lx) < skipFrontDoorW / 2 + 1.35;
          if (!blockedFront) {
            pushWindow(lm.x + lx, y, lm.z + lm.depth / 2 + 0.04, 0);
          }
          // Back wall (-Z)
          pushWindow(lm.x + lx, y, lm.z - lm.depth / 2 - 0.04, Math.PI);
        }
      }

      // Left (-X) & Right (+X) walls
      const zSpan = lm.depth - 3.6;
      if (zSpan >= 1.2) {
        const colsZ = Math.max(1, Math.min(5, Math.floor(zSpan / 3.6) + 1));
        for (let c = 0; c < colsZ; c++) {
          const frac = colsZ === 1 ? 0 : c / (colsZ - 1) - 0.5;
          const lz = frac * zSpan;
          pushWindow(lm.x - lm.width / 2 - 0.04, y, lm.z + lz, -Math.PI / 2);
          pushWindow(lm.x + lm.width / 2 + 0.04, y, lm.z + lz, Math.PI / 2);
        }
      }
    }
  }

  private buildLandmark(lm: (typeof LANDMARKS)[number]) {
    const group = new THREE.Group();
    group.position.set(lm.x, 0, lm.z);

    let facadeTex = this.textures.facadeConcrete;
    let facadeNormal = this.textures.facadeConcreteNormal;
    let facadeRoughness: THREE.Texture | null = this.textures.facadeConcreteRoughness;
    if (lm.kind === 'hospital' || lm.kind === 'clinic') {
      facadeTex = this.textures.facadeHospital;
      facadeNormal = this.textures.facadeHospitalNormal;
      facadeRoughness = null;
    } else if (lm.kind === 'house' || lm.kind === 'apartment' || lm.kind === 'restaurant') {
      facadeTex = this.textures.facadeBrick;
      facadeNormal = this.textures.facadeBrickNormal;
      facadeRoughness = null;
    } else if (lm.kind === 'warehouse' || lm.kind === 'garage' || lm.kind === 'shelter') {
      facadeTex = this.textures.metalCorrugated;
      facadeNormal = this.textures.metalCorrugatedNormal;
      facadeRoughness = null;
    }

    // Brighten facade tint toward clean sunlit daylight tones so architectural detail reads crisply
    const crispWallColor = new THREE.Color(lm.color).lerp(new THREE.Color('#f4f7fb'), 0.42);
    const wallMat = new THREE.MeshStandardMaterial({
      color: crispWallColor,
      map: facadeTex,
      normalMap: facadeNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: facadeRoughness,
      roughness: 0.72,
      metalness: lm.kind === 'warehouse' || lm.kind === 'lab' ? 0.32 : 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: lm.accentColor,
      normalMap: this.textures.terrainNormal,
      roughness: 0.46,
      metalness: 0.28,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: '#8f9aa7',
      normalMap: this.textures.terrainNormal,
      roughness: 0.8,
      metalness: 0.06,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#2b3542',
      roughness: 0.44,
      metalness: 0.55,
    });
    const glassTransomMat = new THREE.MeshStandardMaterial({
      color: '#8fd0f2',
      emissive: new THREE.Color('#235d85'),
      emissiveIntensity: 0.3,
      roughness: 0.14,
      metalness: 0.55,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#6b7582',
      normalMap: this.textures.terrainNormal,
      roughness: 0.82,
    });

    if (lm.kind === 'shelter') {
      // === OUTPOST HAVEN FORTIFIED SURVIVAL SHELTER (Walkable 4-Room Bunkhouse + Water Tower + Mission Carport) ===
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 2, 0.16, lm.depth + 2),
        floorMat
      );
      pad.position.y = 0.08;
      pad.receiveShadow = true;
      group.add(pad);

      // 1. WALKABLE 4-ROOM SURVIVAL SHELTER HOUSE (North side of compound: local x -8..+8, z -10.2..-1.2)
      const hW = 16.0;
      const hD = 9.0;
      const hH = 4.35;
      const hCx = 0;
      const hCz = -5.7;
      const wt = 0.42;
      const doorW = 3.0;

      const interiorFloor = new THREE.Mesh(
        new THREE.BoxGeometry(hW - 0.2, 0.14, hD - 0.2),
        new THREE.MeshStandardMaterial({ color: '#5c554c', roughness: 0.85 })
      );
      interiorFloor.position.set(hCx, 0.18, hCz);
      interiorFloor.receiveShadow = true;
      group.add(interiorFloor);

      // Shelter House Roof + Rooftop Solar Panels + Water Heater Vent
      const houseRoof = new THREE.Mesh(new THREE.BoxGeometry(hW + 1.0, 0.36, hD + 1.0), trimMat);
      houseRoof.position.set(hCx, hH + 0.18, hCz);
      houseRoof.castShadow = true;
      houseRoof.receiveShadow = true;
      group.add(houseRoof);

      const solarMat = new THREE.MeshStandardMaterial({
        color: '#1e3a5f',
        roughness: 0.22,
        metalness: 0.65,
      });
      [-4.2, 0, 4.2].forEach((sx) => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 2.1), solarMat);
        panel.position.set(sx, hH + 0.56, hCz - 1.2);
        panel.rotation.x = 0.24;
        group.add(panel);
      });

      // Outer Walls of Shelter House (North back, West, East, Split South front doorway)
      const bWall = new THREE.Mesh(new THREE.BoxGeometry(hW, hH, wt), wallMat);
      bWall.position.set(hCx, hH / 2, hCz - hD / 2 + wt / 2);
      bWall.castShadow = true;
      bWall.receiveShadow = true;
      const lWall = new THREE.Mesh(new THREE.BoxGeometry(wt, hH, hD), wallMat);
      lWall.position.set(hCx - hW / 2 + wt / 2, hH / 2, hCz);
      lWall.castShadow = true;
      lWall.receiveShadow = true;
      const rWall = new THREE.Mesh(new THREE.BoxGeometry(wt, hH, hD), wallMat);
      rWall.position.set(hCx + hW / 2 - wt / 2, hH / 2, hCz);
      rWall.castShadow = true;
      rWall.receiveShadow = true;

      const frontSegW = (hW - doorW) / 2;
      const fWallL = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, hH, wt), wallMat);
      fWallL.position.set(hCx - hW / 2 + frontSegW / 2, hH / 2, hCz + hD / 2 - wt / 2);
      const fWallR = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, hH, wt), wallMat);
      fWallR.position.set(hCx + hW / 2 - frontSegW / 2, hH / 2, hCz + hD / 2 - wt / 2);
      const fLintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, 1.15, wt), wallMat);
      fLintel.position.set(hCx, hH - 0.57, hCz + hD / 2 - wt / 2);
      group.add(bWall, lWall, rWall, fWallL, fWallR, fLintel);

      // Front Porch Canopy, Windows & Outpost Haven Signboard
      const porchCanopy = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.22, 1.85), darkSteelMat);
      porchCanopy.position.set(0, 3.3, hCz + hD / 2 + 0.9);
      group.add(porchCanopy);
      [-2.35, 2.35].forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.3, 0.16), darkSteelMat);
        post.position.set(px, 1.65, hCz + hD / 2 + 1.65);
        group.add(post);
      });
      [-4.6, 4.6].forEach((wx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, 0.16), glassTransomMat);
        win.position.set(wx, 2.25, hCz + hD / 2 + 0.02);
        group.add(win);
      });
      const shelterSignTex = getOrCreateBuildingSignTexture(lm.name + ' SHELTER', lm.accentColor);
      const shelterSign = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 1.05, 0.16),
        new THREE.MeshStandardMaterial({ map: shelterSignTex, roughness: 0.42, metalness: 0.15 })
      );
      shelterSign.position.set(0, 3.95, hCz + hD / 2 + 0.12);
      group.add(shelterSign);

      // Interior Partition Walls dividing 4 real Survival Rooms (with wide walkable interior doorways!):
      // West Half: Bunk Quarters (front-left) & Medical Triage Room (back-left)
      // East Half: Armory & Radio Command (front-right) & Pantry / Rations Room (back-right)
      const partMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.82 });
      // Center Spine Wall (split leaving wide central hall gap z = -4.2..-1.6)
      const midDivider = new THREE.Mesh(new THREE.BoxGeometry(0.28, hH - 0.2, 4.4), partMat);
      midDivider.position.set(0, (hH - 0.2) / 2, hCz - 2.1);
      // West Room Divider (separating Bunk Quarters & Medical Room, doorway near center)
      const westDiv = new THREE.Mesh(new THREE.BoxGeometry(5.2, hH - 0.2, 0.28), partMat);
      westDiv.position.set(-5.2, (hH - 0.2) / 2, hCz - 0.2);
      // East Room Divider (separating Armory & Pantry, doorway near center)
      const eastDiv = new THREE.Mesh(new THREE.BoxGeometry(5.2, hH - 0.2, 0.28), partMat);
      eastDiv.position.set(5.2, (hH - 0.2) / 2, hCz - 0.2);
      group.add(midDivider, westDiv, eastDiv);

      // Warm Interior Ceiling Strip Lamps inside all 4 rooms
      const warmLampMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
      [[-4.2, hCz - 2.3], [-4.2, hCz + 2.1], [4.2, hCz - 2.3], [4.2, hCz + 2.1]].forEach(([lx, lz]) => {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.3), warmLampMat);
        lamp.position.set(lx, hH - 0.18, lz);
        group.add(lamp);
      });

      // Room 1 (Front-Left): Survivor Bunk Beds & Footlockers
      const woodMat = new THREE.MeshStandardMaterial({ color: '#785032', roughness: 0.84 });
      const blanketMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.88 });
      const bunkBed = new THREE.Group();
      for (const by of [0.52, 1.68]) {
        const mattr = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 1.05), blanketMat);
        mattr.position.y = by;
        bunkBed.add(mattr);
      }
      [[-1.0, -0.48], [1.0, -0.48], [-1.0, 0.48], [1.0, 0.48]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), darkSteelMat);
        post.position.set(px, 1.15, pz);
        bunkBed.add(post);
      });
      bunkBed.position.set(-6.1, 0.18, hCz + 2.35);
      group.add(bunkBed);

      // Room 2 (Back-Left): Medical Triage Cot & Red-Cross Medicine Cabinet
      const medCot = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.62, 1.0), new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.82 }));
      medCot.position.set(-6.0, 0.52, hCz - 2.6);
      const medCab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.9, 0.55), new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45 }));
      medCab.position.set(-2.4, 1.12, hCz - 3.9);
      const medCrossMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
      const mcH = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.58), medCrossMat);
      mcH.position.set(-2.4, 1.48, hCz - 3.88);
      const mcV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.58), medCrossMat);
      mcV.position.set(-2.4, 1.48, hCz - 3.88);
      group.add(medCot, medCab, mcH, mcV);

      // Room 3 (Front-Right): Tactical Armory Gun Rack & Mission Radio Table
      const mapTable = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.88, 1.25), woodMat);
      mapTable.position.set(5.4, 0.62, hCz + 2.25);
      const radioBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.4), darkSteelMat);
      radioBox.position.set(5.8, 1.25, hCz + 2.25);
      const radioLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.42), new THREE.MeshBasicMaterial({ color: '#22c55e' }));
      radioLed.position.set(5.8, 1.28, hCz + 2.25);
      const gunRack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.0, 2.2), darkSteelMat);
      gunRack.position.set(7.2, 1.18, hCz + 2.2);
      group.add(mapTable, radioBox, radioLed, gunRack);

      // Room 4 (Back-Right): Food Pantry Shelving & Water Jugs
      const pantryShelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.72), darkSteelMat);
      pantryShelf.position.set(4.5, 1.22, hCz - 3.85);
      const jugMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.25, metalness: 0.15 });
      [3.4, 4.1, 4.8, 5.5].forEach((jx) => {
        const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.48, 8), jugMat);
        jug.position.set(jx, 0.82, hCz - 3.8);
        const can = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.36), new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.7 }));
        can.position.set(jx, 1.56, hCz - 3.8);
        group.add(jug, can);
      });
      group.add(pantryShelf);

      // Solid Physics Colliders for the 4-Room Shelter House Walls & Partitions (leaving doorways wide open!)
      this.colliders.push(
        // Back wall (-Z)
        { minX: lm.x - hW / 2, maxX: lm.x + hW / 2, minZ: lm.z + hCz - hD / 2, maxZ: lm.z + hCz - hD / 2 + wt + 0.15, minY: 0, maxY: hH + 0.4 },
        // West wall (-X)
        { minX: lm.x - hW / 2, maxX: lm.x - hW / 2 + wt + 0.15, minZ: lm.z + hCz - hD / 2, maxZ: lm.z + hCz + hD / 2, minY: 0, maxY: hH + 0.4 },
        // East wall (+X)
        { minX: lm.x + hW / 2 - wt - 0.15, maxX: lm.x + hW / 2, minZ: lm.z + hCz - hD / 2, maxZ: lm.z + hCz + hD / 2, minY: 0, maxY: hH + 0.4 },
        // Front wall left & right of 3.0m center door
        { minX: lm.x - hW / 2, maxX: lm.x - doorW / 2, minZ: lm.z + hCz + hD / 2 - wt - 0.15, maxZ: lm.z + hCz + hD / 2, minY: 0, maxY: hH + 0.4 },
        { minX: lm.x + doorW / 2, maxX: lm.x + hW / 2, minZ: lm.z + hCz + hD / 2 - wt - 0.15, maxZ: lm.z + hCz + hD / 2, minY: 0, maxY: hH + 0.4 },
        // Interior room dividers (with wide walkable hall openings!)
        { minX: lm.x - 0.22, maxX: lm.x + 0.22, minZ: lm.z + hCz - 4.3, maxZ: lm.z + hCz + 0.1, minY: 0, maxY: hH },
        { minX: lm.x - 7.8, maxX: lm.x - 2.6, minZ: lm.z + hCz - 0.4, maxZ: lm.z + hCz, minY: 0, maxY: hH },
        { minX: lm.x + 2.6, maxX: lm.x + 7.8, minZ: lm.z + hCz - 0.4, maxZ: lm.z + hCz, minY: 0, maxY: hH }
      );

      // 2. SURVIVAL WATER STORAGE STATION (Elevated Steel Water Tower + Twin Blue Cistern Tanks + Filtration Tap)
      // Positioned in SW Courtyard (local x = -8.4, z = +5.8 -> world x = -68.4, z = 65.8)
      const waterGroup = new THREE.Group();
      waterGroup.position.set(-8.4, 0, 5.8);
      const tankMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.36, metalness: 0.22 });
      const pipeMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.42, metalness: 0.72 });

      // Elevated Steel Tank Tower
      for (const [lx, lz] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 6), pipeMat);
        leg.position.set(lx, 1.8, lz);
        waterGroup.add(leg);
      }
      const towerPlatform = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.18, 2.5), darkSteelMat);
      towerPlatform.position.y = 3.55;
      const bigTank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.2, 16), tankMat);
      bigTank.position.y = 4.75;
      bigTank.castShadow = true;
      const tankCap = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.55, 16), pipeMat);
      tankCap.position.y = 6.12;
      waterGroup.add(towerPlatform, bigTank, tankCap);

      // Ground-level Reserve Cistern Drum + Glowing Blue Filtration Spigot
      const groundCistern = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 1.95, 14), tankMat);
      groundCistern.position.set(2.3, 1.0, -0.2);
      groundCistern.castShadow = true;
      const waterPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 8), pipeMat);
      waterPipe.rotation.z = Math.PI / 2;
      waterPipe.position.set(1.15, 1.5, -0.2);
      const tapLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.32, 0.32),
        new THREE.MeshBasicMaterial({ color: '#38bdf8' })
      );
      tapLight.position.set(2.3, 2.15, -0.2);
      waterGroup.add(groundCistern, waterPipe, tapLight);
      group.add(waterGroup);

      this.colliders.push({
        minX: lm.x - 9.8,
        maxX: lm.x - 5.1,
        minZ: lm.z + 4.4,
        maxZ: lm.z + 7.2,
        minY: 0,
        maxY: 6.4,
      });

      // 3. COVERED MISSION VEHICLE CARPORT BAY (East of Outpost Haven at world x = -43, z = 62 -> local x = +17, z = +2)
      const carport = new THREE.Group();
      carport.position.set(17.0, 0, 2.0);
      const bayPad = new THREE.Mesh(
        new THREE.BoxGeometry(9.6, 0.12, 24.5),
        new THREE.MeshStandardMaterial({ color: '#38414d', roughness: 0.85 })
      );
      bayPad.position.y = 0.06;
      bayPad.receiveShadow = true;
      carport.add(bayPad);

      // Painted Yellow Mission Readiness Parking Bay Lines
      const stripeMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
      for (const bz of [-11.0, -3.5, 4.0, 11.5]) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.02, 0.16), stripeMat);
        line.position.set(0, 0.13, bz);
        carport.add(line);
      }

      // Steel Carport Roof Canopy & Corner Support Columns (keep vehicle lanes 100% clear to drive straight out!)
      const portRoof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.24, 24.0), darkSteelMat);
      portRoof.position.set(0, 4.35, 0);
      portRoof.castShadow = true;
      carport.add(portRoof);
      for (const px of [-4.4, 4.4]) {
        for (const pz of [-11.5, 0, 11.5]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.35, 0.24), darkSteelMat);
          post.position.set(px, 2.18, pz);
          carport.add(post);
        }
      }
      // Red Fuel Drums & Tool Cabinet beside the north carport post
      const fuelDrumMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45, metalness: 0.42 });
      [-3.5, -2.6].forEach((fx) => {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 10), fuelDrumMat);
        drum.position.set(fx, 0.56, -11.3);
        carport.add(drum);
      });
      group.add(carport);

      // 4. Courtyard Command Workbench & Warm Beacon Lantern
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.0, 1.2),
        new THREE.MeshStandardMaterial({ color: '#7a5234', roughness: 0.8 })
      );
      bench.position.set(0, 0.55, 1.8);
      group.add(bench);

      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.45, 8),
        new THREE.MeshStandardMaterial({
          color: '#fef08a',
          emissive: new THREE.Color('#f59e0b'),
          emissiveIntensity: 1.8,
        })
      );
      lantern.position.set(0, 1.25, 1.8);
      group.add(lantern);

      this.colliders.push({
        minX: lm.x - 1.2,
        maxX: lm.x + 1.2,
        minZ: lm.z + 1.1,
        maxZ: lm.z + 2.5,
        minY: 0,
        maxY: 1.6,
      });

      this.scene.add(group);
      this.spawnLootAtLandmark(lm, 2);
      return;
    }

    if (lm.enterable) {
      // Hollow enterable 3-wall + split-front-doorway building so players can walk inside & loot rooms!
      const t = 0.55;
      const doorW = Math.min(5.2, lm.width * 0.34);

      // Grounded stepped concrete sidewalk apron / plinth
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 1.5, 0.16, lm.depth + 1.5),
        concreteMat
      );
      apron.position.y = 0.08;
      apron.receiveShadow = true;
      group.add(apron);

      // Interior Floor (dark stained linoleum/tile for creepy buildings, brighter concrete otherwise)
      const isCreepy = Boolean(lm.creepyInterior);
      const interiorFloorMat = isCreepy
        ? new THREE.MeshStandardMaterial({
            color: lm.kind === 'hospital' || lm.kind === 'clinic' ? '#252d2c' : '#26292e',
            normalMap: this.textures.terrainNormal,
            roughness: 0.76,
            metalness: 0.08,
          })
        : floorMat;
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width, 0.14, lm.depth),
        interiorFloorMat
      );
      floor.position.y = 0.14;
      floor.receiveShadow = true;
      group.add(floor);

      // Roof Slab + Accent Fascia Band + Raised Parapet Lip
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 0.55, 0.55, lm.depth + 0.55),
        new THREE.MeshStandardMaterial({ color: '#3b4552', roughness: 0.82 })
      );
      roof.position.y = lm.height + 0.25;
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);

      const fascia = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 0.8, 0.88, lm.depth + 0.8),
        trimMat
      );
      fascia.position.y = lm.height - 0.32;
      group.add(fascia);

      // Rooftop architectural skylight (skip center clutter if building has an accessible rooftop helipad/deck)
      if (!lm.hasElevator) {
        const skylightFrame = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(5.2, lm.width * 0.32), 0.38, Math.min(3.6, lm.depth * 0.24)),
          darkSteelMat
        );
        skylightFrame.position.set(lm.width * 0.12, lm.height + 0.68, lm.depth * 0.1);
        group.add(skylightFrame);

        const skylightGlass = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(4.7, lm.width * 0.29), 0.12, Math.min(3.1, lm.depth * 0.21)),
          glassTransomMat
        );
        skylightGlass.position.set(lm.width * 0.12, lm.height + 0.9, lm.depth * 0.1);
        group.add(skylightGlass);
      }

      // Back wall (-Z)
      const backW = new THREE.Mesh(new THREE.BoxGeometry(lm.width, lm.height, t), wallMat);
      backW.position.set(0, lm.height / 2, -lm.depth / 2 + t / 2);
      backW.castShadow = true;
      backW.receiveShadow = true;
      group.add(backW);

      // Left wall (-X)
      const leftW = new THREE.Mesh(new THREE.BoxGeometry(t, lm.height, lm.depth), wallMat);
      leftW.position.set(-lm.width / 2 + t / 2, lm.height / 2, 0);
      leftW.castShadow = true;
      leftW.receiveShadow = true;
      group.add(leftW);

      // Right wall (+X)
      const rightW = new THREE.Mesh(new THREE.BoxGeometry(t, lm.height, lm.depth), wallMat);
      rightW.position.set(lm.width / 2 - t / 2, lm.height / 2, 0);
      rightW.castShadow = true;
      rightW.receiveShadow = true;
      group.add(rightW);

      // Split Front wall (+Z) with open walk-in entrance
      const sideW = (lm.width - doorW) / 2;
      if (sideW > 0.6) {
        const fl = new THREE.Mesh(new THREE.BoxGeometry(sideW, lm.height, t), wallMat);
        fl.position.set(-lm.width / 2 + sideW / 2, lm.height / 2, lm.depth / 2 - t / 2);
        fl.castShadow = true;
        fl.receiveShadow = true;
        group.add(fl);

        const fr = new THREE.Mesh(new THREE.BoxGeometry(sideW, lm.height, t), wallMat);
        fr.position.set(lm.width / 2 - sideW / 2, lm.height / 2, lm.depth / 2 - t / 2);
        fr.castShadow = true;
        fr.receiveShadow = true;
        group.add(fr);

        // Lintel above door
        const lintelH = Math.max(1.2, lm.height - 3.6);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintelH, t), wallMat);
        lintel.position.set(0, lm.height - lintelH / 2, lm.depth / 2 - t / 2);
        group.add(lintel);

        // Crisp dark-steel doorway surround jambs & glossy sky-glass transom pane
        [-doorW / 2 + 0.08, doorW / 2 - 0.08].forEach((jx) => {
          const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.65, t + 0.16), darkSteelMat);
          jamb.position.set(jx, 1.82, lm.depth / 2 - t / 2 + 0.04);
          group.add(jamb);
        });
        const transomFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.24, 0.54, 0.26), darkSteelMat);
        transomFrame.position.set(0, 3.55, lm.depth / 2 + 0.04);
        group.add(transomFrame);
        const transomGlass = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.28, 0.36, 0.3), glassTransomMat);
        transomGlass.position.set(0, 3.55, lm.depth / 2 + 0.05);
        group.add(transomGlass);
      }

      // Colliders for the 4 solid wall segments (leaving doorway open; maxY stops at roof deck so rooftop is walkable!)
      const wallColMaxY = lm.height + 0.1;
      this.colliders.push(
        { minX: lm.x - lm.width / 2, maxX: lm.x + lm.width / 2, minZ: lm.z - lm.depth / 2, maxZ: lm.z - lm.depth / 2 + t + 0.3, minY: 0, maxY: wallColMaxY },
        { minX: lm.x - lm.width / 2, maxX: lm.x - lm.width / 2 + t + 0.3, minZ: lm.z - lm.depth / 2, maxZ: lm.z + lm.depth / 2, minY: 0, maxY: wallColMaxY },
        { minX: lm.x + lm.width / 2 - t - 0.3, maxX: lm.x + lm.width / 2, minZ: lm.z - lm.depth / 2, maxZ: lm.z + lm.depth / 2, minY: 0, maxY: wallColMaxY }
      );
      if (sideW > 0.6) {
        this.colliders.push(
          { minX: lm.x - lm.width / 2, maxX: lm.x - doorW / 2, minZ: lm.z + lm.depth / 2 - t - 0.3, maxZ: lm.z + lm.depth / 2, minY: 0, maxY: wallColMaxY },
          { minX: lm.x + doorW / 2, maxX: lm.x + lm.width / 2, minZ: lm.z + lm.depth / 2 - t - 0.3, maxZ: lm.z + lm.depth / 2, minY: 0, maxY: wallColMaxY }
        );
      }

      // === EXPANSIVE INTERIOR ROOMS & DETAILED / CREEPY PROPS ===
      const partitionMat = new THREE.MeshStandardMaterial({
        color: isCreepy ? '#323a42' : '#b5c0cc',
        roughness: 0.84,
        normalMap: this.textures.terrainNormal,
      });
      const deskMat = new THREE.MeshStandardMaterial({ color: isCreepy ? '#452e22' : '#6b4735', roughness: 0.78 });
      const metalPropMat = new THREE.MeshStandardMaterial({ color: isCreepy ? '#3f4954' : '#64748b', metalness: 0.45, roughness: 0.45 });
      const glowingScreenMat = new THREE.MeshStandardMaterial({
        color: isCreepy ? '#ef4444' : '#38bdf8',
        emissive: new THREE.Color(isCreepy ? '#991b1b' : '#0284c7'),
        emissiveIntensity: 1.4,
      });

      // 1. Transverse Interior Partition Wall (keep lobby clear on elevator right side!) + Solid Colliders
      const partHeight = Math.min(lm.height * 0.86, 4.4);
      if (lm.width > 6 && lm.depth > 8 && lm.kind !== 'train_station') {
        const pwLen = lm.width * 0.32;
        const partW1 = new THREE.Mesh(new THREE.BoxGeometry(pwLen, partHeight, 0.4), partitionMat);
        partW1.position.set(-lm.width * 0.31, partHeight / 2, -1.5);
        partW1.castShadow = true;
        group.add(partW1);
        this.colliders.push({
          minX: lm.x - lm.width * 0.31 - pwLen / 2,
          maxX: lm.x - lm.width * 0.31 + pwLen / 2,
          minZ: lm.z - 1.75,
          maxZ: lm.z - 1.25,
          minY: 0,
          maxY: partHeight,
        });

        if (!lm.hasElevator) {
          const partW2 = new THREE.Mesh(new THREE.BoxGeometry(pwLen, partHeight, 0.4), partitionMat);
          partW2.position.set(lm.width * 0.31, partHeight / 2, -1.5);
          partW2.castShadow = true;
          group.add(partW2);
          this.colliders.push({
            minX: lm.x + lm.width * 0.31 - pwLen / 2,
            maxX: lm.x + lm.width * 0.31 + pwLen / 2,
            minZ: lm.z - 1.75,
            maxZ: lm.z - 1.25,
            minY: 0,
            maxY: partHeight,
          });
        }
      }

      // 2. Room Props: Desks, Workstations, Lockers, Filing Cabinets & Shelving
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.2), deskMat);
      desk.position.set(-lm.width * 0.14, 0.45, -lm.depth * 0.26);
      desk.castShadow = true;
      group.add(desk);

      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.15), glowingScreenMat);
      monitor.position.set(-lm.width * 0.14, 1.15, -lm.depth * 0.26);
      group.add(monitor);

      // Steel Lockers along left wall
      const lockerL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.4, 1.6), metalPropMat);
      lockerL.position.set(-lm.width * 0.42, 1.2, -lm.depth * 0.34);
      lockerL.castShadow = true;
      group.add(lockerL);
      if (!lm.hasElevator) {
        const lockerR = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.4, 1.6), metalPropMat);
        lockerR.position.set(lm.width * 0.42, 1.2, -lm.depth * 0.34);
        lockerR.castShadow = true;
        group.add(lockerR);
      }

      // Storage Crates / Pallets
      [-lm.width * 0.3, lm.width * 0.28].forEach((cx, idx) => {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 1.1, 1.4),
          new THREE.MeshStandardMaterial({ color: idx === 0 ? '#854322' : '#434b57', roughness: 0.88 })
        );
        crate.position.set(cx, 0.55, lm.depth * 0.24);
        crate.castShadow = true;
        group.add(crate);
      });

      // Ceiling fixture (crooked flickering fluorescent in creepy buildings; steady fixture otherwise)
      const lampY = Math.min(lm.height - 0.35, 4.6);
      if (isCreepy) {
        const baseLampHex =
          lm.kind === 'hospital' || lm.kind === 'clinic' || lm.kind === 'pharmacy'
            ? '#6ee7b7'
            : '#dbeafe';
        [-lm.width * 0.22, lm.width * 0.18].forEach((fx, fi) => {
          const tubeMat = new THREE.MeshBasicMaterial({ color: baseLampHex });
          const tube = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.24), tubeMat);
          tube.position.set(fx, lampY, fi === 0 ? -lm.depth * 0.12 : lm.depth * 0.14);
          tube.rotation.z = fi === 0 ? 0.14 : -0.06; // Hanging crooked wire
          group.add(tube);
          this.flickeringFixtures.push({
            mat: tubeMat,
            baseColor: new THREE.Color(baseLampHex),
            phase: lm.x * 0.17 + fi * 2.3,
            speed: 5.5 + fi * 3.2,
            isRed: false,
          });
        });

        // Dim crimson emergency EXIT wall sconce inside creepy interior
        const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
        const exitSign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.12), redMat);
        exitSign.position.set(0, 3.85, -lm.depth / 2 + 0.72);
        group.add(exitSign);
        this.flickeringFixtures.push({
          mat: redMat,
          baseColor: new THREE.Color('#ef4444'),
          phase: lm.z * 0.13,
          speed: 2.2,
          isRed: true,
        });

        // Creepy crimson grime / blood-splatter floor decals (polygonOffset prevents z-fighting)
        const bloodMat = new THREE.MeshStandardMaterial({
          color: '#4c0a0a',
          roughness: 0.32,
          metalness: 0.12,
          transparent: true,
          opacity: 0.82,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const splatterGeo = new THREE.CircleGeometry(1, 10);
        splatterGeo.rotateX(-Math.PI / 2);
        [
          [-lm.width * 0.18, lm.depth * 0.1, 1.35],
          [lm.width * 0.14, -lm.depth * 0.18, 1.05],
          [-lm.width * 0.05, -lm.depth * 0.02, 0.85],
        ].forEach(([bx, bz, br]) => {
          const stain = new THREE.Mesh(splatterGeo, bloodMat);
          stain.position.set(bx, 0.22, bz);
          stain.scale.set(br, 1, br * 0.76);
          stain.rotation.y = bx * 0.7;
          group.add(stain);
        });

        // Low eerie indoor haze layer hovering above floor
        const hazeMat = new THREE.MeshBasicMaterial({
          color: lm.kind === 'hospital' || lm.kind === 'clinic' ? '#172e2a' : '#181e24',
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        });
        const hazePlane = new THREE.Mesh(
          new THREE.PlaneGeometry(lm.width - 1.4, lm.depth - 1.4),
          hazeMat
        );
        hazePlane.rotation.x = -Math.PI / 2;
        hazePlane.position.y = 0.55;
        group.add(hazePlane);

        // Hospital / Clinic / Pharmacy creepy medical horror props (overturned gurneys, IV stands, biohazard drums)
        if (lm.kind === 'hospital' || lm.kind === 'clinic' || lm.kind === 'pharmacy') {
          const bedFrameMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.55, roughness: 0.45 });
          const sheetMat = new THREE.MeshStandardMaterial({ color: '#cbd5d1', roughness: 0.92 });
          const bioMat = new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.55, metalness: 0.2 });

          [
            [-lm.width * 0.28, lm.depth * 0.12, 0.22, 0.35],
            [-lm.width * 0.12, -lm.depth * 0.08, -0.35, 0],
            [lm.width * 0.12, lm.depth * 0.18, 0.6, 0.52],
          ].forEach(([gx, gz, rotY, tiltZ]) => {
            const gurney = new THREE.Group();
            const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.92), bedFrameMat);
            frame.position.y = 0.75;
            const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.16, 0.84), sheetMat);
            mattress.position.y = 0.9;
            gurney.add(frame, mattress);
            [[-0.9, -0.36], [0.9, -0.36], [-0.9, 0.36], [0.9, 0.36]].forEach(([lx, lz]) => {
              const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 6), bedFrameMat);
              leg.position.set(lx, 0.37, lz);
              gurney.add(leg);
            });
            gurney.position.set(gx, 0.18, gz);
            gurney.rotation.set(0, rotY, tiltZ);
            group.add(gurney);
          });

          // Biohazard hazard barrels
          [[-lm.width * 0.36, -lm.depth * 0.18], [lm.width * 0.06, -lm.depth * 0.34]].forEach(([dx, dz]) => {
            const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 10), bioMat);
            drum.position.set(dx, 0.72, dz);
            group.add(drum);
          });
        }

        // Grocery Store / Supermarket / Mall / Shop creepy cluttered aisles & overturned shopping carts
        if (lm.kind === 'supermarket' || lm.kind === 'shop' || lm.kind === 'mall') {
          const cartSteel = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.35 });
          const boxColors = ['#991b1b', '#b45309', '#1e40af', '#166534'];
          // Toppled shopping carts
          [
            [-lm.width * 0.2, lm.depth * 0.24, 0.55, 1.35],
            [lm.width * 0.22, -lm.depth * 0.04, -0.8, 0.12],
          ].forEach(([cx, cz, ry, rz]) => {
            const cart = new THREE.Group();
            const basket = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.5, 0.95), cartSteel);
            basket.position.y = 0.66;
            const handle = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), trimMat);
            handle.position.set(0, 0.94, -0.48);
            cart.add(basket, handle);
            cart.position.set(cx, 0.28, cz);
            cart.rotation.set(0, ry, rz);
            group.add(cart);
          });

          // Spilled grocery cartons scattered across dark floor
          for (let sc = 0; sc < 6; sc++) {
            const sx = ((sc % 3) - 1) * (lm.width * 0.22) + (sc % 2 ? 0.8 : -0.6);
            const sz = (sc < 3 ? 0.16 : -0.18) * lm.depth;
            const spilled = new THREE.Mesh(
              new THREE.BoxGeometry(0.46, 0.34, 0.42),
              new THREE.MeshStandardMaterial({ color: boxColors[sc % boxColors.length], roughness: 0.82 })
            );
            spilled.position.set(sx, 0.35, sz);
            spilled.rotation.set(0.15 * (sc % 2), sc * 0.9, sc % 2 ? 0.32 : 0);
            group.add(spilled);
          }
        }
      } else {
        const ceilingLamp = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 0.12, 0.45),
          new THREE.MeshBasicMaterial({
            color: lm.kind === 'warehouse' ? '#fcd34d' : '#bae6fd',
          })
        );
        ceilingLamp.position.set(0, lampY, 0);
        group.add(ceilingLamp);
      }

      // Special Hospital Antidote Synthesizer Terminal inside St. Mercy Central Hospital
      if (lm.id === 'med_hospital') {
        const consoleBase = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 1.3, 1.4),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3, metalness: 0.4 })
        );
        consoleBase.position.set(0, 0.72, -lm.depth * 0.28);
        group.add(consoleBase);

        const vial = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 1.0, 12),
          new THREE.MeshStandardMaterial({
            color: '#14b8a6',
            emissive: new THREE.Color('#0d9488'),
            emissiveIntensity: 2.2,
            roughness: 0.15,
          })
        );
        vial.position.set(0, 1.85, -lm.depth * 0.28);
        group.add(vial);

        // Iconic "+ HOSPITAL" Architectural Signboard & Tattered "STAY ALIVE" Banner + Creeping Vines
        const hospSign = createHospitalSignModel(this.textures.hospitalSign);
        hospSign.position.set(-2.5, lm.height - 1.35, lm.depth / 2 + 0.35);
        group.add(hospSign);

        const stayBanner = createSurviveBannerModel(this.textures.stayAliveBanner);
        stayBanner.scale.set(0.92, 0.88, 1);
        stayBanner.position.set(lm.width * 0.26, lm.height * 0.56, lm.depth / 2 + 0.36);
        group.add(stayBanner);

        // Creeping ivy vines hanging from roof ledges
        [-lm.width * 0.36, -lm.width * 0.08, lm.width * 0.38].forEach((vx) => {
          const vines = createVineClusterModel();
          vines.position.set(vx, lm.height - 0.15, lm.depth / 2 + 0.25);
          group.add(vines);
        });

        // Large red cross roof beacon on St. Mercy Hospital
        const crossMat = new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: new THREE.Color('#dc2626'),
          emissiveIntensity: 0.9,
        });
        const cv = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.2, 0.4), crossMat);
        cv.position.set(0, lm.height + 3.0, lm.depth / 2 + 0.1);
        const ch = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.6, 0.4), crossMat);
        ch.position.set(0, lm.height + 3.0, lm.depth / 2 + 0.1);
        group.add(cv, ch);
      } else {
        // Crisp readable architectural storefront signboard centered above the entrance canopy
        const signW = Math.min(lm.width - 1.6, Math.max(4.6, doorW + 1.8));
        const signTex = getOrCreateBuildingSignTexture(lm.name, lm.accentColor);
        const signBoard = new THREE.Mesh(
          new THREE.BoxGeometry(signW, 1.15, 0.18),
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, metalness: 0.16 })
        );
        signBoard.position.set(0, Math.min(lm.height - 1.15, 4.75), lm.depth / 2 + 0.14);
        group.add(signBoard);
      }

      // Supermarket shelves inside FreshMart (some tilted/knocked over for tense horror aisles!) + Solid Colliders
      if (lm.kind === 'supermarket' || lm.kind === 'shop') {
        const shelfMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72 });
        const shelfOffsets = lm.kind === 'supermarket' ? [-7, -2.2, 2.6, 7.2] : [-3.2, 3.2];
        const shelfLen = lm.kind === 'supermarket' ? 9.5 : 5.4;
        shelfOffsets.forEach((sx, si) => {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.25, shelfLen), shelfMat);
          shelf.position.set(sx, si === 2 ? 0.82 : 1.18, -1.2);
          if (si === 2) {
            shelf.rotation.z = 0.68; // Knocked-over grocery aisle shelf!
          }
          group.add(shelf);
          this.colliders.push({
            minX: lm.x + sx - 0.62,
            maxX: lm.x + sx + 0.62,
            minZ: lm.z - 1.2 - shelfLen / 2,
            maxZ: lm.z - 1.2 + shelfLen / 2,
            minY: 0,
            maxY: si === 2 ? 1.5 : 2.35,
          });
        });
      }

      // Train Station Architecture: Boarding Platform extending to Rail Tracks, Arched Shed Canopy, Ticket Booth & Departure Board
      if (lm.kind === 'train_station') {
        const platDeck = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 6, 0.52, 4.2),
          concreteMat
        );
        platDeck.position.set(0, 0.26, lm.depth / 2 + 2.1);
        platDeck.receiveShadow = true;
        group.add(platDeck);

        // High-visibility yellow platform safety edge line
        const yellowEdge = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 5.8, 0.04, 0.28),
          new THREE.MeshBasicMaterial({ color: '#facc15' })
        );
        yellowEdge.position.set(0, 0.54, lm.depth / 2 + 4.02);
        group.add(yellowEdge);

        // Arched Steel & Glass Platform Overhang Shed
        const shedRoof = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 4.5, 0.22, 4.6),
          darkSteelMat
        );
        shedRoof.position.set(0, 4.7, lm.depth / 2 + 2.2);
        group.add(shedRoof);
        for (let px = -lm.width * 0.44; px <= lm.width * 0.44; px += lm.width * 0.22) {
          const stCol = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.4, 8), darkSteelMat);
          stCol.position.set(px, 2.5, lm.depth / 2 + 3.4);
          group.add(stCol);
        }

        // Illuminated Amber Departures Board & Ticket Booth inside concourse
        const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.65, 0.22), darkSteelMat);
        boardFrame.position.set(0, 5.2, -lm.depth / 2 + 0.72);
        const boardScreen = new THREE.Mesh(
          new THREE.BoxGeometry(5.9, 1.22, 0.26),
          new THREE.MeshBasicMaterial({ color: '#fbbf24' })
        );
        boardScreen.position.set(0, 5.2, -lm.depth / 2 + 0.74);
        const ticketCounter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.15, 1.35), deskMat);
        ticketCounter.position.set(-lm.width * 0.24, 0.62, -lm.depth * 0.22);
        group.add(boardFrame, boardScreen, ticketCounter);

        // Waiting Benches on the platform & concourse
        for (const bx of [-lm.width * 0.28, lm.width * 0.28]) {
          const bench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.52, 0.78), deskMat);
          bench.position.set(bx, 0.72, lm.depth / 2 + 1.8);
          group.add(bench);
        }

        this.colliders.push({
          minX: lm.x - lm.width * 0.24 - 2.8,
          maxX: lm.x - lm.width * 0.24 + 2.8,
          minZ: lm.z - lm.depth * 0.22 - 0.75,
          maxZ: lm.z - lm.depth * 0.22 + 0.75,
          minY: 0,
          maxY: 1.5,
        });
      }

      // Architectural corner pilasters, doorway overhang canopy + support columns, & rooftop HVAC machinery
      [
        [-lm.width / 2, -lm.depth / 2],
        [lm.width / 2, -lm.depth / 2],
        [-lm.width / 2, lm.depth / 2],
        [lm.width / 2, lm.depth / 2],
      ].forEach(([px, pz]) => {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.95, lm.height + 0.5, 0.95), concreteMat);
        pilaster.position.set(px, (lm.height + 0.5) / 2, pz);
        pilaster.castShadow = true;
        group.add(pilaster);
      });

      // Mid-height architectural concrete stringcourse bands for tall buildings
      if (lm.height >= 8) {
        for (let by = 4.35; by < lm.height - 2.2; by += 7.0) {
          const belt = new THREE.Mesh(
            new THREE.BoxGeometry(lm.width + 0.45, 0.36, lm.depth + 0.45),
            concreteMat
          );
          belt.position.y = by;
          group.add(belt);
        }
      }

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.5, 0.34, 2.0), trimMat);
      canopy.position.set(0, 3.85, lm.depth / 2 + 0.92);
      canopy.castShadow = true;
      group.add(canopy);

      // Slender canopy support columns framing the entrance
      [-doorW / 2 - 0.55, doorW / 2 + 0.55].forEach((cx) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.7, 8), darkSteelMat);
        col.position.set(cx, 1.85, lm.depth / 2 + 1.65);
        group.add(col);
      });

      const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 2.2), concreteMat);
      hvac.position.set(-lm.width * 0.28, lm.height + 1.15, -lm.depth * 0.25);
      hvac.castShadow = true;
      group.add(hvac);

      const ventPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.8, 10), trimMat);
      ventPipe.position.set(-lm.width * 0.16, lm.height + 1.3, -lm.depth * 0.28);
      group.add(ventPipe);

      // Working 3D Panoramic Elevator, Walkable Upper Sky-Floors & Rooftop Observation Deck!
      if (lm.hasElevator) {
        this.buildBuildingElevatorAndUpperFloors(
          lm,
          group,
          concreteMat,
          darkSteelMat,
          glassTransomMat,
          floorMat,
          trimMat
        );
      }

      this.registerBuildingWindows(lm, doorW);
      this.spawnLootAtLandmark(
        lm,
        lm.kind === 'supermarket' || lm.kind === 'hospital' || lm.kind === 'train_station' ? 4 : 2
      );
    } else {
      // Detailed multi-tier office tower with pilasters, floor belt cornices, lobby canopy & rooftop structure
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width, lm.height, lm.depth),
        wallMat
      );
      box.position.y = lm.height / 2;
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 0.9, 1.45, lm.depth + 0.9),
        concreteMat
      );
      plinth.position.y = 0.72;
      plinth.receiveShadow = true;
      group.add(plinth);

      // Corner concrete pilasters for crisp tower silhouette
      [
        [-lm.width / 2, -lm.depth / 2],
        [lm.width / 2, -lm.depth / 2],
        [-lm.width / 2, lm.depth / 2],
        [lm.width / 2, lm.depth / 2],
      ].forEach(([px, pz]) => {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(1.05, lm.height + 0.4, 1.05), concreteMat);
        pilaster.position.set(px, (lm.height + 0.4) / 2, pz);
        group.add(pilaster);
      });

      // Architectural horizontal cornice belt bands
      for (let by = 5.2; by < lm.height - 2.4; by += 7.0) {
        const belt = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 0.42, 0.38, lm.depth + 0.42),
          concreteMat
        );
        belt.position.y = by;
        group.add(belt);
      }

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width + 0.95, 1.05, lm.depth + 0.95),
        trimMat
      );
      trim.position.y = lm.height - 0.35;
      group.add(trim);

      // Street-level lobby canopy & tower signboard
      const lobbyCanopy = new THREE.Mesh(new THREE.BoxGeometry(Math.min(6.4, lm.width * 0.5), 0.36, 1.8), trimMat);
      lobbyCanopy.position.set(0, 3.7, lm.depth / 2 + 0.85);
      group.add(lobbyCanopy);

      const towerSignTex = getOrCreateBuildingSignTexture(lm.name, lm.accentColor);
      const towerSign = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(lm.width - 1.6, 6.2), 1.2, 0.18),
        new THREE.MeshStandardMaterial({ map: towerSignTex, roughness: 0.4, metalness: 0.18 })
      );
      towerSign.position.set(0, 4.65, lm.depth / 2 + 0.15);
      group.add(towerSign);

      // Rooftop mechanical penthouse & comms mast
      const penthouse = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width * 0.45, 2.8, lm.depth * 0.45),
        concreteMat
      );
      penthouse.position.set(0, lm.height + 1.4, 0);
      group.add(penthouse);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 6.2, 8), darkSteelMat);
      mast.position.set(lm.width * 0.18, lm.height + 4.8, -lm.depth * 0.12);
      group.add(mast);

      this.registerBuildingWindows(lm, 4.4);
      this.colliders.push({
        minX: lm.x - lm.width / 2 - 0.3,
        maxX: lm.x + lm.width / 2 + 0.3,
        minZ: lm.z - lm.depth / 2 - 0.3,
        maxZ: lm.z + lm.depth / 2 + 0.3,
        maxY: lm.height,
      });
    }

    this.scene.add(group);
  }

  private buildBuildingElevatorAndUpperFloors(
    lm: (typeof LANDMARKS)[number],
    group: THREE.Group,
    concreteMat: THREE.MeshStandardMaterial,
    darkSteelMat: THREE.MeshStandardMaterial,
    glassTransomMat: THREE.MeshStandardMaterial,
    floorMat: THREE.MeshStandardMaterial,
    trimMat: THREE.MeshStandardMaterial
  ) {
    const roofY = lm.height + 0.54;
    const hasMidFloor = lm.height >= 28;
    const midY = Math.round(lm.height * 0.48);

    const floors: { label: string; y: number }[] = hasMidFloor
      ? [
          { label: 'Ground Lobby', y: 0.14 },
          { label: 'Sky Office Floor', y: midY + 0.18 },
          { label: 'Rooftop Deck', y: roofY },
        ]
      : [
          { label: 'Ground Floor', y: 0.14 },
          { label: 'Rooftop Deck', y: roofY },
        ];

    // Shaft positioned in right-rear interior quadrant (easy walk-in access from front entrance!)
    const localEx = lm.width * 0.3;
    const localEz = -lm.depth * 0.22;
    const worldEx = lm.x + localEx;
    const worldEz = lm.z + localEz;
    const shaftH = roofY + 3.6;

    // 1. Panoramic Steel & Glass Elevator Shaft
    const shaftGroup = new THREE.Group();
    shaftGroup.position.set(localEx, 0, localEz);

    const railPositions: [number, number][] = [
      [-1.45, -1.45],
      [1.45, -1.45],
      [-1.45, 1.45],
      [1.45, 1.45],
    ];
    for (const [rx, rz] of railPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, shaftH, 0.18), darkSteelMat);
      col.position.set(rx, shaftH / 2, rz);
      shaftGroup.add(col);
    }

    // Translucent glass side & back shaft panels
    const shaftGlassMat = new THREE.MeshStandardMaterial({
      color: '#93c5fd',
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.55,
      depthWrite: false,
    });
    const backPane = new THREE.Mesh(new THREE.BoxGeometry(2.8, shaftH, 0.08), shaftGlassMat);
    backPane.position.set(0, shaftH / 2, -1.45);
    const leftPane = new THREE.Mesh(new THREE.BoxGeometry(0.08, shaftH, 2.8), shaftGlassMat);
    leftPane.position.set(-1.45, shaftH / 2, 0);
    const rightPane = new THREE.Mesh(new THREE.BoxGeometry(0.08, shaftH, 2.8), shaftGlassMat);
    rightPane.position.set(1.45, shaftH / 2, 0);
    shaftGroup.add(backPane, leftPane, rightPane);

    // Solid colliders for Elevator Shaft back, left & right walls (leaving front +Z doorway open!)
    this.colliders.push(
      { minX: worldEx - 1.55, maxX: worldEx + 1.55, minZ: worldEz - 1.62, maxZ: worldEz - 1.32, minY: 0, maxY: shaftH },
      { minX: worldEx - 1.62, maxX: worldEx - 1.32, minZ: worldEz - 1.55, maxZ: worldEz + 1.55, minY: 0, maxY: shaftH },
      { minX: worldEx + 1.32, maxX: worldEx + 1.62, minZ: worldEz - 1.55, maxZ: worldEz + 1.55, minY: 0, maxY: shaftH }
    );

    // Rooftop elevator motor penthouse cap & steel hoist cables
    const motorCap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 3.2), trimMat);
    motorCap.position.set(0, shaftH + 0.15, 0);
    shaftGroup.add(motorCap);
    [-0.45, 0.45].forEach((cx) => {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, shaftH, 6), darkSteelMat);
      cable.position.set(cx, shaftH / 2, -0.35);
      shaftGroup.add(cable);
    });

    // Illuminated amber Call Panel & glowing ELEVATOR header at every floor stop
    const btnGlowMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    for (const fl of floors) {
      const callBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.14), darkSteelMat);
      callBox.position.set(-1.68, fl.y + 1.32, 1.52);
      const callLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.16), btnGlowMat);
      callLight.position.set(-1.68, fl.y + 1.35, 1.54);
      const archHeader = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.28, 0.22), trimMat);
      archHeader.position.set(0, fl.y + 2.75, 1.48);
      const indicatorStrip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.25), btnGlowMat);
      indicatorStrip.position.set(0, fl.y + 2.75, 1.49);
      shaftGroup.add(callBox, callLight, archHeader, indicatorStrip);
    }
    group.add(shaftGroup);

    // 2. Animated 3D Elevator Cab (brushed-steel floor, glass walls, sliding doors, warm ceiling light)
    const cabGroup = new THREE.Group();
    cabGroup.position.set(worldEx, floors[0].y, worldEz);

    const cabDeck = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.16, 2.74), darkSteelMat);
    cabDeck.position.y = 0.08;
    const cabCeiling = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.14, 2.74), darkSteelMat);
    cabCeiling.position.y = 2.66;
    const cabLamp = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.06, 1.5),
      new THREE.MeshBasicMaterial({ color: '#fef3c7' })
    );
    cabLamp.position.y = 2.57;
    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(2.68, 2.5, 0.1), concreteMat);
    cabBack.position.set(0, 1.35, -1.32);
    const cabLeft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 2.68), glassTransomMat);
    cabLeft.position.set(-1.32, 1.35, 0);
    const cabRight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 2.68), glassTransomMat);
    cabRight.position.set(1.32, 1.35, 0);
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 0.07), trimMat);
    handrail.position.set(0, 1.05, -1.2);

    const doorMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.65,
      roughness: 0.25,
      transparent: true,
      opacity: 0.78,
    });
    const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.48, 0.08), doorMat);
    doorLeft.position.set(-1.26, 1.34, 1.34); // starts open
    const doorRight = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.48, 0.08), doorMat);
    doorRight.position.set(1.26, 1.34, 1.34);

    cabGroup.add(cabDeck, cabCeiling, cabLamp, cabBack, cabLeft, cabRight, handrail, doorLeft, doorRight);
    this.scene.add(cabGroup);

    this.elevators.push({
      id: `elev_${lm.id}`,
      landmarkId: lm.id,
      buildingName: lm.name,
      x: worldEx,
      z: worldEz,
      floors,
      currentFloorIdx: 0,
      targetFloorIdx: 0,
      currentY: floors[0].y,
      moving: false,
      passengerRiding: false,
      doorOpen01: 1,
      cabGroup,
      doorLeft,
      doorRight,
    });

    // 3. Walkable Mid Sky-Office Floor (for 30m+ Skyscrapers)
    if (hasMidFloor) {
      const midFloorSlab = new THREE.Mesh(
        new THREE.BoxGeometry(lm.width - 1.1, 0.26, lm.depth - 1.1),
        floorMat
      );
      midFloorSlab.position.set(0, midY, 0);
      midFloorSlab.receiveShadow = true;
      group.add(midFloorSlab);

      // Office workstations & glowing monitors on the elevated Sky Office floor
      const deskMat = new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.68 });
      [
        [-lm.width * 0.24, -lm.depth * 0.16],
        [-lm.width * 0.24, lm.depth * 0.18],
        [lm.width * 0.02, lm.depth * 0.18],
      ].forEach(([dx, dz]) => {
        const d = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 1.15), deskMat);
        d.position.set(dx, midY + 0.56, dz);
        group.add(d);
      });

      this.floorPlatforms.push({
        minX: lm.x - lm.width / 2 + 0.5,
        maxX: lm.x + lm.width / 2 - 0.5,
        minZ: lm.z - lm.depth / 2 + 0.5,
        maxZ: lm.z + lm.depth / 2 - 0.5,
        y: midY + 0.18,
      });

      // Spawn 2 high-tier loot crates on the Sky Office floor
      this.spawnLootAtLandmark(lm, 2, midY + 0.2);
    }

    // 4. Walkable Rooftop Observation Deck + Safety Parapet Rails + Helipad Marking
    this.floorPlatforms.push({
      minX: lm.x - lm.width / 2 + 0.2,
      maxX: lm.x + lm.width / 2 - 0.2,
      minZ: lm.z - lm.depth / 2 + 0.2,
      maxZ: lm.z + lm.depth / 2 - 0.2,
      y: roofY,
    });

    const parapetH = 0.92;
    const pThick = 0.45;
    const gapW = 4.2; // Open scenic rooftop ledge gap so players can look over or fall off!
    const southSegW = Math.max(1.2, (lm.width - gapW) / 2);
    const pNorth = new THREE.Mesh(new THREE.BoxGeometry(lm.width + 0.4, parapetH, pThick), concreteMat);
    pNorth.position.set(0, roofY + parapetH / 2, -lm.depth / 2);
    const pSouthL = new THREE.Mesh(new THREE.BoxGeometry(southSegW, parapetH, pThick), concreteMat);
    pSouthL.position.set(-lm.width / 2 + southSegW / 2, roofY + parapetH / 2, lm.depth / 2);
    const pSouthR = new THREE.Mesh(new THREE.BoxGeometry(southSegW, parapetH, pThick), concreteMat);
    pSouthR.position.set(lm.width / 2 - southSegW / 2, roofY + parapetH / 2, lm.depth / 2);
    const pWest = new THREE.Mesh(new THREE.BoxGeometry(pThick, parapetH, lm.depth + 0.4), concreteMat);
    pWest.position.set(-lm.width / 2, roofY + parapetH / 2, 0);
    const pEast = new THREE.Mesh(new THREE.BoxGeometry(pThick, parapetH, lm.depth + 0.4), concreteMat);
    pEast.position.set(lm.width / 2, roofY + parapetH / 2, 0);
    group.add(pNorth, pSouthL, pSouthR, pWest, pEast);

    // Waist-high rooftop parapets (jumpable AND with open front lookout gap — falling off a tall building is fatal!)
    this.colliders.push(
      { minX: lm.x - lm.width / 2, maxX: lm.x + lm.width / 2, minZ: lm.z - lm.depth / 2 - 0.25, maxZ: lm.z - lm.depth / 2 + 0.45, minY: roofY - 0.2, maxY: roofY + parapetH },
      { minX: lm.x - lm.width / 2, maxX: lm.x - gapW / 2, minZ: lm.z + lm.depth / 2 - 0.45, maxZ: lm.z + lm.depth / 2 + 0.25, minY: roofY - 0.2, maxY: roofY + parapetH },
      { minX: lm.x + gapW / 2, maxX: lm.x + lm.width / 2, minZ: lm.z + lm.depth / 2 - 0.45, maxZ: lm.z + lm.depth / 2 + 0.25, minY: roofY - 0.2, maxY: roofY + parapetH },
      { minX: lm.x - lm.width / 2 - 0.25, maxX: lm.x - lm.width / 2 + 0.45, minZ: lm.z - lm.depth / 2, maxZ: lm.z + lm.depth / 2, minY: roofY - 0.2, maxY: roofY + parapetH },
      { minX: lm.x + lm.width / 2 - 0.45, maxX: lm.x + lm.width / 2 + 0.25, minZ: lm.z - lm.depth / 2, maxZ: lm.z + lm.depth / 2, minY: roofY - 0.2, maxY: roofY + parapetH }
    );

    // Painted Rooftop Helipad Ring + "H" on tall towers & Hospital
    if (lm.kind === 'office' || lm.kind === 'hospital') {
      const heliRing = new THREE.Mesh(
        new THREE.RingGeometry(3.4, 4.0, 24),
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      heliRing.rotation.x = -Math.PI / 2;
      heliRing.position.set(-lm.width * 0.08, roofY + 0.04, lm.depth * 0.12);
      group.add(heliRing);
    }

    // Spawn 2 high-value Rooftop Supply Crates as a reward for riding up!
    this.spawnLootAtLandmark(lm, 2, roofY + 0.04);
  }

  private spawnLootAtLandmark(lm: (typeof LANDMARKS)[number], count: number, elevationY = 0.14) {
    const colorMap: Record<string, string> = {
      medical: '#14b8a6',
      commercial: '#22c55e',
      residential: '#f59e0b',
      special: '#38bdf8',
    };
    const accent = colorMap[lm.district] || '#f59e0b';

    for (let i = 0; i < count; i++) {
      const lx = lm.x + (Math.random() - 0.5) * (lm.width * 0.5);
      const lz = lm.z + (Math.random() - 0.5) * (lm.depth * 0.42);
      const mesh = createLootCrateModel(accent);
      mesh.position.set(lx, elevationY, lz);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(mesh);

      const picks: string[] = [];
      const itemCount = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < itemCount; k++) {
        const poolItem = lm.lootPool[Math.floor(Math.random() * lm.lootPool.length)];
        if (poolItem !== 'hospital_antidote') {
          picks.push(poolItem);
        } else {
          picks.push('antiviral_suppressant');
        }
      }

      this.lootNodes.push({
        id: `loot_${lm.id}_${Math.round(elevationY)}_${i}`,
        landmarkId: lm.id,
        x: lx,
        y: elevationY,
        z: lz,
        itemIds: picks,
        collected: false,
        mesh,
      });
    }
  }

  private spawnInitialVehicles() {
    const presets: { id: string; type: VehicleType; name: string; x: number; z: number; rotY: number; maxSpeed: number }[] = [
      // Mission-Ready Survival Fleet parked in Outpost Haven Carport Bay!
      { id: 'veh_raptor_base', type: 'raptor', name: 'Ford F-150 Raptor 4x4', x: -43, z: 54, rotY: Math.PI / 2, maxSpeed: 46 },
      { id: 'veh_suv_base', type: 'suv', name: 'Range Tactical SUV', x: -43, z: 62, rotY: Math.PI / 2, maxSpeed: 45 },
      { id: 'veh_muscle_base', type: 'muscle', name: 'Charger GT Interceptor', x: -43, z: 70, rotY: Math.PI / 2, maxSpeed: 52 },
      // Citywide Real-Life Vehicles
      { id: 'veh_sedan', type: 'sedan', name: 'Executive City Sedan', x: -24, z: -24, rotY: 0, maxSpeed: 46 },
      { id: 'veh_pickup', type: 'pickup', name: 'Frontier Crew Pickup', x: -64, z: 22, rotY: Math.PI / 2, maxSpeed: 42 },
      { id: 'veh_van', type: 'van', name: 'Armored Cargo Van', x: 16, z: 70, rotY: -Math.PI / 2, maxSpeed: 39 },
      { id: 'veh_offroad', type: 'offroad', name: 'Defender 4x4 Off-Roader', x: 52, z: -52, rotY: Math.PI, maxSpeed: 44 },
      { id: 'veh_raptor_dealer', type: 'raptor', name: 'Ford F-150 Raptor Desert Ed.', x: 64, z: 46, rotY: Math.PI, maxSpeed: 47 },
      { id: 'veh_police', type: 'police', name: 'Police Interceptor Cruiser', x: 24, z: -58, rotY: Math.PI / 2, maxSpeed: 50 },
      { id: 'veh_ambulance', type: 'emergency', name: 'St. Mercy Paramedic Unit', x: 88, z: -76, rotY: 0, maxSpeed: 44 },
      { id: 'veh_suv_station', type: 'suv', name: 'Union Station SUV', x: 2, z: 108, rotY: Math.PI / 2, maxSpeed: 45 },
    ];

    for (const p of presets) {
      const rig = createVehicleModel(p.type, this.isSoftwareGl);
      rig.root.position.set(p.x, 0, p.z);
      rig.root.rotation.y = p.rotY;
      this.scene.add(rig.root);
      this.vehicles.push({
        id: p.id,
        type: p.type,
        name: p.name,
        rig,
        x: p.x,
        z: p.z,
        rotY: p.rotY,
        speed: 0,
        maxSpeed: p.maxSpeed,
        fuel: 95,
        maxFuel: 100,
        durability: 100,
        maxDurability: 100,
        steeringAngle: 0,
        handbrake: false,
        passengers: [],
        driverId: null,
        driverName: null,
        maxSeats: 1 + rig.passengerSeats.length,
        occupants: [],
      });
    }
  }

  private createRainSystem() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 28;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.22,
      transparent: true,
      opacity: 0.55,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private isPointOnRoadOrBuilding(x: number, z: number, margin: number): boolean {
    const roadXs = [-82, -24, 32, 82];
    const roadZs = [-76, -18, 36, 108];
    for (const rx of roadXs) {
      if (Math.abs(x - rx) < 8 + margin) return true;
    }
    for (const rz of roadZs) {
      if (Math.abs(z - rz) < 8 + margin) return true;
    }
    // Keep East-West Double-Track Railway Corridor clear
    if (z >= 131 - margin && z <= 150 + margin) return true;
    // Keep Outpost Haven compound + East Mission Vehicle Carport Bay clear
    if (x >= -75 - margin && x <= -35 + margin && z >= 46 - margin && z <= 75 + margin) return true;
    for (const lm of LANDMARKS) {
      if (
        Math.abs(x - lm.x) < lm.width / 2 + margin &&
        Math.abs(z - lm.z) < lm.depth / 2 + margin
      ) {
        return true;
      }
    }
    return false;
  }

  // --- Public API from React ---

  private buildIconSignatureVisuals() {
    // 1. Giant Crimson Blood Moon looming in the apocalypse sky (visible in menu & live gameplay)
    const moonMat = new THREE.MeshBasicMaterial({
      map: this.textures.bloodMoon,
      fog: false,
    });
    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(26, 28, 22), moonMat);
    this.bloodMoonGroup.add(moonMesh);

    // Outer crimson atmospheric halo ring
    const haloMesh = new THREE.Mesh(
      new THREE.SphereGeometry(31, 24, 18),
      new THREE.MeshBasicMaterial({
        color: '#dc2626',
        transparent: true,
        opacity: 0.2,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    this.bloodMoonGroup.add(haloMesh);
    this.bloodMoonGroup.position.set(-22, 66, -150);
    this.scene.add(this.bloodMoonGroup);

    // 2. Patrolling 3D Searchlight Helicopter overhead
    this.helicopter = createHelicopterModel();
    this.helicopter.root.position.set(20, 34, -40);
    this.scene.add(this.helicopter.root);

    // 3. Weathered "WELCOME TO THE APOCALYPSE" Road Sign placed on the main avenue
    const citySign = createWelcomeSignModel(this.textures.welcomeSign);
    citySign.position.set(-34, 0, 26);
    citySign.rotation.y = 0.25;
    this.scene.add(citySign);

    // 4. Giant Tattered Crimson "SURVIVE TOGETHER" Banner draped on Meridian Office Tower
    const cityBanner = createSurviveBannerModel(this.textures.surviveBanner);
    cityBanner.position.set(4, 15.5, 18.2);
    this.scene.add(cityBanner);

    // 5. Rising Glowing Ember Particles across the sky
    const emberCount = 260;
    const emberPos = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      emberPos[i * 3] = (Math.random() - 0.5) * 140;
      emberPos[i * 3 + 1] = Math.random() * 34;
      emberPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    this.emberPoints = new THREE.Points(
      emberGeo,
      new THREE.PointsMaterial({
        color: '#ff5722',
        size: 0.34,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.emberPoints);

    // 6. Main Menu 3D Scene: Night-Time Fortified Shelter (Outpost Haven at -60, 0, 60)
    // Shows fortified perimeter walls/barricades, watchtower spotlight, warm firelight,
    // Swisha & crew members standing guard/patrolling, and zombies roaming the dark streets outside!
    this.menuDioramaGroup.position.set(-60, 0, 60);

    const menuSteelMat = new THREE.MeshStandardMaterial({
      color: '#252c36',
      map: this.textures.metalCorrugated,
      roughness: 0.48,
      metalness: 0.68,
    });
    const menuConcreteMat = new THREE.MeshStandardMaterial({
      color: '#2f353d',
      roughness: 0.9,
      metalness: 0.08,
    });
    const menuWoodMat = new THREE.MeshStandardMaterial({
      color: '#4f3c2a',
      roughness: 0.86,
      metalness: 0.06,
    });
    const menuHazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazardBarrier,
      roughness: 0.82,
      metalness: 0.1,
    });

    // Guard Watchtower overlooking the dark street on east flank of shelter gate
    const towerGroup = new THREE.Group();
    towerGroup.position.set(8.6, 0, 10.2);
    const towerDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 3.4), menuWoodMat);
    towerDeck.position.y = 3.5;
    towerGroup.add(towerDeck);
    for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.24), menuSteelMat);
      leg.position.set(lx, 1.8, lz);
      towerGroup.add(leg);
    }
    const railF = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.14), menuSteelMat);
    railF.position.set(0, 4.0, 1.6);
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 3.4), menuSteelMat);
    railL.position.set(-1.6, 4.0, 0);
    const railR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 3.4), menuSteelMat);
    railR.position.set(1.6, 4.0, 0);
    const towerLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.28, 0.25),
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: new THREE.Color('#fbbf24'),
        emissiveIntensity: 2.6,
      })
    );
    towerLamp.position.set(0, 4.75, 1.65);
    towerGroup.add(railF, railL, railR, towerLamp);
    this.menuDioramaGroup.add(towerGroup);

    // Fortified outer concrete jersey barriers & sandbag defensive line outside gate
    for (let i = 0; i < 6; i++) {
      const bx = -9.5 + i * 3.8;
      if (Math.abs(bx) < 2.4) continue;
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.96, 0.65), menuHazardMat);
      barrier.position.set(bx, 0.48, 14.2 + (i % 2) * 0.4);
      barrier.rotation.y = (i - 2.5) * 0.08;
      this.menuDioramaGroup.add(barrier);
    }

    // Weathered "WELCOME TO THE APOCALYPSE" roadside sign framing the perimeter
    const heroSign = createWelcomeSignModel(this.textures.welcomeSign);
    heroSign.position.set(-10.8, 0, 16.5);
    heroSign.rotation.y = 0.42;
    heroSign.scale.setScalar(0.84);
    this.menuDioramaGroup.add(heroSign);

    // Burning oil drum fire barrel warming the shelter entrance (emissive core — zero extra PointLight)
    const fireBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.98, 12), menuSteelMat);
    fireBarrel.position.set(-3.8, 0.49, 12.6);
    const emberCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ff7b29' })
    );
    emberCore.position.set(-3.8, 1.02, 12.6);
    this.menuFireLight = null;
    this.menuDioramaGroup.add(fireBarrel, emberCore);

    const smokeMat = new THREE.MeshBasicMaterial({
      color: '#64748b',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42 + i * 0.18, 8, 6), smokeMat);
      puff.position.set(-3.8, 1.4 + i * 0.85, 12.6);
      puff.userData.phase = i * 1.1;
      this.menuDioramaGroup.add(puff);
      this.menuSmokePuffs.push(puff);
    }

    // Wrecked abandoned car out in the street beyond the barriers
    const streetWreck = createRustedWreckCarModel('#3f1d28');
    streetWreck.position.set(11.5, 0, 22.5);
    streetWreck.rotation.y = -0.68;
    this.menuDioramaGroup.add(streetWreck);

    // Concrete spotlight post on west side of gate
    const westPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.8, 8), menuConcreteMat);
    westPole.position.set(-6.8, 2.4, 11.4);
    this.menuDioramaGroup.add(westPole);

    // 5 Accurate Survivors standing guard & moving around Outpost Haven at night
    const guardConfigs: {
      id: string;
      x: number;
      y: number;
      z: number;
      rotY: number;
      role: 'watch' | 'patrol' | 'tower' | 'triage';
    }[] = [
      { id: 'swisha',   x:  1.1, y: 0,    z: 12.4, rotY: 0.18,  role: 'watch' },
      { id: 'patrice',  x: -2.2, y: 0,    z: 11.8, rotY: -0.15, role: 'watch' },
      { id: 'pranyx',   x:  8.6, y: 3.62, z: 10.6, rotY: -0.25, role: 'tower' },
      { id: 'victor',   x:  4.6, y: 0,    z: 13.0, rotY: 0.35,  role: 'patrol' },
      { id: 'samantha', x: -1.4, y: 0,    z:  7.8, rotY: 0.42,  role: 'triage' },
    ];

    const hairNames = ['short_fade', 'locs', 'ponytail', 'afro', 'slick', 'braids', 'bun', 'buzz', 'wavy', 'bob', 'spiky'];
    for (const g of guardConfigs) {
      const def = CHARACTERS.find((c) => c.id === g.id) || CHARACTERS[0];
      const rig = createCharacterModel(
        def,
        {
          outfitIndex: 0,
          hairIndex: Math.max(0, hairNames.indexOf(def.defaultHair)),
          accessoryIndex: 0,
        },
        this.getModelMaps()
      );
      equipWeaponOnRig(rig, def.signatureWeapon === 'melee' ? 'sidearm' : def.signatureWeapon, 'matte_black', 2);
      rig.root.position.set(g.x, g.y, g.z);
      rig.root.rotation.y = g.rotY;
      rig.rightArm.rotation.x = g.role === 'tower' ? -1.45 : -0.68;
      rig.rightElbow.rotation.x = -0.52;
      rig.leftArm.rotation.x = g.role === 'tower' ? -1.25 : -0.45;
      rig.leftElbow.rotation.x = -0.58;
      this.menuDioramaGroup.add(rig.root);
      this.menuDioramaGuards.push({
        id: g.id,
        rig,
        baseX: g.x,
        baseY: g.y,
        baseZ: g.z,
        baseRotY: g.rotY,
        role: g.role,
      });
    }

    // 9 Zombies wandering & prowling in the dark distant city streets beyond the perimeter
    const streetZombies: [number, number, ZombieArchetype, number][] = [
      [-11.0, 26.5, 'normal', 0.9],
      [-4.2,  29.0, 'fast', 1.5],
      [ 3.5,  27.5, 'strong', 0.7],
      [ 9.2,  30.5, 'normal', 1.1],
      [15.4,  26.0, 'armoured', 0.8],
      [-14.5, 33.5, 'special', 1.2],
      [-1.5,  35.0, 'normal', 1.0],
      [ 7.4,  36.5, 'fast', 1.6],
      [14.0,  34.0, 'normal', 0.95],
    ];
    streetZombies.forEach(([zx, zz, arch, spd], idx) => {
      const zRig = createZombieModel(arch, this.getModelMaps());
      zRig.root.position.set(zx, 0, zz);
      this.menuDioramaGroup.add(zRig.root);
      this.menuDioramaZombies.push({
        rig: zRig,
        baseX: zx,
        baseZ: zz,
        speed: spd,
        phase: idx * 1.15,
      });
    });

    this.scene.add(this.menuDioramaGroup);
  }

  private buildShowcaseStage() {
    // Dedicated apocalyptic Outpost Haven staging diorama at (-55, 0, 65)
    this.showcaseStageGroup.position.set(-55, 0, 65);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: '#2b3036',
      roughness: 0.72,
      metalness: 0.22,
      map: this.textures.asphalt,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1b2026',
      roughness: 0.42,
      metalness: 0.78,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazardBarrier,
      roughness: 0.85,
      metalness: 0.08,
    });
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.55,
    });

    // Multi-tiered circular staging turntable platform
    const lowerBase = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.38, 0.14, 36), steelMat);
    lowerBase.position.y = 0.07;
    lowerBase.receiveShadow = true;
    this.showcaseStageGroup.add(lowerBase);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.96, 0.08, 36), concreteMat);
    deck.position.y = 0.18;
    deck.receiveShadow = true;
    this.showcaseStageGroup.add(deck);

    const amberRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.022, 8, 48), glowRingMat);
    amberRing.rotation.x = Math.PI / 2;
    amberRing.position.y = 0.225;
    this.showcaseStageGroup.add(amberRing);

    // Subtle rain-sheen specular puddles around turntable apron
    const sheenMat = new THREE.MeshPhysicalMaterial({
      color: '#18212b',
      roughness: 0.06,
      metalness: 0.65,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.72,
    });
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28), sheenMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(0.3, 0.012, -0.4);
    this.showcaseStageGroup.add(puddle);

    // Background tactical barricade + stacked supply crates + field work-lamp tower
    const backBarrier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 0.45), hazardMat);
    backBarrier.position.set(-2.35, 0.46, -2.6);
    backBarrier.rotation.y = 0.28;
    backBarrier.castShadow = true;
    backBarrier.receiveShadow = true;
    this.showcaseStageGroup.add(backBarrier);

    const crateMat = new THREE.MeshStandardMaterial({ color: '#3b4636', roughness: 0.8, metalness: 0.12 });
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.72), crateMat);
    crate1.position.set(2.2, 0.31, -2.3);
    crate1.rotation.y = -0.35;
    crate1.castShadow = true;
    this.showcaseStageGroup.add(crate1);

    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.56), steelMat);
    crate2.position.set(2.35, 0.86, -2.35);
    crate2.rotation.y = -0.12;
    crate2.castShadow = true;
    this.showcaseStageGroup.add(crate2);

    // Tripod portable generator floodlight tower framing the hero silhouette
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 3.1, 8), steelMat);
    mast.position.set(-2.2, 1.55, -2.1);
    this.showcaseStageGroup.add(mast);

    const lampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.22, 0.16),
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: new THREE.Color('#ffb454'),
        emissiveIntensity: 2.2,
      })
    );
    lampHead.position.set(-2.12, 3.08, -2.02);
    lampHead.rotation.y = 0.65;
    this.showcaseStageGroup.add(lampHead);

    this.showcaseStageGroup.visible = false;
    this.scene.add(this.showcaseStageGroup);
  }

  public restartOpeningIntro() {
    if (!this.openingIntroDirector) {
      this.openingIntroDirector = new OpeningIntroDirector(
        this.getModelMaps(),
        this.customizations
      );
      this.scene.add(this.openingIntroDirector.root);
    }
    this.openingIntroDirector.start();
  }

  public setActiveInGameSpeaker(speakerId: string | null) {
    this.inGameSpeakerId = speakerId;
  }

  public setMode(mode: 'opening_intro' | 'menu' | 'character_select' | 'story_intro' | 'playing') {
    const prevMode = this.mode;
    this.mode = mode;

    if (mode !== 'playing') {
      this.inGameSpeakerId = null;
      this.releasePointerLock();
      this.mouseDown = false;
      this.isAiming = false;
      this.draggingLook = false;
      this.semiAutoFired = false;
      this.keys.clear();
      gameAudio.updateVehicleEngine(false, 0);
      gameAudio.stopGameplayMusic();
      gameAudio.stopGameplayWeatherAudio();
    }

    const inSelect = mode === 'character_select';
    const inIntro = mode === 'opening_intro';
    const inMenu = mode === 'menu';
    const inStoryIntro = mode === 'story_intro';

    if (!inSelect) {
      gameAudio.stopCharacterTheme();
      this.clearConfirmSquadLineup();
    }
    if (!inIntro && this.openingIntroDirector?.isActive()) {
      this.openingIntroDirector.stop();
      if (this.shelterGatePanel) this.shelterGatePanel.visible = true;
    }
    if (!inMenu) {
      gameAudio.stopMainMenuNightScore();
    }
    if (inStoryIntro) {
      gameAudio.stopCinematicAmbience();
      gameAudio.stopCharacterVoicePreview();
    } else if (mode === 'playing') {
      gameAudio.stopCinematicAmbience();
      if (this.timeOfDay < 7.5 || this.timeOfDay > 16.6) {
        this.timeOfDay = 11.5;
      }
      gameAudio.startGameplayMusic('exploration_day');
    }

    // Show/hide gameplay zombies & crew during intro/menu so cinematic staging stays crisp
    const showGameplayActors = mode === 'playing';
    this.zombies.forEach((z) => {
      z.rig.root.visible = showGameplayActors;
    });
    this.crew.forEach((c) => {
      c.rig.root.visible = showGameplayActors;
    });
    this.syncActorVisibility();

    if (inIntro) {
      if (!this.openingIntroDirector) {
        this.openingIntroDirector = new OpeningIntroDirector(
          this.getModelMaps(),
          this.customizations
        );
        this.scene.add(this.openingIntroDirector.root);
      }
      if (prevMode !== 'opening_intro' || !this.openingIntroDirector.isActive()) {
        this.openingIntroDirector.start();
      }
    } else if (inMenu) {
      if (this.shelterGatePanel) this.shelterGatePanel.visible = true;
      gameAudio.startMainMenuNightScore();
      gameAudio.startCinematicAmbience(['wind']);
    } else if (mode === 'playing') {
      if (this.shelterGatePanel) this.shelterGatePanel.visible = true;
    }

    if (this.showcaseRig) {
      this.showcaseRig.root.visible = inSelect;
    }
    this.showcaseStageGroup.visible = inSelect;
    this.menuDioramaGroup.visible = inMenu;
    this.showcaseSpot.intensity = inSelect ? 6.8 : 0;
    this.showcaseRimLight.intensity = inSelect ? 4.8 : 0;
    this.showcaseFillLight.intensity = inSelect ? 2.9 : 0;
    if (inSelect) {
      this.ensureCinematicSetBuilt(this.selectedCharId);
      const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
      this.showcaseIntroDuration = def.cinematic.durationSec;
      this.showcaseIntroElapsed = 0;
      this.showcaseIntroActive = true;
      this.showcaseIntroTimer = def.cinematic.durationSec;
      this.showcaseAngle = 0.14;
      this.showcaseAutoSpinPaused = 0;
      this.showcaseCameraFocus = 'full';
      this.showcaseCamPos.set(-51.6, 2.35, 70.4);
      this.showcaseCamLook.set(-55.0, 1.25, 65.0);
    }
    this.syncActorVisibility();
    if (mode === 'playing') {
      this.snapGameplayCamera();
    }
  }

  private ensureCinematicSetBuilt(characterId: string) {
    if (this.cinematicSetCharId === characterId && this.cinematicCtx) return;
    if (this.cinematicCtx) {
      this.showcaseStageGroup.remove(this.cinematicCtx.propGroup);
      this.cinematicCtx = null;
    }
    this.cinematicCtx = buildCharacterCinematicSet(
      characterId,
      this.customizations,
      this.getModelMaps()
    );
    this.cinematicSetCharId = characterId;
    this.showcaseStageGroup.add(this.cinematicCtx.propGroup);
  }

  private clearConfirmSquadLineup() {
    if (this.confirmSquadGroup) {
      this.showcaseStageGroup.remove(this.confirmSquadGroup);
      this.confirmSquadGroup = null;
      this.confirmSquadRigs = [];
    }
    if (this.cinematicCtx) {
      this.cinematicCtx.propGroup.visible = true;
    }
  }

  public startConfirmSquadCinematic() {
    this.clearConfirmSquadLineup();
    if (this.cinematicCtx) {
      this.cinematicCtx.propGroup.visible = false;
    }
    const { group, rigs } = buildConfirmationSquadLineup(
      this.selectedCharId,
      this.customizations,
      this.getModelMaps()
    );
    this.confirmSquadGroup = group;
    this.confirmSquadRigs = rigs;
    this.confirmSquadElapsed = 0;
    this.showcaseStageGroup.add(group);
    this.showcaseIntroActive = false;
    this.showcaseCameraFocus = 'confirm_squad';
    this.showcaseAngle = 0.0;
    this.showcaseAutoSpinPaused = 10;
  }

  public stopConfirmSquadCinematic() {
    this.clearConfirmSquadLineup();
    if (this.showcaseCameraFocus === 'confirm_squad') {
      this.showcaseCameraFocus = 'full';
    }
  }

  public rotateShowcaseBy(deltaRad: number) {
    this.showcaseAngle += deltaRad;
    this.showcaseAutoSpinPaused = 5.5;
  }

  public resetShowcaseAngle() {
    this.showcaseAngle = 0.16;
    this.showcaseAutoSpinPaused = 3.0;
  }

  public setShowcaseCameraFocus(focus: 'full' | 'closeup' | 'confirm' | 'confirm_squad') {
    this.showcaseCameraFocus = focus;
    if (focus === 'closeup') {
      this.showcaseAngle = 0.08;
      this.showcaseAutoSpinPaused = 6.0;
    }
  }

  public replayShowcaseIntro() {
    this.clearConfirmSquadLineup();
    this.ensureCinematicSetBuilt(this.selectedCharId);
    const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    this.showcaseIntroDuration = def.cinematic.durationSec;
    this.showcaseIntroElapsed = 0;
    this.showcaseIntroActive = true;
    this.showcaseIntroTimer = def.cinematic.durationSec;
    this.showcaseCameraFocus = 'full';
    this.showcaseAngle = 0.14;
    this.showcaseAutoSpinPaused = 0;
  }

  public skipShowcaseIntro() {
    this.showcaseIntroActive = false;
    this.showcaseIntroTimer = 0;
    this.showcaseIntroElapsed = this.showcaseIntroDuration;
    this.showcaseAngle = 0.16;
    this.showcaseAutoSpinPaused = 2.0;
  }

  public setCharacterAndCustomization(
    characterId: string,
    customizations: Record<string, CharacterCustomization>
  ) {
    const changedChar = this.selectedCharId !== characterId;
    this.selectedCharId = characterId;
    this.customizations = customizations;

    const charDef = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this.playerMaxHp = charDef.stats.health;
    this.playerHp = Math.min(this.playerHp, this.playerMaxHp);
    if (changedChar) {
      this.playerHp = this.playerMaxHp;
      this.playerMaxStamina = charDef.stats.stamina;
      this.playerStamina = this.playerMaxStamina;
      this.clearConfirmSquadLineup();
      this.ensureCinematicSetBuilt(characterId);
      this.showcaseIntroDuration = charDef.cinematic.durationSec;
      this.showcaseIntroElapsed = 0;
      this.showcaseIntroActive = true;
      this.showcaseIntroTimer = charDef.cinematic.durationSec;
      this.showcaseCameraFocus = 'full';
      this.showcaseAngle = 0.14;
      this.showcaseAutoSpinPaused = 0;
    }

    this.rebuildPlayerModel();
    this.rebuildShowcaseCharacter();
    if (changedChar) {
      this.spawnCrewMembers();
    }
  }

  public setEquippedWeapon(
    weaponId: string,
    weaponLevels: Record<string, number>,
    weaponCosmetics?: Record<string, WeaponCosmeticId>,
    instant = false
  ) {
    const nextCosmetics = weaponCosmetics ? { ...weaponCosmetics } : this.weaponCosmetics;
    const changedWeapon = this.equippedWeaponId !== weaponId;
    if (!instant && this.mode === 'playing' && changedWeapon) {
      this.pendingWeaponSwap = {
        weaponId,
        levels: { ...weaponLevels },
        cosmetics: nextCosmetics,
      };
      this.weaponSwitchTimer = 0.38;
      this.reloading = false;
      gameAudio.playWeaponSwitch();
      return;
    }
    this.applyWeaponLoadoutNow(weaponId, weaponLevels, nextCosmetics);
  }

  private applyWeaponLoadoutNow(
    weaponId: string,
    weaponLevels: Record<string, number>,
    weaponCosmetics: Record<string, WeaponCosmeticId>
  ) {
    this.equippedWeaponId = weaponId;
    this.weaponLevels = { ...weaponLevels };
    this.weaponCosmetics = { ...weaponCosmetics };
    const eq = EQUIPMENT.find((e) => e.id === weaponId) || EQUIPMENT[0];
    const lvl = weaponLevels[weaponId] || 1;
    const cos = weaponCosmetics[weaponId] || 'matte_black';
    this.maxAmmo = eq.slot === 'melee' ? 999 : eq.magSize + (lvl - 1) * 4;
    this.ammo = Math.min(this.maxAmmo, this.maxAmmo);
    this.reloading = false;
    this.reloadDuration = eq.reloadTime;

    if (this.playerRig) {
      equipWeaponOnRig(this.playerRig, eq.category, cos, lvl);
    }
    if (this.showcaseRig) {
      equipWeaponOnRig(this.showcaseRig, eq.category, cos, lvl);
    }
    this.rebuildFirstPersonViewmodel();
  }

  private rebuildFirstPersonViewmodel() {
    while (this.fpRigRoot.children.length > 0) {
      this.fpRigRoot.remove(this.fpRigRoot.children[0]);
    }
    const eq = EQUIPMENT.find((e) => e.id === this.equippedWeaponId) || EQUIPMENT[0];
    const lvl = this.weaponLevels[eq.id] || 1;
    const cos = this.weaponCosmetics[eq.id] || 'matte_black';
    const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    const custom = this.customizations[def.id] || { outfitIndex: 0, hairIndex: 0, accessoryIndex: 0 };
    const outfit = def.outfitPresets[custom.outfitIndex % def.outfitPresets.length] || def.outfitPresets[0];

    this.fpViewmodel = createFirstPersonViewmodel(eq.category, cos, lvl, def.skinColor, outfit.torso);
    this.fpViewmodel.container.visible = true;
    this.fpRigRoot.add(this.fpViewmodel.container);
    this.syncActorVisibility();
  }

  public setObjectiveLandmark(landmarkId: string) {
    this.objectiveLandmarkId = landmarkId;
    const lm = LANDMARKS.find((l) => l.id === landmarkId);
    if (lm) {
      this.objectiveBeacon.position.set(lm.x, 14, lm.z);
    }
  }

  public setCrewCommand(cmd: CrewCommand) {
    this.crewCommand = cmd;
    const sample = this.crew.find((c) => c.alive);
    if (sample) {
      const def = CHARACTERS.find((c) => c.id === sample.id);
      const lines: Record<CrewCommand, string> = {
        follow: 'Copy that—falling in behind you!',
        stay: 'Holding this position. Call when you move.',
        search: 'Spreading out to scavenge nearby supplies.',
        shelter: 'Heading back to Outpost Haven to fortify.',
        protect: 'Forming a defensive ring—nobody gets past us!',
      };
      if (def) this.callbacks.onDialogue(def.id, lines[cmd]);
    }
  }

  public setSettings(next: GameSettings) {
    const camChanged = this.cameraMode !== next.cameraMode;
    const vehCamChanged = this.vehicleCameraMode !== (next.vehicleCameraMode || 'exterior');
    this.settings = { ...next };
    this.cameraMode = next.cameraMode;
    this.vehicleCameraMode = next.vehicleCameraMode || 'exterior';
    this.applyGraphicsQuality(next.graphics);
    this.syncVehicleInteriorVisibility();
    if ((camChanged || vehCamChanged) && this.mode === 'playing') {
      this.snapGameplayCamera();
    }
    gameAudio.setVolumes(next.sfxVolume, next.musicVolume, next.dialogueVolume);
  }

  public toggleCameraMode(): CameraMode {
    if (this.activeVehicle) {
      this.toggleVehicleCamera();
      return this.cameraMode;
    }
    if (this.playerTurned) {
      this.cameraMode = 'third_person';
      this.syncActorVisibility();
      this.callbacks.onCameraModeChanged?.(this.cameraMode);
      return this.cameraMode;
    }
    this.cameraMode = this.cameraMode === 'third_person' ? 'first_person' : 'third_person';
    this.settings = { ...this.settings, cameraMode: this.cameraMode };
    this.syncActorVisibility();
    if (this.mode === 'playing') {
      this.snapGameplayCamera();
    }
    this.callbacks.onCameraModeChanged?.(this.cameraMode);
    return this.cameraMode;
  }

  public toggleVehicleCamera(): VehicleCameraMode {
    this.vehicleCameraMode = this.vehicleCameraMode === 'exterior' ? 'interior' : 'exterior';
    this.settings = { ...this.settings, vehicleCameraMode: this.vehicleCameraMode };
    this.syncVehicleInteriorVisibility();
    if (this.mode === 'playing') {
      if (this.activeVehicle && this.vehicleCameraMode === 'interior') {
        this.camYaw = this.activeVehicle.rotY + Math.PI;
        this.camPitch = 0.04;
      }
      this.snapGameplayCamera();
    }
    this.callbacks.onVehicleCameraChanged?.(this.vehicleCameraMode);
    return this.vehicleCameraMode;
  }

  private syncActorVisibility() {
    const isPlaying = this.mode === 'playing';
    const showThirdPersonBody =
      isPlaying &&
      (this.activeVehicle
        ? this.vehicleCameraMode === 'exterior'
        : this.cameraMode === 'third_person' || this.playerTurned);

    if (this.playerRig) {
      this.playerRig.root.visible =
        showThirdPersonBody && (this.playerTurned || !this.customPlayerGlb);
    }
    if (this.customPlayerGlb) {
      this.customPlayerGlb.root.visible = showThirdPersonBody && !this.playerTurned;
    }
    const eq = EQUIPMENT_BY_ID.get(this.equippedWeaponId) || EQUIPMENT[0];
    const scopedMarksman =
      this.cameraMode === 'first_person' && eq.category === 'marksman' && this.aimBlend > 0.72;
    if (this.fpViewmodel) {
      this.fpViewmodel.container.visible = true;
    }
    this.fpRigRoot.visible =
      isPlaying &&
      this.cameraMode === 'first_person' &&
      !this.activeVehicle &&
      !this.playerTurned &&
      !scopedMarksman;
  }

  private computeVehicleInteriorCamera(
    v: VehicleEntity,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3
  ) {
    const seatIdx = Math.max(0, this.localSeatIndex);
    const seatSpec = v.rig.seatSpecs[seatIdx] || v.rig.seatSpecs[0];
    const localEyeX = this.localSeatIndex > 0 ? seatSpec.hipPos.x : v.rig.interiorCamAnchor.x;
    const localEyeZ =
      this.localSeatIndex > 0
        ? seatSpec.hipPos.z + (seatSpec.role === 'bed_gunner' ? 0 : 0.08)
        : v.rig.interiorCamAnchor.z;
    const seatedScale = computeSeatedScaleForSeat(
      this.playerRig?.baseHeightScale ?? 1.0,
      seatSpec
    );
    const localEyeY =
      this.localSeatIndex > 0
        ? seatSpec.role === 'bed_gunner'
          ? seatSpec.floorY + 1.48
          : seatSpec.hipPos.y + 0.82 * seatedScale
        : v.rig.interiorCamAnchor.y;

    // Transform through chassisGroup so camera stays locked to suspension pitch/roll & dashboard!
    v.rig.root.updateMatrixWorld(true);
    outPos.set(localEyeX, localEyeY, localEyeZ);
    v.rig.chassisGroup.localToWorld(outPos);

    if (this.localSeatIndex > 0) {
      outLook.set(
        outPos.x - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 18,
        outPos.y - Math.sin(this.camPitch) * 18,
        outPos.z - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 18
      );
    } else {
      // Allow smooth cockpit head-turn look offset around vehicle forward heading
      const baseYaw = v.rotY + Math.PI;
      const yawOffset = THREE.MathUtils.clamp(
        Math.atan2(Math.sin(this.camYaw - baseYaw), Math.cos(this.camYaw - baseYaw)),
        -1.22,
        1.22
      );
      const lookYaw = v.rotY - yawOffset;
      const lookPitch = THREE.MathUtils.clamp(this.camPitch, -0.34, 0.36);
      outLook.set(
        outPos.x + Math.sin(lookYaw) * Math.cos(lookPitch) * 24,
        outPos.y - Math.sin(lookPitch) * 24 - 0.08,
        outPos.z + Math.cos(lookYaw) * Math.cos(lookPitch) * 24
      );
    }
  }

  private snapGameplayCamera() {
    if (this.activeVehicle && this.vehicleCameraMode === 'interior') {
      this.computeVehicleInteriorCamera(this.activeVehicle, _v1, _v2);
      this.camPos.copy(_v1);
      this.camLook.copy(_v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
    } else if (this.cameraMode === 'first_person' && !this.activeVehicle && !this.playerTurned) {
      const eyeH = THREE.MathUtils.lerp(1.66, 1.12, this.crouchBlend);
      _v1.set(this.playerX, this.playerY + eyeH, this.playerZ);
      _v2.set(
        this.playerX - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 14,
        this.playerY + eyeH - Math.sin(this.camPitch) * 14,
        this.playerZ - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 14
      );
      this.camPos.copy(_v1);
      this.camLook.copy(_v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
    } else {
      const vehFocusX = this.activeVehicle ? this.activeVehicle.x : this.playerX;
      const vehFocusZ = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
      const camDist = this.activeVehicle ? 9.0 : THREE.MathUtils.lerp(4.45, 2.25, this.aimBlend);
      const baseHeight = this.activeVehicle
        ? 3.45
        : THREE.MathUtils.lerp(1.92, 1.62, this.aimBlend) - this.crouchBlend * 0.42;
      const shoulderOffset = this.activeVehicle ? 0 : THREE.MathUtils.lerp(0.62, 0.84, this.aimBlend);
      const rightX = Math.cos(this.camYaw) * shoulderOffset;
      const rightZ = -Math.sin(this.camYaw) * shoulderOffset;
      _v1.set(
        vehFocusX + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist + rightX,
        Math.max(0.72, this.playerY + baseHeight + Math.sin(this.camPitch) * camDist * 0.68),
        vehFocusZ + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist + rightZ
      );
      const lookTargetY = this.activeVehicle
        ? 1.45 - Math.sin(this.camPitch) * 2.5
        : 1.52 - this.crouchBlend * 0.42 - Math.sin(this.camPitch) * 3.4;
      _v2.set(
        vehFocusX - Math.sin(this.camYaw) * 12 + rightX * 0.72,
        this.playerY + lookTargetY,
        vehFocusZ - Math.cos(this.camYaw) * 12 + rightZ * 0.72
      );
      const originX = vehFocusX;
      const originY = this.playerY + (this.activeVehicle ? 1.85 : 1.55);
      const originZ = vehFocusZ;
      for (let s = 1; s <= 6; s++) {
        const frac = s / 6;
        const tx = originX + (_v1.x - originX) * frac;
        const ty = originY + (_v1.y - originY) * frac;
        const tz = originZ + (_v1.z - originZ) * frac;
        if (this.isPointBlockedBySolidWall(tx, ty, tz)) {
          const safeFrac = Math.max(0.2, (s - 1.1) / 6);
          _v1.set(
            originX + (_v1.x - originX) * safeFrac,
            originY + (_v1.y - originY) * safeFrac,
            originZ + (_v1.z - originZ) * safeFrac
          );
          break;
        }
      }
      this.camPos.copy(_v1);
      this.camLook.copy(_v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
    }
    this.camera.updateMatrixWorld(true);
  }

  private syncVehicleInteriorVisibility() {
    for (const v of this.vehicles) {
      const inInterior = this.activeVehicle === v && this.vehicleCameraMode === 'interior';
      // Keep interior dashboard & steering wheel visible from exterior too so seated drivers visibly hold the wheel
      v.rig.dashboardGroup.visible = true;
      v.rig.windshieldMesh.visible = !inInterior;
    }
    this.syncActorVisibility();
  }

  private seatCharacterInVehicle(
    rig: ArticulatedHumanRig,
    veh: VehicleEntity,
    seatSpecIndex: number,
    timeSec: number,
    visible: boolean
  ) {
    const clampedIdx = THREE.MathUtils.clamp(seatSpecIndex, 0, veh.rig.seatSpecs.length - 1);
    const seatSpec = veh.rig.seatSpecs[clampedIdx] || veh.rig.seatSpecs[0];
    if (rig.root.parent !== veh.rig.chassisGroup) {
      veh.rig.chassisGroup.add(rig.root);
    }
    applyVehicleSeatPose(
      rig,
      seatSpec,
      veh.steeringAngle,
      timeSec,
      veh.rig.turretGroup?.rotation.y ?? 0
    );
    rig.root.visible = visible;
  }

  private unseatCharacterToScene(rig: ArticulatedHumanRig) {
    if (rig.root.parent !== this.scene) {
      this.scene.add(rig.root);
    }
    resetStandingCharacterRig(rig);
  }

  public setMultiplayerSession(inRoom: boolean, playerId: string | null) {
    this.inMultiplayerRoom = inRoom;
    this.localPlayerId = playerId;
    if (!inRoom) {
      if (this.playerTurned) {
        this.respawnFromTurned();
      }
      this.pendingVehicleEnterId = null;
      this.autoHordeTriggerTimer = 0;
      for (const v of this.vehicles) {
        v.driverId = null;
        v.driverName = null;
        v.occupants = [];
        v.netTargetX = undefined;
        v.netTargetZ = undefined;
        v.netTargetRotY = undefined;
      }
      if (this.activeVehicle) {
        this.localSeatIndex = 0;
      } else {
        this.localSeatIndex = -1;
      }
    }
  }

  public handleVehicleEnterRejected(vehicleId: string) {
    if (this.pendingVehicleEnterId === vehicleId) {
      this.pendingVehicleEnterId = null;
    }
    if (this.activeVehicle && this.activeVehicle.id === vehicleId) {
      this.dismountVehicleLocal(false);
    }
  }

  public syncRoomVehicles(states: MultiplayerVehicleState[]) {
    for (const s of states) {
      const v = this.vehicles.find((veh) => veh.id === s.id);
      if (!v) continue;

      const prevDriverId = v.driverId;
      v.driverId = s.driverId;
      v.driverName = s.driverName;
      v.maxSeats = s.maxSeats || v.maxSeats;
      v.occupants = [...s.occupants];
      v.passengers = s.occupants
        .filter((o) => o.playerId !== this.localPlayerId)
        .map((o) => (o.seatIndex === 0 ? `${o.username} (Driver)` : o.username));

      const myOcc = this.localPlayerId
        ? s.occupants.find((o) => o.playerId === this.localPlayerId)
        : undefined;

      if (myOcc) {
        if (this.pendingVehicleEnterId === v.id) {
          this.pendingVehicleEnterId = null;
        }
        if (this.activeVehicle !== v) {
          this.boardVehicleLocal(v, myOcc.seatIndex, false);
        } else {
          if (this.localSeatIndex !== 0 && myOcc.seatIndex === 0) {
            this.callbacks.onDialogue(
              this.selectedCharId,
              `You're behind the wheel of the ${v.name} now—drive!`
            );
          }
          this.localSeatIndex = myOcc.seatIndex;
        }
      } else if (
        this.activeVehicle === v &&
        this.inMultiplayerRoom &&
        this.pendingVehicleEnterId !== v.id
      ) {
        this.dismountVehicleLocal(false);
      }

      // Remote-driven vehicle state interpolation
      if (s.driverId !== this.localPlayerId) {
        const distDiff = Math.hypot(s.x - v.x, s.z - v.z);
        if (distDiff > 24 || (prevDriverId === null && s.driverId === null && distDiff > 2)) {
          v.x = s.x;
          v.z = s.z;
          v.rotY = s.rotY;
          v.rig.root.position.set(v.x, 0, v.z);
          v.rig.root.rotation.y = v.rotY;
        }
        v.netTargetX = s.x;
        v.netTargetZ = s.z;
        v.netTargetRotY = s.rotY;
        v.speed = s.speed;
        v.steeringAngle = s.steeringAngle;
        v.fuel = s.fuel;
        v.durability = s.durability;
        v.handbrake = s.handbrake;
      }

      // Auto-trigger a dramatic packed zombie horde when 2+ players ride together in multiplayer!
      if (
        this.inMultiplayerRoom &&
        s.occupants.length >= 2 &&
        this.activeVehicle === v &&
        !this.packedHordeActive &&
        !this.autoHordeDone &&
        this.autoHordeTriggerTimer <= 0
      ) {
        this.autoHordeTriggerTimer = 3.5;
      }
    }
  }

  public requestPackedHordeEscape() {
    if (this.mode !== 'playing') return;
    const baseAngle = this.activeVehicle ? this.activeVehicle.rotY + Math.PI : this.camYaw;
    const spawnDist = 34;
    let cx = THREE.MathUtils.clamp(this.playerX + Math.sin(baseAngle) * spawnDist, -142, 142);
    let cz = THREE.MathUtils.clamp(this.playerZ + Math.cos(baseAngle) * spawnDist, -142, 142);
    if (Math.hypot(cx - -60, cz - 60) < 26) {
      cx = THREE.MathUtils.clamp(cx + 34, -142, 142);
      cz = THREE.MathUtils.clamp(cz - 28, -142, 142);
    }

    if (this.inMultiplayerRoom && this.callbacks.onPackedHordeTriggered) {
      this.callbacks.onPackedHordeTriggered(cx, cz, 40);
    } else {
      this.spawnPackedEscapeHorde(cx, cz, 40);
    }
  }

  public spawnPackedEscapeHorde(
    centerX?: number,
    centerZ?: number,
    count = 40,
    triggeredBy?: string,
    seed = 1
  ) {
    // Clear older stray non-boss roamers if needed to stay buttery smooth while spawning a dense packed wall
    while (this.zombies.length > 54) {
      const idx = this.zombies.findIndex((z) => z.archetype !== 'boss' && z.role !== 'shelter_raider');
      if (idx === -1) break;
      this.scene.remove(this.zombies[idx].rig.root);
      this.zombies.splice(idx, 1);
    }

    const baseAngle = this.activeVehicle ? this.activeVehicle.rotY + Math.PI : this.camYaw;
    let cx =
      centerX !== undefined
        ? centerX
        : THREE.MathUtils.clamp(this.playerX + Math.sin(baseAngle) * 34, -142, 142);
    let cz =
      centerZ !== undefined
        ? centerZ
        : THREE.MathUtils.clamp(this.playerZ + Math.cos(baseAngle) * 34, -142, 142);
    if (Math.hypot(cx - -60, cz - 60) < 25) {
      cx = THREE.MathUtils.clamp(cx + 32, -142, 142);
    }

    const hordeId = `escape_horde_${Date.now().toString(36)}`;
    let spawned = 0;
    const total = Math.max(24, Math.min(48, count));
    const dirToPlayer = Math.atan2(this.playerX - cx, this.playerZ - cz);

    for (let i = 0; i < total; i++) {
      // Deterministic-feeling tight spiral pack so the horde forms a terrifying packed crowd!
      const ringT = i / total;
      const angle = i * 2.39996 + (seed % 17) * 0.1;
      const radius = 1.6 + Math.sqrt(ringT) * 10.5;
      const sx = THREE.MathUtils.clamp(cx + Math.cos(angle) * radius, -155, 155);
      const sz = THREE.MathUtils.clamp(cz + Math.sin(angle) * radius, -155, 155);

      let arch: ZombieArchetype = 'normal';
      if (i === 0) arch = 'boss';
      else if (i % 7 === 0) arch = 'bloater';
      else if (i % 5 === 0) arch = 'strong';
      else if (i % 4 === 0) arch = 'armoured';
      else if (i % 2 === 0) arch = 'fast';

      this.spawnOneZombie(arch, sx, sz, {
        role: 'street_horde',
        hordeGroupId: hordeId,
        homeX: cx,
        homeZ: cz,
        wanderAngle: dirToPlayer,
      });
      const z = this.zombies[this.zombies.length - 1];
      if (z) {
        z.alertTimer = 75;
      }
      spawned++;
    }

    this.packedHordeActive = true;
    this.packedHordeId = hordeId;
    this.packedHordeTotal = spawned;
    this.packedHordeCenterX = cx;
    this.packedHordeCenterZ = cz;
    this.autoHordeDone = true;

    gameAudio.unlock();
    gameAudio.playBossRoar();
    this.callbacks.onDialogue(
      this.selectedCharId,
      triggeredBy
        ? `PACKED MEGA-HORDE SPOTTED (${triggeredBy})! Everyone pile into the same vehicle and floor it!`
        : `PACKED MEGA-HORDE RIGHT BEHIND US! Get in the vehicle together and punch the gas to escape!`
    );
  }

  public setAiming(active: boolean) {
    if (this.activeVehicle) {
      this.isAiming = false;
      return;
    }
    this.isAiming = active;
  }

  public toggleAiming(): boolean {
    if (this.activeVehicle) return false;
    this.isAiming = !this.isAiming;
    return this.isAiming;
  }

  public setCrouching(active: boolean) {
    if (this.activeVehicle) {
      this.isCrouching = false;
      return;
    }
    this.isCrouching = active;
  }

  public toggleCrouch(): boolean {
    if (this.activeVehicle) return false;
    this.isCrouching = !this.isCrouching;
    gameAudio.playCrouchRustle();
    return this.isCrouching;
  }

  public setVehicleControlInput(partial: Partial<VehicleControlInput>) {
    this.vehicleControlInput = { ...this.vehicleControlInput, ...partial };
  }

  public honkHorn() {
    if (!this.activeVehicle) return;
    gameAudio.unlock();
    gameAudio.playVehicleHorn();
    // Honking calls any nearby alive squadmates right into open seats in your getaway car!
    if (!this.inMultiplayerRoom) {
      this.boardNearbyCrewIntoVehicle(this.activeVehicle, 28);
    }
  }

  private boardNearbyCrewIntoVehicle(veh: VehicleEntity, maxDist: number) {
    const seatCap = veh.rig.passengerSeats.length;
    const usedSeats = new Set<number>();
    for (const c of this.crew) {
      if (c.alive && c.inVehicleId === veh.id && c.seatIndex >= 0) {
        usedSeats.add(c.seatIndex);
      }
    }
    if (usedSeats.size >= seatCap) return;

    const candidates = this.crew
      .filter((c) => c.alive && !c.inVehicleId && Math.hypot(c.x - veh.x, c.z - veh.z) <= maxDist)
      .sort(
        (a, b) =>
          Math.hypot(a.x - veh.x, a.z - veh.z) - Math.hypot(b.x - veh.x, b.z - veh.z)
      );

    for (const c of candidates) {
      let openSeat = -1;
      for (let s = 0; s < seatCap; s++) {
        if (!usedSeats.has(s)) {
          openSeat = s;
          break;
        }
      }
      if (openSeat === -1) break;
      usedSeats.add(openSeat);
      c.inVehicleId = veh.id;
      c.seatIndex = openSeat;
      c.watchtowerIndex = -1;
      const def = CHARACTERS.find((ch) => ch.id === c.id);
      if (def && !veh.passengers.includes(def.name)) {
        veh.passengers.push(def.name);
      }
    }
  }

  public applyShelterUpgrades(upgrades: Record<string, number>) {
    this.shelterUpgrades = { ...upgrades };
    this.rebuildShelterStructures();
  }

  public setEventMemory(events: string[], wavesSurvived = 0) {
    this.eventMemory = [...events].slice(-12);
    this.hordeWaveNumber = Math.max(this.hordeWaveNumber, wavesSurvived);
  }

  /** Trigger a full 10-stage Shelter Defence Mission immediately or automatically */
  public triggerShelterHordeAttack() {
    if (this.shelterPhase !== 'calm' && this.shelterPhase !== 'assessment') return;
    this.hordeWaveNumber++;
    const isNight = this.timeOfDay < 5.5 || this.timeOfDay > 19.5;
    const alarmLvl = this.shelterUpgrades.alarms || 0;

    // Pick 1–3 approach directions scaling with wave & night
    const allDirs: CompassDirection[] = ['south', 'east', 'north', 'west'];
    const dirCount = Math.min(allDirs.length, this.hordeWaveNumber === 1 ? 2 : isNight ? 3 : 2 + (this.hordeWaveNumber % 2));
    const shuffled = [...allDirs].sort(() => Math.random() - 0.5);
    this.hordeApproachDirs = shuffled.slice(0, dirCount);
    this.cinematicWarnDir = this.hordeApproachDirs[0];

    const mobileScale = this.isMobileDevice || this.isSoftwareGl || this.settings.graphics === 'low' ? 0.65 : 1.0;
    const baseWaveCount = Math.round((14 + this.hordeWaveNumber * 5 + (isNight ? 5 : 0)) * mobileScale);
    this.hordeTotalInWave = Math.max(10, Math.min(36, baseWaveCount));
    this.hordeRemainingToSpawn = this.hordeTotalInWave;
    this.hordeKillsInWave = 0;
    this.hordeBossesKilledInWave = 0;
    this.hordeBossActive = false;
    this.hordeBossSpawnedInWave = false;
    this.hordeSpawnInterval = 0.25;
    this.lastAttackSummary = null;
    this.hordeStartTotalHp =
      this.shelterAreas.gateHp +
      this.shelterAreas.wallsHp +
      this.shelterAreas.medicalHp +
      this.shelterAreas.storageHp;

    // Stage 1: Perimeter Alarm Klaxon & Early Warning
    this.shelterPhase = 'warning';
    this.warningTimer = 4.2 + alarmLvl * 2.5;
    gameAudio.playShelterAlarm();

    const dirLabel = this.hordeApproachDirs.map((d) => d.toUpperCase()).join(' & ');
    const caller =
      this.selectedCharId === 'swisha'
        ? 'patrice'
        : 'swisha';
    const alarmMsg =
      alarmLvl > 0
        ? `PERIMETER ALARM! Motion sensors picked up a massive horde marching from the ${dirLabel}! Everyone to battle stations—hold Outpost Haven!`
        : `INCOMING HORDE! Huge pack closing on Outpost Haven from the ${dirLabel}! Fall back to the gates and defend the shelter!`;
    this.callbacks.onDialogue(caller, alarmMsg);

    // Pre-spawn leading vanguard along approach roads so cinematic warning camera sees them marching!
    const vanguardCount = Math.min(6, this.hordeRemainingToSpawn);
    for (let i = 0; i < vanguardCount; i++) {
      const dir = this.hordeApproachDirs[i % this.hordeApproachDirs.length];
      this.spawnShelterRaider(dir, i === 0 && (this.hordeWaveNumber >= 2 || isNight));
      this.hordeRemainingToSpawn--;
    }
  }

  public skipHordeWarningCinematic() {
    if (this.shelterPhase === 'cinematic_warning') {
      this.cinematicWarnTimer = 0;
      this.shelterPhase = 'under_attack';
    }
  }

  public dismissShelterAssessment() {
    if (this.shelterPhase === 'assessment') {
      this.shelterPhase = 'calm';
      this.nextHordeTimer = 135;
    }
  }

  public rallyCrewToShelter() {
    this.crewCommand = 'shelter';
    this.callbacks.onDialogue(
      this.selectedCharId === 'swisha' ? 'pranyx' : 'swisha',
      'Copy! All eleven falling back to Outpost Haven—manning the gates and watchtowers!'
    );
  }

  /** Repairs damaged shelter gates, walls, medical station & resource storage */
  public repairShelter(full = true): number {
    const a = this.shelterAreas;
    const totalMax = a.gateMaxHp + a.wallsMaxHp + a.medicalMaxHp + a.storageMaxHp;
    const before = a.gateHp + a.wallsHp + a.medicalHp + a.storageHp;
    if (before >= totalMax - 1) return 0;

    if (full) {
      a.gateHp = a.gateMaxHp;
      a.wallsHp = a.wallsMaxHp;
      a.medicalHp = a.medicalMaxHp;
      a.storageHp = a.storageMaxHp;
      a.breachedDirections = [];
    } else {
      a.gateHp = Math.min(a.gateMaxHp, a.gateHp + a.gateMaxHp * 0.45);
      a.wallsHp = Math.min(a.wallsMaxHp, a.wallsHp + a.wallsMaxHp * 0.45);
      a.medicalHp = Math.min(a.medicalMaxHp, a.medicalHp + a.medicalMaxHp * 0.45);
      a.storageHp = Math.min(a.storageMaxHp, a.storageHp + a.storageMaxHp * 0.45);
      if (a.gateHp > a.gateMaxHp * 0.3 && a.wallsHp > a.wallsMaxHp * 0.3) {
        a.breachedDirections = [];
      }
    }

    if (this.shelterGatePanel) {
      this.shelterGatePanel.rotation.y = 0;
      this.shelterGatePanel.rotation.z = 0;
    }
    gameAudio.playRepairWeld();
    this.callbacks.onDialogue(
      this.selectedCharId === 'patrice' ? 'lewis' : 'patrice',
      'Welds are holding and the gates are bolted shut again. Outpost Haven is ready for the next wave.'
    );
    return Math.round(((totalMax - before) / totalMax) * 100);
  }

  public setVehicleUpgradeLevel(level: number) {
    this.vehicleUpgradeLevel = level;
  }

  public healPlayer(hpAmt: number, foodAmt = 0, waterAmt = 0, slowInf = 0, cure = false) {
    if (this.playerTurned) return;
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + hpAmt);
    this.hunger = Math.min(100, this.hunger + foodAmt);
    this.thirst = Math.min(100, this.thirst + waterAmt);
    if (slowInf > 0 && this.playerInfected) {
      this.playerInfectionTimer = Math.min(360, this.playerInfectionTimer + slowInf);
    }
    if (cure) {
      this.playerInfected = false;
      this.playerInfectionTimer = 0;
    }
  }

  /** Cleanly respawns the local player at Outpost Haven Base with zero visibility/pose/camera glitches */
  private respawnPlayerAtBase(rebuildRig: boolean) {
    // CRITICAL: Dismount FIRST so dismountVehicleLocal does not overwrite our respawn coordinates!
    if (this.activeVehicle) {
      this.dismountVehicleLocal(true);
    }
    this.playerTurned = false;
    this.playerInfected = false;
    this.playerInfectionTimer = 0;
    this.soloTurnedRespawnTimer = 0;
    this.biteBloodAlpha = 0;
    this.cameraShake = 0;
    this.playerHp = this.playerMaxHp;
    this.playerStamina = this.playerMaxStamina;
    this.playerX = -60;
    this.playerY = 0;
    this.playerZ = 62.5;
    this.playerVelY = 0;
    this.playerFallPeakY = 0;
    this.playerRotY = 0;
    this.camYaw = Math.PI;
    this.camPitch = 0.14;
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.isAiming = false;
    this.aimBlend = 0;
    this.mouseDown = false;
    this.semiAutoFired = false;
    this.reloading = false;
    this.reloadTimer = 0;
    this.dodgeTimer = 0;
    this.meleeSwingTimer = 0;
    this.grenadeThrowAnimTimer = 0;
    this.aimHoldTimer = 0;
    this.ammo = this.maxAmmo;
    this.respawnInvulnTimer = 2.0;

    if (this.preTurnCameraMode) {
      const restored = this.preTurnCameraMode;
      this.preTurnCameraMode = null;
      this.cameraMode = restored;
      this.settings = { ...this.settings, cameraMode: restored };
      this.callbacks.onCameraModeChanged?.(restored);
    }

    if (rebuildRig || !this.playerRig) {
      this.rebuildPlayerModel();
    } else {
      this.unseatCharacterToScene(this.playerRig);
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.set(0, this.playerRotY, 0);
      if (this.playerRig.statusHalo) {
        (this.playerRig.statusHalo.material as THREE.MeshBasicMaterial).opacity = 0;
      }
      this.playerRig.root.updateMatrixWorld(true);
    }
    if (this.customPlayerGlb) {
      this.customPlayerGlb.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.customPlayerGlb.root.rotation.set(0, this.playerRotY, 0);
    }
    this.syncVehicleInteriorVisibility();
    this.snapGameplayCamera();
  }

  /** Called when multiplayer teammates find & eliminate this player's turned zombie body (or solo auto-respawn) */
  public respawnFromTurned(killerName?: string) {
    const wasTurned = this.playerTurned;
    this.respawnPlayerAtBase(true);
    if (wasTurned) {
      this.callbacks.onDialogue(
        'swisha',
        killerName
          ? `${killerName} put down your turned body! You respawned cured back at Outpost Haven.`
          : 'You succumbed to the virus and respawned cured back at Outpost Haven Base.'
      );
    }
  }

  /** Transforms the uncured infected local player into a shambling zombie! */
  private turnLocalPlayerIntoZombie() {
    if (this.playerTurned) return;
    this.playerTurned = true;
    this.playerInfected = true;
    this.playerInfectionTimer = 0;
    this.playerHp = 0;
    this.biteBloodAlpha = 1.0;
    this.cameraShake = Math.max(this.cameraShake, 0.72);
    this.reloading = false;
    this.mouseDown = false;
    this.isAiming = false;
    this.turnedGrowlTimer = 2.4;

    if (this.activeVehicle) {
      this.dismountVehicleLocal(true);
    }

    gameAudio.playTurnedTransformScream();
    this.spawnBloodSpray(this.playerX, this.playerY + 1.25, this.playerZ, 20);

    // Swap local visual rig to a feral Zombie rig so the player literally sees their turned body!
    if (this.playerRig) {
      this.playerRig.root.removeFromParent();
    }
    const zRig = createZombieModel('fast', this.getModelMaps());
    if (zRig.statusHalo) {
      const mat = zRig.statusHalo.material as THREE.MeshBasicMaterial;
      mat.color.set('#ef4444');
      mat.opacity = 0.92;
    }
    zRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    zRig.root.rotation.y = this.playerRotY;
    zRig.root.visible = true;
    this.scene.add(zRig.root);
    this.playerRig = zRig;
    if (this.preTurnCameraMode === null) {
      this.preTurnCameraMode = this.cameraMode;
    }
    this.cameraMode = 'third_person';
    this.settings = { ...this.settings, cameraMode: 'third_person' };
    this.syncActorVisibility();
    this.snapGameplayCamera();
    this.callbacks.onCameraModeChanged?.('third_person');

    if (this.inMultiplayerRoom) {
      this.soloTurnedRespawnTimer = 0;
      this.callbacks.onLocalTurned?.();
      this.callbacks.onDialogue(
        'vincent',
        'You turned into a ZOMBIE! Your team must track you down and eliminate your turned body so you can respawn!'
      );
    } else {
      this.soloTurnedRespawnTimer = 4.2;
      this.callbacks.onDialogue(
        'vincent',
        'The infection took over — you turned into a zombie! Respawning back at Outpost Haven...'
      );
    }
  }

  public cureCrewById(crewId: string) {
    const member = this.crew.find((c) => c.id === crewId);
    if (member) {
      member.infected = false;
      member.infectionTimer = 0;
      member.hp = member.maxHp;
      if (member.rig.statusHalo) {
        (member.rig.statusHalo.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }
  }

  public triggerStoryCrewInfection() {
    // Infect Samantha (or first alive crew member if player IS Samantha) for Mission 6 drama
    const target =
      this.crew.find((c) => c.id === 'samantha' && c.alive) ||
      this.crew.find((c) => c.alive);
    if (target && !target.infected) {
      target.infected = true;
      target.infectionTimer = 300; // 5 minutes real-time to reach St. Mercy Hospital
      gameAudio.playInfectionWarning();
    }
  }

  public restAtShelter() {
    this.playerHp = this.playerMaxHp;
    this.playerStamina = this.playerMaxStamina;
    this.timeOfDay = 8.5;
    this.dayCount++;
    for (const c of this.crew) {
      if (c.alive) c.hp = c.maxHp;
    }
  }

  public serviceActiveVehicle(fuelAmt: number, repairAmt: number): boolean {
    const target = this.activeVehicle || this.findClosestVehicle(7.5);
    if (!target) return false;
    target.fuel = Math.min(target.maxFuel, target.fuel + fuelAmt);
    target.durability = Math.min(target.maxDurability, target.durability + repairAmt);
    return true;
  }

  private clearTransientCombatVfx() {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];

    for (const g of this.grenades) {
      this.scene.remove(g.mesh);
    }
    this.grenades = [];

    for (const ex of this.explosions) {
      if (ex.light) ex.light.intensity = 0;
      this.scene.remove(ex.flashMesh, ex.fireballMesh, ex.shockwaveMesh);
      (ex.flashMesh.material as THREE.Material).dispose();
      (ex.fireballMesh.material as THREE.Material).dispose();
      (ex.shockwaveMesh.material as THREE.Material).dispose();
      for (const sm of ex.smokeMeshes) {
        this.scene.remove(sm.mesh);
        (sm.mesh.material as THREE.Material).dispose();
      }
      for (const dm of ex.debrisMeshes) {
        this.scene.remove(dm.mesh);
      }
    }
    if (this.explosionLight) this.explosionLight.intensity = 0;
    this.explosions = [];

    for (const sc of this.scorchMarks) {
      this.scene.remove(sc.mesh);
    }
    this.scorchMarks = [];

    for (const puff of this.muzzleSmokePuffs) {
      this.scene.remove(puff.mesh);
    }
    this.muzzleSmokePuffs = [];

    for (const sp of this.impactParticles) {
      this.scene.remove(sp.mesh);
    }
    this.impactParticles = [];

    for (const sh of this.shellCasings) {
      this.scene.remove(sh.mesh);
    }
    this.shellCasings = [];

    if (this.activeAirdrop) {
      this.scene.remove(this.activeAirdrop.rig.root);
      this.activeAirdrop = null;
    }
  }

  public resetForNewStory() {
    this.clearTransientCombatVfx();
    this.playerX = -60;
    this.playerY = 0;
    this.playerZ = 64;
    this.playerVelY = 0;
    this.playerFallPeakY = 0;
    this.playerRotY = Math.PI;
    this.activeVehicle = null;
    this.playerInfected = false;
    this.playerInfectionTimer = 0;
    this.playerTurned = false;
    this.preTurnCameraMode = null;
    this.soloTurnedRespawnTimer = 0;
    this.respawnInvulnTimer = 0;
    this.biteBloodAlpha = 0;
    this.camYaw = Math.PI;
    this.camPitch = 0.14;
    this.hunger = 100;
    this.thirst = 100;
    this.kills = 0;
    this.dayCount = 1;
    this.timeOfDay = 11.5;
    this.reachedLandmarks.clear();

    this.mouseDown = false;
    this.isAiming = false;
    this.isCrouching = false;
    this.draggingLook = false;
    this.semiAutoFired = false;
    this.keys.clear();
    this.reloading = false;
    this.reloadTimer = 0;
    this.weaponSwitchTimer = 0;
    this.pendingWeaponSwap = null;
    this.fireCooldown = 0;
    this.abilityCooldown = 0;
    this.abilityBuffTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.hitMarkerCrit = false;
    this.nextAirdropTimer = 38;
    this.meleeSwingTimer = 0;
    this.grenadeThrowAnimTimer = 0;
    this.recoilKick = 0;
    this.cameraShake = 0;
    this.muzzleFlashTimer = 0;
    this.aimHoldTimer = 0;
    this.crewCommand = 'follow';
    this.vehicleControlInput = { throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false };

    const charDef = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    this.playerMaxHp = charDef.stats.health;
    this.playerHp = this.playerMaxHp;
    this.playerMaxStamina = charDef.stats.stamina;
    this.playerStamina = this.playerMaxStamina;

    this.shelterUpgrades = {};
    this.vehicleUpgradeLevel = 0;
    this.shelterPhase = 'calm';
    this.hordeWaveNumber = 0;
    this.nextHordeTimer = 95;
    this.warningTimer = 0;
    this.cinematicWarnTimer = 0;
    this.hordeRemainingToSpawn = 0;
    this.hordeTotalInWave = 0;
    this.hordeKillsInWave = 0;
    this.hordeBossesKilledInWave = 0;
    this.hordeBossActive = false;
    this.hordeBossSpawnedInWave = false;
    this.hordeApproachDirs = [];
    this.lastAttackSummary = null;
    this.eventMemory = [];
    this.shelterAreas = {
      gateHp: 320,
      gateMaxHp: 320,
      wallsHp: 420,
      wallsMaxHp: 420,
      medicalHp: 260,
      medicalMaxHp: 260,
      storageHp: 260,
      storageMaxHp: 260,
      breachedDirections: [],
    };
    this.hordeStartTotalHp = 1260;
    this.rebuildShelterStructures();
    this.applyWeaponLoadoutNow('pulse_carbine', {}, { pulse_carbine: 'matte_black' });

    // Reset loot crates
    for (const n of this.lootNodes) {
      n.collected = false;
      n.mesh.visible = true;
    }

    // Reset zombies & dead bodies
    for (const z of this.zombies) {
      this.scene.remove(z.rig.root);
    }
    this.zombies = [];
    for (const dz of this.deadZombiesList) {
      this.scene.remove(dz.rig.root);
    }
    this.deadZombiesList = [];
    this.spawnInitialZombies();

    // Detach any seated characters from old vehicles before removing vehicles
    if (this.playerRig && this.playerRig.root.parent !== this.scene) {
      this.unseatCharacterToScene(this.playerRig);
    }
    for (const vis of this.remoteVisuals.values()) {
      if (vis.rig.root.parent !== this.scene) {
        this.unseatCharacterToScene(vis.rig);
      }
    }

    // Reset vehicles cleanly
    for (const v of this.vehicles) {
      this.scene.remove(v.rig.root);
    }
    this.vehicles = [];
    this.spawnInitialVehicles();

    this.spawnCrewMembers();

    if (this.mode !== 'playing') {
      this.zombies.forEach((z) => {
        z.rig.root.visible = false;
      });
      this.crew.forEach((c) => {
        c.rig.root.visible = false;
      });
    }
  }

  private boardVehicleLocal(veh: VehicleEntity, seatIndex: number, boardAiCrew: boolean) {
    this.activeVehicle = veh;
    this.localSeatIndex = seatIndex;
    this.vehicleThrottleSmooth = 0;
    this.vehicleBrakeSmooth = 0;
    this.isAiming = false;
    this.isCrouching = false;
    const nowSec = performance.now() * 0.001;
    if (this.playerRig) {
      this.seatCharacterInVehicle(
        this.playerRig,
        veh,
        Math.max(0, seatIndex),
        nowSec,
        this.mode === 'playing' && !this.customPlayerGlb && this.vehicleCameraMode === 'exterior'
      );
    }
    this.fpRigRoot.visible = false;

    if (boardAiCrew && !this.inMultiplayerRoom) {
      // Single-player escape: all alive nearby crew pile into ONE getaway car together (up to 5 passengers + driver = 6)!
      veh.passengers = [];
      for (const c of this.crew) {
        if (c.inVehicleId === veh.id) {
          c.inVehicleId = null;
          c.seatIndex = -1;
          this.unseatCharacterToScene(c.rig);
        }
      }
      this.boardNearbyCrewIntoVehicle(veh, 120);
      for (const c of this.crew) {
        if (c.alive && c.inVehicleId === veh.id && c.seatIndex >= 0) {
          this.seatCharacterInVehicle(
            c.rig,
            veh,
            c.seatIndex + 1,
            nowSec,
            this.mode === 'playing'
          );
        }
      }
    }

    if (this.vehicleCameraMode === 'interior') {
      this.camYaw = veh.rotY + Math.PI;
      this.camPitch = 0.04;
    }
    this.syncVehicleInteriorVisibility();
    this.snapGameplayCamera();
    gameAudio.playDoorOpen();
    if (seatIndex === 0) {
      gameAudio.playVehicleIgnition();
    }
  }

  private dismountVehicleLocal(notifyRemote: boolean) {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    const exitSide = this.localSeatIndex === 0 ? 2.65 : -2.65;
    const rawEx = v.x + Math.cos(v.rotY) * exitSide;
    const rawEz = v.z - Math.sin(v.rotY) * exitSide;
    const [safeEx, safeEz] = this.resolveCollision(rawEx, rawEz, 0.55, 0, true, v.id);
    this.playerX = safeEx;
    this.playerZ = safeEz;
    this.playerFallPeakY = 0;
    if (!this.inMultiplayerRoom || this.localSeatIndex === 0) {
      v.speed = 0;
      v.handbrake = false;
    }

    // Dismount AI crew passengers around vehicle & restore standing rig transforms
    let pIdx = 0;
    for (const c of this.crew) {
      if (c.inVehicleId === v.id) {
        c.inVehicleId = null;
        c.seatIndex = -1;
        const side = pIdx % 2 === 0 ? -2.7 : 2.7;
        const back = -1.2 - Math.floor(pIdx / 2) * 1.6;
        c.x = v.x + Math.cos(v.rotY) * side + Math.sin(v.rotY) * back;
        c.z = v.z - Math.sin(v.rotY) * side + Math.cos(v.rotY) * back;
        c.y = 0;
        this.unseatCharacterToScene(c.rig);
        c.rig.root.position.set(c.x, 0, c.z);
        c.rig.root.rotation.set(0, c.rotY, 0);
        c.rig.root.visible = true;
        pIdx++;
      }
    }
    if (!this.inMultiplayerRoom) {
      v.passengers = [];
    }

    this.activeVehicle = null;
    this.localSeatIndex = -1;
    this.pendingVehicleEnterId = null;
    this.vehicleControlInput = {
      throttle: 0,
      brake: 0,
      reverse: 0,
      steer: 0,
      handbrake: false,
      fireTurret: false,
    };
    this.vehicleThrottleSmooth = 0;
    this.vehicleBrakeSmooth = 0;
    if (v.rig.turretFlash) v.rig.turretFlash.visible = false;
    if (this.playerRig) {
      this.unseatCharacterToScene(this.playerRig);
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.set(0, this.playerRotY, 0);
    }
    this.syncVehicleInteriorVisibility();
    this.snapGameplayCamera();
    gameAudio.updateVehicleEngine(false, 0);
    gameAudio.playDoorClose();

    if (notifyRemote && this.inMultiplayerRoom) {
      this.callbacks.onVehicleExitRequest?.(v.id);
    }
  }

  public triggerInteract() {
    if (this.mode !== 'playing' || this.playerTurned) return;
    gameAudio.unlock();

    if (this.activeVehicle) {
      this.dismountVehicleLocal(true);
      return;
    }

    const prompt = this.computeNearbyPrompt();
    if (!prompt) return;

    if (prompt.kind === 'loot') {
      const node = this.lootNodes.find((n) => n.id === prompt.id);
      if (node && !node.collected) {
        node.collected = true;
        node.mesh.visible = false;
        gameAudio.playLootPickup();
        this.callbacks.onLootCollected(node.itemIds, node.landmarkId);
      }
    } else if (prompt.kind === 'airdrop') {
      if (this.activeAirdrop && this.activeAirdrop.landed) {
        this.scene.remove(this.activeAirdrop.rig.root);
        this.activeAirdrop = null;
        this.nextAirdropTimer = 85;
        this.ammo = this.maxAmmo;
        this.reloading = false;
        this.playerStamina = this.playerMaxStamina;
        gameAudio.playLootPickup();
        this.callbacks.onLootCollected(
          ['medkit', 'frag_grenade', 'building_materials', 'canned_food'],
          'airdrop'
        );
      }
    } else if (prompt.kind === 'vehicle') {
      const veh = this.vehicles.find((v) => v.id === prompt.id);
      if (veh) {
        if (this.inMultiplayerRoom) {
          const taken = new Set(veh.occupants.map((o) => o.seatIndex));
          let nextSeat = -1;
          for (let s = 0; s < veh.maxSeats; s++) {
            if (!taken.has(s)) {
              nextSeat = s;
              break;
            }
          }
          if (nextSeat === -1) {
            this.callbacks.onDialogue(this.selectedCharId, `${veh.name} is completely full! Grab another vehicle!`);
            return;
          }
          this.pendingVehicleEnterId = veh.id;
          this.boardVehicleLocal(veh, nextSeat, false);
          this.callbacks.onVehicleEnterRequest?.(veh.id);
          if (nextSeat === 0) {
            this.callbacks.onDialogue(
              this.selectedCharId,
              `Engine running—everyone pile into the ${veh.name}!`
            );
          } else {
            this.callbacks.onDialogue(
              this.selectedCharId,
              `Hopped in passenger seat with ${veh.driverName || 'teammate'}—step on it!`
            );
          }
        } else {
          this.boardVehicleLocal(veh, 0, true);
          const passengerMsg =
            veh.passengers.length > 0
              ? ` ${veh.passengers.join(', ')} hopped in!`
              : '';
          this.callbacks.onDialogue(
            this.selectedCharId,
            `Engine running—heading out in the ${veh.name}.${passengerMsg}`
          );
        }
      }
    } else if (prompt.kind === 'shelter') {
      gameAudio.playDoorOpen();
      this.callbacks.onOpenShelter();
    } else if (prompt.kind === 'shelter_repair') {
      this.repairShelter(false);
    } else if (prompt.kind === 'water_station') {
      this.thirst = 100;
      this.playerStamina = this.playerMaxStamina;
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 12);
      gameAudio.playEatDrink();
      this.callbacks.onDialogue(
        this.selectedCharId,
        'Clean filtered water from the shelter tanks—hydration restored to 100%.'
      );
    } else if (prompt.kind === 'hospital_lab') {
      gameAudio.playMissionComplete();
      this.callbacks.onSynthesizeAntidote();
    } else if (prompt.kind === 'crew_cure') {
      gameAudio.playHealMedkit();
      this.callbacks.onCureCrewMember(prompt.id);
    } else if (prompt.kind === 'elevator') {
      const el = this.elevators.find((e) => e.id === prompt.id);
      if (el && !el.moving) {
        // Find which floor the player is currently standing on
        let playerFloorIdx = 0;
        let bestDy = Infinity;
        el.floors.forEach((f, idx) => {
          const dy = Math.abs(f.y - this.playerY);
          if (dy < bestDy) {
            bestDy = dy;
            playerFloorIdx = idx;
          }
        });

        if (el.currentFloorIdx !== playerFloorIdx) {
          // Summon elevator cab to the player's current floor
          el.targetFloorIdx = playerFloorIdx;
          el.moving = true;
          el.passengerRiding = false;
          gameAudio.playElevatorMove();
        } else {
          // Step into cab and ride smoothly to the next floor stop!
          const nextIdx = (el.currentFloorIdx + 1) % el.floors.length;
          el.targetFloorIdx = nextIdx;
          el.moving = true;
          el.passengerRiding = true;
          this.playerX = el.x;
          this.playerZ = el.z;
          this.playerY = el.currentY + 0.14;
          this.playerVelY = 0;
          gameAudio.playElevatorMove();
        }
      }
    }
  }

  public triggerPrimaryAction(active: boolean) {
    this.mouseDown = active;
    if (!active) {
      this.semiAutoFired = false;
      return;
    }
    gameAudio.unlock();
    this.tryFireWeapon();
  }

  public triggerReload() {
    if (this.reloading || this.weaponSwitchTimer > 0 || this.ammo >= this.maxAmmo) return;
    const eq = EQUIPMENT.find((e) => e.id === this.equippedWeaponId) || EQUIPMENT[0];
    if (eq.slot === 'melee') return;
    this.reloading = true;
    this.reloadDuration = eq.reloadTime;
    this.reloadTimer = eq.reloadTime;
    gameAudio.playReload(eq.reloadTime, eq.category);
  }

  public throwGrenade(skipConsume = false) {
    const isDriverLocked = this.activeVehicle && (!this.inMultiplayerRoom || this.localSeatIndex === 0);
    if (this.mode !== 'playing' || this.playerTurned || isDriverLocked || this.grenadeThrowAnimTimer > 0) return;
    if (!skipConsume && this.callbacks.onUseGrenade && !this.callbacks.onUseGrenade()) return;

    gameAudio.unlock();
    gameAudio.playGrenadeThrow();
    this.grenadeThrowAnimTimer = 0.44;
    this.aimHoldTimer = 0.45;
    this.emitNoise(this.playerX, this.playerZ, 16);

    const gGroup = new THREE.Group();
    const body = new THREE.Mesh(this.grenadeBodyGeo, this.grenadeBodyMat);
    const collar = new THREE.Mesh(this.grenadeCollarGeo, this.grenadeCollarMat);
    collar.position.y = 0.125;
    const lever = new THREE.Mesh(this.grenadeLeverGeo, this.grenadeLeverMat);
    lever.position.set(0.07, 0.06, 0);
    lever.rotation.z = -0.25;
    gGroup.add(body, collar, lever);

    this.camera.getWorldDirection(_v1);
    _v1.normalize();
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    const startX = this.playerX + _v1.x * 0.72 + rightX * 0.28;
    const startY = this.playerY + (this.isCrouching ? 1.05 : 1.48);
    const startZ = this.playerZ + _v1.z * 0.72 + rightZ * 0.28;

    gGroup.position.set(startX, startY, startZ);
    this.scene.add(gGroup);

    const throwSpeed = 19.5;
    this.grenades.push({
      mesh: gGroup,
      x: startX,
      y: startY,
      z: startZ,
      vx: _v1.x * throwSpeed,
      vy: _v1.y * throwSpeed + 5.6,
      vz: _v1.z * throwSpeed,
      fuseTimer: 2.4,
      bounceCount: 0,
      spinRate: 9 + Math.random() * 5,
    });
  }

  public triggerJump() {
    if (this.activeVehicle) return;
    if (this.isCrouching) {
      this.isCrouching = false;
      return;
    }
    const groundY = this.getGroundHeightAt(this.playerX, this.playerZ, this.playerY);
    if (this.playerY <= groundY + 0.08 && this.playerStamina >= 12) {
      this.playerVelY = 7.4;
      this.playerStamina -= 12;
      gameAudio.playJump();
    }
  }

  public triggerAbility() {
    if (this.abilityCooldown > 0 || this.mode !== 'playing') return;
    const charDef = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    this.abilityCooldown = 18;
    this.abilityBuffTimer = 9;
    gameAudio.playMissionComplete();

    if (charDef.id === 'swisha' || charDef.id === 'maryjane' || charDef.id === 'samantha') {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
      this.playerStamina = this.playerMaxStamina;
      for (const c of this.crew) {
        if (c.alive) c.hp = Math.min(c.maxHp, c.hp + 25);
      }
    } else if (charDef.id === 'victor') {
      this.playerStamina = this.playerMaxStamina;
    } else if (charDef.id === 'vincent' || charDef.id === 'patrice') {
      // AoE shockwave stun/damage
      for (const z of this.zombies) {
        const d = Math.hypot(z.x - this.playerX, z.z - this.playerZ);
        if (d < 14) {
          this.damageZombie(z, 68, (z.x - this.playerX) / Math.max(0.1, d), (z.z - this.playerZ) / Math.max(0.1, d), true);
        }
      }
    } else if (charDef.id === 'mk') {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
    }

    this.callbacks.onDialogue(charDef.id, `${charDef.abilityName} activated!`);
  }

  public triggerDodgeRoll() {
    if (
      this.mode !== 'playing' ||
      this.activeVehicle ||
      this.dodgeTimer > 0 ||
      this.dodgeCooldown > 0 ||
      this.playerStamina < 22
    ) {
      return;
    }
    const kb = this.settings.keyBindings;
    let moveF = 0;
    let moveR = 0;
    if (this.keys.has(kb.forward) || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has(kb.backward) || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has(kb.right) || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has(kb.left) || this.keys.has('ArrowLeft')) moveR -= 1;
    moveF += -this.touchMoveY - this.gamepadMoveY;
    moveR += this.touchMoveX + this.gamepadMoveX;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    let dx = fwdX * moveF + rightX * moveR;
    let dz = fwdZ * moveF + rightZ * moveR;
    const len = Math.hypot(dx, dz);
    if (len > 0.08) {
      dx /= len;
      dz /= len;
    } else {
      dx = fwdX;
      dz = fwdZ;
    }

    this.dodgeDirX = dx;
    this.dodgeDirZ = dz;
    this.dodgeTimer = 0.34;
    this.dodgeCooldown = 1.25;
    this.isCrouching = false;
    this.playerStamina = Math.max(0, this.playerStamina - 22);
    this.playerRotY = Math.atan2(dx, dz);
    this.spawnImpactSparks(this.playerX, 0.12, this.playerZ, '#d6d3d1');
    gameAudio.unlock();
    gameAudio.playDodgeRoll();
  }

  public setTouchInput(moveX: number, moveY: number, sprinting: boolean) {
    this.touchMoveX = moveX;
    this.touchMoveY = moveY;
    this.touchSprinting = sprinting;
  }

  public applyTouchLookDelta(dx: number, dy: number) {
    const aimMult = this.isAiming ? this.settings.aimSensitivity : 1.0;
    const sens = 0.0058 * this.settings.sensitivity * aimMult;
    const dYaw = dx * sens;
    const dPitch = dy * sens;
    this.camYaw -= dYaw;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dPitch, -0.55, 1.12);
    // Drive immediate directional gun-point sway toward finger movement
    this.aimSwayYaw = THREE.MathUtils.clamp(this.aimSwayYaw + dYaw * 1.4, -0.24, 0.24);
    this.aimSwayPitch = THREE.MathUtils.clamp(this.aimSwayPitch + dPitch * 1.4, -0.22, 0.22);
    if (this.mouseDown || this.isAiming || this.aimHoldTimer > 0) {
      this.aimHoldTimer = Math.max(this.aimHoldTimer, 0.55);
    }
  }

  public toggleFlashlight(): boolean {
    this.flashlightEnabled = !this.flashlightEnabled;
    gameAudio.playFlashlightClick();
    return this.flashlightEnabled;
  }

  public isFlashlightOn(): boolean {
    return this.flashlightEnabled;
  }

  public async attachCustomPlayerGlb(file: File): Promise<void> {
    const loaded = await studioAssetPipeline.loadFromLocalFile(file, 1.78);
    if (this.customPlayerGlb) {
      this.scene.remove(this.customPlayerGlb.root);
      this.customPlayerGlb.dispose();
    }
    this.customPlayerGlb = loaded;
    this.customPlayerGlb.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.scene.add(this.customPlayerGlb.root);
    this.syncActorVisibility();
  }

  public syncRemotePlayers(remotes: RemotePlayerState[]) {
    const activeIds = new Set<string>();
    for (const r of remotes) {
      activeIds.add(r.id);
      const isTurned = Boolean(r.turned);
      let vis = this.remoteVisuals.get(r.id);
      if (!vis || vis.characterId !== r.characterId || vis.turned !== isTurned) {
        if (vis) vis.rig.root.removeFromParent();
        let rig: ArticulatedHumanRig;
        if (isTurned) {
          rig = createZombieModel('fast', this.getModelMaps());
          if (rig.statusHalo) {
            const mat = rig.statusHalo.material as THREE.MeshBasicMaterial;
            mat.color.set('#ef4444');
            mat.opacity = 0.95;
          }
        } else {
          const def = CHARACTERS.find((c) => c.id === r.characterId) || CHARACTERS[0];
          rig = createCharacterModel(def, r.customization, this.getModelMaps());
        }
        rig.root.position.set(r.x, 0, r.z);
        this.scene.add(rig.root);
        vis = {
          id: r.id,
          username: r.username,
          characterId: r.characterId,
          rig,
          targetX: r.x,
          targetZ: r.z,
          targetRotY: r.rotY,
          curX: vis ? vis.curX : r.x,
          curZ: vis ? vis.curZ : r.z,
          curRotY: vis ? vis.curRotY : r.rotY,
          inVehicleId: isTurned ? null : r.inVehicleId || null,
          seatIndex: isTurned ? -1 : r.seatIndex ?? -1,
          turned: isTurned,
          turnedHp: r.turnedHp ?? (isTurned ? 220 : 0),
          turnedMaxHp: r.turnedMaxHp ?? 220,
          animPhase: vis ? vis.animPhase : Math.random() * 6,
        };
        this.remoteVisuals.set(r.id, vis);
      } else {
        vis.username = r.username;
        vis.targetX = r.x;
        vis.targetZ = r.z;
        vis.targetRotY = r.rotY;
        vis.inVehicleId = isTurned ? null : r.inVehicleId || null;
        vis.seatIndex = isTurned ? -1 : r.seatIndex ?? -1;
        vis.turnedHp = r.turnedHp ?? vis.turnedHp;
        vis.turnedMaxHp = r.turnedMaxHp ?? vis.turnedMaxHp;
      }
    }

    for (const [id, vis] of this.remoteVisuals.entries()) {
      if (!activeIds.has(id)) {
        vis.rig.root.removeFromParent();
        this.remoteVisuals.delete(id);
      }
    }
  }

  // --- Internal Builders ---

  private rebuildPlayerModel() {
    if (this.playerRig) {
      this.playerRig.root.removeFromParent();
    }
    const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    const custom = this.customizations[def.id] || { outfitIndex: 0, hairIndex: 0, accessoryIndex: 0 };
    this.playerRig = createCharacterModel(def, custom, this.getModelMaps());
    const eq = EQUIPMENT.find((e) => e.id === this.equippedWeaponId) || EQUIPMENT[0];
    equipWeaponOnRig(
      this.playerRig,
      eq.category,
      this.weaponCosmetics[eq.id] || 'matte_black',
      this.weaponLevels[eq.id] || 1
    );
    if (this.activeVehicle) {
      this.seatCharacterInVehicle(
        this.playerRig,
        this.activeVehicle,
        Math.max(0, this.localSeatIndex),
        performance.now() * 0.001,
        this.mode === 'playing' && !this.customPlayerGlb && this.vehicleCameraMode === 'exterior'
      );
    } else {
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.set(0, this.playerRotY, 0);
      this.scene.add(this.playerRig.root);
    }
    this.rebuildFirstPersonViewmodel();
  }

  private rebuildShowcaseCharacter() {
    if (this.showcaseRig) {
      this.scene.remove(this.showcaseRig.root);
    }
    const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    const custom = this.customizations[def.id] || { outfitIndex: 0, hairIndex: 0, accessoryIndex: 0 };
    this.showcaseRig = createCharacterModel(def, custom, this.getModelMaps());
    equipWeaponOnRig(
      this.showcaseRig,
      def.signatureWeapon || 'assault',
      this.weaponCosmetics[this.equippedWeaponId] || 'matte_black',
      2
    );
    this.showcaseRig.root.position.set(-55, 0.22, 65);
    this.showcaseRig.root.visible = this.mode === 'character_select';
    this.showcaseRig.leftElbow.rotation.x = -0.22;
    this.showcaseRig.rightArm.rotation.x = -0.35;
    this.showcaseRig.rightElbow.rotation.x = -0.45;
    this.scene.add(this.showcaseRig.root);
    this.showcaseSpot.target.position.set(-55, 1.15, 65);
  }

  private spawnCrewMembers() {
    for (const c of this.crew) {
      c.rig.root.removeFromParent();
    }
    this.crew = [];

    const others = CHARACTERS.filter((c) => c.id !== this.selectedCharId);
    others.forEach((def, idx) => {
      const custom = this.customizations[def.id] || { outfitIndex: 0, hairIndex: 0, accessoryIndex: 0 };
      const rig = createCharacterModel(def, custom, this.getModelMaps());
      equipWeaponOnRig(rig, def.signatureWeapon || 'assault', 'matte_black', 1);
      const angle = (idx / others.length) * Math.PI * 2;
      const rawSx = -60 + Math.cos(angle) * (4.2 + (idx % 2) * 2.2);
      const rawSz = 64 + Math.sin(angle) * (3.2 + (idx % 2) * 1.6);
      const [sx, sz] = this.resolveCollision(rawSx, rawSz, 0.65, 0, true);
      rig.root.position.set(sx, 0, sz);
      this.scene.add(rig.root);

      this.crew.push({
        id: def.id,
        rig,
        x: sx,
        z: sz,
        rotY: angle,
        hp: def.stats.health,
        maxHp: def.stats.health,
        infected: false,
        infectionTimer: 0,
        attackCooldown: Math.random() * 0.6,
        searchCooldown: 6 + Math.random() * 10,
        animPhase: Math.random() * 6,
        alive: true,
        inVehicleId: null,
        seatIndex: -1,
        y: 0,
        healCooldown: 0,
        watchtowerIndex: -1,
        postLabel: 'PATROL',
        roamX: sx + (Math.random() - 0.5) * 14,
        roamZ: sz + (Math.random() - 0.5) * 14,
        roamTimer: 1.5 + Math.random() * 4.5,
        strafeDir: Math.random() < 0.5 ? -1 : 1,
        strafeTimer: 1.5 + Math.random() * 2.5,
        aimHoldTimer: 0,
        aimTargetX: sx,
        aimTargetY: 1.25,
        aimTargetZ: sz + 8,
      });
    });
  }

  private rebuildShelterStructures() {
    while (this.shelterGroup.children.length > 0) {
      this.shelterGroup.remove(this.shelterGroup.children[0]);
    }
    this.shelterFloodLights = [];
    this.shelterAlarmLights = [];
    this.shelterWatchtowerPositions = [];
    this.shelterGatePanel = null;
    this.shelterColliders = [];

    const sx = -60;
    const sz = 60;
    const wallLvl = this.shelterUpgrades.walls || 0;
    const doorLvl = this.shelterUpgrades.doors || 0;
    const bedsLvl = this.shelterUpgrades.beds || 0;
    const storageLvl = this.shelterUpgrades.storage || 0;
    const lightLvl = this.shelterUpgrades.lighting || 0;
    const alarmLvl = this.shelterUpgrades.alarms || 0;
    const towerLvl = this.shelterUpgrades.watchtowers || 0;
    const barrierLvl = this.shelterUpgrades.barriers || 0;

    // Update vital area max HP based on upgrades (and grant newly added HP!)
    const prevGateMax = this.shelterAreas.gateMaxHp;
    const prevWallMax = this.shelterAreas.wallsMaxHp;
    const prevMedMax = this.shelterAreas.medicalMaxHp;
    const prevStoreMax = this.shelterAreas.storageMaxHp;
    this.shelterAreas.gateMaxHp = 320 + doorLvl * 180;
    this.shelterAreas.wallsMaxHp = 420 + wallLvl * 220;
    this.shelterAreas.medicalMaxHp = 260 + bedsLvl * 140;
    this.shelterAreas.storageMaxHp = 260 + storageLvl * 150;
    if (this.shelterAreas.gateMaxHp > prevGateMax) {
      this.shelterAreas.gateHp = Math.min(this.shelterAreas.gateMaxHp, this.shelterAreas.gateHp + (this.shelterAreas.gateMaxHp - prevGateMax));
    }
    if (this.shelterAreas.wallsMaxHp > prevWallMax) {
      this.shelterAreas.wallsHp = Math.min(this.shelterAreas.wallsMaxHp, this.shelterAreas.wallsHp + (this.shelterAreas.wallsMaxHp - prevWallMax));
    }
    if (this.shelterAreas.medicalMaxHp > prevMedMax) {
      this.shelterAreas.medicalHp = Math.min(this.shelterAreas.medicalMaxHp, this.shelterAreas.medicalHp + (this.shelterAreas.medicalMaxHp - prevMedMax));
    }
    if (this.shelterAreas.storageMaxHp > prevStoreMax) {
      this.shelterAreas.storageHp = Math.min(this.shelterAreas.storageMaxHp, this.shelterAreas.storageHp + (this.shelterAreas.storageMaxHp - prevStoreMax));
    }

    // 1. FORTIFIED HEAVY STEEL PERIMETER WALLS (Always fortified right from start; upgrades add height & armor!)
    const wallH = 2.65 + wallLvl * 0.52;
    const wallMat = new THREE.MeshStandardMaterial({
      color: wallLvl >= 3 ? '#2c3747' : wallLvl >= 2 ? '#364354' : '#3d4959',
      map: this.textures.metalCorrugated,
      roughness: 0.48,
      metalness: 0.68,
    });
    const steelTrimMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.42,
      metalness: 0.78,
    });
    const concreteButtressMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.78,
      metalness: 0.25,
    });
    const razorWireMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.28,
      metalness: 0.88,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      roughness: 0.42,
      metalness: 0.45,
    });

    const back = new THREE.Mesh(new THREE.BoxGeometry(24, wallH, 0.62), wallMat);
    back.position.set(sx, wallH / 2, sz - 11);
    back.castShadow = true;
    back.receiveShadow = true;
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.62, wallH, 22), wallMat);
    left.position.set(sx - 12, wallH / 2, sz);
    left.castShadow = true;
    left.receiveShadow = true;
    // Split East wall for direct armored walkway to the Mission Vehicle Carport Bay (z = 59.5..64.5)
    const rightN = new THREE.Mesh(new THREE.BoxGeometry(0.62, wallH, 10.5), wallMat);
    rightN.position.set(sx + 12, wallH / 2, sz - 5.75);
    rightN.castShadow = true;
    const rightS = new THREE.Mesh(new THREE.BoxGeometry(0.62, wallH, 6.5), wallMat);
    rightS.position.set(sx + 12, wallH / 2, sz + 7.75);
    rightS.castShadow = true;
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(8.5, wallH, 0.62), wallMat);
    frontL.position.set(sx - 7.75, wallH / 2, sz + 11);
    frontL.castShadow = true;
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(8.5, wallH, 0.62), wallMat);
    frontR.position.set(sx + 7.75, wallH / 2, sz + 11);
    frontR.castShadow = true;
    this.shelterGroup.add(back, left, rightN, rightS, frontL, frontR);

    // Solid physics colliders for every perimeter wall segment (no walking or driving through walls!)
    this.shelterColliders.push(
      { minX: sx - 12.25, maxX: sx + 12.25, minZ: sz - 11.45, maxZ: sz - 10.55, minY: 0, maxY: wallH + 0.6 },
      { minX: sx - 12.45, maxX: sx - 11.55, minZ: sz - 11.25, maxZ: sz + 11.25, minY: 0, maxY: wallH + 0.6 },
      { minX: sx + 11.55, maxX: sx + 12.45, minZ: sz - 11.25, maxZ: sz - 0.5, minY: 0, maxY: wallH + 0.6 },
      { minX: sx + 11.55, maxX: sx + 12.45, minZ: sz + 4.5, maxZ: sz + 11.25, minY: 0, maxY: wallH + 0.6 },
      { minX: sx - 12.25, maxX: sx - 3.5, minZ: sz + 10.55, maxZ: sz + 11.45, minY: 0, maxY: wallH + 0.6 },
      { minX: sx + 3.5, maxX: sx + 12.25, minZ: sz + 10.55, maxZ: sz + 11.45, minY: 0, maxY: wallH + 0.6 }
    );

    // Reinforced concrete & steel buttress pillars + top steel coping beam + razor-wire coils around the compound!
    const pillarPositions: [number, number][] = [
      [sx - 12, sz - 11],
      [sx - 6, sz - 11],
      [sx, sz - 11],
      [sx + 6, sz - 11],
      [sx + 12, sz - 11],
      [sx - 12, sz - 4],
      [sx - 12, sz + 4],
      [sx - 12, sz + 11],
      [sx + 12, sz - 4],
      [sx + 12, sz + 11],
      [sx - 8, sz + 11],
      [sx + 8, sz + 11],
    ];
    for (const [px, pz] of pillarPositions) {
      const buttress = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, wallH + 0.35, 0.92),
        concreteButtressMat
      );
      buttress.position.set(px, (wallH + 0.35) / 2, pz);
      this.shelterGroup.add(buttress);
    }

    // Razor-wire defensive rail along top of North, West, and Front steel walls
    const wireN = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 24, 7), razorWireMat);
    wireN.rotation.z = Math.PI / 2;
    wireN.position.set(sx, wallH + 0.22, sz - 11);
    const wireW = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 22, 7), razorWireMat);
    wireW.rotation.x = Math.PI / 2;
    wireW.position.set(sx - 12, wallH + 0.22, sz);
    const wireFL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 8.2, 7), razorWireMat);
    wireFL.rotation.z = Math.PI / 2;
    wireFL.position.set(sx - 7.8, wallH + 0.22, sz + 11);
    const wireFR = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 8.2, 7), razorWireMat);
    wireFR.rotation.z = Math.PI / 2;
    wireFR.position.set(sx + 7.8, wallH + 0.22, sz + 11);
    this.shelterGroup.add(wireN, wireW, wireFL, wireFR);

    // 2. HEAVY REINFORCED STEEL GATES (South Main Blast Gate Gantry + East Carport Steel Gate!)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(sx, 0, sz + 11);
    const gateMat = new THREE.MeshStandardMaterial({
      color: doorLvl >= 2 ? '#1e293b' : '#283445',
      map: this.textures.metalCorrugated,
      roughness: 0.36,
      metalness: 0.84,
    });
    const gateH = 3.05 + doorLvl * 0.45;

    // Massive Steel Gate Towers flanking the South Main Entrance
    [-3.7, 3.7].forEach((gx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.76, gateH + 1.15, 0.92), steelTrimMat);
      post.position.set(gx, (gateH + 1.15) / 2, 0);
      post.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.28, 0.96), hazardMat);
      stripe.position.set(gx, 1.05, 0);
      gateGroup.add(post, stripe);
    });

    // Twin Heavy Armored Steel Blast Gate Doors (swung open cleanly so players & vehicles pass freely!)
    const buildSteelDoorLeaf = (side: -1 | 1) => {
      const leaf = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(2.85, gateH, 0.26), gateMat);
      plate.castShadow = true;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.18, 0.34), steelTrimMat);
      topBar.position.y = gateH * 0.42;
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.22, 0.34), steelTrimMat);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.18, 0.34), steelTrimMat);
      botBar.position.y = -gateH * 0.42;
      const hazStrip = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 0.32), hazardMat);
      hazStrip.position.y = -gateH * 0.22;
      leaf.add(plate, topBar, midBar, botBar, hazStrip);
      leaf.position.set(side * 3.45, gateH / 2, 1.35);
      leaf.rotation.y = side < 0 ? 1.26 : -1.26;
      return leaf;
    };
    gateGroup.add(buildSteelDoorLeaf(-1), buildSteelDoorLeaf(1));

    // Overhead Steel Security Gantry Archway + Hazard Header Beam
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.62, 0.88), steelTrimMat);
    gantryBeam.position.set(0, gateH + 0.95, 0);
    gantryBeam.castShadow = true;
    const gantryStripe = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.16, 0.92), hazardMat);
    gantryStripe.position.set(0, gateH + 0.62, 0);
    const gateSign = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.38, 0.12),
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: new THREE.Color('#f59e0b'),
        emissiveIntensity: 0.45,
        roughness: 0.35,
      })
    );
    gateSign.position.set(0, gateH + 0.96, 0.46);
    gateGroup.add(gantryBeam, gantryStripe, gateSign);

    if (this.shelterAreas.breachedDirections.includes('south')) {
      gateGroup.rotation.y = 0.24;
    }
    this.shelterGatePanel = gateGroup;
    this.shelterGroup.add(gateGroup);

    // Secondary Armored Steel Gate at East Carport Entrance (z = sz + 2.0)
    const eastGateG = new THREE.Group();
    eastGateG.position.set(sx + 12, 0, sz + 2.0);
    [-2.55, 2.55].forEach((oz) => {
      const ePost = new THREE.Mesh(new THREE.BoxGeometry(0.72, gateH + 0.7, 0.68), steelTrimMat);
      ePost.position.set(0, (gateH + 0.7) / 2, oz);
      eastGateG.add(ePost);
    });
    const eHeader = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 5.7), steelTrimMat);
    eHeader.position.set(0, gateH + 0.55, 0);
    const eStripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 5.4), hazardMat);
    eStripe.position.set(0, gateH + 0.28, 0);
    eastGateG.add(eHeader, eStripe);
    this.shelterGroup.add(eastGateG);

    // 3. MEDICAL STATIONS (West Courtyard Field Clinic staffed by Samantha)
    const medGroup = new THREE.Group();
    medGroup.position.set(sx - 7.4, 0, sz + 0.5);
    const bedMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
    const blanketMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.88 });
    const crossMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: new THREE.Color('#7f1d1d'),
      emissiveIntensity: 0.5,
    });
    const cotCount = Math.max(1, bedsLvl + 1);
    for (let i = 0; i < cotCount; i++) {
      const bz = -3.5 + i * 2.4;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 2.0), bedMat);
      frame.position.set(0, 0.32, bz);
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.16, 1.4), blanketMat);
      blanket.position.set(0, 0.65, bz + 0.15);
      medGroup.add(frame, blanket);
    }
    // Red-cross canopy & medical triage sign
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 6.2), canopyMat);
    canopy.position.set(0, 2.7, -0.8);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 1.05), crossMat);
    crossH.position.set(1.92, 2.7, -0.8);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 0.25), crossMat);
    crossV.position.set(1.92, 2.7, -0.8);
    medGroup.add(canopy, crossH, crossV);
    this.shelterGroup.add(medGroup);

    // 4. RESOURCE STORAGE (East Courtyard Armoured Supply Vault)
    const storeGroup = new THREE.Group();
    storeGroup.position.set(sx + 7.6, 0, sz + 0.5);
    const crateMat = new THREE.MeshStandardMaterial({
      color: storageLvl >= 2 ? '#334155' : '#4b5563',
      roughness: 0.55,
      metalness: storageLvl >= 2 ? 0.58 : 0.28,
    });
    const crateCount = Math.max(2, (storageLvl + 1) * 2);
    for (let i = 0; i < crateCount; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.1, 1.25), crateMat);
      c.position.set((i % 2) * 1.65 - 0.8, 0.58 + Math.floor(i / 2) * 1.12, -2.0 + (i % 3) * 1.8);
      storeGroup.add(c);
    }
    this.shelterGroup.add(storeGroup);

    // 5. BETTER LIGHTING (Solar Floodlight Towers at compound corners)
    if (lightLvl > 0) {
      const towerMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.35 });
      const headMat = new THREE.MeshStandardMaterial({
        color: '#fef9c3',
        emissive: new THREE.Color('#fde047'),
        emissiveIntensity: 1.7,
      });
      const corners: [number, number][] = [
        [sx - 10.6, sz + 9.6],
        [sx + 10.6, sz + 9.6],
        [sx - 10.6, sz - 9.6],
        [sx + 10.6, sz - 9.6],
      ];
      corners.slice(0, Math.min(4, lightLvl + 1)).forEach(([lx, lz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 5.6, 6), towerMat);
        pole.position.set(lx, 2.8, lz);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.45), headMat);
        head.position.set(lx, 5.7, lz);
        this.shelterGroup.add(pole, head);
      });
    }

    // 6. SECURITY ALARMS (Perimeter sensor poles & spinning crimson klaxon beacons)
    const alarmCount = Math.max(1, alarmLvl + 1);
    const alarmCoords: [number, number][] = [
      [sx - 4.2, sz + 11.1],
      [sx + 4.2, sz + 11.1],
      [sx, sz - 11.1],
      [sx + 12.1, sz],
    ];
    const alarmPoleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.35 });
    alarmCoords.slice(0, alarmCount).forEach(([ax, az]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.8, 6), alarmPoleMat);
      pole.position.set(ax, 1.9, az);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: '#991b1b',
        emissive: new THREE.Color('#ef4444'),
        emissiveIntensity: 0.25,
        roughness: 0.25,
      });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.32, 8), beaconMat);
      beacon.position.set(ax, 3.92, az);
      this.shelterGroup.add(pole, beacon);
      this.shelterAlarmLights.push({ beacon });
    });

    // 7. FORTIFIED PERIMETER STEEL GUARD WATCHTOWERS (All 4 corners active right from start!)
    {
      const wtCoords: [number, number][] = [
        [sx - 10.4, sz + 9.2],
        [sx + 10.4, sz + 9.2],
        [sx - 10.4, sz - 9.2],
        [sx + 10.4, sz - 9.2],
      ];
      const legMat = new THREE.MeshStandardMaterial({ color: '#273447', metalness: 0.78, roughness: 0.38 });
      const deckMat = new THREE.MeshStandardMaterial({
        color: '#3c4858',
        map: this.textures.metalCorrugated,
        metalness: 0.62,
        roughness: 0.55,
      });
      const canopyMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.44 });
      const sandbagMat = new THREE.MeshStandardMaterial({ color: '#8a7a5d', roughness: 0.92, metalness: 0.04 });
      const lampMat = new THREE.MeshStandardMaterial({
        color: '#fef9c3',
        emissive: new THREE.Color('#fde047'),
        emissiveIntensity: 1.4,
      });

      const deckH = 4.35 + towerLvl * 0.35;
      wtCoords.forEach(([tx, tz]) => {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.26, 2.9), deckMat);
        deck.position.set(tx, deckH, tz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        this.shelterGroup.add(deck);

        // 4 heavy steel corner legs + cross-bracing struts
        for (const [ox, oz] of [[-1.25, -1.25], [1.25, -1.25], [-1.25, 1.25], [1.25, 1.25]]) {
          const stilt = new THREE.Mesh(new THREE.BoxGeometry(0.22, deckH + 2.35, 0.22), legMat);
          stilt.position.set(tx + ox, (deckH + 2.35) / 2, tz + oz);
          stilt.castShadow = true;
          this.shelterGroup.add(stilt);
        }

        // Mid-height horizontal tie beams
        const tieN = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), legMat);
        tieN.position.set(tx, deckH * 0.52, tz - 1.25);
        const tieS = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), legMat);
        tieS.position.set(tx, deckH * 0.52, tz + 1.25);
        const tieW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.6), legMat);
        tieW.position.set(tx - 1.25, deckH * 0.52, tz);
        const tieE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.6), legMat);
        tieE.position.set(tx + 1.25, deckH * 0.52, tz);
        this.shelterGroup.add(tieN, tieS, tieW, tieE);

        // Armored waist-high steel parapet walls + sandbag rim
        const railN = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.05, 0.16), deckMat);
        railN.position.set(tx, deckH + 0.58, tz - 1.35);
        const railS = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.05, 0.16), deckMat);
        railS.position.set(tx, deckH + 0.58, tz + 1.35);
        const railW = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 2.85), deckMat);
        railW.position.set(tx - 1.35, deckH + 0.58, tz);
        const railE = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 2.85), deckMat);
        railE.position.set(tx + 1.35, deckH + 0.58, tz);
        const bagRim = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 0.34), sandbagMat);
        bagRim.position.set(tx, deckH + 1.12, tz > sz ? tz + 1.32 : tz - 1.32);
        this.shelterGroup.add(railN, railS, railW, railE, bagRim);

        // Corrugated steel roof canopy + mounted corner searchlight
        const roof = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.18, 3.25), canopyMat);
        roof.position.set(tx, deckH + 2.38, tz);
        roof.castShadow = true;
        const lightHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.32), lampMat);
        lightHead.position.set(tx + (tx < sx ? -0.9 : 0.9), deckH + 2.12, tz + (tz > sz ? 1.3 : -1.3));
        this.shelterGroup.add(roof, lightHead);

        // Steel access ladder facing courtyard center
        const ladDirX = tx < sx ? 1.36 : -1.36;
        for (let r = 0; r < 8; r++) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.55), legMat);
          rung.position.set(tx + ladDirX, 0.45 + r * (deckH / 8.2), tz);
          this.shelterGroup.add(rung);
        }

        // Solid base footprint collider so players/cars don't walk through tower legs
        this.shelterColliders.push({
          minX: tx - 1.35,
          maxX: tx + 1.35,
          minZ: tz - 1.35,
          maxZ: tz + 1.35,
          minY: 0,
          maxY: deckH,
        });

        this.shelterWatchtowerPositions.push(new THREE.Vector3(tx, deckH + 0.14, tz));
      });
    }

    // 8. DEFENSIVE BARRIERS (Concrete Jersey barricades, anti-horde steel spikes & shock pylons)
    if (barrierLvl > 0) {
      const concreteMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88 });
      const shockMat = new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        emissive: new THREE.Color('#0284c7'),
        emissiveIntensity: 1.25,
        roughness: 0.3,
        metalness: 0.65,
      });
      const spikeMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.82, roughness: 0.35 });

      const barricadePos: [number, number, number][] = [
        [sx - 4.5, sz + 13.4, 0],
        [sx + 4.5, sz + 13.4, 0],
        [sx, sz - 13.4, 0],
        [sx + 14.2, sz, Math.PI / 2],
        [sx - 14.2, sz, Math.PI / 2],
      ];
      barricadePos.slice(0, barrierLvl + 2).forEach(([bx, bz, rot]) => {
        const jersey = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.05, 0.72), concreteMat);
        jersey.position.set(bx, 0.52, bz);
        jersey.rotation.y = rot;
        this.shelterGroup.add(jersey);
        for (let s = -1.2; s <= 1.2; s += 0.8) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.75, 5), spikeMat);
          spike.position.set(bx + Math.cos(rot) * s, 0.95, bz - Math.sin(rot) * s);
          spike.rotation.x = 0.55;
          this.shelterGroup.add(spike);
        }
      });

      [-5.2, 5.2].forEach((ox) => {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 2.35, 8), shockMat);
        pylon.position.set(sx + ox, 1.18, sz + 12.7);
        this.shelterGroup.add(pylon);
      });
    }
  }

  private getAdaptiveZombieCap(isNight: boolean): number {
    const raidBonus = this.shelterPhase === 'under_attack' ? 10 : 0;
    const escapeBonus = this.packedHordeActive ? 14 : 0;
    if (this.isSoftwareGl || this.settings.graphics === 'low') {
      return (isNight ? 20 : 18) + Math.round((raidBonus + escapeBonus) * 0.4);
    }
    if (this.isMobileDevice || this.settings.graphics === 'medium') {
      return (isNight ? 28 : 24) + Math.round((raidBonus + escapeBonus) * 0.55);
    }
    return (isNight ? 40 : 36) + Math.round((raidBonus + escapeBonus) * 0.75);
  }

  private emitNoise(x: number, z: number, radius: number) {
    if (!this.soundNoisePos) {
      this.soundNoisePos = new THREE.Vector3(x, 0, z);
    } else {
      this.soundNoisePos.set(x, 0, z);
    }
    this.soundNoiseRadius = Math.max(this.soundNoiseRadius, radius);
    this.soundNoiseTimer = 3.2;
  }

  private isIndoorPosition(x: number, z: number): boolean {
    if (Math.hypot(x - -60, z - 60) < 10.5) return true;
    for (const lm of LANDMARKS) {
      if (!lm.enterable) continue;
      if (
        Math.abs(x - lm.x) <= lm.width * 0.52 &&
        Math.abs(z - lm.z) <= lm.depth * 0.52
      ) {
        return true;
      }
    }
    return false;
  }

  private pickZoneArchetype(weights: {
    normal: number;
    fast: number;
    strong: number;
    armoured: number;
    special: number;
    bloater?: number;
  }): ZombieArchetype {
    const r = Math.random();
    let acc = weights.normal;
    if (r < acc) return 'normal';
    acc += weights.fast;
    if (r < acc) return 'fast';
    acc += weights.strong;
    if (r < acc) return 'strong';
    acc += weights.armoured;
    if (r < acc) return 'armoured';
    acc += weights.special;
    if (r < acc) return 'special';
    return weights.bloater && weights.bloater > 0 ? 'bloater' : 'special';
  }

  private spawnInitialZombies() {
    const cap = this.getAdaptiveZombieCap(false);
    const scaleFactor = cap / 70;
    const isLightDevice = this.isMobileDevice || this.settings.graphics === 'low';

    // 1. Populate creepy indoor buildings (Hospital, Grocery Stores, Mall, Pharmacy, Clinic, Diner)
    //    AND elevated Skyscraper upper floors / rooftops so exploring inside is genuinely tense!
    const indoorSpecs: {
      landmarkId: string;
      count: number;
      y: number;
      types: ZombieArchetype[];
    }[] = [
      { landmarkId: 'med_hospital', count: isLightDevice ? 5 : 8, y: 0.14, types: ['normal', 'fast', 'special', 'bloater'] },
      { landmarkId: 'med_hospital', count: 2, y: 20.54, types: ['fast', 'special'] },
      { landmarkId: 'comm_supermarket', count: isLightDevice ? 5 : 8, y: 0.14, types: ['normal', 'fast', 'strong', 'bloater'] },
      { landmarkId: 'res_shop', count: isLightDevice ? 3 : 4, y: 0.14, types: ['normal', 'fast'] },
      { landmarkId: 'comm_mall', count: isLightDevice ? 4 : 6, y: 0.14, types: ['normal', 'fast', 'strong'] },
      { landmarkId: 'med_pharmacy', count: 3, y: 0.14, types: ['normal', 'fast', 'special'] },
      { landmarkId: 'med_clinic', count: 3, y: 0.14, types: ['normal', 'fast', 'bloater'] },
      { landmarkId: 'comm_restaurant', count: 3, y: 0.14, types: ['normal', 'fast'] },
      { landmarkId: 'comm_offices', count: 2, y: 0.14, types: ['normal', 'fast'] },
      { landmarkId: 'comm_offices', count: 3, y: Math.round(30 * 0.48) + 0.18, types: ['fast', 'strong', 'special'] },
      { landmarkId: 'comm_offices', count: 2, y: 30.54, types: ['fast', 'armoured'] },
      { landmarkId: 'comm_skyline', count: 3, y: Math.round(36 * 0.48) + 0.18, types: ['normal', 'fast', 'special'] },
      { landmarkId: 'comm_skyline', count: 2, y: 36.54, types: ['strong', 'fast'] },
      { landmarkId: 'res_apartments', count: 2, y: 0.14, types: ['normal', 'fast'] },
      { landmarkId: 'res_apartments', count: 2, y: 22.54, types: ['fast', 'special'] },
    ];

    for (const spec of indoorSpecs) {
      const lm = LANDMARKS.find((l) => l.id === spec.landmarkId);
      if (!lm) continue;
      for (let i = 0; i < spec.count; i++) {
        // Spread zombies inside interior rooms (avoiding elevator shaft corner on right-rear)
        const lx = lm.x + (Math.random() - 0.56) * (lm.width - 4.2);
        const lz = lm.z + (Math.random() - 0.46) * (lm.depth - 4.2);
        const arch = spec.types[i % spec.types.length];
        this.spawnOneZombie(arch, lx, lz, {
          y: spec.y,
          role: 'indoor_lurker',
          indoorLandmarkId: lm.id,
          homeX: lm.x,
          homeZ: lm.z,
          wanderAngle: Math.random() * Math.PI * 2,
        });
      }
    }

    // 2. Populate all 6 dense city Horde Zones (Shopping Centres, Hospital, Industrial, Residential, Downtown, Police)
    const outdoorBudget = Math.max(cap + 18, this.zombies.length + 24);
    HORDE_ZONES.forEach((zone, zIdx) => {
      const zoneCount = Math.max(3, Math.round(zone.targetCount * scaleFactor * 0.58));
      const packId = `pack_${zone.id}`;
      for (let i = 0; i < zoneCount; i++) {
        if (this.zombies.length >= outdoorBudget) break;
        const angle = (i / Math.max(1, zoneCount)) * Math.PI * 2 + Math.random() * 0.5;
        const dist = 5 + Math.random() * (zone.radius * 0.85);
        const zx = THREE.MathUtils.clamp(zone.x + Math.cos(angle) * dist, -155, 155);
        const zz = THREE.MathUtils.clamp(zone.z + Math.sin(angle) * dist, -155, 155);
        if (Math.hypot(zx - -60, zz - 60) < 28) continue;

        const arch = this.pickZoneArchetype(zone.archetypeWeights);
        const isPackMember = zone.hasRoamingPack && i < Math.ceil(zoneCount * 0.45);
        this.spawnOneZombie(arch, zx, zz, {
          role: isPackMember ? 'street_horde' : 'zone_wanderer',
          hordeGroupId: isPackMember ? packId : null,
          zoneId: zone.id,
          homeX: zone.x,
          homeZ: zone.z,
          wanderAngle: (zIdx * 1.15) % (Math.PI * 2),
        });
      }
    });

    // 3. Spawn 2 rare Towering Boss Zombies in high-danger districts (Hospital & Research/Industrial perimeter)
    this.spawnOneZombie('boss', 96, -86, {
      role: 'zone_wanderer',
      zoneId: 'zone_hospital',
      homeX: 102,
      homeZ: -74,
    });
    this.spawnOneZombie('boss', -92, -88, {
      role: 'zone_wanderer',
      zoneId: 'zone_shopping',
      homeX: -92,
      homeZ: -88,
    });
  }

  private spawnShelterRaider(dir: CompassDirection, forceBoss = false) {
    const route = SHELTER_APPROACH_ROUTES[dir];
    const sx = route.spawn[0] + (Math.random() - 0.5) * 8.5;
    const sz = route.spawn[1] + (Math.random() - 0.5) * 8.5;

    let arch: ZombieArchetype;
    if (forceBoss && !this.hordeBossSpawnedInWave) {
      arch = 'boss';
      this.hordeBossSpawnedInWave = true;
      this.hordeBossActive = true;
      gameAudio.playBossRoar();
      this.callbacks.onDialogue(
        this.selectedCharId === 'pranyx' ? 'swisha' : 'pranyx',
        `EYES ON THE ${dir.toUpperCase()} APPROACH! A towering Boss Infected is leading the horde—concentrate heavy fire!`
      );
    } else {
      const r = Math.random();
      if (r < 0.30) arch = 'normal';
      else if (r < 0.52) arch = 'fast';
      else if (r < 0.68) arch = 'strong';
      else if (r < 0.80) arch = 'armoured';
      else if (r < 0.90) arch = 'special';
      else arch = 'bloater';
    }

    this.spawnOneZombie(arch, sx, sz, {
      role: 'shelter_raider',
      hordeGroupId: `raid_w${this.hordeWaveNumber}_${dir}`,
      approachDir: dir,
      homeX: -60,
      homeZ: 60,
    });
  }

  private spawnOneZombie(
    forcedType?: ZombieArchetype,
    fx?: number,
    fz?: number,
    opts?: {
      y?: number;
      role?: 'zone_wanderer' | 'street_horde' | 'shelter_raider' | 'indoor_lurker';
      hordeGroupId?: string | null;
      zoneId?: string | null;
      indoorLandmarkId?: string | null;
      homeX?: number;
      homeZ?: number;
      approachDir?: CompassDirection;
      wanderAngle?: number;
    }
  ) {
    let x = fx ?? (Math.random() - 0.5) * 260;
    let z = fz ?? (Math.random() - 0.5) * 260;
    const y = opts?.y ?? 0;

    // Keep regular city spawns out of immediate Outpost Haven safe courtyard
    if (fx === undefined && Math.hypot(x - -60, z - 60) < 32) {
      x += 48;
    }

    const r = Math.random();
    let archetype: ZombieArchetype = forcedType || 'normal';
    if (!forcedType) {
      // Exciting mix of slow shambling walkers & fast sprinting runners!
      if (r < 0.34) archetype = 'normal';
      else if (r < 0.64) archetype = 'fast';
      else if (r < 0.76) archetype = 'strong';
      else if (r < 0.85) archetype = 'armoured';
      else if (r < 0.94) archetype = 'special';
      else archetype = 'bloater';
    }

    const stats: Record<
      ZombieArchetype,
      { hp: number; spd: number; dmg: number; money: number; baseScale: number }
    > = {
      normal: { hp: 72, spd: 2.3 + Math.random() * 0.75, dmg: 10, money: 25, baseScale: 1.02 },
      fast: { hp: 56, spd: 7.4 + Math.random() * 1.4, dmg: 9, money: 35, baseScale: 0.96 },
      strong: { hp: 165, spd: 2.7 + Math.random() * 0.45, dmg: 20, money: 55, baseScale: 1.32 },
      armoured: { hp: 225, spd: 2.85 + Math.random() * 0.4, dmg: 16, money: 70, baseScale: 1.18 },
      special: { hp: 145, spd: 6.3 + Math.random() * 1.0, dmg: 18, money: 90, baseScale: 1.24 },
      bloater: { hp: 290, spd: 1.95 + Math.random() * 0.35, dmg: 26, money: 115, baseScale: 1.36 },
      boss: { hp: 640, spd: 4.1, dmg: 28, money: 320, baseScale: 1.82 },
    };

    const st = stats[archetype];
    const rig = createZombieModel(archetype, this.getModelMaps());
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    this.zombies.push({
      id: `z_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      archetype,
      rig,
      x,
      y,
      z,
      rotY: opts?.wanderAngle ?? Math.random() * Math.PI * 2,
      hp: st.hp,
      maxHp: st.hp,
      speed: st.spd,
      damage: st.dmg,
      attackCooldown: 0,
      wanderAngle: opts?.wanderAngle ?? Math.random() * Math.PI * 2,
      wanderTimer: 2 + Math.random() * 4.5,
      hitFlash: 0,
      animPhase: Math.random() * 10,
      rewardMoney: st.money,
      baseScale: st.baseScale,
      role: opts?.role ?? 'zone_wanderer',
      hordeGroupId: opts?.hordeGroupId ?? null,
      zoneId: opts?.zoneId ?? null,
      indoorLandmarkId: opts?.indoorLandmarkId ?? null,
      homeX: opts?.homeX ?? x,
      homeZ: opts?.homeZ ?? z,
      approachDir: opts?.approachDir,
      waypointIndex: 0,
      alertTimer: opts?.role === 'shelter_raider' ? 30 : 0,
      roarPlayed: false,
      staggerTimer: 0,
      staggerDirX: 0,
      staggerDirZ: 0,
      isDead: false,
      fallState: 'alive',
      fallTimer: 0,
      fallDuration: 0.78,
      fallType: 'back',
      decayTimer: 48,
      soundTimer: 1.5 + Math.random() * 3.5,
    });
  }

  /** Computes the exact 3D world point under the center crosshair (magnetic to zombie silhouettes) */
  private computePlayerAimPoint(out: THREE.Vector3) {
    this.camera.getWorldDirection(_v1);
    _v1.normalize();
    const camOrigin = this.camera.position;

    let bestDist = 60;
    let lockedPoint: THREE.Vector3 | null = null;

    // Ray-to-zombie check so aiming at any infected (ground OR upper floors!) converges the barrel directly onto them
    for (const z of this.zombies) {
      const targetCenterY = z.y + 1.28 * z.baseScale;
      const tx = z.x - camOrigin.x;
      const ty = targetCenterY - camOrigin.y;
      const tz = z.z - camOrigin.z;
      const proj = tx * _v1.x + ty * _v1.y + tz * _v1.z;
      if (proj < 3.2 || proj > bestDist) continue;
      const px = camOrigin.x + _v1.x * proj;
      const py = camOrigin.y + _v1.y * proj;
      const pz = camOrigin.z + _v1.z * proj;
      const lateralSq = (px - z.x) * (px - z.x) + (pz - z.z) * (pz - z.z);
      const verticalErr = Math.abs(py - targetCenterY);
      if (lateralSq < 0.72 && verticalErr < 0.95) {
        bestDist = proj;
        lockedPoint = _v2.set(z.x, THREE.MathUtils.clamp(py, z.y + 0.7, z.y + 1.75 * z.baseScale), z.z);
      }
    }

    if (lockedPoint) {
      out.copy(lockedPoint);
    } else {
      out.copy(camOrigin).addScaledVector(_v1, bestDist);
      if (out.y < 0.35) out.y = 0.35;
    }

    // Ensure aim point is always in front of the player so the barrel never turns backward
    const toPlayerDist = Math.hypot(out.x - this.playerX, out.z - this.playerZ);
    if (toPlayerDist < 3.5) {
      out.set(
        this.playerX + _v1.x * 32,
        Math.max(0.5, this.playerY + 1.38 + _v1.y * 32),
        this.playerZ + _v1.z * 32
      );
    }
  }

  private tryFireWeapon() {
    const isDriverLocked = this.activeVehicle && (!this.inMultiplayerRoom || this.localSeatIndex === 0);
    if (
      this.mode !== 'playing' ||
      this.playerTurned ||
      isDriverLocked ||
      this.reloading ||
      this.weaponSwitchTimer > 0 ||
      this.fireCooldown > 0
    ) {
      return;
    }

    const eq = EQUIPMENT.find((e) => e.id === this.equippedWeaponId) || EQUIPMENT[0];
    if (!eq.automatic && this.semiAutoFired) return;
    this.semiAutoFired = true;

    const lvl = this.weaponLevels[eq.id] || 1;
    const charDef = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];

    let fireRate = eq.fireRate;
    if (charDef.id === 'shiesty' && this.abilityBuffTimer > 0) fireRate *= 1.85;
    this.fireCooldown = 1 / fireRate;

    let dmg = eq.damage * (1 + (lvl - 1) * 0.25);
    if (charDef.id === 'pranyx' && eq.slot === 'ranged') dmg *= 1.3;
    if (charDef.id === 'patrice' && eq.slot === 'melee') dmg *= 1.4;
    if (this.abilityBuffTimer > 0 && (charDef.id === 'pranyx' || charDef.id === 'abigail' || charDef.id === 'swisha')) {
      dmg *= 1.45;
    }

    const suppressed = lvl >= 3 && eq.category !== 'shotgun' && eq.category !== 'melee';
    const indoor = this.isIndoorPosition(this.playerX, this.playerZ);
    gameAudio.playWeaponFire(eq.category, suppressed, indoor);
    if (eq.slot === 'ranged') {
      this.emitNoise(this.playerX, this.playerZ, suppressed ? 18 : eq.category === 'shotgun' ? 54 : 42);
    }

    if (eq.slot === 'melee') {
      this.meleeSwingTimer = 0.28;
      // Melee shock sweep in front of player
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        const dx = z.x - this.playerX;
        const dz = z.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= eq.range + 0.85) {
          const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
          if (dot > 0.15) {
            this.damageZombie(z, dmg, fwdX, fwdZ, false);
            if (!z.isDead) {
              z.x += fwdX * 1.45;
              z.z += fwdZ * 1.45;
            }
          }
        }
      }
      // Also allow melee attacks to strike turned multiplayer teammates so they can respawn!
      for (const vis of this.remoteVisuals.values()) {
        if (!vis.turned) continue;
        const dx = vis.curX - this.playerX;
        const dz = vis.curZ - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= eq.range + 1.05) {
          const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
          if (dot > 0.1) {
            this.hitTurnedRemotePlayer(vis, dmg, false);
          }
        }
      }
      if (this.playerRig) {
        this.playerRotY = Math.atan2(fwdX, fwdZ);
        this.playerRig.root.rotation.y = this.playerRotY;
        this.playerRig.rightArm.rotation.x = -2.1;
        this.playerRig.rightArm.rotation.z = -0.45;
      }
      return;
    }

    if (this.ammo <= 0) {
      this.triggerReload();
      return;
    }
    this.ammo--;
    if (this.ammo === 0) {
      this.triggerReload();
    }

    // Hold combat aim pose so even single tap-fires visibly point the gun straight downrange
    this.aimHoldTimer = 0.85;
    this.computePlayerAimPoint(this.currentAimPoint);

    // Immediately align 3P character & weapon barrel toward the exact shot point before sampling muzzle
    if (this.playerRig && this.cameraMode === 'third_person') {
      const aimYaw = Math.atan2(
        this.currentAimPoint.x - this.playerX,
        this.currentAimPoint.z - this.playerZ
      );
      this.playerRotY = aimYaw;
      this.playerRig.root.rotation.y = aimYaw;
      this.playerRig.rightArm.rotation.x = -1.28;
      this.playerRig.rightElbow.rotation.x = -0.26;
      this.playerRig.root.updateMatrixWorld(true);
      this.playerRig.weaponMount.lookAt(this.currentAimPoint);
      this.playerRig.weaponMount.updateMatrixWorld(true);
    }

    // Visual recoil kick, camera shake, subtle camera climb, and 3D muzzle flash burst + smoke
    const kickMult =
      (this.isAiming ? 0.65 : 1.0) *
      (this.isCrouching ? 0.72 : 1.0) *
      (charDef.id === 'pranyx' ? 0.72 : 1.0);
    this.recoilKick = Math.min(1.35, this.recoilKick + eq.recoilKick * kickMult);
    this.cameraShake = Math.min(0.42, this.cameraShake + eq.recoilKick * 0.088 * kickMult);
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch - eq.recoilKick * 0.032 * kickMult,
      -0.45,
      1.05
    );
    this.muzzleFlashTimer = suppressed ? 0.028 : 0.055;

    // Sample exact 3D barrel muzzle tip position (3P weapon or 1P viewmodel)
    if (this.cameraMode === 'first_person' && this.fpViewmodel?.weaponRig) {
      this.fpViewmodel.weaponRig.muzzlePoint.getWorldPosition(this.muzzleWorldPos);
    } else if (this.playerRig?.weaponRig) {
      this.playerRig.weaponRig.muzzlePoint.getWorldPosition(this.muzzleWorldPos);
    } else {
      this.camera.getWorldDirection(_v1);
      this.muzzleWorldPos.set(
        this.playerX + _v1.x * 0.9,
        this.playerY + (this.isCrouching ? 1.05 : 1.48),
        this.playerZ + _v1.z * 0.9
      );
    }

    // Spawn lingering barrel smoke puffs & physical ejected brass shell casing
    this.spawnMuzzleSmokePuff();

    // Shot vector from exact gun muzzle tip directly into the aimed target point!
    _v1.subVectors(this.currentAimPoint, this.muzzleWorldPos).normalize();
    this.spawnShellCasing(eq.category, _v1.x, _v1.y, _v1.z);

    const pellets = eq.pellets || 1;
    const baseSpread =
      (this.isAiming ? eq.spreadAds : eq.spreadHip) *
      (this.isCrouching ? 0.72 : 1.0) *
      (charDef.id === 'pranyx' ? 0.68 : 1.0);

    const speed =
      eq.category === 'marksman'
        ? 165
        : eq.category === 'assault'
          ? 132
          : eq.category === 'smg'
            ? 108
            : eq.category === 'shotgun'
              ? 92
              : 98;

    for (let p = 0; p < pellets; p++) {
      const vx = _v1.x + (Math.random() - 0.5) * baseSpread;
      const vy = _v1.y + (Math.random() - 0.5) * baseSpread * 0.65;
      const vz = _v1.z + (Math.random() - 0.5) * baseSpread;
      const len = Math.hypot(vx, vy, vz) || 1;
      const dx = vx / len;
      const dy = vy / len;
      const dz = vz / len;

      const bulletObj = this.createRealBulletMesh(eq.category);
      bulletObj.position.copy(this.muzzleWorldPos);
      bulletObj.lookAt(
        this.muzzleWorldPos.x + dx,
        this.muzzleWorldPos.y + dy,
        this.muzzleWorldPos.z + dz
      );
      this.scene.add(bulletObj);

      this.projectiles.push({
        mesh: bulletObj,
        x: this.muzzleWorldPos.x,
        y: this.muzzleWorldPos.y,
        z: this.muzzleWorldPos.z,
        vx: dx * speed,
        vy: dy * speed,
        vz: dz * speed,
        damage: pellets > 1 ? dmg / (pellets * 0.62) : dmg,
        life: eq.range / speed + 0.15,
        fromPlayer: true,
        pierce: eq.category === 'marksman',
        isBuckshot: eq.category === 'shotgun',
      });
    }
  }

  private damageZombie(
    z: ZombieEntity,
    amount: number,
    knockDirX = 0,
    knockDirZ = 0,
    isBlast = false,
    isCrit = false
  ) {
    if (z.isDead) return;
    z.hp -= amount;
    z.hitFlash = 0.16;
    z.alertTimer = Math.max(z.alertTimer, 14);
    this.hitMarkerSeq++;
    this.hitMarkerCrit = isCrit;

    let kx = knockDirX;
    let kz = knockDirZ;
    const kLen = Math.hypot(kx, kz);
    if (kLen > 0.001) {
      kx /= kLen;
      kz /= kLen;
    } else {
      const dx = z.x - this.playerX;
      const dz = z.z - this.playerZ;
      const d = Math.hypot(dx, dz) || 1;
      kx = dx / d;
      kz = dz / d;
    }

    this.spawnFleshImpactParticles(z.x, z.y + (isCrit ? 1.56 : 1.15) * z.baseScale, z.z);
    if (isCrit) {
      this.spawnImpactSparks(z.x, z.y + 1.56 * z.baseScale, z.z, '#fde047');
      gameAudio.playHeadshotCrit();
    } else {
      gameAudio.playBulletImpact('flesh');
    }

    if (z.hp > 0) {
      // Non-lethal hit reaction: stagger back briefly
      z.staggerTimer = isBlast ? 0.45 : z.archetype === 'boss' ? 0.12 : isCrit ? 0.3 : 0.24;
      z.staggerDirX = kx;
      z.staggerDirZ = kz;
      return;
    }

    // Lethal defeat: transition into procedural falling animation and keep permanent body on ground!
    z.isDead = true;
    z.fallState = 'falling';
    z.fallTimer = 0;
    z.fallDuration = isBlast ? 0.65 : 0.78;
    z.decayTimer = 48;
    z.staggerDirX = kx;
    z.staggerDirZ = kz;

    if (isBlast) {
      z.fallType = 'blast';
    } else {
      const facingX = Math.sin(z.rotY);
      const facingZ = Math.cos(z.rotY);
      const dot = facingX * kx + facingZ * kz;
      z.fallType = dot < 0.25 ? 'back' : 'forward';
    }
    if (z.fallType === 'back' || z.fallType === 'blast') {
      z.rotY = Math.atan2(-kx, -kz);
      z.rig.root.rotation.y = z.rotY;
    }

    const idx = this.zombies.indexOf(z);
    if (idx !== -1) this.zombies.splice(idx, 1);

    // Cap persistent fallen bodies on the battlefield to 35 to keep performance crisp
    this.deadZombiesList.push(z);
    while (this.deadZombiesList.length > 35) {
      const oldest = this.deadZombiesList.shift();
      if (oldest) this.scene.remove(oldest.rig.root);
    }

    this.kills++;
    this.comboCount++;
    this.comboTimer = 6.2;
    if (this.comboCount >= 2) {
      this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + 8);
    }
    const comboMult = 1 + Math.min(4, Math.max(0, this.comboCount - 1)) * 0.25;
    if (z.role === 'shelter_raider') {
      this.hordeKillsInWave++;
      if (z.archetype === 'boss') {
        this.hordeBossesKilledInWave++;
        this.hordeBossActive = this.zombies.some(
          (o) => o.role === 'shelter_raider' && o.archetype === 'boss'
        );
      }
    }
    this.callbacks.onZombieKilled(z.archetype, Math.round(z.rewardMoney * comboMult));
  }

  private findClosestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private computeNearbyPrompt(): NearbyPrompt | null {
    if (this.activeVehicle) return null;

    // 0. Skyscraper & Hospital Working Elevators (call or ride up/down between floors!)
    for (const el of this.elevators) {
      if (el.moving) continue;
      const distXZ = Math.hypot(el.x - this.playerX, el.z - this.playerZ);
      if (distXZ < 3.4) {
        let nearFloorIdx = -1;
        for (let fi = 0; fi < el.floors.length; fi++) {
          if (Math.abs(el.floors[fi].y - this.playerY) < 2.6) {
            nearFloorIdx = fi;
            break;
          }
        }
        if (nearFloorIdx >= 0) {
          if (el.currentFloorIdx !== nearFloorIdx) {
            return {
              kind: 'elevator',
              id: el.id,
              label: `Call Elevator (${el.floors[nearFloorIdx].label})`,
              sublabel: el.buildingName,
            };
          }
          const nextIdx = (el.currentFloorIdx + 1) % el.floors.length;
          return {
            kind: 'elevator',
            id: el.id,
            label: `Elevator → ${el.floors[nextIdx].label}`,
            sublabel: el.buildingName,
          };
        }
      }
    }

    // 1. Infected crew member nearby
    for (const c of this.crew) {
      if (c.alive && c.infected && Math.hypot(c.x - this.playerX, c.z - this.playerZ) < 3.6 && this.playerY < 2.5) {
        const def = CHARACTERS.find((ch) => ch.id === c.id);
        return {
          kind: 'crew_cure',
          id: c.id,
          label: `Administer Antidote to ${def?.name || 'Teammate'}`,
          sublabel: 'Requires St. Mercy Antidote Serum',
        };
      }
    }

    // 2. St. Mercy Hospital Antidote Synthesizer
    if (Math.hypot(this.playerX - 108, this.playerZ - (-95 - 7.8)) < 5.5 && this.playerY < 3.0) {
      return {
        kind: 'hospital_lab',
        id: 'med_hospital',
        label: 'Synthesize St. Mercy Antidote Serum',
        sublabel: 'Permanent Infection Cure',
      };
    }

    // 3. Shelter Workbench
    if (Math.hypot(this.playerX - -60, this.playerZ - 61.8) < 4.5 && this.playerY < 3.0) {
      return {
        kind: 'shelter',
        id: 'shelter_base',
        label: 'Manage Outpost Haven Shelter',
        sublabel: 'Build Upgrades, Repair Defenses & Command Defence',
      };
    }

    // 3a. Survival Shelter Water Storage Filtration Station
    if (Math.hypot(this.playerX - -66.1, this.playerZ - 65.6) < 4.2 && this.playerY < 3.0) {
      return {
        kind: 'water_station',
        id: 'shelter_water_tank',
        label: 'Drink & Refill Clean Water',
        sublabel: 'Shelter Water Storage · Restores 100% Hydration & Stamina',
      };
    }

    // 3b. Direct Field Repair when standing near damaged Shelter Main Gate or Walls
    const a = this.shelterAreas;
    const totalHp = a.gateHp + a.wallsHp + a.medicalHp + a.storageHp;
    const totalMax = a.gateMaxHp + a.wallsMaxHp + a.medicalMaxHp + a.storageMaxHp;
    if (totalHp < totalMax - 15 && Math.hypot(this.playerX - -60, this.playerZ - 70.5) < 5.2 && this.playerY < 3.0) {
      const pct = Math.round((totalHp / Math.max(1, totalMax)) * 100);
      return {
        kind: 'shelter_repair',
        id: 'shelter_gate_repair',
        label: 'Field-Repair Shelter Gate & Walls',
        sublabel: `Current Integrity ${pct}% · Quick Weld (+45%)`,
      };
    }

    // 4. Emergency Supply Air-Drop Beacon
    if (
      this.activeAirdrop &&
      this.activeAirdrop.landed &&
      this.playerY < 3.0 &&
      Math.hypot(this.activeAirdrop.x - this.playerX, this.activeAirdrop.z - this.playerZ) < 3.8
    ) {
      return {
        kind: 'airdrop',
        id: this.activeAirdrop.id,
        label: 'Open Tactical Air-Drop Crate',
        sublabel: 'Medkit, Frag Grenade, Scrap & Full Magazine',
      };
    }

    // 5. Loot crates (works on ground floor, sky office floors & rooftops!)
    for (const n of this.lootNodes) {
      if (
        !n.collected &&
        Math.abs(n.y - this.playerY) < 2.8 &&
        Math.hypot(n.x - this.playerX, n.z - this.playerZ) < 3.4
      ) {
        return {
          kind: 'loot',
          id: n.id,
          label: 'Scavenge Supply Container',
          sublabel: `${n.itemIds.length} resource items inside`,
        };
      }
    }

    // 6. Drivable & Shared Multiplayer Getaway Vehicles (generous reach so everyone can jump in one car!)
    if (this.playerY < 3.2) {
      const veh = this.findClosestVehicle(this.inMultiplayerRoom ? 9.0 : 5.6);
      if (veh) {
        const occCount = veh.occupants.length;
        const hasOtherDriver = Boolean(veh.driverId && veh.driverId !== this.localPlayerId);
        if (this.inMultiplayerRoom && hasOtherDriver) {
          if (occCount >= veh.maxSeats) {
            return {
              kind: 'vehicle',
              id: veh.id,
              label: `${veh.name} Full (${occCount}/${veh.maxSeats})`,
              sublabel: `Driver: ${veh.driverName || 'Teammate'}`,
            };
          }
          return {
            kind: 'vehicle',
            id: veh.id,
            label: `Get In ${veh.name} (${occCount}/${veh.maxSeats})`,
            sublabel: `Driver: ${veh.driverName || 'Teammate'} · Escape together!`,
          };
        }
        return {
          kind: 'vehicle',
          id: veh.id,
          label: this.inMultiplayerRoom
            ? `Drive ${veh.name} (${occCount}/${veh.maxSeats} seats)`
            : `Drive ${veh.name} (6 Seats)`,
          sublabel: `Fuel ${Math.round(veh.fuel)}% · Condition ${Math.round(veh.durability)}%`,
        };
      }
    }

    return null;
  }

  private getGroundHeightAt(x: number, z: number, currentY: number): number {
    let bestY = 0;
    for (const p of this.floorPlatforms) {
      if (
        x >= p.minX &&
        x <= p.maxX &&
        z >= p.minZ &&
        z <= p.maxZ &&
        p.y <= currentY + 1.45 &&
        p.y > bestY
      ) {
        bestY = p.y;
      }
    }
    for (const el of this.elevators) {
      if (
        Math.abs(x - el.x) <= 1.45 &&
        Math.abs(z - el.z) <= 1.45 &&
        el.currentY + 0.14 <= currentY + 1.45 &&
        el.currentY + 0.14 > bestY
      ) {
        bestY = el.currentY + 0.14;
      }
    }
    return bestY;
  }

  private updateElevators(dt: number) {
    for (const el of this.elevators) {
      const targetY = el.floors[el.targetFloorIdx].y;
      const wantOpen = el.moving ? 0 : 1;
      el.doorOpen01 = THREE.MathUtils.damp(el.doorOpen01, wantOpen, 9, dt);
      const slide = 0.62 + el.doorOpen01 * 0.64;
      el.doorLeft.position.x = -slide;
      el.doorRight.position.x = slide;

      if (el.moving) {
        const diff = targetY - el.currentY;
        const speed = 9.5;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
        el.currentY += step;
        el.cabGroup.position.y = el.currentY;

        if (el.passengerRiding) {
          this.playerY = el.currentY + 0.14;
          this.playerVelY = 0;
          // Keep player gently centered inside the moving cab
          this.playerX = THREE.MathUtils.damp(this.playerX, el.x, 8, dt);
          this.playerZ = THREE.MathUtils.damp(this.playerZ, el.z, 8, dt);
        }

        if (Math.abs(targetY - el.currentY) < 0.04) {
          el.currentY = targetY;
          el.cabGroup.position.y = targetY;
          el.currentFloorIdx = el.targetFloorIdx;
          el.moving = false;
          if (el.passengerRiding) {
            this.playerY = targetY + 0.14;
            el.passengerRiding = false;
          }
          gameAudio.playElevatorChime();
        }
      }
    }
  }

  private updateCreepyInteriors(dt: number) {
    const t = performance.now() * 0.001;
    // Animate flickering damaged fluorescent tubes & red emergency sconces (zero WebGL light cost!)
    for (const f of this.flickeringFixtures) {
      if (f.isRed) {
        const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * f.speed + f.phase));
        f.mat.color.copy(f.baseColor).multiplyScalar(pulse);
      } else {
        const wave = Math.sin(t * f.speed + f.phase) * Math.sin(t * f.speed * 2.7 + f.phase * 1.9);
        const sputter = wave < -0.58 ? 0.12 : wave < -0.22 ? 0.48 : 0.95;
        f.mat.color.copy(f.baseColor).multiplyScalar(sputter);
      }
    }

    // Activate 1 single pooled shadowless eerie interior light ONLY while player is inside a creepy building
    if (this.interiorCreepLight) {
      let insideCreepy: (typeof LANDMARKS)[number] | null = null;
      if (this.playerY < 10) {
        for (const lm of LANDMARKS) {
          if (
            lm.creepyInterior &&
            Math.abs(this.playerX - lm.x) < lm.width * 0.5 &&
            Math.abs(this.playerZ - lm.z) < lm.depth * 0.5
          ) {
            insideCreepy = lm;
            break;
          }
        }
      }
      if (insideCreepy) {
        const isMedical =
          insideCreepy.kind === 'hospital' ||
          insideCreepy.kind === 'clinic' ||
          insideCreepy.kind === 'pharmacy';
        this.interiorCreepLight.color.set(isMedical ? '#6ee7b7' : '#fbbf24');
        this.interiorCreepLight.position.set(this.playerX, this.playerY + 3.4, this.playerZ);
        const flicker = Math.sin(t * 14.5) * Math.sin(t * 6.3) < -0.55 ? 0.35 : 1.55;
        this.interiorCreepLight.intensity = THREE.MathUtils.damp(
          this.interiorCreepLight.intensity,
          flicker,
          18,
          dt
        );
      } else if (this.interiorCreepLight.intensity > 0.01) {
        this.interiorCreepLight.intensity = 0;
      }
    }
  }

  private rebuildColliderGrid() {
    for (let i = 0; i < this.colliderGrid.length; i++) {
      this.colliderGrid[i].length = 0;
    }
    for (const b of this.colliders) {
      const cMinX = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((b.minX - GRID_MIN) / GRID_CELL_SIZE)));
      const cMaxX = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((b.maxX - GRID_MIN) / GRID_CELL_SIZE)));
      const cMinZ = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((b.minZ - GRID_MIN) / GRID_CELL_SIZE)));
      const cMaxZ = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((b.maxZ - GRID_MIN) / GRID_CELL_SIZE)));
      for (let gz = cMinZ; gz <= cMaxZ; gz++) {
        const rowOffset = gz * GRID_DIM;
        for (let gx = cMinX; gx <= cMaxX; gx++) {
          this.colliderGrid[rowOffset + gx].push(b);
        }
      }
    }
  }

  private resolveCollision(
    x: number,
    z: number,
    radius: number,
    y = 0,
    collideVehicles = false,
    ignoreVehicleId?: string
  ): [number, number] {
    let rx = THREE.MathUtils.clamp(x, -162, 162);
    let rz = THREE.MathUtils.clamp(z, -162, 162);

    const resolveBox = (b: ColliderBox) => {
      const minY = b.minY ?? 0;
      if (y + 1.65 <= minY || y >= b.maxY - 0.12) return;
      if (
        rx + radius > b.minX &&
        rx - radius < b.maxX &&
        rz + radius > b.minZ &&
        rz - radius < b.maxZ
      ) {
        const penL = Math.abs(rx + radius - b.minX);
        const penR = Math.abs(b.maxX - (rx - radius));
        const penT = Math.abs(rz + radius - b.minZ);
        const penB = Math.abs(b.maxZ - (rz - radius));
        const minPen = Math.min(penL, penR, penT, penB);
        if (minPen === penL) rx = b.minX - radius;
        else if (minPen === penR) rx = b.maxX + radius;
        else if (minPen === penT) rz = b.minZ - radius;
        else rz = b.maxZ + radius;
      }
    };

    const nearShelter = rx > -82 && rx < -38 && rz > 38 && rz < 82;

    // 3-iteration constraint relaxation over O(1) spatial hash cells prevents corner-clipping cleanly!
    for (let iter = 0; iter < 3; iter++) {
      const stamp = ++this.colliderQueryStamp;
      const cMinX = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((rx - radius - GRID_MIN) / GRID_CELL_SIZE)));
      const cMaxX = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((rx + radius - GRID_MIN) / GRID_CELL_SIZE)));
      const cMinZ = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((rz - radius - GRID_MIN) / GRID_CELL_SIZE)));
      const cMaxZ = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((rz + radius - GRID_MIN) / GRID_CELL_SIZE)));

      for (let gz = cMinZ; gz <= cMaxZ; gz++) {
        const rowOffset = gz * GRID_DIM;
        for (let gx = cMinX; gx <= cMaxX; gx++) {
          const cell = this.colliderGrid[rowOffset + gx];
          for (let ci = 0; ci < cell.length; ci++) {
            const b = cell[ci];
            if (b.stamp === stamp) continue;
            b.stamp = stamp;
            resolveBox(b);
          }
        }
      }

      if (nearShelter) {
        for (let si = 0; si < this.shelterColliders.length; si++) {
          resolveBox(this.shelterColliders[si]);
        }
      }

      // Solid vehicle-body collision so players can't walk through cars & cars collide realistically!
      if (collideVehicles && y < 2.0) {
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          const v = this.vehicles[vi];
          if (v.id === ignoreVehicleId) continue;
          const vehR = 2.05;
          const dx = rx - v.x;
          const dz = rz - v.z;
          const minDist = radius + vehR;
          if (Math.abs(dx) >= minDist || Math.abs(dz) >= minDist) continue;
          const dist = Math.hypot(dx, dz);
          if (dist < minDist) {
            const nx = dist > 0.001 ? dx / dist : 1;
            const nz = dist > 0.001 ? dz / dist : 0;
            rx = v.x + nx * minDist;
            rz = v.z + nz * minDist;
          }
        }
      }
    }

    rx = THREE.MathUtils.clamp(rx, -162, 162);
    rz = THREE.MathUtils.clamp(rz, -162, 162);
    return [rx, rz];
  }

  /** Sub-stepped swept collision movement so fast cars & sprinting players never tunnel through walls */
  private moveWithCollision(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    y = 0,
    collideVehicles = false,
    ignoreVehicleId?: string
  ): [number, number] {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.35) {
      return this.resolveCollision(toX, toZ, radius, y, collideVehicles, ignoreVehicleId);
    }
    const steps = Math.min(8, Math.ceil(dist / 0.38));
    let cx = fromX;
    let cz = fromZ;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const targetX = fromX + dx * t;
      const targetZ = fromZ + dz * t;
      const [rx, rz] = this.resolveCollision(targetX, targetZ, radius, y, collideVehicles, ignoreVehicleId);
      const blocked = Math.hypot(rx - targetX, rz - targetZ) > 0.04;
      cx = rx;
      cz = rz;
      if (blocked) break;
    }
    return [cx, cz];
  }

  private isPointBlockedBySolidWall(x: number, y: number, z: number): boolean {
    const gx = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((x - GRID_MIN) / GRID_CELL_SIZE)));
    const gz = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((z - GRID_MIN) / GRID_CELL_SIZE)));
    const cell = this.colliderGrid[gz * GRID_DIM + gx];
    for (let i = 0; i < cell.length; i++) {
      const b = cell[i];
      const minY = b.minY ?? 0;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && y >= minY && y <= b.maxY) {
        return true;
      }
    }
    if (x > -80 && x < -40 && z > 40 && z < 80) {
      for (let i = 0; i < this.shelterColliders.length; i++) {
        const b = this.shelterColliders[i];
        const minY = b.minY ?? 0;
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && y >= minY && y <= b.maxY) {
          return true;
        }
      }
    }
    return false;
  }

  // --- Per-Frame Simulation & Rendering ---

  private updateDayNightAndWeather(dt: number) {
    // Always keep bright, clear daylight — night time is completely removed
    const modeOverride = this.settings.timeOfDayMode as string | undefined;
    if (modeOverride && modeOverride !== 'dynamic') {
      if (modeOverride === 'morning') this.timeOfDay = 8.5;
      else if (modeOverride === 'sunset') this.timeOfDay = 16.15;
      else this.timeOfDay = 12.0; // noon or legacy night -> bright midday
    } else {
      // Smooth bright daylight cycle: 07:30 -> 16:30, then starts next bright morning
      this.timeOfDay += dt * 0.045;
      if (this.timeOfDay < 7.5 || this.timeOfDay >= 16.6) {
        if (this.timeOfDay >= 16.6) {
          this.dayCount++;
        }
        this.timeOfDay = 7.5;
      }
    }

    // Weather transitions
    if (this.settings.weatherMode && this.settings.weatherMode !== 'dynamic') {
      this.weather = this.settings.weatherMode === 'storm' ? 'rain' : this.settings.weatherMode;
    } else {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const r = Math.random();
        this.weather = r < 0.6 ? 'clear' : r < 0.82 ? 'fog' : 'rain';
        this.weatherTimer = 65 + Math.random() * 55;
      }
    }

    const t = Math.max(7.5, Math.min(16.6, this.timeOfDay));
    const isNight = false;

    // High daytime sun angle for crisp visibility across the whole city
    const sunAngle = ((t - 6) / 24) * Math.PI * 2;
    const sunY = Math.max(46, Math.sin(sunAngle) * 115);
    const sunX = Math.cos(sunAngle) * 110;
    this.sunLight.position.set(this.playerX + sunX, sunY, this.playerZ + 40);
    this.sunLight.target.position.set(this.playerX, 0, this.playerZ);

    if (t >= 15.2) {
      // Warm bright golden afternoon (never dark)
      const k = Math.min(1, (t - 15.2) / 1.4);
      _cSky.copy(SKY_DAY).lerp(SKY_SUNSET, k * 0.42);
      _cSun.copy(SUN_DAY).lerp(SUN_SUNSET, k * 0.5);
      this.sunLight.intensity = 1.82;
      this.hemiLight.intensity = 0.94;
      this.hemiLight.color.set('#cce0f2');
      this.hemiLight.groundColor.set('#54593e');
    } else {
      // Crisp bright morning / sunny natural midday
      _cSky.copy(SKY_DAY);
      _cSun.copy(SUN_DAY);
      this.sunLight.intensity = 1.92;
      this.hemiLight.intensity = 0.98;
      this.hemiLight.color.set('#c2e0f7');
      this.hemiLight.groundColor.set('#4b5d3f');
    }

    if (this.weather === 'rain') {
      _cSky.multiplyScalar(0.84);
      if (dt > 0 && this.mode === 'playing') {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningFlash = 1.0;
          this.lightningTimer = 11 + Math.random() * 14;
          gameAudio.playThunder();
        }
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      const pulse = this.lightningFlash > 0.55 || (this.lightningFlash > 0.18 && this.lightningFlash < 0.34)
        ? this.lightningFlash
        : this.lightningFlash * 0.25;
      _cSky.lerp(_cLightning, Math.min(0.85, pulse * 0.8));
      this.sunLight.intensity += pulse * 2.8;
      this.hemiLight.intensity += pulse * 1.1;
    }

    // Keep panoramic natural daylight sky dome centered around player
    if (this.skyDome) {
      this.skyDome.position.set(this.playerX, 0, this.playerZ);
      const skyMat = this.skyDome.material as THREE.MeshBasicMaterial;
      if (this.weather === 'rain') {
        skyMat.color.set('#b4c8d8');
      } else if (t >= 15.2) {
        skyMat.color.set('#fff4e2');
      } else {
        skyMat.color.set('#ffffff');
      }
    }

    // Dynamic wet road reflections
    const targetRoadRough = this.weather === 'rain' ? 0.24 : 0.64;
    const targetRoadMetal = this.weather === 'rain' ? 0.26 : 0.12;
    for (const rMat of this.roadMaterials) {
      if (Math.abs(rMat.roughness - targetRoadRough) > 0.01) {
        rMat.roughness = THREE.MathUtils.damp(rMat.roughness, targetRoadRough, 1.5, Math.max(dt, 0.016));
        rMat.metalness = THREE.MathUtils.damp(rMat.metalness, targetRoadMetal, 1.5, Math.max(dt, 0.016));
      }
    }

    this.scene.background = _cSky;
    _cFog.copy(_cSky);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_cFog);
    fog.density =
      this.weather === 'fog'
        ? 0.0132
        : this.weather === 'rain'
          ? 0.0082
          : 0.0034;

    this.sunLight.color.copy(_cSun);
    this.lampBulbMat.emissiveIntensity = this.weather === 'rain' ? 1.4 : 0.2;

    // Tactical Player Flashlight
    const isDim = isNight || this.weather === 'rain' || this.weather === 'fog';
    const flashActive = this.mode === 'playing' && !this.activeVehicle && this.flashlightEnabled;
    if (flashActive) {
      const originX = this.playerX + Math.cos(this.camYaw) * 0.24;
      const originY = this.playerY + 1.42;
      const originZ = this.playerZ - Math.sin(this.camYaw) * 0.24;
      const lookX = originX - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 18;
      const lookY = originY - Math.sin(this.camPitch) * 14 - 0.8;
      const lookZ = originZ - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 18;

      if (this.flashlightSpot) {
        this.flashlightSpot.position.set(originX, originY, originZ);
        this.flashlightSpot.target.position.set(lookX, lookY, lookZ);
        this.flashlightSpot.intensity = isDim ? 9.5 : 3.2;
      }
      this.flashlightCone.visible = isDim;
      if (this.flashlightCone.visible) {
        this.flashlightCone.position.set(originX, originY, originZ);
        this.flashlightCone.lookAt(lookX, lookY, lookZ);
      }
    } else {
      if (this.flashlightSpot) this.flashlightSpot.intensity = 0;
      this.flashlightCone.visible = false;
    }

    // Vehicle headlights intensity at night or rainstorms
    for (const v of this.vehicles) {
      const lit = isDim || v === this.activeVehicle;
      for (const spot of v.rig.headlights) {
        spot.intensity = lit ? 5.2 : 0;
      }
      if (v.rig.sirenBar) {
        const m = v.rig.sirenBar.material as THREE.MeshStandardMaterial;
        const flash = Math.sin(performance.now() * 0.012) > 0;
        m.emissive.set(flash ? '#ef4444' : '#3b82f6');
      }
    }

    // Driving Rain Streaks with subtle wind slant around player
    if (this.rainPoints) {
      this.rainPoints.visible = this.weather === 'rain';
      if (this.rainPoints.visible) {
        this.rainPoints.position.set(this.playerX, 0, this.playerZ);
        const attr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let ry = attr.getY(i) - dt * 31;
          let rx = attr.getX(i) + dt * 3.2;
          if (ry < 0) ry = 28;
          if (rx > 45) rx = -45;
          attr.setXY(i, rx, ry);
        }
        attr.needsUpdate = true;
      }
    }
  }

  private pollGamepad(dt: number) {
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.gamepadSprint = false;
    this.gamepadVehThrottle = 0;
    this.gamepadVehBrake = 0;
    this.gamepadVehSteer = 0;
    this.gamepadVehHandbrake = false;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    if (!pad) return;

    const deadzone = (v: number, dz = 0.16) => (Math.abs(v) < dz ? 0 : v);
    const lx = deadzone(pad.axes[0] || 0);
    const ly = deadzone(pad.axes[1] || 0);
    const rx = deadzone(pad.axes[2] || 0);
    const ry = deadzone(pad.axes[3] || 0);

    const aimMult = this.isAiming ? this.settings.aimSensitivity : 1.0;
    const lookSpeed = 2.4 * this.settings.sensitivity * aimMult;
    if (rx !== 0 || ry !== 0) {
      this.camYaw -= rx * lookSpeed * dt;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + ry * lookSpeed * 0.75 * dt, -0.45, 1.05);
    }

    const lt = pad.buttons[6]?.value || 0;
    const rt = pad.buttons[7]?.value || 0;

    const justPressed = (idx: number) => {
      const cur = Boolean(pad.buttons[idx]?.pressed);
      const prev = Boolean(this.gamepadPrevButtons[idx]);
      return cur && !prev;
    };

    if (this.activeVehicle) {
      this.gamepadVehThrottle = rt;
      this.gamepadVehBrake = lt;
      this.gamepadVehSteer = lx;
      this.gamepadVehHandbrake = Boolean(pad.buttons[0]?.pressed);
      if (justPressed(2)) this.triggerInteract(); // X exits vehicle
      if (justPressed(3)) this.toggleVehicleCamera(); // Y toggles interior/exterior
      if (justPressed(10)) this.honkHorn(); // L3 honks horn
    } else {
      this.gamepadMoveX = lx;
      this.gamepadMoveY = ly;
      this.gamepadSprint = Boolean(pad.buttons[10]?.pressed);
      this.isAiming = lt > 0.25 || this.draggingLook;
      if (rt > 0.35) {
        this.tryFireWeapon();
      } else if (!this.mouseDown) {
        this.semiAutoFired = false;
      }
      if (justPressed(0)) this.triggerJump(); // A jump
      if (justPressed(1)) this.toggleCrouch(); // B crouch
      if (justPressed(2)) {
        // X interacts if prompt nearby, otherwise reloads
        if (this.computeNearbyPrompt()) this.triggerInteract();
        else this.triggerReload();
      }
      if (justPressed(3)) this.callbacks.onCycleWeapon?.(); // Y cycle weapon
      if (justPressed(4)) this.callbacks.onToggleWeaponWheel?.(); // LB weapon wheel
      if (justPressed(5)) this.triggerAbility(); // RB ability
    }

    this.gamepadPrevButtons = pad.buttons.map((b) => Boolean(b.pressed));
  }

  private updateWeaponAnimations(dt: number, isMoving: boolean, isSprinting: boolean) {
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    if (this.meleeSwingTimer > 0) this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - dt);
    if (this.grenadeThrowAnimTimer > 0) {
      this.grenadeThrowAnimTimer = Math.max(0, this.grenadeThrowAnimTimer - dt);
      if (this.playerRig && this.grenadeThrowAnimTimer > 0) {
        const tp = 1 - this.grenadeThrowAnimTimer / 0.44;
        const swing = Math.sin(tp * Math.PI);
        this.playerRig.rightArm.rotation.x = -0.75 - swing * 1.45;
        this.playerRig.rightElbow.rotation.x = -0.35 - (1 - tp) * 0.55;
      }
    }
    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 14, dt);

    // Handle smooth weapon switch dip & swap
    if (this.weaponSwitchTimer > 0) {
      const prev = this.weaponSwitchTimer;
      this.weaponSwitchTimer = Math.max(0, this.weaponSwitchTimer - dt);
      if (prev > 0.19 && this.weaponSwitchTimer <= 0.19 && this.pendingWeaponSwap) {
        const swap = this.pendingWeaponSwap;
        this.pendingWeaponSwap = null;
        this.applyWeaponLoadoutNow(swap.weaponId, swap.levels, swap.cosmetics);
      }
    }

    const reloadProg =
      this.reloading && this.reloadDuration > 0
        ? 1 - Math.max(0, this.reloadTimer) / this.reloadDuration
        : 0;

    // Animate slide/bolt, magazine drop/insert, and 3D muzzle flash on both 3P and 1P rigs
    this.rigsToAnimate.length = 0;
    const rigsToAnimate = this.rigsToAnimate;
    if (this.playerRig?.weaponRig) rigsToAnimate.push(this.playerRig.weaponRig);
    if (this.fpViewmodel?.weaponRig) rigsToAnimate.push(this.fpViewmodel.weaponRig);

    const activeEq = EQUIPMENT_BY_ID.get(this.equippedWeaponId) || EQUIPMENT[0];
    const activeLvl = this.weaponLevels[activeEq.id] || 1;
    const activeSuppressed =
      activeLvl >= 3 && activeEq.category !== 'shotgun' && activeEq.category !== 'melee';
    const flashCaliberScale = activeSuppressed
      ? 0.42
      : activeEq.category === 'shotgun'
        ? 1.38
        : activeEq.category === 'marksman'
          ? 1.24
          : activeEq.category === 'sidearm'
            ? 0.74
            : activeEq.category === 'smg'
              ? 0.84
              : 1.02;

    for (const rig of rigsToAnimate) {
      const flashOn = this.muzzleFlashTimer > 0;
      rig.muzzleFlash.visible = flashOn;
      if (flashOn) {
        rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        const s = (0.88 + Math.random() * 0.48) * flashCaliberScale;
        rig.muzzleFlash.scale.set(s, s, s);
      }
    }

    // Dynamic orange muzzle flash point light anchored directly at the weapon's real barrel tip
    if (this.muzzleLight) {
      if (this.muzzleFlashTimer > 0 && !this.activeVehicle) {
        this.muzzleLight.position.copy(this.muzzleWorldPos);
        this.muzzleLight.intensity = 16 * flashCaliberScale * (this.muzzleFlashTimer / 0.055);
      } else {
        this.muzzleLight.intensity = 0;
      }
    }

    for (const rig of rigsToAnimate) {

      // Slide/bolt blowback on fire OR rack during final 25% of reload
      let boltPull = this.recoilKick * 0.048;
      if (this.reloading && reloadProg > 0.78) {
        boltPull = Math.sin(((reloadProg - 0.78) / 0.22) * Math.PI) * 0.055;
      }
      rig.slideOrBolt.position.z = rig.slideRestZ - boltPull;

      // Magazine drop & re-insertion during reload
      let magDrop = 0;
      if (this.reloading) {
        if (reloadProg < 0.35) magDrop = (reloadProg / 0.35) * 0.19;
        else if (reloadProg < 0.65) magDrop = 0.19;
        else if (reloadProg < 0.85) magDrop = (1 - (reloadProg - 0.65) / 0.2) * 0.19;
      }
      rig.magazine.position.y = rig.magRestY - magDrop;
    }

    // Animate 1P Camera-Space Viewmodel (Hip <-> ADS sights, walk bob, crouch cant, reload tilt, melee slash)
    if (this.fpViewmodel) {
      const eq = EQUIPMENT.find((e) => e.id === this.equippedWeaponId) || EQUIPMENT[0];
      const scopedMarksman =
        this.cameraMode === 'first_person' && eq.category === 'marksman' && this.aimBlend > 0.72;
      this.fpRigRoot.visible =
        this.mode === 'playing' &&
        this.cameraMode === 'first_person' &&
        !this.activeVehicle &&
        !this.playerTurned &&
        !scopedMarksman;

      const t = performance.now() * 0.001;
      const bobFreq = isSprinting ? 12.5 : 8.2;
      const bobAmp = isMoving ? (isSprinting ? 0.018 : 0.01) * (1 - this.aimBlend * 0.75) : 0.0025;
      const bobX = Math.cos(isMoving ? this.playerAnimPhase : t * 1.8) * bobAmp;
      const bobY = Math.abs(Math.sin(isMoving ? this.playerAnimPhase : t * 1.8)) * bobAmp;

      // Hip vs ADS anchor offsets tuned per weapon category
      const hipX = eq.category === 'sidearm' ? 0.19 : 0.22;
      const hipY = eq.category === 'melee' ? -0.24 : -0.215;
      const hipZ = eq.category === 'sidearm' ? -0.38 : -0.44;
      const adsY = eq.category === 'sidearm' ? -0.105 : -0.145;
      const adsZ = eq.category === 'sidearm' ? -0.32 : -0.34;

      const switchDip =
        this.weaponSwitchTimer > 0
          ? Math.sin((this.weaponSwitchTimer / 0.38) * Math.PI) * 0.34
          : 0;
      const reloadDip = this.reloading ? Math.sin(reloadProg * Math.PI) * 0.09 : 0;
      const reloadRoll = this.reloading ? Math.sin(reloadProg * Math.PI) * 0.58 : 0;
      const sprintPitch = isSprinting && !this.isAiming && !this.reloading ? -0.22 : 0;
      const sprintYaw = isSprinting && !this.isAiming && !this.reloading ? 0.38 : 0;

      this.aimSwayYaw = THREE.MathUtils.damp(this.aimSwayYaw, 0, 11, dt);
      this.aimSwayPitch = THREE.MathUtils.damp(this.aimSwayPitch, 0, 11, dt);

      const targetX =
        THREE.MathUtils.lerp(hipX, 0.0, this.aimBlend) + bobX - this.aimSwayYaw * 0.07;
      const targetY =
        THREE.MathUtils.lerp(hipY, adsY, this.aimBlend) -
        bobY -
        switchDip -
        reloadDip +
        this.recoilKick * 0.025 +
        this.aimSwayPitch * 0.05;
      const targetZ =
        THREE.MathUtils.lerp(hipZ, adsZ, this.aimBlend) + this.recoilKick * 0.075;

      this.fpViewmodel.container.position.set(targetX, targetY, targetZ);

      // Melee swing arc
      let meleePitch = 0;
      let meleeYaw = 0;
      if (this.meleeSwingTimer > 0) {
        const sp = Math.sin((this.meleeSwingTimer / 0.28) * Math.PI);
        meleePitch = -sp * 1.15;
        meleeYaw = sp * 0.85;
      }

      this.fpViewmodel.container.rotation.set(
        this.recoilKick * 0.14 + sprintPitch + meleePitch - switchDip * 1.4 - this.aimSwayPitch * 0.45,
        sprintYaw + meleeYaw - this.aimSwayYaw * 0.72,
        reloadRoll + this.crouchBlend * (1 - this.aimBlend) * 0.12 - this.aimSwayYaw * 0.26
      );
    }

    // Tactical Weapon Red Laser Sight during ADS
    const showLaser =
      this.mode === 'playing' &&
      !this.activeVehicle &&
      this.isAiming &&
      !this.reloading &&
      activeEq.slot === 'ranged' &&
      this.dodgeTimer <= 0;
    if (showLaser) {
      this.computePlayerAimPoint(this.currentAimPoint);
      if (this.cameraMode === 'first_person' && this.fpViewmodel?.weaponRig) {
        this.fpViewmodel.weaponRig.muzzlePoint.getWorldPosition(this.muzzleWorldPos);
      } else if (this.playerRig?.weaponRig) {
        this.playerRig.weaponRig.muzzlePoint.getWorldPosition(this.muzzleWorldPos);
      } else {
        this.muzzleWorldPos.set(this.playerX, this.playerY + 1.42, this.playerZ);
      }
      const dist = this.muzzleWorldPos.distanceTo(this.currentAimPoint);
      if (dist > 0.4) {
        this.adsLaserBeam.visible = true;
        this.adsLaserBeam.position.copy(this.muzzleWorldPos);
        this.adsLaserBeam.lookAt(this.currentAimPoint);
        this.adsLaserBeam.scale.set(1, 1, dist);
        this.adsLaserDot.visible = true;
        _v2.subVectors(this.currentAimPoint, this.muzzleWorldPos).normalize();
        this.adsLaserDot.position.copy(this.currentAimPoint).addScaledVector(_v2, -0.06);
      } else {
        this.adsLaserBeam.visible = false;
        this.adsLaserDot.visible = false;
      }
    } else {
      this.adsLaserBeam.visible = false;
      this.adsLaserDot.visible = false;
    }
  }

  private updatePlaying(dt: number) {
    const charDef = CHARACTER_BY_ID.get(this.selectedCharId) || CHARACTERS[0];
    const isNight = this.timeOfDay < 5.5 || this.timeOfDay > 19.5;
    const kb = this.settings.keyBindings;

    this.pollGamepad(dt);

    // Cooldowns & survival vitals
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.abilityCooldown > 0) this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    if (this.abilityBuffTimer > 0) this.abilityBuffTimer = Math.max(0, this.abilityBuffTimer - dt);
    if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }
    if (this.brakeScreechCooldown > 0) this.brakeScreechCooldown = Math.max(0, this.brakeScreechCooldown - dt);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammo = this.maxAmmo;
      }
    }

    this.aimBlend = THREE.MathUtils.damp(this.aimBlend, this.isAiming && !this.activeVehicle ? 1 : 0, 14, dt);
    this.crouchBlend = THREE.MathUtils.damp(this.crouchBlend, this.isCrouching && !this.activeVehicle ? 1 : 0, 12, dt);

    if (this.mouseDown && !this.activeVehicle) {
      this.tryFireWeapon();
    }

    // Gradual hunger / thirst
    this.hunger = Math.max(0, this.hunger - dt * 0.085);
    this.thirst = Math.max(0, this.thirst - dt * 0.11);
    if (this.hunger <= 0 || this.thirst <= 0) {
      this.playerHp = Math.max(1, this.playerHp - dt * 1.4);
    }

    // Fade screen-edge bite blood splatter smoothly
    if (this.biteBloodAlpha > 0) {
      this.biteBloodAlpha = Math.max(0, this.biteBloodAlpha - dt * (this.playerTurned ? 0.25 : 0.58));
    }
    if (this.respawnInvulnTimer > 0) {
      this.respawnInvulnTimer = Math.max(0, this.respawnInvulnTimer - dt);
    }

    // Player Infection countdown -> Turns player into a Zombie if uncured!
    if (this.playerInfected && !this.playerTurned) {
      this.playerInfectionTimer -= dt;
      if (this.playerInfectionTimer <= 0) {
        this.turnLocalPlayerIntoZombie();
      }
    }

    // While turned into a zombie: play eerie growls & handle solo auto-respawn (multiplayer waits for teammates to kill them!)
    if (this.playerTurned) {
      this.turnedGrowlTimer -= dt;
      if (this.turnedGrowlTimer <= 0) {
        this.turnedGrowlTimer = 3.2 + Math.random() * 2.5;
        gameAudio.playZombieGrowl(false);
      }
      if (!this.inMultiplayerRoom && this.soloTurnedRespawnTimer > 0) {
        this.soloTurnedRespawnTimer -= dt;
        if (this.soloTurnedRespawnTimer <= 0) {
          this.respawnFromTurned();
        }
      }
    }

    // Movement input (Customizable PC Key Bindings + Mobile Virtual Joystick + Gamepad)
    let moveF = 0;
    let moveR = 0;
    if (this.keys.has(kb.forward) || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has(kb.backward) || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has(kb.right) || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has(kb.left) || this.keys.has('ArrowLeft')) moveR -= 1;

    moveF += -this.touchMoveY - this.gamepadMoveY;
    moveR += this.touchMoveX + this.gamepadMoveX;

    let playerMoving = false;
    let playerSprinting = false;

    const isDrivingLocally =
      Boolean(this.activeVehicle) && (!this.inMultiplayerRoom || this.localSeatIndex === 0);

    if (this.activeVehicle && isDrivingLocally) {
      // Dedicated Continuous Vehicle Physics (PC Keys + Turbo Boost + Gamepad + Mobile Hold Pad/Tilt/Wheel UI)
      const v = this.activeVehicle;
      const handling = VEHICLE_HANDLING_PROFILES[v.type] || VEHICLE_HANDLING_PROFILES.sedan;

      const turboBoost =
        this.keys.has(kb.sprint) || this.keys.has('ShiftRight') || this.touchSprinting;
      const maxSpd = v.maxSpeed * (1 + this.vehicleUpgradeLevel * 0.15) * (turboBoost ? 1.22 : 1.0);
      const baseAccel = handling.accel * (1 + this.vehicleUpgradeLevel * 0.14) * (turboBoost ? 1.28 : 1.0);

      const ui = this.vehicleControlInput;
      const throttle = Math.min(1, Math.max(0, moveF, ui.throttle, this.gamepadVehThrottle));
      const reverseReq = Math.min(1, Math.max(0, -moveF, ui.reverse));
      const brakeReq = Math.min(1, Math.max(0, ui.brake, this.gamepadVehBrake));
      const handbrake =
        this.keys.has(kb.handbrake) ||
        this.keys.has('Space') ||
        ui.handbrake ||
        this.gamepadVehHandbrake;
      v.handbrake = handbrake;

      // Smooth throttle & brake pedal pressure ramps (prevents jerky snapping while staying responsive)
      const effectiveThrottleTarget = brakeReq < 0.05 && !handbrake ? throttle : 0;
      this.vehicleThrottleSmooth = THREE.MathUtils.damp(
        this.vehicleThrottleSmooth,
        effectiveThrottleTarget,
        effectiveThrottleTarget > this.vehicleThrottleSmooth ? 7.5 : 12.0,
        dt
      );
      this.vehicleBrakeSmooth = THREE.MathUtils.damp(
        this.vehicleBrakeSmooth,
        brakeReq,
        brakeReq > this.vehicleBrakeSmooth ? 10.5 : 14.0,
        dt
      );

      // Smooth steering input with gradual natural return-to-center when released
      const rawSteer = THREE.MathUtils.clamp(moveR + ui.steer + this.gamepadVehSteer, -1, 1);
      const steerDampRate = Math.abs(rawSteer) > 0.01 ? handling.steerTurn : handling.steerCenter;
      v.steeringAngle = THREE.MathUtils.damp(v.steeringAngle, rawSteer, steerDampRate, dt);
      if (Math.abs(rawSteer) <= 0.01 && Math.abs(v.steeringAngle) < 0.002) {
        v.steeringAngle = 0;
      }

      if (v.fuel > 0 && v.durability > 5) {
        if (brakeReq > 0.05) {
          // Continuous hydraulic foot brake smoothly slows forward OR reverse motion to a full stop
          const brakeDecel =
            (handling.brake + Math.abs(v.speed) * 0.52) *
            Math.max(0.25, this.vehicleBrakeSmooth) *
            dt;
          if (Math.abs(v.speed) <= brakeDecel) {
            v.speed = 0;
          } else {
            v.speed -= Math.sign(v.speed) * brakeDecel;
          }
        } else if (throttle > 0.05 && !handbrake) {
          if (v.speed < -0.25) {
            // Smoothly brake through zero if currently rolling backwards
            const stopDecel = (handling.brake * 0.85 + Math.abs(v.speed) * 0.45) * throttle * dt;
            v.speed = Math.min(0, v.speed + stopDecel);
          } else {
            // Progressive torque-curved forward acceleration while held
            const speedRatio = Math.min(1, Math.max(0, v.speed) / Math.max(1, maxSpd));
            const torqueCurve = 0.42 + 0.58 * Math.max(0, 1 - speedRatio * 0.72);
            const pedalFactor = Math.max(0.22, this.vehicleThrottleSmooth);
            v.speed = Math.min(maxSpd, v.speed + baseAccel * torqueCurve * pedalFactor * dt);
          }
        } else if (reverseReq > 0.05 && !handbrake) {
          if (v.speed > 0.5) {
            // Smoothly brake forward speed before engaging reverse gear
            const stopDecel = (handling.brake * 0.85 + v.speed * 0.45) * reverseReq * dt;
            v.speed = Math.max(0, v.speed - stopDecel);
          } else {
            const maxRevSpd = maxSpd * 0.52;
            const revRatio = Math.min(1, Math.abs(Math.min(0, v.speed)) / Math.max(1, maxRevSpd));
            const revTorque = 0.48 + 0.52 * Math.max(0, 1 - revRatio * 0.7);
            v.speed = Math.max(-maxRevSpd, v.speed - baseAccel * 0.82 * revTorque * reverseReq * dt);
          }
        } else {
          // Natural rolling momentum + aerodynamic drag coasting to a smooth rest
          const coastDecel = (handling.coastDrag + Math.abs(v.speed) * 0.16) * dt;
          if (Math.abs(v.speed) <= coastDecel) {
            v.speed = 0;
          } else {
            v.speed -= Math.sign(v.speed) * coastDecel;
          }
        }
      } else {
        const emptyDecel = (handling.coastDrag * 2.2 + Math.abs(v.speed) * 0.35) * dt;
        if (Math.abs(v.speed) <= emptyDecel) {
          v.speed = 0;
        } else {
          v.speed -= Math.sign(v.speed) * emptyDecel;
        }
      }

      if (handbrake) {
        if (Math.abs(v.speed) > 9 && this.brakeScreechCooldown <= 0) {
          gameAudio.playBrakeScreech();
          this.brakeScreechCooldown = 0.65;
        }
        const hbDecel = (handling.brake * 0.92 + Math.abs(v.speed) * 0.65) * dt;
        if (Math.abs(v.speed) <= hbDecel) {
          v.speed = 0;
        } else {
          v.speed -= Math.sign(v.speed) * hbDecel;
        }
      }

      const driftBoost = handbrake && Math.abs(v.speed) > 4 ? 1.45 : 1.0;
      const absSpeed = Math.abs(v.speed);
      const steerFactor =
        absSpeed < 0.08
          ? 0
          : Math.min(1, absSpeed / 3.8) * (v.speed >= -0.05 ? 1 : -1);
      const speedSteerScale = handling.maxYawRate / (1 + absSpeed * handling.highSpeedSteerDamp);
      v.rotY -= v.steeringAngle * speedSteerScale * driftBoost * steerFactor * dt;

      const nextX = v.x + Math.sin(v.rotY) * v.speed * dt;
      const nextZ = v.z + Math.cos(v.rotY) * v.speed * dt;
      const [colX, colZ] = this.moveWithCollision(v.x, v.z, nextX, nextZ, 2.08, 0, true, v.id);

      // Auto-pick up any nearby squadmates running alongside the getaway car!
      if (!this.inMultiplayerRoom && Math.abs(v.speed) < 14) {
        this.boardNearbyCrewIntoVehicle(v, 8.5);
      }

      if (Math.hypot(colX - nextX, colZ - nextZ) > 0.14 && Math.abs(v.speed) > 4.5) {
        v.durability = Math.max(0, v.durability - Math.abs(v.speed) * 0.42);
        this.cameraShake = Math.max(this.cameraShake, Math.min(1.1, Math.abs(v.speed) * 0.045));
        v.speed *= -0.22;
        gameAudio.playHitImpact();
      }
      v.x = colX;
      v.z = colZ;
      if (Math.abs(v.speed) > 0.5) {
        v.fuel = Math.max(0, v.fuel - dt * (0.42 + Math.abs(v.speed) * 0.028));
      }

      v.rig.root.position.set(v.x, 0, v.z);
      v.rig.root.rotation.y = v.rotY;

      // Realistic Vehicle Suspension Physics: body roll into corners + nose pitch on acceleration/braking
      const accelDelta = (v.speed - this.prevVehicleSpeed) / Math.max(0.016, dt);
      this.prevVehicleSpeed = v.speed;
      const targetPitch = THREE.MathUtils.clamp(-accelDelta * 0.0022, -0.055, 0.055);
      const targetRoll = THREE.MathUtils.clamp(
        v.steeringAngle * (v.speed / Math.max(1, v.maxSpeed)) * 0.085,
        -0.075,
        0.075
      );
      if (v.rig.chassisGroup) {
        v.rig.chassisGroup.rotation.x = THREE.MathUtils.damp(v.rig.chassisGroup.rotation.x, targetPitch, 9, dt);
        v.rig.chassisGroup.rotation.z = THREE.MathUtils.damp(v.rig.chassisGroup.rotation.z, targetRoll, 9, dt);
      }

      // Rotate front wheel steering pivots & 3D interior steering wheel!
      for (const pivot of v.rig.frontWheelPivots) {
        pivot.rotation.y = -v.steeringAngle * 0.46;
      }
      v.rig.steeringWheel.rotation.z = v.steeringAngle * 2.35;
      for (const w of v.rig.wheels) {
        w.rotation.x += v.speed * dt * 2.2;
      }

      // High-impact vehicle ramming: zombies hit by a moving car immediately fall & die!
      if (Math.abs(v.speed) > 2.6) {
        const fwdX = Math.sin(v.rotY) * Math.sign(v.speed);
        const fwdZ = Math.cos(v.rotY) * Math.sign(v.speed);
        const sideX = Math.cos(v.rotY);
        const sideZ = -Math.sin(v.rotY);
        const hullDmg =
          v.type === 'raptor' || v.type === 'pickup' || v.type === 'offroad' || v.type === 'suv' ? 0.14 : 0.28;
        for (let i = this.zombies.length - 1; i >= 0; i--) {
          const z = this.zombies[i];
          if (z.y < 2.2 && Math.hypot(z.x - v.x, z.z - v.z) < 2.95) {
            const sideSign = ((z.x - v.x) * sideX + (z.z - v.z) * sideZ) >= 0 ? 1 : -1;
            const launchX = fwdX * 0.9 + sideX * sideSign * 0.55;
            const launchZ = fwdZ * 0.9 + sideZ * sideSign * 0.55;
            // Instant lethal roadkill for regular/special infected so they fall & die on impact!
            const impactDmg =
              z.archetype === 'boss'
                ? Math.max(140, Math.abs(v.speed) * 16)
                : z.hp + 999;
            this.damageZombie(z, impactDmg, launchX, launchZ, true);
            gameAudio.playHitImpact();
            if (!z.isDead) {
              z.x += launchX * 2.2;
              z.z += launchZ * 2.2;
              z.staggerTimer = Math.max(z.staggerTimer, 0.65);
            }
            v.durability = Math.max(0, v.durability - hullDmg);
            v.speed *= 0.985;
            this.cameraShake = Math.max(this.cameraShake, 0.24);
          }
        }
        // Moving car can also run down a turned multiplayer teammate to eliminate & respawn them!
        for (const vis of this.remoteVisuals.values()) {
          if (!vis.turned) continue;
          if (Math.hypot(vis.curX - v.x, vis.curZ - v.z) < 3.1) {
            this.hitTurnedRemotePlayer(vis, Math.max(120, Math.abs(v.speed) * 18), true);
            gameAudio.playHitImpact();
            this.cameraShake = Math.max(this.cameraShake, 0.26);
          }
        }
      }

      // Update Mounted Truck-Bed Heavy Machine Gun on open trucks (Raptor & Pickup)!
      if (v.rig.hasMountedGun) {
        this.updateVehicleMountedGun(v, dt);
      }

      this.playerX = v.x;
      this.playerZ = v.z;
      this.playerY = 0;
      this.playerRotY = v.rotY;
      if (this.playerRig) {
        this.seatCharacterInVehicle(
          this.playerRig,
          v,
          0,
          performance.now() * 0.001,
          !this.customPlayerGlb && this.vehicleCameraMode === 'exterior'
        );
      }
      const isHeavyV8 =
        v.type === 'raptor' ||
        v.type === 'muscle' ||
        v.type === 'pickup' ||
        v.type === 'suv' ||
        v.type === 'offroad';
      gameAudio.updateVehicleEngine(
        true,
        v.speed / maxSpd,
        Math.max(throttle, reverseReq),
        isHeavyV8
      );

      // Sync vehicle state to teammates in multiplayer (~16 Hz)
      if (this.inMultiplayerRoom) {
        this.vehicleNetSyncTimer -= dt;
        if (this.vehicleNetSyncTimer <= 0) {
          this.vehicleNetSyncTimer = 0.06;
          this.callbacks.onLocalVehicleSync?.({
            vehicleId: v.id,
            x: v.x,
            z: v.z,
            rotY: v.rotY,
            speed: v.speed,
            steeringAngle: v.steeringAngle,
            fuel: v.fuel,
            durability: v.durability,
            handbrake: v.handbrake,
          });
        }
      }

      // Smooth chase camera alignment behind vehicle
      const idealYaw = v.rotY + Math.PI;
      const angleDiff = Math.atan2(Math.sin(idealYaw - this.camYaw), Math.cos(idealYaw - this.camYaw));
      if (!this.draggingLook) {
        this.camYaw += angleDiff * Math.min(1, dt * (this.vehicleCameraMode === 'interior' ? 7.5 : 3.4));
      }
    } else if (this.activeVehicle) {
      // Riding as a multiplayer PASSENGER in a teammate's car!
      const v = this.activeVehicle;
      const seatIdx = Math.max(1, this.localSeatIndex);
      const seatSpec = v.rig.seatSpecs[seatIdx] || v.rig.seatSpecs[1] || v.rig.seatSpecs[0];
      const sinR = Math.sin(v.rotY);
      const cosR = Math.cos(v.rotY);
      this.playerX = v.x + seatSpec.hipPos.x * cosR + seatSpec.hipPos.z * sinR;
      this.playerZ = v.z - seatSpec.hipPos.x * sinR + seatSpec.hipPos.z * cosR;
      this.playerY = 0;
      this.playerRotY = v.rotY;
      if (v.rig.hasMountedGun) {
        this.updateVehicleMountedGun(v, dt);
      }
      if (this.playerRig) {
        this.seatCharacterInVehicle(
          this.playerRig,
          v,
          seatIdx,
          performance.now() * 0.001,
          !this.customPlayerGlb && this.vehicleCameraMode === 'exterior'
        );
      }
      const isHeavyV8 =
        v.type === 'raptor' ||
        v.type === 'muscle' ||
        v.type === 'pickup' ||
        v.type === 'suv' ||
        v.type === 'offroad';
      gameAudio.updateVehicleEngine(
        true,
        Math.abs(v.speed) / Math.max(1, v.maxSpeed),
        Math.abs(v.speed) > 2 ? 0.55 : 0.1,
        isHeavyV8
      );
    } else {
      // On-Foot Third-Person / First-Person Controller
      const wantSprint =
        (this.keys.has(kb.sprint) ||
          this.keys.has('ShiftRight') ||
          this.touchSprinting ||
          this.gamepadSprint) &&
        !this.isCrouching &&
        !this.isAiming &&
        (Math.abs(moveF) > 0.1 || Math.abs(moveR) > 0.1);
      const isSprinting = wantSprint && this.playerStamina > 2;
      playerSprinting = isSprinting;

      if (isSprinting) {
        this.playerStamina = Math.max(0, this.playerStamina - dt * (charDef.id === 'victor' ? 14 : 21));
      } else {
        this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + dt * (charDef.id === 'victor' ? 24 : 15));
      }

      let moveSpeed = this.playerTurned ? 3.5 : charDef.stats.speed;
      if (isSprinting && !this.playerTurned) moveSpeed *= 1.48;
      if (!this.playerTurned && this.abilityBuffTimer > 0 && (charDef.id === 'victor' || charDef.id === 'abigail')) moveSpeed *= 1.38;
      if (!this.playerTurned && this.isAiming) moveSpeed *= 0.62;
      if (!this.playerTurned && this.isCrouching) moveSpeed *= 0.58;

      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      let dx = fwdX * moveF + rightX * moveR;
      let dz = fwdZ * moveF + rightZ * moveR;
      const len = Math.hypot(dx, dz);
      playerMoving = len > 0.05 || this.dodgeTimer > 0;
      const ridingElevator = this.elevators.some((el) => el.moving && el.passengerRiding);
      if (this.dodgeTimer > 0 && !ridingElevator) {
        const dodgeSpeed = 12.8;
        const [nx, nz] = this.moveWithCollision(
          this.playerX,
          this.playerZ,
          this.playerX + this.dodgeDirX * dodgeSpeed * dt,
          this.playerZ + this.dodgeDirZ * dodgeSpeed * dt,
          0.55,
          this.playerY,
          true
        );
        this.playerX = nx;
        this.playerZ = nz;
        this.playerRotY = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
      } else if (len > 0.01 && !ridingElevator) {
        dx /= len;
        dz /= len;
        const [nx, nz] = this.moveWithCollision(
          this.playerX,
          this.playerZ,
          this.playerX + dx * moveSpeed * dt,
          this.playerZ + dz * moveSpeed * dt,
          0.55,
          this.playerY,
          true
        );
        this.playerX = nx;
        this.playerZ = nz;

        const targetRot = Math.atan2(dx, dz);
        const diff = Math.atan2(Math.sin(targetRot - this.playerRotY), Math.cos(targetRot - this.playerRotY));
        this.playerRotY += diff * Math.min(1, dt * 12);

        const groundYStep = this.getGroundHeightAt(this.playerX, this.playerZ, this.playerY);
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0 && this.playerY <= groundYStep + 0.08) {
          gameAudio.playFootstep(isSprinting, this.isCrouching);
          this.footstepTimer = isSprinting ? 0.3 : this.isCrouching ? 0.56 : 0.45;
        }
      }

      // Gravity, Jumping & Realistic Building Fall Death (falling from a tall building kills player & respawns at base!)
      const groundY = this.getGroundHeightAt(this.playerX, this.playerZ, this.playerY);
      if (ridingElevator) {
        this.playerFallPeakY = this.playerY;
      } else {
        if (this.playerY > groundY + 0.15) {
          this.playerFallPeakY = Math.max(this.playerFallPeakY, this.playerY);
        }
        const prevVelY = this.playerVelY;
        this.playerVelY -= 19.5 * dt;
        this.playerY += this.playerVelY * dt;
        if (this.playerY <= groundY) {
          const fallHeight = this.playerFallPeakY - groundY;
          if (fallHeight >= 7.5) {
            // Fatal fall from a tall building / rooftop!
            this.playerHp = 0;
            this.lastDownReason = 'fall';
            this.cameraShake = 1.65;
            gameAudio.playLand(true);
            gameAudio.playHitImpact();
          } else if (fallHeight >= 3.8) {
            // Heavy scaled fall injury from high ledges
            const fallDmg = Math.round((fallHeight - 3.2) * 24);
            this.playerHp = Math.max(0, this.playerHp - fallDmg);
            this.cameraShake = 0.85;
            gameAudio.playLand(true);
            if (this.playerHp <= 0) {
              this.lastDownReason = 'fall';
            }
          } else if (prevVelY < -3.2) {
            gameAudio.playLand(prevVelY < -9.5);
          }
          this.playerY = groundY;
          this.playerVelY = 0;
          this.playerFallPeakY = groundY;
        }
      }

      // Multi-joint natural anatomical locomotion, crouching, jumping tuck & combat aiming
      const isMoving = len > 0.05 && !ridingElevator;
      const isAirborne = !ridingElevator && this.playerY > groundY + 0.1;
      if (isMoving) {
        this.playerAnimPhase += dt * (isSprinting ? 13.5 : this.isCrouching ? 6.5 : 8.8);
      }
      const nowSec = performance.now() * 0.001;

      if (this.customPlayerGlb) {
        this.customPlayerGlb.root.visible =
          this.mode === 'playing' &&
          this.cameraMode === 'third_person' &&
          !this.activeVehicle &&
          !this.playerTurned;
        this.customPlayerGlb.root.position.set(this.playerX, this.playerY, this.playerZ);
        this.customPlayerGlb.root.rotation.y = this.isAiming ? this.camYaw + Math.PI : this.playerRotY;
        this.customPlayerGlb.play(
          this.mouseDown ? 'attack' : isMoving ? (isSprinting ? 'run' : 'walk') : 'idle'
        );
        this.customPlayerGlb.update(dt);
      }

      if (this.aimHoldTimer > 0) this.aimHoldTimer = Math.max(0, this.aimHoldTimer - dt);
      const eq = EQUIPMENT_BY_ID.get(this.equippedWeaponId) || EQUIPMENT[0];
      const aimingOrFiring =
        (this.isAiming || this.mouseDown || this.aimHoldTimer > 0) && eq.slot === 'ranged';

      if (aimingOrFiring) {
        this.computePlayerAimPoint(this.currentAimPoint);
      }

      if (this.playerRig) {
        if (this.playerRig.root.parent !== this.scene) {
          this.unseatCharacterToScene(this.playerRig);
        }
        this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
        if (aimingOrFiring) {
          const targetAimYaw = Math.atan2(
            this.currentAimPoint.x - this.playerX,
            this.currentAimPoint.z - this.playerZ
          );
          const yawDiff = Math.atan2(
            Math.sin(targetAimYaw - this.playerRotY),
            Math.cos(targetAimYaw - this.playerRotY)
          );
          this.playerRotY += yawDiff * Math.min(1, dt * 26);
          this.playerRig.root.rotation.y = this.playerRotY;
        } else {
          this.playerRig.root.rotation.y = this.playerRotY;
        }

        const strideAmp = isSprinting ? 0.72 : this.isCrouching ? 0.34 : 0.48;
        const s = isMoving ? Math.sin(this.playerAnimPhase) : 0;
        const c = isMoving ? Math.cos(this.playerAnimPhase) : 0;
        const crouchHip = -this.crouchBlend * 0.62;
        const crouchKnee = this.crouchBlend * 1.05;

        if (isAirborne) {
          this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, -0.55, 12, dt);
          this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, 0.25, 12, dt);
          this.playerRig.leftKnee.rotation.x = THREE.MathUtils.damp(this.playerRig.leftKnee.rotation.x, 0.95, 12, dt);
          this.playerRig.rightKnee.rotation.x = THREE.MathUtils.damp(this.playerRig.rightKnee.rotation.x, 0.65, 12, dt);
        } else {
          this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(
            this.playerRig.leftLeg.rotation.x,
            s * strideAmp + crouchHip,
            14,
            dt
          );
          this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(
            this.playerRig.rightLeg.rotation.x,
            -s * strideAmp + crouchHip,
            14,
            dt
          );
          const lKneeTarget = (isMoving ? Math.max(0.06, -c * (isSprinting ? 1.05 : 0.72)) : 0.04) + crouchKnee;
          const rKneeTarget = (isMoving ? Math.max(0.06, c * (isSprinting ? 1.05 : 0.72)) : 0.04) + crouchKnee;
          this.playerRig.leftKnee.rotation.x = THREE.MathUtils.damp(this.playerRig.leftKnee.rotation.x, lKneeTarget, 16, dt);
          this.playerRig.rightKnee.rotation.x = THREE.MathUtils.damp(this.playerRig.rightKnee.rotation.x, rKneeTarget, 16, dt);
        }

        // Natural stride bob, crouch drop, dodge tuck & upper-body aim tracking
        const dodgeProgress = this.dodgeTimer > 0 ? Math.sin((this.dodgeTimer / 0.34) * Math.PI) : 0;
        const bobY =
          (isMoving && !isAirborne && this.dodgeTimer <= 0
            ? Math.abs(Math.cos(this.playerAnimPhase)) * (isSprinting ? 0.055 : 0.03)
            : Math.sin(nowSec * 2.2) * 0.008) -
          this.crouchBlend * 0.32 -
          dodgeProgress * 0.34;
        this.playerRig.bodyGroup.position.y = bobY;
        const aimPitch = aimingOrFiring ? THREE.MathUtils.clamp(this.camPitch, -0.5, 0.78) : 0;
        const targetLean =
          (isMoving ? (isSprinting ? 0.16 : 0.07) : 0.02) +
          this.crouchBlend * 0.24 +
          dodgeProgress * 0.85 +
          aimPitch * 0.26;
        this.playerRig.spineGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.spineGroup.rotation.x, targetLean, 18, dt);
        this.playerRig.headGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.headGroup.rotation.x, aimPitch * 0.45, 18, dt);
        const meleeActive = this.meleeSwingTimer > 0 && eq.slot === 'melee';
        const meleeSwingP = meleeActive ? 1 - this.meleeSwingTimer / 0.28 : 0;
        const meleeArc = meleeActive ? Math.sin(meleeSwingP * Math.PI) : 0;
        this.playerRig.spineGroup.rotation.y = THREE.MathUtils.damp(
          this.playerRig.spineGroup.rotation.y,
          meleeActive ? -0.45 + meleeSwingP * 0.9 : aimingOrFiring ? -0.14 : isMoving ? -s * 0.12 : 0,
          meleeActive ? 26 : 16,
          dt
        );

        // Articulated shoulders & bending elbows (pitch with finger aim, recoil, reloading & melee swing)
        const reloadArmOffset = this.reloading ? 0.42 : 0;
        const recoilPitchArm = -this.recoilKick * 0.24;
        this.playerRig.leftArm.rotation.x = THREE.MathUtils.damp(
          this.playerRig.leftArm.rotation.x,
          aimingOrFiring ? -1.12 + aimPitch * 0.65 : this.reloading ? -0.95 : -s * strideAmp * 0.78,
          18,
          dt
        );
        this.playerRig.leftArm.rotation.z = THREE.MathUtils.damp(
          this.playerRig.leftArm.rotation.z,
          aimingOrFiring ? 0.26 : 0.04,
          16,
          dt
        );
        this.playerRig.leftElbow.rotation.x = THREE.MathUtils.damp(
          this.playerRig.leftElbow.rotation.x,
          aimingOrFiring ? -0.78 : this.reloading ? -1.15 : isMoving ? -0.45 - Math.max(0, s) * 0.45 : -0.18,
          16,
          dt
        );
        this.playerRig.rightArm.rotation.x = THREE.MathUtils.damp(
          this.playerRig.rightArm.rotation.x,
          meleeActive
            ? -2.1 + meleeSwingP * 2.35
            : (aimingOrFiring ? -1.28 + aimPitch * 0.65 : s * strideAmp * 0.42 - 0.36) + reloadArmOffset + recoilPitchArm,
          meleeActive ? 28 : 20,
          dt
        );
        this.playerRig.rightArm.rotation.z = THREE.MathUtils.damp(
          this.playerRig.rightArm.rotation.z,
          meleeActive ? -0.45 + meleeSwingP * 0.7 : 0,
          meleeActive ? 28 : 16,
          dt
        );
        this.playerRig.rightElbow.rotation.x = THREE.MathUtils.damp(
          this.playerRig.rightElbow.rotation.x,
          meleeActive ? -0.35 - meleeArc * 0.55 : aimingOrFiring ? -0.26 : -0.52,
          meleeActive ? 28 : 18,
          dt
        );

        // Align 3P gun barrel directly toward the crosshair world aim point when aiming/shooting!
        if (aimingOrFiring && !this.reloading) {
          this.playerRig.root.updateMatrixWorld(true);
          this.playerRig.weaponMount.lookAt(this.currentAimPoint);
        } else {
          // Natural low-ready forward carry (barrel points forward & slightly down, never skyward)
          this.playerRig.weaponMount.rotation.x = THREE.MathUtils.damp(
            this.playerRig.weaponMount.rotation.x,
            Math.PI * 0.44,
            12,
            dt
          );
          this.playerRig.weaponMount.rotation.y = THREE.MathUtils.damp(
            this.playerRig.weaponMount.rotation.y,
            0,
            12,
            dt
          );
          this.playerRig.weaponMount.rotation.z = THREE.MathUtils.damp(
            this.playerRig.weaponMount.rotation.z,
            0,
            12,
            dt
          );
        }

        if (this.playerTurned) {
          // Feral zombie lurching pose while turned!
          const lurch = Math.sin(this.playerAnimPhase * 0.9 + nowSec * 1.4);
          this.playerRig.spineGroup.rotation.x = 0.36;
          this.playerRig.spineGroup.rotation.z = lurch * 0.14;
          this.playerRig.leftArm.rotation.x = -1.25 + lurch * 0.18;
          this.playerRig.rightArm.rotation.x = -1.32 - lurch * 0.18;
          this.playerRig.leftElbow.rotation.x = -0.45;
          this.playerRig.rightElbow.rotation.x = -0.45;
          this.playerRig.headGroup.rotation.z = -lurch * 0.18;
          if (this.playerRig.statusHalo) {
            (this.playerRig.statusHalo.material as THREE.MeshBasicMaterial).opacity = 0.92;
          }
        } else {
          if (this.playerRig.statusHalo) {
            (this.playerRig.statusHalo.material as THREE.MeshBasicMaterial).opacity = this.playerInfected ? 0.75 : 0;
          }

          const playerSpeaking =
            this.inGameSpeakerId === this.selectedCharId && gameAudio.isVoicePlaying();
          applyFacialExpressionAndLipSync(
            this.playerRig,
            playerSpeaking ? 'determined' : 'tense',
            playerSpeaking ? gameAudio.getVoiceMouthLevel() : 0,
            nowSec
          );
        }
      }
    }

    // Update 1P & 3P Firearm / Weapon Animations
    this.updateWeaponAnimations(dt, playerMoving, playerSprinting);

    // Check landmark discovery for missions
    for (const lm of LANDMARKS) {
      if (Math.hypot(this.playerX - lm.x, this.playerZ - lm.z) < Math.max(lm.width, lm.depth) * 0.65 + 4) {
        if (!this.reachedLandmarks.has(`${lm.id}_${this.activeVehicle ? 'veh' : 'foot'}`)) {
          this.reachedLandmarks.add(`${lm.id}_${this.activeVehicle ? 'veh' : 'foot'}`);
          this.callbacks.onLandmarkReached(lm.id, Boolean(this.activeVehicle));
        }
      }
    }

    // Update 10-Stage Shelter Defence, Medical Station passive healing & Alarm lights
    this.updateShelterDefence(dt, isNight);

    // Live permanent weather ambience (rain, wind & thunder) + dynamic survival soundtrack
    gameAudio.updateGameplayWeatherAudio(this.weather, isNight, dt);
    const inShelterSiege =
      this.shelterPhase === 'warning' ||
      this.shelterPhase === 'cinematic_warning' ||
      this.shelterPhase === 'under_attack';
    let closeZombieThreat = false;
    if (!inShelterSiege) {
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        if (Math.hypot(z.x - this.playerX, z.z - this.playerZ) < 22) {
          closeZombieThreat = true;
          break;
        }
      }
    }
    gameAudio.startGameplayMusic(
      inShelterSiege
        ? 'shelter_attack'
        : closeZombieThreat
          ? 'zombie_encounter'
          : isNight
            ? 'exploration_night'
            : 'exploration_day'
    );

    // Emit engine noise when driving at speed so street hordes react to vehicles!
    if (this.activeVehicle && Math.abs(this.activeVehicle.speed) > 5.5) {
      this.emitNoise(this.activeVehicle.x, this.activeVehicle.z, 46);
    }

    // Update 10 AI Crew Members (including watchtowers, triage & shelter defence!)
    this.updateCrewAI(dt);

    // Update 3D Skyscraper Elevators & Flickering Creepy Interiors
    this.updateElevators(dt);
    this.updateCreepyInteriors(dt);

    // Update Zombies + Dense City Hordes + Indoor Ambushes + 3-Tier LOD + Shelter Breaching
    this.updateZombiesAI(dt, isNight);

    // Update Projectiles, Shell Casings, Grenades, Explosions, Smoke/Impact Particles & Permanent Dead Bodies
    this.updateProjectiles(dt);
    this.updateShellCasings(dt);
    this.updateGrenades(dt);
    this.updateExplosions(dt);
    this.updateMuzzleSmoke(dt);
    this.updateImpactParticles(dt);
    this.updateDeadBodies(dt);
    this.updateSupplyAirdrop(dt);

    // Auto-trigger packed zombie horde ambush after multiplayer car-pooling begins
    if (this.autoHordeTriggerTimer > 0) {
      this.autoHordeTriggerTimer -= dt;
      if (this.autoHordeTriggerTimer <= 0 && !this.packedHordeActive) {
        this.requestPackedHordeEscape();
      }
    }

    // Track active packed horde escape progress (outrun 95m or clear all horde zombies!)
    if (this.packedHordeActive && this.packedHordeId) {
      let aliveCount = 0;
      let nearestD = Infinity;
      let sumX = 0;
      let sumZ = 0;
      for (const z of this.zombies) {
        if (z.hordeGroupId !== this.packedHordeId) continue;
        aliveCount++;
        sumX += z.x;
        sumZ += z.z;
        const d = Math.hypot(z.x - this.playerX, z.z - this.playerZ);
        if (d < nearestD) nearestD = d;
      }
      if (aliveCount > 0) {
        this.packedHordeCenterX = sumX / aliveCount;
        this.packedHordeCenterZ = sumZ / aliveCount;
      }
      if (aliveCount === 0 || (this.activeVehicle && nearestD > 95)) {
        this.packedHordeActive = false;
        this.packedHordeId = null;
        gameAudio.playMissionComplete();
        this.callbacks.onHordeEscaped?.(160);
        this.callbacks.onDialogue(
          this.selectedCharId,
          aliveCount === 0
            ? 'We wiped out the entire packed mega-horde! Road clear!'
            : 'We outran the packed mega-horde! Keep moving together!'
        );
      }
    }

    // Smoothly interpolate all remote-driven vehicles across the room
    for (const v of this.vehicles) {
      if (v.driverId && v.driverId !== this.localPlayerId && v.netTargetX !== undefined && v.netTargetZ !== undefined) {
        v.x = THREE.MathUtils.damp(v.x, v.netTargetX, 14, dt);
        v.z = THREE.MathUtils.damp(v.z, v.netTargetZ, 14, dt);
        if (v.netTargetRotY !== undefined) {
          const rDiff = Math.atan2(
            Math.sin(v.netTargetRotY - v.rotY),
            Math.cos(v.netTargetRotY - v.rotY)
          );
          v.rotY += rDiff * Math.min(1, dt * 14);
        }
        v.rig.root.position.set(v.x, 0, v.z);
        v.rig.root.rotation.y = v.rotY;
        for (const pivot of v.rig.frontWheelPivots) {
          pivot.rotation.y = -v.steeringAngle * 0.46;
        }
        v.rig.steeringWheel.rotation.z = v.steeringAngle * 2.35;
        for (const w of v.rig.wheels) {
          w.rotation.x += v.speed * dt * 2.2;
        }
      }
    }

    // Update Remote Multiplayer Visuals (seated inside shared car or running on foot!)
    const seatTimeSec = performance.now() * 0.001;
    for (const vis of this.remoteVisuals.values()) {
      const ridingVeh = vis.inVehicleId
        ? this.vehicles.find((v) => v.id === vis.inVehicleId)
        : undefined;
      if (ridingVeh) {
        const seatIdx = Math.max(0, vis.seatIndex);
        const seatSpec = ridingVeh.rig.seatSpecs[seatIdx] || ridingVeh.rig.seatSpecs[0];
        const sinR = Math.sin(ridingVeh.rotY);
        const cosR = Math.cos(ridingVeh.rotY);
        vis.curX = ridingVeh.x + seatSpec.hipPos.x * cosR + seatSpec.hipPos.z * sinR;
        vis.curZ = ridingVeh.z - seatSpec.hipPos.x * sinR + seatSpec.hipPos.z * cosR;
        const turretWorldYaw = ridingVeh.rotY + (ridingVeh.rig.turretGroup?.rotation.y ?? 0);
        vis.curRotY =
          seatSpec.role === 'bed_gunner' ? turretWorldYaw : ridingVeh.rotY + seatSpec.yaw;
        this.seatCharacterInVehicle(vis.rig, ridingVeh, seatIdx, seatTimeSec, true);
      } else {
        if (vis.rig.root.parent !== this.scene) {
          this.unseatCharacterToScene(vis.rig);
        }
        const prevRx = vis.curX;
        const prevRz = vis.curZ;
        vis.curX = THREE.MathUtils.damp(vis.curX, vis.targetX, 10, dt);
        vis.curZ = THREE.MathUtils.damp(vis.curZ, vis.targetZ, 10, dt);
        const diff = Math.atan2(
          Math.sin(vis.targetRotY - vis.curRotY),
          Math.cos(vis.targetRotY - vis.curRotY)
        );
        vis.curRotY += diff * Math.min(1, dt * 10);
        vis.rig.root.visible = true;
        vis.rig.root.position.set(vis.curX, 0, vis.curZ);
        vis.rig.root.rotation.y = vis.curRotY;
        if (vis.turned) {
          const moved = Math.hypot(vis.curX - prevRx, vis.curZ - prevRz);
          vis.animPhase += dt * (moved > 0.01 ? 8.5 : 2.6);
          const lurch = Math.sin(vis.animPhase);
          vis.rig.leftLeg.rotation.x = lurch * 0.55;
          vis.rig.rightLeg.rotation.x = -lurch * 0.55;
          vis.rig.leftKnee.rotation.x = Math.max(0.1, -Math.cos(vis.animPhase) * 0.55 + 0.15);
          vis.rig.rightKnee.rotation.x = Math.max(0.1, Math.cos(vis.animPhase) * 0.55 + 0.15);
          vis.rig.spineGroup.rotation.x = 0.34;
          vis.rig.spineGroup.rotation.z = lurch * 0.14;
          vis.rig.leftArm.rotation.x = -1.28 + lurch * 0.16;
          vis.rig.rightArm.rotation.x = -1.32 - lurch * 0.16;
          vis.rig.leftElbow.rotation.x = -0.46;
          vis.rig.rightElbow.rotation.x = -0.46;
          vis.rig.headGroup.rotation.z = -lurch * 0.18;
        } else {
          vis.rig.leftLeg.rotation.x = THREE.MathUtils.damp(vis.rig.leftLeg.rotation.x, 0, 10, dt);
          vis.rig.rightLeg.rotation.x = THREE.MathUtils.damp(vis.rig.rightLeg.rotation.x, 0, 10, dt);
          vis.rig.leftKnee.rotation.x = THREE.MathUtils.damp(vis.rig.leftKnee.rotation.x, 0, 10, dt);
          vis.rig.rightKnee.rotation.x = THREE.MathUtils.damp(vis.rig.rightKnee.rotation.x, 0, 10, dt);
          vis.rig.spineGroup.rotation.x = THREE.MathUtils.damp(vis.rig.spineGroup.rotation.x, 0.02, 10, dt);
          vis.rig.leftArm.rotation.x = THREE.MathUtils.damp(vis.rig.leftArm.rotation.x, -0.15, 10, dt);
          vis.rig.rightArm.rotation.x = THREE.MathUtils.damp(vis.rig.rightArm.rotation.x, -0.22, 10, dt);
        }
      }
    }

    // Update Camera (Cinematic Horde Warning Pan, Vehicle Cockpit, Chase, 1P ADS, or 3P Over-the-Shoulder)
    const eq = EQUIPMENT_BY_ID.get(this.equippedWeaponId) || EQUIPMENT[0];
    if (this.shelterPhase === 'cinematic_warning') {
      const route = SHELTER_APPROACH_ROUTES[this.cinematicWarnDir];
      const p = THREE.MathUtils.clamp(1 - this.cinematicWarnTimer / 3.6, 0, 1);
      const focusX = THREE.MathUtils.lerp(route.spawn[0], route.breachPoint[0], p * 0.72);
      const focusZ = THREE.MathUtils.lerp(route.spawn[1], route.breachPoint[1], p * 0.72);
      const sideX = this.cinematicWarnDir === 'north' || this.cinematicWarnDir === 'south' ? 14 : 0;
      const sideZ = this.cinematicWarnDir === 'east' || this.cinematicWarnDir === 'west' ? 14 : 0;
      _v1.set(focusX + sideX, 9.5 - p * 2.2, focusZ + sideZ);
      _v2.set(
        THREE.MathUtils.lerp(focusX, -60, 0.35),
        1.8,
        THREE.MathUtils.lerp(focusZ, 60, 0.35)
      );
      this.camera.position.lerp(_v1, Math.min(1, dt * 5.2));
      this.camera.lookAt(_v2);
    } else if (this.activeVehicle && this.vehicleCameraMode === 'interior') {
      this.computeVehicleInteriorCamera(this.activeVehicle, _v1, _v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
    } else if (this.cameraMode === 'first_person' && !this.activeVehicle) {
      const eyeH = THREE.MathUtils.lerp(1.66, 1.12, this.crouchBlend);
      _v1.set(this.playerX, this.playerY + eyeH, this.playerZ);
      _v2.set(
        this.playerX - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 14,
        this.playerY + eyeH - Math.sin(this.camPitch) * 14,
        this.playerZ - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 14
      );
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
    } else {
      // Cinematic Over-the-Shoulder Third-Person Camera (or Vehicle Chase Camera)
      const vehFocusX = this.activeVehicle ? this.activeVehicle.x : this.playerX;
      const vehFocusZ = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
      const camDist = this.activeVehicle
        ? 9.0
        : THREE.MathUtils.lerp(4.45, 2.25, this.aimBlend);
      const baseHeight = this.activeVehicle
        ? 3.45
        : THREE.MathUtils.lerp(1.92, 1.62, this.aimBlend) - this.crouchBlend * 0.42;
      const shoulderOffset = this.activeVehicle
        ? 0
        : THREE.MathUtils.lerp(0.62, 0.84, this.aimBlend);

      const rightX = Math.cos(this.camYaw) * shoulderOffset;
      const rightZ = -Math.sin(this.camYaw) * shoulderOffset;

      _v1.set(
        vehFocusX + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist + rightX,
        this.playerY + baseHeight + Math.sin(this.camPitch) * camDist * 0.68,
        vehFocusZ + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist + rightZ
      );
      const lookTargetY = this.activeVehicle
        ? 1.45 - Math.sin(this.camPitch) * 2.5
        : 1.52 - this.crouchBlend * 0.42 - Math.sin(this.camPitch) * 3.4;
      _v2.set(
        vehFocusX - Math.sin(this.camYaw) * 12 + rightX * 0.72,
        this.playerY + lookTargetY,
        vehFocusZ - Math.cos(this.camYaw) * 12 + rightZ * 0.72
      );

      // Camera Wall Collision: pull camera forward if blocked by a solid wall so view never clips inside buildings
      const originX = vehFocusX;
      const originY = this.playerY + (this.activeVehicle ? 1.85 : 1.55);
      const originZ = vehFocusZ;
      for (let s = 1; s <= 6; s++) {
        const frac = s / 6;
        const tx = originX + (_v1.x - originX) * frac;
        const ty = originY + (_v1.y - originY) * frac;
        const tz = originZ + (_v1.z - originZ) * frac;
        if (this.isPointBlockedBySolidWall(tx, ty, tz)) {
          const safeFrac = Math.max(0.2, (s - 1.1) / 6);
          _v1.set(
            originX + (_v1.x - originX) * safeFrac,
            originY + (_v1.y - originY) * safeFrac,
            originZ + (_v1.z - originZ) * safeFrac
          );
          break;
        }
      }

      const dampK = this.isSoftwareGl ? 24 : 16;
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _v1.x, dampK, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, Math.max(0.72, _v1.y), dampK, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _v1.z, dampK, dt);

      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _v2.x, dampK, dt);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _v2.y, dampK, dt);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _v2.z, dampK, dt);

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    // Apply tactile weapon recoil / explosion camera shake
    if (this.cameraShake > 0.002) {
      const shakeAmp = this.cameraShake * 0.16;
      this.camera.position.x += (Math.random() - 0.5) * shakeAmp;
      this.camera.position.y += (Math.random() - 0.5) * shakeAmp * 0.85;
      this.camera.position.z += (Math.random() - 0.5) * shakeAmp;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    }

    // Wide, spacious gameplay FOV so the player sees much more of the world
    const targetFov = this.activeVehicle
      ? (this.vehicleCameraMode === 'interior' ? 76 : 72) + Math.abs(this.activeVehicle.speed) * 0.42
      : this.isAiming
        ? eq.category === 'marksman' && this.cameraMode === 'first_person'
          ? 24
          : 46
        : 66;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
    }

    // Check player downed (combat OR fatal fall from a tall building -> respawn safely at Outpost Haven!)
    // Note: if playerTurned in multiplayer, they stay turned until teammates kill them!
    if (this.playerHp <= 0 && !this.playerTurned) {
      const reason = this.lastDownReason;
      this.lastDownReason = 'combat';
      this.respawnPlayerAtBase(false);
      gameAudio.playDefeatMusic();
      this.callbacks.onPlayerDowned(reason);
    }

    // Network transform broadcast (10 Hz)
    this.netSyncTimer -= dt;
    if (this.netSyncTimer <= 0) {
      this.netSyncTimer = 0.1;
      this.callbacks.onLocalTransformSync({
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        rotY: this.playerRotY,
        hp: Math.round(this.playerHp),
        maxHp: this.playerMaxHp,
        infected: this.playerInfected,
        inVehicleId: this.activeVehicle?.id || null,
        seatIndex: this.localSeatIndex,
      });
    }
  }

  private damageShelterStructure(dir: CompassDirection, rawDmg: number) {
    const a = this.shelterAreas;
    const doorLvl = this.shelterUpgrades.doors || 0;
    const wallLvl = this.shelterUpgrades.walls || 0;
    const isGate = dir === 'south';
    const reduction = isGate ? 1 - doorLvl * 0.14 : 1 - wallLvl * 0.14;
    const dmg = Math.max(2, rawDmg * Math.max(0.45, reduction));

    if (isGate) {
      const prev = a.gateHp;
      a.gateHp = Math.max(0, a.gateHp - dmg);
      if (prev > 0 && a.gateHp <= 0 && !a.breachedDirections.includes('south')) {
        a.breachedDirections.push('south');
        if (this.shelterGatePanel) {
          this.shelterGatePanel.rotation.y = 0.62;
          this.shelterGatePanel.rotation.z = 0.12;
        }
        gameAudio.playShelterAlarm();
        this.callbacks.onDialogue(
          this.selectedCharId === 'swisha' ? 'patrice' : 'swisha',
          'THE MAIN GATE IS BREACHED! Fall back inside the courtyard—protect the Medical Station and Resource Storage!'
        );
      }
    } else {
      const prev = a.wallsHp;
      a.wallsHp = Math.max(0, a.wallsHp - dmg);
      if (prev > 0 && a.wallsHp <= 0 && !a.breachedDirections.includes(dir)) {
        a.breachedDirections.push(dir);
        gameAudio.playShelterAlarm();
        this.callbacks.onDialogue(
          this.selectedCharId === 'patrice' ? 'shiesty' : 'patrice',
          `BREACH ON THE ${dir.toUpperCase()} WALL! They are pouring through—shift fire to the ${dir.toUpperCase()} flank!`
        );
      }
    }
  }

  private updateShelterDefence(dt: number, isNight: boolean) {
    // Decay gunshot / engine noise alert timer
    if (this.soundNoiseTimer > 0) {
      this.soundNoiseTimer = Math.max(0, this.soundNoiseTimer - dt);
      if (this.soundNoiseTimer <= 0) {
        this.soundNoiseRadius = 0;
      }
    }

    // Medical Station passive healing & infection stabilization inside Outpost Haven
    const bedsLvl = this.shelterUpgrades.beds || 0;
    const playerInShelter = Math.hypot(this.playerX - -60, this.playerZ - 60) < 13.5;
    if (playerInShelter && this.shelterAreas.medicalHp > 10) {
      const healRate = 2.5 + bedsLvl * 2.5;
      if (this.playerHp < this.playerMaxHp) {
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + dt * healRate);
      }
      if (this.playerInfected && bedsLvl > 0) {
        this.playerInfectionTimer += dt * 0.5; // Slows infection decay by 50% at Medical Station
      }
    }

    // Animate spinning crimson perimeter alarm beacons during warning / attack
    const alarmActive =
      this.shelterPhase === 'warning' ||
      this.shelterPhase === 'cinematic_warning' ||
      this.shelterPhase === 'under_attack';
    const pulse = alarmActive ? 0.5 + 0.5 * Math.sin(performance.now() * 0.012) : 0;
    for (const al of this.shelterAlarmLights) {
      const mat = al.beacon.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = alarmActive ? 0.6 + pulse * 2.4 : 0.18;
      if (alarmActive) al.beacon.rotation.y += dt * 7.5;
      if (al.light) {
        al.light.intensity = alarmActive ? 1.5 + pulse * 3.8 : 0;
      }
    }

    // Stage 0 -> 1: Organic Shelter Attack countdown (faster at night)
    if (this.shelterPhase === 'calm') {
      this.nextHordeTimer -= dt * (isNight ? 1.55 : 1.0);
      if (this.nextHordeTimer <= 0) {
        this.triggerShelterHordeAttack();
      }
      return;
    }

    // Stage 1 -> 2: Warning countdown transitions to skippable Cinematic Warning Camera
    if (this.shelterPhase === 'warning') {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) {
        this.shelterPhase = 'cinematic_warning';
        this.cinematicWarnTimer = 3.6;
      }
      return;
    }

    // Stage 2 -> 3: Skippable Cinematic Warning Camera sweep
    if (this.shelterPhase === 'cinematic_warning') {
      this.cinematicWarnTimer -= dt;
      if (this.cinematicWarnTimer <= 0) {
        this.shelterPhase = 'under_attack';
        this.callbacks.onDialogue(
          this.selectedCharId === 'swisha' ? 'victor' : 'swisha',
          'SHELTER UNDER ATTACK! Hold the perimeter—nobody leaves a teammate behind!'
        );
      }
      return;
    }

    // Stages 3-8: Active Multi-Direction Horde Siege
    if (this.shelterPhase === 'under_attack') {
      this.hordeSpawnInterval -= dt;
      const aliveRaiders = this.zombies.filter((z) => z.role === 'shelter_raider').length;
      const cap = this.getAdaptiveZombieCap(isNight);

      if (this.hordeRemainingToSpawn > 0 && this.hordeSpawnInterval <= 0 && this.zombies.length < cap) {
        const dir =
          this.hordeApproachDirs[
            (this.hordeTotalInWave - this.hordeRemainingToSpawn) % Math.max(1, this.hordeApproachDirs.length)
          ] || 'south';
        const wantBoss =
          !this.hordeBossSpawnedInWave &&
          (this.hordeWaveNumber >= 2 || isNight) &&
          this.hordeRemainingToSpawn <= Math.ceil(this.hordeTotalInWave * 0.45);
        this.spawnShelterRaider(dir, wantBoss);
        this.hordeRemainingToSpawn--;
        this.hordeSpawnInterval = Math.max(0.85, 2.2 - this.hordeWaveNumber * 0.14);
      }

      // Stage 9: All raiders defeated -> Post-Attack Damage Assessment!
      if (this.hordeRemainingToSpawn <= 0 && aliveRaiders === 0) {
        this.shelterPhase = 'assessment';
        this.hordeBossActive = false;
        gameAudio.playVictoryMusic();

        const a = this.shelterAreas;
        const endHp = a.gateHp + a.wallsHp + a.medicalHp + a.storageHp;
        const maxHp = a.gateMaxHp + a.wallsMaxHp + a.medicalMaxHp + a.storageMaxHp;
        const damageTakenPct = Math.max(
          0,
          Math.min(100, Math.round(((this.hordeStartTotalHp - endHp) / Math.max(1, maxHp)) * 100))
        );
        const breached = a.breachedDirections.length > 0;
        const storageLvl = this.shelterUpgrades.storage || 0;
        const rewardMoney = 160 + this.hordeWaveNumber * 55 + this.hordeBossesKilledInWave * 140 + storageLvl * 45;
        const rewardScrap = 2 + Math.floor(this.hordeWaveNumber / 2) + storageLvl;

        const crewNote = breached
          ? `That was too close—they broke through the ${a.breachedDirections.join(' & ')} perimeter. Patch the gates and reinforce the walls before the next wave.`
          : this.hordeBossesKilledInWave > 0
            ? 'We brought down a towering Boss right outside our walls! Watchtowers and team fire held the line!'
            : 'Outpost Haven held strong! Every single one of us stood our ground—check supplies and repair any scratches.';

        const memEntry = breached
          ? `Wave ${this.hordeWaveNumber}: Survived a perimeter breach at Outpost Haven`
          : this.hordeBossesKilledInWave > 0
            ? `Wave ${this.hordeWaveNumber}: Defeated a Towering Boss leading the shelter raid`
            : `Wave ${this.hordeWaveNumber}: Repelled a multi-direction zombie horde cleanly`;
        this.eventMemory = [...this.eventMemory.slice(-10), memEntry];

        const summary: ShelterAttackSummary = {
          waveNumber: this.hordeWaveNumber,
          kills: this.hordeKillsInWave,
          bossesDefeated: this.hordeBossesKilledInWave,
          damageTakenPct,
          breached,
          rewardMoney,
          rewardScrap,
          crewNote,
        };
        this.lastAttackSummary = summary;
        this.callbacks.onDialogue(
          breached ? 'patrice' : this.hordeBossesKilledInWave > 0 ? 'pranyx' : 'swisha',
          crewNote
        );
        this.callbacks.onShelterAttackResolved?.(summary);
      }
    }
  }

  private updateCrewAI(dt: number) {
    const siegeActive =
      this.shelterPhase === 'warning' ||
      this.shelterPhase === 'cinematic_warning' ||
      this.shelterPhase === 'under_attack';
    const alarmLvl = this.shelterUpgrades.alarms || 0;
    const bedsLvl = this.shelterUpgrades.beds || 0;

    // Assign elevated Watchtower posts to sniper/agile specialists when Watchtowers are built
    const sniperPriority = ['pranyx', 'victor', 'vincent', 'abigail', 'maryjane', 'shiesty'];
    const towerAssignments = new Map<string, number>();
    if (this.shelterWatchtowerPositions.length > 0 && (siegeActive || this.crewCommand === 'shelter')) {
      let nextTower = 0;
      for (const cid of sniperPriority) {
        if (nextTower >= this.shelterWatchtowerPositions.length) break;
        const member = this.crew.find((m) => m.id === cid && m.alive && !m.inVehicleId);
        if (member) {
          towerAssignments.set(member.id, nextTower++);
        }
      }
    }

    // Periodic contextual crew-to-crew banter & event memory dialogue
    this.crewBanterTimer -= dt;
    if (this.crewBanterTimer <= 0 && !siegeActive) {
      this.crewBanterTimer = 38 + Math.random() * 24;
      const aliveCrew = this.crew.filter((m) => m.alive);
      if (aliveCrew.length > 0) {
        const speaker = aliveCrew[Math.floor(Math.random() * aliveCrew.length)];
        const isNight = this.timeOfDay < 5.5 || this.timeOfDay > 19.5;
        const lastMem = this.eventMemory[this.eventMemory.length - 1];
        if (lastMem && Math.random() < 0.45) {
          const memLines: Record<string, string> = {
            mk: `Still can't believe we pulled off "${lastMem}". Somebody get me a cold soda when this is over.`,
            swisha: `Remember what happened—${lastMem}. Stay sharp and keep watching each other's backs.`,
            samantha: `After ${lastMem}, I'm keeping extra bandages packed in the medical bay just in case.`,
            abigail: `${lastMem} proved one thing: hesitation gets you killed. We don't freeze again.`,
            lewis: `Based on ${lastMem}, we need stronger gates and watchtowers before the next horde arrives.`,
          };
          this.callbacks.onDialogue(
            speaker.id,
            memLines[speaker.id] || `Still thinking about ${lastMem}. Stick together, team.`
          );
        } else if (isNight) {
          const def = CHARACTERS.find((ch) => ch.id === speaker.id);
          if (def) this.callbacks.onDialogue(speaker.id, def.dialogue.night);
        }
      }
    }

    // Find most critically injured crew member for Samantha / Medic triage
    let injuredAlly: CrewEntity | null = null;
    for (const m of this.crew) {
      if (m.alive && !m.inVehicleId && m.hp < m.maxHp * 0.55) {
        if (!injuredAlly || m.hp / m.maxHp < injuredAlly.hp / injuredAlly.maxHp) {
          injuredAlly = m;
        }
      }
    }

    this.crew.forEach((c, idx) => {
      if (!c.alive) return;
      if (c.healCooldown > 0) c.healCooldown -= dt;

      if (c.infected) {
        const infDecay = Math.hypot(c.x - -60, c.z - 60) < 13.5 && bedsLvl > 0 ? 0.5 : 1.0;
        c.infectionTimer -= dt * infDecay;
        if (c.rig.statusHalo) {
          (c.rig.statusHalo.material as THREE.MeshBasicMaterial).opacity = 0.8;
        }
        if (c.infectionTimer <= 0) {
          c.alive = false;
          c.rig.root.visible = false;
          this.spawnOneZombie('fast', c.x, c.z);
          this.callbacks.onDialogue(
            'swisha',
            `No! ${CHARACTERS.find((ch) => ch.id === c.id)?.name} turned! We were too late with the antidote!`
          );
          return;
        }
      }

      if (c.attackCooldown > 0) c.attackCooldown -= dt;
      if (c.aimHoldTimer > 0) c.aimHoldTimer = Math.max(0, c.aimHoldTimer - dt);
      c.roamTimer -= dt;
      c.strafeTimer -= dt;

      // Passenger riding inside player's active vehicle
      if (c.inVehicleId && this.activeVehicle && this.activeVehicle.id === c.inVehicleId) {
        const v = this.activeVehicle;
        const seatSpecIdx = THREE.MathUtils.clamp(c.seatIndex + 1, 1, v.rig.seatSpecs.length - 1);
        const seatSpec = v.rig.seatSpecs[seatSpecIdx] || v.rig.seatSpecs[1] || v.rig.seatSpecs[0];
        const sinR = Math.sin(v.rotY);
        const cosR = Math.cos(v.rotY);
        c.x = v.x + seatSpec.hipPos.x * cosR + seatSpec.hipPos.z * sinR;
        c.y = seatSpec.hipPos.y;
        c.z = v.z - seatSpec.hipPos.x * sinR + seatSpec.hipPos.z * cosR;
        const turretWorldYaw = v.rotY + (v.rig.turretGroup?.rotation.y ?? 0);
        c.rotY = seatSpec.role === 'bed_gunner' ? turretWorldYaw : v.rotY + seatSpec.yaw;
        this.seatCharacterInVehicle(c.rig, v, seatSpecIdx, performance.now() * 0.001, true);
        return;
      }

      if (c.rig.root.parent !== this.scene) {
        this.unseatCharacterToScene(c.rig);
      }

      const def = CHARACTER_BY_ID.get(c.id);
      const baseSpd = def?.stats.speed || 7.2;
      const inShelter = Math.hypot(c.x - -60, c.z - 60) < 13.5;
      if (inShelter && this.shelterAreas.medicalHp > 10) {
        c.hp = Math.min(c.maxHp, c.hp + dt * (2.0 + bedsLvl * 2.0));
      }

      // Check if assigned to an elevated Watchtower!
      const assignedTowerIdx = towerAssignments.get(c.id);
      const onWatchtower = assignedTowerIdx !== undefined && Boolean(this.shelterWatchtowerPositions[assignedTowerIdx]);
      c.watchtowerIndex = onWatchtower ? assignedTowerIdx! : -1;

      // 1. Scan for nearest zombie threat (Watchtower snipers see much farther!)
      let closestZ: ZombieEntity | null = null;
      let bestZD = onWatchtower ? 46 : siegeActive ? 34 : this.crewCommand === 'protect' ? 26 : 22;
      for (let zi = 0; zi < this.zombies.length; zi++) {
        const z = this.zombies[zi];
        if (Math.abs(z.x - c.x) >= bestZD || Math.abs(z.z - c.z) >= bestZD) continue;
        const zd = Math.hypot(z.x - c.x, z.z - c.z);
        // Prioritize shelter raiders during an active attack
        const score = siegeActive && z.role === 'shelter_raider' ? zd * 0.72 : zd;
        if (zd < bestZD && score < bestZD) {
          bestZD = zd;
          closestZ = z;
        }
      }

      // 2. Crew-to-Crew Field Triage (Samantha or Swisha rushes to heal critically injured crew!)
      const isFieldMedic =
        c.id === 'samantha' || (this.selectedCharId === 'samantha' && c.id === 'swisha');
      let doingTriage = false;

      let moveGoalX = c.roamX;
      let moveGoalZ = c.roamZ;
      let moveSpeed = baseSpd * 0.75;
      const distToPlayer = Math.hypot(this.playerX - c.x, this.playerZ - c.z);

      if (onWatchtower) {
        // Stationed high on Watchtower deck overlooking approaching hordes!
        const towerPos = this.shelterWatchtowerPositions[assignedTowerIdx!];
        c.x = towerPos.x;
        c.y = towerPos.y;
        c.z = towerPos.z;
        c.postLabel = 'WATCHTOWER';
        moveGoalX = towerPos.x;
        moveGoalZ = towerPos.z;
        moveSpeed = 0;
      } else {
        c.y = 0;
        if (isFieldMedic && injuredAlly && injuredAlly !== c && c.healCooldown <= 0) {
          doingTriage = true;
          c.postLabel = 'TRIAGE';
          moveGoalX = injuredAlly.x;
          moveGoalZ = injuredAlly.z;
          moveSpeed = baseSpd * 1.12;
          if (Math.hypot(injuredAlly.x - c.x, injuredAlly.z - c.z) < 2.6) {
            injuredAlly.hp = Math.min(injuredAlly.maxHp, injuredAlly.hp + 34);
            c.healCooldown = 9.5;
            const allyName = CHARACTERS.find((ch) => ch.id === injuredAlly!.id)?.name || 'teammate';
            this.callbacks.onDialogue(
              c.id,
              `Got you patched up, ${allyName}! Stay in the fight—we're holding this line!`
            );
          }
        } else if (siegeActive) {
          // SHELTER DEFENCE POSTS — all ground crew rush to Outpost Haven & shift to breached directions!
          const breachedDir = this.shelterAreas.breachedDirections[0];
          const primaryThreatDir = breachedDir || this.hordeApproachDirs[0] || 'south';
          const sx = -60;
          const sz = 60;

          // If crew member was far out in city when alarm sounded, rush/relocate quickly to Outpost Haven
          if (Math.hypot(c.x - sx, c.z - sz) > 48) {
            c.x = sx + (Math.random() - 0.5) * 14;
            c.z = sz + (Math.random() - 0.5) * 14;
          }

          if (c.id === 'samantha') {
            c.postLabel = 'MED BAY';
            moveGoalX = sx - 6.2;
            moveGoalZ = sz + 1.0;
          } else if (c.id === 'lewis') {
            c.postLabel = 'STORAGE';
            moveGoalX = sx + 5.8;
            moveGoalZ = sz + 0.5;
          } else if (c.id === 'swisha' || c.id === 'patrice') {
            c.postLabel = breachedDir ? `BREACH ${breachedDir.toUpperCase()}` : 'MAIN GATE';
            if (primaryThreatDir === 'north') {
              moveGoalX = sx + (c.id === 'swisha' ? -2.2 : 2.2);
              moveGoalZ = sz - 8.2;
            } else if (primaryThreatDir === 'east') {
              moveGoalX = sx + 8.5;
              moveGoalZ = sz + (c.id === 'swisha' ? -2.2 : 2.2);
            } else if (primaryThreatDir === 'west') {
              moveGoalX = sx - 8.5;
              moveGoalZ = sz + (c.id === 'swisha' ? -2.2 : 2.2);
            } else {
              moveGoalX = sx + (c.id === 'swisha' ? -2.6 : 2.6);
              moveGoalZ = sz + 8.4;
            }
          } else {
            // Dynamic flank defenders shift to secondary approach direction or breach!
            const flankDir =
              breachedDir || this.hordeApproachDirs[idx % Math.max(1, this.hordeApproachDirs.length)] || 'south';
            c.postLabel = `DEFEND ${flankDir.toUpperCase()}`;
            const spread = ((idx % 3) - 1) * 3.1;
            if (flankDir === 'north') {
              moveGoalX = sx + spread;
              moveGoalZ = sz - 8.4;
            } else if (flankDir === 'east') {
              moveGoalX = sx + 8.8;
              moveGoalZ = sz + spread;
            } else if (flankDir === 'west') {
              moveGoalX = sx - 8.8;
              moveGoalZ = sz + spread;
            } else {
              moveGoalX = sx + spread;
              moveGoalZ = sz + 8.6;
            }
          }
          moveSpeed = baseSpd * 1.1;
        } else if (this.crewCommand === 'shelter') {
          c.postLabel = 'SHELTER';
          c.hp = Math.min(c.maxHp, c.hp + dt * 2.5);
          if (c.roamTimer <= 0 || Math.hypot(c.roamX - c.x, c.roamZ - c.z) < 1.6) {
            const a = Math.random() * Math.PI * 2;
            const r = 3.5 + Math.random() * 8.2;
            c.roamX = -60 + Math.cos(a) * r;
            c.roamZ = 60 + Math.sin(a) * r;
            c.roamTimer = 3.5 + Math.random() * 4.5;
          }
          moveGoalX = c.roamX;
          moveGoalZ = c.roamZ;
          moveSpeed = baseSpd * 0.68;
        } else if (this.crewCommand === 'stay') {
          c.postLabel = 'HOLDING';
          if (c.roamTimer <= 0) {
            c.roamX = c.x + (Math.random() - 0.5) * 4.5;
            c.roamZ = c.z + (Math.random() - 0.5) * 4.5;
            c.roamTimer = 4.0 + Math.random() * 4.0;
          }
          moveGoalX = c.roamX;
          moveGoalZ = c.roamZ;
          moveSpeed = baseSpd * 0.42;
        } else if (this.crewCommand === 'search') {
          c.postLabel = 'SCAVENGE';
          let bestLoot: LootNode | null = null;
          let bestD = 68;
          for (const n of this.lootNodes) {
            if (n.collected) continue;
            const d = Math.hypot(n.x - c.x, n.z - c.z);
            if (d < bestD) {
              bestD = d;
              bestLoot = n;
            }
          }
          if (bestLoot) {
            moveGoalX = bestLoot.x;
            moveGoalZ = bestLoot.z;
            moveSpeed = baseSpd * 0.92;
            if (bestD < 2.2) {
              c.searchCooldown -= dt;
              if (c.searchCooldown <= 0) {
                bestLoot.collected = true;
                bestLoot.mesh.visible = false;
                c.searchCooldown = 11;
                this.callbacks.onLootCollected(bestLoot.itemIds, bestLoot.landmarkId);
              }
            }
          } else if (c.roamTimer <= 0 || Math.hypot(c.roamX - c.x, c.roamZ - c.z) < 2) {
            const a = Math.random() * Math.PI * 2;
            const r = 8 + Math.random() * 20;
            c.roamX = this.playerX + Math.cos(a) * r;
            c.roamZ = this.playerZ + Math.sin(a) * r;
            c.roamTimer = 3.2 + Math.random() * 4.2;
          }
        } else {
          // FOLLOW / PROTECT: Independent tactical roaming, flanking & combat repositioning
          c.postLabel = this.crewCommand === 'protect' ? 'GUARD' : 'SQUAD';
          const leashDist = this.crewCommand === 'protect' ? 16 : 26;
          if (distToPlayer > 54) {
            const a = (idx / Math.max(1, this.crew.length)) * Math.PI * 2;
            c.x = this.playerX + Math.cos(a) * (5.5 + Math.random() * 4);
            c.z = this.playerZ + Math.sin(a) * (5.5 + Math.random() * 4);
            c.roamX = c.x;
            c.roamZ = c.z;
          }

          if (closestZ) {
            if (c.strafeTimer <= 0) {
              c.strafeDir = Math.random() < 0.5 ? -1 : 1;
              c.strafeTimer = 1.6 + Math.random() * 2.2;
            }
            const toZX = (closestZ.x - c.x) / Math.max(0.1, bestZD);
            const toZZ = (closestZ.z - c.z) / Math.max(0.1, bestZD);
            const perpX = -toZZ * c.strafeDir;
            const perpZ = toZX * c.strafeDir;

            if (bestZD < 7.0) {
              moveGoalX = c.x - toZX * 4.5 + perpX * 3.0;
              moveGoalZ = c.z - toZZ * 4.5 + perpZ * 3.0;
              moveSpeed = baseSpd * 0.85;
            } else if (bestZD > 15.0) {
              moveGoalX = c.x + toZX * 3.5 + perpX * 4.0;
              moveGoalZ = c.z + toZZ * 3.5 + perpZ * 4.0;
              moveSpeed = baseSpd * 0.82;
            } else {
              moveGoalX = c.x + perpX * 4.2;
              moveGoalZ = c.z + perpZ * 4.2;
              moveSpeed = baseSpd * 0.58;
            }
          } else if (distToPlayer > leashDist) {
            const spreadAngle = (idx * 2.399) % (Math.PI * 2);
            const spreadR = 4.5 + (idx % 4) * 2.8;
            moveGoalX = this.playerX + Math.cos(spreadAngle) * spreadR;
            moveGoalZ = this.playerZ + Math.sin(spreadAngle) * spreadR;
            moveSpeed = baseSpd * 1.05;
          } else {
            if (c.roamTimer <= 0 || Math.hypot(c.roamX - c.x, c.roamZ - c.z) < 1.8) {
              const randA = Math.random() * Math.PI * 2;
              const randR = 4.2 + Math.random() * (this.crewCommand === 'protect' ? 9.5 : 16.5);
              c.roamX = THREE.MathUtils.clamp(this.playerX + Math.cos(randA) * randR, -125, 125);
              c.roamZ = THREE.MathUtils.clamp(this.playerZ + Math.sin(randA) * randR, -125, 125);
              c.roamTimer = 2.6 + Math.random() * 4.8;
            }
            moveGoalX = c.roamX;
            moveGoalZ = c.roamZ;
            moveSpeed = baseSpd * 0.62;
          }
        }
      }

      // 3. Personal-space separation (skip on watchtower deck)
      let walking = false;
      if (!onWatchtower) {
        let sepX = 0;
        let sepZ = 0;
        for (const other of this.crew) {
          if (other === c || !other.alive || other.inVehicleId || other.watchtowerIndex >= 0) continue;
          const ox = c.x - other.x;
          const oz = c.z - other.z;
          const od = Math.hypot(ox, oz);
          if (od > 0.01 && od < 2.4) {
            const push = (2.4 - od) / 2.4;
            sepX += (ox / od) * push * 2.6;
            sepZ += (oz / od) * push * 2.6;
          }
        }
        if (distToPlayer > 0.01 && distToPlayer < 2.2) {
          sepX += ((c.x - this.playerX) / distToPlayer) * 2.5;
          sepZ += ((c.z - this.playerZ) / distToPlayer) * 2.5;
        }

        const rawDx = moveGoalX - c.x + sepX;
        const rawDz = moveGoalZ - c.z + sepZ;
        const moveDist = Math.hypot(rawDx, rawDz);

        if (moveDist > 0.85) {
          walking = true;
          const step = Math.min(moveDist, moveSpeed * dt);
          const [nx, nz] = this.resolveCollision(
            c.x + (rawDx / moveDist) * step,
            c.z + (rawDz / moveDist) * step,
            0.45
          );
          if (Math.hypot(nx - c.x, nz - c.z) < step * 0.25 && !closestZ && !doingTriage) {
            c.roamTimer = 0;
          }
          c.x = nx;
          c.z = nz;
          if (!closestZ && c.aimHoldTimer <= 0) {
            const targetRot = Math.atan2(rawDx, rawDz);
            const diff = Math.atan2(Math.sin(targetRot - c.rotY), Math.cos(targetRot - c.rotY));
            c.rotY += diff * Math.min(1, dt * 8);
          }
          c.animPhase += dt * (moveSpeed * 1.35);
        }
      }

      // 4. Independent combat aiming & firing — weapon barrel aims directly at target zombie!
      const isAimingAtZombie = Boolean(closestZ) || c.aimHoldTimer > 0;
      if (closestZ) {
        c.aimTargetX = closestZ.x;
        c.aimTargetY = closestZ.archetype === 'boss' ? 2.1 : 1.28;
        c.aimTargetZ = closestZ.z;
        const targetYaw = Math.atan2(closestZ.x - c.x, closestZ.z - c.z);
        const yawDiff = Math.atan2(Math.sin(targetYaw - c.rotY), Math.cos(targetYaw - c.rotY));
        c.rotY += yawDiff * Math.min(1, dt * 14);
      }

      c.rig.root.position.set(c.x, c.y, c.z);
      c.rig.root.rotation.y = c.rotY;
      const s = walking ? Math.sin(c.animPhase) : 0;
      const cos = walking ? Math.cos(c.animPhase) : 0;
      c.rig.leftLeg.rotation.x = s * 0.52;
      c.rig.rightLeg.rotation.x = -s * 0.52;
      c.rig.leftKnee.rotation.x = walking ? Math.max(0.05, -cos * 0.75) : 0.04;
      c.rig.rightKnee.rotation.x = walking ? Math.max(0.05, cos * 0.75) : 0.04;
      c.rig.spineGroup.rotation.x = walking ? 0.08 : 0.02;
      c.rig.spineGroup.rotation.y = isAimingAtZombie ? -0.14 : 0;
      c.rig.leftArm.rotation.x = isAimingAtZombie ? -1.1 : -s * 0.45;
      c.rig.leftArm.rotation.z = isAimingAtZombie ? 0.25 : 0.04;
      c.rig.leftElbow.rotation.x = isAimingAtZombie ? -0.78 : walking ? -0.45 : -0.18;
      c.rig.rightArm.rotation.x = isAimingAtZombie ? -1.28 : s * 0.35 - 0.36;
      c.rig.rightElbow.rotation.x = isAimingAtZombie ? -0.26 : -0.5;

      if (isAimingAtZombie) {
        this.crewAimVec.set(c.aimTargetX, c.aimTargetY, c.aimTargetZ);
        if (c.attackCooldown <= 0 || (this.lodFrameCounter + idx) % 2 === 0) {
          c.rig.root.updateMatrixWorld(true);
          c.rig.weaponMount.lookAt(this.crewAimVec);
          c.rig.weaponMount.updateMatrixWorld(true);
        }
      } else {
        c.rig.weaponMount.rotation.set(Math.PI * 0.44, 0, 0);
      }

      // Fire straight from the weapon's real muzzle tip (boosted by Watchtower + Security Alarms!)
      if (closestZ && c.attackCooldown <= 0) {
        const fireRateBoost = 1 + (siegeActive ? alarmLvl * 0.16 : 0) + (onWatchtower ? 0.22 : 0);
        c.attackCooldown = (0.95 + Math.random() * 0.42) / fireRateBoost;
        c.aimHoldTimer = 0.75;
        if (c.rig.weaponRig) {
          c.rig.weaponRig.muzzlePoint.getWorldPosition(this.crewMuzzleVec);
        } else {
          this.crewMuzzleVec.set(c.x, c.y + 1.38, c.z);
        }
        this.crewAimVec.set(closestZ.x, closestZ.archetype === 'boss' ? 2.1 : 1.28, closestZ.z);
        const shotDir = _v1.subVectors(this.crewAimVec, this.crewMuzzleVec).normalize();

        const bulletObj = this.createRealBulletMesh(onWatchtower ? 'marksman' : 'assault');
        bulletObj.position.copy(this.crewMuzzleVec);
        bulletObj.lookAt(
          this.crewMuzzleVec.x + shotDir.x,
          this.crewMuzzleVec.y + shotDir.y,
          this.crewMuzzleVec.z + shotDir.z
        );
        this.scene.add(bulletObj);
        const crewSpeed = onWatchtower ? 150 : 122;
        this.projectiles.push({
          mesh: bulletObj,
          x: this.crewMuzzleVec.x,
          y: this.crewMuzzleVec.y,
          z: this.crewMuzzleVec.z,
          vx: shotDir.x * crewSpeed,
          vy: shotDir.y * crewSpeed,
          vz: shotDir.z * crewSpeed,
          damage: onWatchtower ? 28 : 21,
          life: onWatchtower ? 0.72 : 0.55,
          fromPlayer: false,
          pierce: onWatchtower,
        });
      }

      if (c.rig.weaponRig) {
        c.rig.weaponRig.muzzleFlash.visible = Boolean(closestZ && c.attackCooldown > 0.72);
      }

      const crewSpeaking = this.inGameSpeakerId === c.id && gameAudio.isVoicePlaying();
      if (crewSpeaking || (distToPlayer < 24 && (this.lodFrameCounter + idx) % 2 === 0)) {
        const crewNowSec = performance.now() * 0.001;
        applyFacialExpressionAndLipSync(
          c.rig,
          crewSpeaking ? 'determined' : isAimingAtZombie ? 'fierce' : 'tense',
          crewSpeaking ? gameAudio.getVoiceMouthLevel() : 0,
          crewNowSec
        );
      }
    });
  }

  private updateZombiesAI(dt: number, isNight: boolean) {
    this.lodFrameCounter++;
    const maxZombies = this.getAdaptiveZombieCap(isNight);

    // 1. Keep city Horde Zones & Roaming Street Packs populated dynamically
    this.zombieSpawnTimer -= dt;
    if (this.zombieSpawnTimer <= 0 && this.zombies.length < maxZombies) {
      this.zombieSpawnTimer = isNight ? 3.2 : 5.5;
      // Pick a Horde Zone reasonably close to the player so exploration always encounters dense hordes
      const sortedZones = [...HORDE_ZONES].sort(
        (a, b) =>
          Math.abs(Math.hypot(a.x - this.playerX, a.z - this.playerZ) - 68) -
          Math.abs(Math.hypot(b.x - this.playerX, b.z - this.playerZ) - 68)
      );
      const zone = sortedZones[Math.floor(Math.random() * Math.min(3, sortedZones.length))];
      const angle = Math.random() * Math.PI * 2;
      const dist = 6 + Math.random() * (zone.radius * 0.85);
      const sx = THREE.MathUtils.clamp(zone.x + Math.cos(angle) * dist, -155, 155);
      const sz = THREE.MathUtils.clamp(zone.z + Math.sin(angle) * dist, -155, 155);
      if (Math.hypot(sx - -60, sz - 60) > 30 && Math.hypot(sx - this.playerX, sz - this.playerZ) > 26) {
        const arch = this.pickZoneArchetype(zone.archetypeWeights);
        this.spawnOneZombie(arch, sx, sz, {
          role: Math.random() < 0.45 ? 'street_horde' : 'zone_wanderer',
          hordeGroupId: `pack_${zone.id}`,
          zoneId: zone.id,
          homeX: zone.x,
          homeZ: zone.z,
        });
      }
    }

    this.spatialZombieAudioTimer -= dt;
    if (this.spatialZombieAudioTimer <= 0) {
      this.spatialZombieAudioTimer = 0.88 + Math.random() * 0.72;
      this.updateSpatialZombieSound();
    }

    // 2. Shelter Defensive Barriers automatic shock/spike perimeter defence
    const barrierLvl = this.shelterUpgrades.barriers || 0;
    const lightLvl = this.shelterUpgrades.lighting || 0;
    if (barrierLvl > 0) {
      this.turretCooldown -= dt;
      if (this.turretCooldown <= 0) {
        this.turretCooldown = Math.max(0.38, 1.15 - barrierLvl * 0.24);
        for (let bi = this.zombies.length - 1; bi >= 0; bi--) {
          const z = this.zombies[bi];
          if (Math.hypot(z.x - -60, z.z - 60) < 21) {
            this.damageZombie(z, 26 + barrierLvl * 14, z.x - -60, z.z - 60, false);
            break;
          }
        }
      }
    }

    const nightSpeedMult = isNight ? 1.24 : 1.0;
    const baseSightRange =
      (isNight ? 42 : 30) * (this.isCrouching && !this.activeVehicle ? 0.65 : 1.0);
    const shadowsAllowed = this.renderer.shadowMap.enabled;

    // Track pack centroids & alert states for coordinated street horde behavior (zero per-frame Map allocation)
    const packAlerts = this.packAlertsMap;
    packAlerts.clear();
    for (const z of this.zombies) {
      if (z.hordeGroupId && z.alertTimer > 0) {
        packAlerts.set(z.hordeGroupId, Math.max(packAlerts.get(z.hordeGroupId) || 0, z.alertTimer));
      }
    }

    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (z.attackCooldown > 0) z.attackCooldown -= dt;
      if (z.alertTimer > 0) z.alertTimer = Math.max(0, z.alertTimer - dt);

      // Propagate group alert across pack members!
      if (z.hordeGroupId) {
        const grpAlert = packAlerts.get(z.hordeGroupId) || 0;
        if (grpAlert > z.alertTimer + 1) z.alertTimer = grpAlert * 0.85;
      }

      if (z.hitFlash > 0) {
        z.hitFlash -= dt;
        z.rig.bodyGroup.scale.setScalar(z.baseScale * (z.hitFlash > 0 ? 1.06 : 1.0));
      }

      const dPlayer = Math.hypot(this.playerX - z.x, this.playerZ - z.z);
      const sameFloor = Math.abs(this.playerY - z.y) < 3.6;
      const dShelter = Math.hypot(z.x - -60, z.z - 60);

      // Recycle ultra-distant idle city zombies (>170m away) into an active zone ahead of player (never recycle indoor/rooftop zombies!)
      if (
        z.role !== 'shelter_raider' &&
        z.role !== 'indoor_lurker' &&
        z.archetype !== 'boss' &&
        dPlayer > 170
      ) {
        const aheadAngle = this.camYaw + Math.PI + (Math.random() - 0.5) * 1.4;
        const rDist = 62 + Math.random() * 42;
        const rx = THREE.MathUtils.clamp(this.playerX + Math.sin(aheadAngle) * rDist, -155, 155);
        const rz = THREE.MathUtils.clamp(this.playerZ + Math.cos(aheadAngle) * rDist, -155, 155);
        if (Math.hypot(rx - -60, rz - 60) > 32) {
          z.x = rx;
          z.z = rz;
          z.homeX = rx;
          z.homeZ = rz;
        }
      }

      // Boss roar when first spotting player
      if (z.archetype === 'boss' && !z.roarPlayed && dPlayer < 38) {
        z.roarPlayed = true;
        gameAudio.playBossRoar();
      }

      // Check gunfire/vehicle sound attraction
      if (
        this.soundNoisePos &&
        this.soundNoiseTimer > 0 &&
        Math.hypot(this.soundNoisePos.x - z.x, this.soundNoisePos.z - z.z) < this.soundNoiseRadius
      ) {
        z.alertTimer = Math.max(z.alertTimer, 11);
      }

      let moveX = 0;
      let moveZ = 0;
      let chasing = false;
      let speedMod = nightSpeedMult;

      // Shelter Lighting & Defensive Barriers slow raiders near perimeter
      if (dShelter < 23 && lightLvl > 0 && isNight) speedMod *= 0.78;
      if (dShelter < 18 && barrierLvl > 0) speedMod *= 0.72;

      if (z.role === 'shelter_raider') {
        // MULTI-DIRECTION SHELTER RAIDER AI (Stages 4-8)
        chasing = true;
        const dir = z.approachDir || 'south';
        const route = SHELTER_APPROACH_ROUTES[dir];
        const isBreached = this.shelterAreas.breachedDirections.includes(dir);

        // If player or ground crew member is right in front of raider, engage them!
        let meleeCrewTarget: CrewEntity | null = null;
        let bestCrewD = 7.5;
        for (const c of this.crew) {
          if (!c.alive || c.inVehicleId || c.watchtowerIndex >= 0) continue;
          const cd = Math.hypot(c.x - z.x, c.z - z.z);
          if (cd < bestCrewD) {
            bestCrewD = cd;
            meleeCrewTarget = c;
          }
        }

        if (dPlayer < 9.5) {
          moveX = (this.playerX - z.x) / Math.max(0.01, dPlayer);
          moveZ = (this.playerZ - z.z) / Math.max(0.01, dPlayer);
          z.rotY = Math.atan2(moveX, moveZ);
          if (dPlayer < (z.archetype === 'boss' ? 2.8 : 1.9) && z.attackCooldown <= 0) {
            this.zombieAttackPlayer(z);
          }
        } else if (meleeCrewTarget && (isBreached || bestCrewD < 3.6)) {
          moveX = (meleeCrewTarget.x - z.x) / Math.max(0.01, bestCrewD);
          moveZ = (meleeCrewTarget.z - z.z) / Math.max(0.01, bestCrewD);
          z.rotY = Math.atan2(moveX, moveZ);
          if (bestCrewD < 1.95 && z.attackCooldown <= 0) {
            z.attackCooldown = 1.25;
            meleeCrewTarget.hp = Math.max(12, meleeCrewTarget.hp - z.damage * 0.72);
            gameAudio.playZombieGrowl(z.archetype === 'boss' || z.archetype === 'strong');
          }
        } else if (!isBreached) {
          // Follow approach waypoints until reaching breachPoint, then bash Gate/Perimeter Wall!
          const wp = route.waypoints[Math.min(z.waypointIndex, route.waypoints.length - 1)];
          const dxWp = wp[0] - z.x;
          const dzWp = wp[1] - z.z;
          const dWp = Math.hypot(dxWp, dzWp);
          if (dWp < 3.5 && z.waypointIndex < route.waypoints.length - 1) {
            z.waypointIndex++;
          }
          const bx = route.breachPoint[0];
          const bz = route.breachPoint[1];
          const dBreach = Math.hypot(bx - z.x, bz - z.z);
          if (dBreach < 3.4) {
            z.rotY = Math.atan2(-60 - z.x, 60 - z.z);
            if (z.attackCooldown <= 0) {
              z.attackCooldown = z.archetype === 'boss' ? 1.15 : 1.35;
              const structDmg = z.archetype === 'boss' ? 42 : z.archetype === 'strong' ? 24 : 13;
              this.damageShelterStructure(dir, structDmg);
              gameAudio.playHitImpact();
            }
          } else {
            const tx = z.waypointIndex < route.waypoints.length - 1 ? wp[0] : bx;
            const tz = z.waypointIndex < route.waypoints.length - 1 ? wp[1] : bz;
            const td = Math.hypot(tx - z.x, tz - z.z);
            moveX = (tx - z.x) / Math.max(0.01, td);
            moveZ = (tz - z.z) / Math.max(0.01, td);
            z.rotY = Math.atan2(moveX, moveZ);
          }
        } else {
          // Breached! Pour inside Outpost Haven to attack Medical Station (-67.4, 60.5) or Resource Storage (-52.4, 60.5)
          const targetMed = this.shelterAreas.medicalHp > 0 && (i % 2 === 0 || this.shelterAreas.storageHp <= 0);
          const vx = targetMed ? -67.4 : -52.4;
          const vz = 60.5;
          const dv = Math.hypot(vx - z.x, vz - z.z);
          if (dv < 3.0) {
            z.rotY = Math.atan2(vx - z.x, vz - z.z);
            if (z.attackCooldown <= 0) {
              z.attackCooldown = 1.4;
              const vDmg = z.archetype === 'boss' ? 30 : 12;
              if (targetMed) {
                this.shelterAreas.medicalHp = Math.max(0, this.shelterAreas.medicalHp - vDmg);
              } else {
                this.shelterAreas.storageHp = Math.max(0, this.shelterAreas.storageHp - vDmg);
              }
              gameAudio.playHitImpact();
            }
          } else {
            moveX = (vx - z.x) / Math.max(0.01, dv);
            moveZ = (vz - z.z) / Math.max(0.01, dv);
            z.rotY = Math.atan2(moveX, moveZ);
          }
        }
      } else {
        const isEscapeSwarm = Boolean(this.packedHordeId && z.hordeGroupId === this.packedHordeId);
        const sightRange =
          z.role === 'indoor_lurker'
            ? 22
            : isEscapeSwarm
              ? 115
              : baseSightRange;
        if (isEscapeSwarm) {
          speedMod *= z.archetype === 'boss' ? 1.18 : 1.24;
        }

        if (
          sameFloor &&
          (dPlayer < sightRange || (z.alertTimer > 0 && dPlayer < (isEscapeSwarm ? 120 : 65)))
        ) {
          // Alerted or sees player / getaway car on same floor -> pursue!
          chasing = true;
          if (dPlayer < sightRange) {
            if (z.alertTimer <= 0.2 && dPlayer < 26 && z.soundTimer <= 0) {
              z.soundTimer = 4.2 + Math.random() * 3.5;
              if (z.archetype === 'fast') {
                gameAudio.playZombieSnarl();
              } else {
                gameAudio.playZombieGrowl(z.archetype === 'boss' || z.archetype === 'strong' || z.archetype === 'bloater');
              }
            }
            z.alertTimer = Math.max(z.alertTimer, isEscapeSwarm ? 25 : 10);
            if (z.hordeGroupId) packAlerts.set(z.hordeGroupId, isEscapeSwarm ? 25 : 12);
          }
          if (z.soundTimer > 0) z.soundTimer -= dt;
          const tx = dPlayer < sightRange || !this.soundNoisePos ? this.playerX : this.soundNoisePos.x;
          const tz = dPlayer < sightRange || !this.soundNoisePos ? this.playerZ : this.soundNoisePos.z;
          const td = Math.hypot(tx - z.x, tz - z.z);
          moveX = (tx - z.x) / Math.max(0.01, td);
          moveZ = (tz - z.z) / Math.max(0.01, td);
          z.rotY = Math.atan2(moveX, moveZ);

          if (dPlayer < (z.archetype === 'boss' ? 2.8 : 1.9) && z.attackCooldown <= 0) {
            this.zombieAttackPlayer(z);
          }
        } else if (z.role === 'indoor_lurker') {
          // Creepy indoor / upper-floor zombie paces inside its building waiting to ambush!
          z.wanderTimer -= dt;
          if (z.wanderTimer <= 0) {
            const distHome = Math.hypot(z.homeX - z.x, z.homeZ - z.z);
            if (distHome > 6.5) {
              z.wanderAngle = Math.atan2(z.homeX - z.x, z.homeZ - z.z) + (Math.random() - 0.5) * 0.6;
            } else {
              z.wanderAngle = Math.random() * Math.PI * 2;
            }
            z.wanderTimer = 2.0 + Math.random() * 3.2;
          }
          moveX = Math.sin(z.wanderAngle) * 0.32;
          moveZ = Math.cos(z.wanderAngle) * 0.32;
          z.rotY = z.wanderAngle;
        } else if (z.role === 'street_horde') {
          // Coordinated roaming city street horde marching in packs!
          z.wanderTimer -= dt;
          if (z.wanderTimer <= 0) {
            // Turn gently along city avenues or loop back toward district
            const distHome = Math.hypot(z.homeX - z.x, z.homeZ - z.z);
            if (distHome > 48) {
              z.wanderAngle = Math.atan2(z.homeX - z.x, z.homeZ - z.z) + (Math.random() - 0.5) * 0.5;
            } else {
              z.wanderAngle += (Math.random() - 0.5) * 1.1;
            }
            z.wanderTimer = 4.5 + Math.random() * 5.0;
          }
          moveX = Math.sin(z.wanderAngle) * 0.62;
          moveZ = Math.cos(z.wanderAngle) * 0.62;
          z.rotY = z.wanderAngle;
        } else {
          // Active district wanderer (never static or frozen!)
          z.wanderTimer -= dt;
          if (z.wanderTimer <= 0) {
            const distHome = Math.hypot(z.homeX - z.x, z.homeZ - z.z);
            if (distHome > 34) {
              z.wanderAngle = Math.atan2(z.homeX - z.x, z.homeZ - z.z) + (Math.random() - 0.5) * 0.8;
            } else {
              z.wanderAngle = Math.random() * Math.PI * 2;
            }
            z.wanderTimer = 2.6 + Math.random() * 4.5;
          }
          moveX = Math.sin(z.wanderAngle) * 0.48;
          moveZ = Math.cos(z.wanderAngle) * 0.48;
          z.rotY = z.wanderAngle;
        }
      }

      if (z.staggerTimer > 0) {
        z.staggerTimer = Math.max(0, z.staggerTimer - dt);
        const pushSpeed = z.archetype === 'boss' ? 1.5 : 3.2;
        const [sx, sz] = this.resolveCollision(
          z.x + z.staggerDirX * pushSpeed * dt,
          z.z + z.staggerDirZ * pushSpeed * dt,
          0.55,
          z.y
        );
        z.x = sx;
        z.z = sz;
        z.rig.root.position.set(z.x, z.y, z.z);
        z.rig.spineGroup.rotation.x = 0.22 - Math.sin((z.staggerTimer / 0.28) * Math.PI) * 0.42;
        z.rig.headGroup.rotation.x = -0.35;
        continue;
      }

      const farWanderer =
        !chasing &&
        dPlayer > 62 &&
        z.role !== 'shelter_raider' &&
        z.archetype !== 'boss';
      const stepFactor = farWanderer ? 2 : 1;
      if (!farWanderer || (this.lodFrameCounter + i) % 2 === 0) {
        const stepDt = dt * stepFactor;
        const spd = z.speed * speedMod;
        let nx = z.x + moveX * spd * stepDt;
        let nz = z.z + moveZ * spd * stepDt;

        // Non-breached shelter walls block zombies from clipping through the perimeter
        const wallBlocks =
          z.role !== 'shelter_raider' ||
          !this.shelterAreas.breachedDirections.includes(z.approachDir || 'south');
        if (wallBlocks && z.y < 3 && Math.hypot(nx - -60, nz - 60) < 13.8) {
          const pushAngle = Math.atan2(nz - 60, nx - -60);
          nx = -60 + Math.cos(pushAngle) * 14.0;
          nz = 60 + Math.sin(pushAngle) * 14.0;
        }

        const [cx, cz] = this.resolveCollision(nx, nz, 0.55, z.y);
        z.x = cx;
        z.z = cz;
      }

      const animRate = chasing
        ? z.archetype === 'fast'
          ? 14.5
          : z.archetype === 'special'
            ? 12.0
            : z.archetype === 'bloater'
              ? 4.6
              : 6.4
        : z.archetype === 'bloater'
          ? 2.4
          : 3.4;
      z.animPhase += dt * animRate;

      // Distance culling: hide distant zombies deep in horizon fog to save GPU draw calls & battery
      const zCullDist =
        this.isMobileDevice || this.settings.graphics === 'low'
          ? 74
          : this.settings.graphics === 'medium'
            ? 98
            : 128;
      const zVisible = dPlayer < zCullDist || z.archetype === 'boss';
      if (z.rig.root.visible !== zVisible) {
        z.rig.root.visible = zVisible;
      }
      if (!zVisible) continue;

      z.rig.root.position.set(z.x, z.y, z.z);
      z.rig.root.rotation.y = z.rotY;

      // 3-Tier LOD Animation & Shadow Throttling (silky FPS with dense city hordes!)
      const lodStep = dPlayer < 30 ? 1 : dPlayer < 62 ? 2 : 4;
      if (shadowsAllowed && (this.lodFrameCounter + i) % 12 === 0) {
        const wantShadow = dPlayer < 20;
        if (z.shadowEnabled !== wantShadow) {
          z.shadowEnabled = wantShadow;
          if (z.rig.shadowMeshes) {
            for (const sm of z.rig.shadowMeshes) {
              sm.castShadow = wantShadow;
            }
          }
        }
      }

      if ((this.lodFrameCounter + i) % lodStep === 0) {
        const lurch = Math.sin(z.animPhase);
        const lurchCos = Math.cos(z.animPhase);
        const isBloater = z.archetype === 'bloater';
        const strideScale = chasing
          ? z.archetype === 'fast'
            ? 0.76
            : isBloater
              ? 0.44
              : 0.58
          : isBloater
            ? 0.28
            : 0.36;
        z.rig.leftLeg.rotation.x = lurch * strideScale;
        z.rig.rightLeg.rotation.x = isBloater
          ? -lurch * strideScale * 0.52 - 0.14
          : -lurch * strideScale * 0.86;
        if (lodStep <= 2) {
          z.rig.leftKnee.rotation.x = Math.max(0.08, -lurchCos * 0.72 + 0.14);
          z.rig.rightKnee.rotation.x = isBloater
            ? 0.32 + Math.max(0, lurchCos) * 0.24
            : Math.max(0.14, lurchCos * 0.52 + 0.24);
          const lungeSwipe =
            z.attackCooldown > 0.65 ? Math.sin((z.attackCooldown - 0.65) * 9) * 0.88 : 0;
          z.rig.leftArm.rotation.x =
            (isBloater ? -0.88 : -1.2) + Math.sin(z.animPhase * 0.8) * 0.18 - lungeSwipe;
          z.rig.rightArm.rotation.x =
            (isBloater ? -0.95 : -1.3) - Math.sin(z.animPhase * 0.8) * 0.18 - lungeSwipe;
          z.rig.leftElbow.rotation.x = -0.52 + Math.cos(z.animPhase) * 0.12;
          z.rig.rightElbow.rotation.x = -0.45 - Math.cos(z.animPhase) * 0.12;
          z.rig.headGroup.rotation.z = -Math.sin(z.animPhase * 0.5) * (isBloater ? 0.24 : 0.16);
        }
        z.rig.spineGroup.rotation.x =
          z.archetype === 'fast' && chasing ? 0.44 : isBloater ? 0.34 : 0.22;
        z.rig.spineGroup.rotation.z = Math.sin(z.animPhase * 0.5) * (isBloater ? 0.22 : 0.11);
        z.rig.bodyGroup.position.y = Math.abs(lurchCos) * (isBloater ? 0.065 : chasing ? 0.048 : 0.022);
      }
    }
  }

  /** Operates the rotating .50-cal mounted machine gun in open trucks (Raptor & Pickup) */
  private updateVehicleMountedGun(v: VehicleEntity, dt: number) {
    const turret = v.rig.turretGroup;
    const barrelGrp = v.rig.turretBarrelGroup;
    const muzzle = v.rig.turretMuzzle;
    const flash = v.rig.turretFlash;
    if (!turret || !barrelGrp || !muzzle) return;

    if (this.vehicleTurretCooldown > 0) this.vehicleTurretCooldown -= dt;
    if (this.vehicleTurretFlashTimer > 0) {
      this.vehicleTurretFlashTimer -= dt;
      if (this.vehicleTurretFlashTimer <= 0 && flash) {
        flash.visible = false;
      }
    }

    const manualFire = Boolean(
      this.vehicleControlInput.fireTurret || this.mouseDown || this.keys.has('KeyF')
    );
    const hasCrewGunner = this.crew.some(
      (c) => c.alive && c.inVehicleId === v.id && c.seatIndex === 1
    );

    // Find closest live zombie threat within 46m for target acquisition
    let targetZ: ZombieEntity | null = null;
    let bestD = 46;
    for (const z of this.zombies) {
      if (z.isDead) continue;
      const d = Math.hypot(z.x - v.x, z.z - v.z);
      if (d < bestD && Math.abs(z.y) < 6) {
        bestD = d;
        targetZ = z;
      }
    }

    // Aim turret smoothly toward nearest zombie threat or camera forward direction
    let desiredWorldYaw = v.rotY;
    let desiredPitch = 0;
    if (targetZ) {
      desiredWorldYaw = Math.atan2(targetZ.x - v.x, targetZ.z - v.z);
      const dy = targetZ.y + 1.15 - 2.35;
      desiredPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.max(2, bestD)), -0.25, 0.35);
    } else if (manualFire) {
      desiredWorldYaw = this.camYaw + Math.PI;
      desiredPitch = THREE.MathUtils.clamp(-this.camPitch, -0.25, 0.35);
    }

    const targetLocalYaw = desiredWorldYaw - v.rotY;
    const yawDiff = Math.atan2(
      Math.sin(targetLocalYaw - turret.rotation.y),
      Math.cos(targetLocalYaw - turret.rotation.y)
    );
    turret.rotation.y += yawDiff * Math.min(1, dt * 11);
    barrelGrp.rotation.x = THREE.MathUtils.damp(barrelGrp.rotation.x, desiredPitch, 10, dt);

    const shouldFire = manualFire || (hasCrewGunner && Boolean(targetZ) && bestD < 36);
    if (!shouldFire || this.vehicleTurretCooldown > 0) return;

    this.vehicleTurretCooldown = 0.115; // Punchy ~520 RPM heavy .50-cal cadence
    this.vehicleTurretFlashTimer = 0.055;
    if (flash) {
      flash.visible = true;
      flash.rotation.z = Math.random() * Math.PI * 2;
    }

    v.rig.root.updateMatrixWorld(true);
    muzzle.getWorldPosition(_v1);

    const worldAimYaw = v.rotY + turret.rotation.y;
    const pitch = barrelGrp.rotation.x;
    const spread = 0.025;
    const dirX = Math.sin(worldAimYaw) * Math.cos(pitch) + (Math.random() - 0.5) * spread;
    const dirY = -Math.sin(pitch) + (Math.random() - 0.5) * spread * 0.5;
    const dirZ = Math.cos(worldAimYaw) * Math.cos(pitch) + (Math.random() - 0.5) * spread;
    const len = Math.hypot(dirX, dirY, dirZ) || 1;
    const speed = 132;

    const projMesh = this.createRealBulletMesh('marksman');
    projMesh.scale.setScalar(1.35);
    projMesh.position.copy(_v1);
    projMesh.lookAt(_v1.x + dirX, _v1.y + dirY, _v1.z + dirZ);
    this.scene.add(projMesh);

    this.projectiles.push({
      mesh: projMesh,
      x: _v1.x,
      y: _v1.y,
      z: _v1.z,
      vx: (dirX / len) * speed,
      vy: (dirY / len) * speed,
      vz: (dirZ / len) * speed,
      damage: 58,
      life: 1.15,
      fromPlayer: true,
      pierce: true,
    });

    this.emitNoise(v.x, v.z, 52);
    gameAudio.playHeavyMachineGunShot();
    if (manualFire) {
      this.cameraShake = Math.max(this.cameraShake, 0.08);
    }
  }

  private zombieAttackPlayer(z: ZombieEntity) {
    if (this.playerTurned || this.respawnInvulnTimer > 0) return;
    if (!this.activeVehicle && this.dodgeTimer > 0) return;
    z.attackCooldown = z.archetype === 'fast' ? 0.85 : 1.25;
    if (z.archetype === 'boss' || z.archetype === 'strong') {
      gameAudio.playZombieGrowl(true);
    } else {
      gameAudio.playZombieSnarl();
    }
    if (this.activeVehicle) {
      this.activeVehicle.durability = Math.max(0, this.activeVehicle.durability - z.damage * 0.45);
    } else {
      const dmgMult = this.selectedCharId === 'mk' && this.abilityBuffTimer > 0 ? 0.5 : 1.0;
      this.playerHp = Math.max(0, this.playerHp - z.damage * dmgMult);

      // Zombies physically BITE players with screaming, visceral 3D blood spray & screen blood splatter!
      const biteChance =
        z.archetype === 'fast'
          ? 0.62
          : this.selectedCharId === 'patrice'
            ? 0.36
            : 0.52;
      const isBite = Math.random() < biteChance;
      const isFemale = ['maryjane', 'patrice', 'abigail', 'samantha'].includes(this.selectedCharId);

      if (isBite) {
        gameAudio.playPlayerBiteScream(isFemale);
        this.spawnBloodSpray(this.playerX, this.playerY + 1.25, this.playerZ, 18);
        this.biteBloodAlpha = 1.0;
        this.cameraShake = Math.max(this.cameraShake, 0.56);

        if (!this.playerInfected) {
          this.playerInfected = true;
          this.playerInfectionTimer = 120;
          gameAudio.playInfectionWarning();
          this.callbacks.onDialogue(
            this.selectedCharId,
            'AAAH! A zombie bit me! I am infected — find the Antidote cure at St. Mercy Hospital before I turn!'
          );
        }
      } else {
        // Non-bite claw strike still draws blood spray & brief crimson impact flash
        this.spawnBloodSpray(this.playerX, this.playerY + 1.15, this.playerZ, 7);
        this.biteBloodAlpha = Math.max(this.biteBloodAlpha, 0.45);
        this.cameraShake = Math.max(this.cameraShake, 0.24);
      }
    }
  }

  /** Deals damage to a turned multiplayer teammate's zombie body & notifies server so killing them respawns them! */
  private hitTurnedRemotePlayer(vis: RemoteVisual, damage: number, isCrit = false) {
    if (!vis.turned) return;
    this.hitMarkerSeq++;
    this.hitMarkerCrit = isCrit;
    this.spawnBloodSpray(vis.curX, isCrit ? 1.56 : 1.15, vis.curZ, isCrit ? 12 : 7);
    if (isCrit) {
      this.spawnImpactSparks(vis.curX, 1.56, vis.curZ, '#fde047');
      gameAudio.playHeadshotCrit();
    } else {
      gameAudio.playBulletImpact('flesh');
    }
    this.callbacks.onDamageTurnedPlayer?.(vis.id, Math.max(1, Math.round(damage)));
  }

  private createRealBulletMesh(category: WeaponCategory): THREE.Group {
    const group = new THREE.Group();
    if (category === 'shotgun') {
      const pellet = new THREE.Mesh(this.buckshotGeo, this.buckshotLeadMat);
      const streak = new THREE.Mesh(this.bulletTracerGeo, this.bulletTracerMat);
      streak.scale.set(0.5, 0.5, 0.42);
      group.add(pellet, streak);
      return group;
    }
    const slug = new THREE.Mesh(this.bulletSlugGeo, this.bulletCopperMat);
    const scaleMult = category === 'marksman' ? 1.25 : category === 'sidearm' ? 0.88 : 1.0;
    slug.scale.setScalar(scaleMult);
    const streak = new THREE.Mesh(this.bulletTracerGeo, this.bulletTracerMat);
    streak.scale.set(scaleMult * 0.85, scaleMult * 0.85, category === 'marksman' ? 1.25 : 0.85);
    group.add(slug, streak);
    return group;
  }

  private spawnShellCasing(
    category: WeaponCategory,
    dirX: number,
    dirY: number,
    dirZ: number
  ) {
    if (category === 'melee') return;
    while (this.shellCasings.length >= 44) {
      const oldest = this.shellCasings.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(
      this.shellCasingGeo,
      category === 'shotgun' ? this.shotgunHullMat : this.shellBrassMat
    );
    if (category === 'shotgun') {
      mesh.scale.set(1.35, 1.35, 1.35);
    }
    // Right-side ejection vector relative to barrel direction
    const horizLen = Math.hypot(dirX, dirZ) || 1;
    const fwdX = dirX / horizLen;
    const fwdZ = dirZ / horizLen;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const startX = this.muzzleWorldPos.x - dirX * 0.48 + rightX * 0.08;
    const startY = this.muzzleWorldPos.y - dirY * 0.3 + 0.04;
    const startZ = this.muzzleWorldPos.z - dirZ * 0.48 + rightZ * 0.08;
    mesh.position.set(startX, startY, startZ);
    this.scene.add(mesh);

    this.shellCasings.push({
      mesh,
      x: startX,
      y: startY,
      z: startZ,
      vx: rightX * (2.5 + Math.random() * 1.4) - fwdX * (0.4 + Math.random() * 0.5),
      vy: 2.3 + Math.random() * 1.1,
      vz: rightZ * (2.5 + Math.random() * 1.4) - fwdZ * (0.4 + Math.random() * 0.5),
      rotVx: 14 + Math.random() * 14,
      rotVz: 10 + Math.random() * 12,
      bounced: false,
      age: 0,
      maxAge: 1.55,
    });
  }

  private updateShellCasings(dt: number) {
    for (let i = this.shellCasings.length - 1; i >= 0; i--) {
      const sh = this.shellCasings[i];
      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        this.scene.remove(sh.mesh);
        this.shellCasings.splice(i, 1);
        continue;
      }
      sh.vy -= 18 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      if (sh.y <= 0.015) {
        sh.y = 0.015;
        if (!sh.bounced) {
          sh.bounced = true;
          sh.vy = Math.abs(sh.vy) * 0.34;
          sh.vx *= 0.45;
          sh.vz *= 0.45;
          sh.rotVx *= 0.35;
          sh.rotVz *= 0.35;
        } else {
          sh.vy = 0;
          sh.vx *= 0.85;
          sh.vz *= 0.85;
          sh.rotVx = 0;
          sh.rotVz = 0;
        }
      }
      sh.mesh.position.set(sh.x, sh.y, sh.z);
      sh.mesh.rotation.x += sh.rotVx * dt;
      sh.mesh.rotation.z += sh.rotVz * dt;
    }
  }

  private updateProjectiles(dt: number) {
    let fleshImpactSoundPlayed = false;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const prevX = p.x;
      const prevY = p.y;
      const prevZ = p.z;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // Realistic ballistic gravity drop
      p.vy -= 4.2 * dt;
      p.life -= dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);

      const segDx = p.x - prevX;
      const segDz = p.z - prevZ;
      const segLenSq = segDx * segDx + segDz * segDz;

      let hit = false;
      for (let j = this.zombies.length - 1; j >= 0; j--) {
        const z = this.zombies[j];
        if (z.isDead) continue;
        const hitR = z.archetype === 'boss' ? 1.55 : z.archetype === 'bloater' ? 1.18 : 0.95;
        const tClosest =
          segLenSq > 0.0001
            ? Math.max(
                0,
                Math.min(1, ((z.x - prevX) * segDx + (z.z - prevZ) * segDz) / segLenSq)
              )
            : 1;
        const cx = prevX + segDx * tClosest;
        const cy = prevY + (p.y - prevY) * tClosest;
        const cz = prevZ + segDz * tClosest;
        if (Math.hypot(cx - z.x, cz - z.z) < hitR && cy > z.y && cy < z.y + 2.8 * z.baseScale) {
          const isHeadshot = cy >= z.y + 1.44 * z.baseScale;
          const dealt = isHeadshot ? p.damage * 2.0 : p.damage;
          this.damageZombie(z, dealt, p.vx, p.vz, false, isHeadshot);
          if (!fleshImpactSoundPlayed) {
            fleshImpactSoundPlayed = true;
          }
          if (!p.pierce) {
            hit = true;
            break;
          }
        }
      }

      // Allow player bullets & mounted truck MG rounds to hit turned multiplayer teammates!
      if (!hit && p.fromPlayer) {
        for (const vis of this.remoteVisuals.values()) {
          if (!vis.turned) continue;
          const tClosest =
            segLenSq > 0.0001
              ? Math.max(
                  0,
                  Math.min(1, ((vis.curX - prevX) * segDx + (vis.curZ - prevZ) * segDz) / segLenSq)
                )
              : 1;
          const cx = prevX + segDx * tClosest;
          const cy = prevY + (p.y - prevY) * tClosest;
          const cz = prevZ + segDz * tClosest;
          if (Math.hypot(cx - vis.curX, cz - vis.curZ) < 1.05 && cy > 0 && cy < 2.6) {
            const isHeadshot = cy >= 1.44;
            const dealt = isHeadshot ? p.damage * 1.9 : p.damage;
            this.hitTurnedRemotePlayer(vis, dealt, isHeadshot);
            if (!p.pierce) {
              hit = true;
              break;
            }
          }
        }
      }

      if (!hit && p.y > 0) {
        for (const step of [0.34, 0.68, 1.0]) {
          const sx = prevX + segDx * step;
          const sy = prevY + (p.y - prevY) * step;
          const sz = prevZ + segDz * step;
          if (this.isPointBlockedBySolidWall(sx, sy, sz)) {
            this.spawnImpactSparks(sx, sy, sz, '#fbbf24');
            if (!p.isBuckshot || Math.random() < 0.35) {
              gameAudio.playBulletImpact('concrete');
            }
            hit = true;
          }
          if (hit) break;
        }
      }

      if (!hit && p.y < 0.05) {
        this.spawnImpactSparks(p.x, 0.08, p.z, '#d6d3d1');
        if (!p.isBuckshot || Math.random() < 0.35) {
          gameAudio.playBulletImpact('concrete');
        }
        hit = true;
      }

      if (hit || p.life <= 0 || p.y < 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private spawnMuzzleSmokePuff() {
    while (this.muzzleSmokePuffs.length >= 34) {
      const oldest = this.muzzleSmokePuffs.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }

    // 1. Fast forward-jetting propellant gas puff straight out of the barrel
    const forwardMesh = new THREE.Mesh(this.smokePuffGeo, this.smokeTierMats[0]);
    forwardMesh.scale.setScalar(0.5);
    forwardMesh.position.copy(this.muzzleWorldPos);
    this.scene.add(forwardMesh);
    this.muzzleSmokePuffs.push({
      mesh: forwardMesh,
      vx: _v1.x * 4.5 + (Math.random() - 0.5) * 0.6,
      vy: _v1.y * 4.5 + 0.5,
      vz: _v1.z * 4.5 + (Math.random() - 0.5) * 0.6,
      age: 0,
      maxAge: 0.32,
      startScale: 0.5,
    });

    // 2. Lingering rising cordite barrel smoke wisps (pooled opacity-step materials, zero GC)
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(this.smokePuffGeo, this.smokeTierMats[1]);
      const startScale = 0.55 + Math.random() * 0.4;
      mesh.scale.setScalar(startScale);
      mesh.position.copy(this.muzzleWorldPos);
      this.scene.add(mesh);
      this.muzzleSmokePuffs.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.85 + Math.random() * 0.75,
        vz: (Math.random() - 0.5) * 0.9,
        age: 0,
        maxAge: 0.6 + Math.random() * 0.3,
        startScale,
      });
    }
  }

  private updateMuzzleSmoke(dt: number) {
    for (let i = this.muzzleSmokePuffs.length - 1; i >= 0; i--) {
      const s = this.muzzleSmokePuffs[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.mesh);
        this.muzzleSmokePuffs.splice(i, 1);
        continue;
      }
      const p = s.age / s.maxAge;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.scale.setScalar(s.startScale + p * 2.0);
      const tier = Math.min(this.smokeTierMats.length - 1, Math.floor(p * this.smokeTierMats.length));
      s.mesh.material = this.smokeTierMats[tier];
    }
  }

  private spawnImpactSparks(x: number, y: number, z: number, colorHex: string) {
    while (this.impactParticles.length >= 44) {
      const oldest = this.impactParticles.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const tierMats =
      colorHex === '#fde047'
        ? this.sparkCritMats
        : colorHex === '#fbbf24'
          ? this.sparkAmberMats
          : this.sparkStoneMats;
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(this.impactParticleGeo, tierMats[0]);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.impactParticles.push({
        mesh,
        tierMats,
        vx: (Math.random() - 0.5) * 6.5,
        vy: 1.8 + Math.random() * 4.0,
        vz: (Math.random() - 0.5) * 6.5,
        age: 0,
        maxAge: 0.28 + Math.random() * 0.14,
      });
    }
  }

  private spawnFleshImpactParticles(x: number, y: number, z: number) {
    while (this.impactParticles.length >= 44) {
      const oldest = this.impactParticles.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    for (let i = 0; i < 5; i++) {
      const tierMats = i % 2 === 0 ? this.fleshRedMats : this.fleshDarkMats;
      const mesh = new THREE.Mesh(this.impactParticleGeo, tierMats[0]);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(0.85);
      this.scene.add(mesh);
      this.impactParticles.push({
        mesh,
        tierMats,
        vx: (Math.random() - 0.5) * 5.0,
        vy: 1.2 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 5.0,
        age: 0,
        maxAge: 0.34 + Math.random() * 0.16,
      });
    }
  }

  /** High-visibility crimson blood spray burst for zombie bites and violent impacts */
  private spawnBloodSpray(x: number, y: number, z: number, count = 14) {
    while (this.impactParticles.length >= 64) {
      const oldest = this.impactParticles.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    for (let i = 0; i < count; i++) {
      const tierMats = i % 3 === 0 ? this.fleshDarkMats : this.fleshRedMats;
      const mesh = new THREE.Mesh(this.impactParticleGeo, tierMats[0]);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.35,
        y + (Math.random() - 0.5) * 0.35,
        z + (Math.random() - 0.5) * 0.35
      );
      mesh.scale.setScalar(1.05 + Math.random() * 0.85);
      this.scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.5;
      this.impactParticles.push({
        mesh,
        tierMats,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.42 + Math.random() * 0.28,
      });
    }
  }

  private updateImpactParticles(dt: number) {
    for (let i = this.impactParticles.length - 1; i >= 0; i--) {
      const p = this.impactParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        this.impactParticles.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const tier = Math.min(
        p.tierMats.length - 1,
        Math.floor((p.age / p.maxAge) * p.tierMats.length)
      );
      p.mesh.material = p.tierMats[tier];
    }
  }

  private updateSupplyAirdrop(dt: number) {
    if (!this.activeAirdrop) {
      if (this.shelterPhase === 'calm') {
        this.nextAirdropTimer -= dt;
        if (this.nextAirdropTimer <= 0) {
          const dropSpots: [number, number][] = [
            [-24, 34],
            [36, 48],
            [74, -16],
            [-72, -32],
            [18, -56],
            [-16, -84],
          ];
          const [dx, dz] = dropSpots[Math.floor(Math.random() * dropSpots.length)];
          const rig = createSupplyAirdropModel(!this.isSoftwareGl && !this.isMobileDevice);
          rig.root.position.set(dx, 46, dz);
          this.scene.add(rig.root);
          this.activeAirdrop = {
            id: `airdrop_${Date.now().toString(36)}`,
            x: dx,
            z: dz,
            y: 46,
            landed: false,
            rig,
            flareSmokeTimer: 0.35,
          };
          gameAudio.playSupplyDropFlare();
          this.callbacks.onDialogue(
            this.selectedCharId === 'victor' ? 'swisha' : 'victor',
            'Emergency supply air-drop incoming! Follow the green flare beacon on your radar!'
          );
        }
      }
      return;
    }

    const drop = this.activeAirdrop;
    const nowSec = performance.now() * 0.001;
    if (!drop.landed) {
      drop.y = Math.max(0, drop.y - dt * 9.8);
      drop.rig.root.position.set(drop.x, drop.y, drop.z);
      drop.rig.crateGroup.rotation.z = Math.sin(nowSec * 2.2) * 0.08;
      if (drop.y <= 0.01) {
        drop.y = 0;
        drop.landed = true;
        drop.rig.root.position.set(drop.x, 0, drop.z);
        drop.rig.crateGroup.rotation.z = 0;
        drop.rig.canopyGroup.scale.set(0.45, 0.14, 0.45);
        drop.rig.canopyGroup.position.set(-1.1, 0.06, 0.4);
        this.spawnImpactSparks(drop.x, 0.25, drop.z, '#d6d3d1');
        gameAudio.playLand(true);
      }
    } else {
      drop.rig.flareBeam.rotation.y += dt * 1.4;
      if (drop.rig.flareLight) {
        drop.rig.flareLight.intensity = 4.6 + Math.sin(nowSec * 12) * 1.1;
      }
      drop.flareSmokeTimer -= dt;
      if (drop.flareSmokeTimer <= 0) {
        drop.flareSmokeTimer = 0.45;
        if (this.muzzleSmokePuffs.length < 30) {
          const puff = new THREE.Mesh(this.smokePuffGeo, this.smokeTierMats[1]);
          puff.position.set(drop.x + 0.32, 0.95, drop.z + 0.2);
          puff.scale.setScalar(0.7);
          this.scene.add(puff);
          this.muzzleSmokePuffs.push({
            mesh: puff,
            vx: (Math.random() - 0.5) * 0.45,
            vy: 1.55 + Math.random() * 0.5,
            vz: (Math.random() - 0.5) * 0.45,
            age: 0,
            maxAge: 0.95,
            startScale: 0.7,
          });
        }
      }
    }
  }

  private updateGrenades(dt: number) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuseTimer -= dt;
      g.vy -= 18.5 * dt;

      const nx = g.x + g.vx * dt;
      const ny = g.y + g.vy * dt;
      const nz = g.z + g.vz * dt;

      const [rx, rz] = this.resolveCollision(nx, nz, 0.2);
      if (Math.abs(rx - nx) > 0.01) {
        g.vx *= -0.48;
        g.vz *= 0.72;
        if (g.bounceCount < 3) gameAudio.playGrenadeBounce();
        g.bounceCount++;
      }
      if (Math.abs(rz - nz) > 0.01) {
        g.vz *= -0.48;
        g.vx *= 0.72;
        if (g.bounceCount < 3) gameAudio.playGrenadeBounce();
        g.bounceCount++;
      }

      g.x = rx;
      g.z = rz;
      if (ny <= 0.14) {
        g.y = 0.14;
        if (Math.abs(g.vy) > 1.8) {
          g.vy = -g.vy * 0.42;
          g.vx *= 0.68;
          g.vz *= 0.68;
          if (g.bounceCount < 3) gameAudio.playGrenadeBounce();
          g.bounceCount++;
        } else {
          g.vy = 0;
          g.vx *= Math.max(0, 1 - dt * 5.5);
          g.vz *= Math.max(0, 1 - dt * 5.5);
        }
      } else {
        g.y = ny;
      }

      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += g.spinRate * dt;
      g.mesh.rotation.z += g.spinRate * 0.7 * dt;

      if (g.fuseTimer <= 0) {
        const gx = g.x;
        const gy = g.y;
        const gz = g.z;
        this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.detonateGrenade(gx, gy, gz);
      }
    }
  }

  private detonateGrenade(x: number, y: number, z: number) {
    const indoor = this.isIndoorPosition(x, z);
    gameAudio.playGrenadeExplosion(indoor);
    this.emitNoise(x, z, 82);

    const distToPlayer = Math.hypot(x - this.playerX, z - this.playerZ);
    if (distToPlayer < 42) {
      this.cameraShake = Math.min(0.68, this.cameraShake + Math.max(0.08, 0.58 * (1 - distToPlayer / 42)));
    }

    // Reuse pre-allocated explosion light (eliminates Three.js shader recompilation stutter!)
    if (this.explosionLight) {
      this.explosionLight.position.set(x, y + 1.2, z);
      this.explosionLight.intensity = 26;
    }
    const light = this.explosionLight;

    const flashMesh = new THREE.Mesh(
      this.explosionSphereGeo,
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.95 })
    );
    flashMesh.position.set(x, y + 0.4, z);
    flashMesh.scale.setScalar(1.4);
    this.scene.add(flashMesh);

    const fireballMesh = new THREE.Mesh(
      this.explosionSphereGeo,
      new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.85 })
    );
    fireballMesh.position.set(x, y + 0.5, z);
    fireballMesh.scale.setScalar(1.1);
    this.scene.add(fireballMesh);

    const shockwaveMesh = new THREE.Mesh(
      this.shockwaveGeo,
      new THREE.MeshBasicMaterial({
        color: '#fed7aa',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );
    shockwaveMesh.rotation.x = -Math.PI / 2;
    shockwaveMesh.position.set(x, 0.12, z);
    this.scene.add(shockwaveMesh);

    const smokeMeshes: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
    for (let s = 0; s < 9; s++) {
      const sm = new THREE.Mesh(
        this.smokePuffGeo,
        new THREE.MeshBasicMaterial({
          color: s % 2 === 0 ? '#3f3f46' : '#57534e',
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      );
      sm.position.set(x + (Math.random() - 0.5) * 1.4, y + 0.3, z + (Math.random() - 0.5) * 1.4);
      sm.scale.setScalar(2.4 + Math.random() * 1.6);
      this.scene.add(sm);
      const a = (s / 9) * Math.PI * 2;
      smokeMeshes.push({
        mesh: sm,
        vx: Math.cos(a) * (1.8 + Math.random() * 2.2),
        vy: 3.4 + Math.random() * 2.8,
        vz: Math.sin(a) * (1.8 + Math.random() * 2.2),
      });
    }

    const debrisMeshes: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
    for (let d = 0; d < 10; d++) {
      const dm = new THREE.Mesh(
        this.impactParticleGeo,
        d % 3 === 0 ? this.debrisEmberMat : this.debrisCharMat
      );
      dm.position.set(x, y + 0.3, z);
      dm.scale.setScalar(1.4);
      this.scene.add(dm);
      const a = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 8.5;
      debrisMeshes.push({
        mesh: dm,
        vx: Math.cos(a) * spd,
        vy: 5.5 + Math.random() * 7.5,
        vz: Math.sin(a) * spd,
      });
    }

    this.explosions.push({
      light,
      flashMesh,
      shockwaveMesh,
      fireballMesh,
      smokeMeshes,
      debrisMeshes,
      age: 0,
      maxAge: 1.65,
    });

    // Temporary scorch crater on the ground
    const scorchMesh = new THREE.Mesh(this.scorchMarkGeo, this.scorchMarkMat);
    scorchMesh.rotation.x = -Math.PI / 2;
    scorchMesh.position.set(x, 0.032, z);
    this.scene.add(scorchMesh);
    this.scorchMarks.push({ mesh: scorchMesh, age: 0, maxAge: 26 });

    // Blast radius AoE damage & knockback against zombies
    const blastRadius = 11.5;
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zb = this.zombies[i];
      if (zb.isDead) continue;
      const dx = zb.x - x;
      const dz = zb.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= blastRadius) {
        const falloff = 1 - (d / blastRadius) * 0.78;
        const dmg = 340 * falloff;
        const nx = d > 0.05 ? dx / d : 0;
        const nz = d > 0.05 ? dz / d : 1;
        this.damageZombie(zb, dmg, nx, nz, true);
        if (!zb.isDead) {
          const push = (zb.archetype === 'boss' ? 1.8 : 4.0) * falloff;
          const [px, pz] = this.resolveCollision(zb.x + nx * push, zb.z + nz * push, 0.55);
          zb.x = px;
          zb.z = pz;
          zb.rig.root.position.set(zb.x, 0, zb.z);
        }
      }
    }
    // Blast AoE also hits turned multiplayer teammates!
    for (const vis of this.remoteVisuals.values()) {
      if (!vis.turned) continue;
      const d = Math.hypot(vis.curX - x, vis.curZ - z);
      if (d <= blastRadius) {
        const falloff = 1 - (d / blastRadius) * 0.72;
        this.hitTurnedRemotePlayer(vis, 300 * falloff, true);
      }
    }
  }

  private updateExplosions(dt: number) {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const p = Math.min(1, ex.age / ex.maxAge);

      if (p < 0.22) {
        const fp = p / 0.22;
        ex.flashMesh.scale.setScalar(1.4 + fp * 4.6);
        (ex.flashMesh.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - fp);
        if (ex.light) ex.light.intensity = 26 * (1 - fp);
      } else {
        ex.flashMesh.visible = false;
        if (ex.light) ex.light.intensity = 0;
      }

      if (p < 0.48) {
        const bp = p / 0.48;
        ex.fireballMesh.scale.setScalar(1.1 + bp * 5.2);
        ex.fireballMesh.position.y += dt * 2.4;
        (ex.fireballMesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - bp);
      } else {
        ex.fireballMesh.visible = false;
      }

      if (p < 0.45) {
        const sp = p / 0.45;
        ex.shockwaveMesh.scale.setScalar(1 + sp * 11.5);
        (ex.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - sp);
      } else {
        ex.shockwaveMesh.visible = false;
      }

      for (const sm of ex.smokeMeshes) {
        sm.mesh.position.x += sm.vx * dt;
        sm.mesh.position.y += sm.vy * dt;
        sm.mesh.position.z += sm.vz * dt;
        sm.vx *= 1 - dt * 1.4;
        sm.vz *= 1 - dt * 1.4;
        sm.mesh.scale.addScalar(dt * 3.8);
        (sm.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.72 * (1 - p));
      }

      for (const dm of ex.debrisMeshes) {
        dm.vy -= 18 * dt;
        dm.mesh.position.x += dm.vx * dt;
        dm.mesh.position.y = Math.max(0.04, dm.mesh.position.y + dm.vy * dt);
        dm.mesh.position.z += dm.vz * dt;
      }

      if (ex.age >= ex.maxAge) {
        if (ex.light) ex.light.intensity = 0;
        this.scene.remove(ex.flashMesh, ex.fireballMesh, ex.shockwaveMesh);
        (ex.flashMesh.material as THREE.Material).dispose();
        (ex.fireballMesh.material as THREE.Material).dispose();
        (ex.shockwaveMesh.material as THREE.Material).dispose();
        for (const sm of ex.smokeMeshes) {
          this.scene.remove(sm.mesh);
          (sm.mesh.material as THREE.Material).dispose();
        }
        for (const dm of ex.debrisMeshes) {
          this.scene.remove(dm.mesh);
          (dm.mesh.material as THREE.Material).dispose();
        }
        this.explosions.splice(i, 1);
      }
    }

    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const sc = this.scorchMarks[i];
      sc.age += dt;
      if (sc.age > sc.maxAge - 4) {
        (sc.mesh.material as THREE.MeshBasicMaterial).opacity =
          0.58 * Math.max(0, (sc.maxAge - sc.age) / 4);
      }
      if (sc.age >= sc.maxAge) {
        this.scene.remove(sc.mesh);
        (sc.mesh.material as THREE.Material).dispose();
        this.scorchMarks.splice(i, 1);
      }
    }
  }

  private updateDeadBodies(dt: number) {
    for (let i = this.deadZombiesList.length - 1; i >= 0; i--) {
      const z = this.deadZombiesList[i];
      if (z.fallState === 'falling') {
        z.fallTimer += dt;
        const p = Math.min(1, z.fallTimer / z.fallDuration);
        const eased = 1 - Math.pow(1 - p, 2.2);

        if (z.fallType === 'blast') {
          const slide = 3.2 * (1 - p) * dt;
          const [nx, nz] = this.resolveCollision(
            z.x + z.staggerDirX * slide,
            z.z + z.staggerDirZ * slide,
            0.5,
            z.y
          );
          z.x = nx;
          z.z = nz;
          z.rig.root.position.set(z.x, z.y, z.z);
        }

        const dirSign = z.fallType === 'forward' ? 1 : -1;
        z.rig.bodyGroup.rotation.x = dirSign * eased * (Math.PI * 0.48);
        z.rig.bodyGroup.position.y = THREE.MathUtils.lerp(0.02, 0.14, eased);
        z.rig.bodyGroup.position.z = dirSign * eased * 0.42;
        z.rig.leftArm.rotation.x = -1.1 + eased * 0.8;
        z.rig.rightArm.rotation.x = -1.2 + eased * 0.95;
        z.rig.leftArm.rotation.z = -0.35 * eased;
        z.rig.rightArm.rotation.z = 0.35 * eased;

        if (p >= 1) {
          z.fallState = 'ground';
        }
      } else {
        z.decayTimer -= dt;
        if (z.decayTimer < 3) {
          const sink = 1 - Math.max(0, z.decayTimer) / 3;
          z.rig.bodyGroup.position.y = 0.14 - sink * 0.45;
        }
        if (z.decayTimer <= 0) {
          this.scene.remove(z.rig.root);
          this.deadZombiesList.splice(i, 1);
        }
      }
    }
  }

  private updateSpatialZombieSound() {
    if (this.zombies.length === 0) return;
    let closest: ZombieEntity | null = null;
    let closestDist = 30;
    for (const z of this.zombies) {
      if (z.isDead) continue;
      const d = Math.hypot(z.x - this.playerX, z.z - this.playerZ);
      if (d < closestDist) {
        closestDist = d;
        closest = z;
      }
    }
    if (!closest) return;
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    const dx = (closest.x - this.playerX) / Math.max(0.1, closestDist);
    const dz = (closest.z - this.playerZ) / Math.max(0.1, closestDist);
    const pan = THREE.MathUtils.clamp(dx * rightX + dz * rightZ, -1, 1);
    gameAudio.playSpatialZombieVocal(closest.archetype, pan, closestDist);
  }

  private emitHudSnapshot() {
    let districtName = 'Abandoned Outskirts';
    let bestD = 42;
    for (const lm of LANDMARKS) {
      const d = Math.hypot(this.playerX - lm.x, this.playerZ - lm.z);
      if (d < bestD) {
        bestD = d;
        districtName = lm.name;
      }
    }

    const objLm = LANDMARKS.find((l) => l.id === this.objectiveLandmarkId);
    const objDist = objLm ? Math.round(Math.hypot(this.playerX - objLm.x, this.playerZ - objLm.z)) : null;

    const blips: MinimapBlip[] = [
      { x: -60, z: 60, kind: 'shelter', label: 'Shelter' },
    ];
    if (objLm) {
      blips.push({ x: objLm.x, z: objLm.z, kind: 'objective', label: objLm.name });
    }
    if (this.activeAirdrop) {
      blips.push({ x: this.activeAirdrop.x, z: this.activeAirdrop.z, kind: 'airdrop', label: 'Air-Drop' });
    }
    for (const v of this.vehicles) {
      blips.push({ x: v.x, z: v.z, kind: 'vehicle' });
    }
    for (const c of this.crew) {
      if (c.alive) blips.push({ x: c.x, z: c.z, kind: 'crew' });
    }
    for (const z of this.zombies) {
      if (Math.abs(z.x - this.playerX) < 130 && Math.abs(z.z - this.playerZ) < 130) {
        blips.push({ x: z.x, z: z.z, kind: z.archetype === 'boss' ? 'boss' : 'zombie' });
      }
    }
    const turnedTeammates: {
      id: string;
      username: string;
      hp: number;
      maxHp: number;
      distance: number;
    }[] = [];
    for (const vis of this.remoteVisuals.values()) {
      if (vis.turned) {
        blips.push({
          x: vis.curX,
          z: vis.curZ,
          kind: 'turned_player',
          label: `TURNED: ${vis.username}`,
        });
        turnedTeammates.push({
          id: vis.id,
          username: vis.username,
          hp: Math.max(0, Math.round(vis.turnedHp)),
          maxHp: Math.max(1, Math.round(vis.turnedMaxHp)),
          distance: Math.round(Math.hypot(vis.curX - this.playerX, vis.curZ - this.playerZ)),
        });
      } else {
        blips.push({ x: vis.curX, z: vis.curZ, kind: 'remote' });
      }
    }
    turnedTeammates.sort((a, b) => a.distance - b.distance);

    const crewStatuses: CrewMemberStatus[] = this.crew.map((c) => {
      const def = CHARACTER_BY_ID.get(c.id)!;
      return {
        id: c.id,
        name: def.name,
        title: def.title,
        hp: Math.round(c.hp),
        maxHp: c.maxHp,
        infected: c.infected,
        infectionTimer: Math.max(0, Math.round(c.infectionTimer)),
        command: this.crewCommand,
        statusText: !c.alive
          ? 'Lost'
          : c.infected
            ? 'INFECTED'
            : c.postLabel || this.crewCommand.toUpperCase(),
        distance: Math.round(Math.hypot(c.x - this.playerX, c.z - this.playerZ)),
        alive: c.alive,
      };
    });

    // Detect closest nearby Towering Boss Zombie (within 78m or active raid Boss)
    let nearbyBoss: { name: string; hp: number; maxHp: number } | null = null;
    let bestBossDist = 78;
    for (const z of this.zombies) {
      if (z.archetype !== 'boss') continue;
      const bd = Math.hypot(z.x - this.playerX, z.z - this.playerZ);
      if (bd < bestBossDist || (z.role === 'shelter_raider' && this.shelterPhase === 'under_attack')) {
        bestBossDist = bd;
        nearbyBoss = {
          name: z.role === 'shelter_raider' ? 'APEX SIEGE TITAN' : 'TOWERING BOSS INFECTED',
          hp: Math.max(0, Math.round(z.hp)),
          maxHp: Math.round(z.maxHp),
        };
      }
    }

    const aliveRaiders = this.zombies.filter((z) => z.role === 'shelter_raider').length;
    const shelterDefence = {
      phase: this.shelterPhase,
      waveNumber: this.hordeWaveNumber,
      zombiesRemaining: aliveRaiders + this.hordeRemainingToSpawn,
      zombiesTotal: this.hordeTotalInWave,
      bossActive: this.hordeBossActive,
      approachDirections: [...this.hordeApproachDirs],
      nextAttackSeconds: Math.max(0, Math.ceil(this.nextHordeTimer)),
      warningSecondsLeft: Math.max(0, Math.ceil(this.warningTimer)),
      areas: {
        ...this.shelterAreas,
        gateHp: Math.round(this.shelterAreas.gateHp),
        wallsHp: Math.round(this.shelterAreas.wallsHp),
        medicalHp: Math.round(this.shelterAreas.medicalHp),
        storageHp: Math.round(this.shelterAreas.storageHp),
        breachedDirections: [...this.shelterAreas.breachedDirections],
      },
      lastSummary: this.lastAttackSummary ? { ...this.lastAttackSummary } : null,
    };

    const reloadProgress =
      this.reloading && this.reloadDuration > 0
        ? THREE.MathUtils.clamp(1 - this.reloadTimer / this.reloadDuration, 0, 1)
        : 0;

    const vehGear: 'P' | 'N' | 'D' | 'R' = this.activeVehicle
      ? this.activeVehicle.handbrake && Math.abs(this.activeVehicle.speed) < 0.4
        ? 'P'
        : this.activeVehicle.speed < -0.35
          ? 'R'
          : this.activeVehicle.speed > 0.35
            ? 'D'
            : 'N'
      : 'P';

    this.callbacks.onHudUpdate({
      hp: Math.round(this.playerHp),
      maxHp: this.playerMaxHp,
      stamina: Math.round(this.playerStamina),
      maxStamina: this.playerMaxStamina,
      hunger: Math.round(this.hunger),
      thirst: Math.round(this.thirst),
      infected: this.playerInfected,
      infectionTimer: Math.max(0, Math.round(this.playerInfectionTimer)),
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      reloading: this.reloading,
      reloadProgress,
      weaponSwitching: this.weaponSwitchTimer > 0,
      isAiming: this.isAiming,
      isCrouching: this.isCrouching,
      abilityCooldown: Math.ceil(this.abilityCooldown),
      dodgeCooldown: Number(this.dodgeCooldown.toFixed(1)),
      isDodging: this.dodgeTimer > 0,
      hitMarkerSeq: this.hitMarkerSeq,
      hitMarkerCrit: this.hitMarkerCrit,
      comboCount: this.comboCount,
      comboTimer: Number(this.comboTimer.toFixed(1)),
      airdropActive: Boolean(this.activeAirdrop),
      timeOfDay: this.timeOfDay,
      dayCount: this.dayCount,
      weather: this.weather,
      districtName,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerRotY: this.camYaw,
      kills: this.kills,
      zombiesAlive: this.zombies.length,
      inVehicle: this.activeVehicle
        ? {
            id: this.activeVehicle.id,
            type: this.activeVehicle.type,
            name: this.activeVehicle.name,
            speedKmh: Math.round(Math.abs(this.activeVehicle.speed) * 3.6),
            fuel: Math.round(this.activeVehicle.fuel),
            maxFuel: this.activeVehicle.maxFuel,
            durability: Math.round(this.activeVehicle.durability),
            maxDurability: this.activeVehicle.maxDurability,
            gear: vehGear,
            steeringAngle: this.activeVehicle.steeringAngle,
            handbrake: this.activeVehicle.handbrake,
            cameraMode: this.vehicleCameraMode,
            passengers: [...this.activeVehicle.passengers],
            isDriver: !this.inMultiplayerRoom || this.localSeatIndex === 0,
            driverName: this.activeVehicle.driverName,
            seatIndex: Math.max(0, this.localSeatIndex),
            maxSeats: this.activeVehicle.maxSeats,
            occupants: [...this.activeVehicle.occupants],
            hasMountedGun: this.activeVehicle.rig.hasMountedGun,
          }
        : null,
      nearbyPrompt: this.computeNearbyPrompt(),
      crew: crewStatuses,
      blips,
      objectiveDistance: objDist,
      shelterDefence,
      nearbyBoss,
      hordeEscape: this.packedHordeActive && this.packedHordeId
        ? (() => {
            let rem = 0;
            let nearest = Infinity;
            for (const z of this.zombies) {
              if (z.hordeGroupId !== this.packedHordeId) continue;
              rem++;
              const d = Math.hypot(z.x - this.playerX, z.z - this.playerZ);
              if (d < nearest) nearest = d;
            }
            return {
              active: rem > 0,
              remaining: rem,
              total: this.packedHordeTotal,
              nearestDist: Math.round(Number.isFinite(nearest) ? nearest : 0),
              escapeGoalDist: 95,
              inCarTogether:
                Boolean(this.activeVehicle) &&
                (this.activeVehicle!.occupants.length >= 2 ||
                  this.activeVehicle!.passengers.length >= 1),
            };
          })()
        : null,
      biteBloodAlpha: Number(this.biteBloodAlpha.toFixed(2)),
      playerTurned: this.playerTurned,
      turnedTeammates,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed || this.tabHidden) return;

    // Smart VSync-Safe Frame-Rate Governor:
    // - Never drop 60Hz VSync frames during Medium/High play (12.2ms threshold caps 120/144Hz displays to cool 60 FPS without 60Hz jitter skips!)
    // - Idle menus & Low quality target steady 30 FPS (26.5ms cleanly skips every other 60Hz vsync frame)
    const nowMs = performance.now();
    const isIdleMenu = this.mode === 'menu' || this.mode === 'character_select' || this.mode === 'story_intro';
    const minFrameMs = isIdleMenu || this.settings.graphics === 'low' ? 26.5 : 12.2;
    if (!this.isSoftwareGl && this.lastFrameTimeMs > 0) {
      const elapsedMs = nowMs - this.lastFrameTimeMs;
      if (elapsedMs < minFrameMs) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
    }
    this.lastFrameTimeMs = nowMs;
    this.renderFrameCounter++;

    const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
    this.grassWindUniform.value += dt;

    // Animate Patrolling Helicopter in every mode
    this.heliAngle += dt * 0.22;
    if (this.helicopter) {
      this.helicopter.mainRotor.rotation.y += dt * 24;
      this.helicopter.tailRotor.rotation.x += dt * 32;
      if (this.mode === 'menu') {
        const hx = 16 + Math.sin(this.heliAngle * 1.4) * 5.5;
        const hy = 20 + Math.cos(this.heliAngle * 1.1) * 1.4;
        const hz = 4 + Math.cos(this.heliAngle * 0.9) * 3.5;
        this.helicopter.root.position.set(hx, hy, hz);
        this.helicopter.root.rotation.set(0.08, -2.35 + Math.sin(this.heliAngle) * 0.12, 0.1);
        this.helicopter.searchBeam.rotation.x = -0.62 + Math.sin(this.heliAngle * 2.1) * 0.14;
      } else {
        const radius = 82;
        const hx = Math.cos(this.heliAngle) * radius;
        const hz = Math.sin(this.heliAngle) * radius;
        this.helicopter.root.position.set(hx, 38 + Math.sin(this.heliAngle * 2) * 2.5, hz);
        this.helicopter.root.rotation.set(0.06, -this.heliAngle, 0.14);
        this.helicopter.searchBeam.rotation.x = -0.55 + Math.sin(this.heliAngle * 3) * 0.2;
      }
    }

    // Hide Blood Moon in bright natural daylight world
    this.bloodMoonGroup.visible = false;

    // Show ambient drifting particles only during menu / intro (keep daylight gameplay crisp & save GPU upload)
    if (this.emberPoints) {
      const showEmbers = this.mode === 'menu' || this.mode === 'opening_intro';
      this.emberPoints.visible = showEmbers;
      if (showEmbers) {
        this.emberPoints.position.set(
          this.mode === 'menu' ? -58 : -24,
          0,
          this.mode === 'menu' ? 70 : 18
        );
        const eAttr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < eAttr.count; i++) {
          let ey = eAttr.getY(i) + dt * (1.8 + (i % 4) * 0.4);
          if (ey > 34) ey = 0.5;
          eAttr.setY(i, ey);
        }
        eAttr.needsUpdate = true;
      }
    }

    if (this.mode === 'opening_intro') {
      this.timeOfDay = 15.6; // Bright warm afternoon outbreak sky
      this.updateDayNightAndWeather(0);
      _cSky.copy(SKY_DAY);
      this.scene.background = _cSky;
      (this.scene.fog as THREE.FogExp2).color.copy(SKY_DAY);
      (this.scene.fog as THREE.FogExp2).density = 0.0045;
      this.sunLight.color.copy(SUN_DAY);
      this.sunLight.intensity = 1.7;
      this.hemiLight.intensity = 0.92;

      if (this.openingIntroDirector) {
        const snap = this.openingIntroDirector.update(
          dt,
          this.camera,
          this.helicopter?.root || null,
          this.shelterGatePanel
        );
        this.openingIntroSyncTimer += dt;
        if (this.openingIntroSyncTimer >= 0.05 || snap.finished) {
          this.openingIntroSyncTimer = 0;
          this.callbacks.onOpeningIntroUpdate?.(snap);
        }
      }
    } else if (this.mode === 'menu') {
      this.menuOrbitAngle += dt * 0.35;
      const t = this.menuOrbitAngle;
      this.timeOfDay = 12.0; // Clear bright daylight Outpost Haven
      this.updateDayNightAndWeather(0);
      _cSky.copy(SKY_DAY);
      this.scene.background = _cSky;
      (this.scene.fog as THREE.FogExp2).color.copy(SKY_DAY);
      (this.scene.fog as THREE.FogExp2).density = 0.0046;
      this.sunLight.color.copy(SUN_DAY);
      this.sunLight.intensity = 1.8;
      this.hemiLight.intensity = 0.94;

      // Flickering oil-barrel firelight & drifting smoke at Outpost Haven entrance
      if (this.menuFireLight) {
        this.menuFireLight.intensity =
          5.8 + Math.sin(t * 14) * 1.1 + Math.cos(t * 23) * 0.65;
      }
      for (const puff of this.menuSmokePuffs) {
        const ph = (puff.userData.phase as number) || 0;
        const cyc = ((t * 1.4 + ph) % 5.5) / 5.5;
        puff.position.y = 1.15 + cyc * 4.8;
        puff.position.x = -3.8 + Math.sin(t * 1.5 + ph) * (0.25 + cyc * 0.85);
        puff.scale.setScalar(0.7 + cyc * 1.1);
      }

      // Helicopter circling overhead illuminating the distant night streets
      if (this.helicopter) {
        this.helicopter.root.position.set(
          -56 + Math.cos(t * 0.42) * 30,
          28 + Math.sin(t * 0.7) * 2.0,
          82 + Math.sin(t * 0.42) * 26
        );
        this.helicopter.root.rotation.y = -t * 0.42;
      }

      // Animate guards standing watch, scanning & patrolling inside the shelter perimeter
      for (const g of this.menuDioramaGuards) {
        if (g.role === 'patrol') {
          const walk = Math.sin(t * 0.85);
          const dir = Math.cos(t * 0.85) >= 0 ? 1 : -1;
          g.rig.root.position.x = g.baseX + walk * 2.4;
          g.rig.root.rotation.y = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          const stride = Math.sin(t * 6.4) * 0.45;
          g.rig.leftLeg.rotation.x = stride;
          g.rig.rightLeg.rotation.x = -stride;
          g.rig.leftKnee.rotation.x = Math.max(0, -stride * 0.6);
          g.rig.rightKnee.rotation.x = Math.max(0, stride * 0.6);
        } else if (g.role === 'tower') {
          g.rig.headGroup.rotation.y = Math.sin(t * 0.9) * 0.45;
          g.rig.spineGroup.rotation.y = Math.sin(t * 0.9) * 0.22;
        } else if (g.role === 'triage') {
          g.rig.headGroup.rotation.y = Math.sin(t * 1.2 + 1.0) * 0.28;
          g.rig.spineGroup.rotation.x = 0.08 + Math.sin(t * 2.1) * 0.03;
        } else {
          // Swisha & Patrice scanning the dark street vigilantly
          g.rig.headGroup.rotation.y = Math.sin(t * 1.1 + g.baseX) * 0.36;
          g.rig.spineGroup.rotation.x = 0.04 + Math.sin(t * 2.2 + g.baseX) * 0.02;
        }
      }

      // Animate zombies wandering & shambling through the distant city streets outside perimeter
      for (const zm of this.menuDioramaZombies) {
        const patrolX = zm.baseX + Math.sin(t * 0.45 * zm.speed + zm.phase) * 3.6;
        const patrolZ = zm.baseZ + Math.cos(t * 0.32 * zm.speed + zm.phase) * 2.2;
        const dx = patrolX - zm.rig.root.position.x;
        const dz = patrolZ - zm.rig.root.position.z;
        zm.rig.root.position.set(patrolX, 0, patrolZ);
        if (dx * dx + dz * dz > 0.00001) {
          zm.rig.root.rotation.y = Math.atan2(dx, dz);
        }
        const s = Math.sin(t * 4.8 * zm.speed + zm.phase);
        zm.rig.leftLeg.rotation.x = s * 0.55;
        zm.rig.rightLeg.rotation.x = -s * 0.55;
        zm.rig.leftArm.rotation.x = -1.25 + s * 0.2;
        zm.rig.rightArm.rotation.x = -1.32 - s * 0.2;
        zm.rig.headGroup.rotation.z = s * 0.14;
      }

      // Cinematic right-weighted framing of Outpost Haven at night so left-side menu stays unobstructed
      const swayX = Math.sin(t * 0.5) * 1.15;
      const swayY = Math.cos(t * 0.38) * 0.22;
      this.camera.position.set(-64.2 + swayX, 3.1 + swayY, 85.4);
      this.camera.lookAt(-57.6, 2.25, 69.5);
      if (Math.abs(this.camera.fov - 48) > 0.2) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 3.5, dt);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.mode === 'character_select') {
      this.timeOfDay = 12.0;
      this.updateDayNightAndWeather(0);
      this.showcaseIdleTime += dt;

      if (this.showcaseIntroActive) {
        this.showcaseIntroElapsed += dt;
        this.showcaseIntroTimer = Math.max(0, this.showcaseIntroDuration - this.showcaseIntroElapsed);
        if (this.showcaseIntroElapsed >= this.showcaseIntroDuration) {
          this.showcaseIntroActive = false;
        }
      }

      if (this.showcaseCameraFocus === 'confirm_squad') {
        this.confirmSquadElapsed += dt;
      } else if (!this.showcaseIntroActive) {
        if (this.showcaseAutoSpinPaused > 0) {
          this.showcaseAutoSpinPaused = Math.max(0, this.showcaseAutoSpinPaused - dt);
        } else if (!this.draggingLook && this.showcaseCameraFocus !== 'closeup') {
          this.showcaseAngle += dt * 0.22;
        }
      }

      this.animateShowcaseCharacter(dt);

      let targetFov = 44;
      if (this.showcaseCameraFocus === 'confirm_squad') {
        // Dramatic sweeping 11-survivor confirmation lineup camera!
        const sweep = Math.sin(Math.min(1, this.confirmSquadElapsed / 4.2) * Math.PI * 0.5);
        const angle = THREE.MathUtils.lerp(-0.42, 0.24, sweep);
        const radius = THREE.MathUtils.lerp(7.8, 6.2, sweep);
        this.showcaseTargetPos.set(
          -55 + Math.sin(angle) * radius,
          2.05 - sweep * 0.35,
          65 + Math.cos(angle) * radius - 0.6
        );
        this.showcaseTargetLook.set(-55, 1.18, 63.8);
        targetFov = 46;
      } else if (this.showcaseIntroActive) {
        // 12-second AAA cinematic camera choreography synced with scene & spoken dialogue
        const progress01 = Math.min(1, this.showcaseIntroElapsed / Math.max(1, this.showcaseIntroDuration));
        targetFov = computeIntroCinematicCamera(
          this.selectedCharId,
          progress01,
          this.showcaseTargetPos,
          this.showcaseTargetLook
        );
      } else {
        // Post-intro interactive 360° full-body / close-up / confirm framing (full boots-to-head visibility)
        let targetCamX = -54.92;
        let targetCamY = 1.32;
        let targetCamZ = 70.15;
        let lookX = -54.96;
        let lookY = 1.06;
        let lookZ = 65.0;
        targetFov = 46;

        if (this.showcaseCameraFocus === 'closeup') {
          targetCamX = -54.94;
          targetCamY = 1.56;
          targetCamZ = 67.25;
          lookX = -54.96;
          lookY = 1.46;
          lookZ = 65.0;
          targetFov = 38;
        } else if (this.showcaseCameraFocus === 'confirm') {
          targetCamX = -54.92;
          targetCamY = 1.34;
          targetCamZ = 69.3;
          lookX = -54.95;
          lookY = 1.08;
          lookZ = 65.0;
        }
        this.showcaseTargetPos.set(targetCamX, targetCamY, targetCamZ);
        this.showcaseTargetLook.set(lookX, lookY, lookZ);
      }

      const dampK = this.showcaseIntroActive ? 3.8 : 5.5;
      this.showcaseCamPos.x = THREE.MathUtils.damp(this.showcaseCamPos.x, this.showcaseTargetPos.x, dampK, dt);
      this.showcaseCamPos.y = THREE.MathUtils.damp(this.showcaseCamPos.y, this.showcaseTargetPos.y, dampK, dt);
      this.showcaseCamPos.z = THREE.MathUtils.damp(this.showcaseCamPos.z, this.showcaseTargetPos.z, dampK, dt);
      this.showcaseCamLook.x = THREE.MathUtils.damp(this.showcaseCamLook.x, this.showcaseTargetLook.x, dampK, dt);
      this.showcaseCamLook.y = THREE.MathUtils.damp(this.showcaseCamLook.y, this.showcaseTargetLook.y, dampK, dt);
      this.showcaseCamLook.z = THREE.MathUtils.damp(this.showcaseCamLook.z, this.showcaseTargetLook.z, dampK, dt);

      this.camera.position.copy(this.showcaseCamPos);
      this.camera.lookAt(this.showcaseCamLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.mode === 'story_intro') {
      this.updateDayNightAndWeather(0);
    } else {
      this.updateDayNightAndWeather(dt);
      this.updatePlaying(dt);
      this.hudEmitTimer -= dt;
      if (this.hudEmitTimer <= 0) {
        this.hudEmitTimer = 0.15;
        this.emitHudSnapshot();
      }
    }

    this.objectiveBeacon.visible = this.mode === 'playing';
    this.objectiveBeacon.rotation.y += dt * 0.8;

    // 30Hz Paced Shadow Map Updates across all modes: halves GPU shadow cost cleanly!
    if (this.renderer.shadowMap.enabled && this.renderFrameCounter % 2 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);

    // Measure actual CPU/WebGL submission work time for one-time thermal safety step-down (never oscillates)
    if (!this.isSoftwareGl && !isIdleMenu && !this.thermalStepDownDone) {
      const workMs = performance.now() - nowMs;
      this.avgWorkMs = this.avgWorkMs * 0.94 + Math.min(50, workMs) * 0.06;
      this.drsSampleFrames++;
      if (this.drsSampleFrames >= 120) {
        this.drsSampleFrames = 0;
        if (this.avgWorkMs > 19.0) {
          this.thermalStepDownDone = true;
          this.renderer.setPixelRatio(Math.max(0.78, this.baseTargetPixelRatio * 0.82));
        }
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private applyGraphicsQuality(q: GameSettings['graphics']) {
    if (this.isSoftwareGl) {
      this.baseTargetPixelRatio = 1;
      this.thermalStepDownDone = true;
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.camera.far = 300;
      this.camera.updateProjectionMatrix();
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.baseTargetPixelRatio = Math.min(dpr, this.isMobileDevice ? 0.88 : 1.0);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.camera.far = 250;
    } else if (q === 'medium' || this.isMobileDevice) {
      this.baseTargetPixelRatio = Math.min(dpr, this.isMobileDevice ? (q === 'high' ? 1.08 : 0.95) : 1.18);
      const enableShadows = !this.isMobileDevice;
      this.renderer.shadowMap.enabled = enableShadows;
      this.sunLight.castShadow = enableShadows;
      this.camera.far = this.isMobileDevice ? 275 : 320;
    } else {
      this.baseTargetPixelRatio = Math.min(dpr, 1.38);
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.camera.far = 400;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.thermalStepDownDone = false;
    this.avgWorkMs = 8.0;
    this.drsSampleFrames = 0;
    this.renderer.setPixelRatio(this.baseTargetPixelRatio);
  }

  private clearActiveInputs() {
    this.keys.clear();
    this.mouseDown = false;
    this.draggingLook = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprinting = false;
    this.vehicleControlInput = {
      throttle: 0,
      brake: 0,
      reverse: 0,
      steer: 0,
      handbrake: false,
      fireTurret: false,
    };
    this.vehicleThrottleSmooth = 0;
    this.vehicleBrakeSmooth = 0;
  }

  private onWindowBlur = () => {
    this.clearActiveInputs();
  };

  private onVisibilityChange = () => {
    this.tabHidden = document.hidden;
    if (this.tabHidden) {
      this.clearActiveInputs();
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    } else if (!this.disposed) {
      this.clock.getDelta();
      this.lastFrameTimeMs = performance.now();
      this.tick();
    }
  };

  public releasePointerLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
  }

  // --- Event Listeners ---
  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.repeat) return;
    this.keys.add(e.code);
    if (this.mode !== 'playing') return;

    const kb = this.settings.keyBindings;
    if (e.code === kb.jump) this.triggerJump();
    else if (e.code === kb.crouch) this.toggleCrouch();
    else if (e.code === kb.interact) this.triggerInteract();
    else if (e.code === kb.reload) this.triggerReload();
    else if (e.code === kb.ability) this.triggerAbility();
    else if (e.code === kb.camera) this.toggleCameraMode();
    else if (e.code === kb.flashlight) this.toggleFlashlight();
    else if (e.code === kb.weaponWheel) this.callbacks.onToggleWeaponWheel?.();
    else if (e.code === kb.switchWeapon) this.callbacks.onCycleWeapon?.();
    else if (e.code === kb.grenade) this.throwGrenade();
    else if (e.code === 'KeyZ') this.triggerDodgeRoll();
    else if (e.code === 'KeyH' && this.activeVehicle) this.honkHorn();
    else if (e.code === 'Digit1') this.callbacks.onSelectWeaponSlot?.(0);
    else if (e.code === 'Digit2') this.callbacks.onSelectWeaponSlot?.(1);
    else if (e.code === 'Digit3') this.callbacks.onSelectWeaponSlot?.(2);
    else if (e.code === 'Digit4') this.callbacks.onSelectWeaponSlot?.(3);
    else if (e.code === 'Digit5') this.callbacks.onSelectWeaponSlot?.(4);
    else if (e.code === 'Digit6') this.callbacks.onSelectWeaponSlot?.(5);
    else if (e.code === 'F1') { e.preventDefault(); this.setCrewCommand('follow'); }
    else if (e.code === 'F2') { e.preventDefault(); this.setCrewCommand('stay'); }
    else if (e.code === 'F3') { e.preventDefault(); this.setCrewCommand('search'); }
    else if (e.code === 'F4') { e.preventDefault(); this.setCrewCommand('shelter'); }
    else if (e.code === 'F5') { e.preventDefault(); this.setCrewCommand('protect'); }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.mode === 'character_select') {
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      return;
    }
    if (this.mode !== 'playing') return;
    gameAudio.unlock();

    if (e.button === 2) {
      if (!this.activeVehicle) this.isAiming = true;
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 0) {
      if (!this.pointerLocked && !this.settings.mobileControls) {
        this.renderer.domElement.requestPointerLock?.();
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.mouseDown = true;
      this.semiAutoFired = false;
      this.tryFireWeapon();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseDown = false;
      this.semiAutoFired = false;
    }
    if (e.button === 2) {
      this.isAiming = false;
      this.draggingLook = false;
    }
    if (this.mode === 'character_select') this.draggingLook = false;
  };

  /** Unique per-character 12s cinematic intro choreography, idle animations, lip-sync & cameo motion */
  private animateShowcaseCharacter(dt: number) {
    if (!this.showcaseRig) return;
    const rig = this.showcaseRig;
    const t = this.showcaseIdleTime;
    const def = CHARACTERS.find((c) => c.id === this.selectedCharId) || CHARACTERS[0];
    const introP = this.showcaseIntroActive
      ? Math.min(1, this.showcaseIntroElapsed / Math.max(1, this.showcaseIntroDuration))
      : 1;
    const introPeak = this.showcaseIntroActive ? Math.sin(introP * Math.PI) : 0;
    const mouthLevel = gameAudio.getVoiceMouthLevel();
    const isSpeaking = gameAudio.isVoicePlaying();

    // Animate rising smoke plumes, flickering alley lamp & cameo characters in bespoke intro set
    if (this.cinematicCtx && this.cinematicCtx.propGroup.visible) {
      for (const puff of this.cinematicCtx.smokePuffs) {
        const phase = Number(puff.userData.phase || 0);
        const rise = ((t * 0.42 + phase) % 3.4);
        puff.position.y = 0.55 + rise;
        puff.position.x = Number(puff.userData.baseX || 0) + Math.sin(t * 0.8 + phase) * 0.32;
        const s = 0.75 + rise * 0.22;
        puff.scale.setScalar(s);
      }
      if (this.cinematicCtx.flickerLight) {
        const flick = Math.sin(t * 17) * Math.sin(t * 7.3) > 0.75 ? 0.55 : 1.0;
        this.cinematicCtx.flickerLight.intensity = 2.9 * flick;
      }
      for (const cameo of this.cinematicCtx.cameoRigs) {
        const cr = cameo.rig;
        cr.bodyGroup.position.y = Math.sin(t * 2.0 + 1.1) * 0.014;
        cr.headGroup.rotation.y = Math.sin(t * 0.9) * 0.16;
        if (cameo.role === 'crouched_ally') {
          cr.bodyGroup.position.y = -0.24;
          cr.leftLeg.rotation.x = -0.45;
          cr.rightLeg.rotation.x = -0.45;
          cr.leftKnee.rotation.x = 0.85;
          cr.rightKnee.rotation.x = 0.85;
        } else if (cameo.role === 'checking_sister') {
          // Swisha steps subtly into doorway around 3s in Samantha's cinematic
          const stepIn = this.showcaseIntroActive ? Math.min(1, Math.max(0, (this.showcaseIntroElapsed - 1.8) / 2.2)) : 1;
          cr.root.position.z = THREE.MathUtils.lerp(-3.1, -2.15, stepIn);
          cr.headGroup.rotation.y = -0.28;
        } else if (cameo.role === 'packing_gear') {
          cr.leftArm.rotation.x = -0.5 + Math.sin(t * 3.2) * 0.18;
          cr.rightArm.rotation.x = -0.45 - Math.sin(t * 3.2) * 0.18;
        }
      }
    }

    // Animate 10-survivor confirmation squad breathing & ready poses
    if (this.confirmSquadRigs.length > 0) {
      this.confirmSquadRigs.forEach((cr, idx) => {
        cr.bodyGroup.position.y = Math.sin(t * 2.1 + idx * 0.7) * 0.015;
        cr.headGroup.rotation.y = Math.sin(t * 0.75 + idx) * 0.14;
        cr.rightArm.rotation.x = -0.58;
        cr.rightElbow.rotation.x = -0.56;
        cr.leftArm.rotation.x = -0.45;
        cr.leftElbow.rotation.x = -0.6;
        cr.weaponMount.rotation.set(Math.PI * 0.44, 0, 0);
      });
    }

    // Default relaxed stance targets
    let bodyY = Math.sin(t * 2.1) * 0.014;
    let spineX = 0.03;
    let spineY = 0;
    let spineZ = 0;
    let headY = Math.sin(t * 0.85) * 0.12;
    let headX = Math.sin(t * 1.4) * 0.04;
    let headZ = 0;
    let lArmX = -0.18;
    let lArmZ = 0.08;
    let lElbowX = -0.32;
    let rArmX = -0.42;
    let rArmZ = -0.06;
    let rElbowX = -0.58;
    let lLegX = -0.06;
    let rLegX = 0.06;
    let lKneeX = 0.08;
    let rKneeX = 0.08;
    let extraYaw = 0;

    switch (this.selectedCharId) {
      case 'swisha':
        spineX = 0.04;
        spineY = -0.14;
        lArmX = -0.78 - introPeak * 0.25;
        lArmZ = 0.34;
        lElbowX = -0.92;
        rArmX = -0.82 - introPeak * 0.22;
        rElbowX = -0.68;
        headY = isSpeaking ? Math.sin(t * 2.2) * 0.07 : Math.sin(t * 0.7) * 0.2;
        headX = isSpeaking ? -0.03 + mouthLevel * 0.06 : introPeak * 0.1;
        break;
      case 'victor': {
        // Runs vigorously during opening 3.4s, then plants on the rooftop edge breathing hard
        const runningPhase = this.showcaseIntroActive && this.showcaseIntroElapsed < 3.5;
        if (runningPhase) {
          const runT = t * 11.5;
          bodyY = Math.abs(Math.sin(runT)) * 0.085;
          spineX = 0.22;
          lLegX = Math.sin(runT) * 0.78;
          rLegX = -Math.sin(runT) * 0.78;
          lKneeX = Math.max(0.1, -Math.cos(runT) * 0.95);
          rKneeX = Math.max(0.1, Math.cos(runT) * 0.95);
          lArmX = -Math.sin(runT) * 0.85 - 0.35;
          rArmX = Math.sin(runT) * 0.65 - 0.5;
          lElbowX = -1.25;
          rElbowX = -1.0;
        } else {
          bodyY = Math.abs(Math.sin(t * 4.2)) * 0.025;
          spineX = 0.1;
          lLegX = -0.15;
          rLegX = 0.15;
          lKneeX = 0.22;
          rKneeX = 0.2;
          lArmX = -0.52;
          lElbowX = -0.92;
          rArmX = -0.68;
          rElbowX = -0.72;
          headY = isSpeaking ? Math.sin(t * 2.6) * 0.09 : Math.sin(t * 1.9) * 0.24;
        }
        break;
      }
      case 'vincent':
        // Examines research console & city map during early beat, then turns calmly to speak
        if (this.showcaseIntroActive && this.showcaseIntroElapsed < 3.6) {
          extraYaw = -0.45;
          spineX = 0.14;
          lArmX = -1.05;
          lElbowX = -0.95;
          headX = 0.22;
        } else {
          lArmX = -0.95;
          lArmZ = 0.32;
          lElbowX = -1.12;
          rArmX = -0.48;
          rElbowX = -0.52;
          headX = isSpeaking ? 0.02 : 0.12;
          headY = isSpeaking ? Math.sin(t * 1.8) * 0.07 : 0.18 + Math.sin(t * 0.9) * 0.08;
        }
        break;
      case 'maryjane': {
        const walkingPhase = this.showcaseIntroActive && this.showcaseIntroElapsed < 3.4;
        if (walkingPhase) {
          const wT = t * 5.6;
          bodyY = Math.abs(Math.sin(wT)) * 0.032;
          lLegX = Math.sin(wT) * 0.42;
          rLegX = -Math.sin(wT) * 0.42;
          lKneeX = Math.max(0.05, -Math.cos(wT) * 0.45);
          rKneeX = Math.max(0.05, Math.cos(wT) * 0.45);
          lArmX = -Math.sin(wT) * 0.35 - 0.15;
        } else {
          spineZ = Math.sin(t * 1.5) * 0.05;
          spineY = Math.sin(t * 1.1) * 0.1;
          lArmX = -0.25 - (isSpeaking ? 0.35 : 0);
          lArmZ = 0.14;
          lElbowX = -0.45 - (isSpeaking ? 0.4 : 0);
          rArmX = -0.45;
          rElbowX = -0.55;
          headY = isSpeaking ? Math.sin(t * 2.0) * 0.08 : Math.sin(t * 1.3) * 0.18;
        }
        break;
      }
      case 'shiesty': {
        const prowlPhase = this.showcaseIntroActive && this.showcaseIntroElapsed < 3.6;
        if (prowlPhase) {
          const wT = t * 4.8;
          lLegX = Math.sin(wT) * 0.35;
          rLegX = -Math.sin(wT) * 0.35;
          headY = Math.sin(t * 2.4) * 0.48;
          spineY = -0.18;
        } else {
          bodyY = Math.sin(t * 2.6) * 0.016;
          spineY = -0.2 + Math.sin(t * 1.3) * 0.06;
          spineZ = -0.04;
          headZ = 0.07;
          headX = -0.05;
          lArmX = -0.32 + Math.sin(t * 2.4) * 0.08;
          lElbowX = -0.58;
          rArmX = -0.62;
          rElbowX = -0.55;
        }
        break;
      }
      case 'patrice':
        spineX = 0.06;
        lLegX = -0.14;
        rLegX = 0.14;
        lKneeX = 0.16;
        rKneeX = 0.16;
        lArmX = -0.44 - introPeak * 0.42;
        lArmZ = 0.22 + introPeak * 0.14;
        lElbowX = -0.82 - introPeak * 0.24;
        rArmX = -0.72 - introPeak * 0.35;
        rArmZ = -0.16;
        rElbowX = -0.62;
        headX = -0.04;
        break;
      case 'pranyx':
        bodyY = Math.sin(t * 1.1) * 0.006;
        spineY = -0.24;
        lArmX = -0.95 - introPeak * 0.22;
        lArmZ = 0.35;
        lElbowX = -0.88;
        rArmX = -1.06 - introPeak * 0.24;
        rElbowX = -0.34;
        headY = isSpeaking ? 0.12 : 0.22;
        headZ = 0.06 * introPeak;
        break;
      case 'mk':
        // Sits relaxed on the supply crate during first 6.5s cracking his joke, then stands up
        if (this.showcaseIntroActive && this.showcaseIntroElapsed < 6.8) {
          bodyY = -0.34;
          lLegX = -1.25;
          rLegX = -1.18;
          lKneeX = 1.28;
          rKneeX = 1.22;
          spineX = -0.08;
          spineZ = Math.sin(t * 2.0) * 0.07;
          lArmX = -0.55 - (isSpeaking ? Math.sin(t * 5.2) * 0.32 : 0);
          lArmZ = 0.28;
          lElbowX = -0.95;
          rArmX = -0.38;
          rElbowX = -0.62;
          headZ = Math.sin(t * 2.1) * 0.11;
          headY = Math.cos(t * 1.4) * 0.18;
        } else {
          spineZ = Math.sin(t * 1.85) * 0.08;
          bodyY = Math.sin(t * 2.5) * 0.018;
          lArmX = -0.38;
          lElbowX = -0.65;
          rArmX = -0.4 + Math.sin(t * 1.85) * 0.12;
          rElbowX = -0.52;
          headZ = Math.sin(t * 1.85) * 0.1;
          headY = Math.cos(t * 1.2) * 0.18;
        }
        break;
      case 'lewis':
        if (this.showcaseIntroActive && this.showcaseIntroElapsed < 3.6) {
          extraYaw = 0.35;
          lArmX = -0.88;
          lElbowX = -1.12;
          headX = 0.18;
        } else {
          spineX = -0.02;
          lArmX = -0.55 - (isSpeaking ? 0.22 : 0);
          lArmZ = 0.26;
          lElbowX = -1.04;
          rArmX = -0.38;
          rElbowX = -0.62;
          headY = isSpeaking ? Math.sin(t * 1.6) * 0.07 : Math.sin(t * 0.65) * 0.14;
          headX = -0.04;
        }
        break;
      case 'abigail':
        // Notices Swisha in the distance (2.0..4.2s), then turns coldly away to deliver her line
        if (this.showcaseIntroActive && this.showcaseIntroElapsed < 4.1) {
          const glance = Math.sin(Math.min(1, Math.max(0, (this.showcaseIntroElapsed - 1.2) / 2.8)) * Math.PI);
          extraYaw = glance * 0.72;
          headY = glance * 0.65;
          spineY = 0.14;
        } else {
          extraYaw = -0.12;
          spineY = 0.16;
          spineZ = -0.05;
          lArmX = -0.18;
          lArmZ = 0.36;
          lElbowX = -1.12;
          rArmX = -0.62;
          rElbowX = -0.56;
          headY = -0.14;
          headX = -0.04;
        }
        break;
      case 'samantha':
        // Tends medical table early (0..3.6s), then turns with warm resolve as Swisha watches from doorway
        if (this.showcaseIntroActive && this.showcaseIntroElapsed < 3.6) {
          extraYaw = -0.42;
          spineX = 0.16;
          lArmX = -0.95;
          lElbowX = -0.78;
          rArmX = -0.82;
          rElbowX = -0.72;
          headX = 0.2;
        } else {
          lArmX = -0.45 - (isSpeaking ? 0.28 : 0);
          lArmZ = 0.22;
          lElbowX = -0.88;
          rArmX = -0.42;
          rElbowX = -0.55;
          headY = isSpeaking ? Math.sin(t * 1.8) * 0.08 : Math.sin(t * 1.0) * 0.16;
          headX = 0.02;
        }
        break;
    }

    // Add natural conversational head micro-nods synced with spoken audio level
    if (isSpeaking && mouthLevel > 0.08) {
      headX += Math.sin(t * 7.2) * mouthLevel * 0.055;
      spineX += mouthLevel * 0.025;
    }

    const d = 7.5;
    rig.root.rotation.y = THREE.MathUtils.damp(rig.root.rotation.y, this.showcaseAngle + extraYaw, d, dt);
    rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, bodyY, d, dt);
    rig.spineGroup.rotation.x = THREE.MathUtils.damp(rig.spineGroup.rotation.x, spineX, d, dt);
    rig.spineGroup.rotation.y = THREE.MathUtils.damp(rig.spineGroup.rotation.y, spineY, d, dt);
    rig.spineGroup.rotation.z = THREE.MathUtils.damp(rig.spineGroup.rotation.z, spineZ, d, dt);
    rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, headX, d, dt);
    rig.headGroup.rotation.y = THREE.MathUtils.damp(rig.headGroup.rotation.y, headY, d, dt);
    rig.headGroup.rotation.z = THREE.MathUtils.damp(rig.headGroup.rotation.z, headZ, d, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, lArmX, d, dt);
    rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, lArmZ, d, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, lElbowX, d, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, rArmX, d, dt);
    rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, rArmZ, d, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, rElbowX, d, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, lLegX, d, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, rLegX, d, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, d, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, d, dt);
    rig.weaponMount.rotation.set(Math.PI * 0.44, 0, 0);

    // Drive real-time 3D mouth lip-sync & character facial expressions!
    applyFacialExpressionAndLipSync(rig, def.cinematic.expression, mouthLevel, t);
  }

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode === 'character_select' && this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.showcaseAngle += dx * 0.011;
      this.showcaseAutoSpinPaused = 5.0;
      return;
    }
    if (this.mode !== 'playing') return;
    const aimMult = this.isAiming ? this.settings.aimSensitivity : 1.0;
    const sens = 0.0024 * this.settings.sensitivity * aimMult;
    if (this.pointerLocked) {
      const dYaw = e.movementX * sens;
      const dPitch = e.movementY * sens;
      this.camYaw -= dYaw;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dPitch, -0.55, 1.12);
      this.aimSwayYaw = THREE.MathUtils.clamp(this.aimSwayYaw + dYaw * 1.2, -0.24, 0.24);
      this.aimSwayPitch = THREE.MathUtils.clamp(this.aimSwayPitch + dPitch * 1.2, -0.22, 0.22);
    } else if (this.draggingLook || this.mouseDown) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const dYaw = dx * sens * 1.45;
      const dPitch = dy * sens * 1.45;
      this.camYaw -= dYaw;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dPitch, -0.55, 1.12);
      this.aimSwayYaw = THREE.MathUtils.clamp(this.aimSwayYaw + dYaw * 1.2, -0.24, 0.24);
      this.aimSwayPitch = THREE.MathUtils.clamp(this.aimSwayPitch + dPitch * 1.2, -0.22, 0.22);
      if (this.mouseDown) this.aimHoldTimer = Math.max(this.aimHoldTimer, 0.5);
    }
  };

  private onTouchStart = (e: TouchEvent) => {
    if (this.mode === 'character_select' && e.touches.length === 1) {
      this.draggingLook = true;
      this.lastPointerX = e.touches[0].clientX;
      this.showcaseAutoSpinPaused = 5.0;
    } else if (this.mode === 'playing' && !this.settings.mobileControls && this.canvasTouchId === null && e.changedTouches.length > 0) {
      const touch = e.changedTouches[0];
      this.canvasTouchId = touch.identifier;
      this.lastPointerX = touch.clientX;
      this.lastPointerY = touch.clientY;
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.mode === 'character_select' && this.draggingLook && e.touches.length === 1) {
      const dx = e.touches[0].clientX - this.lastPointerX;
      this.lastPointerX = e.touches[0].clientX;
      this.showcaseAngle += dx * 0.012;
      this.showcaseAutoSpinPaused = 5.0;
    } else if (this.mode === 'playing' && !this.settings.mobileControls && this.canvasTouchId !== null) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.canvasTouchId) {
          const dx = t.clientX - this.lastPointerX;
          const dy = t.clientY - this.lastPointerY;
          this.lastPointerX = t.clientX;
          this.lastPointerY = t.clientY;
          this.applyTouchLookDelta(dx, dy);
          break;
        }
      }
    }
  };

  private onTouchEnd = (e: TouchEvent) => {
    if (this.mode === 'character_select') {
      this.draggingLook = false;
    }
    if (this.canvasTouchId !== null) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.canvasTouchId) {
          this.canvasTouchId = null;
          break;
        }
      }
    }
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onWebGLContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private onWebGLContextRestored = () => {
    if (this.disposed) return;
    this.clock.start();
    this.tick();
  };

  private attachEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('touchstart', this.onTouchStart, { passive: true });
    window.addEventListener('touchmove', this.onTouchMove, { passive: true });
    window.addEventListener('touchend', this.onTouchEnd);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    gameAudio.updateVehicleEngine(false, 0);
    gameAudio.stopOpeningIntroScore();
    gameAudio.stopMainMenuNightScore();
    gameAudio.stopGameplayMusic();
    gameAudio.stopGameplayWeatherAudio();
    gameAudio.stopCinematicAmbience();
    gameAudio.stopCharacterVoicePreview();
    this.openingIntroDirector?.dispose();

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    dom.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    this.clearTransientCombatVfx();
    this.customPlayerGlb?.dispose();
    this.textures.dispose();
    this.bulletSlugGeo.dispose();
    this.bulletTracerGeo.dispose();
    this.buckshotGeo.dispose();
    this.bulletCopperMat.dispose();
    this.bulletTracerMat.dispose();
    this.buckshotLeadMat.dispose();
    this.shellCasingGeo.dispose();
    this.shellBrassMat.dispose();
    this.shotgunHullMat.dispose();
    this.smokePuffGeo.dispose();
    this.smokeTierMats.forEach((m) => m.dispose());
    this.impactParticleGeo.dispose();
    [
      ...this.sparkAmberMats,
      ...this.sparkStoneMats,
      ...this.sparkCritMats,
      ...this.fleshRedMats,
      ...this.fleshDarkMats,
    ].forEach((m) => m.dispose());
    this.debrisCharMat.dispose();
    this.debrisEmberMat.dispose();
    this.scorchMarkMat.dispose();
    this.adsLaserBeam.geometry.dispose();
    this.adsLaserDot.geometry.dispose();
    this.adsLaserMat.dispose();
    this.grenadeBodyGeo.dispose();
    this.grenadeCollarGeo.dispose();
    this.grenadeLeverGeo.dispose();
    this.grenadeBodyMat.dispose();
    this.grenadeCollarMat.dispose();
    this.grenadeLeverMat.dispose();
    this.explosionSphereGeo.dispose();
    this.shockwaveGeo.dispose();
    this.scorchMarkGeo.dispose();
    this.renderer.dispose();
  }
}
