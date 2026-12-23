import { SoundEffectsSynth, type FixedSoundEffect } from './soundEffects';

export type AudioChannel = 'song' | 'caw';
export type FixedAudioGroup = 'keyboard' | 'mouse' | 'pet' | 'state';

type Clip = { url: string; name: string; duration: number };
const CHANNELS: AudioChannel[] = ['song', 'caw'];
const FIXED_GROUPS: FixedAudioGroup[] = ['keyboard', 'mouse', 'pet', 'state'];
const DARK_CROW_BUILTINS: Record<AudioChannel, string> = {
  caw: '/audio/mephisto-dark-caw.wav',
  song: '/audio/mephisto-dark-song.mp3',
};
const DB_NAME = 'mephisto-audio-v1';
const STORE_NAME = 'clips';
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const EFFECT_GROUP: Record<FixedSoundEffect, FixedAudioGroup> = {
  keyboard: 'keyboard',
  mouse: 'mouse',
  pet: 'pet',
  dizzy: 'state',
  angry: 'state',
  grab: 'state',
  sleep: 'state',
  waking: 'state',
  micOn: 'state',
  micOff: 'state',
  chickCaw: 'state',
  crowCaw: 'state',
  chickSong: 'state',
  crowSong: 'state',
};

const EFFECT_COOLDOWN_MS: Record<FixedSoundEffect, number> = {
  keyboard: 55,
  mouse: 85,
  pet: 620,
  dizzy: 900,
  angry: 400,
  grab: 200,
  sleep: 500,
  waking: 400,
  micOn: 400,
  micOff: 300,
  chickCaw: 120,
  crowCaw: 150,
  chickSong: 500,
  crowSong: 500,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function clipDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => resolve(probe.duration);
    probe.onerror = () => reject(new Error('无法读取音频，请换一个浏览器支持的格式'));
    probe.src = url;
  });
}

export class MephistoAudio {
  private clips = new Map<string, Clip>();
  private activeSources = new Map<string, AudioBufferSourceNode>();
  private decodedBuffers = new Map<string, { ctx: AudioContext; buffer: AudioBuffer }>();
  private lastPlayedEffect = new Map<FixedSoundEffect, number>();
  private profileId = 'chick';
  private enabled: Record<AudioChannel, boolean> = { song: true, caw: true };
  private fixedEnabled: Record<FixedAudioGroup, boolean> = {
    keyboard: true,
    mouse: true,
    pet: true,
    state: true,
  };
  private masterEnabled = true;
  private masterVolume = 1;
  private volumes = { song: 1, caw: 1 };
  private darkCrowSongDuration = 3.5;
  private synth = new SoundEffectsSynth();
  public readonly ready: Promise<void>;

  constructor(private readonly onChange: () => void) {
    try {
      const savedMaster = localStorage.getItem('mephisto.audio.master.v1');
      if (savedMaster === 'false') this.masterEnabled = false;
      const savedVolume = Number(localStorage.getItem('mephisto.audio.volume.v1'));
      if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1 && localStorage.getItem('mephisto.audio.volume.v1') !== null) {
        this.masterVolume = savedVolume;
      }
    } catch { /* Keep default. */ }
    try {
      const saved = JSON.parse(localStorage.getItem('mephisto.audio.enabled.v1') ?? '{}');
      for (const channel of CHANNELS) if (typeof saved[channel] === 'boolean') this.enabled[channel] = saved[channel];
    } catch { /* Keep defaults when preferences are unavailable. */ }
    try {
      const savedFixed = JSON.parse(localStorage.getItem('mephisto.audio.fixed.v1') ?? '{}');
      for (const group of FIXED_GROUPS) {
        if (typeof savedFixed[group] === 'boolean') this.fixedEnabled[group] = savedFixed[group];
      }
    } catch { /* Keep defaults when preferences are unavailable. */ }
    this.synth.setMasterVolume(this.masterVolume);
    try {
      const saved = JSON.parse(localStorage.getItem('mephisto.audio.channels.v1') ?? '{}');
      for (const channel of CHANNELS) {
        const value = saved[channel];
        if (Number.isFinite(value) && value >= 0 && value <= 1) this.setChannelGain(channel, value);
      }
    } catch { /* Keep the default volume. */ }
    this.synth.bindUnlock();
    void clipDuration(DARK_CROW_BUILTINS.song).then((duration) => {
      if (Number.isFinite(duration) && duration > 0) {
        this.darkCrowSongDuration = duration;
        if (this.usesDarkCrowVoice) this.onChange();
      }
    }).catch(() => { /* Use the default animation duration if metadata is unavailable. */ });
    this.ready = this.restore();
  }

  private setChannelGain(channel: AudioChannel, value: number) {
    this.volumes[channel] = value;
    this.synth.setVoiceVolume(channel, value);
  }

  public getChannelVolume(channel: AudioChannel) { return this.volumes[channel]; }

  public setChannelVolume(channel: AudioChannel, volume: number) {
    if (!Number.isFinite(volume)) return;
    this.setChannelGain(channel, Math.max(0, Math.min(1, volume)));
    try { localStorage.setItem('mephisto.audio.channels.v1', JSON.stringify(this.volumes)); } catch { /* Session only. */ }
    this.onChange();
  }

  public isMasterEnabled(): boolean { return this.masterEnabled; }
  public getMasterVolume(): number { return this.masterVolume; }
  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.synth.setMasterVolume(this.masterVolume);
    try { localStorage.setItem('mephisto.audio.volume.v1', String(this.masterVolume)); } catch { /* Session only. */ }
    this.onChange();
  }
  public setMasterEnabled(enabled: boolean): void {
    this.masterEnabled = enabled;
    try { localStorage.setItem('mephisto.audio.master.v1', String(enabled)); } catch { /* Session only. */ }
    if (!enabled) this.stopSong();
    this.onChange();
  }

  public isEnabled(channel: AudioChannel): boolean { return this.enabled[channel]; }
  public setEnabled(channel: AudioChannel, enabled: boolean): void {
    this.enabled[channel] = enabled;
    try { localStorage.setItem('mephisto.audio.enabled.v1', JSON.stringify(this.enabled)); } catch { /* Session only. */ }
    if (channel === 'song' && !enabled) this.stopSong();
    this.onChange();
  }

  public isFixedEnabled(group: FixedAudioGroup): boolean { return this.fixedEnabled[group]; }
  public setFixedEnabled(group: FixedAudioGroup, enabled: boolean): void {
    this.fixedEnabled[group] = enabled;
    try { localStorage.setItem('mephisto.audio.fixed.v1', JSON.stringify(this.fixedEnabled)); } catch { /* Session only. */ }
    this.onChange();
  }

  private get usesDarkCrowVoice(): boolean {
    return this.profileId === 'mephisto-dark' || this.profileId === 'mephisto-gray';
  }

  private storageKey(channel: AudioChannel, profile = this.profileId): string {
    return `${profile}:${channel}`;
  }

  public setProfile(profileId: string): void {
    const next = profileId || 'custom';
    if (this.profileId === next) return;
    this.stopSong();
    this.profileId = next;
    void this.restoreProfile(next);
    this.onChange();
  }

  public getClip(channel: AudioChannel): Readonly<Clip> | undefined {
    return this.clips.get(this.storageKey(channel));
  }
  public getSongDuration(): number {
    return this.getClip('song')?.duration ??
      (this.usesDarkCrowVoice ? this.darkCrowSongDuration : 3.5);
  }

  public getDefaultAudioLabel(channel: AudioChannel): string {
    if (this.usesDarkCrowVoice) {
      return channel === 'song' ? '内置：黑鸦歌声' : '内置：黑鸦叫声';
    }
    return channel === 'song' ? '默认：内置轻快旋律' : '默认：内置鸣叫声';
  }

  public async setClip(channel: AudioChannel, file: File): Promise<void> {
    if (!file.type.startsWith('audio/')) throw new Error('请选择音频文件');
    if (file.size > MAX_FILE_BYTES) throw new Error('音频文件不能超过 8 MB');
    const key = this.storageKey(channel);
    const url = URL.createObjectURL(file);
    let duration: number;
    try {
      duration = await clipDuration(url);
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('无法读取音频时长');
      if (channel === 'song' && duration > 5) throw new Error('唱歌音频不能超过 5 秒');
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    const database = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ file, name: file.name, duration }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }).catch(error => { URL.revokeObjectURL(url); throw error; });
    const firstUpload = !this.clips.has(key);
    this.replaceClip(key, { url, name: file.name, duration });
    if (firstUpload) this.setEnabled(channel, true);
  }

  public async removeClip(channel: AudioChannel): Promise<void> {
    const key = this.storageKey(channel);
    const database = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.stop(key);
    const old = this.clips.get(key);
    if (old) URL.revokeObjectURL(old.url);
    this.clips.delete(key);
    this.onChange();
  }

  public play(channel: AudioChannel, isMephisto = false): void {
    if (!this.masterEnabled || !this.enabled[channel]) return;
    const key = this.storageKey(channel);
    const clip = this.clips.get(key);
    const builtinUrl = this.usesDarkCrowVoice ? DARK_CROW_BUILTINS[channel] : null;
    const url = clip?.url ?? builtinUrl;
    if (!url) {
      if (channel === 'caw') {
        this.synth.play(isMephisto ? 'crowCaw' : 'chickCaw');
      } else if (channel === 'song') {
        this.synth.play(isMephisto ? 'crowSong' : 'chickSong');
      }
      return;
    }
    void this.playBufferUrl(key, url, channel);
  }

  private async playBufferUrl(key: string, url: string, channel: AudioChannel): Promise<void> {
    const ctx = this.synth.getContext();
    const output = this.synth.getVoiceOutput(channel);
    if (!ctx || !output) return;
    try {
      let cached = this.decodedBuffers.get(key);
      if (!cached || cached.ctx !== ctx) {
        const resp = await fetch(url);
        if (!resp.ok) return;
        const ab = await resp.arrayBuffer();
        const buffer = await ctx.decodeAudioData(ab);
        cached = { ctx, buffer };
        this.decodedBuffers.set(key, cached);
      }
      this.stop(key);
      const source = ctx.createBufferSource();
      source.buffer = cached.buffer;
      if (channel === 'song') {
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 200;
        highpass.Q.value = 0.7;

        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2000;
        presence.Q.value = 0.9;
        presence.gain.value = 2.0;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 5200;
        lowpass.Q.value = 0.7;

        source.connect(highpass);
        highpass.connect(presence);
        presence.connect(lowpass);
        lowpass.connect(output);
      } else {
        source.connect(output);
      }
      this.activeSources.set(key, source);
      source.onended = () => {
        if (this.activeSources.get(key) === source) {
          this.activeSources.delete(key);
        }
        try { source.disconnect(); } catch { /* Ignore */ }
      };
      this.synth.touchActivity();
      source.start(0);
    } catch {
      /* Ignore decode or autoplay restrictions. */
    }
  }

  public playEffect(effect: FixedSoundEffect, bypassCooldown = false): void {
    if (!this.masterEnabled && !bypassCooldown) return;
    const group = EFFECT_GROUP[effect];
    if (!this.fixedEnabled[group] && !bypassCooldown) return;
    const now = performance.now();
    const cooldown = bypassCooldown ? 0 : EFFECT_COOLDOWN_MS[effect];
    if (now - (this.lastPlayedEffect.get(effect) ?? -Infinity) < cooldown) return;
    this.lastPlayedEffect.set(effect, now);
    this.synth.play(effect);
  }

  public stopSong(): void {
    this.stop(this.storageKey('song'));
  }

  private stop(key: string): void {
    const source = this.activeSources.get(key);
    if (source) {
      this.activeSources.delete(key);
      try { source.stop(); } catch { /* Already stopped */ }
      try { source.disconnect(); } catch { /* Already disconnected */ }
    }
    this.decodedBuffers.delete(key);
  }

  private replaceClip(key: string, clip: Clip): void {
    this.stop(key);
    const old = this.clips.get(key);
    if (old) URL.revokeObjectURL(old.url);
    this.clips.set(key, clip);
    this.onChange();
  }

  private async restoreProfile(profileId: string): Promise<void> {
    try {
      const database = await openDatabase();
      for (const channel of CHANNELS) {
        const key = this.storageKey(channel, profileId);
        if (this.clips.has(key)) continue;
        let saved = await new Promise<{ file: Blob; name: string; duration: number } | undefined>((resolve, reject) => {
          const tx = database.transaction(STORE_NAME, 'readonly');
          const request = tx.objectStore(STORE_NAME).get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        // Migrate legacy global uploads to Mephisto presets if per-profile clip is not yet saved
        if (!saved && (profileId === 'mephisto-dark' || profileId === 'mephisto-white')) {
          const legacy = await new Promise<{ file: Blob; name: string; duration: number } | undefined>((resolve, reject) => {
            const tx = database.transaction(STORE_NAME, 'readonly');
            const request = tx.objectStore(STORE_NAME).get(channel);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          if (legacy?.file instanceof Blob) {
            saved = legacy;
            const wtx = database.transaction(STORE_NAME, 'readwrite');
            wtx.objectStore(STORE_NAME).put(legacy, key);
          }
        }
        if (saved?.file instanceof Blob && saved.duration > 0 && (channel !== 'song' || saved.duration <= 5)) {
          this.replaceClip(key, { url: URL.createObjectURL(saved.file), name: saved.name, duration: saved.duration });
        }
      }
    } catch { /* Audio uploads remain optional when storage is unavailable. */ }
  }

  private async restore(): Promise<void> {
    await this.restoreProfile(this.profileId);
  }
}
