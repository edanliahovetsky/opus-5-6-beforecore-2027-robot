// Goes into the page itself (tools/build_share.py): starts the big downloads while the scripts are still on their way, and shows real progress from the first second.
// web/shared/pack.js and robot.js take over what is in window.early instead of fetching it again.
(() => {
  const F = FILES, E = window.early = {}, all = Object.values(F).reduce((a, v) => a + v, 0), $ = i => document.getElementById(i), mb = v => (v / 1e6).toFixed(1); let got = 0;
  const show = () => { if (E.taken) return; const t = $('loadmsg') || $('loadText'), a = $('loadbar'), b = $('loadBar'); if (t) t.textContent = got < all ? `Loading, ${mb(got)} of ${mb(all)} MB` : 'Starting'; if (a) a.style.width = `${got / all * 80}%`; b?.style.setProperty('--v', got / all * .8); };
  for (const u in F) {
    const e = E[u] = { got: 0, size: F[u] };
    e.bytes = fetch(u).then(async r => { if (!r.ok) throw new Error(`${u}: ${r.status}`); const d = r.body.getReader(), list = []; for (;;) { const { done, value } = await d.read(); if (done) break; list.push(value); e.got += value.length; got += value.length; e.on?.(e.got, Math.max(e.got, e.size)); show(); } return new Uint8Array(await new Blob(list).arrayBuffer()); }); e.bytes.catch(() => {});
  }
  show();
})();
