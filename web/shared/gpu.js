// Keeps the 3D pages gentle: how strong is this computer, how often to draw, how large to draw while moving. No imports.

const ua = navigator.userAgent, touchMac = /Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1;
export const PHONE = navigator.userAgentData?.mobile ?? (/Android|iPhone|iPad|Mobile/i.test(ua) || touchMac);

/** { name, soft, weak }. soft: no graphics card at all. weak: phone, small laptop graphics, little memory or a data saver, so start with the light model. */
export function gpuInfo(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  const soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name), small = /intel.*\b(hd|uhd)\b|\bgma\b|mali|adreno|powervr|videocore|geforce (gt|mx) ?\d|radeon (r[2-5]|hd)\b/i.test(name);
  return { name, soft, weak: soft || small || PHONE || (navigator.deviceMemory || 8) <= 4 || !!navigator.connection?.saveData };
}

/** Frame pacing. In the requestAnimationFrame callback: if (!pace.due(now)) return; and after a frame of a moving picture: pace.tell(ms since the last frame).
 *  Draws at about 60 a second on any display. scale (min to 1) is how large to draw: it drops while frames stay slow and comes back when they are fine. */
export class Pace {
  constructor({ fps = 60, min = .5, scale = 1 } = {}) { Object.assign(this, { step: 1000 / fps, min, scale, hz: 1000 / 60, raf: 0, last: 0, slow: 0, good: 0, hold: 0 }); }
  due(now) { const d = now - this.raf; this.raf = now; if (d > 3 && d < 40) this.hz += (Math.min(d, this.hz * 1.5) - this.hz) * .1; if (now - this.last < this.step - .55 * this.hz) return false; this.last = now; return true; }
  tell(ms) {
    if (ms > 250) return false; const was = this.scale, now = performance.now();
    if (ms > this.step * 1.35) { this.good = 0; this.slow += ms > 40 ? 2 : 1; } else { this.slow = Math.max(0, this.slow - .34); this.good++; }
    if (this.slow > 8 && was > this.min) { this.scale = Math.max(this.min, was * (ms > 34 ? .7 : .84)); this.slow = 0; this.hold = now + 15000; } else if (this.good > 150 && was < 1 && now > this.hold) { this.scale = Math.min(1, was * 1.15); this.good = 0; }
    return this.scale !== was;
  }
}

const card = (el, title, text, { picture, links = [] }) => { el.innerHTML = `<div style="position:absolute;inset:0;display:grid;place-items:center;overflow:auto;padding:20px;background:#090a0b;color:#e7e9ec;font:13.5px/1.5 Inter,'Segoe UI',system-ui,sans-serif"><div style="width:min(560px,100%)">${picture ? `<img src="${picture}" alt="The robot" style="display:block;width:100%;border-radius:8px;margin-bottom:16px">` : ''}<b style="font-size:15px">${title}</b><p style="margin:6px 0 12px;color:#b4b9c0">${text}</p>${links.map(([t, h]) => `<a href="${h}" style="color:#e7e9ec;margin-right:16px">${t}</a>`).join('')}</div></div>`; };
/** Is WebGL 2 there? If not, put a picture and plain words into el and return false. o: { picture, links: [[text, href], ...] } */
export function need3D(el, o = {}) {
  let ok = false; try { const g = document.createElement('canvas').getContext('webgl2'); ok = !!g && 'DecompressionStream' in window; g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* no */ }
  if (!ok) card(el, '3D is not available in this browser', "This page needs WebGL 2. Use a current Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on in the browser's settings.", o); return ok;
}
/** Without a graphics card the processor would have to draw everything, slowly and hot. Ask first. Returns false when the page should stop. */
export function need3DCard(el, gpu, o = {}) {
  if (!gpu.soft || new URLSearchParams(location.search).has('anyway')) return true; const u = new URL(location.href); u.searchParams.set('anyway', '1');
  card(el, 'The graphics card is not in use', "This browser draws 3D with the processor, which is very slow and makes a computer run hot. Turn on hardware acceleration in the browser's settings and load the page again.", { ...o, links: [...(o.links || []), ['Open anyway', u.pathname + u.search + u.hash]] }); return false;
}
