export type ScreenMode =
  | 'opening_intro'
  | 'menu'
  | 'character_select'
  | 'story_intro'
  | 'playing';

export type OpeningIntroSceneId =
  | 'title_reveal'
  | 'city_falls'
  | 'the_survivors'
  | 'zombie_attack'
  | 'swisha_command'
  | 'the_escape'
  | 'finale';

export interface OpeningIntroSnapshot {
  elapsed: number;
  duration: number;
  sceneId: OpeningIntroSceneId;
  sceneTitle: string;
  sceneSubtitle: string;
  fadeBlack: number; // 0 = clear, 1 = full black
  titleOpacity: number; // 0..1 for THE APOCALYPSE
  finaleOpacity: number; // 0..1 for THE FIGHT FOR SURVIVAL BEGINS.
  activeLine: {
    id: string;
    speakerId: string;
    speakerName: string;
    text: string;
    voiceLabel: string;
    voiceOrigin: 'synthesized' | 'custom_human';
  } | null;
  gateSlammed: boolean;
  finished: boolean;
}

export type CrewCommand =
  | 'follow'
  | 'stay'
  | 'search'
  | 'shelter'
  | 'protect';

export type CameraMode = 'third_person' | 'first_person';

export type VehicleCameraMode = 'exterior' | 'interior';

export type DrivingControlMode = 'pad' | 'tilt' | 'wheel';

export type WeatherType = 'clear' | 'fog' | 'rain';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type LanguageCode = 'en' | 'es' | 'fr' | 'pt';

export type ZombieArchetype =
  | 'normal'
  | 'fast'
  | 'strong'
  | 'armoured'
  | 'special'
  | 'bloater'
  | 'boss';

export type VehicleType =
  | 'raptor'
  | 'suv'
  | 'muscle'
  | 'police'
  | 'sedan'
  | 'pickup'
  | 'van'
  | 'offroad'
  | 'emergency';

export type ItemCategory =
  | 'food'
  | 'medicine'
  | 'equipment'
  | 'clothing'
  | 'crafting'
  | 'vehicle'
  | 'quest';

export type EquipmentSlotType = 'ranged' | 'melee';

export type WeaponCategory =
  | 'sidearm'
  | 'smg'
  | 'assault'
  | 'shotgun'
  | 'marksman'
  | 'melee';

export type WeaponCosmeticId =
  | 'matte_black'
  | 'olive_drab'
  | 'desert_tan'
  | 'crimson_ops'
  | 'arctic_steel'
  | 'gold_carbon';

export type MobileControlId =
  | 'joystick'
  | 'fire'
  | 'aim'
  | 'reload'
  | 'jump'
  | 'crouch'
  | 'sprint'
  | 'interact'
  | 'switchWeapon'
  | 'weaponWheel'
  | 'grenade'
  | 'inventory';

export interface MobileButtonLayoutItem {
  /** Normalized horizontal anchor 0..100 (% of viewport width) */
  x: number;
  /** Normalized vertical anchor 0..100 (% of viewport height) */
  y: number;
  /** Scale multiplier 0.7..1.4 */
  scale: number;
}

export type MobileControlLayout = Record<MobileControlId, MobileButtonLayoutItem>;

export interface KeyBindings {
  forward: string;
  backward: string;
  left: string;
  right: string;
  sprint: string;
  jump: string;
  crouch: string;
  interact: string;
  reload: string;
  ability: string;
  camera: string;
  flashlight: string;
  weaponWheel: string;
  switchWeapon: string;
  grenade: string;
  handbrake: string;
}

export interface VehicleControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  reverse: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  fireTurret?: boolean;
}

export type HairStyleId =
  | 'short_fade'
  | 'locs'
  | 'ponytail'
  | 'afro'
  | 'slick'
  | 'braids'
  | 'bun'
  | 'buzz'
  | 'wavy'
  | 'bob'
  | 'spiky'
  | 'bold';

export type AccessoryId =
  | 'none'
  | 'sunglasses'
  | 'headband'
  | 'cap'
  | 'scarf'
  | 'visor';

export interface CharacterCustomization {
  outfitIndex: number;
  hairIndex: number;
  accessoryIndex: number;
}

export interface CharacterRelationship {
  targetId: string;
  targetName: string;
  relation: string;
  note: string;
}

export type CharacterMusicMood =
  | 'heroic_swisha'
  | 'runner_victor'
  | 'mysterious_vincent'
  | 'adventure_maryjane'
  | 'urban_shiesty'
  | 'defender_patrice'
  | 'rooftop_pranyx'
  | 'comedic_mk'
  | 'warehouse_lewis'
  | 'tense_abigail'
  | 'hopeful_samantha';

export type FacialExpression =
  | 'determined'
  | 'energetic'
  | 'focused'
  | 'warm'
  | 'guarded'
  | 'fierce'
  | 'amused'
  | 'thoughtful'
  | 'tense'
  | 'hopeful';

export type VoiceSourceType =
  | 'custom_recording'
  | 'permanent_synthesized'
  | 'audio_cue_fallback';

export interface CharacterVoiceProfile {
  pitch: number;
  rate: number;
  toneLabel: string;
  actorDirection: string;
  placeholderVoiceName: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  introQuote: string;
}

export interface CharacterCinematicConfig {
  durationSec: number;
  dialogueStartSec: number;
  locationLabel: string;
  sceneSummary: string;
  musicMood: CharacterMusicMood;
  expression: FacialExpression;
  ambientCues: ('wind' | 'helicopter' | 'zombie' | 'footsteps' | 'door' | 'thunder' | 'rain')[];
  subtitleBeats: { startRatio: number; text: string }[];
}

export type CharacterBuildType =
  | 'muscular'
  | 'heavy_muscular'
  | 'lean'
  | 'average'
  | 'athletic'
  | 'athletic_female'
  | 'curvy_female'
  | 'slim_female'
  | 'youthful_female'
  | 'overweight'
  | 'mature_overweight'
  | 'heavy'
  | 'slim';

export type FaceShapeId =
  | 'square'
  | 'angular'
  | 'oval'
  | 'heart'
  | 'broad'
  | 'round'
  | 'round_square'
  | 'diamond'
  | 'youthful';

export type SignatureOutfitDetail =
  | 'leader_jacket'
  | 'runner_track'
  | 'strategist_parka'
  | 'moto_cropped'
  | 'street_hoodie'
  | 'defender_vest'
  | 'marksman_coat'
  | 'flannel_casual'
  | 'business_suit'
  | 'trench_collar'
  | 'medic_hoodie';

export interface CharacterAppearanceProfile {
  faceShape: FaceShapeId;
  facialHair: 'none' | 'stubble' | 'beard' | 'mature_stubble';
  ageLines?: boolean;
  glasses?: boolean;
  signatureOutfitDetail: SignatureOutfitDetail;
}

export interface CharacterDefinition {
  id: string;
  name: string;
  title: string;
  role: string;
  age?: string;
  personality: string[];
  gender: 'male' | 'female';
  build: CharacterBuildType;
  heightScale: number;
  skinColor: string;
  hairColor: string;
  defaultHair: HairStyleId;
  defaultAccessory: AccessoryId;
  appearanceProfile: CharacterAppearanceProfile;
  signatureWeapon: WeaponCategory;
  outfitPresets: {
    name: string;
    torso: string;
    accent: string;
    pants: string;
    boots: string;
  }[];
  bio: string;
  storyBackground: string;
  strengths: string[];
  weakness: string;
  abilityName: string;
  abilityDesc: string;
  relationships: CharacterRelationship[];
  voiceProfile: CharacterVoiceProfile;
  cinematic: CharacterCinematicConfig;
  stats: {
    health: number;
    stamina: number;
    speed: number;
    combat: number;
    tech: number;
    scavenging: number;
  };
  dialogue: {
    greeting: string;
    combat: string;
    loot: string;
    infected: string;
    shelter: string;
    night: string;
  };
}

export interface EquipmentDef {
  id: string;
  name: string;
  shortName: string;
  category: WeaponCategory;
  slot: EquipmentSlotType;
  caliberLabel: string;
  description: string;
  damage: number;
  range: number;
  fireRate: number; // shots/swings per second
  magSize: number;
  reloadTime: number;
  recoilKick: number;
  spreadHip: number;
  spreadAds: number;
  pellets?: number;
  automatic: boolean;
  projectileColor: string;
  upgradeCost: number;
  cost: number;
}

export interface WeaponCosmeticDef {
  id: WeaponCosmeticId;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  metalness: number;
  roughness: number;
  cost: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  weight: number;
  value: number;
  healAmount?: number;
  foodAmount?: number;
  waterAmount?: number;
  infectionSlow?: number; // seconds added / stabilized
  curesInfection?: boolean;
  fuelAmount?: number;
  repairAmount?: number;
}

export interface InventoryEntry {
  itemId: string;
  quantity: number;
}

export interface ShelterUpgradeDef {
  id: string;
  name: string;
  description: string;
  maxLevel: number;
  baseCostMaterials: number;
  baseCostMoney: number;
  benefit: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  district: 'residential' | 'commercial' | 'medical' | 'special';
  kind:
    | 'house'
    | 'apartment'
    | 'garage'
    | 'shop'
    | 'mall'
    | 'supermarket'
    | 'restaurant'
    | 'fuel_station'
    | 'office'
    | 'dealership'
    | 'clinic'
    | 'pharmacy'
    | 'emergency'
    | 'hospital'
    | 'police'
    | 'military'
    | 'industrial'
    | 'tunnel'
    | 'lab'
    | 'shelter'
    | 'warehouse'
    | 'train_station';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  accentColor: string;
  enterable: boolean;
  hasElevator?: boolean;
  creepyInterior?: boolean;
  lootPool: string[];
}

export interface MissionChoice {
  id: string;
  label: string;
  consequence: string;
  rewardMoney: number;
}

export interface MissionDef {
  id: number;
  title: string;
  subtitle: string;
  objective: string;
  targetLandmarkId: string;
  objectiveType: 'reach' | 'loot' | 'kill' | 'shelter_build' | 'drive' | 'cure' | 'choice';
  requiredCount: number;
  rewardMoney: number;
  dialogueSpeakerId: string;
  introLine: string;
  completeLine: string;
  choices?: MissionChoice[];
}

export interface SupplyMissionDef {
  id: string;
  title: string;
  category: 'food' | 'medicine' | 'water' | 'fuel' | 'materials' | 'cargo';
  objective: string;
  targetLandmarkId: string;
  targetItemIds: string[];
  requiredCount: number;
  rewardMoney: number;
  bonusItemId?: string;
  bonusItemQty?: number;
  speakerId: string;
  briefing: string;
}

export interface CrewMemberStatus {
  id: string;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  infected: boolean;
  infectionTimer: number;
  command: CrewCommand;
  statusText: string;
  distance: number;
  alive: boolean;
}

export interface VehicleHudState {
  id: string;
  type: VehicleType;
  name: string;
  speedKmh: number;
  fuel: number;
  maxFuel: number;
  durability: number;
  maxDurability: number;
  gear: 'P' | 'N' | 'D' | 'R';
  steeringAngle: number; // -1..1
  handbrake: boolean;
  cameraMode: VehicleCameraMode;
  passengers: string[];
  isDriver: boolean;
  driverName: string | null;
  seatIndex: number; // 0 = driver, 1+ = passenger
  maxSeats: number;
  occupants: MultiplayerVehicleOccupant[];
  hasMountedGun?: boolean;
}

export type CompassDirection = 'north' | 'east' | 'south' | 'west';

export type ShelterDefencePhase =
  | 'calm'
  | 'warning'
  | 'cinematic_warning'
  | 'under_attack'
  | 'assessment';

export interface ShelterAreaHealth {
  gateHp: number;
  gateMaxHp: number;
  wallsHp: number;
  wallsMaxHp: number;
  medicalHp: number;
  medicalMaxHp: number;
  storageHp: number;
  storageMaxHp: number;
  breachedDirections: CompassDirection[];
}

export interface ShelterAttackSummary {
  waveNumber: number;
  kills: number;
  bossesDefeated: number;
  damageTakenPct: number;
  breached: boolean;
  rewardMoney: number;
  rewardScrap: number;
  crewNote: string;
}

export interface ShelterDefenceHudState {
  phase: ShelterDefencePhase;
  waveNumber: number;
  zombiesRemaining: number;
  zombiesTotal: number;
  bossActive: boolean;
  approachDirections: CompassDirection[];
  nextAttackSeconds: number;
  warningSecondsLeft: number;
  areas: ShelterAreaHealth;
  lastSummary: ShelterAttackSummary | null;
}

export interface NearbyPrompt {
  kind:
    | 'loot'
    | 'airdrop'
    | 'vehicle'
    | 'shelter'
    | 'shelter_repair'
    | 'hospital_lab'
    | 'crew_cure'
    | 'door'
    | 'elevator'
    | 'water_station';
  id: string;
  label: string;
  sublabel?: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind:
    | 'player'
    | 'crew'
    | 'zombie'
    | 'boss'
    | 'vehicle'
    | 'shelter'
    | 'objective'
    | 'airdrop'
    | 'remote'
    | 'turned_player';
  label?: string;
}

export interface EngineHudSnapshot {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  hunger: number;
  thirst: number;
  infected: boolean;
  infectionTimer: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number; // 0..1
  weaponSwitching: boolean;
  isAiming: boolean;
  isCrouching: boolean;
  abilityCooldown: number;
  dodgeCooldown: number;
  isDodging: boolean;
  hitMarkerSeq: number;
  hitMarkerCrit: boolean;
  comboCount: number;
  comboTimer: number;
  airdropActive: boolean;
  timeOfDay: number; // 0..24
  dayCount: number;
  weather: WeatherType;
  districtName: string;
  playerX: number;
  playerZ: number;
  playerRotY: number;
  kills: number;
  zombiesAlive: number;
  inVehicle: VehicleHudState | null;
  nearbyPrompt: NearbyPrompt | null;
  crew: CrewMemberStatus[];
  blips: MinimapBlip[];
  objectiveDistance: number | null;
  shelterDefence: ShelterDefenceHudState;
  nearbyBoss: { name: string; hp: number; maxHp: number } | null;
  hordeEscape: {
    active: boolean;
    remaining: number;
    total: number;
    nearestDist: number;
    escapeGoalDist: number;
    inCarTogether: boolean;
  } | null;
  biteBloodAlpha: number;
  playerTurned: boolean;
  turnedTeammates: {
    id: string;
    username: string;
    hp: number;
    maxHp: number;
    distance: number;
  }[];
}

export interface GameSettings {
  graphics: GraphicsQuality;
  sfxVolume: number;
  musicVolume: number;
  dialogueVolume: number;
  sensitivity: number;
  aimSensitivity: number;
  tiltSensitivity: number;
  cameraMode: CameraMode;
  vehicleCameraMode: VehicleCameraMode;
  drivingControlMode: DrivingControlMode;
  mobileControls: boolean;
  mobileLayout: MobileControlLayout;
  keyBindings: KeyBindings;
  language: LanguageCode;
  subtitlesEnabled: boolean;
  voiceEnabled: boolean;
  pushToTalk: boolean;
  voiceChannel: 'proximity' | 'team';
  weatherMode: 'dynamic' | 'clear' | 'fog' | 'rain' | 'storm';
  timeOfDayMode: 'dynamic' | 'morning' | 'noon' | 'sunset';
  cleanScreenMode: boolean;
}

export interface RemotePlayerState {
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
  turned?: boolean;
  turnedHp?: number;
  turnedMaxHp?: number;
  inVehicleId: string | null;
  seatIndex?: number;
  speaking: boolean;
  customization: CharacterCustomization;
}

export interface MultiplayerVehicleOccupant {
  playerId: string;
  username: string;
  characterId: string;
  seatIndex: number; // 0 = Driver, 1..4 = Passenger
}

export interface MultiplayerVehicleState {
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
  occupants: MultiplayerVehicleOccupant[];
}

export interface PackedHordeEvent {
  id: string;
  centerX: number;
  centerZ: number;
  count: number;
  triggeredBy: string;
  seed: number;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  username: string;
  characterId: string;
  text: string;
  timestamp: number;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  playerCount: number;
  maxPlayers: number;
  createdAt: number;
}

export interface SavedGameState {
  characterId: string;
  customizations: Record<string, CharacterCustomization>;
  money: number;
  backpackCapacity: number;
  inventory: InventoryEntry[];
  ownedEquipment: string[];
  equippedWeaponId: string;
  weaponLevels: Record<string, number>;
  weaponCosmetics: Record<string, WeaponCosmeticId>;
  unlockedWeaponCosmetics: WeaponCosmeticId[];
  shelterUpgrades: Record<string, number>;
  currentMissionIndex: number;
  missionProgress: number;
  storyChoices: Record<number, string>;
  kills: number;
  dayCount: number;
  unlockedOutfits: number[];
  unlockedHairs: number[];
  vehicleUpgradeLevel: number;
  hordeWavesSurvived?: number;
  eventMemory?: string[];
  activeSupplyMissionId?: string | null;
  supplyMissionProgress?: number;
  completedSupplyMissions?: Record<string, number>;
}
