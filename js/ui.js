/* Page behaviour: language, scroll-driven camera, controls, cost calculator. */
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let lang = 'ar', scene = null, tech = 0, moving = !calm;

/* ---- language: Arabic lives in the HTML, English in data-en ---- */
const texts = $$('[data-en]').map(e => ({ e, ar: e.textContent, en: e.dataset.en })), names = $$('[data-en-label]').map(e => ({ e, ar: e.getAttribute('aria-label'), en: e.dataset.enLabel }));
const motionLabel = () => { const b = $('#motion'); b.textContent = moving ? (lang === 'ar' ? 'أوقف الحركة' : 'Pause motion') : (lang === 'ar' ? 'شغّل الحركة' : 'Play motion'); b.removeAttribute('aria-pressed'); };
const setLang = l => { lang = l; root.lang = l; root.dir = l === 'ar' ? 'rtl' : 'ltr'; texts.forEach(t => t.e.textContent = t[l]); names.forEach(t => t.e.setAttribute('aria-label', t[l]));
  const b = $('#lang'); b.textContent = l === 'ar' ? 'English' : 'العربية'; b.lang = l === 'ar' ? 'en' : 'ar'; motionLabel(); calc(); split(); scene?.setDir(l === 'ar' ? 1 : -1); try { localStorage.setItem('gtus-lang', l); } catch {} layout(); };

/* ---- calculator ---- */
const n = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), val = id => +$('#c-' + id).value;
const unit = { km: v => [n(v), 'كم', 'km'], kmcost: v => ['$' + n(v, 1), 'مليون', 'million'], hubs: v => [n(v), '', ''], hubcost: v => ['$' + n(v, 1), 'مليار', 'billion'], flow: v => [n(v, 1), 'مليون برميل', 'million barrels'], use: v => [n(v) + '%', '', ''], rate: v => [n(v, 1) + '%', '', ''], years: v => [n(v), 'سنة', 'years'] };
const say = ([a, ar, en]) => `\u2066${a}\u2069 ${lang === 'ar' ? ar : en}`.trim();
const bn = v => say(['$' + n(v, 1), 'مليار', 'billion']);
let shown = null, aim = 0, gl = 0;
function glide(v) { aim = v; $('#r-price').dataset.v = '$' + n(v, 2); if (!moving || shown === null) { shown = v; $('#r-price').textContent = '$' + n(v, 2); return; } if (!gl) gl = requestAnimationFrame(function go() { shown += (aim - shown) * .16; const end = Math.abs(aim - shown) < .004; if (end) shown = aim; $('#r-price').textContent = '$' + n(shown, 2); gl = end ? 0 : requestAnimationFrame(go); }); }
function calc() {
  for (const k in unit) { const i = $('#c-' + k), t = say(unit[k](+i.value)); i.style.setProperty('--p', (i.value - i.min) / (i.max - i.min) * 100 + '%'); i.setAttribute('aria-valuetext', t.replace(/[\u2066\u2069]/g, '')); i.parentNode.querySelector('output').textContent = t; }
  const pipe = val('km') * val('kmcost') / 1000, hubs = val('hubs') * val('hubcost'), total = pipe + hubs, r = val('rate') / 100, y = val('years');
  const yearly = total * (r / (1 - (1 + r) ** -y)) + total * .04, vol = val('flow') * 365 * val('use') / 100;
  glide(yearly * 1000 / vol); $('#r-total').textContent = bn(total); $('#r-pipe').textContent = bn(pipe); $('#r-hubs').textContent = bn(hubs);
  $('#b-pipe').style.width = pipe / total * 100 + '%'; $('#b-hubs').style.width = hubs / total * 100 + '%'; $('#r-vol').textContent = say([n(vol), 'مليون برميل', 'million barrels']);
}
$('#calc').addEventListener('input', calc);
$('#reset').onclick = () => { $$('#calc input').forEach(i => { i.value = i.defaultValue; }); calc(); };

/* ---- camera stops: f is the point of the section that meets the middle of the screen ---- */
let stops = [], spans = {};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const plan = () => {
  const P = u => scene.pipePoint(u), out = [];
  const s = (id, f, p, t, o = {}) => out.push({ id, f, p, t, ...o });
  s('top', .4, V(116, 10, 214), V(120, 14.5, 0), { ox: .17, my: -.06, pfit: .36 });
  s('idea', .5, V(214, 74, 122), V(120, 9, 2), { ox: .18, my: .2 });
  s('source', .5, V(-112, 24, 74), V(-184, 7, 4), { ox: .13, my: .2 });
  for (let i = 0; i <= 8; i++) { const k = i / 8, u = .19 + k * .5, a = P(u), b = P(u + .05); s('pipe', .115 + k * .77, V(a.x - 9 + k * 6, Math.min(a.y + 6.5, -4), a.z + 29 - 5 * Math.sin(k * 6)), V(b.x + 5, b.y + 1, b.z - 1), { fit: 0, ox: .14, my: .19, lin: 1 }); }
  s('hub', .5, V(36, 46, 96), V(116, 17, 2), { ox: .19, my: .2 });
  s('load', .5, V(252, 15, 92), V(186, 7, 36), { ox: .21, my: .2 });
  s('world', .5, V(0, 0, 9), V(0, 0, 0), { globe: 1, ox: .15, my: .27 });
  const v = P(scene.valveAt), a = tech === 4 ? [V(252, 38, 118), V(178, 5, 48)] : [V(v.x + 1, v.y + 7, v.z + 38), V(v.x + 4, v.y + 3, v.z)];
  s('tech', .5, a[0], a[1], { fit: tech === 4 ? 1 : 0, ox: .16, my: .3 });
  s('cost', .5, a[0], a[1], { fit: tech === 4 ? 1 : 0, ox: .16, my: .3 });
  s('goals', .5, V(12, -25, 52), V(104, -4, 0), { ox: 0, my: 0, fit: 0 });
  s('saudi', .5, V(112, 14, 220), V(120, 20, 84), { ox: .19, my: .17, pfit: .42 });
  return out; };
function layout() { if (!scene) return; const y0 = scrollY; spans = {}; for (const e of $$('main>section')) { const r = e.getBoundingClientRect(); spans[e.id] = { top: r.top + y0, h: r.height, tone: e.dataset.tone }; } stops = plan().map(s => ({ ...s, y: spans[s.id].top + spans[s.id].h * s.f })); }
let inSaudi = false, now = '';
const pins = { hub: 'idea', yanbu: 'source', med: 'world', atl: 'world', ind: 'world', yan: 'world' };
function track() {
  const c = scrollY + innerHeight / 2; let i = 0; while (i < stops.length - 2 && stops[i + 1].y < c) i++;
  const a = stops[i], b = stops[i + 1]; let f = Math.min(1, Math.max(0, (c - a.y) / (b.y - a.y))); const raw = f;
  if (!(a.lin && b.lin)) { f = Math.min(1, Math.max(0, (f - .16) / .68)); f = f * f * (3 - 2 * f); }
  const near = f < .5 ? a : b; let v = near, veil = 0;
  if (!a.globe !== !b.globe) { veil = Math.max(0, 1 - Math.abs(f - .5) * 3.4); if (now !== '' && now !== !!near.globe) scene.snap(); }
  else v = { p: a.p.clone().lerp(b.p, f), t: a.t.clone().lerp(b.t, f), ox: a.ox == null || b.ox == null ? undefined : a.ox + (b.ox - a.ox) * f, my: (a.my ?? .2) + ((b.my ?? .2) - (a.my ?? .2)) * f, fit: near.fit, pfit: (a.pfit ?? 1) + ((b.pfit ?? 1) - (a.pfit ?? 1)) * f };
  now = !!near.globe; scene.setView(v); $('#veil').style.opacity = veil;
  const id = Object.keys(spans).findLast(k => spans[k].top <= c) || 'top', sp = spans[id];
  const pk = Math.min(1, Math.max(0, (scrollY - spans.pipe.top) / (spans.pipe.h - innerHeight))); $('#km').textContent = n(Math.round(pk * 120) * 10); $('#kmbar').style.transform = `scaleX(${pk})`;
  const top = Object.keys(spans).findLast(k => spans[k].top <= scrollY + 30) || 'top'; $('#bar').classList.toggle('deep', spans[top].tone === 'deep' || scrollY > spans.saudi.top + spans.saudi.h - 30);
  if (id === 'saudi' && !inSaudi) { inSaudi = true; scene.rise('saudi'); } else if (id !== 'saudi') { if (inSaudi) inSaudi = false; if (id !== 'goals') scene.show('brand'); }
  root.dataset.at = scene.at = id; $('#flow i').style.transform = `scaleY(${Math.min(1, scrollY / Math.max(1, root.scrollHeight - innerHeight))})`; return id;
}
const spot = {};
function labels() { const id = root.dataset.at; for (const k in pins) { const e = document.getElementById('pin-' + k), on = pins[k] === id; if (!on) { if (e.style.opacity !== '0') e.style.opacity = 0; continue; } scene.project(k, spot); const w = e.offsetWidth, x = Math.min(innerWidth - w - 8, Math.max(8, spot.x - w / 2)), up = k === 'hub' || k === 'yanbu' ? 62 : 52; e.style.transform = `translate(${x}px,${Math.max(70, spot.y - up)}px)`; e.style.opacity = spot.on ? 1 : 0; } }
const covered = () => { const s = spans.cost; return s && scrollY >= s.top && scrollY + innerHeight <= s.top + s.h; };

/* ---- controls ---- */
const choose = (box, b) => box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
$$('#hubs button').forEach(b => b.onclick = () => { choose($('#hubs'), b); scene?.focus(b.dataset.hub); });
$$('#systems button').forEach((b, i) => b.onclick = () => { choose($('#systems'), b); tech = i; scene?.tech(i); layout(); });
$('#again').onclick = () => { if (!moving) { moving = true; root.classList.remove('still'); scene?.setReduced(false); scene?.setRunning(true); motionLabel(); } scene?.rise('saudi'); };
$('#motion').onclick = () => { moving = !moving; root.classList.toggle('still', !moving); scene?.setReduced(!moving && calm); scene?.setRunning(moving); motionLabel(); };
$('#lang').onclick = () => setLang(lang === 'ar' ? 'en' : 'ar');
const links = $('#links'), menu = $('#menu'), shut = () => { links.classList.remove('open'); menu.setAttribute('aria-expanded', false); };
menu.onclick = () => menu.setAttribute('aria-expanded', links.classList.toggle('open'));
links.onclick = shut; addEventListener('keydown', e => { if (e.key === 'Escape' && links.classList.contains('open')) { shut(); menu.focus(); } });

/* ---- page motion: headline words, figures that count up, blocks that rise into view ---- */
function split() { const h = $('h1'), t = h.textContent; h.setAttribute('aria-label', t); h.innerHTML = ''; t.split(' ').forEach((w, i) => { const o = document.createElement('span'), s = document.createElement('span'); o.className = 'w'; o.setAttribute('aria-hidden', 'true'); s.textContent = w; s.style.animationDelay = .15 + i * .11 + 's'; o.append(s); h.append(o, ' '); }); }
if (!calm) {
  root.classList.add('anim');
  const rise = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('in', e.isIntersecting || e.boundingClientRect.top < 0)), { rootMargin: '0px 0px 60px 0px' });
  $$('.say>*,#goals h2,#goals li,.head,.f,.result,.basis').forEach(e => { const i = [...e.parentNode.children].indexOf(e); e.classList.add('rise'); e.style.transitionDelay = Math.min(i, 6) * .07 + 's'; rise.observe(e); });
  $$('.facts bdi').forEach((b, i) => { const txt = b.textContent, m = txt.match(/[\d,]+/)[0], to = +m.replace(/,/g, ''), t0 = performance.now() + 500 + i * 150; b.setAttribute('aria-label', txt); (function up() { const k = Math.min(1, Math.max(0, (performance.now() - t0) / 1500)); b.textContent = txt.replace(m, n(Math.round(to * (1 - (1 - k) ** 3)))); if (k < 1) requestAnimationFrame(up); })(); });
}
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') scene?.point(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); }, { passive: true });
addEventListener('click', e => { if (!e.target.closest('a,button,input,label,.solid,.pick,header') && !String(getSelection())) scene?.poke(e.clientX, e.clientY); });

/* ---- start ---- */
calc(); split();
const boot = () => {
  try { scene = GTUS_SCENE.create($('#sea'), { reduced: calm, covered, before: track, after: labels, lost: () => console.warn('GTUS: graphics context lost') }); }
  catch (e) { console.error(e); scene = null; $('#sea').remove(); $('#nogl').hidden = false; }
  if (scene) { scene.setRunning(moving); scene.tech(0); layout(); addEventListener('resize', layout); new ResizeObserver(layout).observe(document.body); scene.start(); setTimeout(() => scene.rise('brand'), calm ? 0 : 500); window.gtus = scene; }
  let l = 'ar'; try { l = localStorage.getItem('gtus-lang') || 'ar'; } catch {} if (l !== 'ar') setLang(l); else motionLabel();
};
(document.fonts?.load ? Promise.race([document.fonts.load('800 40px Alexandria'), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve()).then(boot, boot);
}
