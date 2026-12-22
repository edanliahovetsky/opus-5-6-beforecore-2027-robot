// Everything around the model: the index on the left, the title, the dock at the bottom and the drawer on the right.
import { $, h, btn, ic, icon, toggle, slider, lb, plural, download } from './ui.js';
import { KINDS } from './scene.js';
import { COLORS } from './overlays.js';
import { BRAND, slug, ASSEMBLIES, VIEWS, STAGES } from './names.js';

const short = n => String(n).replace(/Kraken /g, '').replace(/ VH-\d+.*$/, '').replace(/Battery ES.*$/, 'Battery'), sum = l => l.reduce((s, p) => s + p.lb, 0), pcs = l => l.reduce((s, p) => s + p.qty, 0), num = n => n.toLocaleString('en-US');
const link = (id, on, a, ...k) => h('a', { href: `../index.html${id ? `#${id}` : ''}`, onclick: ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); on(); }, ...a }, ...k);

export function makeInterface(X) {
  const { A, S } = X, man = S.man, entries = $('#entries'), dockEl = $('#dock'), drawer = $('#drawer'), sheet = $('#sheet'); let live = [], pane = [], paneId = null, track = null;

  // ---------------------------------------------------------------- places: the robot, its assemblies, their groups, the views
  const TREE = ASSEMBLIES.map(a => {
    const list = S.parts.filter(p => p.sub === a.sub), names = [...new Set(list.map(p => p.asm || a.sub))], home = n => { const base = n.replace(/ Hardware$/, ''); return base === n ? n : names.find(q => q !== n && !/ Hardware$/.test(q) && q.startsWith(base)) || n; }, m = new Map(); for (const n of names) if (home(n) === n) m.set(n, []);
    for (const p of list) m.get(home(p.asm || a.sub)).push(p); const last = n => +/^Hardware$/.test(n); return { ...a, id: slug(a.sub), list, groups: [...m].sort((p, q) => last(p[0]) - last(q[0])).map(([name, l]) => ({ name, id: slug(name), list: l })) };
  });
  const PLACE = new Map([['', { id: '', type: 'robot', name: BRAND }]]), GROUP = new Map(); for (const a of TREE) { PLACE.set(a.id, { id: a.id, type: 'asm', a, list: a.list, name: a.sub }); for (const g of a.groups) { const q = { id: `${a.id}/${g.id}`, type: 'group', a, g, list: g.list, name: g.name }; PLACE.set(q.id, q); for (const p of g.list) GROUP.set(p.i, q); } } for (const [id, name] of VIEWS) PLACE.set(id, { id, type: 'view', view: id, name });
  const place = id => PLACE.get(id) || PLACE.get(''), placeOf = p => GROUP.get(p.i), order = ['', ...TREE.map(a => a.id)];
  /** The assembly before or after this one, for the arrow keys. */
  const beside = d => { const k = order.indexOf(A.at.a?.id || ''), n = order.length; return order[(k + d + n) % n]; };

  // ---------------------------------------------------------------- motor stages
  const STAGE = (() => {
    const g = man.groups, near = (c, k) => g[k].kind === 'spin' && !/^wheel/.test(k) && Math.hypot(g[k].origin[0] - c[0], g[k].origin[2] - c[1]) < .06, beltParts = b => {
      const gs = Object.keys(g).filter(k => near(b.c1, k) || near(b.c2, k)), mx = (b.c1[0] + b.c2[0]) / 2, mz = (b.c1[1] + b.c2[1]) / 2, side = p => Math.sign(p.c[1]) === Math.sign(b.y[0]), belt = S.parts.filter(p => p.mat === 'HTD belt' && p.c[1] > b.y[0] - .15 && p.c[1] < b.y[1] + .15 && Math.hypot(p.c[0] - mx, p.c[2] - mz) < 2.2); return [...belt, ...S.parts.filter(p => gs.includes(p.group) && (!/^m_/.test(p.group) || side(p)))]; };
    return STAGES.map(q => {
      const bs = (q.belts || []).map(n => man.belts.find(b => b.name === n)).filter(Boolean), first = bs[0], motors = S.parts.filter(p => q.motor.test(p.name) && p.motor), list = [...new Set([...motors, ...bs.flatMap(beltParts), ...S.parts.filter(p => p.train && (q.group?.test(p.group) || q.parts?.test(p.name)))])], ratio = q.ratio ? q.ratio(man) : first.t2 / first.t1;
      return { ...q, key: `stage:${q.name}`, motors, list, ratio: `${ratio.toFixed(2).replace(/\.?0+$/, '')}:1`, belt: bs.length ? `${first.t1}T to ${first.t2}T, HTD 5M` : null };
    });
  })();

  // ---------------------------------------------------------------- index
  let find = ''; const box = h('input', { type: 'search', placeholder: 'Find part', 'aria-label': 'Find part', autocomplete: 'off', spellcheck: 'false' }), tree = h('div', { class: 'tree' }); entries.replaceChildren(h('div', { class: 'find' }, box, h('kbd', {}, '/')), tree);
  box.oninput = () => { find = box.value.trim().toLowerCase(); draw(); }; box.onkeydown = ev => { if (ev.key === 'Escape') { box.value = find = ''; box.blur(); draw(); ev.stopPropagation(); } else if (ev.key === 'Enter') tree.querySelector('.l2')?.click(); };
  const over = (e, key, list) => { e.onpointerenter = () => X.point(key, list); e.onpointerleave = () => X.point(null); return e; };
  const row = (id, cls, name, small, on, key, list) => over(link(id, () => { X.go(id); document.body.classList.remove('nav'); }, { class: `sub ${cls}${on ? ' on' : ''}`, 'aria-current': on ? 'true' : null }, h('span', {}, name), small ? h('small', {}, small) : null), key, list);
  const partRow = p => { const on = S.sel.has(p.i) && S.sel.size === 1; return over(link(`${placeOf(p).a.id}&part=${encodeURIComponent(p.name)}`, () => { X.show(p); document.body.classList.remove('nav'); }, { class: `sub l2${on ? ' on' : ''}${p.vis ? '' : ' away'}`, title: p.name }, h('span', {}, p.name)), `part:${p.i}`, [p]); };
  function draw() {
    const at = A.at, f = [], one = S.sel.size === 1 ? S.parts[[...S.sel][0]] : null, open = at.a || (one && at.type !== 'view' ? placeOf(one).a : null), openG = at.g || (one && open && placeOf(one).a === open ? placeOf(one).g : null);
    if (find) { const w = find.split(/\s+/), hit = S.parts.filter(p => { const t = `${p.name} ${p.pn} ${p.vendor} ${p.path}`.toLowerCase(); return w.every(q => t.includes(q)); }); f.push(h('div', { class: 'lab' }, plural(hit.length, 'part')), ...hit.slice(0, 120).map(partRow)); }
    else {
      f.push(h('div', { class: 'lab' }, 'Assemblies')); for (const a of TREE) { f.push(row(a.id, 'l0', a.sub, `${sum(a.list).toFixed(1)} lb`, at.a === a, `sub:${a.sub}`, a.list)); if (a === open) for (const g of a.groups) { f.push(row(`${a.id}/${g.id}`, 'l1', g.name, '', at.g === g, `group:${g.id}`, g.list)); if (g === openG) f.push(...g.list.map(partRow)); } }
      f.push(h('div', { class: 'lab' }, 'Views')); for (const [id, name] of VIEWS) f.push(row(id, 'l0', name, id === 'rules' ? `${man.checks.rules.filter(r => r.ok).length}/${man.checks.rules.length}` : '', at.id === id, null, null));
    }
    const y = entries.scrollTop; tree.replaceChildren(...f); entries.scrollTop = y; const on = [...tree.querySelectorAll('.on')].pop(); if (on && at !== draw.at) { draw.at = at; on.scrollIntoView({ block: 'nearest' }); } else if (one && draw.one !== one) on?.scrollIntoView({ block: 'nearest' }); draw.one = one;
    $('#toRobot').setAttribute('aria-current', at.id ? 'true' : 'page'); $('#where').textContent = at.id ? at.name : '';
  }

  // this page is already open: no need to load it again
  for (const e of [$('#toRobot'), $('.brand')]) e.onclick = ev => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; ev.preventDefault(); document.body.classList.remove('nav'); if (S.sel.size || A.stage) X.up(); if (A.at.id) X.go(''); else X.fit(-38, 20, .9); };

  // ---------------------------------------------------------------- title
  const titleEl = $('#title'), motorsOf = l => { const m = l.filter(p => p.motor), a = m.filter(p => /x60/i.test(p.name)).length, b = m.length - a; return [a ? `${a} Kraken X60` : null, b ? `${b} Kraken X44` : null]; };
  function facts() { const w = man.checks.weight, f = man.limits.frame; return [['Weight', `${w.total} lb`], ['Frame', `${f[0]} × ${f[1]} in`], ['Height', `${man.checks.states.start.height.toFixed(1)} in`], ['Krakens', `${S.parts.filter(p => p.motor).length}`], ['Parts', `${S.parts.length}`]]; }
  function specOf(at) {
    if (at.type === 'robot') return facts(); if (at.list) return [`${sum(at.list).toFixed(sum(at.list) < 1 ? 2 : 1)} lb`, plural(at.list.length, 'part'), ...motorsOf(at.list)];
    const st = man.states.find(s => s.id === A.state), ck = man.checks.states[A.state]; switch (at.view) {
      case 'exploded': return [`${S.parts.length} parts`, `${num(pcs(S.parts))} pieces`]; case 'electronics': return [`${S.wires.length} runs`, plural(new Set(S.wires.flatMap(w => [w.a, w.b])).size, 'device')];
      case 'power-train': return motorsOf(S.parts); case 'match-cycle': return [`${X.cyc.T.toFixed(0)} s`]; case 'positions': return [ck ? `${ck.height.toFixed(1)} in tall` : null, ck?.extension > .05 ? `${ck.extension.toFixed(1)} in out` : null];
      case 'section': { const k = axis(), c = A.clip[k]; return [`${{ x: 'Front', y: 'Side', z: 'Top' }[k]}, ${c.v.toFixed(2)} in`]; } case 'parts': return [`${num(pcs(S.parts))} pieces`, `${man.checks.weight.bare} lb`]; case 'rules': { const r = man.checks.rules; return [`${r.filter(q => q.ok).length} of ${r.length} pass`]; } } return [];
  }
  let lastTitle = '';
  function title() {
    const at = A.at, one = S.sel.size === 1 ? S.parts[[...S.sel][0]] : null, st = A.stage && STAGE.find(q => q.name === A.stage), run = one?.run, trail = []; let name = at.name, spec = specOf(at), cls = '';
    if (at.id) trail.push([BRAND, '']); if (at.type === 'group') trail.push([at.a.sub, at.a.id]);
    if (one) { trail.push([at.name, at.id]); if (!at.id) trail.pop(); if (trail.length === 0) trail.push([BRAND, '']); cls = 'part'; name = one.name; spec = run ? [`${short(run.a?.name || one.wire.a)} to ${short(run.b?.name || one.wire.b)}`, KINDS[run.kind][0], run.gauge, run.breaker] : [one.pn !== 'Custom' ? one.pn : null, one.vendor, one.mat, `${lb(one.lb)} lb`, one.qty > 1 ? `×${one.qty}` : null]; }
    else if (st) { trail.push([at.name, at.id]); name = st.name; spec = [st.ratio, st.spec, st.belt]; }
    else if (S.sel.size > 1) { const l = [...S.sel].map(i => S.parts[i]); trail.push([at.name, at.id]); cls = 'part'; name = A.selName || plural(l.length, 'part'); const p = l[0]; spec = [p.pn !== 'Custom' ? p.pn : null, p.vendor, `${lb(sum(l))} lb`, `×${num(pcs(l))}`]; }
    else if (at.view === 'positions') { trail.push([at.name, at.id]); name = man.states.find(s => s.id === A.state)?.title || at.name; }
    spec = spec.filter(Boolean); const key = [name, cls, trail.map(q => q[0])].join('|'), act = one && !run, gone = S.parts.some(p => !p.vis); if (key + gone !== lastTitle) {
      lastTitle = key + gone; const step = at.type === 'asm' && !one ? h('span', { class: 'step' }, ic('prev', 'Previous assembly (left arrow)', () => X.go(beside(-1))), ic('next', 'Next assembly (right arrow)', () => X.go(beside(1)))) : null;
      titleEl.replaceChildren(trail.length ? h('nav', { class: 'trail', 'aria-label': 'Up' }, trail.map(([n, id]) => link(id, () => X.up(id), {}, n))) : '', h('h1', { class: cls }, name, step), h('p', { class: `spec${at.id || one || cls ? '' : ' big'}` }), act || gone ? h('div', { class: 'acts' }, ...(act ? [btn('Isolate', () => X.only(one), { title: 'I' }), btn('Hide', () => X.hide([one]), { title: 'H' })] : []), gone ? btn('Show all', () => X.unhide()) : '') : ''); titleEl.classList.remove('in'); void titleEl.offsetWidth; titleEl.classList.add('in');
    }
    const e = titleEl.querySelector('.spec'), t = spec.join('|'); if (e.dataset.t !== t) { e.dataset.t = t; e.replaceChildren(...spec.map(q => Array.isArray(q) ? h('span', {}, h('small', {}, q[0]), q[1]) : h('span', {}, q))); }
  }

  // ---------------------------------------------------------------- dock
  const L = f => { live.push(f); f(); return f; }, chip = (name, get, on, a = {}) => { const { color, note, ...r } = a, b = h('button', { class: `chip${color ? ' dot' : ''}`, style: color ? { '--c': color } : null, onclick: on, ...r }, name, note ? h('small', {}, note) : null); L(() => { const v = !!get(); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); }); return b; }, gapEl = () => h('i', { class: 'sep' }), seg = (...k) => h('div', { class: 'seg' }, ...k);
  const axis = () => ['x', 'y', 'z'].find(k => A.clip[k].on) || A.axis || 'y', flip = id => (paneId === id ? shut() : openPane(id));
  function dock() {
    const at = A.at; live = []; track = null; let k = [], cls = ''; switch (at.view) {
      case 'exploded': { const s = slider('Exploded', 0, 1, .002, () => S.explode, v => { X.setExplode(v); X.hash(); }, v => `${Math.round(v * 100)}%`); L(s.sync); k = [s]; cls = 'one'; break; }
      case 'section': { const lim = { x: [-17.4, 17.4], y: [-18, 18], z: [0, 19] }, use = q => { const o = axis(); A.axis = q; if (o !== q) X.setClip(o, { on: false }); X.setClip(q, { on: true }); const v = { x: [0, 6], y: [90, 6], z: [-90, 62] }[q]; X.fit(v[0], v[1], .9); dock(); title(); }, q = axis(), s = slider('Cut', ...lim[q], .02, () => A.clip[q].v, v => { X.setClip(q, { on: true, v }); title(); }, v => `${v.toFixed(2)} in`); L(s.sync);
        k = [seg(...[['y', 'Side'], ['x', 'Front'], ['z', 'Top']].map(([a, n]) => chip(n, () => axis() === a, () => use(a)))), s, chip('Flip', () => A.clip[q].flip, () => { X.setClip(q, { flip: !A.clip[q].flip }); sync(); }), gapEl(), chip('Measure', () => A.measure.on, () => { X.setMeasure(!A.measure.on); sync(); }, { title: 'M' }), chip('Clear', () => 0, X.clearMeasure)]; const c = k.at(-1); L(() => { c.hidden = !A.measure.list.length; }); break; }
      case 'electronics': k = [...Object.keys(KINDS).filter(q => S.wires.some(w => w.kind === q)).map(q => chip(KINDS[q][0], () => S.kindOn.has(q), () => { S.kindOn.has(q) ? S.kindOn.delete(q) : S.kindOn.add(q); S.styled = true; X.wake(); sync(); }, { color: KINDS[q][1] })), gapEl(), chip('Under cover', () => !X.coverOff(), () => { X.coverTo(X.coverOff() ? 0 : -14); sync(); }), chip('Exploded', () => A.wide, () => { A.wide = S.eExplode < .5; X.explodeTo(+A.wide, 2, true); sync(); }), chip('Connections', () => paneId === 'connections', () => flip('connections'))]; break;
      case 'power-train': k = [...STAGE.map(q => chip(q.name, () => A.stage === q.name, () => X.stage(q.name))), gapEl(), chip('Spin', () => A.run.drum, () => { const v = !A.run.drum; for (const q in A.run) A.run[q] = v; X.wake(); sync(); })]; break;
      case 'match-cycle': k = timebar(); cls = 'time'; break;
      case 'positions': k = [...man.states.map(s => chip(s.title, () => A.state === s.id, () => { X.setState(s.id); X.hash(true); title(); })), gapEl(), chip('Joints', () => paneId === 'joints', () => flip('joints'))]; break;
      case 'rules': k = [['perimeter', 'Frame perimeter'], ['bumper', 'Bumper zone'], ['start', 'Start height'], ['extension', 'Extension'], ['com', 'Center of mass']].map(([q, n]) => chip(n, () => X.ov.on[q], () => { X.limit(q, !X.ov.on[q]); sync(); }, { color: COLORS[q] })); break;
    }
    dockEl.className = cls; dockEl.hidden = !k.length; dockEl.replaceChildren(...k); X.wake();
  }
  function timebar() {
    const c = X.cyc, play = h('button', { class: 'play', onclick: () => { if (A.playing) A.playing = false; else X.enterCycle(true); sync(); } }), t = h('div', { class: 'trk', role: 'slider', tabindex: 0, 'aria-label': 'Time', 'aria-valuemin': 0, 'aria-valuemax': c.T.toFixed(1) }), segs = c.chapters.map((q, i) => { const e = (c.chapters[i + 1]?.t ?? c.T) - q.t, u = h('u'), b = h('i', { style: { 'flex-grow': `${e}` } }, u); b._a = q.t; b._e = e; b._u = u; return b; }), now = h('b'), sec = h('small', { class: 'num' }); t.append(...segs);
    const to = ev => { const r = t.getBoundingClientRect(); X.seek((ev.clientX - r.left) / r.width * c.T); }; let res = false; t.onpointerdown = ev => { t.setPointerCapture(ev.pointerId); res = A.playing; A.playing = false; to(ev); }; t.onpointermove = ev => { if (t.hasPointerCapture(ev.pointerId)) to(ev); }; t.onpointerup = () => { if (res) { A.playing = true; res = false; } sync(); }; t.onkeydown = ev => { const s = { ArrowRight: .5, ArrowLeft: -.5 }[ev.key]; if (s) { ev.preventDefault(); ev.stopPropagation(); X.seek(A.t + s); } };
    track = { play, segs, now, sec, t, on: null }; L(() => { if (track.on !== A.playing) { track.on = A.playing; play.replaceChildren(icon(A.playing ? 'pause' : 'play')); play.setAttribute('aria-label', A.playing ? 'Pause' : 'Play'); } });
    const cam = chip('Auto camera', () => A.directed, () => { A.directed = !A.directed; X.seek(A.t); }), sp = seg(...[.25, .5, 1, 2].map(v => chip(`${v}×`, () => A.speed === v, () => { A.speed = v; sync(); }))); time(); return [play, h('div', { class: 'now' }, now, sec), t, cam, sp];
  }
  function time() { if (!track) return; const c = X.cyc, q = c.chapters.findLast(k => A.t >= k.t - .001) || c.chapters[0]; for (const b of track.segs) b._u.style.width = `${Math.min(1, Math.max(0, (A.t - b._a) / b._e)) * 100}%`; if (track.name !== q.name) track.now.textContent = track.name = q.name; track.sec.textContent = `${A.t.toFixed(1)} s`; track.t.setAttribute('aria-valuenow', A.t.toFixed(1)); }

  // ---------------------------------------------------------------- drawer
  const PANES = { parts: ['Parts list', bom], rules: ['Rule checks', rules], connections: ['Connections', connections], joints: ['Joints', joints] }, P = f => { pane.push(f); f(); return f; };
  function openPane(id) { paneId = id; pane = []; const [name, fill] = PANES[id]; $('#dtitle').textContent = name; sheet.replaceChildren(); sheet.scrollTop = 0; document.body.classList.add('drawer'); document.body.classList.toggle('wide', id === 'parts'); fill((...k) => sheet.append(...k)); X.resize(); sync(); }
  function shut() { if (!paneId) return; paneId = null; pane = []; document.body.classList.remove('drawer', 'wide'); sheet.replaceChildren(); X.resize(); sync(); }
  $('#dclose').append(icon('x')); $('#dclose').onclick = () => { if (['parts', 'rules'].includes(A.at.view)) X.go(''); else shut(); };

  function joints(add) {
    const g = man.groups, joint = (k, label, u) => { const [a, b] = [...g[k].range].sort((p, q) => p - q), s = slider(label, a, b, .5, () => S.joints[k] ?? 0, v => { X.leaveCycle(); S.setJoints({ [k]: v }); X.wake(); }, v => `${v.toFixed(u === 'in' ? 1 : 0)}${u === 'in' ? ' in' : '°'}`); P(s.sync); return s; }, run = (k, n) => { const t = toggle(n, () => A.run[k], v => { X.leaveCycle(); A.run[k] = v; X.wake(); }); P(t.sync); return t; };
    const st = slider('Steering', -180, 180, 1, () => A.steer, v => { X.leaveCycle(); A.steer = v; S.robot.swerve([v, v, v, v], [0, 0, 0, 0]); S.moved = true; X.wake(); }, v => `${v}°`); P(st.sync); const color = toggle('Blue bumpers', () => S.blue, v => { S.blue = v; S.styled = true; X.wake(); });
    add(h('div', { class: 'pad' }, joint('hood', 'Hood', 'deg'), joint('hooks', 'Hooks', 'deg'), joint('bumpers', 'Bumpers', 'in'), g.undercover ? joint('undercover', 'Under cover', 'in') : null, st, h('h3', {}, 'Spin'), run('rollers', 'Intake'), run('kicker', 'Kicker'), run('drum', 'Drum'), run('drive', 'Wheels'), h('h3', {}, 'Color'), color));
  }

  let runEls = new Map(), canEls = new Map();
  const runName = w => { const n = w.p.name.replace(/^[^:]*:\s*/, ''); return w.a && w.b && n === w.p.name ? `${short(w.a.name)} to ${short(w.b.name)}` : short(n); }, peek = w => { if (A.pin) return; S.light(w); X.wake(); lit(w); };
  function connections(add) {
    runEls = new Map(); canEls = new Map(); const map = canMap(); if (map) add(h('div', { class: 'pad' }, h('h3', {}, 'CAN bus'), map));
    for (const k of Object.keys(KINDS)) { const l = S.wires.filter(w => w.kind === k); if (!l.length) continue; add(h('h3', { class: 'in' }, KINDS[k][0], h('small', {}, `${l.length}`))); for (const w of l) { const e = h('button', { class: 'run', style: { '--c': KINDS[k][1] }, title: w.p.name, onmouseenter: () => peek(w), onmouseleave: () => peek(null), onclick: () => pin(w) }, h('span', {}, runName(w)), h('small', {}, [w.gauge, w.breaker].filter(Boolean).join(', '))); runEls.set(w, e); add(e); } } lit(A.pin);
  }
  function pin(w) { const on = A.pin !== w; A.pin = on ? w : null; S.light(A.pin); X.select(on ? [w.p.i] : []); lit(A.pin); if (on) X.look([w.p, w.a, w.b].filter(Boolean), 1.5); X.wake(); }
  function lit(w, scroll) { if (paneId !== 'connections') return; for (const [k, e] of runEls) e.classList.toggle('on', k === w); for (const [k, e] of canEls) e.classList.toggle('on', k === w || (w && (k === w.a || k === w.b))); if (scroll && w) runEls.get(w)?.scrollIntoView({ block: 'nearest' }); }
  function canMap() {
    const ws = S.wires.filter(w => w.kind === 'can' && w.a && w.b); if (!ws.length) return null; const adj = new Map(), join = (a, b, w) => (adj.get(a) || adj.set(a, []).get(a)).push([b, w]); for (const w of ws) { join(w.a, w.b, w); join(w.b, w.a, w); }
    const seen = new Set(), used = new Set(), rows = [], NS = 'http://www.w3.org/2000/svg', el = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const [p, q] of Object.entries(a)) typeof q === 'function' ? e.addEventListener(p.slice(2), q) : e.setAttribute(p, q); e.append(...k); return e; }, W = 276, w2 = 126, hh = 25, gap = 13; let n = 0; const pos = new Map(), links = [];
    const starts = [...adj.keys()].sort((a, b) => (/canivore|systemcore/i.test(b.name) - /canivore|systemcore/i.test(a.name)) || adj.get(a).length - adj.get(b).length); for (const s of starts) { if (seen.has(s)) continue; if (rows.length) n += n % 2 ? 3 : 2; const go = a => { seen.add(a); const r = Math.floor(n / 2), c = r % 2 ? 1 - n % 2 : n % 2; pos.set(a, [c ? W - w2 : 0, r * (hh + gap)]); rows.push(a); n++; for (const [b, w] of adj.get(a)) { if (used.has(w)) continue; used.add(w); links.push([a, b, w]); if (!seen.has(b)) go(b); } }; go(s); }
    const mid = a => [pos.get(a)[0] + w2 / 2, pos.get(a)[1] + hh / 2], svg = el('svg', { class: 'can', viewBox: `0 0 ${W} ${Math.max(...[...pos.values()].map(p => p[1])) + hh + 2}`, width: '100%', role: 'img', 'aria-label': `CAN bus with ${rows.length} devices` });
    for (const [a, b, w] of links) { const d = `M${mid(a)}L${mid(b)}`, l = el('path', { class: 'lk', d }), hit = el('path', { class: 'lh', d, onpointerenter: () => peek(w), onpointerleave: () => peek(null), onclick: () => pin(w) }); canEls.set(w, l); svg.append(l, hit); }
    for (const a of rows) { const [x, y] = pos.get(a), g = el('g', { class: 'nd', transform: `translate(${x} ${y})`, onclick: () => X.select([a.i]), onpointerenter: () => X.point(`part:${a.i}`, [a]), onpointerleave: () => X.point(null) }, el('title', {}, a.name), el('rect', { width: w2, height: hh, rx: 5 }), el('text', { x: 8, y: 16.5 }, short(a.name).slice(0, 20))); canEls.set(a, g); svg.append(g); } return svg;
  }

  let bq = '', bs = 'sub', bd = 1; for (const r of man.bom) r.name = (/kraken x\d+/i.exec(r.name)?.[0] || r.name).replace(/,? to$|,$/, '');        // one row covers every use of a motor
  function bom(add) {
    const q = h('input', { type: 'search', placeholder: 'Find', 'aria-label': 'Find in the parts list' }), tb = h('tbody'), th = (k, n, c) => h('th', { class: c }, h('button', { onclick: () => { bs === k ? bd = -bd : (bs = k, bd = k === 'lb' || k === 'qty' ? -1 : 1); fill(); } }, n)); q.value = bq; q.oninput = () => { bq = q.value.trim().toLowerCase(); fill(); };
    const rows = () => { const w = bq.split(/\s+/).filter(Boolean), l = man.bom.filter(r => w.every(k => `${r.name} ${r.pn} ${r.vendor} ${r.mat} ${r.sub}`.toLowerCase().includes(k))); return bs === 'sub' ? l : [...l].sort((a, b) => (typeof a[bs] === 'number' ? a[bs] - b[bs] : String(a[bs]).localeCompare(String(b[bs]))) * bd); };
    const line = r => { const ids = r.ids.map(i => S.byId.get(i)?.i).filter(i => i !== undefined), on = () => ids.length && ids.length === S.sel.size && ids.every(i => S.sel.has(i)), e = h('tr', { class: 'i', tabindex: 0, onclick: () => { const v = on(); A.selName = r.name; X.select(v ? [] : ids); }, onkeydown: ev => { if (ev.key === 'Enter') ev.currentTarget.click(); } }, h('td', {}, r.name, h('small', {}, r.pn === 'Custom' ? r.mat : `${r.pn}, ${r.vendor}`)), h('td', { class: 'r' }, num(r.qty)), h('td', { class: 'r' }, lb(r.lb))); e._on = on; return e; };
    const fill = () => { const l = rows(), f = document.createDocumentFragment(); if (bs === 'sub') { const m = new Map(); for (const r of l) (m.get(r.sub) || m.set(r.sub, []).get(r.sub)).push(r); for (const [s, k] of m) { f.append(h('tr', { class: 'g' }, h('td', {}, s), h('td', { class: 'r' }, num(k.reduce((a, r) => a + r.qty, 0))), h('td', { class: 'r' }, lb(sum(k))))); f.append(...k.map(line)); } } else f.append(...l.map(line)); tb.replaceChildren(f); mark(); }, mark = () => { for (const e of tb.children) if (e._on) e.classList.toggle('on', !!e._on()); };
    add(h('div', { class: 'find' }, q, btn('CSV', csv, { title: 'Download' })), h('table', {}, h('thead', {}, h('tr', {}, th('name', 'Part'), th('qty', 'Qty', 'r'), th('lb', 'lb', 'r'))), tb)); fill(); P(mark);
  }
  function csv() { const c = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v; download('opus-parts.csv', [['Assembly', 'Part', 'Part number', 'Vendor', 'Material', 'Quantity', 'Weight lb'], ...man.bom.map(r => [r.sub, r.name, r.pn, r.vendor, r.mat, r.qty, r.lb]), ...(man.misc_lb ? [['Chassis', 'Small hardware allowance', '', '', '', 1, man.misc_lb]] : [])].map(r => r.map(c).join(',')).join('\n')); }

  function rules(add) {
    const all = man.checks.rules, line = r => h('div', { class: `rule${r.ok ? '' : ' bad'}` }, h('span', {}, r.rule.replace(/, [^,]+(, \d+ ft)?$/, m => r.state ? '' : m)), h('b', { class: 'num' }, r.value), h('small', { class: 'num' }, r.limit), h('i', { 'aria-label': r.ok ? 'Pass' : 'Fail' }));
    add(h('div', { class: 'rule top' }, h('span', {}, 'Rule'), h('b', {}, 'Robot'), h('small', {}, 'Limit'), h('i')), ...all.filter(r => !r.state).map(line)); for (const s of man.states) { const l = all.filter(r => r.state === s.id); if (l.length) add(h('h3', { class: 'in' }, s.title), ...l.map(line)); }
  }

  // ---------------------------------------------------------------- together
  /** After a move to another place. */
  function arrive() { const v = A.at.view, want = v === 'parts' || v === 'rules' ? v : null; if (want !== paneId) { if (want) openPane(want); else shut(); } dock(); draw(); title(); document.body.dataset.at = A.at.type === 'view' ? v : A.at.type; }
  function sync() { if (!A.at) return; for (const f of live) f(); for (const f of pane) f(); title(); time(); X.syncTools(); }
  const tick = () => { for (const f of live) f(); for (const f of pane) f(); };
  return { place, placeOf, beside, arrive, sync, tick, time, title, draw, lit, dock, STAGE, TREE, openPane, shut, focusFind: () => { box.focus(); box.select(); }, get pane() { return paneId; } };
}
