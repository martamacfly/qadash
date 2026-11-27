// Perfiles de dispositivo (../personas.json) para qa-auto y dogfood «en móviles».
// Uso:
//   const P = require('./personas');
//   const {browser, ctx, page, persona} = await P.openAs('alumno-iphone-se', {anon: true});
//   ... flujo ...
//   await P.shot(page, persona, dir, '03-pregunta');      // captura + aviso de accesibilidad táctil
//   await P.reopen(page);                                  // salir y volver a entrar (ajustes que se leen al abrir)
//   await P.cutNetwork(ctx, 5000);                         // corte de red de 5 s
// Requiere QA_BASE (lo pide lib.js). Sesión: ../.auth/storage-state.json salvo {anon:true}.
const fs = require('fs');
const path = require('path');
const { FT } = require('./lib');
const pw = require(FT + '/.qa-login/node_modules/playwright-core');

const CATALOG = JSON.parse(fs.readFileSync(FT + '/personas.json', 'utf8'));

function get(id) {
  const p = CATALOG.personas.find((x) => x.id === id);
  if (!p) throw new Error(`Perfil desconocido: ${id}. Hay: ${CATALOG.personas.map((x) => x.id).join(', ')}`);
  return p;
}

function list(ids) {
  if (!ids || ids === 'default') return CATALOG.default.map(get);
  if (ids === 'all' || ids === 'todos') return CATALOG.personas;
  return (Array.isArray(ids) ? ids : String(ids).split(',')).map((s) => get(s.trim()));
}

async function openAs(id, opts = {}) {
  const persona = typeof id === 'string' ? get(id) : id;
  const desc = pw.devices[persona.device];
  if (!desc) throw new Error(`Playwright no tiene el dispositivo «${persona.device}»`);
  const engine = persona.engine === 'webkit' ? pw.webkit : pw.chromium;
  const browser = await engine.launch(persona.engine === 'webkit' ? { headless: true } : { channel: 'chrome', headless: true });
  const anon = opts.anon ?? persona.role === 'participant';
  const ctx = await browser.newContext({
    ...desc,
    storageState: anon ? undefined : FT + '/.auth/storage-state.json',
    locale: persona.locale,
    timezoneId: persona.timezone,
    colorScheme: persona.colorScheme || 'light',
    reducedMotion: persona.reducedMotion || 'no-preference',
    forcedColors: persona.forcedColors || 'none',
  });
  // Letra grande: escala lo que va en rem/em, como el ajuste de tamaño de texto del sistema.
  if (persona.textZoom && persona.textZoom !== 1) {
    const pct = Math.round(persona.textZoom * 100);
    await ctx.addInitScript((pct) => {
      const apply = () => {
        const s = document.createElement('style');
        s.dataset.qaTextZoom = '1';
        s.textContent = `html{font-size:${pct}% !important}`;
        (document.head || document.documentElement).appendChild(s);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
    }, pct);
  }
  if (persona.network === 'slow') await slowNetwork(ctx);
  const page = await ctx.newPage();
  if (persona.network === 'flaky') startFlaky(ctx);
  return { browser, ctx, page, persona };
}

// Red lenta (~400 kbps, 400 ms): retrasa cada petición; vale para los dos motores.
async function slowNetwork(ctx, delayMs = 400) {
  await ctx.route('**/*', async (route) => {
    await new Promise((r) => setTimeout(r, delayMs));
    await route.continue().catch(() => {});
  });
}

async function cutNetwork(ctx, ms = 5000) {
  await ctx.setOffline(true);
  await new Promise((r) => setTimeout(r, ms));
  await ctx.setOffline(false);
}

// Red que va y viene: corta 4 s cada ~25 s mientras el contexto esté abierto.
function startFlaky(ctx, everyMs = 25000, cutMs = 4000) {
  const t = setInterval(() => cutNetwork(ctx, cutMs).catch(() => clearInterval(t)), everyMs);
  ctx.on('close', () => clearInterval(t));
  return t;
}

// Salir y volver a entrar: recarga como lo haría quien cierra y abre la pestaña.
async function reopen(page) {
  const url = page.url();
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
}

// Controles táctiles de menos de 44×44 px y controles sin nombre accesible, en lo visible.
async function a11yTouch(page) {
  return page.evaluate(() => {
    const sel = 'a[href],button,[role=button],input,select,textarea,[role=link],[role=tab],[role=checkbox],[role=radio]';
    const out = { small: [], unnamed: [] };
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none') continue;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.value || el.getAttribute('alt') || '').trim();
      const label = name.slice(0, 40) || el.tagName.toLowerCase();
      if (r.width < 44 || r.height < 44) out.small.push(`${label} (${Math.round(r.width)}×${Math.round(r.height)})`);
      if (!name && !el.querySelector('img[alt]:not([alt=""]),svg title') && !(el.labels && el.labels.length)) out.unnamed.push(label);
    }
    // Texto que se sale de su caja en horizontal (cortado o desbordado)
    out.overflow = [...document.querySelectorAll('button,a,label,h1,h2,h3,p,span')]
      .filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' && e.innerText.trim())
      .slice(0, 15).map((e) => e.innerText.trim().slice(0, 40));
    out.hScroll = document.documentElement.scrollWidth > innerWidth + 1;
    return out;
  });
}

async function shot(page, persona, dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${persona.id}-${name}.png`);
  await page.screenshot({ path: file });
  const a = await a11yTouch(page).catch(() => null);
  return { file, a11y: a };
}

module.exports = { CATALOG, get, list, openAs, slowNetwork, cutNetwork, startFlaky, reopen, a11yTouch, shot };
