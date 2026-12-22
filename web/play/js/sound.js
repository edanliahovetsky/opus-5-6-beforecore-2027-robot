// All sound is synthesized. Nothing plays until the first click or key press (browser rule).
import { hyp, RPM, clamp, store } from './util.js';
export class Sound {
  constructor() { this.muted = store.get('play.muted') === '1'; this.vol = .9; }
  start() {
    clearTimeout(this.off); if (this.ctx) { this.ctx.resume(); return; } const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.vol; const comp = c.createDynamicsCompressor(); comp.threshold.value = -9; comp.ratio.value = 6; comp.knee.value = 8; this.out.connect(comp).connect(c.destination); this.fx = c.createGain(); this.fx.gain.value = 1.9; this.fx.connect(this.out);
    const n = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const voice = (types, cut) => { const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = cut; f.connect(g).connect(this.out); const o = types.map(([t, k]) => { const x = c.createOscillator(); x.type = t; x.frequency.value = 50 * k; x.connect(f); x.start(); return [x, k]; }); return { g, f, set: (hz, v) => { const T = c.currentTime; o.forEach(([x, k]) => x.frequency.setTargetAtTime(hz * k, T, .03)); g.gain.setTargetAtTime(v, T, .04); } }; };
    this.drive = voice([['sawtooth', 1], ['sawtooth', 1.007], ['triangle', 2.01]], 900); this.drum = voice([['triangle', 1], ['sawtooth', 2]], 1500);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; s.loop = true; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .8; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(); this.roll = { f, g };
  }
  mute(m) { this.muted = m; store.set('play.muted', m ? '1' : '0'); if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, .02); }
  /** Quiet, then let the audio device sleep until the next start(). */
  rest() { this.hush(); clearTimeout(this.off); if (this.ctx) this.off = setTimeout(() => this.ctx.suspend(), 1200); }
  hush() { if (!this.ctx) return; const T = this.ctx.currentTime; for (const g of [this.drive.g, this.drum.g, this.roll.g]) g.gain.setTargetAtTime(0, T, .05); }
  update(b) {
    if (!this.ctx) return; const v = b.mod.reduce((a, m) => a + Math.abs(m.v), 0) / 4, st = b.mod.reduce((a, m) => a + Math.abs(m.w), 0) / 4, a = hyp(b.accel.x, b.accel.y); this.drive.set(55 + v * 95, clamp(v * .0065 + a * .0016 + st * .0006, 0, .042)); const r = b.drum * RPM; this.drum.set(40 + r * .115, clamp(r / 3500 * .035, 0, .045)); this.roll.g.gain.setTargetAtTime(Math.abs(b.rollers) / 2900 * .022, this.ctx.currentTime, .05);
  }
  tone(hz, t, v = .2, type = 'triangle', at = 0, to = null) { if (!this.ctx) return; const c = this.ctx, T = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(hz, T); if (to) o.frequency.exponentialRampToValueAtTime(to, T + t); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(v, T + .008); g.gain.exponentialRampToValueAtTime(.0008, T + t); o.connect(g).connect(this.fx); o.start(T); o.stop(T + t + .02); }
  hiss(t, v, hz, q = .7, at = 0) { if (!this.ctx) return; const c = this.ctx, T = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q; g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.0008, T + t); s.connect(f).connect(g).connect(this.fx); s.start(T, Math.random()); s.stop(T + t + .02); }
  play(k, x = 1) {
    if (k === 'shot') { this.tone(190, .2, .42, 'sine', 0, 62); this.hiss(.14, .4, 1300); } else if (k === 'intake') { this.hiss(.09, .22, 420, 1); this.tone(130, .08, .14, 'sine', 0, 90); } else if (k === 'hit') { this.tone(660, .16, .12); this.tone(990, .22, .1, 'triangle', .06); }
    else if (k === 'point') { this.tone(520, .12, .12); this.tone(780, .18, .1, 'triangle', .05); } else if (k === 'release') { this.hiss(.7, .3, 180, .5); [392, 494, 587, 784].forEach((h, i) => this.tone(h, .5, .12, 'triangle', .09 * i)); } else if (k === 'bump') { this.tone(95, .16, .3 * x, 'sine', 0, 45); this.hiss(.1, .18 * x, 260); }
    else if (k === 'hooks') { this.tone(1300, .05, .1, 'square'); this.hiss(.16, .22, 2400, 2, .2); } else if (k === 'caught') { this.tone(420, .1, .2, 'square'); this.hiss(.08, .2, 3000, 3); } else if (k === 'tick') this.tone(880, .07, .1, 'square'); else if (k === 'go') { [523, 659, 784, 1046].forEach((h, i) => this.tone(h, .22, .11, 'sawtooth', .1 * i)); } else if (k === 'end') { this.tone(196, 1, .22, 'sawtooth'); this.tone(247, 1, .18, 'sawtooth'); } else if (k === 'warn') { this.tone(740, .16, .12, 'square'); this.tone(740, .16, .12, 'square', .24); } else if (k === 'ui') this.tone(600, .05, .05);
  }
}
