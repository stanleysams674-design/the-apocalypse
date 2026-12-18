import { CharacterMusicMood, WeaponCategory, WeatherType } from './types';

// Multi-Bus Permanent Web Audio Engine for THE APOCALYPSE
// - Separate Music, Dialogue, and SFX master buses with automatic dialogue ducking
// - Real-time AnalyserNode speech envelope for 3D character mouth lip-sync
// - Original permanent compositions for Opening Cinematic, Main Menu, Exploration,
//   Zombie Encounters, Shelter Attacks, Story Missions, 11 Character Intros, Victory & Defeat
// - Permanent environmental & interaction SFX (footsteps, doors, vehicles, rain/wind/thunder,
//   sirens, zombies, shelter alarms, movement, healing & crafting)
// - Plays permanent bundled MP3 character voices (zero robotic browser speechSynthesis)

export type GameplayMusicState =
  | 'exploration_day'
  | 'exploration_night'
  | 'zombie_encounter'
  | 'shelter_attack'
  | 'story_mission';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private sfxDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private dialogueGain: GainNode | null = null;
  private dialogueBoostGain: GainNode | null = null;
  private dialogueCompressor: DynamicsCompressorNode | null = null;
  private dialogueAnalyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineNoiseSrc: AudioBufferSourceNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ambientInterval: number | null = null;
  private themeInterval: number | null = null;
  private themeStep = 0;
  private activeThemeMood: CharacterMusicMood | null = null;
  private openingScoreInterval: number | null = null;
  private openingScoreIntensity: number | null = null;
  private openingScoreStep = 0;
  private menuNightInterval: number | null = null;
  private menuNightStep = 0;

  // Dynamic gameplay music director state
  private gameplayMusicInterval: number | null = null;
  private gameplayMusicState: GameplayMusicState | null = null;
  private gameplayMusicStep = 0;

  // Live open-world weather ambience nodes (separate from cinematic intro ambience)
  private worldRainSource: AudioBufferSourceNode | null = null;
  private worldRainGain: GainNode | null = null;
  private worldWindSource: AudioBufferSourceNode | null = null;
  private worldWindGain: GainNode | null = null;
  private worldWeatherActive = false;
  private worldThunderTimer = 0;

  // Cinematic environmental ambience layer nodes
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private envCueInterval: number | null = null;
  private envCueTimers: number[] = [];
  private envActiveCues: Set<string> = new Set();

  // Active voice playback state
  private gunClipCurve: Float32Array<ArrayBuffer> | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeHtmlAudioUrl: string | null = null;
  private voiceProgressRaf: number | null = null;
  private voiceCueTimers: number[] = [];
  private isDialoguePlaying = false;
  private isVoiceDecoding = false;
  private syntheticCueMouthLevel = 0;
  private voicePlayToken = 0;
  private decodedVoiceCache = new Map<string, AudioBuffer>();
  private pendingVoice: {
    blob: Blob;
    cacheKey?: string;
    onProgress?: (progress01: number, durationSec: number) => void;
    onEnd?: () => void;
    triggeredAtMs: number;
    maxAgeMs: number;
  } | null = null;

  private sfxVol = 0.72;
  private musicVol = 0.44;
  private dialogueVol = 1.0;
  private started = false;
  private wasRunning = false;
  private listenersBound = false;
  private autoUnlockTimer: number | null = null;
  private statusListeners = new Set<(running: boolean) => void>();
  private pendingCinematicCues:
    | ('wind' | 'helicopter' | 'zombie' | 'footsteps' | 'door' | 'thunder' | 'rain')[]
    | null = null;

  constructor() {
    this.bindGlobalUnlockListeners();
    if (typeof window !== 'undefined') {
      this.unlock();
      this.startAutoResumeLoop();
    }
  }

  public subscribeAudioStatus(listener: (running: boolean) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.isAudioRunning());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyAudioStatus() {
    const running = this.isAudioRunning();
    for (const listener of this.statusListeners) {
      try {
        listener(running);
      } catch {
        // ignore listener errors
      }
    }
  }

  private bindGlobalUnlockListeners() {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;
    const onGesture = () => {
      if (this.ctx && this.ctx.state === 'running') return;
      this.unlock();
    };
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'mousedown',
      'click',
      'touchstart',
      'touchend',
      'keydown',
      'focus',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        () => {
          if (!this.ctx) return;
          if (document.hidden) {
            if (this.ctx.state === 'running') {
              this.ctx.suspend().catch(() => {});
            }
          } else if (this.wasRunning && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        },
        { passive: true }
      );
    }
  }

  private startAutoResumeLoop() {
    if (this.autoUnlockTimer !== null || typeof window === 'undefined') return;
    this.autoUnlockTimer = window.setInterval(() => {
      if (!this.ctx) {
        this.unlock();
        return;
      }
      if (this.ctx.state === 'running') {
        if (!this.wasRunning) {
          this.onAudioResumed();
        }
        if (this.autoUnlockTimer !== null) {
          window.clearInterval(this.autoUnlockTimer);
          this.autoUnlockTimer = null;
        }
        return;
      }
      this.ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === 'running' && !this.wasRunning) {
            this.onAudioResumed();
          }
        })
        .catch(() => {});
    }, 240);
  }

  private onAudioResumed() {
    this.wasRunning = true;
    if (this.autoUnlockTimer !== null) {
      window.clearInterval(this.autoUnlockTimer);
      this.autoUnlockTimer = null;
    }
    this.notifyAudioStatus();
    this.flushPendingVoice();
    if (this.pendingCinematicCues) {
      const cues = [...this.pendingCinematicCues];
      this.startCinematicAmbience(cues);
    }
    if (this.openingScoreIntensity !== null) {
      const lvl = this.openingScoreIntensity as 0 | 1 | 2 | 3 | 4;
      this.openingScoreIntensity = null;
      this.startOpeningIntroScore(lvl);
    } else if (this.activeThemeMood !== null) {
      const mood = this.activeThemeMood;
      this.stopCharacterTheme();
      this.startCharacterTheme(mood);
    } else if (this.menuNightInterval !== null) {
      this.stopMainMenuNightScore();
      this.startMainMenuNightScore();
    } else if (this.gameplayMusicState !== null) {
      const state = this.gameplayMusicState;
      this.stopGameplayMusic();
      this.startGameplayMusic(state);
    }
  }

  public unlock() {
    this.bindGlobalUnlockListeners();
    if (this.started && this.ctx) {
      if (this.ctx.state !== 'running') {
        this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === 'running') {
              if (!this.wasRunning) this.onAudioResumed();
              else this.flushPendingVoice();
            }
          })
          .catch(() => {});
      } else {
        if (!this.wasRunning) this.onAudioResumed();
        else this.flushPendingVoice();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      // SFX bus -> SFX ducking node -> destination
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.sfxDuckGain = this.ctx.createGain();
      this.sfxDuckGain.gain.value = 1.0;
      this.sfxGain.connect(this.sfxDuckGain);
      this.sfxDuckGain.connect(this.ctx.destination);

      // Music bus -> Music ducking node -> destination
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.musicDuckGain = this.ctx.createGain();
      this.musicDuckGain.gain.value = 1.0;
      this.musicGain.connect(this.musicDuckGain);
      this.musicDuckGain.connect(this.ctx.destination);

      // Dialogue bus -> Clean Vocal Boost (+5.6 dB) -> Gentle Compressor -> Dialogue Master Gain -> AnalyserNode -> destination
      this.dialogueBoostGain = this.ctx.createGain();
      this.dialogueBoostGain.gain.value = 1.9;
      this.dialogueCompressor = this.ctx.createDynamicsCompressor();
      this.dialogueCompressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.dialogueCompressor.knee.setValueAtTime(10, this.ctx.currentTime);
      this.dialogueCompressor.ratio.setValueAtTime(2.4, this.ctx.currentTime);
      this.dialogueCompressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.dialogueCompressor.release.setValueAtTime(0.12, this.ctx.currentTime);

      this.dialogueGain = this.ctx.createGain();
      this.dialogueGain.gain.value = this.dialogueVol;
      this.dialogueAnalyser = this.ctx.createAnalyser();
      this.dialogueAnalyser.fftSize = 256;
      this.dialogueAnalyser.smoothingTimeConstant = 0.55;
      this.analyserData = new Uint8Array(new ArrayBuffer(this.dialogueAnalyser.fftSize));

      this.dialogueBoostGain.connect(this.dialogueCompressor);
      this.dialogueCompressor.connect(this.dialogueGain);
      this.dialogueGain.connect(this.dialogueAnalyser);
      this.dialogueAnalyser.connect(this.ctx.destination);

      // Shared 2.5s white noise buffer for gunfire, wind, rain, doors, footsteps & thunder
      const len = Math.floor(this.ctx.sampleRate * 2.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Silent 1-sample warm-up ping for iOS Safari & Android Chrome audio unlock
      const silentBuf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const silentSrc = this.ctx.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(this.ctx.destination);
      silentSrc.start(0);

      this.started = true;
      this.ctx.onstatechange = () => {
        if (this.ctx?.state === 'running') {
          if (!this.wasRunning) this.onAudioResumed();
          else this.notifyAudioStatus();
        } else {
          this.wasRunning = false;
          this.notifyAudioStatus();
        }
      };
      this.startAmbientDrone();

      if (this.ctx.state !== 'running') {
        this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === 'running') {
              this.onAudioResumed();
            }
          })
          .catch(() => {});
      } else {
        this.onAudioResumed();
      }
    } catch {
      // AudioContext unavailable
    }
  }

  public setVolumes(sfx: number, music: number, dialogue?: number) {
    // Sound is always enabled: enforce minimum audible floors across every bus
    this.sfxVol = Math.max(0.25, Math.min(1, sfx));
    this.musicVol = Math.max(0.20, Math.min(1, music));
    if (typeof dialogue === 'number') {
      this.dialogueVol = Math.max(0.55, Math.min(1, dialogue));
    }
    const now = this.ctx?.currentTime ?? 0;
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.04);
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.04);
    if (this.dialogueGain) this.dialogueGain.gain.setTargetAtTime(this.dialogueVol, now, 0.04);
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.volume = this.dialogueVol;
    }
  }

  public getVolumes() {
    return {
      sfx: this.sfxVol,
      music: this.musicVol,
      dialogue: this.dialogueVol,
    };
  }

  /** Smoothly lowers background music & SFX whenever a character speaks */
  private setDialogueDucking(speaking: boolean) {
    this.isDialoguePlaying = speaking;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.musicDuckGain) {
      this.musicDuckGain.gain.cancelScheduledValues(now);
      this.musicDuckGain.gain.setTargetAtTime(speaking ? 0.04 : 1.0, now, speaking ? 0.05 : 0.42);
    }
    if (this.sfxDuckGain) {
      this.sfxDuckGain.gain.cancelScheduledValues(now);
      this.sfxDuckGain.gain.setTargetAtTime(speaking ? 0.06 : 1.0, now, speaking ? 0.05 : 0.38);
    }
  }

  /** Real-time 0..1 vocal amplitude for 3D character mouth/jaw lip-sync */
  public getVoiceMouthLevel(): number {
    if (!this.isDialoguePlaying) return 0;
    if (this.syntheticCueMouthLevel > 0.01) {
      return Math.min(1, this.syntheticCueMouthLevel);
    }
    if (!this.dialogueAnalyser || !this.analyserData) return 0;
    this.dialogueAnalyser.getByteTimeDomainData(this.analyserData);
    let sumSq = 0;
    for (let i = 0; i < this.analyserData.length; i++) {
      const v = (this.analyserData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.analyserData.length);
    return Math.min(1, Math.max(0, (rms - 0.012) * 5.2));
  }

  public isVoicePlaying(): boolean {
    return (
      this.isDialoguePlaying ||
      this.isVoiceDecoding ||
      this.activeVoiceSource !== null ||
      (this.activeHtmlAudio !== null && !this.activeHtmlAudio.paused && !this.activeHtmlAudio.ended)
    );
  }

  public isAudioRunning(): boolean {
    return Boolean(this.started && this.ctx && this.ctx.state === 'running');
  }

  // --- Gameplay Ambient Drone (paused automatically when character/opening/menu score is playing) ---
  private startAmbientDrone() {
    if (!this.ctx || !this.musicGain) return;
    if (this.ambientInterval) window.clearInterval(this.ambientInterval);

    const notes = [55, 65.41, 49, 61.74]; // A1, C2, G1, B1
    let step = 0;

    const triggerPad = () => {
      if (
        !this.ctx ||
        !this.musicGain ||
        this.ctx.state !== 'running' ||
        this.musicVol <= 0.01 ||
        this.activeThemeMood !== null ||
        this.openingScoreIntensity !== null ||
        this.menuNightInterval !== null ||
        this.gameplayMusicState !== null
      ) {
        return;
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(notes[step % notes.length], now);
      step++;

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, now);
      filter.frequency.exponentialRampToValueAtTime(95, now + 4.2);

      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.11, now + 1.4);
      env.gain.exponentialRampToValueAtTime(0.001, now + 4.4);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + 4.5);
    };

    triggerPad();
    this.ambientInterval = window.setInterval(triggerPad, 4500);
  }

  // =========================================================================
  // CINEMATIC CHARACTER ORCHESTRAL MUSIC SCORES (11 UNIQUE CHARACTER THEMES)
  // =========================================================================

  private playOrchestralChord(
    freqs: number[],
    duration: number,
    volume: number,
    type: OscillatorType = 'sawtooth',
    cutoff = 620,
    attack = 0.55
  ) {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.65, now);
    filter.frequency.linearRampToValueAtTime(cutoff, now + attack);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.45), now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0008, now);
    env.gain.linearRampToValueAtTime(volume, now + attack);
    env.gain.setValueAtTime(volume * 0.88, now + Math.max(attack + 0.1, duration * 0.65));
    env.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    filter.connect(env);
    env.connect(this.musicGain);

    for (const f of freqs) {
      // Warm detuned double-string section per note
      [-4.5, 4.5].forEach((cents) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.detune.value = cents;
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + duration + 0.08);
      });
    }
  }

  private playPianoNote(freq: number, delay: number, duration: number, volume = 0.14) {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(freq * 2, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + duration);

    env.gain.setValueAtTime(0.0008, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.018);
    env.gain.exponentialRampToValueAtTime(volume * 0.28, t + duration * 0.4);
    env.gain.exponentialRampToValueAtTime(0.0008, t + duration);

    osc.connect(filter);
    oscHarm.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(t);
    oscHarm.start(t);
    osc.stop(t + duration + 0.06);
    oscHarm.stop(t + duration + 0.06);
  }

  private playCinematicDrum(delay: number, pitch = 78, volume = 0.24) {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, t + 0.26);
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.4);

    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(260, t);
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(volume * 0.35, t);
      nEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      n.connect(lp);
      lp.connect(nEnv);
      nEnv.connect(this.musicGain);
      n.start(t);
      n.stop(t + 0.16);
    }
  }

  private playPluckNote(freq: number, delay: number, volume = 0.13) {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 2.2, t);
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public stopCharacterTheme() {
    if (this.themeInterval) {
      window.clearInterval(this.themeInterval);
      this.themeInterval = null;
    }
    this.activeThemeMood = null;
    this.themeStep = 0;
  }

  public startCharacterTheme(mood: CharacterMusicMood) {
    this.unlock();
    this.stopGameplayMusic();
    this.stopOpeningIntroScore();
    this.stopMainMenuNightScore();
    this.stopCharacterTheme();
    this.activeThemeMood = mood;
    this.themeStep = 0;

    const triggerBar = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVol <= 0.01) {
        return;
      }
      const step = this.themeStep++;

      switch (mood) {
        case 'heroic_swisha': {
          // Swisha: Powerful heroic & emotional D-minor orchestral brass/strings + deep drums
          const prog = [
            [73.42, 146.83, 220.0, 293.66], // Dm
            [58.27, 116.54, 174.61, 233.08], // Bb
            [65.41, 130.81, 196.0, 261.63], // C
            [55.0, 110.0, 164.81, 220.0], // Am
          ];
          this.playOrchestralChord(prog[step % prog.length], 2.55, 0.14, 'sawtooth', 780, 0.5);
          this.playCinematicDrum(0, 62, 0.24);
          this.playCinematicDrum(1.15, 58, 0.18);
          this.playPianoNote(prog[step % prog.length][3] * 2, 0.25, 1.8, 0.09);
          break;
        }
        case 'runner_victor': {
          // Victor: Energetic, fast-paced driving ostinato + punchy percussion
          const bass = [82.41, 98.0, 110.0, 98.0];
          const root = bass[step % bass.length];
          this.playOrchestralChord([root, root * 1.5], 1.15, 0.1, 'sawtooth', 920, 0.12);
          for (let i = 0; i < 4; i++) {
            this.playPluckNote(root * (i % 2 === 0 ? 4 : 3), i * 0.28, 0.12);
          }
          this.playCinematicDrum(0, 88, 0.22);
          this.playCinematicDrum(0.56, 74, 0.17);
          this.playCinematicDrum(0.84, 96, 0.15);
          break;
        }
        case 'mysterious_vincent': {
          // Vincent: Mysterious electronic pulses + intelligent minor-9th orchestral strings
          const prog = [
            [65.41, 155.56, 196.0, 293.66], // Cm9
            [61.74, 146.83, 185.0, 277.18], // Bm9
            [55.0, 130.81, 164.81, 246.94], // Am9
          ];
          const ch = prog[step % prog.length];
          this.playOrchestralChord(ch, 2.5, 0.11, 'triangle', 680, 0.65);
          [0, 0.45, 0.9, 1.35, 1.8].forEach((d, idx) => {
            this.playPianoNote(ch[(idx % 3) + 1] * 2, d, 0.7, 0.075);
          });
          break;
        }
        case 'adventure_maryjane': {
          // Maryjane: Warm atmospheric adventure strings & shimmering melodic piano
          const prog = [
            [87.31, 174.61, 220.0, 261.63], // Fmaj
            [98.0, 196.0, 246.94, 293.66], // Gmaj
            [110.0, 164.81, 220.0, 261.63], // Am
          ];
          const ch = prog[step % prog.length];
          this.playOrchestralChord(ch, 2.55, 0.12, 'triangle', 740, 0.55);
          this.playPianoNote(ch[2] * 2, 0.1, 1.3, 0.1);
          this.playPianoNote(ch[3] * 2, 0.9, 1.2, 0.085);
          this.playCinematicDrum(0, 72, 0.12);
          break;
        }
        case 'urban_shiesty': {
          // Shiesty: Dark, suspenseful brooding sub-bass & minimal urban beat
          const bass = [49.0, 49.0, 58.27, 46.25];
          const root = bass[step % bass.length];
          this.playOrchestralChord([root, root * 2, root * 2.4], 2.2, 0.11, 'sawtooth', 420, 0.35);
          this.playCinematicDrum(0, 56, 0.24);
          this.playCinematicDrum(0.95, 68, 0.14);
          this.playPluckNote(root * 6, 1.4, 0.09);
          break;
        }
        case 'defender_patrice': {
          // Patrice: Powerful taiko percussion & heroic brass-like low chord swells
          const prog = [
            [55.0, 110.0, 164.81, 220.0], // A5 heroic
            [65.41, 130.81, 196.0, 261.63], // C5
            [73.42, 146.83, 220.0, 293.66], // D5
          ];
          this.playOrchestralChord(prog[step % prog.length], 2.1, 0.14, 'sawtooth', 840, 0.28);
          this.playCinematicDrum(0, 58, 0.28);
          this.playCinematicDrum(0.5, 64, 0.2);
          this.playCinematicDrum(1.0, 54, 0.26);
          this.playCinematicDrum(1.5, 70, 0.18);
          break;
        }
        case 'rooftop_pranyx': {
          // Prany X: High-tension suspended strings & steady heartbeat pulse
          const prog = [
            [73.42, 164.81, 220.0, 311.13], // Dsus tension
            [65.41, 146.83, 196.0, 293.66], // Csus2
          ];
          this.playOrchestralChord(prog[step % prog.length], 2.6, 0.11, 'sawtooth', 540, 0.7);
          this.playCinematicDrum(0, 54, 0.16);
          this.playCinematicDrum(0.32, 50, 0.12);
          this.playPianoNote(587.33, 1.2, 1.3, 0.07);
          break;
        }
        case 'comedic_mk': {
          // MK: Light humorous playful groove for first 3 bars, transitioning back into dark suspense!
          if (step < 3) {
            const notes = [261.63, 329.63, 392.0, 349.23, 329.63, 293.66];
            this.playPluckNote(notes[(step * 2) % notes.length], 0, 0.14);
            this.playPluckNote(notes[(step * 2 + 1) % notes.length], 0.38, 0.13);
            this.playPluckNote(notes[(step * 2 + 2) % notes.length] * 1.25, 0.78, 0.12);
            this.playPluckNote(130.81, 1.15, 0.11);
          } else {
            // Dramatic transition back into apocalypse suspense
            this.playOrchestralChord([55.0, 110.0, 155.56, 207.65], 2.4, 0.12, 'sawtooth', 460, 0.6);
            this.playCinematicDrum(0, 58, 0.2);
          }
          break;
        }
        case 'warehouse_lewis': {
          // Lewis: Low, thoughtful C-minor cello & muted executive piano
          const prog = [
            [65.41, 130.81, 155.56, 196.0], // Cm
            [51.91, 103.83, 155.56, 207.65], // Ab
            [58.27, 116.54, 174.61, 233.08], // Bb
          ];
          const ch = prog[step % prog.length];
          this.playOrchestralChord(ch, 2.6, 0.11, 'triangle', 480, 0.7);
          this.playPianoNote(ch[2] * 2, 0.2, 1.5, 0.09);
          this.playPianoNote(ch[3] * 2, 1.2, 1.2, 0.08);
          break;
        }
        case 'tense_abigail': {
          // Abigail: Emotional, tense orchestral strings with poignant minor-2nd tension
          const prog = [
            [69.3, 138.59, 164.81, 207.65], // C#m
            [61.74, 123.47, 164.81, 196.0], // Bm tension
            [55.0, 110.0, 164.81, 220.0], // Am
          ];
          const ch = prog[step % prog.length];
          this.playOrchestralChord(ch, 2.55, 0.13, 'sawtooth', 690, 0.55);
          this.playPianoNote(ch[3] * 2, 0.35, 1.8, 0.095);
          this.playCinematicDrum(0, 60, 0.16);
          break;
        }
        case 'hopeful_samantha': {
          // Samantha: Emotional piano & warm orchestral strings resolving to hopeful major-7th
          const prog = [
            [87.31, 174.61, 220.0, 261.63], // F
            [65.41, 130.81, 196.0, 246.94], // Cmaj7
            [73.42, 146.83, 220.0, 261.63], // Dm7
            [87.31, 174.61, 220.0, 329.63], // Fmaj7 hopeful lift!
          ];
          const ch = prog[step % prog.length];
          this.playOrchestralChord(ch, 2.7, 0.11, 'triangle', 760, 0.7);
          this.playPianoNote(ch[2] * 2, 0.05, 1.6, 0.13);
          this.playPianoNote(ch[3] * 2, 0.65, 1.5, 0.12);
          this.playPianoNote(ch[1] * 4, 1.35, 1.4, 0.1);
          break;
        }
      }
    };

    const barMs = mood === 'runner_victor' ? 1150 : mood === 'comedic_mk' ? 1600 : 2350;
    triggerBar();
    this.themeInterval = window.setInterval(triggerBar, barMs);
  }

  /** Triumphant squad-assembly confirmation chord swell */
  public playConfirmSquadTheme() {
    this.unlock();
    this.stopCharacterTheme();
    this.playCinematicTransition();
    this.playOrchestralChord([73.42, 146.83, 220.0, 293.66, 369.99], 4.4, 0.17, 'sawtooth', 960, 0.8);
    this.playCinematicDrum(0.05, 58, 0.3);
    this.playCinematicDrum(1.4, 62, 0.24);
    this.playPianoNote(587.33, 0.5, 2.4, 0.12);
    this.playPianoNote(739.99, 1.4, 2.6, 0.13);
    this.playPianoNote(880.0, 2.3, 2.6, 0.14);
  }

  // =========================================================================
  // CINEMATIC ENVIRONMENTAL AMBIENCE & SOUND EFFECTS
  // =========================================================================

  public stopCinematicAmbience(preservePending = false) {
    if (!preservePending) {
      this.pendingCinematicCues = null;
    }
    if (this.envCueInterval) {
      window.clearInterval(this.envCueInterval);
      this.envCueInterval = null;
    }
    for (const id of this.envCueTimers) {
      window.clearTimeout(id);
    }
    this.envCueTimers = [];
    this.envActiveCues.clear();
    if (this.windLfo) {
      try {
        this.windLfo.stop();
        this.windLfo.disconnect();
      } catch {
        // ignore
      }
      this.windLfo = null;
    }
    if (this.windSource) {
      try {
        this.windSource.stop();
        this.windSource.disconnect();
      } catch {
        // ignore
      }
      this.windSource = null;
      this.windGain = null;
    }
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // ignore
      }
      this.rainSource = null;
      this.rainGain = null;
    }
  }

  public startCinematicAmbience(
    cues: ('wind' | 'helicopter' | 'zombie' | 'footsteps' | 'door' | 'thunder' | 'rain')[]
  ) {
    this.pendingCinematicCues = [...cues];
    this.unlock();
    this.stopCinematicAmbience(true);
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;

    cues.forEach((c) => this.envActiveCues.add(c));
    const now = this.ctx.currentTime;

    // Continuous howling wind through ruined towers
    if (this.envActiveCues.has('wind')) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now);
      bp.Q.value = 3.2;

      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.18;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);
      lfo.start(now);
      this.windLfo = lfo;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.8);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      this.windSource = src;
      this.windGain = g;
    }

    // Continuous subtle rain layer
    if (this.envActiveCues.has('rain')) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1900, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5200, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.9);
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      this.rainSource = src;
      this.rainGain = g;
    }

    // Initial scene-establishing one-shot SFX
    if (this.envActiveCues.has('door')) {
      this.envCueTimers.push(window.setTimeout(() => this.playDoorCreak(), 450));
    }
    if (this.envActiveCues.has('helicopter')) {
      this.envCueTimers.push(window.setTimeout(() => this.playDistantHelicopter(), 900));
    }

    let tickCount = 0;
    this.envCueInterval = window.setInterval(() => {
      tickCount++;
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this.envActiveCues.has('footsteps') && tickCount <= 6) {
        this.playCinematicFootstep();
      }
      if (this.envActiveCues.has('zombie') && tickCount % 4 === 2) {
        this.playDistantZombieEcho();
      }
      if (this.envActiveCues.has('thunder') && tickCount === 5) {
        this.playThunder();
      }
      if (this.envActiveCues.has('helicopter') && tickCount % 5 === 4) {
        this.playDistantHelicopter();
      }
    }, 950);
  }

  public playCinematicTransition() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  public playDistantHelicopter() {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 10; i++) {
      const t = now + i * 0.14;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(165, t);
      const env = this.ctx.createGain();
      const arc = Math.sin((i / 9) * Math.PI);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.08 * arc + 0.01, t + 0.03);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(lp);
      lp.connect(env);
      env.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.13);
    }
  }

  public playDistantZombieEcho() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(96, now);
    osc.frequency.linearRampToValueAtTime(64, now + 0.72);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.Q.value = 3.0;
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.075, now + 0.15);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.78);
    osc.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  public playCinematicFootstep() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    this.playFootstep(false, false);
    // Subtle clothing movement rustle layered with step
    if (this.noiseBuffer) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, now);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.025, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(bp);
      bp.connect(env);
      env.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.14);
    }
  }

  public playDoorCreak() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.25);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.52);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(460, now);
    bp.Q.value = 4.5;
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.07, now + 0.08);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    osc.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  // =========================================================================
  // VOICE AUDIO PLAYBACK (REAL HUMAN FILES/RECORDINGS OR CACHED PLACEHOLDER BLOBS)
  // =========================================================================

  public hasPendingVoice(): boolean {
    return this.pendingVoice !== null;
  }

  public stopCharacterVoicePreview(preservePending = false) {
    this.voicePlayToken++;
    this.isVoiceDecoding = false;
    if (!preservePending) {
      const dropped = this.pendingVoice;
      this.pendingVoice = null;
      if (dropped?.onEnd) {
        try {
          dropped.onEnd();
        } catch {
          // ignore
        }
      }
    }
    if (this.voiceProgressRaf) {
      cancelAnimationFrame(this.voiceProgressRaf);
      this.voiceProgressRaf = null;
    }
    for (const id of this.voiceCueTimers) {
      window.clearTimeout(id);
    }
    this.voiceCueTimers = [];
    this.syntheticCueMouthLevel = 0;

    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // ignore
      }
      this.activeVoiceSource = null;
    }

    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.src = '';
      } catch {
        // ignore
      }
      this.activeHtmlAudio = null;
    }
    if (this.activeHtmlAudioUrl) {
      URL.revokeObjectURL(this.activeHtmlAudioUrl);
      this.activeHtmlAudioUrl = null;
    }

    this.setDialogueDucking(false);
  }

  /** Returns true if the preloaded AudioBuffer for cacheKey is decoded and ready */
  public hasDecodedVoice(cacheKey: string): boolean {
    return this.decodedVoiceCache.has(cacheKey);
  }

  /** Pre-decodes a permanent voice MP3 blob into an AudioBuffer for zero-latency playback */
  public async preloadVoiceBlob(cacheKey: string, blob: Blob): Promise<void> {
    if (!cacheKey || this.decodedVoiceCache.has(cacheKey)) return;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx) return;
    try {
      const arrayBuf = await blob.arrayBuffer();
      if (arrayBuf.byteLength < 500) return;
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      this.decodedVoiceCache.set(cacheKey, decoded);
    } catch {
      // Will decode on demand or use HTMLAudioElement fallback
    }
  }

  /** Plays an already-decoded voice buffer synchronously with 0ms async delay */
  public playCachedVoiceSync(
    cacheKey: string,
    onProgress?: (progress01: number, durationSec: number) => void,
    onEnd?: () => void
  ): boolean {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const audioBuffer = this.decodedVoiceCache.get(cacheKey);
    if (!audioBuffer || (!this.dialogueBoostGain && !this.dialogueGain)) return false;

    this.stopCharacterVoicePreview();
    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.dialogueBoostGain || this.dialogueGain!);

    this.activeVoiceSource = source;
    this.setDialogueDucking(true);

    const startTime = this.ctx.currentTime;
    const duration = Math.max(0.25, audioBuffer.duration);

    const trackProgress = () => {
      if (!this.ctx || this.activeVoiceSource !== source) return;
      const elapsed = this.ctx.currentTime - startTime;
      const p = Math.max(0, Math.min(1, elapsed / duration));
      onProgress?.(p, duration);
      if (p < 1) {
        this.voiceProgressRaf = requestAnimationFrame(trackProgress);
      }
    };

    source.onended = () => {
      if (this.activeVoiceSource === source) {
        this.activeVoiceSource = null;
        if (this.voiceProgressRaf) {
          cancelAnimationFrame(this.voiceProgressRaf);
          this.voiceProgressRaf = null;
        }
        this.setDialogueDucking(false);
        onProgress?.(1, duration);
        onEnd?.();
      }
    };

    source.start(0);
    this.voiceProgressRaf = requestAnimationFrame(trackProgress);
    return true;
  }

  /** If a spoken line was triggered while browser autoplay blocked audio, play it immediately upon unlock */
  private flushPendingVoice() {
    const pending = this.pendingVoice;
    if (!pending) return;
    this.pendingVoice = null;
    const ageMs = performance.now() - pending.triggeredAtMs;
    if (ageMs <= pending.maxAgeMs) {
      this.playVoiceAudioBlob(
        pending.blob,
        pending.onProgress,
        pending.onEnd,
        pending.cacheKey
      ).catch(() => {
        pending.onEnd?.();
      });
    } else {
      pending.onEnd?.();
    }
  }

  /**
   * Plays a permanent bundled character voice MP3 or custom recording Blob through the boosted
   * Dialogue bus with automatic music/SFX ducking & real-time lip-sync analyser.
   * Never hangs when browser autoplay policy temporarily suspends AudioContext.
   */
  public async playVoiceAudioBlob(
    blob: Blob,
    onProgress?: (progress01: number, durationSec: number) => void,
    onEnd?: () => void,
    cacheKey?: string
  ): Promise<boolean> {
    this.unlock();

    // Fast synchronous path if already decoded and AudioContext is running
    if (cacheKey && this.playCachedVoiceSync(cacheKey, onProgress, onEnd)) {
      return true;
    }

    this.stopCharacterVoicePreview();
    const token = this.voicePlayToken;
    this.isVoiceDecoding = true;

    // 1. Try Web Audio API decoding & playback (boosted + compressed Dialogue bus + live lip-sync)
    if (this.ctx && (this.dialogueBoostGain || this.dialogueGain)) {
      if (this.ctx.state !== 'running') {
        // Race resume() with a short timeout so autoplay-blocked contexts NEVER hang silently!
        await Promise.race([
          this.ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 140)),
        ]);
      }

      if (token !== this.voicePlayToken) {
        this.isVoiceDecoding = false;
        return false;
      }

      if (this.ctx.state === 'running') {
        try {
          let audioBuffer = cacheKey ? this.decodedVoiceCache.get(cacheKey) : undefined;
          if (!audioBuffer) {
            const arrayBuf = await blob.arrayBuffer();
            if (token !== this.voicePlayToken) {
              this.isVoiceDecoding = false;
              return false;
            }
            audioBuffer = await this.ctx.decodeAudioData(arrayBuf.slice(0));
            if (cacheKey) {
              this.decodedVoiceCache.set(cacheKey, audioBuffer);
            }
          }
          if (token !== this.voicePlayToken) {
            this.isVoiceDecoding = false;
            return false;
          }

          const source = this.ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(this.dialogueBoostGain || this.dialogueGain!);

          this.isVoiceDecoding = false;
          this.activeVoiceSource = source;
          this.setDialogueDucking(true);

          const startTime = this.ctx.currentTime;
          const duration = Math.max(0.25, audioBuffer.duration);

          const trackProgress = () => {
            if (!this.ctx || this.activeVoiceSource !== source) return;
            const elapsed = this.ctx.currentTime - startTime;
            const p = Math.max(0, Math.min(1, elapsed / duration));
            onProgress?.(p, duration);
            if (p < 1) {
              this.voiceProgressRaf = requestAnimationFrame(trackProgress);
            }
          };

          source.onended = () => {
            if (this.activeVoiceSource === source) {
              this.activeVoiceSource = null;
              if (this.voiceProgressRaf) {
                cancelAnimationFrame(this.voiceProgressRaf);
                this.voiceProgressRaf = null;
              }
              this.setDialogueDucking(false);
              onProgress?.(1, duration);
              onEnd?.();
            }
          };

          source.start(0);
          this.voiceProgressRaf = requestAnimationFrame(trackProgress);
          return true;
        } catch {
          // Fall through to HTMLAudioElement fallback
        }
      }
    }

    if (token !== this.voicePlayToken) {
      this.isVoiceDecoding = false;
      return false;
    }

    // 2. Fallback: HTMLAudioElement playback (also attempts playback if WebAudio is suspended)
    try {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = Math.min(1, Math.max(0.6, this.dialogueVol));
      this.activeHtmlAudio = audio;
      this.activeHtmlAudioUrl = url;
      this.setDialogueDucking(true);

      const trackHtml = () => {
        if (this.activeHtmlAudio !== audio) return;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 3.2;
        const p = Math.max(0, Math.min(1, audio.currentTime / dur));
        this.syntheticCueMouthLevel = audio.paused
          ? 0
          : 0.35 + Math.abs(Math.sin(audio.currentTime * 11.5)) * 0.45;
        onProgress?.(p, dur);
        if (!audio.paused && !audio.ended) {
          this.voiceProgressRaf = requestAnimationFrame(trackHtml);
        }
      };

      audio.onended = () => {
        if (this.activeHtmlAudio === audio) {
          this.stopCharacterVoicePreview();
          onEnd?.();
        }
      };
      audio.onerror = () => {
        if (this.activeHtmlAudio === audio) {
          this.stopCharacterVoicePreview();
          onEnd?.();
        }
      };

      await audio.play();
      this.isVoiceDecoding = false;
      if (token !== this.voicePlayToken) {
        audio.pause();
        return false;
      }
      this.voiceProgressRaf = requestAnimationFrame(trackHtml);
      return true;
    } catch {
      this.isVoiceDecoding = false;
      // Browser autoplay blocked both WebAudio & HTMLAudio until first user interaction —
      // hold this spoken line in pendingVoice so unlock() plays it immediately without firing premature onEnd!
      if (token === this.voicePlayToken) {
        this.pendingVoice = {
          blob,
          cacheKey,
          onProgress,
          onEnd,
          triggeredAtMs: performance.now(),
          maxAgeMs: 16000,
        };
      }
      if (this.activeHtmlAudio) {
        try {
          this.activeHtmlAudio.pause();
          this.activeHtmlAudio.src = '';
        } catch {
          // ignore
        }
        this.activeHtmlAudio = null;
      }
      if (this.activeHtmlAudioUrl) {
        URL.revokeObjectURL(this.activeHtmlAudioUrl);
        this.activeHtmlAudioUrl = null;
      }
      this.setDialogueDucking(false);
      if (token !== this.voicePlayToken) {
        onEnd?.();
      }
      return false;
    }
  }

  /**
   * Resilient non-robotic dialogue audio cue fallback (only used if audio decoding fails).
   * Never uses robotic speechSynthesis; ducks music cleanly & keeps subtitles/lip-sync paced.
   */
  public playDialogueAudioCue(
    durationSec = 3.2,
    onProgress?: (progress01: number, durationSec: number) => void,
    onEnd?: () => void,
    preservePending = false
  ) {
    this.unlock();
    this.stopCharacterVoicePreview(preservePending);
    const cueToken = this.voicePlayToken;
    this.setDialogueDucking(true);

    if (this.ctx && this.dialogueGain && this.dialogueVol > 0.01) {
      const now = this.ctx.currentTime;
      [220, 329.63].forEach((freq, idx) => {
        if (!this.ctx || !this.dialogueGain) return;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.07);
        env.gain.setValueAtTime(0.001, now + idx * 0.07);
        env.gain.linearRampToValueAtTime(0.11, now + idx * 0.07 + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.07 + 0.45);
        osc.connect(env);
        env.connect(this.dialogueGain);
        osc.start(now + idx * 0.07);
        osc.stop(now + idx * 0.07 + 0.5);
      });
    }

    const startMs = performance.now();
    const totalMs = Math.max(1500, durationSec * 1000);

    const step = () => {
      if (this.voicePlayToken !== cueToken) return;
      const elapsed = performance.now() - startMs;
      const p = Math.max(0, Math.min(1, elapsed / totalMs));
      this.syntheticCueMouthLevel =
        p < 0.94 ? 0.22 + Math.abs(Math.sin(elapsed * 0.014)) * 0.48 : 0;
      onProgress?.(p, durationSec);
      if (p < 1) {
        this.voiceProgressRaf = requestAnimationFrame(step);
      } else {
        this.syntheticCueMouthLevel = 0;
        this.setDialogueDucking(false);
        onEnd?.();
      }
    };
    this.voiceProgressRaf = requestAnimationFrame(step);
  }

  // =========================================================================
  // GAMEPLAY WEAPON, MOVEMENT, DOOR, VEHICLE, WEATHER & SURVIVAL SFX
  // =========================================================================

  public playFootstep(sprinting: boolean, crouching = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    const pitchJitter = 0.92 + Math.random() * 0.16;
    osc.frequency.setValueAtTime((sprinting ? 115 : crouching ? 68 : 86) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.065);
    env.gain.setValueAtTime(sprinting ? 0.13 : crouching ? 0.035 : 0.075, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.085);

    // Subtle asphalt/gravel sole crunch layer
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sprinting ? 1450 : 1050, now);
      bp.Q.value = 1.6;
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(sprinting ? 0.048 : crouching ? 0.012 : 0.026, now);
      nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      n.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.065);
    }
  }

  public playJump() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(168, now + 0.11);
    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
    this.playCrouchRustle(0.045);
  }

  public playLand(heavy = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 110 : 88, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.12);
    env.gain.setValueAtTime(heavy ? 0.22 : 0.14, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
    this.playFootstep(true, false);
  }

  public playCrouchRustle(vol = 0.038) {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(780, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(vol, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playDoorOpen() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Metallic handle latch click
    const click = this.ctx.createOscillator();
    const cEnv = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(860, now);
    click.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    cEnv.gain.setValueAtTime(0.11, now);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    click.connect(cEnv);
    cEnv.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.06);

    // Subtle hinge sweep
    const hinge = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const hEnv = this.ctx.createGain();
    hinge.type = 'sawtooth';
    hinge.frequency.setValueAtTime(160, now + 0.05);
    hinge.frequency.exponentialRampToValueAtTime(245, now + 0.28);
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 4.2;
    hEnv.gain.setValueAtTime(0.001, now + 0.05);
    hEnv.gain.linearRampToValueAtTime(0.06, now + 0.11);
    hEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    hinge.connect(bp);
    bp.connect(hEnv);
    hEnv.connect(this.sfxGain);
    hinge.start(now + 0.05);
    hinge.stop(now + 0.36);
  }

  public playDoorClose() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Solid frame thud
    const thud = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(125, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    env.gain.setValueAtTime(0.24, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    thud.connect(env);
    env.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.21);

    // Latch snap
    const latch = this.ctx.createOscillator();
    const lEnv = this.ctx.createGain();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(620, now + 0.04);
    latch.frequency.exponentialRampToValueAtTime(260, now + 0.09);
    lEnv.gain.setValueAtTime(0.1, now + 0.04);
    lEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    latch.connect(lEnv);
    lEnv.connect(this.sfxGain);
    latch.start(now + 0.04);
    latch.stop(now + 0.11);
  }

  public playVehicleIgnition() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Starter crank pulses -> roaring V8 engine bark!
    [0, 0.11, 0.22].forEach((offset) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(66, now + offset);
      osc.frequency.linearRampToValueAtTime(94, now + offset + 0.08);
      lp.type = 'lowpass';
      lp.frequency.value = 360;
      env.gain.setValueAtTime(0.11, now + offset);
      env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
      osc.connect(lp);
      lp.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });

    // Deep V8 dual-oscillator roar swell on catch
    const rev1 = this.ctx.createOscillator();
    const rev2 = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const rEnv = this.ctx.createGain();
    rev1.type = 'sawtooth';
    rev2.type = 'sawtooth';
    rev1.frequency.setValueAtTime(48, now + 0.31);
    rev1.frequency.exponentialRampToValueAtTime(148, now + 0.52);
    rev1.frequency.exponentialRampToValueAtTime(58, now + 1.02);
    rev2.frequency.setValueAtTime(72, now + 0.31);
    rev2.frequency.exponentialRampToValueAtTime(222, now + 0.52);
    rev2.frequency.exponentialRampToValueAtTime(86, now + 1.02);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now + 0.31);
    lp.frequency.exponentialRampToValueAtTime(840, now + 0.52);
    lp.frequency.exponentialRampToValueAtTime(260, now + 1.02);
    lp.Q.value = 2.4;
    rEnv.gain.setValueAtTime(0.001, now + 0.31);
    rEnv.gain.linearRampToValueAtTime(0.24, now + 0.44);
    rEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.06);
    rev1.connect(lp);
    rev2.connect(lp);
    lp.connect(rEnv);
    rEnv.connect(this.sfxGain);
    rev1.start(now + 0.31);
    rev2.start(now + 0.31);
    rev1.stop(now + 1.1);
    rev2.stop(now + 1.1);

    // Exhaust air bark burst
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const nBp = this.ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(240, now + 0.34);
      nBp.Q.value = 1.4;
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(0.001, now + 0.34);
      nEnv.gain.linearRampToValueAtTime(0.18, now + 0.48);
      nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      nSrc.connect(nBp);
      nBp.connect(nEnv);
      nEnv.connect(this.sfxGain);
      nSrc.start(now + 0.34);
      nSrc.stop(now + 0.96);
    }
  }

  public playZombieSnarl() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.34);
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(82, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.34);

    // Guttural throat rattle FM
    lfo.type = 'sine';
    lfo.frequency.value = 32;
    lfoGain.gain.value = 24;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.linearRampToValueAtTime(290, now + 0.34);
    bp.Q.value = 2.8;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(bp);
    sub.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    sub.start(now);
    lfo.start(now);
    osc.stop(now + 0.4);
    sub.stop(now + 0.4);
    lfo.stop(now + 0.4);

    if (this.noiseBuffer) {
      const rasp = this.ctx.createBufferSource();
      rasp.buffer = this.noiseBuffer;
      const rBp = this.ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.value = 920;
      rBp.Q.value = 2.2;
      const rEnv = this.ctx.createGain();
      rEnv.gain.setValueAtTime(0.001, now);
      rEnv.gain.linearRampToValueAtTime(0.11, now + 0.05);
      rEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      rasp.connect(rBp);
      rBp.connect(rEnv);
      rEnv.connect(this.sfxGain);
      rasp.start(now);
      rasp.stop(now + 0.36);
    }
  }

  public playInteractClick() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.055);
    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playEatDrink() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340 + idx * 120, now + offset);
      osc.frequency.exponentialRampToValueAtTime(520 + idx * 110, now + offset + 0.09);
      env.gain.setValueAtTime(0.11, now + offset);
      env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }

  public playHealMedkit() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [392.0, 493.88, 587.33].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.085);
      env.gain.setValueAtTime(0.001, now + idx * 0.085);
      env.gain.linearRampToValueAtTime(0.12, now + idx * 0.085 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.24);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.26);
    });
  }

  public playCraftUpgrade() {
    this.playRepairWeld();
  }

  private getGunSaturationCurve(): Float32Array<ArrayBuffer> {
    if (this.gunClipCurve) return this.gunClipCurve;
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * 2.8);
    }
    this.gunClipCurve = curve;
    return curve;
  }

  public playShellCasingClink(isShotgunHull = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const baseFreq = isShotgunHull
      ? 1450 + Math.random() * 250
      : 4100 + Math.random() * 950;
    // Double bounce clink (initial hit + small second bounce)
    [0, 0.065 + Math.random() * 0.03].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      const f = baseFreq * (idx === 0 ? 1 : 1.07);
      osc.frequency.setValueAtTime(f, t);
      osc2.frequency.setValueAtTime(f * 1.48, t);
      const amp = (isShotgunHull ? 0.022 : 0.038) * (idx === 0 ? 1 : 0.48);
      env.gain.setValueAtTime(0.0005, t);
      env.gain.linearRampToValueAtTime(amp, t + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0004, t + (isShotgunHull ? 0.032 : 0.052));
      osc.connect(env);
      osc2.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.06);
      osc2.stop(t + 0.06);
    });
  }

  public playWeaponFire(category: WeaponCategory, suppressed = false, indoor = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;

    if (category === 'melee') {
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1250, now);
        bp.frequency.exponentialRampToValueAtTime(320, now + 0.14);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.24, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        src.connect(bp);
        bp.connect(env);
        env.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.17);
      }
      return;
    }

    const profiles: Record<
      Exclude<WeaponCategory, 'melee'>,
      {
        crackHighHz: number;
        blastStartHz: number;
        blastEndHz: number;
        crackDur: number;
        punchStart: number;
        punchEnd: number;
        gain: number;
        tail: number;
      }
    > = {
      sidearm: {
        crackHighHz: 1850,
        blastStartHz: 3200,
        blastEndHz: 280,
        crackDur: 0.045,
        punchStart: 215,
        punchEnd: 52,
        gain: 0.44,
        tail: 0.19,
      },
      smg: {
        crackHighHz: 2100,
        blastStartHz: 3600,
        blastEndHz: 320,
        crackDur: 0.036,
        punchStart: 192,
        punchEnd: 58,
        gain: 0.36,
        tail: 0.14,
      },
      assault: {
        crackHighHz: 1650,
        blastStartHz: 3400,
        blastEndHz: 210,
        crackDur: 0.055,
        punchStart: 175,
        punchEnd: 42,
        gain: 0.5,
        tail: 0.25,
      },
      shotgun: {
        crackHighHz: 950,
        blastStartHz: 2400,
        blastEndHz: 120,
        crackDur: 0.09,
        punchStart: 142,
        punchEnd: 28,
        gain: 0.66,
        tail: 0.42,
      },
      marksman: {
        crackHighHz: 1520,
        blastStartHz: 3800,
        blastEndHz: 150,
        crackDur: 0.072,
        punchStart: 168,
        punchEnd: 32,
        gain: 0.6,
        tail: 0.38,
      },
    };

    const p = profiles[category];
    const volScale = (suppressed ? 0.48 : 1.0) * (indoor ? 1.16 : 1.0);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.getGunSaturationCurve();
    shaper.oversample = '2x';
    const busOut = this.ctx.createGain();
    busOut.gain.setValueAtTime(0.92, now);
    shaper.connect(busOut);
    busOut.connect(this.sfxGain);

    if (this.noiseBuffer) {
      // 1. Sharp supersonic muzzle crack / transient snap (first 15-45ms)
      const crackSrc = this.ctx.createBufferSource();
      crackSrc.buffer = this.noiseBuffer;
      crackSrc.playbackRate.value = 0.94 + Math.random() * 0.14;
      const crackHp = this.ctx.createBiquadFilter();
      crackHp.type = suppressed ? 'bandpass' : 'highpass';
      crackHp.frequency.setValueAtTime(suppressed ? p.crackHighHz * 0.85 : p.crackHighHz, now);
      const crackEnv = this.ctx.createGain();
      crackEnv.gain.setValueAtTime(p.gain * 1.15 * volScale, now);
      crackEnv.gain.exponentialRampToValueAtTime(
        0.001,
        now + (suppressed ? p.crackDur * 0.65 : p.crackDur)
      );
      crackSrc.connect(crackHp);
      crackHp.connect(crackEnv);
      crackEnv.connect(shaper);
      crackSrc.start(now, Math.random() * 0.6);
      crackSrc.stop(now + p.crackDur + 0.02);

      // 2. Broadband gunpowder blast & pressure roar
      const blastSrc = this.ctx.createBufferSource();
      blastSrc.buffer = this.noiseBuffer;
      blastSrc.playbackRate.value = 0.88 + Math.random() * 0.2;
      const blastFilter = this.ctx.createBiquadFilter();
      blastFilter.type = suppressed ? 'bandpass' : 'lowpass';
      blastFilter.frequency.setValueAtTime(
        suppressed ? p.blastStartHz * 0.55 : p.blastStartHz,
        now
      );
      blastFilter.frequency.exponentialRampToValueAtTime(
        suppressed ? 340 : p.blastEndHz,
        now + p.tail
      );
      const blastEnv = this.ctx.createGain();
      blastEnv.gain.setValueAtTime(p.gain * 0.95 * volScale, now);
      blastEnv.gain.exponentialRampToValueAtTime(
        0.001,
        now + (suppressed ? p.tail * 0.55 : p.tail)
      );
      blastSrc.connect(blastFilter);
      blastFilter.connect(blastEnv);
      blastEnv.connect(shaper);
      blastSrc.start(now, Math.random() * 0.8);
      blastSrc.stop(now + p.tail + 0.04);

      // 3. Multi-tap environmental reflections (tight concrete room slapback vs rolling street echo)
      const reflections = indoor
        ? [
            { delay: 0.04, dur: 0.22, freq: 860, gain: 0.25 },
            { delay: 0.095, dur: 0.3, freq: 540, gain: 0.14 },
          ]
        : [
            { delay: 0.115, dur: 0.34, freq: 520, gain: 0.13 },
            { delay: 0.245, dur: 0.48, freq: 290, gain: 0.075 },
          ];
      for (const ref of reflections) {
        const echo = this.ctx.createBufferSource();
        echo.buffer = this.noiseBuffer;
        const eFilter = this.ctx.createBiquadFilter();
        eFilter.type = 'bandpass';
        eFilter.frequency.setValueAtTime(ref.freq, now + ref.delay);
        eFilter.frequency.exponentialRampToValueAtTime(140, now + ref.delay + ref.dur);
        eFilter.Q.value = indoor ? 1.1 : 0.85;
        const eEnv = this.ctx.createGain();
        eEnv.gain.setValueAtTime(ref.gain * p.gain * volScale, now + ref.delay);
        eEnv.gain.exponentialRampToValueAtTime(0.001, now + ref.delay + ref.dur);
        echo.connect(eFilter);
        eFilter.connect(eEnv);
        eEnv.connect(this.sfxGain);
        echo.start(now + ref.delay, Math.random() * 0.5);
        echo.stop(now + ref.delay + ref.dur + 0.03);
      }
    }

    // 4. Deep chamber sub-punch (felt kick in the chest)
    const sub = this.ctx.createOscillator();
    const sEnv = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(suppressed ? p.punchStart * 1.2 : p.punchStart, now);
    sub.frequency.exponentialRampToValueAtTime(p.punchEnd, now + 0.095);
    sEnv.gain.setValueAtTime(p.gain * 0.95 * volScale, now);
    sEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    sub.connect(sEnv);
    sEnv.connect(shaper);
    sub.start(now);
    sub.stop(now + 0.135);

    // 5. Mechanical bolt / slide cycle or shotgun pump rack
    if (category === 'shotgun') {
      [
        { delay: 0.21, f0: 520, f1: 240, g: 0.11 },
        { delay: 0.3, f0: 360, f1: 680, g: 0.12 },
      ].forEach((rack) => {
        if (!this.ctx || !this.sfxGain) return;
        const t = now + rack.delay;
        const pump = this.ctx.createOscillator();
        const pEnv = this.ctx.createGain();
        pump.type = 'triangle';
        pump.frequency.setValueAtTime(rack.f0, t);
        pump.frequency.exponentialRampToValueAtTime(rack.f1, t + 0.055);
        pEnv.gain.setValueAtTime(rack.g, t);
        pEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        pump.connect(pEnv);
        pEnv.connect(this.sfxGain);
        pump.start(t);
        pump.stop(t + 0.075);
      });
    } else {
      const boltDelay = category === 'marksman' ? 0.045 : 0.024;
      const bolt = this.ctx.createOscillator();
      const bEnv = this.ctx.createGain();
      bolt.type = 'triangle';
      bolt.frequency.setValueAtTime(category === 'sidearm' ? 1680 : 1340, now + boltDelay);
      bolt.frequency.exponentialRampToValueAtTime(640, now + boltDelay + 0.032);
      bEnv.gain.setValueAtTime(0.075, now + boltDelay);
      bEnv.gain.exponentialRampToValueAtTime(0.001, now + boltDelay + 0.038);
      bolt.connect(bEnv);
      bEnv.connect(this.sfxGain);
      bolt.start(now + boltDelay);
      bolt.stop(now + boltDelay + 0.045);
    }

    // 6. Subtle delayed brass shell casing clink hitting the ground
    const clinkDelayMs = category === 'shotgun' ? 380 : 270 + Math.random() * 90;
    window.setTimeout(() => {
      this.playShellCasingClink(category === 'shotgun');
    }, clinkDelayMs);
  }

  public playReload(duration = 1.5, category: WeaponCategory = 'assault') {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const pitchBase = category === 'marksman' ? 0.85 : category === 'sidearm' ? 1.18 : 1.0;
    const stages: [number, number, number, OscillatorType][] = [
      [0.05, 840 * pitchBase, 340 * pitchBase, 'square'],
      [duration * 0.28, 360 * pitchBase, 240 * pitchBase, 'triangle'],
      [duration * 0.62, 460 * pitchBase, 740 * pitchBase, 'triangle'],
      [duration * 0.86, 1020 * pitchBase, 540 * pitchBase, 'square'],
    ];
    for (const [offset, fStart, fEnd, type] of stages) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now + offset);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + offset + 0.055);
      env.gain.setValueAtTime(type === 'square' ? 0.09 : 0.15, now + offset);
      env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.085);
    }
  }

  public playBulletImpact(surface: 'concrete' | 'metal' | 'flesh') {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    if (surface === 'metal') {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2600 + Math.random() * 850, now);
      osc.frequency.exponentialRampToValueAtTime(1080, now + 0.16);
      env.gain.setValueAtTime(0.12, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (surface === 'concrete') {
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1850 + Math.random() * 600, now);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.11, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
        src.connect(bp);
        bp.connect(env);
        env.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.08);
      }
      // Subtle occasional stone ricochet chirp
      if (Math.random() < 0.35) {
        const ric = this.ctx.createOscillator();
        const rEnv = this.ctx.createGain();
        ric.type = 'sine';
        ric.frequency.setValueAtTime(2900 + Math.random() * 900, now);
        ric.frequency.exponentialRampToValueAtTime(1350, now + 0.09);
        rEnv.gain.setValueAtTime(0.045, now);
        rEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        ric.connect(rEnv);
        rEnv.connect(this.sfxGain);
        ric.start(now);
        ric.stop(now + 0.1);
      }
    } else {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.068);
      env.gain.setValueAtTime(0.2, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  public playGrenadeThrow() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Pin pull metallic click
    const pin = this.ctx.createOscillator();
    const pEnv = this.ctx.createGain();
    pin.type = 'square';
    pin.frequency.setValueAtTime(1480, now);
    pin.frequency.exponentialRampToValueAtTime(840, now + 0.045);
    pEnv.gain.setValueAtTime(0.08, now);
    pEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    pin.connect(pEnv);
    pEnv.connect(this.sfxGain);
    pin.start(now);
    pin.stop(now + 0.06);

    // Arm throw whoosh
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now + 0.04);
      bp.frequency.exponentialRampToValueAtTime(1120, now + 0.18);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.13, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      src.connect(bp);
      bp.connect(env);
      env.connect(this.sfxGain);
      src.start(now + 0.04);
      src.stop(now + 0.22);
    }
  }

  public playGrenadeBounce() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.04);
    env.gain.setValueAtTime(0.12, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playGrenadeExplosion(indoor = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Deep shockwave sub-bass boom
    const sub = this.ctx.createOscillator();
    const sEnv = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.95);
    sEnv.gain.setValueAtTime(0.001, now);
    sEnv.gain.linearRampToValueAtTime(0.68, now + 0.016);
    sEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    sub.connect(sEnv);
    sEnv.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 1.2);

    // Blast crack + rolling dust/debris tail
    if (this.noiseBuffer) {
      const blast = this.ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(indoor ? 2600 : 1950, now);
      lp.frequency.exponentialRampToValueAtTime(115, now + 1.45);
      const bEnv = this.ctx.createGain();
      bEnv.gain.setValueAtTime(0.62, now);
      bEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
      blast.connect(lp);
      lp.connect(bEnv);
      bEnv.connect(this.sfxGain);
      blast.start(now);
      blast.stop(now + 1.6);
    }
  }

  public playSpatialZombieVocal(
    archetype: 'normal' | 'fast' | 'strong' | 'armoured' | 'special' | 'bloater' | 'boss',
    pan: number,
    distance: number
  ) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const distAtten = Math.max(0.14, Math.min(1, 1 - distance / 38));
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const rattle = this.ctx.createOscillator();
    const rattleGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    const basePitch =
      archetype === 'boss'
        ? 50
        : archetype === 'bloater'
          ? 60
          : archetype === 'strong' || archetype === 'armoured'
            ? 78
            : archetype === 'fast'
              ? 148
              : 96;
    const dur = archetype === 'bloater' || archetype === 'boss' ? 0.72 : archetype === 'fast' ? 0.42 : 0.54;

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(basePitch * (0.92 + Math.random() * 0.16), now);
    osc.frequency.linearRampToValueAtTime(basePitch * 0.64, now + dur);

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(basePitch * 0.52, now);
    sub.frequency.linearRampToValueAtTime(basePitch * 0.36, now + dur);

    // Guttural vocal cord rasp modulation
    rattle.type = 'sine';
    rattle.frequency.value = archetype === 'fast' ? 36 : 24;
    rattleGain.gain.value = archetype === 'fast' ? 22 : 15;
    rattle.connect(rattleGain);
    rattleGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      archetype === 'bloater' ? 230 : archetype === 'fast' ? 640 : 350,
      now
    );
    filter.frequency.linearRampToValueAtTime(
      archetype === 'fast' ? 420 : 210,
      now + dur
    );
    filter.Q.value = archetype === 'bloater' ? 4.0 : 2.6;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.28 * distAtten, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(env);

    // Add breathy raspy zombie throat exhale noise
    let raspSrc: AudioBufferSourceNode | null = null;
    if (this.noiseBuffer) {
      raspSrc = this.ctx.createBufferSource();
      raspSrc.buffer = this.noiseBuffer;
      const nBp = this.ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.value = archetype === 'fast' ? 1050 : 620;
      nBp.Q.value = 2.0;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.12 * distAtten, now + 0.07);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
      raspSrc.connect(nBp);
      nBp.connect(nGain);
      nGain.connect(env);
    }

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, pan)), now);
      env.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      env.connect(this.sfxGain);
    }

    osc.start(now);
    sub.start(now);
    rattle.start(now);
    raspSrc?.start(now);
    osc.stop(now + dur + 0.04);
    sub.stop(now + dur + 0.04);
    rattle.stop(now + dur + 0.04);
    raspSrc?.stop(now + dur + 0.04);
  }

  public playWeaponSwitch() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.08);
    env.gain.setValueAtTime(0.1, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playVehicleHorn() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.value = 1200;
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.14, now + 0.02);
      env.gain.setValueAtTime(0.14, now + 0.28);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(filter);
      filter.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.38);
    });
  }

  public playBrakeScreech() {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.value = 6;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.08, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playZombieGrowl(heavy = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'triangle';
    const base = heavy ? 62 : 98;
    const dur = heavy ? 0.56 : 0.44;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 0.65, now + dur);
    sub.frequency.setValueAtTime(base * 0.5, now);
    sub.frequency.linearRampToValueAtTime(base * 0.34, now + dur);

    lfo.type = 'sine';
    lfo.frequency.value = heavy ? 22 : 30;
    lfoG.gain.value = heavy ? 12 : 18;
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 240 : 410, now);
    filter.frequency.linearRampToValueAtTime(heavy ? 160 : 240, now + dur);
    filter.Q.value = 2.6;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(heavy ? 0.28 : 0.23, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    sub.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.04);
    sub.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);

    if (this.noiseBuffer) {
      const rasp = this.ctx.createBufferSource();
      rasp.buffer = this.noiseBuffer;
      const rBp = this.ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.value = heavy ? 460 : 780;
      rBp.Q.value = 1.8;
      const rEnv = this.ctx.createGain();
      rEnv.gain.setValueAtTime(0.001, now);
      rEnv.gain.linearRampToValueAtTime(0.11, now + 0.05);
      rEnv.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
      rasp.connect(rBp);
      rBp.connect(rEnv);
      rEnv.connect(this.sfxGain);
      rasp.start(now);
      rasp.stop(now + dur);
    }
  }

  public playHeavyMachineGunShot() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    // Heavy .50-cal mechanical chest punch + supersonic crack
    const thump = this.ctx.createOscillator();
    const tEnv = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(165, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.11);
    tEnv.gain.setValueAtTime(0.32, now);
    tEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thump.connect(tEnv);
    tEnv.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.13);

    if (this.noiseBuffer) {
      const blast = this.ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980, now);
      bp.frequency.exponentialRampToValueAtTime(280, now + 0.12);
      bp.Q.value = 0.9;
      const bEnv = this.ctx.createGain();
      bEnv.gain.setValueAtTime(0.28, now);
      bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      blast.connect(bp);
      bp.connect(bEnv);
      bEnv.connect(this.sfxGain);
      blast.start(now);
      blast.stop(now + 0.15);
    }
  }

  public playHitImpact() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    env.gain.setValueAtTime(0.24, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playLootPickup() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      env.gain.setValueAtTime(0.14, now + idx * 0.08);
      env.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.14);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.15);
    });
  }

  public playMissionComplete() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.1);
      env.gain.setValueAtTime(0.16, now + idx * 0.1);
      env.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.45);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + idx * 0.1);
      osc.stop(now + idx * 0.1 + 0.48);
    });
  }

  public playInfectionWarning() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [0, 0.22].forEach((offset) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, now + offset);
      osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.14);
      env.gain.setValueAtTime(0.28, now + offset);
      env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    });
  }

  public updateVehicleEngine(active: boolean, speedRatio: number, throttleLoad = 0, isHeavyV8 = false) {
    if (!this.ctx || !this.sfxGain) return;
    if (!active) {
      if (this.engineOsc) {
        try {
          this.engineOsc.stop();
          this.engineOsc.disconnect();
          this.engineOsc2?.stop();
          this.engineOsc2?.disconnect();
          this.engineSubOsc?.stop();
          this.engineSubOsc?.disconnect();
          this.engineNoiseSrc?.stop();
          this.engineNoiseSrc?.disconnect();
          this.engineFilter?.disconnect();
          this.engineGain?.disconnect();
        } catch {
          // ignore
        }
        this.engineOsc = null;
        this.engineOsc2 = null;
        this.engineSubOsc = null;
        this.engineNoiseSrc = null;
        this.engineFilter = null;
        this.engineGain = null;
      }
      return;
    }

    if (!this.engineOsc) {
      // Multi-layered V8 / Turbo Engine Roar Synth:
      // 1. Sub-cylinder rumble + 2. Primary detuned sawtooth roar + 3. Upper exhaust harmonic + 4. Looping exhaust air rumble
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const subOsc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.value = 46;
      osc2.type = 'sawtooth';
      osc2.frequency.value = 69.5; // Perfect 5th cylinder growl harmonic!
      subOsc.type = 'triangle';
      subOsc.frequency.value = 28;

      filter.type = 'lowpass';
      filter.frequency.value = 240;
      filter.Q.value = 2.6;

      gain.gain.value = 0.08;

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.52;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.78;

      osc.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      subOsc.connect(subGain);
      subGain.connect(filter);

      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        nSrc.loop = true;
        const nBp = this.ctx.createBiquadFilter();
        nBp.type = 'bandpass';
        nBp.frequency.value = 185;
        nBp.Q.value = 1.2;
        const nGain = this.ctx.createGain();
        nGain.gain.value = 0.34;
        nSrc.connect(nBp);
        nBp.connect(nGain);
        nGain.connect(filter);
        nSrc.start();
        this.engineNoiseSrc = nSrc;
      }

      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start();
      osc2.start();
      subOsc.start();
      this.engineOsc = osc;
      this.engineOsc2 = osc2;
      this.engineSubOsc = subOsc;
      this.engineFilter = filter;
      this.engineGain = gain;
    }

    if (this.engineOsc && this.engineOsc2 && this.engineSubOsc && this.engineFilter && this.engineGain) {
      const clamped = Math.max(0, Math.min(1.4, Math.abs(speedRatio)));
      const load = Math.max(0, Math.min(1, throttleLoad));
      // Simulate realistic automatic gearshift RPM bands so the engine roars through gears!
      const gearBand = clamped < 0.28 ? clamped / 0.28 : clamped < 0.62 ? (clamped - 0.22) / 0.42 : (clamped - 0.42) / 0.68;
      const rpm = Math.max(0.08, Math.min(1.35, gearBand * 0.72 + clamped * 0.35 + load * 0.25));
      const baseScale = isHeavyV8 ? 0.84 : 1.0;
      const baseHz = (42 + rpm * 108) * baseScale;

      const t = this.ctx.currentTime;
      this.engineOsc.frequency.setTargetAtTime(baseHz, t, 0.055);
      this.engineOsc2.frequency.setTargetAtTime(baseHz * 1.505, t, 0.055);
      this.engineSubOsc.frequency.setTargetAtTime(baseHz * 0.5, t, 0.055);
      // Open exhaust lowpass dramatically when accelerating for a deep throaty ROAR!
      this.engineFilter.frequency.setTargetAtTime(210 + rpm * 520 + load * 340, t, 0.06);
      this.engineGain.gain.setTargetAtTime(0.08 + clamped * 0.09 + load * 0.075, t, 0.06);
    }
  }

  public playFlashlightClick() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    env.gain.setValueAtTime(0.12, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playThunder() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const duration = 2.6;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.35);
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.36, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + duration);
  }

  public playCharacterSelectStinger(confirm = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = confirm ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(confirm ? 110 : 88, now);
    osc.frequency.exponentialRampToValueAtTime(confirm ? 220 : 54, now + (confirm ? 0.36 : 0.24));
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(confirm ? 0.22 : 0.14, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, now + (confirm ? 0.42 : 0.28));
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  /** Urgent dual-tone perimeter klaxon siren for approaching zombie horde */
  public playShelterAlarm() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    for (let burst = 0; burst < 3; burst++) {
      const start = now + burst * 0.62;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, start);
      osc.frequency.linearRampToValueAtTime(780, start + 0.28);
      osc.frequency.linearRampToValueAtTime(480, start + 0.52);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980, start);
      filter.Q.value = 2.4;
      env.gain.setValueAtTime(0.001, start);
      env.gain.linearRampToValueAtTime(0.24, start + 0.05);
      env.gain.setValueAtTime(0.22, start + 0.42);
      env.gain.exponentialRampToValueAtTime(0.001, start + 0.56);
      osc.connect(filter);
      filter.connect(env);
      env.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.58);
    }
  }

  /** Deep monstrous sub-bass roar when a rare towering Boss zombie enters range or leads a raid */
  public playBossRoar() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 1.35);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(52, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.4);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 1.4);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.12);
    env.gain.setValueAtTime(0.28, now + 0.85);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.48);
    osc.connect(lp);
    sub.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 1.52);
    sub.stop(now + 1.52);
  }

  /** Crisp metallic hammering & welding cue when repairing damaged shelter gates/walls */
  public playRepairWeld() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [0, 0.14, 0.28].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640 + idx * 140, now + offset);
      osc.frequency.exponentialRampToValueAtTime(220, now + offset + 0.09);
      env.gain.setValueAtTime(0.18, now + offset);
      env.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }

  /** Heroic relief chord when Outpost Haven repels a zombie horde siege */
  public playHordeVictory() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [220, 277.18, 329.63, 440, 554.37].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.05);
      env.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  // =========================================================================
  // OPENING CINEMATIC MOVIE SCORE, SIRENS, IMPACTS & NIGHT SHELTER MENU SCORE
  // =========================================================================

  /** Deep theatrical sub-bass boom + metallic riser shimmer for THE APOCALYPSE reveal */
  public playOpeningTitleImpact() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;

    // Deep sub impact
    const sub = this.ctx.createOscillator();
    const subEnv = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 2.4);
    subEnv.gain.setValueAtTime(0.001, now);
    subEnv.gain.linearRampToValueAtTime(0.42, now + 0.04);
    subEnv.gain.exponentialRampToValueAtTime(0.0008, now + 2.6);
    sub.connect(subEnv);
    subEnv.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 2.7);

    // Brass / iron cinematic braaam overtone
    const braam = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const bEnv = this.ctx.createGain();
    braam.type = 'sawtooth';
    braam.frequency.setValueAtTime(55, now);
    braam.frequency.linearRampToValueAtTime(53.5, now + 2.2);
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(110, now + 2.3);
    bEnv.gain.setValueAtTime(0.001, now);
    bEnv.gain.linearRampToValueAtTime(0.18, now + 0.12);
    bEnv.gain.exponentialRampToValueAtTime(0.0008, now + 2.5);
    braam.connect(bp);
    bp.connect(bEnv);
    bEnv.connect(this.sfxGain);
    braam.start(now);
    braam.stop(now + 2.6);
  }

  /** Distant city emergency siren wail drifting across ruined streets */
  public playEmergencySiren(volume = 0.09) {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.linearRampToValueAtTime(760, now + 1.45);
    osc.frequency.linearRampToValueAtTime(440, now + 3.0);
    osc.frequency.linearRampToValueAtTime(720, now + 4.3);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.Q.value = 3.2;

    env.gain.setValueAtTime(0.0008, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.65);
    env.gain.setValueAtTime(volume * 0.85, now + 3.4);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 4.6);

    osc.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 4.7);
  }

  /** Heavy steel shelter gate slamming shut + crossbar lock + zombies pounding outside */
  public playHeavyGateSlam() {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;

    // Massive steel door impact
    const sub = this.ctx.createOscillator();
    const sEnv = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.72);
    sEnv.gain.setValueAtTime(0.001, now);
    sEnv.gain.linearRampToValueAtTime(0.52, now + 0.015);
    sEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    sub.connect(sEnv);
    sEnv.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.9);

    // Metallic crash noise burst
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now);
      bp.Q.value = 1.4;
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(0.38, now);
      nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      n.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.6);
    }

    // Heavy iron bolt locking clank (+0.28s)
    const clank = this.ctx.createOscillator();
    const cEnv = this.ctx.createGain();
    clank.type = 'triangle';
    clank.frequency.setValueAtTime(520, now + 0.28);
    clank.frequency.exponentialRampToValueAtTime(145, now + 0.44);
    cEnv.gain.setValueAtTime(0.24, now + 0.28);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    clank.connect(cEnv);
    cEnv.connect(this.sfxGain);
    clank.start(now + 0.28);
    clank.stop(now + 0.52);

    // Two heavy zombie fists pounding the outside steel (+0.78s and +1.26s)
    [0.78, 1.26].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const thud = this.ctx.createOscillator();
      const tEnv = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(84 - idx * 8, now + offset);
      thud.frequency.exponentialRampToValueAtTime(30, now + offset + 0.22);
      tEnv.gain.setValueAtTime(0.26, now + offset);
      tEnv.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.26);
      thud.connect(tEnv);
      tEnv.connect(this.sfxGain);
      thud.start(now + offset);
      thud.stop(now + offset + 0.28);
    });
  }

  /** Final dramatic musical impact for "THE FIGHT FOR SURVIVAL BEGINS." */
  public playFinaleImpact() {
    this.unlock();
    this.stopOpeningIntroScore();
    this.playOpeningTitleImpact();
    if (!this.ctx || !this.musicGain || this.musicVol <= 0.01) return;
    this.playOrchestralChord([55.0, 110.0, 164.81, 220.0, 329.63], 4.2, 0.16, 'sawtooth', 720, 0.25);
    this.playPianoNote(440.0, 0.15, 3.2, 0.14);
    this.playPianoNote(329.63, 1.1, 2.8, 0.11);
  }

  /** Dynamic evolving orchestral score across the 5 opening movie scenes (intensity 0..4) */
  public startOpeningIntroScore(intensity: 0 | 1 | 2 | 3 | 4) {
    this.unlock();
    this.stopMainMenuNightScore();
    this.stopCharacterTheme();
    if (this.openingScoreIntensity === intensity && this.openingScoreInterval) return;

    if (this.openingScoreInterval) {
      window.clearInterval(this.openingScoreInterval);
      this.openingScoreInterval = null;
    }
    this.openingScoreIntensity = intensity;
    this.openingScoreStep = 0;

    const triggerBar = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVol <= 0.01) {
        return;
      }
      const step = this.openingScoreStep++;

      if (intensity === 0) {
        // Title Reveal: Deep brooding sub strings + sparse haunting piano
        this.playOrchestralChord([55.0, 110.0, 164.81], 2.9, 0.11, 'sawtooth', 320, 0.9);
        if (step % 2 === 0) this.playPianoNote(440.0, 0.4, 2.1, 0.085);
      } else if (intensity === 1) {
        // Scene 1 – The City Falls: Ominous minor progression + deep pulse drums
        const prog = [
          [73.42, 146.83, 174.61, 220.0], // Dm
          [65.41, 130.81, 164.81, 196.0], // C
          [58.27, 116.54, 146.83, 174.61], // Bb
          [55.0, 110.0, 138.59, 164.81], // A
        ];
        this.playOrchestralChord(prog[step % prog.length], 2.35, 0.13, 'sawtooth', 560, 0.55);
        this.playCinematicDrum(0, 56, 0.22);
        this.playCinematicDrum(1.1, 52, 0.16);
        this.playPianoNote(prog[step % prog.length][3] * 2, 0.2, 1.5, 0.08);
      } else if (intensity === 2) {
        // Scene 2 – The Survivors: Driving chase ostinato + urgent percussion
        const roots = [73.42, 73.42, 65.41, 58.27];
        const r = roots[step % roots.length];
        this.playOrchestralChord([r, r * 1.5, r * 2, r * 2.38], 1.55, 0.13, 'sawtooth', 760, 0.22);
        for (let i = 0; i < 4; i++) {
          this.playPluckNote(r * (i % 2 === 0 ? 4 : 3), i * 0.34, 0.1);
        }
        this.playCinematicDrum(0, 68, 0.24);
        this.playCinematicDrum(0.68, 60, 0.2);
        this.playCinematicDrum(1.02, 74, 0.16);
      } else if (intensity === 3) {
        // Scene 3 & 4 – Zombie Attack & Swisha's Command: High-stakes survival action score
        const prog = [
          [73.42, 146.83, 220.0, 261.63],
          [58.27, 116.54, 174.61, 233.08],
          [65.41, 130.81, 196.0, 261.63],
          [55.0, 110.0, 164.81, 220.0],
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 1.45, 0.145, 'sawtooth', 920, 0.16);
        this.playCinematicDrum(0, 62, 0.28);
        this.playCinematicDrum(0.35, 78, 0.18);
        this.playCinematicDrum(0.7, 58, 0.26);
        this.playCinematicDrum(1.05, 84, 0.19);
        this.playPluckNote(ch[3] * 2, 0.18, 0.09);
        this.playPluckNote(ch[2] * 2, 0.88, 0.09);
      } else {
        // Scene 5 – The Escape: Soaring desperate heroic finale building toward the shelter gate!
        const prog = [
          [73.42, 146.83, 220.0, 293.66],
          [87.31, 174.61, 220.0, 349.23],
          [65.41, 130.81, 196.0, 329.63],
          [58.27, 116.54, 174.61, 293.66],
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 1.48, 0.16, 'sawtooth', 1020, 0.18);
        this.playCinematicDrum(0, 60, 0.3);
        this.playCinematicDrum(0.36, 72, 0.22);
        this.playCinematicDrum(0.72, 56, 0.28);
        this.playCinematicDrum(1.08, 76, 0.24);
        this.playPianoNote(ch[3] * 2, 0.05, 1.1, 0.11);
      }
    };

    const barMs = intensity === 0 ? 2700 : intensity === 1 ? 2250 : 1400;
    triggerBar();
    this.openingScoreInterval = window.setInterval(triggerBar, barMs);
  }

  public stopOpeningIntroScore() {
    if (this.openingScoreInterval) {
      window.clearInterval(this.openingScoreInterval);
      this.openingScoreInterval = null;
    }
    this.openingScoreIntensity = null;
    this.openingScoreStep = 0;
  }

  /** Dramatic nocturnal survival atmosphere score for the Night Shelter Main Menu */
  public startMainMenuNightScore() {
    this.unlock();
    this.stopOpeningIntroScore();
    this.stopCharacterTheme();
    if (this.menuNightInterval) return;

    this.menuNightStep = 0;
    const prog = [
      [55.0, 110.0, 164.81, 220.0], // Am
      [43.65, 87.31, 130.81, 174.61], // F
      [65.41, 130.81, 196.0, 246.94], // Cmaj7
      [49.0, 98.0, 146.83, 196.0], // G
    ];

    const triggerNightBar = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVol <= 0.01) {
        return;
      }
      const ch = prog[this.menuNightStep % prog.length];
      this.menuNightStep++;
      this.playOrchestralChord(ch, 3.3, 0.11, 'triangle', 520, 0.85);
      this.playPianoNote(ch[3] * 2, 0.15, 2.2, 0.095);
      this.playPianoNote(ch[2] * 2, 1.45, 1.8, 0.075);
      if (this.menuNightStep % 2 === 1) {
        this.playCinematicDrum(0.05, 50, 0.14);
      }
    };

    triggerNightBar();
    this.menuNightInterval = window.setInterval(triggerNightBar, 3200);
  }

  public stopMainMenuNightScore() {
    if (this.menuNightInterval) {
      window.clearInterval(this.menuNightInterval);
      this.menuNightInterval = null;
    }
    this.menuNightStep = 0;
  }

  // =========================================================================
  // PERMANENT DYNAMIC GAMEPLAY MUSIC (EXPLORATION, COMBAT, SHELTER SIEGE, STORY, VICTORY & DEFEAT)
  // =========================================================================

  public startGameplayMusic(state: GameplayMusicState) {
    if (this.gameplayMusicState === state && this.gameplayMusicInterval) return;
    this.unlock();
    this.stopOpeningIntroScore();
    this.stopMainMenuNightScore();
    this.stopCharacterTheme();
    this.stopGameplayMusic();

    this.gameplayMusicState = state;
    this.gameplayMusicStep = 0;

    const triggerBar = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVol <= 0.01) {
        return;
      }
      const step = this.gameplayMusicStep++;

      if (state === 'exploration_day') {
        // Desolate post-apocalyptic acoustic/piano & warm low cello progression
        const prog = [
          [73.42, 146.83, 220.0, 261.63], // Dm7
          [58.27, 116.54, 174.61, 220.0], // Bbmaj7
          [65.41, 130.81, 196.0, 246.94], // Cmaj7
          [55.0, 110.0, 164.81, 196.0],   // Am7
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 3.6, 0.085, 'triangle', 460, 0.95);
        this.playPianoNote(ch[3] * 2, 0.25, 2.2, 0.08);
        if (step % 2 === 0) {
          this.playPianoNote(ch[2] * 2, 1.55, 1.8, 0.065);
        }
      } else if (state === 'exploration_night') {
        // Suspenseful dark nighttime survival tension
        const prog = [
          [55.0, 110.0, 130.81, 164.81],  // Am
          [49.0, 98.0, 123.47, 146.83],   // G/B dark
          [51.91, 103.83, 130.81, 155.56],// Ab
          [46.25, 92.5, 110.0, 138.59],   // F#dim tension
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 3.3, 0.095, 'sawtooth', 360, 0.85);
        this.playPianoNote(ch[3] * 2, 0.4, 2.0, 0.065);
        if (step % 2 === 1) {
          this.playCinematicDrum(0.05, 48, 0.13);
        }
      } else if (state === 'zombie_encounter') {
        // Urgent high-adrenaline zombie combat ostinato & pulsing drums
        const roots = [73.42, 73.42, 65.41, 69.3];
        const r = roots[step % roots.length];
        this.playOrchestralChord([r, r * 1.5, r * 2, r * 2.38], 1.38, 0.13, 'sawtooth', 860, 0.16);
        for (let i = 0; i < 4; i++) {
          this.playPluckNote(r * (i % 2 === 0 ? 4 : 3), i * 0.32, 0.095);
        }
        this.playCinematicDrum(0, 66, 0.24);
        this.playCinematicDrum(0.64, 58, 0.2);
        this.playCinematicDrum(0.96, 74, 0.18);
      } else if (state === 'shelter_attack') {
        // Relentless Outpost Haven siege score with driving taiko percussion & urgent brass swells
        const prog = [
          [73.42, 146.83, 220.0, 293.66],
          [58.27, 116.54, 174.61, 233.08],
          [65.41, 130.81, 196.0, 261.63],
          [55.0, 110.0, 164.81, 220.0],
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 1.32, 0.15, 'sawtooth', 980, 0.14);
        this.playCinematicDrum(0, 58, 0.3);
        this.playCinematicDrum(0.32, 76, 0.2);
        this.playCinematicDrum(0.64, 54, 0.28);
        this.playCinematicDrum(0.96, 82, 0.22);
        this.playPluckNote(ch[3] * 2, 0.16, 0.1);
        this.playPluckNote(ch[2] * 2, 0.8, 0.1);
      } else if (state === 'story_mission') {
        // Emotional cinematic story score with resonant strings & hopeful piano motifs
        const prog = [
          [73.42, 146.83, 220.0, 293.66],
          [87.31, 174.61, 220.0, 329.63],
          [65.41, 130.81, 196.0, 261.63],
          [58.27, 116.54, 174.61, 233.08],
        ];
        const ch = prog[step % prog.length];
        this.playOrchestralChord(ch, 2.75, 0.12, 'sawtooth', 680, 0.65);
        this.playPianoNote(ch[3] * 2, 0.12, 1.8, 0.11);
        this.playPianoNote(ch[2] * 2, 1.25, 1.6, 0.09);
        this.playCinematicDrum(0, 58, 0.17);
      }
    };

    const barMs =
      state === 'zombie_encounter' || state === 'shelter_attack'
        ? 1300
        : state === 'story_mission'
          ? 2550
          : 3400;
    triggerBar();
    this.gameplayMusicInterval = window.setInterval(triggerBar, barMs);
  }

  public stopGameplayMusic() {
    if (this.gameplayMusicInterval) {
      window.clearInterval(this.gameplayMusicInterval);
      this.gameplayMusicInterval = null;
    }
    this.gameplayMusicState = null;
    this.gameplayMusicStep = 0;
  }

  /** Permanent heroic victory music swell (horde repelled / mission climax victory) */
  public playVictoryMusic() {
    this.unlock();
    this.playHordeVictory();
    if (!this.ctx || !this.musicGain || this.musicVol <= 0.01) return;
    this.playOrchestralChord([73.42, 146.83, 220.0, 293.66, 369.99], 3.8, 0.16, 'sawtooth', 920, 0.45);
    this.playCinematicDrum(0.04, 60, 0.26);
    this.playPianoNote(587.33, 0.18, 2.2, 0.13);
    this.playPianoNote(739.99, 0.9, 2.4, 0.13);
    this.playPianoNote(880.0, 1.7, 2.8, 0.14);
  }

  /** Permanent somber defeat music cue (player falls or succumbs to infection) */
  public playDefeatMusic() {
    this.unlock();
    this.stopGameplayMusic();
    if (!this.ctx || !this.musicGain || this.musicVol <= 0.01) return;
    this.playOrchestralChord([55.0, 110.0, 130.81, 164.81], 4.2, 0.15, 'sawtooth', 360, 0.4);
    this.playCinematicDrum(0.05, 44, 0.28);
    this.playPianoNote(329.63, 0.25, 1.9, 0.12);
    this.playPianoNote(293.66, 1.25, 1.9, 0.11);
    this.playPianoNote(261.63, 2.25, 2.5, 0.11);
  }

  // =========================================================================
  // LIVE OPEN-WORLD WEATHER AMBIENCE (RAIN, WIND & PERIODIC THUNDER)
  // =========================================================================

  public updateGameplayWeatherAudio(weather: WeatherType, isNight: boolean, dt: number) {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (!this.worldWeatherActive) {
      this.worldWeatherActive = true;
      // Continuous soft rainfall loop
      const rSrc = this.ctx.createBufferSource();
      rSrc.buffer = this.noiseBuffer;
      rSrc.loop = true;
      const rHp = this.ctx.createBiquadFilter();
      rHp.type = 'highpass';
      rHp.frequency.value = 1850;
      const rLp = this.ctx.createBiquadFilter();
      rLp.type = 'lowpass';
      rLp.frequency.value = 5000;
      const rGain = this.ctx.createGain();
      rGain.gain.value = 0.0001;
      rSrc.connect(rHp);
      rHp.connect(rLp);
      rLp.connect(rGain);
      rGain.connect(this.sfxGain);
      rSrc.start(now);
      this.worldRainSource = rSrc;
      this.worldRainGain = rGain;

      // Continuous subtle city wind loop
      const wSrc = this.ctx.createBufferSource();
      wSrc.buffer = this.noiseBuffer;
      wSrc.loop = true;
      const wBp = this.ctx.createBiquadFilter();
      wBp.type = 'bandpass';
      wBp.frequency.value = 310;
      wBp.Q.value = 2.8;
      const wGain = this.ctx.createGain();
      wGain.gain.value = 0.0001;
      wSrc.connect(wBp);
      wBp.connect(wGain);
      wGain.connect(this.sfxGain);
      wSrc.start(now);
      this.worldWindSource = wSrc;
      this.worldWindGain = wGain;
      this.worldThunderTimer = 14;
    }

    const targetRain = weather === 'rain' ? 0.062 : 0.0001;
    const targetWind = weather === 'rain' ? 0.055 : weather === 'fog' ? 0.045 : isNight ? 0.038 : 0.018;

    if (this.worldRainGain) {
      this.worldRainGain.gain.setTargetAtTime(targetRain, now, 0.8);
    }
    if (this.worldWindGain) {
      this.worldWindGain.gain.setTargetAtTime(targetWind, now, 0.9);
    }

    if (weather === 'rain') {
      this.worldThunderTimer -= dt;
      if (this.worldThunderTimer <= 0) {
        this.worldThunderTimer = 18 + Math.random() * 20;
        this.playThunder();
      }
    }
  }

  public stopGameplayWeatherAudio() {
    this.worldWeatherActive = false;
    if (this.worldRainSource) {
      try {
        this.worldRainSource.stop();
        this.worldRainSource.disconnect();
      } catch {
        // ignore
      }
      this.worldRainSource = null;
      this.worldRainGain = null;
    }
    if (this.worldWindSource) {
      try {
        this.worldWindSource.stop();
        this.worldWindSource.disconnect();
      } catch {
        // ignore
      }
      this.worldWindSource = null;
      this.worldWindGain = null;
    }
  }

  /** Crisp critical headshot impact snap + ballistic chime */
  public playHeadshotCrit() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const snap = this.ctx.createOscillator();
    const sEnv = this.ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(1480, now);
    snap.frequency.exponentialRampToValueAtTime(520, now + 0.055);
    sEnv.gain.setValueAtTime(0.24, now);
    sEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    snap.connect(sEnv);
    sEnv.connect(this.sfxGain);
    snap.start(now);
    snap.stop(now + 0.08);

    const ping = this.ctx.createOscillator();
    const pEnv = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1920, now + 0.015);
    ping.frequency.exponentialRampToValueAtTime(1320, now + 0.14);
    pEnv.gain.setValueAtTime(0.11, now + 0.015);
    pEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    ping.connect(pEnv);
    pEnv.connect(this.sfxGain);
    ping.start(now + 0.015);
    ping.stop(now + 0.16);
  }

  /** Swift cloth/air evade swoosh + boot slide for combat dodge roll */
  public playDodgeRoll() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(1150, now + 0.11);
      bp.frequency.exponentialRampToValueAtTime(260, now + 0.28);
      bp.Q.value = 1.4;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.05);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      src.connect(bp);
      bp.connect(env);
      env.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.32);
    }
    const thud = this.ctx.createOscillator();
    const tEnv = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110, now + 0.16);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.27);
    tEnv.gain.setValueAtTime(0.14, now + 0.16);
    tEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thud.connect(tEnv);
    tEnv.connect(this.sfxGain);
    thud.start(now + 0.16);
    thud.stop(now + 0.3);
  }

  /** Supply drop parachute flare ignition & tactical beacon chime */
  public playSupplyDropFlare() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.12, t + 0.03);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
    if (this.noiseBuffer) {
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2400, now + 0.15);
      hp.Q.value = 1.8;
      const hEnv = this.ctx.createGain();
      hEnv.gain.setValueAtTime(0.001, now + 0.15);
      hEnv.gain.linearRampToValueAtTime(0.09, now + 0.28);
      hEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      hiss.connect(hp);
      hp.connect(hEnv);
      hEnv.connect(this.sfxGain);
      hiss.start(now + 0.15);
      hiss.stop(now + 1.0);
    }
  }

  /** Crisp two-tone elevator floor arrival bell chime */
  public playElevatorChime() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    [659.25, 880].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  /** Soft mechanical elevator cable/motor glide hum */
  public playElevatorMove() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72, now);
    osc.frequency.linearRampToValueAtTime(108, now + 0.45);
    osc.frequency.linearRampToValueAtTime(86, now + 1.3);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, now);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.09, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.5);
  }

  /**
   * Visceral zombie flesh-bite crunch followed immediately by an agonizing human pain scream!
   * Uses dual formant-filtered vocal tract resonators + vocal cord vibrato + breathy rasp.
   */
  public playPlayerBiteScream(isFemale = false) {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;

    // 1. Wet zombie jaw clamp / flesh bite crunch at t=0
    if (this.noiseBuffer) {
      const biteNoise = this.ctx.createBufferSource();
      biteNoise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1180, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.16);
      bp.Q.value = 1.9;
      const bEnv = this.ctx.createGain();
      bEnv.gain.setValueAtTime(0.001, now);
      bEnv.gain.linearRampToValueAtTime(0.46, now + 0.018);
      bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      biteNoise.connect(bp);
      bp.connect(bEnv);
      bEnv.connect(this.sfxGain);
      biteNoise.start(now);
      biteNoise.stop(now + 0.23);
    }

    const crunchThud = this.ctx.createOscillator();
    const cEnv = this.ctx.createGain();
    crunchThud.type = 'triangle';
    crunchThud.frequency.setValueAtTime(175, now);
    crunchThud.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    cEnv.gain.setValueAtTime(0.32, now);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    crunchThud.connect(cEnv);
    cEnv.connect(this.sfxGain);
    crunchThud.start(now);
    crunchThud.stop(now + 0.18);

    // 2. Layered human vocal scream starting 45ms after teeth sink in
    const screamStart = now + 0.045;
    const screamDur = 0.88;
    const basePitch = isFemale ? 540 : 325;
    const peakPitch = isFemale ? 790 : 495;
    const endPitch = isFemale ? 420 : 235;

    const vocalOsc1 = this.ctx.createOscillator();
    const vocalOsc2 = this.ctx.createOscillator();
    vocalOsc1.type = 'sawtooth';
    vocalOsc2.type = 'sawtooth';

    vocalOsc1.frequency.setValueAtTime(basePitch, screamStart);
    vocalOsc1.frequency.exponentialRampToValueAtTime(peakPitch, screamStart + 0.14);
    vocalOsc1.frequency.linearRampToValueAtTime(peakPitch * 0.93, screamStart + 0.48);
    vocalOsc1.frequency.exponentialRampToValueAtTime(endPitch, screamStart + screamDur);

    vocalOsc2.frequency.setValueAtTime(basePitch * 1.012, screamStart);
    vocalOsc2.frequency.exponentialRampToValueAtTime(peakPitch * 1.016, screamStart + 0.14);
    vocalOsc2.frequency.linearRampToValueAtTime(peakPitch * 0.94, screamStart + 0.48);
    vocalOsc2.frequency.exponentialRampToValueAtTime(endPitch * 1.01, screamStart + screamDur);

    // Rapid panic vibrato / tremor on the vocal cords
    const vibLfo = this.ctx.createOscillator();
    const vibDepth = this.ctx.createGain();
    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(16.5, screamStart);
    vibDepth.gain.setValueAtTime(isFemale ? 24 : 15, screamStart);
    vibLfo.connect(vibDepth);
    vibDepth.connect(vocalOsc1.frequency);
    vibDepth.connect(vocalOsc2.frequency);

    // Vocal tract "AAAH!" formants (F1 ~ 850Hz, F2 ~ 1450-1900Hz)
    const formant1 = this.ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(isFemale ? 980 : 780, screamStart);
    formant1.Q.value = 3.2;

    const formant2 = this.ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.setValueAtTime(isFemale ? 2050 : 1520, screamStart);
    formant2.Q.value = 4.0;

    const screamEnv = this.ctx.createGain();
    screamEnv.gain.setValueAtTime(0.001, screamStart);
    screamEnv.gain.linearRampToValueAtTime(0.42, screamStart + 0.055);
    screamEnv.gain.linearRampToValueAtTime(0.36, screamStart + 0.42);
    screamEnv.gain.exponentialRampToValueAtTime(0.001, screamStart + screamDur);

    vocalOsc1.connect(formant1);
    vocalOsc2.connect(formant2);
    formant1.connect(screamEnv);
    formant2.connect(screamEnv);
    screamEnv.connect(this.sfxGain);

    vocalOsc1.start(screamStart);
    vocalOsc2.start(screamStart);
    vibLfo.start(screamStart);
    vocalOsc1.stop(screamStart + screamDur + 0.04);
    vocalOsc2.stop(screamStart + screamDur + 0.04);
    vibLfo.stop(screamStart + screamDur + 0.04);

    // 3. Breathy throat rasp mixed into the scream for raw realism
    if (this.noiseBuffer) {
      const rasp = this.ctx.createBufferSource();
      rasp.buffer = this.noiseBuffer;
      const rFilter = this.ctx.createBiquadFilter();
      rFilter.type = 'bandpass';
      rFilter.frequency.setValueAtTime(isFemale ? 2350 : 1750, screamStart);
      rFilter.Q.value = 2.4;
      const rEnv = this.ctx.createGain();
      rEnv.gain.setValueAtTime(0.001, screamStart);
      rEnv.gain.linearRampToValueAtTime(0.24, screamStart + 0.07);
      rEnv.gain.exponentialRampToValueAtTime(0.001, screamStart + screamDur * 0.92);
      rasp.connect(rFilter);
      rFilter.connect(rEnv);
      rEnv.connect(this.sfxGain);
      rasp.start(screamStart);
      rasp.stop(screamStart + screamDur);
    }
  }

  /** Terrifying human scream morphing down into a guttural undead zombie roar when turning! */
  public playTurnedTransformScream() {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(220, now + 0.45);
    osc1.frequency.exponentialRampToValueAtTime(76, now + 1.35);

    osc2.frequency.setValueAtTime(260, now);
    osc2.frequency.exponentialRampToValueAtTime(112, now + 0.48);
    osc2.frequency.exponentialRampToValueAtTime(48, now + 1.35);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(420, now + 1.3);
    lp.Q.value = 3.5;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.38, now + 0.08);
    env.gain.linearRampToValueAtTime(0.32, now + 0.65);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.42);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.46);
    osc2.stop(now + 1.46);

    this.playZombieGrowl(true);
  }
}

export const gameAudio = new GameAudioEngine();
