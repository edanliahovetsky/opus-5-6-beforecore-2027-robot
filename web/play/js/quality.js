// Picture settings. Auto finds out before the first picture is shown what this computer can do. A good one gets the top look at once and keeps it: nothing changes while you play.
// A weak one gets the laptop look. If that is still too much, only the drawing gets smaller, in steps too small to notice. The look itself changes on the menu or between games, never during one.
import { gpuInfo, Pace } from '../../shared/gpu.js';

/** px: most pixels to draw, ratio: most pixels per CSS pixel, shadow: shadow map size, field: shadows on the whole field and not only around your robot, every: draw the shadows every n-th frame, crowd: share of the people, fine: the full materials, all: every robot with the best model */
export const LOOKS = [
  { name: 'top', px: 8.3e6, ratio: 2.5, shadow: 4096, field: true, every: 1, crowd: 1, fine: true, all: true },
  { name: 'high', px: 3.7e6, ratio: 1.5, shadow: 2048, every: 1, crowd: 1, fine: true },
  { name: 'laptop', px: 1.5e6, ratio: 1.5, shadow: 2048, every: 1, crowd: 1 },
  { name: 'light', px: .95e6, ratio: 1, shadow: 1024, every: 1, crowd: .7 },
  { name: 'fast', px: .58e6, ratio: 1, shadow: 1024, every: 1, crowd: .35 },
  { name: 'bare', px: .32e6, ratio: 1, shadow: 512, every: 2, crowd: 0 }];
export const LAPTOP = 2; const LAST = LOOKS.length - 1, ROOM = 6.5, LEAST = .3e6;                        // ROOM: ms for a picture with one robot that leave enough for six robots at 60 a second. LEAST: pixels

/** How long the graphics card needs for a picture, where the browser tells (Chrome and Edge). One sample every few pictures. */
class GpuTimer {
  constructor(gl) { this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = this.x && gl.createQuery(); this.state = 0; this.n = 0; this.ms = null; }
  reset() { this.ms = null; this.stale = this.state > 0; }
  begin() {
    const { gl, x, q } = this; if (!x) return; if (this.state === 2 && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(x.GPU_DISJOINT_EXT) && !this.stale) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.ms = this.ms === null ? ms : this.ms + (ms - this.ms) * .25; } this.stale = false; this.state = 0; }
    if (this.state === 0 && this.n++ % 6 === 0) { gl.beginQuery(x.TIME_ELAPSED_EXT, q); this.state = 1; }
  }
  end() { if (this.state === 1) { this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.state = 2; } }
}
export class Quality {
  /** use(look, ratio): called when the look changes. size(ratio): only the drawing size changes. */
  constructor(renderer, use, size) {
    Object.assign(this, gpuInfo(renderer.getContext())); this.renderer = renderer; this.use = use; this.size = size; this.mode = 'auto'; this.uncapped = false; this.laptop = LAPTOP; this.last = LAST; this.pace = new Pace({ fps: 60 }); this.timer = new GpuTimer(renderer.getContext()); this.n = 0; this.found = null; this.changes = 0; this.reset();
  }
  get look() { return LOOKS[this.level]; }
  /** k: how much smaller than the look allows, 1 is full size. to: where it is going. base: where the game began. found: what probe() found out. */
  reset() {
    const f = this.found; this.level = this.mode === 'best' ? 0 : this.mode === 'fast' ? 4 : f ? f.level : this.soft ? LAST : this.weak ? LAPTOP + 1 : LAPTOP; this.k = this.to = this.mode === 'auto' && f ? f.k : 1; this.calm();
  }
  calm() { this.slow = this.good = this.prev = this.odd = 0; this.back = 10; this.base = this.k; this.raised = this.stepped = -1e9; this.skip = performance.now() + 800; this.moved = false; this.timer.reset(); }
  set(mode) { this.mode = mode; this.reset(); this.apply(); }
  /** Always the same look, for tests and pictures. */
  hold(level) { this.mode = 'hold'; this.level = level; this.k = this.to = this.base = 1; this.apply(); }
  full(i = this.level) { const l = LOOKS[i]; return Math.min(devicePixelRatio || 1, l.ratio, Math.sqrt((this.mode === 'best' ? 1e9 : l.px) / (innerWidth * innerHeight))); }
  ratio(i = this.level, k = this.k) { return this.full(i) * k; }
  pixels(i, k) { return innerWidth * innerHeight * this.ratio(i, k) ** 2; }
  apply() { this.timer.reset(); this.moved = false; this.changes++; this.use(this.look, this.ratio()); }
  /** At the start of a picture: take over a new drawing size. Not later, because it empties the canvas. */
  flush() { if (this.moved) { this.moved = false; this.changes++; this.size(this.ratio()); } }
  /** A new game or a new screen: the first moments are not a fair measure. */
  settle(ms = 600) { this.skip = performance.now() + ms; this.slow = 0; }
  /** Is it time to draw? rate: pictures per second wanted now. */
  due(now, rate) { this.pace.step = 1000 / rate; return this.uncapped || this.pace.due(now); }
  shadows() { return this.n++ % this.look.every === 0; }
  /** Rough work for the graphics card, to guess times: pixels, shadow map, and the shapes, which cost the same at every size. */
  cost(i = this.level, k = this.k) { const l = LOOKS[i]; return this.pixels(i, k) * (l.fine ? 1.3 : 1) + l.shadow * l.shadow * .06 + 1.2e6; }

  // ---------------------------------------------------------------- before the first picture, and between games
  /** Draw pictures nobody sees for a moment (a resting graphics card needs that to wake up), wait for each to be finished, and pick the best look that leaves plenty of room. fine(): gets the full materials ready. */
  async probe(draw, fine, time = null) {
    const gl = this.renderer.getContext(), px = new Uint8Array(4); this.time = time ?? ((n = 7, ms = 80) => { let best = 1e9; const T = performance.now(); for (let i = 0; i < n || (n > 2 && i < 60 && performance.now() - T < ms); i++) { const t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) best = Math.min(best, performance.now() - t); } return best; }); this.fine = fine;
    if (this.mode === 'best') { await fine(); this.apply(); } if (this.mode !== 'auto') return this.settle();
    let t; for (;;) { t = this.time(); if (t < 14 || this.level === LAST) break; this.level = Math.min(LAST, this.level + (t > 34 ? 2 : 1)); this.apply(); }
    this.seen = { ms: t, cost: this.cost() }; if (this.level === LAPTOP && t < ROOM) { await fine(); this.climb(); } this.found = { level: this.level, k: this.k }; this.calm();
  }
  /** Try the better looks, best first. Before a look is given up, a smaller drawing gets a chance. */
  climb() {
    const was = [this.level, this.k]; for (let i = 0; i < was[0]; i++) {
      this.level = i; this.k = this.to = 1; this.apply(); let t = this.time(); if (t > ROOM) t = Math.min(t, this.time(7, 250)); if (t > ROOM && t < ROOM * 2.2) { this.k = this.to = Math.max(.7, Math.min(1, Math.sqrt(ROOM / t) * .96)); this.apply(); t = this.time(); } if (t <= ROOM) { this.seen = { ms: t, cost: this.cost() }; return true; }
    } [this.level, this.k] = was; this.to = this.k; this.apply(); return false;
  }
  /** The window has another size now. A much larger picture than the one that was tried may have to be drawn a little smaller. */
  resized() { if (this.mode === 'auto' && this.seen && this.level < LAPTOP) { const t = this.seen.ms * this.cost(this.level, 1) / this.seen.cost; this.k = this.to = this.base = t > ROOM ? Math.max(.7, Math.sqrt(ROOM / t)) : 1; this.found.k = this.k; } this.apply(); this.settle(); }
  /** On the menu and before a game: the only moment when the look may change after the start. */
  between() {
    if (this.mode !== 'auto') return; const p = this.pixels(this.level, this.to);
    if (this.to < .72 && this.level < LAST) { while (this.level < LAST && this.k < .72) { this.level++; this.k = this.to = Math.min(1, Math.sqrt(p / this.pixels(this.level, 1))); } this.found = { level: this.level, k: this.k }; this.calm(); this.tired = true; }
    else if (this.to === 1 && this.level > 0 && this.level <= LAPTOP && !this.weak && !this.tired && this.good > 20 && this.fine) { if (this.fine.ready?.()) { if (this.climb()) { this.found = { level: this.level, k: this.k }; this.calm(); } } else this.fine(); }
  }

  // ---------------------------------------------------------------- during a game: only the drawing size, and only if it has to be
  /** ms since the last picture, how much of it was JavaScript, and pictures per second wanted. */
  tell(ms, js, rate = 60, now = performance.now()) {
    const want = 1000 / rate, before = this.prev, top = this.level < LAPTOP; this.prev = ms; if (this.mode !== 'auto' || this.uncapped || now < this.skip || (ms > 400 && before < 200)) return;              // one long gap: another tab, a sleeping laptop
    const g = this.timer.ms ?? (this.seen ? this.seen.ms * 1.8 * this.cost() / this.seen.cost : null), known = this.timer.ms !== null, floor = Math.min(1, Math.sqrt(LEAST / this.pixels(this.level, 1)));
    if (ms > want * 1.35) { this.good = 0; this.slow += Math.min(ms, 250); } else { this.slow = Math.max(0, this.slow - ms * .5); this.good += ms / 1000; if (this.good > 3) this.odd = 0; }
    if (this.slow > (top ? 4000 : 650)) {
      this.slow = 0; if (js > ms * .75 && !(known && g > want * .6)) return;                             // the processor is the slow part: a smaller picture does not help
      if (known ? Math.max(g, js) < want * .7 : g !== null && g < want * .75 && this.odd++ < (top ? 4 : 1)) return;      // the game itself is quick, something else got in the way
      if (now - this.raised < 10000) this.back = Math.min(240, this.back * 2.5); let to = this.to * (ms > want * 2.4 ? .7 : .85); if (known) while (to > floor && g * this.cost(this.level, to) / this.cost() > want * .7) to *= .95; this.to = Math.max(floor, to);
    } else if (this.to < this.base && this.k === this.to && this.good > this.back && g * this.cost(this.level, Math.min(1, this.k * 1.1)) / this.cost() < want * (known ? .62 : 9)) { this.to = this.to * 1.1 > this.base ? this.base : this.to * 1.1; this.raised = now; this.good = 0; }
    if (this.k !== this.to && now - this.stepped > (this.k > this.to ? 70 : 220)) { this.stepped = now; this.k = this.k > this.to ? Math.max(this.to, this.k * .95) : Math.min(this.to, this.k * 1.025); this.timer.reset(); this.moved = true; }      // a few percent at a time
  }
}
