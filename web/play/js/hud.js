// Everything drawn as HTML over the field. Only touches the DOM when a value changes.
import { KEYS, PADS, TOUCH } from './input.js';
import { IN, RPM } from './util.js';
import { CAMS } from './camera.js';
const $ = id => document.getElementById(id), last = new Map();
const set = (id, v) => { if (last.get(id) !== v) { last.set(id, v); $(id).textContent = v; } }, cls = (id, c, on) => { const k = id + '.' + c; if (last.get(k) !== on) { last.set(k, on); $(id).classList.toggle(c, on); } }, css = (id, p, v) => { const k = id + '~' + p; if (last.get(k) !== v) { last.set(k, v); $(id).style.setProperty(p, v); } };
export const clock = s => { s = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const PHASE = { menu: '', countdown: 'Get ready', auto: 'Autonomous', gap: 'Scoring auto', teleop: 'Teleop', settle: 'Scoring Barn', over: 'Match over', practice: 'Practice' };
export class Hud {
  constructor() {
    this.pips = {};
    for (const s of ['near', 'far']) { const e = $(s + 'Pips'); e.innerHTML = '<i></i>'.repeat(12); this.pips[s] = [...e.children]; }
  }
  /** Key lists show only what the driving mode uses. turns: the mouse turns the robot. */
  keys(mode, turns) {
    const t = (rows, el) => { el.innerHTML = rows.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join(''); }, K = turns ? KEYS[mode].flatMap(r => r[0] === 'Mouse' ? [['Mouse', 'Turn robot'], ['Right drag', 'Look']] : [r]) : KEYS[mode];
    t(K, $('keysK')); t(PADS[mode], $('keysG')); t(TOUCH, $('keysT')); t(mode === 'easy' ? K : K.slice(0, 11), $('hint'));
  }
  /** Easy: one line that says what the button does now. names: { act, climb, touch } */
  prompt(text, names) {
    if (last.get('prompt') === text) return; last.set('prompt', text); const e = $('prompt'); e.classList.toggle('off', !text); e.textContent = text; if (!names.touch) for (const n of [names.act, names.climb]) if (new RegExp(`(Hold|Press) ${n}\\b`).test(text)) e.innerHTML = text.replace(`${n}`, `<kbd>${n}</kbd>`);
  }
  goal(text, ms = 7000) { const e = $('goal'); clearTimeout(this.goalT); e.textContent = text; e.classList.toggle('off', !text); if (text) this.goalT = setTimeout(() => e.classList.add('off'), ms); }
  touch(act, climb) { set('tAct', act); set('tClimb', climb); }
  update(sim, b, o) {
    const m = sim.mode === 'match', blue = sim.active.some(r => r.alliance !== b.alliance), foe = b.alliance === 'red' ? 'blue' : 'red'; set('time', m ? clock(sim.phase === 'teleop' || sim.phase === 'auto' || sim.phase === 'countdown' ? sim.clock : 0) : clock(sim.time)); set('phase', PHASE[sim.phase]); cls('time', 'warn', sim.phase === 'teleop' && sim.clock <= 20);
    set('mine', String(sim.total(b.alliance))); css('mine', '--c', `var(--${b.alliance})`); cls('theirs', 'off', !blue); set('theirs', String(sim.total(foe))); css('theirs', '--c', `var(--${foe})`);
    for (const q of sim.field.openings) { if (q.alliance !== b.alliance) continue; const s = q.name === 'Near Silo' ? 'near' : 'far', n = q.count; if (last.get(s) !== n + '|' + (q.open > 0)) { last.set(s, n + '|' + (q.open > 0)); this.pips[s].forEach((p, i) => { p.className = i < n ? 'on' : i > 9 ? 'maybe' : ''; }); $(s + 'N').textContent = q.open > 0 ? 'open' : String(n); } cls(s + 'Row', 'sel', o.state !== null && b.aim?.o === q); }
    set('doorN', String(sim.field.ports.filter(p => p.alliance === b.alliance).reduce((a, p) => a + p.total, 0))); cls('doorRow', 'sel', b.aim?.kind === 'door');
    cls('s1', 'on', b.held.length > 0); cls('s2', 'on', b.held.length > 1); const A = b.aim, man = b.in.manual, st = o.state;
    const up = b.climb === 'supported', label = !b.enabled ? 'Robot off' : up ? 'On the Barn' : !b.held.length ? 'No Seed' : st === 'ready' ? 'Ready' : b.why ? b.why[0].toUpperCase() + b.why.slice(1) : b.in.shoot ? (Math.abs(b.drum * RPM - b.drumSet) > 50 ? 'Spinning up' : 'Aiming') : 'In range'; set('ready', o.easy && b.enabled && !up && b.held.length && st !== 'ready' && !b.in.shoot ? b.held.length > 1 ? '2 Seeds' : '1 Seed' : label); $('ready').dataset.s = !b.enabled || up || !b.held.length || (b.why && !b.in.shoot) ? 'idle' : st ?? 'idle';
    set('target', A ? `${A.kind === 'silo' ? A.o.name : 'Barn Door'}` : '-'); set('dist', A ? `${Math.max(0, A.gap / 12).toFixed(1)} ft` : ''); set('rpm', String(Math.round(b.drum * RPM / 10) * 10)); css('rpmBar', '--v', (b.drum * RPM / 4700).toFixed(3)); css('rpmBar', '--s', (b.drumSet / 4700).toFixed(3)); set('hood', `${Math.round(b.hood)}°`); css('hoodBar', '--v', ((b.hood - 5) / 64).toFixed(3)); css('hoodBar', '--s', ((b.hoodSet - 5) / 64).toFixed(3));
    set('speed', (Math.hypot(b.v.x, b.v.y) / IN / 12).toFixed(1)); set('tAim', man ? 'Manual' : o.assist ? 'Auto-aim' : 'Aim yourself'); set('tFrame', o.frame === 'field' ? 'Camera relative' : 'Robot relative'); set('tIn', b.in.eject ? 'Reverse' : b.in.intake === 'off' ? 'Intake off' : b.held.length > 1 ? 'Full' : 'Intake on'); set('tCam', CAMS.find(c => c[0] === o.cam)[1]);
    const h = b.hooks, hk = !h.out ? (h.trip ? 'Releasing hooks' : m && sim.phase === 'teleop' && sim.clock <= 20 ? 'C: release hooks, then back onto the ramp' : '') : b.climb === 'supported' ? (h.caught.every(Boolean) ? 'On the Barn, hooks holding' : 'On the Barn, hooks not caught yet') : b.climb === 'touching' ? 'Touching the Barn' : 'Hooks out: back onto the ramp'; set('climb', hk); cls('climb', 'off', !hk || o.easy); cls('climb', 'good', b.climb === 'supported' && h.caught.every(Boolean)); cls('sat', 'on', b.sat > .12);
  }
  toast(t, c = '') { const e = document.createElement('div'); e.className = 'toast ' + c; e.textContent = t; const box = $('toasts'); box.append(e); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => e.classList.add('gone'), 1900); setTimeout(() => e.remove(), 2300); }
  clear() { $('toasts').textContent = ''; this.goal(''); this.prompt('', {}); }
  screen(n) { for (const s of ['menu', 'pause', 'over', 'loading']) $(s).classList.toggle('off', s !== n); document.body.dataset.screen = n || 'play'; const f = n && $(n).querySelector('[data-first]'); f?.focus({ preventScroll: true }); }
  /** One alliance: its total with the parts next to it. Two alliances: both totals, the parts of both and who did what. */
  summary(sim, b) {
    const A = b.alliance, foe = A === 'red' ? 'blue' : 'red', s = sim.score[A], z = sim.score[foe], st = b.stats, inn = st.silo + st.door, min = sim.mode === 'match' ? 2.5 : Math.max(sim.time / 60, .1), vs = sim.active.some(r => r.alliance !== A), many = sim.active.length > 1, Name = a => a === 'blue' ? 'Blue' : 'Red', mine = sim.total(A), theirs = sim.total(foe), cyc = st.cycles.filter(c => c > 1.2);
    const how = r => r.climb === 'supported' ? 'fully supported' : r.climb === 'touching' ? 'touching' : 'not on the Barn', rows = (vs ? [['Auto: Silos', 'siloAuto'], ['Auto: left start', 'leave'], ['Teleop: Silos', 'siloTele'], ['Barn Door', 'door'], ['Barn', 'barn']] : [['Silo releases, auto', 'siloAuto'], ['Left starting area in auto', 'leave'], ['Silo releases, teleop', 'siloTele'], ['Barn Door Seeds', 'door'], ['Barn', 'barn', many ? '' : how(b)]]);
    $('sumTitle').textContent = !vs || sim.mode !== 'match' ? 'Results' : mine === theirs ? 'Tie' : `${Name(mine > theirs ? A : foe)} wins`; $('sumFoe').textContent = vs ? `you played ${A}` : ''; $('sum').classList.toggle('two', vs); $('sumTotal').textContent = mine; $('sumTotal').style.setProperty('--c', `var(--${A})`); $('sumOther').classList.toggle('off', !vs); $('sumOther').textContent = theirs; $('sumOther').style.setProperty('--c', `var(--${foe})`);
    $('sumRows').innerHTML = rows.map(([a, k, n]) => vs ? `<tr><td>${s[k]}</td><td>${a}</td><td>${z[k]}</td></tr>` : `<tr><td>${a}${n ? ` <em>${n}</em>` : ''}</td><td>${s[k]}</td></tr>`).join('');
    const bots = [...sim.active].sort((p, q) => (p.alliance !== A) - (q.alliance !== A) || p.id - q.id); $('sumBots').classList.toggle('off', !many);
    $('sumBots').innerHTML = !many ? '' : '<tr><th>Robot</th><th>Seeds scored</th><th>Accuracy</th><th>Barn</th></tr>' + bots.map(r => { const n = r.stats.silo + r.stats.door; return `<tr><td><i style="--c:var(--${r.alliance})"></i>${r.number}${r === b ? ' <em>you</em>' : ''}</td><td>${n}</td><td>${r.stats.shots ? Math.round(n / r.stats.shots * 100) + '%' : '-'}</td><td>${r.climb === 'supported' ? 'Up' : r.climb === 'touching' ? 'Touching' : '-'}</td></tr>`; }).join('');
    const D = [['Seeds scored', inn], ['Accuracy', st.shots ? `${Math.round(inn / st.shots * 100)}% of ${st.shots}` : '-'], ['Seeds per minute', (inn / min).toFixed(1)], ['Longest shot', st.far ? `${((st.far - 17) / 12).toFixed(1)} ft` : '-'], ['Time between scoring trips', cyc.length ? `${(cyc.reduce((a, c) => a + c, 0) / cyc.length).toFixed(1)} s` : '-'], ['Top speed', `${(st.vmax / IN / 12).toFixed(1)} ft/s`], ['Distance driven', `${Math.round(st.dist / IN / 12)} ft`], ['Seeds waiting in Silos', sim.field.openings.filter(q => q.alliance === A).reduce((a, q) => a + q.count, 0)]].slice(many ? 2 : 0);
    $('sumStats').innerHTML = D.map(([a, v]) => `<div><span>${a}</span><b>${v}</b></div>`).join('');
  }
}
