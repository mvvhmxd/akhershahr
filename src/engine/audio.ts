/**
 * Web Audio mixer with music and SFX buses. Browsers only allow audio after a user gesture, so
 * call `unlock()` from the first click/key press (the title screen does this).
 *
 * The starter ships no audio files: SFX are synthesized and the music is a generative ambient
 * pad. To use recorded assets, `load(url)` an AudioBuffer and `playBuffer()` it on either bus.
 *
 * A third bus carries the recorded scene ambience (`ambience`, data in src/content/ambience.json,
 * files in assets/audio/ambience/). Mute silences all three buses.
 */
import ambienceTable from '../content/ambience.json'
import { Ambience, parseAmbienceConfig } from './ambience'

/** Bundled ambience files: file name without .mp3 -> URL. Vite copies them to dist; nothing is fetched until a scene needs it. */
const AMBIENCE_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../assets/audio/ambience/*.mp3', { eager: true, query: '?url', import: 'default' }))
    .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1).replace(/\.mp3$/, ''), url]),
)
export type Sfx = 'tap' | 'spend' | 'earn' | 'shock' | 'good' | 'morning' | 'night' | 'end' | 'honk' | 'tick'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private amb: GainNode
  /** Scene ambience player on its own bus; call `ambience.setScene(id)` when the view changes. */
  readonly ambience: Ambience
  private musicTimer = 0
  private musicOn = false
  private buffers = new Map<string, AudioBuffer>()

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    this.amb = this.ctx.createGain()
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.amb.connect(this.master)
    this.master.connect(this.ctx.destination)
    // Decoded beds are large, so the ambience keeps its own small cache instead of load()'s permanent one.
    const decode = async (url: string) => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return this.ctx.decodeAudioData(await res.arrayBuffer())
    }
    this.ambience = new Ambience(this.ctx, this.amb, parseAmbienceConfig(ambienceTable), AMBIENCE_URLS, decode)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /** Mutes or restores all sound effects and the scene ambience (the game has no music). */
  setMuted(muted: boolean): void {
    this.setVolumes(0, 0.9, muted, 1)
  }

  /** Volumes in 0..1. `ambience` scales the ambience bus (per-scene levels come from ambience.json). */
  setVolumes(music: number, sfx: number, muted = false, ambience = 1): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : music * 0.55, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : sfx * 0.8, t, 0.05)
    // A linear ramp lands on exactly 0, so muted really is silent.
    const a = this.amb.gain
    a.cancelScheduledValues(t)
    a.setValueAtTime(a.value, t)
    a.linearRampToValueAtTime(muted ? 0 : ambience, t + 0.08)
  }

  /** Current ambience bus gain (0 when muted); read by checks through window.game. */
  get ambienceLevel(): number {
    return this.amb.gain.value
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }
    switch (name) {
      case 'tap': tone(520, 560, 0.05, 'triangle', 0.12); break
      case 'tick': tone(1400, 1300, 0.025, 'square', 0.03); break
      case 'spend': tone(420, 260, 0.16, 'triangle', 0.16); tone(300, 180, 0.2, 'sine', 0.1, 0.07); break
      case 'earn': tone(880, 1320, 0.1, 'triangle', 0.16); tone(1320, 1760, 0.14, 'sine', 0.12, 0.06); break
      case 'shock': tone(196, 150, 0.32, 'sawtooth', 0.07); tone(185, 140, 0.34, 'sine', 0.12, 0.02); break
      case 'good': [523, 659, 784].forEach((f, i) => tone(f, f * 1.01, 0.22, 'triangle', 0.12, i * 0.08)); break
      case 'morning': [392, 494, 587].forEach((f, i) => tone(f, f, 0.35, 'sine', 0.08, i * 0.12)); break
      case 'night': [440, 349, 294].forEach((f, i) => tone(f, f * 0.99, 0.4, 'sine', 0.07, i * 0.14)); break
      case 'end': [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.4, 'triangle', 0.14, i * 0.13)); break
      case 'honk': tone(370, 360, 0.12, 'square', 0.025); tone(370, 360, 0.18, 'square', 0.025, 0.18); break
    }
  }

  /** Generative ambient pad: slow chord changes on a pentatonic set, scheduled ahead of time. */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 261.6, 329.6]]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn) return
      const t = this.ctx.currentTime + 0.05
      const chord = chords[bar % chords.length]
      for (const f of chord) {
        for (const detune of [-6, 6]) {
          const o = this.ctx.createOscillator()
          const g = this.ctx.createGain()
          o.type = 'sine'
          o.frequency.value = f / 2
          o.detune.value = detune
          g.gain.setValueAtTime(0.0001, t)
          g.gain.linearRampToValueAtTime(0.05, t + 1.2)
          g.gain.linearRampToValueAtTime(0.0001, t + 4.2)
          o.connect(g).connect(this.music)
          o.start(t)
          o.stop(t + 4.4)
        }
      }
      bar += 1
      this.musicTimer = window.setTimeout(schedule, 3600)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
