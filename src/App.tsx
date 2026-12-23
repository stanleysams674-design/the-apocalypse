import { useCallback, useEffect, useRef, useState } from 'react';
import { CharacterSelect } from './components/CharacterSelect';
import { GameHUD } from './components/GameHUD';
import { HumanVoiceStudioModal } from './components/HumanVoiceStudioModal';
import { InventoryModal } from './components/InventoryModal';
import { MainMenu } from './components/MainMenu';
import { MissionModal } from './components/MissionModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { OpeningIntroOverlay } from './components/OpeningIntroOverlay';
import { SettingsModal } from './components/SettingsModal';
import { ShelterModal } from './components/ShelterModal';
import { StoryIntro } from './components/StoryIntro';
import { gameAudio } from './game/audio';
import {
  ACCESSORIES,
  CHARACTERS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_MOBILE_LAYOUT,
  EQUIPMENT,
  HAIR_STYLES,
  ITEMS,
  SHELTER_UPGRADES,
  STORY_MISSIONS,
  SUPPLY_MISSIONS,
  WEAPON_COSMETICS,
} from './game/data';
import { ApocalypseEngine } from './game/engine';
import { MultiplayerClient } from './game/multiplayer';
import {
  CharacterCustomization,
  ChatMessage,
  CrewCommand,
  EngineHudSnapshot,
  GameSettings,
  InventoryEntry,
  MissionChoice,
  MissionDef,
  OpeningIntroSnapshot,
  RemotePlayerState,
  SavedGameState,
  ScreenMode,
  VehicleControlInput,
  WeaponCosmeticId,
} from './game/types';
import {
  VoiceLineKey,
  preloadGameplayVoices,
  resolveCharacterVoiceAudio,
} from './game/voiceStorage';

const SAVE_KEY = 'the_apocalypse_save_v1';
const SETTINGS_KEY = 'the_apocalypse_settings_v1';
const INTRO_SEEN_KEY = 'the_apocalypse_intro_seen_v1';

function hasSeenOpeningIntro(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markOpeningIntroSeen() {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function buildDefaultCustomizations(): Record<string, CharacterCustomization> {
  const map: Record<string, CharacterCustomization> = {};
  for (const c of CHARACTERS) {
    map[c.id] = {
      outfitIndex: 0,
      hairIndex: Math.max(0, HAIR_STYLES.findIndex((h) => h.id === c.defaultHair)),
      accessoryIndex: Math.max(0, ACCESSORIES.findIndex((a) => a.id === c.defaultAccessory)),
    };
  }
  return map;
}

function createInitialSave(characterId = 'swisha'): SavedGameState {
  const isLewis = characterId === 'lewis';
  return {
    characterId,
    customizations: buildDefaultCustomizations(),
    money: 280,
    backpackCapacity: isLewis ? 52 : 40,
    inventory: [
      { itemId: 'canned_food', quantity: 2 },
      { itemId: 'bottled_water', quantity: 2 },
      { itemId: 'medkit', quantity: 1 },
      { itemId: 'frag_grenade', quantity: 3 },
      { itemId: 'building_materials', quantity: 4 },
      { itemId: 'fuel_can', quantity: 1 },
      { itemId: 'tool_kit', quantity: 1 },
    ],
    ownedEquipment: ['pulse_carbine', 'tactical_pistol', 'kinetic_baton'],
    equippedWeaponId: 'pulse_carbine',
    weaponLevels: { pulse_carbine: 1, tactical_pistol: 1, kinetic_baton: 1 },
    weaponCosmetics: {
      pulse_carbine: 'matte_black',
      tactical_pistol: 'matte_black',
      kinetic_baton: 'matte_black',
    },
    unlockedWeaponCosmetics: ['matte_black', 'olive_drab'],
    shelterUpgrades: {},
    currentMissionIndex: 0,
    missionProgress: 0,
    activeSupplyMissionId: 'supply_food_run',
    supplyMissionProgress: 0,
    completedSupplyMissions: {},
    storyChoices: {},
    kills: 0,
    dayCount: 1,
    unlockedOutfits: [0, 1, 2],
    unlockedHairs: [0, 1, 2, 3, 4],
    vehicleUpgradeLevel: 0,
    hordeWavesSurvived: 0,
    eventMemory: [],
  };
}

function loadSavedState(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    if (parsed && parsed.characterId && Array.isArray(parsed.inventory)) {
      const base = createInitialSave(parsed.characterId);
      const owned = Array.isArray(parsed.ownedEquipment) ? [...parsed.ownedEquipment] : base.ownedEquipment;
      if (!owned.includes('tactical_pistol')) owned.push('tactical_pistol');
      const inv = [...parsed.inventory];
      if (!inv.some((e) => e.itemId === 'frag_grenade') && !localStorage.getItem('apoc_grenade_seeded_v1')) {
        inv.push({ itemId: 'frag_grenade', quantity: 3 });
        localStorage.setItem('apoc_grenade_seeded_v1', '1');
      }
      return {
        ...base,
        ...parsed,
        inventory: inv,
        ownedEquipment: owned,
        weaponLevels: { ...base.weaponLevels, ...(parsed.weaponLevels || {}) },
        weaponCosmetics: { ...base.weaponCosmetics, ...(parsed.weaponCosmetics || {}) },
        unlockedWeaponCosmetics:
          Array.isArray(parsed.unlockedWeaponCosmetics) && parsed.unlockedWeaponCosmetics.length > 0
            ? parsed.unlockedWeaponCosmetics
            : base.unlockedWeaponCosmetics,
        completedSupplyMissions: parsed.completedSupplyMissions || {},
      };
    }
  } catch {
    // ignore corrupt save
  }
  return null;
}

function loadSettings(): GameSettings {
  const isTouch =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const deviceMem =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory || 8
      : 8;
  const defaultGraphics: GameSettings['graphics'] =
    isTouch && (cpuCores <= 4 || deviceMem <= 4)
      ? 'low'
      : isTouch || cpuCores <= 6
        ? 'medium'
        : 'high';
  const defaults: GameSettings = {
    graphics: defaultGraphics,
    sfxVolume: 0.7,
    musicVolume: 0.42,
    dialogueVolume: 0.92,
    sensitivity: 1.0,
    aimSensitivity: 0.6,
    tiltSensitivity: 1.0,
    cameraMode: 'third_person',
    vehicleCameraMode: 'exterior',
    drivingControlMode: 'pad',
    mobileControls: isTouch,
    mobileLayout: { ...DEFAULT_MOBILE_LAYOUT },
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
    language: 'en',
    subtitlesEnabled: true,
    voiceEnabled: true,
    pushToTalk: false,
    voiceChannel: 'proximity',
    weatherMode: 'dynamic',
    timeOfDayMode: 'dynamic',
    cleanScreenMode: true,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      const mergedKeys = {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed.keyBindings || {}),
      };
      if (!parsed.keyBindings?.grenade && mergedKeys.weaponWheel === 'KeyG') {
        mergedKeys.weaponWheel = 'KeyT';
        mergedKeys.grenade = 'KeyG';
      }
      const loadedTimeMode =
        (parsed.timeOfDayMode as string) === 'night'
          ? 'noon'
          : parsed.timeOfDayMode || defaults.timeOfDayMode;
      return {
        ...defaults,
        ...parsed,
        timeOfDayMode: loadedTimeMode,
        sfxVolume: Math.max(0.25, parsed.sfxVolume ?? defaults.sfxVolume),
        musicVolume: Math.max(0.2, parsed.musicVolume ?? defaults.musicVolume),
        dialogueVolume: Math.max(0.55, parsed.dialogueVolume ?? defaults.dialogueVolume),
        mobileLayout: {
          ...DEFAULT_MOBILE_LAYOUT,
          ...(parsed.mobileLayout || {}),
        },
        keyBindings: mergedKeys,
      };
    }
  } catch {
    // ignore
  }
  return defaults;
}

const DEFAULT_HUD: EngineHudSnapshot = {
  hp: 130,
  maxHp: 130,
  stamina: 110,
  maxStamina: 110,
  hunger: 100,
  thirst: 100,
  infected: false,
  infectionTimer: 0,
  ammo: 30,
  maxAmmo: 30,
  reloading: false,
  reloadProgress: 0,
  weaponSwitching: false,
  isAiming: false,
  isCrouching: false,
  abilityCooldown: 0,
  dodgeCooldown: 0,
  isDodging: false,
  hitMarkerSeq: 0,
  hitMarkerCrit: false,
  comboCount: 0,
  comboTimer: 0,
  airdropActive: false,
  timeOfDay: 11.5,
  dayCount: 1,
  weather: 'clear',
  districtName: 'Outpost Haven (Shelter)',
  playerX: -56,
  playerZ: 56,
  playerRotY: 0,
  kills: 0,
  zombiesAlive: 34,
  inVehicle: null,
  nearbyPrompt: null,
  crew: [],
  blips: [],
  objectiveDistance: null,
  shelterDefence: {
    phase: 'calm',
    waveNumber: 0,
    zombiesRemaining: 0,
    zombiesTotal: 0,
    bossActive: false,
    approachDirections: [],
    nextAttackSeconds: 95,
    warningSecondsLeft: 0,
    areas: {
      gateHp: 320,
      gateMaxHp: 320,
      wallsHp: 420,
      wallsMaxHp: 420,
      medicalHp: 260,
      medicalMaxHp: 260,
      storageHp: 260,
      storageMaxHp: 260,
      breachedDirections: [],
    },
    lastSummary: null,
  },
  nearbyBoss: null,
  hordeEscape: null,
  biteBloodAlpha: 0,
  playerTurned: false,
  turnedTeammates: [],
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApocalypseEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [hasExistingSave, setHasExistingSave] = useState<boolean>(() => Boolean(loadSavedState()));
  const [gameState, setGameState] = useState<SavedGameState>(
    () => loadSavedState() || createInitialSave('swisha')
  );
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [screen, setScreen] = useState<ScreenMode>(() =>
    hasSeenOpeningIntro() ? 'menu' : 'opening_intro'
  );
  const [openingIntroSnapshot, setOpeningIntroSnapshot] = useState<OpeningIntroSnapshot | null>(
    null
  );
  const [newStoryFlow, setNewStoryFlow] = useState(false);

  // Active modals
  const [activeModal, setActiveModal] = useState<
    null | 'inventory' | 'shelter' | 'missions' | 'multiplayer' | 'settings' | 'voice_studio' | 'exit_notice'
  >(null);
  const [pendingChoiceMission, setPendingChoiceMission] = useState<MissionDef | null>(null);
  const [weaponWheelOpen, setWeaponWheelOpen] = useState(false);
  const [customizingMobileLayout, setCustomizingMobileLayout] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 900);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    try {
      if (window.screen.orientation && typeof (window.screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock === 'function') {
        (window.screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock('landscape').catch(() => {});
      }
    } catch {}
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  // Live Engine HUD + Notifications
  const [hud, setHud] = useState<EngineHudSnapshot>(DEFAULT_HUD);
  const [crewCommand, setCrewCommand] = useState<CrewCommand>('follow');
  const [flashlightOn, setFlashlightOn] = useState(true);
  const [dialogue, setDialogue] = useState<{ speaker: string; text: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const dialogueTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Multiplayer State
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpRoomCode, setMpRoomCode] = useState<string | null>(null);
  const [mpRoomName, setMpRoomName] = useState('');
  const [mpIsPublic, setMpIsPublic] = useState(true);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [mpError, setMpError] = useState<string | null>(null);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Latest state refs for engine/network callbacks (avoids tearing down WebGL)
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const remotePlayersRef = useRef(remotePlayers);
  remotePlayersRef.current = remotePlayers;
  const screenRef = useRef<ScreenMode>(screen);
  screenRef.current = screen;
  const inGameVoiceTokenRef = useRef(0);
  const lastInGameVoiceMsRef = useRef(0);

  const inferVoiceLineKey = useCallback((speakerId: string, text: string): VoiceLineKey => {
    const ch = CHARACTERS.find((c) => c.id === speakerId);
    const trimmed = text.trim();
    if (ch) {
      if (trimmed === ch.dialogue.night) return 'night';
      if (trimmed === ch.dialogue.combat || trimmed === ch.dialogue.infected) return 'combat';
      if (trimmed === ch.dialogue.shelter) return 'shelter';
      if (trimmed === ch.dialogue.greeting || trimmed === ch.dialogue.loot) return 'intro';
    }
    const lower = trimmed.toLowerCase();
    if (
      /\b(night|dark|dusk|shadow|moon|midnight|dawn|lights)\b/.test(lower)
    ) {
      return 'night';
    }
    if (
      /\b(shelter|outpost|haven|gate|perimeter|wall|watchtower|barricade|fortify|siren|alarm|breach|siege|defend|med bay|storage)\b/.test(
        lower
      )
    ) {
      return 'shelter';
    }
    if (
      /\b(zombie|horde|infected|shoot|fire|ammo|grenade|boss|attack|bite|clipped|hit|turned|antidote|line|cover|hold)\b/.test(
        lower
      )
    ) {
      return 'combat';
    }
    return 'intro';
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const showDialogue = useCallback(
    (speakerId: string, text: string) => {
      const c = CHARACTERS.find((ch) => ch.id === speakerId);
      setDialogue({ speaker: c?.name || 'Survivor', text });
      if (dialogueTimerRef.current) window.clearTimeout(dialogueTimerRef.current);
      dialogueTimerRef.current = window.setTimeout(() => {
        setDialogue(null);
        engineRef.current?.setActiveInGameSpeaker(null);
      }, 5500);

      if (screenRef.current !== 'playing') return;

      const nowMs = performance.now();
      // Avoid abruptly clipping a voice line within its opening second if minor chatter overlaps
      if (gameAudio.isVoicePlaying() && nowMs - lastInGameVoiceMsRef.current < 1100) {
        return;
      }

      gameAudio.unlock();
      lastInGameVoiceMsRef.current = nowMs;
      const token = ++inGameVoiceTokenRef.current;
      const resolvedCharId = c?.id || 'swisha';
      const lineKey = inferVoiceLineKey(resolvedCharId, text);
      const cacheKey = `${resolvedCharId}:${lineKey}`;

      engineRef.current?.setActiveInGameSpeaker(resolvedCharId);

      const finishSpeaking = () => {
        if (inGameVoiceTokenRef.current === token) {
          engineRef.current?.setActiveInGameSpeaker(null);
        }
      };

      if (
        gameAudio.isAudioRunning() &&
        gameAudio.playCachedVoiceSync(cacheKey, undefined, finishSpeaking)
      ) {
        return;
      }

      resolveCharacterVoiceAudio(resolvedCharId, lineKey)
        .then((resolved) => {
          if (inGameVoiceTokenRef.current !== token || screenRef.current !== 'playing') {
            return;
          }
          if (resolved.blob) {
            gameAudio
              .playVoiceAudioBlob(resolved.blob, undefined, finishSpeaking, cacheKey)
              .catch(() => finishSpeaking());
          } else {
            gameAudio.playDialogueAudioCue(2.8, undefined, finishSpeaking);
          }
        })
        .catch(() => finishSpeaking());
    },
    [inferVoiceLineKey]
  );

  // Auto-save state to localStorage
  useEffect(() => {
    if (screen === 'playing' || hasExistingSave) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(gameState));
      } catch {
        // ignore quota
      }
    }
  }, [gameState, screen, hasExistingSave]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    gameAudio.setVolumes(settings.sfxVolume, settings.musicVolume, settings.dialogueVolume);
    engineRef.current?.setSettings(settings);
    mpRef.current?.setVoiceChannel(settings.voiceChannel);
  }, [settings]);

  const addItemToInventory = useCallback((itemId: string, qty = 1) => {
    const def = ITEMS[itemId];
    if (!def) return;
    setGameState((prev) => {
      const currentWeight = prev.inventory.reduce(
        (sum, e) => sum + (ITEMS[e.itemId]?.weight || 1) * e.quantity,
        0
      );
      if (def.category !== 'quest' && currentWeight + def.weight * qty > prev.backpackCapacity) {
        return prev;
      }
      const existing = prev.inventory.find((i) => i.itemId === itemId);
      let nextInv: InventoryEntry[];
      if (existing) {
        nextInv = prev.inventory.map((i) =>
          i.itemId === itemId ? { ...i, quantity: i.quantity + qty } : i
        );
      } else {
        nextInv = [...prev.inventory, { itemId, quantity: qty }];
      }
      return { ...prev, inventory: nextInv };
    });
  }, []);

  const consumeItem = useCallback((itemId: string, qty = 1): boolean => {
    const cur = gameStateRef.current.inventory.find((i) => i.itemId === itemId);
    if (!cur || cur.quantity < qty) return false;
    setGameState((prev) => ({
      ...prev,
      inventory: prev.inventory
        .map((i) => (i.itemId === itemId ? { ...i, quantity: i.quantity - qty } : i))
        .filter((i) => i.quantity > 0),
    }));
    return true;
  }, []);

  // Advance active story mission
  const advanceMission = useCallback(
    (
      eventType: MissionDef['objectiveType'],
      amount = 1,
      landmarkId?: string
    ) => {
      const curState = gameStateRef.current;
      const mission = STORY_MISSIONS[curState.currentMissionIndex];
      if (!mission) return;
      if (mission.objectiveType !== eventType) return;
      if (
        (eventType === 'reach' || eventType === 'drive' || eventType === 'choice') &&
        landmarkId &&
        landmarkId !== mission.targetLandmarkId
      ) {
        return;
      }

      if (eventType === 'choice') {
        engineRef.current?.releasePointerLock();
        setPendingChoiceMission(mission);
        return;
      }

      const nextProgress = curState.missionProgress + amount;
      if (nextProgress >= mission.requiredCount) {
        gameAudio.playMissionComplete();
        const nextIdx = curState.currentMissionIndex + 1;
        const nextMission = STORY_MISSIONS[nextIdx];
        const bonusMult = curState.characterId === 'maryjane' ? 1.25 : 1;
        const reward = Math.round(mission.rewardMoney * bonusMult);

        setGameState((prev) => ({
          ...prev,
          money: prev.money + reward,
          currentMissionIndex: nextIdx,
          missionProgress: 0,
        }));

        showToast(`Mission Complete: ${mission.title} (+$${reward})`);
        showDialogue(mission.dialogueSpeakerId, mission.completeLine);

        if (nextMission) {
          engineRef.current?.setObjectiveLandmark(nextMission.targetLandmarkId);
          // Mission 6 triggers the dramatic crew infection storyline!
          if (nextMission.id === 6) {
            engineRef.current?.triggerStoryCrewInfection();
          }
          window.setTimeout(() => {
            showDialogue(nextMission.dialogueSpeakerId, nextMission.introLine);
          }, 3200);
        }
      } else {
        setGameState((prev) => ({ ...prev, missionProgress: nextProgress }));
      }
    },
    [showDialogue, showToast]
  );

  // Mount Three.js 3D Engine once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new ApocalypseEngine(mountEl, settings, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        // Update WebRTC proximity audio gain based on player 3D position
        mpRef.current?.updateProximityVolumes(
          snapshot.playerX,
          snapshot.playerZ,
          remotePlayersRef.current
        );
      },
      onLootCollected: (itemIds, landmarkId) => {
        const names: string[] = [];
        itemIds.forEach((id) => {
          addItemToInventory(id, 1);
          if (ITEMS[id]) names.push(ITEMS[id].name);
        });
        showToast(
          landmarkId === 'airdrop'
            ? `Air-Drop Secured: ${names.join(', ')} + Full Magazine!`
            : `Looted: ${names.join(', ')}`
        );
        advanceMission('loot', 1, landmarkId);

        // Track active Scavenging Supply Mission (Food, Medicine, Water, Fuel, Train Cargo, etc.)
        const cur = gameStateRef.current;
        if (cur.activeSupplyMissionId) {
          const sm = SUPPLY_MISSIONS.find((m) => m.id === cur.activeSupplyMissionId);
          if (sm) {
            const matchedItems = itemIds.filter((id) => sm.targetItemIds.includes(id)).length;
            const gain = matchedItems > 0 ? matchedItems : landmarkId === sm.targetLandmarkId ? 1 : 0;
            if (gain > 0) {
              const nextProg = (cur.supplyMissionProgress || 0) + gain;
              if (nextProg >= sm.requiredCount) {
                if (sm.bonusItemId && sm.bonusItemQty) {
                  addItemToInventory(sm.bonusItemId, sm.bonusItemQty);
                }
                gameAudio.playMissionComplete();
                setGameState((prev) => ({
                  ...prev,
                  money: prev.money + sm.rewardMoney,
                  activeSupplyMissionId: null,
                  supplyMissionProgress: 0,
                  completedSupplyMissions: {
                    ...(prev.completedSupplyMissions || {}),
                    [sm.id]: ((prev.completedSupplyMissions || {})[sm.id] || 0) + 1,
                  },
                }));
                const storyM = STORY_MISSIONS[cur.currentMissionIndex];
                if (storyM) engine.setObjectiveLandmark(storyM.targetLandmarkId);
                showToast(`Supply Run Complete: ${sm.title} (+$${sm.rewardMoney})!`);
                showDialogue(sm.speakerId, `Great haul! That ${sm.title} will keep Outpost Haven stocked.`);
              } else {
                setGameState((prev) => ({
                  ...prev,
                  supplyMissionProgress: nextProg,
                }));
              }
            }
          }
        }
      },
      onZombieKilled: (archetype, rewardMoney) => {
        const cur = gameStateRef.current;
        const mult = cur.characterId === 'maryjane' || cur.characterId === 'shiesty' ? 1.25 : 1;
        const earned = Math.round(rewardMoney * mult);
        setGameState((prev) => ({
          ...prev,
          money: prev.money + earned,
          kills: prev.kills + 1,
        }));
        if (archetype === 'boss') {
          showToast(`Boss Infected Eliminated! +$${earned}`);
          addItemToInventory('building_materials', 3);
          addItemToInventory('medkit', 1);
        }
        advanceMission('kill', 1);
      },
      onDialogue: (speakerId, text) => showDialogue(speakerId, text),
      onOpenShelter: () => {
        engine.releasePointerLock();
        setActiveModal('shelter');
      },
      onSynthesizeAntidote: () => {
        addItemToInventory('hospital_antidote', 1);
        showToast('Synthesized St. Mercy Antidote Serum! Use it or administer to infected crew.');
        showDialogue(
          'vincent',
          'We got the Antidote Serum! Use it from your backpack or administer it directly to any infected survivor.'
        );
      },
      onCureCrewMember: (crewId) => {
        if (consumeItem('hospital_antidote', 1)) {
          engine.cureCrewById(crewId);
          gameAudio.playMissionComplete();
          const c = CHARACTERS.find((ch) => ch.id === crewId);
          showToast(`${c?.name || 'Teammate'} permanently cured with St. Mercy Antidote!`);
          advanceMission('cure', 1);
        } else {
          showToast('Need St. Mercy Antidote Serum from the Hospital Research Lab!');
        }
      },
      onPlayerDowned: (reason) => {
        if (reason === 'fall') {
          showToast('Fatal fall from a building! Respawned at Outpost Haven base.');
          showDialogue('swisha', 'That drop was lethal—watch the rooftops! Glad you are back at base.');
        } else {
          showToast('You were rescued back to Outpost Haven by your crew.');
          showDialogue('swisha', 'You took a hard hit—we pulled you back inside the shelter.');
        }
      },
      onLandmarkReached: (landmarkId, inVehicle) => {
        advanceMission('reach', 1, landmarkId);
        if (inVehicle) advanceMission('drive', 1, landmarkId);
        advanceMission('choice', 1, landmarkId);
      },
      onSelectWeaponSlot: (slotIndex) => {
        const eq = EQUIPMENT[slotIndex];
        if (!eq) return;
        if (gameStateRef.current.ownedEquipment.includes(eq.id)) {
          setGameState((prev) => ({ ...prev, equippedWeaponId: eq.id }));
        } else {
          showToast(`Unlock ${eq.shortName} in Bag -> Combat Equipment!`);
        }
      },
      onToggleWeaponWheel: () => {
        engine.releasePointerLock();
        setWeaponWheelOpen((open) => !open);
      },
      onCycleWeapon: () => {
        const owned = gameStateRef.current.ownedEquipment;
        if (owned.length > 1) {
          const idx = owned.indexOf(gameStateRef.current.equippedWeaponId);
          const next = owned[(idx + 1) % owned.length];
          setGameState((prev) => ({ ...prev, equippedWeaponId: next }));
        }
      },
      onUseGrenade: () => {
        const ok = consumeItem('frag_grenade', 1);
        if (!ok) {
          showToast('No Frag Grenades left! Loot Police or Military crates.');
        }
        return ok;
      },
      onCameraModeChanged: (mode) => {
        setSettings((s) => (s.cameraMode === mode ? s : { ...s, cameraMode: mode }));
      },
      onVehicleCameraChanged: (mode) => {
        setSettings((s) => (s.vehicleCameraMode === mode ? s : { ...s, vehicleCameraMode: mode }));
      },
      onShelterAttackResolved: (summary) => {
        engine.releasePointerLock();
        setGameState((prev) => {
          const memLine = summary.breached
            ? `Wave ${summary.waveNumber}: Survived a perimeter breach (${summary.kills} kills)`
            : summary.bossesDefeated > 0
              ? `Wave ${summary.waveNumber}: Defeated a Towering Boss (${summary.kills} kills)`
              : `Wave ${summary.waveNumber}: Repelled horde siege cleanly (${summary.kills} kills)`;
          return {
            ...prev,
            money: prev.money + summary.rewardMoney,
            hordeWavesSurvived: (prev.hordeWavesSurvived || 0) + 1,
            eventMemory: [...(prev.eventMemory || []).slice(-10), memLine],
          };
        });
        addItemToInventory('building_materials', summary.rewardScrap);
        showToast(
          `Outpost Haven Defended! +$${summary.rewardMoney} & +${summary.rewardScrap} Building Scrap`
        );
      },
      onOpeningIntroUpdate: (snapshot) => {
        setOpeningIntroSnapshot(snapshot);
        if (snapshot.finished) {
          markOpeningIntroSeen();
          setScreen('menu');
        }
      },
      onVehicleEnterRequest: (vehicleId) => {
        mpRef.current?.sendVehicleEnter(vehicleId);
      },
      onVehicleExitRequest: (vehicleId) => {
        mpRef.current?.sendVehicleExit(vehicleId);
      },
      onLocalVehicleSync: (state) => {
        mpRef.current?.sendVehicleState(state);
      },
      onPackedHordeTriggered: (centerX, centerZ, count) => {
        mpRef.current?.triggerPackedHorde(centerX, centerZ, count);
      },
      onHordeEscaped: (rewardMoney) => {
        setGameState((prev) => ({ ...prev, money: prev.money + rewardMoney }));
        gameAudio.playMissionComplete();
        showToast(`Escaped the Packed Zombie Horde! +$${rewardMoney} Survival Bonus`);
      },
      onLocalTurned: () => {
        mpRef.current?.sendPlayerTurned();
        showToast('YOU TURNED INTO A ZOMBIE! Your team must find & kill you so you can respawn!');
      },
      onDamageTurnedPlayer: (targetId, damage) => {
        mpRef.current?.damageTurnedPlayer(targetId, damage);
      },
      onLocalTransformSync: (state) => {
        mpRef.current?.sendPlayerState({
          ...state,
          characterId: gameStateRef.current.characterId,
        });
      },
    });

    engineRef.current = engine;
    const init = gameStateRef.current;
    engine.setCharacterAndCustomization(init.characterId, init.customizations);
    engine.setEquippedWeapon(init.equippedWeaponId, init.weaponLevels, init.weaponCosmetics, true);
    engine.applyShelterUpgrades(init.shelterUpgrades);
    engine.setEventMemory(init.eventMemory || [], init.hordeWavesSurvived || 0);
    engine.setVehicleUpgradeLevel(init.vehicleUpgradeLevel);
    const activeM = STORY_MISSIONS[init.currentMissionIndex];
    if (activeM) engine.setObjectiveLandmark(activeM.targetLandmarkId);
    engine.setMode(hasSeenOpeningIntro() ? 'menu' : 'opening_intro');

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize Real Multiplayer WebSocket + WebRTC Client
  useEffect(() => {
    const client = new MultiplayerClient({
      onConnected: (id) => setMpPlayerId(id),
      onDisconnected: () => {
        setMpRoomCode(null);
        setRemotePlayers([]);
        engineRef.current?.setMultiplayerSession(false, null);
        engineRef.current?.syncRemotePlayers([]);
      },
      onRoomJoined: (room) => {
        setMpError(null);
        setMpRoomCode(room.code);
        setMpRoomName(room.name);
        setMpIsPublic(room.isPublic);
        setRemotePlayers(room.players);
        engineRef.current?.setMultiplayerSession(true, client.playerId);
        engineRef.current?.syncRoomVehicles(room.vehicles || []);
        engineRef.current?.syncRemotePlayers(
          room.players.filter((p) => p.id !== client.playerId)
        );
        if (Object.keys(room.shelterUpgrades).length > 0) {
          setGameState((prev) => ({
            ...prev,
            shelterUpgrades: { ...prev.shelterUpgrades, ...room.shelterUpgrades },
          }));
        }
        showToast(`Joined Multiplayer Room ${room.code} (${room.players.length} survivors)`);
      },
      onRoomError: (err) => setMpError(err),
      onPlayerJoined: (player) => {
        setRemotePlayers((prev) => {
          if (prev.some((p) => p.id === player.id)) return prev;
          const next = [...prev, player];
          engineRef.current?.syncRemotePlayers(next.filter((p) => p.id !== client.playerId));
          return next;
        });
        showToast(`${player.username} joined the room.`);
      },
      onPlayerLeft: (pid) => {
        setRemotePlayers((prev) => {
          const next = prev.filter((p) => p.id !== pid);
          engineRef.current?.syncRemotePlayers(next.filter((p) => p.id !== client.playerId));
          return next;
        });
      },
      onPlayerState: (player) => {
        setRemotePlayers((prev) => {
          const exists = prev.some((p) => p.id === player.id);
          const next = exists
            ? prev.map((p) => (p.id === player.id ? player : p))
            : [...prev, player];
          engineRef.current?.syncRemotePlayers(next.filter((p) => p.id !== client.playerId));
          return next;
        });
      },
      onVehicleState: (vehicle) => {
        engineRef.current?.syncRoomVehicles([vehicle]);
      },
      onVehicleFull: (vehicleId, message) => {
        engineRef.current?.handleVehicleEnterRejected(vehicleId);
        showToast(message);
      },
      onHordeSpawned: (horde) => {
        engineRef.current?.spawnPackedEscapeHorde(
          horde.centerX,
          horde.centerZ,
          horde.count,
          horde.triggeredBy,
          horde.seed
        );
        showToast(`${horde.triggeredBy} triggered a Packed Zombie Horde — get in a vehicle and escape!`);
      },
      onChatMessage: (msg) => {
        setChatMessages((prev) => [...prev.slice(-45), msg]);
      },
      onShelterUpgrade: (upgradeId, level, username) => {
        setGameState((prev) => {
          const merged = { ...prev.shelterUpgrades, [upgradeId]: level };
          engineRef.current?.applyShelterUpgrades(merged);
          return { ...prev, shelterUpgrades: merged };
        });
        showToast(`${username} upgraded Shelter ${upgradeId} to Lv.${level}`);
      },
      onSharedResource: (itemId, qty, fromName) => {
        addItemToInventory(itemId, qty);
        showToast(`${fromName} shared ${ITEMS[itemId]?.name || itemId} x${qty}`);
      },
      onRevived: (byName) => {
        engineRef.current?.healPlayer(60);
        showToast(`${byName} assisted and restored +60 HP!`);
      },
      onPlayerTurned: (playerId, username) => {
        if (playerId !== client.playerId) {
          gameAudio.playTurnedTransformScream();
          showToast(
            `${username} TURNED INTO A ZOMBIE! Track them down and eliminate them so they can respawn!`
          );
        }
      },
      onTurnedKilled: (targetId, targetName, _killerId, killerName) => {
        if (targetId === client.playerId) {
          engineRef.current?.respawnFromTurned(killerName);
          showToast(`${killerName} eliminated your turned body! Respawned cured at Outpost Haven.`);
        } else {
          gameAudio.playMissionComplete();
          showToast(`${killerName} eliminated turned teammate ${targetName}! Respawning at base.`);
        }
      },
      onVoiceStatusChange: (active, muted, err) => {
        setVoiceActive(active);
        setVoiceMuted(muted);
        setVoiceError(err || null);
      },
    });
    mpRef.current = client;
    const handleWentOffline = () => {
      if (client.roomCode) {
        client.disconnect();
        setMpRoomCode(null);
        setRemotePlayers([]);
        engineRef.current?.setMultiplayerSession(false, null);
        engineRef.current?.syncRemotePlayers([]);
        setMpError('Connection lost — switched to Offline Solo Mode.');
      }
    };
    window.addEventListener('offline', handleWentOffline);
    return () => {
      window.removeEventListener('offline', handleWentOffline);
      client.disconnect();
    };
  }, [addItemToInventory, showToast]);

  // Sync mode, character, weapon, shelter into 3D engine & preload gameplay voice assets
  useEffect(() => {
    const engine = engineRef.current;
    if (engine) {
      if (screen === 'opening_intro') engine.setMode('opening_intro');
      else if (screen === 'menu') engine.setMode('menu');
      else if (screen === 'character_select') engine.setMode('character_select');
      else if (screen === 'story_intro') engine.setMode('story_intro');
      else if (screen === 'playing') engine.setMode('playing');
    }
    if (screen !== 'playing') {
      inGameVoiceTokenRef.current++;
      setDialogue(null);
    }
  }, [screen]);

  useEffect(() => {
    if (screen !== 'playing') return;
    const allIds = CHARACTERS.map((c) => c.id);
    const prioritized = [
      gameState.characterId,
      ...allIds.filter((id) => id !== gameState.characterId),
    ];
    preloadGameplayVoices(prioritized, (cacheKey, blob) => {
      gameAudio.preloadVoiceBlob(cacheKey, blob);
    });
  }, [screen, gameState.characterId]);

  useEffect(() => {
    engineRef.current?.setCharacterAndCustomization(
      gameState.characterId,
      gameState.customizations
    );
  }, [gameState.characterId, gameState.customizations]);

  useEffect(() => {
    engineRef.current?.setEquippedWeapon(
      gameState.equippedWeaponId,
      gameState.weaponLevels,
      gameState.weaponCosmetics
    );
  }, [gameState.equippedWeaponId, gameState.weaponLevels, gameState.weaponCosmetics]);

  useEffect(() => {
    engineRef.current?.applyShelterUpgrades(gameState.shelterUpgrades);
  }, [gameState.shelterUpgrades]);

  useEffect(() => {
    engineRef.current?.setVehicleUpgradeLevel(gameState.vehicleUpgradeLevel);
  }, [gameState.vehicleUpgradeLevel]);

  // Global keyboard shortcuts for modals during gameplay
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (screen !== 'playing') return;
      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        engineRef.current?.releasePointerLock();
        setWeaponWheelOpen(false);
        setActiveModal((m) => (m === 'inventory' ? null : 'inventory'));
      } else if (e.code === 'KeyB') {
        engineRef.current?.releasePointerLock();
        setWeaponWheelOpen(false);
        setActiveModal((m) => (m === 'shelter' ? null : 'shelter'));
      } else if (e.code === 'KeyM') {
        engineRef.current?.releasePointerLock();
        setWeaponWheelOpen(false);
        setActiveModal((m) => (m === 'missions' ? null : 'missions'));
      } else if (e.code === settings.keyBindings.flashlight) {
        setFlashlightOn((prev) => !prev);
      } else if (e.code === 'Escape') {
        if (weaponWheelOpen) {
          setWeaponWheelOpen(false);
        } else if (customizingMobileLayout) {
          setCustomizingMobileLayout(false);
        } else if (activeModal) {
          setActiveModal(null);
        } else {
          engineRef.current?.releasePointerLock();
          setActiveModal('settings');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, activeModal, weaponWheelOpen, customizingMobileLayout, settings.keyBindings.flashlight]);

  // Action Handlers
  const currentChar = CHARACTERS.find((c) => c.id === gameState.characterId) || CHARACTERS[0];
  const activeMission = STORY_MISSIONS[gameState.currentMissionIndex] || null;
  const discount =
    gameState.characterId === 'maryjane' || gameState.characterId === 'lewis' ? 0.85 : 1.0;

  const handleUseItem = (itemId: string) => {
    const def = ITEMS[itemId];
    if (!def) return;
    if (def.fuelAmount || def.repairAmount) {
      const ok = engineRef.current?.serviceActiveVehicle(
        def.fuelAmount || 0,
        def.repairAmount || 0
      );
      if (!ok) {
        showToast('Stand near or enter a vehicle to use fuel or repair tools.');
        return;
      }
      consumeItem(itemId, 1);
      gameAudio.playCraftUpgrade();
      showToast(`Applied ${def.name} to vehicle.`);
      return;
    }

    if (!consumeItem(itemId, 1)) return;
    const medMult = gameState.characterId === 'samantha' ? 1.45 : 1.0;
    engineRef.current?.healPlayer(
      Math.round((def.healAmount || 0) * medMult),
      def.foodAmount || 0,
      def.waterAmount || 0,
      Math.round((def.infectionSlow || 0) * medMult),
      Boolean(def.curesInfection)
    );
    if (def.curesInfection) {
      gameAudio.playVictoryMusic();
      showToast('St. Mercy Antidote Serum administered—infection permanently cured!');
      advanceMission('cure', 1);
    } else if (def.healAmount || def.infectionSlow) {
      gameAudio.playHealMedkit();
      showToast(`Used ${def.name}.`);
    } else {
      gameAudio.playEatDrink();
      showToast(`Used ${def.name}.`);
    }
  };

  const handleBuildShelterUpgrade = (upgradeId: string) => {
    const def = SHELTER_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return;
    const curLvl = gameState.shelterUpgrades[upgradeId] || 0;
    if (curLvl >= def.maxLevel) return;
    const matCost = def.baseCostMaterials + curLvl * 2;
    const moneyCost = Math.round((def.baseCostMoney + curLvl * 90) * discount);

    const matEntry = gameState.inventory.find((i) => i.itemId === 'building_materials');
    if ((matEntry?.quantity || 0) < matCost || gameState.money < moneyCost) {
      showToast('Not enough Timber & Steel Scrap or currency.');
      return;
    }
    consumeItem('building_materials', matCost);
    const nextLvl = curLvl + 1;
    setGameState((prev) => ({
      ...prev,
      money: prev.money - moneyCost,
      backpackCapacity:
        upgradeId === 'storage' ? prev.backpackCapacity + 15 : prev.backpackCapacity,
      shelterUpgrades: { ...prev.shelterUpgrades, [upgradeId]: nextLvl },
    }));
    mpRef.current?.sendShelterUpgrade(upgradeId, nextLvl);
    gameAudio.playCraftUpgrade();
    gameAudio.playMissionComplete();
    showToast(`Constructed ${def.name} Lv.${nextLvl}!`);
    advanceMission('shelter_build', 1);
  };

  const handleSelectStoryChoice = (missionId: number, choice: MissionChoice) => {
    const mission = STORY_MISSIONS.find((m) => m.id === missionId);
    setPendingChoiceMission(null);
    const nextIdx = gameState.currentMissionIndex + 1;
    const nextMission = STORY_MISSIONS[nextIdx];
    if (!nextMission) {
      gameAudio.playVictoryMusic();
    } else {
      gameAudio.playMissionComplete();
    }

    setGameState((prev) => ({
      ...prev,
      money: prev.money + choice.rewardMoney,
      currentMissionIndex: nextIdx,
      missionProgress: 0,
      storyChoices: { ...prev.storyChoices, [missionId]: choice.id },
    }));

    if (nextMission) {
      engineRef.current?.setObjectiveLandmark(nextMission.targetLandmarkId);
    }
    showToast(`${choice.label} (+$${choice.rewardMoney})`);
    if (mission) showDialogue(mission.dialogueSpeakerId, choice.consequence);
  };

  const handleSelectSupplyMission = (missionId: string | null) => {
    if (!missionId) {
      setGameState((prev) => ({
        ...prev,
        activeSupplyMissionId: null,
        supplyMissionProgress: 0,
      }));
      const storyM = STORY_MISSIONS[gameState.currentMissionIndex];
      if (storyM) engineRef.current?.setObjectiveLandmark(storyM.targetLandmarkId);
      return;
    }
    const sm = SUPPLY_MISSIONS.find((m) => m.id === missionId);
    if (!sm) return;
    setGameState((prev) => ({
      ...prev,
      activeSupplyMissionId: sm.id,
      supplyMissionProgress: 0,
    }));
    engineRef.current?.setObjectiveLandmark(sm.targetLandmarkId);
    showDialogue(sm.speakerId, sm.briefing);
    setActiveModal(null);
  };

  const handleCycleWeapon = () => {
    const owned = gameState.ownedEquipment;
    if (owned.length <= 1) return;
    const idx = owned.indexOf(gameState.equippedWeaponId);
    const next = owned[(idx + 1) % owned.length];
    setGameState((prev) => ({ ...prev, equippedWeaponId: next }));
  };

  const handleSelectWeaponCosmetic = (weaponId: string, cosmeticId: WeaponCosmeticId) => {
    const cos = WEAPON_COSMETICS.find((c) => c.id === cosmeticId);
    if (!cos) return;
    const alreadyUnlocked =
      gameState.unlockedWeaponCosmetics.includes(cosmeticId) || cos.cost === 0;
    if (!alreadyUnlocked && gameState.money < cos.cost) {
      showToast(`Need $${cos.cost} to unlock ${cos.name} finish.`);
      return;
    }
    const nextCosmetics: Record<string, WeaponCosmeticId> = {
      ...gameState.weaponCosmetics,
      [weaponId]: cosmeticId,
    };
    setGameState((prev) => ({
      ...prev,
      money: alreadyUnlocked ? prev.money : prev.money - cos.cost,
      unlockedWeaponCosmetics: alreadyUnlocked
        ? prev.unlockedWeaponCosmetics
        : [...prev.unlockedWeaponCosmetics, cosmeticId],
      weaponCosmetics: nextCosmetics,
    }));
    engineRef.current?.setEquippedWeapon(
      gameState.equippedWeaponId,
      gameState.weaponLevels,
      nextCosmetics,
      true
    );
    showToast(
      alreadyUnlocked
        ? `Applied ${cos.name} finish.`
        : `Unlocked & applied ${cos.name} finish!`
    );
  };

  const materialsCount =
    gameState.inventory.find((i) => i.itemId === 'building_materials')?.quantity || 0;
  const hasAntidote = Boolean(
    gameState.inventory.find((i) => i.itemId === 'hospital_antidote' && i.quantity > 0)
  );

  const handleVehicleInput = useCallback((partial: Partial<VehicleControlInput>) => {
    engineRef.current?.setVehicleControlInput(partial);
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0E11]">
      {/* Isolated Stable WebGL 3D Viewport */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* PORTRAIT ORIENTATION GUIDANCE OVERLAY */}
      {isPortrait && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-[#090c10] text-center space-y-4 select-none">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 animate-pulse">
            <svg className="w-8 h-8 rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-bold text-xl text-white">Rotate Device to Landscape</h2>
            <p className="text-xs text-slate-300 max-w-xs leading-relaxed">
              THE APOCALYPSE is designed for widescreen landscape mode so all gameplay HUD buttons and controls are fully visible.
            </p>
          </div>
          <button
            onClick={() => {
              try {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen().catch(() => {});
                }
                if (window.screen.orientation && typeof (window.screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock === 'function') {
                  (window.screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock('landscape').catch(() => {});
                }
              } catch {}
              setIsPortrait(false);
            }}
            className="px-6 py-3 bg-amber-600 hover:bg-amber-500 text-[#090c10] font-bold text-xs rounded-xl shadow-xl cursor-pointer transition-colors"
          >
            Enter Full Screen Landscape
          </button>
        </div>
      )}

      {/* Toast Notification Banner (Suppressed during active gameplay for a clear screen) */}
      {toast && screen !== 'playing' && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#0e1318]/95 border border-amber-500/60 text-xs font-medium text-white rounded-md shadow-lg pointer-events-none">
          {toast}
        </div>
      )}

      {/* FIRST-LAUNCH & REPLAYABLE REAL-TIME 3D OPENING CINEMATIC */}
      {screen === 'opening_intro' && (
        <OpeningIntroOverlay
          snapshot={openingIntroSnapshot}
          subtitlesEnabled={settings.subtitlesEnabled}
          onSkip={() => {
            gameAudio.unlock();
            markOpeningIntroSeen();
            setScreen('menu');
          }}
        />
      )}

      {/* MAIN MENU (NIGHT FORTIFIED SHELTER 3D START SCREEN) */}
      {screen === 'menu' && (
        <MainMenu
          hasSave={hasExistingSave}
          savedCharacterName={currentChar.name}
          savedMissionTitle={activeMission ? activeMission.title : 'Free Survival'}
          language={settings.language}
          onNewGame={() => {
            gameAudio.unlock();
            setNewStoryFlow(true);
            setScreen('character_select');
          }}
          onContinue={() => {
            if (!hasExistingSave) return;
            gameAudio.unlock();
            screenRef.current = 'playing';
            setScreen('playing');
            showDialogue(currentChar.id, currentChar.dialogue.greeting);
          }}
          onStoryMode={() => {
            gameAudio.unlock();
            if (hasExistingSave) {
              setScreen('playing');
              setActiveModal('missions');
            } else {
              setNewStoryFlow(true);
              setScreen('character_select');
            }
          }}
          onMultiplayer={() => {
            gameAudio.unlock();
            setActiveModal('multiplayer');
          }}
          onCharacterSelect={() => {
            gameAudio.unlock();
            setNewStoryFlow(false);
            setScreen('character_select');
          }}
          onOpenSettings={() => setActiveModal('settings')}
          onExit={() => setActiveModal('exit_notice')}
        />
      )}

      {/* 3D CHARACTER SELECTION & CINEMATIC INTRODUCTIONS */}
      {screen === 'character_select' && (
        <CharacterSelect
          selectedId={gameState.characterId}
          customizations={gameState.customizations}
          money={gameState.money}
          sfxVolume={settings.sfxVolume}
          musicVolume={settings.musicVolume}
          dialogueVolume={settings.dialogueVolume}
          onUpdateAudioMix={(partial) =>
            setSettings((prev) => ({
              ...prev,
              ...partial,
            }))
          }
          onSelect={(charId) =>
            setGameState((prev) => ({
              ...prev,
              characterId: charId,
            }))
          }
          onUpdateCustomization={(charId, next) =>
            setGameState((prev) => ({
              ...prev,
              customizations: { ...prev.customizations, [charId]: next },
            }))
          }
          onRotateModel={(delta) => engineRef.current?.rotateShowcaseBy(delta)}
          onResetModelAngle={() => engineRef.current?.resetShowcaseAngle()}
          onSetCameraFocus={(focus) => engineRef.current?.setShowcaseCameraFocus(focus)}
          onReplayIntro={() => engineRef.current?.replayShowcaseIntro()}
          onSkipIntro={() => engineRef.current?.skipShowcaseIntro()}
          onStartConfirmSquadCinematic={() => engineRef.current?.startConfirmSquadCinematic()}
          onStopConfirmSquadCinematic={() => engineRef.current?.stopConfirmSquadCinematic()}
          onConfirmDeploy={() => {
            gameAudio.unlock();
            if (newStoryFlow) {
              const fresh = createInitialSave(gameState.characterId);
              fresh.customizations = gameState.customizations;
              setGameState(fresh);
              setHasExistingSave(true);
              setCrewCommand('follow');
              engineRef.current?.resetForNewStory();
              engineRef.current?.setObjectiveLandmark(STORY_MISSIONS[0].targetLandmarkId);
              setScreen('story_intro');
            } else {
              setHasExistingSave(true);
              gameAudio.stopCharacterVoicePreview();
              screenRef.current = 'playing';
              setScreen('playing');
              // Relationship-aware opening crew dialogue based on chosen character
              if (currentChar.id === 'swisha') {
                showDialogue('samantha', 'Glad you are leading the push, Swisha—and watch your back around Cee today.');
              } else if (currentChar.id === 'samantha') {
                showDialogue('swisha', 'Stay right where I can see you, Samantha. Nobody touches my sister.');
              } else if (currentChar.id === 'abigail') {
                showDialogue('swisha', 'Cee—forget the past for five minutes and stay with the crew out here.');
              } else {
                showDialogue('swisha', `Good to have you on point, ${currentChar.name}. Ten of us are right behind you—let's survive this.`);
              }
            }
          }}
          onBack={() => setScreen('menu')}
        />
      )}

      {/* STORY MODE CINEMATIC INTRO */}
      {screen === 'story_intro' && (
        <StoryIntro
          characterName={currentChar.name}
          onFinish={() => {
            gameAudio.unlock();
            screenRef.current = 'playing';
            setScreen('playing');
            const m0 = STORY_MISSIONS[0];
            showDialogue(m0.dialogueSpeakerId, m0.introLine);
          }}
        />
      )}

      {/* LIVE 3D GAMEPLAY HUD */}
      {screen === 'playing' && (
        <GameHUD
          hud={hud}
          characterId={gameState.characterId}
          money={gameState.money}
          inventory={gameState.inventory}
          equippedWeaponId={gameState.equippedWeaponId}
          ownedEquipment={gameState.ownedEquipment}
          weaponLevels={gameState.weaponLevels}
          weaponCosmetics={gameState.weaponCosmetics}
          activeMission={activeMission}
          missionProgress={gameState.missionProgress}
          crewCommand={crewCommand}
          cameraMode={settings.cameraMode}
          flashlightOn={flashlightOn}
          mobileControls={settings.mobileControls}
          mobileLayout={settings.mobileLayout}
          customizingMobileLayout={customizingMobileLayout}
          drivingControlMode={settings.drivingControlMode}
          tiltSensitivity={settings.tiltSensitivity}
          weaponWheelOpen={weaponWheelOpen}
          dialogue={dialogue}
          cleanScreenMode={settings.cleanScreenMode}
          onToggleCleanScreen={() => setSettings(s => ({ ...s, cleanScreenMode: !s.cleanScreenMode }))}
          multiplayerRoomCode={mpRoomCode}
          voiceActive={voiceActive}
          voiceMuted={voiceMuted}
          onSelectWeapon={(id) =>
            setGameState((prev) => ({ ...prev, equippedWeaponId: id }))
          }
          onSwitchWeapon={handleCycleWeapon}
          onOpenWeaponWheel={() => {
            setWeaponWheelOpen((prev) => {
              const next = !prev;
              if (next) engineRef.current?.releasePointerLock();
              return next;
            });
          }}
          onCloseWeaponWheel={() => setWeaponWheelOpen(false)}
          onCrewCommand={(cmd) => {
            setCrewCommand(cmd);
            engineRef.current?.setCrewCommand(cmd);
          }}
          onToggleCamera={() => {
            const next = engineRef.current?.toggleCameraMode();
            if (next) setSettings((s) => ({ ...s, cameraMode: next }));
          }}
          onToggleFlashlight={() => {
            const next = engineRef.current?.toggleFlashlight();
            if (typeof next === 'boolean') setFlashlightOn(next);
          }}
          onToggleAim={() => engineRef.current?.toggleAiming()}
          onToggleCrouch={() => engineRef.current?.toggleCrouch()}
          onOpenInventory={() => {
            engineRef.current?.releasePointerLock();
            setWeaponWheelOpen(false);
            setActiveModal('inventory');
          }}
          onQuickUseItem={handleUseItem}
          onOpenShelter={() => {
            engineRef.current?.releasePointerLock();
            setWeaponWheelOpen(false);
            setActiveModal('shelter');
          }}
          onOpenMissions={() => {
            engineRef.current?.releasePointerLock();
            setWeaponWheelOpen(false);
            setActiveModal('missions');
          }}
          onOpenMultiplayer={() => {
            engineRef.current?.releasePointerLock();
            setWeaponWheelOpen(false);
            setActiveModal('multiplayer');
          }}
          onOpenPause={() => {
            engineRef.current?.releasePointerLock();
            setWeaponWheelOpen(false);
            setActiveModal('settings');
          }}
          onTriggerInteract={() => engineRef.current?.triggerInteract()}
          onTriggerReload={() => engineRef.current?.triggerReload()}
          onTriggerAbility={() => engineRef.current?.triggerAbility()}
          onTriggerDodge={() => engineRef.current?.triggerDodgeRoll()}
          onThrowGrenade={() => engineRef.current?.throwGrenade()}
          onTriggerJump={() => engineRef.current?.triggerJump()}
          onFireChange={(active) => engineRef.current?.triggerPrimaryAction(active)}
          onTouchMove={(x, y, sp) => engineRef.current?.setTouchInput(x, y, sp)}
          onTouchLook={(dx, dy) => engineRef.current?.applyTouchLookDelta(dx, dy)}
          onUpdateMobileLayout={(nextLayout) =>
            setSettings((s) => ({ ...s, mobileLayout: nextLayout }))
          }
          onFinishCustomizeMobileLayout={() => {
            setCustomizingMobileLayout(false);
            showToast('Mobile HUD layout saved!');
          }}
          onChangeDrivingMode={(mode) =>
            setSettings((s) => ({ ...s, drivingControlMode: mode }))
          }
          onVehicleInput={handleVehicleInput}
          onToggleVehicleCamera={() => {
            const next = engineRef.current?.toggleVehicleCamera();
            if (next) setSettings((s) => ({ ...s, vehicleCameraMode: next }));
          }}
          onHonkHorn={() => engineRef.current?.honkHorn()}
          onToggleVoiceMic={() => {
            if (!voiceActive) {
              mpRef.current?.enableVoice(remotePlayers.map((p) => p.id));
            } else {
              mpRef.current?.setMicMuted(!voiceMuted);
            }
          }}
          onRefuelVehicle={() => handleUseItem('fuel_can')}
          onRepairVehicle={() => {
            if (gameState.inventory.some((i) => i.itemId === 'tool_kit')) {
              handleUseItem('tool_kit');
            } else {
              handleUseItem('vehicle_parts');
            }
          }}
          onSkipHordeWarning={() => engineRef.current?.skipHordeWarningCinematic()}
          onDismissAssessment={() => engineRef.current?.dismissShelterAssessment()}
          onRallyToShelter={() => {
            setCrewCommand('shelter');
            engineRef.current?.rallyCrewToShelter();
          }}
          onRepairShelterFromAssessment={() => {
            engineRef.current?.dismissShelterAssessment();
            engineRef.current?.releasePointerLock();
            setActiveModal('shelter');
          }}
          onTriggerPackedHorde={() => engineRef.current?.requestPackedHordeEscape()}
        />
      )}

      {/* INVENTORY & SHOP MODAL */}
      {activeModal === 'inventory' && (
        <InventoryModal
          characterId={gameState.characterId}
          customization={
            gameState.customizations[gameState.characterId] || {
              outfitIndex: 0,
              hairIndex: 0,
              accessoryIndex: 0,
            }
          }
          money={gameState.money}
          capacity={gameState.backpackCapacity}
          inventory={gameState.inventory}
          ownedEquipment={gameState.ownedEquipment}
          equippedWeaponId={gameState.equippedWeaponId}
          weaponLevels={gameState.weaponLevels}
          weaponCosmetics={gameState.weaponCosmetics}
          unlockedWeaponCosmetics={gameState.unlockedWeaponCosmetics}
          vehicleUpgradeLevel={gameState.vehicleUpgradeLevel}
          inMultiplayer={Boolean(mpRoomCode)}
          onUseItem={handleUseItem}
          onDropItem={(id) => {
            consumeItem(id, 1);
            showToast(`Dropped 1x ${ITEMS[id]?.name || id}`);
          }}
          onShareItem={(id) => {
            if (consumeItem(id, 1)) {
              mpRef.current?.shareResource(id, 1);
              showToast(`Shared ${ITEMS[id]?.name || id} with multiplayer squad!`);
            }
          }}
          onEquipWeapon={(id) =>
            setGameState((prev) => ({ ...prev, equippedWeaponId: id }))
          }
          onBuyWeapon={(id) => {
            const eq = EQUIPMENT.find((e) => e.id === id);
            if (!eq) return;
            const cost = Math.round(eq.cost * discount);
            if (gameState.money < cost) return;
            setGameState((prev) => ({
              ...prev,
              money: prev.money - cost,
              ownedEquipment: [...prev.ownedEquipment, id],
              equippedWeaponId: id,
              weaponLevels: { ...prev.weaponLevels, [id]: 1 },
              weaponCosmetics: { ...prev.weaponCosmetics, [id]: 'matte_black' },
            }));
            showToast(`Unlocked ${eq.name}!`);
          }}
          onUpgradeWeapon={(id) => {
            const eq = EQUIPMENT.find((e) => e.id === id);
            if (!eq) return;
            const lvl = gameState.weaponLevels[id] || 1;
            if (lvl >= 3) return;
            const cost = Math.round(eq.upgradeCost * lvl * discount);
            if (gameState.money < cost) return;
            setGameState((prev) => ({
              ...prev,
              money: prev.money - cost,
              weaponLevels: { ...prev.weaponLevels, [id]: lvl + 1 },
            }));
            showToast(`Upgraded ${eq.name} to Tier ${lvl + 1}!`);
          }}
          onSelectWeaponCosmetic={handleSelectWeaponCosmetic}
          onBuyBackpackUpgrade={() => {
            const cost = Math.round(180 * discount);
            if (gameState.money < cost) return;
            setGameState((prev) => ({
              ...prev,
              money: prev.money - cost,
              backpackCapacity: prev.backpackCapacity + 15,
            }));
            showToast('Backpack expanded (+15 kg capacity)!');
          }}
          onBuyVehicleUpgrade={() => {
            if (gameState.vehicleUpgradeLevel >= 3) return;
            const cost = Math.round(240 * (gameState.vehicleUpgradeLevel + 1) * discount);
            if (gameState.money < cost) return;
            setGameState((prev) => ({
              ...prev,
              money: prev.money - cost,
              vehicleUpgradeLevel: prev.vehicleUpgradeLevel + 1,
            }));
            showToast(`Vehicle Drivetrain upgraded to Lv.${gameState.vehicleUpgradeLevel + 1}!`);
          }}
          onBuyItem={(itemId) => {
            const def = ITEMS[itemId];
            if (!def) return;
            const cost = Math.round(def.value * 1.4 * discount);
            if (gameState.money < cost) return;
            setGameState((prev) => ({ ...prev, money: prev.money - cost }));
            addItemToInventory(itemId, 1);
            showToast(`Acquired ${def.name}.`);
          }}
          onUpdateCustomization={(next) =>
            setGameState((prev) => ({
              ...prev,
              customizations: { ...prev.customizations, [prev.characterId]: next },
            }))
          }
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* SHELTER BUILDING & CREW MODAL */}
      {activeModal === 'shelter' && (
        <ShelterModal
          upgrades={gameState.shelterUpgrades}
          materialsCount={materialsCount}
          money={gameState.money}
          hasAntidote={hasAntidote}
          crew={hud.crew}
          discount={discount}
          shelterDefence={hud.shelterDefence}
          hordeWavesSurvived={gameState.hordeWavesSurvived || 0}
          eventMemory={gameState.eventMemory || []}
          onBuildUpgrade={handleBuildShelterUpgrade}
          onRepairShelter={() => {
            if (consumeItem('building_materials', 1)) {
              engineRef.current?.repairShelter(true);
              showToast('Outpost Haven repaired to 100% using 1x Timber & Steel Scrap!');
            } else if (gameState.money >= 45) {
              setGameState((prev) => ({ ...prev, money: prev.money - 45 }));
              engineRef.current?.repairShelter(true);
              showToast('Outpost Haven repaired to 100% ($45 materials cost)!');
            } else {
              engineRef.current?.repairShelter(false);
              showToast('Emergency field patch applied (+45% shelter integrity). Scavenge scrap for full repair.');
            }
          }}
          onTriggerHordeAttack={() => {
            setActiveModal(null);
            engineRef.current?.triggerShelterHordeAttack();
          }}
          onRestAndHeal={() => {
            engineRef.current?.restAtShelter();
            showToast('Crew rested at Outpost Haven. Health & Stamina restored (+6 hours).');
            setActiveModal(null);
          }}
          onCureCrew={(crewId) => {
            if (consumeItem('hospital_antidote', 1)) {
              engineRef.current?.cureCrewById(crewId);
              gameAudio.playMissionComplete();
              const c = CHARACTERS.find((ch) => ch.id === crewId);
              showToast(`${c?.name || 'Survivor'} permanently cured!`);
              advanceMission('cure', 1);
            }
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* STORY & SUPPLY SCAVENGING MISSIONS MODAL */}
      {(activeModal === 'missions' || pendingChoiceMission) && (
        <MissionModal
          currentMissionIndex={gameState.currentMissionIndex}
          missionProgress={gameState.missionProgress}
          storyChoices={gameState.storyChoices}
          pendingChoiceMission={pendingChoiceMission}
          activeSupplyMissionId={gameState.activeSupplyMissionId || null}
          supplyMissionProgress={gameState.supplyMissionProgress || 0}
          completedSupplyMissions={gameState.completedSupplyMissions || {}}
          onSelectSupplyMission={handleSelectSupplyMission}
          onSelectChoice={handleSelectStoryChoice}
          onClose={() => {
            setPendingChoiceMission(null);
            setActiveModal(null);
          }}
        />
      )}

      {/* REAL MULTIPLAYER & PROXIMITY VOICE MODAL */}
      {activeModal === 'multiplayer' && (
        <MultiplayerModal
          playerId={mpPlayerId}
          roomCode={mpRoomCode}
          roomName={mpRoomName}
          isPublicRoom={mpIsPublic}
          remotePlayers={remotePlayers}
          chatMessages={chatMessages}
          voiceActive={voiceActive}
          voiceMuted={voiceMuted}
          voiceChannel={settings.voiceChannel}
          voiceError={voiceError}
          roomError={mpError}
          onCreateRoom={(username, roomName, isPublic) => {
            if (!navigator.onLine) {
              setMpError('Internet connection required for Multiplayer. Solo & Story Mode work offline.');
              return;
            }
            setMpError(null);
            mpRef.current
              ?.createRoom({
                username,
                roomName,
                isPublic,
                characterId: gameState.characterId,
                customization:
                  gameState.customizations[gameState.characterId] || {
                    outfitIndex: 0,
                    hairIndex: 0,
                    accessoryIndex: 0,
                  },
              })
              .catch((e) => setMpError(String(e.message || e)));
          }}
          onJoinRoom={(username, code) => {
            if (!navigator.onLine) {
              setMpError('Internet connection required for Multiplayer. Solo & Story Mode work offline.');
              return;
            }
            setMpError(null);
            mpRef.current
              ?.joinRoom({
                code,
                username,
                characterId: gameState.characterId,
                customization:
                  gameState.customizations[gameState.characterId] || {
                    outfitIndex: 0,
                    hairIndex: 0,
                    accessoryIndex: 0,
                  },
              })
              .catch((e) => setMpError(String(e.message || e)));
          }}
          onLeaveRoom={() => {
            mpRef.current?.leaveRoom();
            setMpRoomCode(null);
            setRemotePlayers([]);
            engineRef.current?.setMultiplayerSession(false, null);
            engineRef.current?.syncRemotePlayers([]);
          }}
          onSendChat={(text) => mpRef.current?.sendChat(text)}
          onEnableOrToggleMic={() => {
            if (!voiceActive) {
              mpRef.current?.enableVoice(remotePlayers.map((p) => p.id));
            } else {
              mpRef.current?.setMicMuted(!voiceMuted);
            }
          }}
          onChangeVoiceChannel={(ch) => setSettings((s) => ({ ...s, voiceChannel: ch }))}
          onToggleMutePeer={(pid) => mpRef.current?.toggleMutePeer(pid) || false}
          onRevivePeer={(pid) => {
            mpRef.current?.revivePlayer(pid);
            showToast('Sent medical revive assist to teammate!');
          }}
          onReportPeer={(pid) => {
            mpRef.current?.reportPlayer(pid);
            showToast('Player report submitted.');
          }}
          onTriggerPackedHorde={() => {
            setActiveModal(null);
            setHasExistingSave(true);
            setScreen('playing');
            engineRef.current?.setMode('playing');
            window.setTimeout(() => {
              engineRef.current?.requestPackedHordeEscape();
            }, 220);
          }}
          onEnterWorld={() => {
            setActiveModal(null);
            setHasExistingSave(true);
            setScreen('playing');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* SETTINGS MODAL */}
      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          inGame={screen === 'playing'}
          onUpdate={(next) => setSettings(next)}
          onImportPlayerGlb={(file) => {
            engineRef.current
              ?.attachCustomPlayerGlb(file)
              .then(() => showToast(`Loaded custom 3D model: ${file.name}`))
              .catch(() => showToast('Failed to parse .glb file—ensure it is a valid GLB/GLTF model.'));
          }}
          onOpenMobileLayoutEditor={() => {
            setSettings((s) => ({ ...s, mobileControls: true }));
            setActiveModal(null);
            setCustomizingMobileLayout(true);
            showToast('Drag any button to reposition and use the bottom bar to resize.');
          }}
          onPlayIntroAgain={() => {
            gameAudio.unlock();
            setActiveModal(null);
            setOpeningIntroSnapshot(null);
            setScreen('opening_intro');
            engineRef.current?.setMode('opening_intro');
            engineRef.current?.restartOpeningIntro();
          }}
          onOpenVoiceStudio={() => setActiveModal('voice_studio')}
          onReturnToMenu={() => {
            setActiveModal(null);
            setScreen('menu');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* HUMAN VOICE STUDIO MODAL (Accessible from Settings & Character Select) */}
      {activeModal === 'voice_studio' && (
        <HumanVoiceStudioModal
          initialCharacterId={gameState.characterId}
          onVoiceUpdated={() => showToast('Human voice recording saved!')}
          onClose={() => setActiveModal('settings')}
        />
      )}

      {/* EXIT CONFIRMATION NOTICE (Browser Safe — No window.alert) */}
      {activeModal === 'exit_notice' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-sm bg-[#0e1318] border border-white/15 rounded-lg p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-white">Exit THE APOCALYPSE?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your story progress, backpack inventory, shelter upgrades, and customizations are saved automatically. You can safely close this browser tab or return to the main menu.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-xs rounded cursor-pointer"
              >
                Stay in Game
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
