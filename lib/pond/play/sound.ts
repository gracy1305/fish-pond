const QUIET = "fish-pond-quiet";

/** Five notes that sound well together in any order. */
const FIVE = [0, 2, 4, 7, 9];
/** The nth note of the scale, counted from a low C. */
export const note = (n: number) => 130.8 * 2 ** ((FIVE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

/** Very soft sounds, all made here. Nothing is heard until a little thing is opened. */
export class Sound {
  muted = false;
  private out: GainNode | null = null;
  private room: ConvolverNode | null = null;
  private hiss: AudioBuffer | null = null;
  private bed: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(private ear: AudioContext | null) {
    try {
      this.muted = localStorage.getItem(QUIET) !== null;
    } catch {
      // Then it is remembered for this visit only.
    }
    if (!ear) return;
    this.out = ear.createGain();
    this.out.gain.value = 0;
    this.out.connect(ear.destination);
    // A small, soft room, made of fading noise.
    const seconds = 2.4;
    const echo = ear.createBuffer(2, ear.sampleRate * seconds, ear.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = echo.getChannelData(c);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last += (Math.random() * 2 - 1 - last) * 0.25;
        d[i] = last * (1 - i / d.length) ** 3;
      }
    }
    this.room = ear.createConvolver();
    this.room.buffer = echo;
    const wet = ear.createGain();
    wet.gain.value = 0.55;
    this.room.connect(wet).connect(this.out);
    this.hiss = ear.createBuffer(1, ear.sampleRate * 4, ear.sampleRate);
    const d = this.hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Allowed only after a tap or a key, so it is asked for again with each one. */
  wake() {
    if (this.ear?.state === "suspended") void this.ear.resume().catch(() => {});
  }

  /** Still water, barely there. */
  begin() {
    this.wake();
    this.level();
    const { ear, out, hiss } = this;
    if (!ear || !out || !hiss || this.bed) return;
    const source = ear.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    source.playbackRate.value = 0.5;
    const low = ear.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 340;
    const gain = ear.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.035, ear.currentTime + 3);
    source.connect(low).connect(gain).connect(out);
    source.start();
    this.bed = { source, gain };
  }

  end() {
    const { ear, out, bed } = this;
    if (!ear || !out) return;
    out.gain.setTargetAtTime(0, ear.currentTime, 0.35);
    this.bed = null;
    setTimeout(() => {
      bed?.source.stop();
      if (!this.bed) void ear.suspend().catch(() => {});
    }, 2200);
  }

  mute(muted: boolean) {
    this.muted = muted;
    this.level();
    try {
      if (muted) localStorage.setItem(QUIET, "1");
      else localStorage.removeItem(QUIET);
    } catch {
      // As above.
    }
  }

  private level() {
    if (this.ear) this.out?.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ear.currentTime, 0.12);
  }

  private get ready() {
    return !!this.ear && this.ear.state === "running" && !this.muted;
  }

  /** One soft note, like a finger on glass. */
  tone(pitch: number, loud = 0.1, long = 1.8, slow = 0.012) {
    const { ear, out, room } = this;
    if (!this.ready || !ear || !out || !room) return;
    const now = ear.currentTime;
    const gain = ear.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(loud, now + slow);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + slow + long);
    for (const [times, part] of [[1, 1], [2, 0.16], [3.01, 0.04]]) {
      const wave = ear.createOscillator();
      const share = ear.createGain();
      share.gain.value = part;
      wave.frequency.value = pitch * times;
      wave.connect(share).connect(gain);
      wave.start(now);
      wave.stop(now + slow + long + 0.05);
    }
    gain.connect(out);
    gain.connect(room);
  }

  /** Something small meets the water. Size 0 is a crumb, 1 is as large as they come. */
  plop(size: number, loud = 0.12) {
    const { ear, out, room } = this;
    if (!this.ready || !ear || !out || !room) return;
    const now = ear.currentTime;
    const wave = ear.createOscillator();
    const gain = ear.createGain();
    const high = (1150 - 780 * size) * (0.92 + 0.16 * Math.random());
    wave.frequency.setValueAtTime(high * 0.62, now);
    wave.frequency.exponentialRampToValueAtTime(high, now + 0.05 + 0.05 * size);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(loud, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14 + 0.16 * size);
    wave.connect(gain);
    gain.connect(out);
    gain.connect(room);
    wave.start(now);
    wave.stop(now + 0.4);
    if (size > 0.3) this.rush(0.22 * size, 900, loud * 0.5, 0.02);
  }

  /** Paper, breath and splashes: a little moving air. */
  rush(seconds: number, pitch: number, loud: number, rise = seconds * 0.4) {
    const { ear, out, hiss } = this;
    if (!this.ready || !ear || !out || !hiss) return;
    const now = ear.currentTime;
    const source = ear.createBufferSource();
    source.buffer = hiss;
    const band = ear.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = pitch;
    band.Q.value = 0.6;
    const gain = ear.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(loud, now + rise);
    gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
    source.connect(band).connect(gain).connect(out);
    source.start(now, Math.random() * 2);
    source.stop(now + seconds + 0.05);
  }
}
