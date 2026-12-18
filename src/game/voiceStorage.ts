import { VoiceSourceType } from './types';

const DB_NAME = 'the_apocalypse_voices_db_v2';
const DB_VERSION = 1;
const STORE_CUSTOM = 'custom_recordings';
const STORE_ASSET_CACHE = 'permanent_asset_cache';

export interface CustomVoiceRecord {
  key: string; // `${characterId}:${lineKey}`
  characterId: string;
  lineKey: string;
  blob: Blob;
  mimeType: string;
  actorName: string;
  recordedAt: number;
}

export interface ResolvedVoiceAudio {
  blob: Blob | null;
  source: VoiceSourceType;
  label: string;
  actorName?: string;
  /** Explicitly true when using the permanent generated neural voice asset (honest provenance — never claimed as a human recording) */
  isSynthesized: boolean;
}

export type VoiceLineKey =
  | 'intro'
  | 'combat'
  | 'shelter'
  | 'night'
  | 'opening_1'
  | 'opening_2';

export interface OpeningVoiceLineDef {
  id: string;
  characterId: string;
  speakerName: string;
  lineKey: 'opening_1' | 'opening_2';
  text: string;
  startSec: number;
  endSec: number;
  expression: 'determined' | 'fierce' | 'tense' | 'focused';
}

export const OPENING_INTRO_VOICE_LINES: OpeningVoiceLineDef[] = [
  {
    id: 'swisha_opening_1',
    characterId: 'swisha',
    speakerName: 'SWISHA',
    lineKey: 'opening_1',
    text: "EVERYONE, MOVE! WE'RE HEADING BACK TO THE SHELTER! STAY TOGETHER!",
    startSec: 42.4,
    endSec: 46.5,
    expression: 'fierce',
  },
  {
    id: 'victor_opening_1',
    characterId: 'victor',
    speakerName: 'VICTOR',
    lineKey: 'opening_1',
    text: 'The road ahead is blocked!',
    startSec: 46.8,
    endSec: 48.8,
    expression: 'tense',
  },
  {
    id: 'vincent_opening_1',
    characterId: 'vincent',
    speakerName: 'VINCENT',
    lineKey: 'opening_1',
    text: "There's another way. Follow me!",
    startSec: 49.1,
    endSec: 50.8,
    expression: 'focused',
  },
  {
    id: 'patrice_opening_1',
    characterId: 'patrice',
    speakerName: 'PATRICE',
    lineKey: 'opening_1',
    text: "Keep moving! I'll cover the back!",
    startSec: 51.1,
    endSec: 54.2,
    expression: 'fierce',
  },
  {
    id: 'samantha_opening_1',
    characterId: 'samantha',
    speakerName: 'SAMANTHA',
    lineKey: 'opening_1',
    text: "Swisha, they're getting closer!",
    startSec: 54.5,
    endSec: 56.7,
    expression: 'tense',
  },
  {
    id: 'swisha_opening_2',
    characterId: 'swisha',
    speakerName: 'SWISHA',
    lineKey: 'opening_2',
    text: 'Nobody gets left behind! MOVE!',
    startSec: 57.0,
    endSec: 59.4,
    expression: 'determined',
  },
];

let dbPromise: Promise<IDBDatabase> | null = null;
const memoryAudioCache = new Map<string, Blob>();

function openVoiceDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CUSTOM)) {
        db.createObjectStore(STORE_CUSTOM, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSET_CACHE)) {
        db.createObjectStore(STORE_ASSET_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open voice DB'));
  });
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openVoiceDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  try {
    const db = await openVoiceDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota errors
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  try {
    const db = await openVoiceDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export function getPermanentVoiceAssetUrl(characterId: string, lineKey: VoiceLineKey): string {
  return `/assets/voices/${characterId}_${lineKey}.mp3`;
}

export async function saveCustomVoiceRecording(
  characterId: string,
  lineKey: string,
  blob: Blob,
  actorName: string
): Promise<CustomVoiceRecord> {
  const key = `${characterId}:${lineKey}`;
  const rec: CustomVoiceRecord = {
    key,
    characterId,
    lineKey,
    blob,
    mimeType: blob.type || 'audio/webm',
    actorName: actorName.trim() || 'Custom Voice Recording',
    recordedAt: Date.now(),
  };
  await idbPut(STORE_CUSTOM, rec);
  return rec;
}

export async function deleteCustomVoiceRecording(
  characterId: string,
  lineKey: string
): Promise<void> {
  await idbDelete(STORE_CUSTOM, `${characterId}:${lineKey}`);
}

export async function listCustomVoiceRecordings(): Promise<Record<string, CustomVoiceRecord>> {
  const result: Record<string, CustomVoiceRecord> = {};
  try {
    const db = await openVoiceDb();
    const records = await new Promise<CustomVoiceRecord[]>((resolve) => {
      const tx = db.transaction(STORE_CUSTOM, 'readonly');
      const req = tx.objectStore(STORE_CUSTOM).getAll();
      req.onsuccess = () => resolve((req.result as CustomVoiceRecord[]) || []);
      req.onerror = () => resolve([]);
    });
    for (const r of records) {
      result[r.key] = r;
    }
  } catch {
    // Ignore
  }
  return result;
}

const ASSET_CACHE_VERSION = 'v3';
let rateLimitedUntilMs = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function loadPermanentBundledVoice(
  characterId: string,
  lineKey: VoiceLineKey
): Promise<Blob | null> {
  const key = `${characterId}:${lineKey}`;
  const dbKey = `${ASSET_CACHE_VERSION}:${key}`;

  // 1. Instant in-memory cache
  const mem = memoryAudioCache.get(key);
  if (mem) return mem;

  // 2. Permanent local IndexedDB offline cache (versioned so refreshed assets invalidate stale blobs)
  const cachedDb = await idbGet<{ key: string; blob: Blob }>(STORE_ASSET_CACHE, dbKey);
  if (cachedDb && cachedDb.blob && cachedDb.blob.size > 1000) {
    memoryAudioCache.set(key, cachedDb.blob);
    return cachedDb.blob;
  }

  // Respect temporary proxy rate-limit backoff if triggered
  if (Date.now() < rateLimitedUntilMs) {
    return null;
  }

  // 3. Permanent bundled static game asset in /public/assets/voices/ (.mp3 only to avoid redundant 404 bursts)
  const url = `/assets/voices/${characterId}_${lineKey}.mp3`;
  try {
    const res = await fetch(url, { method: 'GET' });
    if (res.status === 429) {
      rateLimitedUntilMs = Date.now() + 15000;
      return null;
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && !ct.includes('text/html')) {
      const blob = await res.blob();
      if (blob.size > 1000) {
        memoryAudioCache.set(key, blob);
        await idbPut(STORE_ASSET_CACHE, { key: dbKey, blob });
        return blob;
      }
    }
  } catch {
    // Offline or network unavailable — fall back cleanly
  }

  return null;
}

/** Gently preloads opening-movie MP3 voice assets sequentially to avoid request bursts on page load */
export function preloadOpeningIntroVoices(
  onBlobReady?: (lineId: string, blob: Blob) => void
): void {
  (async () => {
    for (const line of OPENING_INTRO_VOICE_LINES) {
      if (Date.now() < rateLimitedUntilMs) break;
      try {
        const resolved = await resolveCharacterVoiceAudio(line.characterId, line.lineKey);
        if (resolved.blob && onBlobReady) {
          onBlobReady(line.id, resolved.blob);
        }
      } catch {
        // Ignore individual asset preload errors
      }
      await sleep(140);
    }
  })();
}

const PRIORITY_GAMEPLAY_VOICE_KEYS: VoiceLineKey[] = ['intro', 'combat'];

/** Preloads only the active survivor's core voice lines gently; all other lines load on demand & cache offline */
export function preloadGameplayVoices(
  characterIds: string[],
  onBlobReady?: (cacheKey: string, blob: Blob) => void
): void {
  const activeCharId = characterIds[0];
  if (!activeCharId) return;
  (async () => {
    await sleep(350);
    for (const lineKey of PRIORITY_GAMEPLAY_VOICE_KEYS) {
      if (Date.now() < rateLimitedUntilMs) break;
      try {
        const resolved = await resolveCharacterVoiceAudio(activeCharId, lineKey);
        if (resolved.blob && onBlobReady) {
          onBlobReady(`${activeCharId}:${lineKey}`, resolved.blob);
        }
      } catch {
        // Ignore individual preload errors
      }
      await sleep(220);
    }
  })();
}

/**
 * Resolves a character's permanent voice asset with zero external API calls or runtime subscriptions:
 * 1) Optional custom user voice recording saved in Custom Voice Studio (IndexedDB)
 * 2) Permanent bundled synthesized character voice asset (/assets/voices/{characterId}_{lineKey}.mp3)
 * 3) Resilient non-robotic audio cue fallback (never silent, never robotic browser speechSynthesis)
 */
export async function resolveCharacterVoiceAudio(
  characterId: string,
  lineKey: VoiceLineKey = 'intro'
): Promise<ResolvedVoiceAudio> {
  const key = `${characterId}:${lineKey}`;

  // 1. Optional custom user voice recording override
  const customRec = await idbGet<CustomVoiceRecord>(STORE_CUSTOM, key);
  if (customRec && customRec.blob && customRec.blob.size > 500) {
    return {
      blob: customRec.blob,
      source: 'custom_recording',
      label: `Custom Voice (${customRec.actorName})`,
      actorName: customRec.actorName,
      isSynthesized: false,
    };
  }

  // 2. Permanent bundled synthesized character voice asset (offline-capable, shipped with game)
  const assetBlob = await loadPermanentBundledVoice(characterId, lineKey);
  if (assetBlob) {
    return {
      blob: assetBlob,
      source: 'permanent_synthesized',
      label: 'Synthesized Character Voice',
      isSynthesized: true,
    };
  }

  // 3. Resilient fallback cue if browser audio fetch failed
  return {
    blob: null,
    source: 'audio_cue_fallback',
    label: 'Radio Comms Audio Cue',
    isSynthesized: true,
  };
}
