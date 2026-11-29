// QAdash — interfaz. Vanilla JS, sin build.

const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
};

// replaceChildren sin nulos (si no, el navegador pinta "null").
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};

async function api(path, body) {
  const opts = body === undefined ? {} : {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-qa-dash': '1' },
    body: JSON.stringify(body),
  };
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}

// kind: 'err' (por defecto, fallos), 'ok' (hecho) o 'warn' (falta algo / confirma).
function toast(msg, kind = 'err') {
  const icon = { ok: '✓', warn: '!', err: '✕' }[kind] ?? '';
  const t = h('div', { class: `toast ${kind}`, role: kind === 'err' ? 'alert' : 'status' },
    h('span', { class: 'toast-icon', 'aria-hidden': 'true' }, icon), h('span', {}, msg));
  let box = $('#toasts');
  if (!box) { box = h('div', { id: 'toasts', class: 'toasts' }); document.body.append(box); }
  box.append(t);
  setTimeout(() => t.remove(), kind === 'ok' ? 3000 : 5000);
}

// ─── Adjuntos: arrastrar, pegar o elegir ficheros ───────────────────────────
// El fichero se guarda en data/uploads/ y en el campo se escribe su ruta, que es lo que lee Claude.
async function uploadFile(file) {
  const r = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'x-qa-dash': '1', 'x-filename': encodeURIComponent(file.name || 'captura.png'), 'content-type': 'application/octet-stream' },
    body: file,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data.path;
}

function insertPaths(el, paths) {
  const text = paths.join('\n');
  if (el.tagName === 'TEXTAREA') {
    const { value, selectionStart: s, selectionEnd: e } = el;
    const before = value.slice(0, s);
    const after = value.slice(e);
    const pre = before && !before.endsWith('\n') ? '\n' : '';
    const post = after && !after.startsWith('\n') ? '\n' : '';
    el.value = before + pre + text + post + after;
    const pos = (before + pre + text).length;
    el.setSelectionRange(pos, pos);
  } else {
    el.value = [el.value.trim(), ...paths].filter(Boolean).join(', ');
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

async function attachFiles(el, files) {
  files = [...files].filter((f) => f.size || f.type);
  if (!files.length) return;
  el.classList.add('uploading');
  try {
    const paths = [];
    for (const f of files) paths.push(await uploadFile(f));
    // El chat se repinta con cada evento: si la caja ya no está en la página, se usa la nueva.
    const target = el.isConnected ? el : $('.composer textarea') ?? el;
    insertPaths(target, paths);
    target.focus();
  } catch (err) {
    toast(`No se pudo adjuntar: ${err.message}`);
  } finally {
    el.classList.remove('uploading');
  }
}

// Hace que un input/textarea acepte ficheros soltados o pegados (las capturas del portapapeles incluidas).
function acceptFiles(el) {
  el.addEventListener('paste', (ev) => {
    const files = ev.clipboardData?.files;
    if (files?.length) { ev.preventDefault(); attachFiles(el, files); }
  });
  el.addEventListener('dragover', (ev) => {
    if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
    ev.preventDefault();
    el.classList.add('dropping');
  });
  el.addEventListener('dragleave', () => el.classList.remove('dropping'));
  el.addEventListener('drop', (ev) => {
    el.classList.remove('dropping');
    if (!ev.dataTransfer?.files?.length) return;
    ev.preventDefault();
    attachFiles(el, ev.dataTransfer.files);
  });
  return el;
}

function attachButton(target) {
  const picker = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { attachFiles(target(), picker.files); picker.value = ''; } });
  return h('span', { class: 'attach' },
    picker,
    h('button', { class: 'btn small', type: 'button', title: 'Adjuntar capturas o ficheros (también puedes arrastrarlos o pegarlos)', onclick: () => picker.click() }, '📎 Adjuntar'));
}

// ─── Avisos: notificación del sistema + contador en la pestaña ──────────────
const NEEDS_YOU = new Set(['waiting', 'needs-input']);
const FINISHED = new Set(['done', 'error', 'error-turn']);
const lastStatus = new Map(); // id → estado visto en el último refresco
let statusesLoaded = false;

function askNotificationPermission() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  Notification.requestPermission().catch(() => {});
}
// El navegador solo deja pedir permiso tras un gesto del usuario: el primer clic.
document.addEventListener('click', askNotificationPermission, { once: true });

function notify(run, body) {
  const viewingIt = !document.hidden && location.hash === `#/run/${run.id}`;
  if (viewingIt || !('Notification' in window) || Notification.permission !== 'granted') return;
  const n = new Notification(run.title || `/${run.skill}`, { body, icon: '/logo.svg', tag: `qadash-${run.id}` });
  n.onclick = () => { window.focus(); location.hash = `#/run/${run.id}`; n.close(); };
}

function trackStatuses(runs) {
  for (const r of runs) {
    const before = lastStatus.get(r.id);
    lastStatus.set(r.id, r.status);
    if (!statusesLoaded || before === r.status) continue;
    if (NEEDS_YOU.has(r.status)) notify(r, r.status === 'needs-input' ? 'Claude te pregunta algo.' : 'Claude ha terminado su turno: te toca.');
    else if (FINISHED.has(r.status)) notify(r, r.status === 'done' ? 'Ejecución terminada.' : 'La ejecución ha terminado con error.');
  }
  statusesLoaded = true;
  const pending = runs.filter((r) => NEEDS_YOU.has(r.status) && !r.archived).length;
  document.title = pending ? `(${pending}) QAdash` : 'QAdash';
}

const STATUS_LABEL = {
  starting: 'arrancando',
  running: 'Claude trabajando',
  waiting: 'te toca',
  'needs-input': 'pregunta pendiente',
  done: 'terminada',
  error: 'error',
  'error-turn': 'error en el turno',
  stopped: 'detenida',
  detached: 'cortada',
};

const md = (text) => DOMPurify.sanitize(marked.parse(text ?? '', { gfm: true, breaks: false }));

const state = { skills: [], runs: [], es: null, runView: null };

// ─── Tema ───────────────────────────────────────────────────────────────────
const root = document.documentElement;
root.dataset.theme = store.get('theme', 'dark');
$('#theme-toggle').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  store.set('theme', root.dataset.theme);
});

// Skills renombradas: lleva favoritas, plantillas y filtro guardados en el navegador al nombre nuevo.
const RENAMED_SKILLS = { dogfood: 'qa-exploratorio' };
for (const [from, to] of Object.entries(RENAMED_SKILLS)) {
  const favs = store.get('favs', []);
  if (favs.includes(from)) store.set('favs', [...new Set(favs.map((n) => (n === from ? to : n)))]);
  const old = store.get(`presets:${from}`, null);
  if (old) {
    store.set(`presets:${to}`, { ...old, ...store.get(`presets:${to}`, {}) });
    try { localStorage.removeItem(`presets:${from}`); } catch { /* sin almacenamiento */ }
  }
  if (store.get('runsSkill', '') === from) store.set('runsSkill', to);
}

// ─── Favoritas (solo en este navegador) ─────────────────────────────────────
const getFavs = () => new Set(store.get('favs', []));
// Equipos favoritos en Tareas: salen primero en el panel y en la página.
const getTeamFavs = () => new Set(store.get('taskFavTeams', []));
function toggleTeamFav(team) {
  const favs = getTeamFavs();
  if (favs.has(team)) favs.delete(team); else favs.add(team);
  store.set('taskFavTeams', [...favs]);
}
const byTeamFav = (teams) => { const favs = getTeamFavs(); return [...teams].sort((a, b) => Number(favs.has(b.team)) - Number(favs.has(a.team))); };

function toggleFav(name) {
  const favs = getFavs();
  if (favs.has(name)) favs.delete(name); else favs.add(name);
  store.set('favs', [...favs]);
}
// Favoritas primero; dentro de cada bloque, el orden que ya traían.
function byFav(list) {
  const favs = getFavs();
  return [...list.filter((s) => favs.has(s.name)), ...list.filter((s) => !favs.has(s.name))];
}

// ─── Secciones: Inicio · Skills · Ejecuciones · Informes ───────────────────
function sectionOf(hash = location.hash) {
  if (/^#\/(skills|skill\/)/.test(hash)) return 'skills';
  if (/^#\/(ejecuciones|run\/)/.test(hash)) return 'runs';
  if (/^#\/informes/.test(hash)) return 'reports';
  if (/^#\/tareas/.test(hash)) return 'tasks';
  if (/^#\/estadisticas/.test(hash)) return 'stats';
  if (/^#\/configuracion/.test(hash)) return 'config';
  return 'home';
}

const RUN_GROUPS = [
  { key: 'you', label: 'Te toca', match: (r) => NEEDS_YOU.has(r.status) || (r.status === 'detached' && r.cutWhile) },
  { key: 'live', label: 'En curso', match: (r) => ['running', 'starting'].includes(r.status) },
  { key: 'done', label: 'Terminadas', match: (r) => ['done', 'stopped'].includes(r.status) || (r.status === 'detached' && !r.cutWhile) },
  { key: 'err', label: 'Con error', match: (r) => ['error', 'error-turn'].includes(r.status) },
];

const FILE_KIND = { html: 'HTML', md: 'Informe', feature: '.feature', features: 'Features' };

// Ejecuciones archivadas: fuera de los listados, pero sus informes siguen en Informes.
const activeRuns = () => state.runs.filter((r) => !r.archived);
const archivedRuns = () => state.runs.filter((r) => r.archived);

async function archiveRun(id, archived = true) {
  await api(`/api/runs/${id}/archive`, { archived });
  await refreshRuns();
}
async function archiveMany(list) {
  let ok = 0;
  for (const r of list) {
    try { await api(`/api/runs/${r.id}/archive`, { archived: true }); ok++; } catch { /* viva: se salta */ }
  }
  await refreshRuns();
  toast(`${ok} ${ok === 1 ? 'ejecución archivada' : 'ejecuciones archivadas'}.`, 'ok');
}

// Botón con confirmación en dos clics (sin diálogos del navegador).
function confirmButton(label, confirmLabel, onConfirm, cls = 'btn small danger') {
  return h('button', {
    class: cls, type: 'button',
    onclick: (ev) => {
      const b = ev.currentTarget;
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1';
        b.textContent = confirmLabel;
        setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = label; } }, 3000);
        return;
      }
      onConfirm();
    },
  }, label);
}
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const fileName = (p) => p.split('/').pop();

// Todos los informes: los de las ejecuciones de QAdash y los de las carpetas de config.reports.
// Cada uno: { id, path, kind, mtime, skill, title, run|null, source|null, count? }.
function allReports() {
  const out = [];
  const seen = new Set();
  for (const r of state.runs) {
    for (const f of r.files ?? []) {
      seen.add(f.path);
      out.push({ ...f, run: r, skill: r.skill, title: r.title, source: null });
    }
  }
  for (const f of state.external ?? []) {
    if (seen.has(f.path)) continue;
    out.push({ ...f, run: null, title: f.source ? `${f.source} · ${f.path.split('/').slice(-2, -1)[0] ?? ''}` : f.path });
  }
  return out.sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0));
}

// report.md, artefacto.html… no dicen nada solos: se les antepone su carpeta.
const GENERIC_NAMES = /^(report|informe|artefacto|index|summary|resumen)\.(md|html)$/i;
const reportName = (f) => {
  if (f.kind === 'features') return `${fileName(f.path)}/`;
  const name = fileName(f.path);
  return GENERIC_NAMES.test(name) ? `${f.path.split('/').slice(-2, -1)[0]} · ${name}` : name;
};
const viewUrl = (f) => (f.run
  ? `/view/${f.run.id}/${f.id}/${encodeURIComponent(fileName(f.path))}`
  : `/view/ext/${f.id}/${f.kind === 'features' ? '' : encodeURIComponent(fileName(f.path))}`);
const publishBtn = (f) => h('button', {
  class: 'btn small ghost', type: 'button',
  title: `Abre Claude en la terminal para publicar:\n${f.path}`,
  onclick: (ev) => {
    ev.preventDefault();
    (f.run ? api(`/api/runs/${f.run.id}/publish`, { file: f.path }) : api('/api/reports/publish', { id: f.id }))
      .then(() => toast('Terminal abierta: aprueba allí la publicación.', 'ok'))
      .catch((e) => toast(e.message));
  },
}, 'Publicar');

async function loadExternalReports(refresh = false) {
  const [ext, review, coverage, evals, pending, stats] = await Promise.allSettled([
    api(`/api/reports/external${refresh ? '?refresh=1' : ''}`), api('/api/review'), api('/api/coverage'), api('/api/evals'), api('/api/qa-pending'), api('/api/qa-stats')]);
  if (pending.status === 'fulfilled') state.qaPending = pending.value;
  if (stats.status === 'fulfilled') state.qaStats = stats.value;
  state.external = ext.status === 'fulfilled' ? ext.value : (state.external ?? []);
  state.review = review.status === 'fulfilled' ? review.value : (state.review ?? []);
  state.coverage = coverage.status === 'fulfilled' ? coverage.value : (state.coverage ?? []);
  state.evals = evals.status === 'fulfilled' ? evals.value : (state.evals ?? []);
}

// ─── Informes · Evaluaciones de las skills ──────────────────────────────────
// Cada pasada → puntuación 0-1 y una línea de texto, según el formato de su history.jsonl.
function evalScore(id, h) {
  if (id === 'revisor') {
    const tot = (h.falseOk ?? 0) + (h.controls ?? 0);
    return { score: tot ? ((h.detected ?? 0) + (h.controlsOk ?? 0)) / tot : 0, bad: (h.escaped ?? 0) + (h.missing ?? 0) + (h.falsePositives ?? 0) > 0,
      text: `${h.detected}/${h.falseOk} OK falsos detectados (${h.ideal ?? '?'} contradice) · ${h.controlsOk}/${h.controls} controles` };
  }
  return { score: h.total ? h.ok / h.total : 0, bad: (h.fails ?? []).length > 0,
    text: `${h.ok}/${h.total}${(h.fails ?? []).length ? ` · fallan: ${h.fails.join(', ')}` : ''}` };
}

function renderEvals() {
  const list = state.evals ?? [];
  if (!list.length) return h('p', { class: 'muted block' }, 'No encuentro las evaluaciones (qa-auto/evals y ~/.claude/evals).');
  const launch = (id) => { state.prefill = { skill: 'qa-evals', values: { which: [id] } }; location.hash = '#/skill/qa-evals'; };
  const runCheck = async (btn) => {
    btn.disabled = true;
    try {
      const r = await api('/api/evals/check-run', {});
      toast(`check_run: ${r.ok}/${r.total}${r.fails.length ? ` · fallan ${r.fails.join(', ')}` : ''}`, r.fails.length ? undefined : 'ok');
      state.evals = await api('/api/evals');
      renderReportsPage();
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
  return h('div', { class: 'block' },
    h('p', { class: 'muted' }, 'Pruebas de las propias skills. Repítelas tras cambiar una skill o la descripción de una skill: si algo baja respecto a la pasada anterior, ese cambio la ha empeorado.'),
    h('div', { class: 'eval-grid' }, list.map((e) => {
      const hist = e.history ?? [];
      const last = hist.at(-1);
      const prev = hist.at(-2);
      const L = last ? evalScore(e.id, last) : null;
      const P = prev ? evalScore(e.id, prev) : null;
      const trend = L && P ? (L.score > P.score ? 'sube' : L.score < P.score ? 'baja' : 'igual') : null;
      return h('article', { class: 'eval-card' },
        h('div', { class: 'cov-head' }, h('h3', {}, e.title), h('span', { class: 'muted mono' }, `${e.cases} casos`)),
        !e.exists ? h('p', { class: 'muted' }, `No existe ${e.dir}.`)
        : !last ? h('p', { class: 'muted' }, 'Todavía no hay ninguna pasada.')
        : h('div', {},
          h('div', { class: `eval-last${L.bad ? ' bad' : ''}` }, h('strong', {}, `${Math.round(L.score * 100)} %`), ' ', L.text),
          h('div', { class: 'muted' }, last.run ?? '',
            trend ? h('span', { class: `eval-trend ${trend}` }, ` · ${trend === 'sube' ? '▲ mejora' : trend === 'baja' ? '▼ empeora' : '= igual'} frente a la anterior`) : null)),
        hist.length > 1 ? h('div', { class: 'eval-spark', 'aria-label': 'Historial de pasadas' },
          hist.slice(-12).map((x) => {
            const S = evalScore(e.id, x);
            return h('span', { class: `eval-bar${S.bad ? ' bad' : ''}`, style: `height:${Math.max(8, Math.round(S.score * 100))}%`, title: `${x.run ?? ''}: ${S.text}` });
          })) : null,
        h('div', { class: 'cov-actions' },
          e.needsClaude
            ? h('button', { class: 'btn small primary', type: 'button', onclick: () => launch(e.id) }, 'Lanzar con /qa-evals')
            : h('button', { class: 'btn small primary', type: 'button', onclick: (ev) => runCheck(ev.currentTarget) }, 'Ejecutar ahora')));
    })));
}

// ─── Informes · Por revisar ─────────────────────────────────────────────────
const REVIEW_KINDS = [
  { kind: 'qa-auto', label: 'qa-auto · Pass que la revisión no pudo confirmar', skill: 'qa-auto',
    help: 'Retest «Pendiente de revisión QA» o «a confirmar en dispositivo real». Míralos tú y cambia el resultado en TestRail.' },
  { kind: 'exploratorio', label: 'qa-exploratorio · Hallazgos pendientes de validar', skill: 'qa-exploratorio',
    help: 'Falta un dato concreto para saber si son bugs. Consíguelo y pásalos a /report-bug o descártalos.' },
  { kind: 'drift-bug', label: 'qa-drift · Posibles bugs', skill: 'qa-drift',
    help: 'El código no cumple lo que decidió producto. Búscalos con /bug-clickup-finder antes de reportarlos.' },
  { kind: 'drift-obsoleto', label: 'qa-drift · Casos obsoletos', skill: 'qa-drift',
    help: 'La funcionalidad ya no existe o salió del alcance. Decide si borrarlos, moverlos o dejarlos.' },
];

function renderReview() {
  const items = state.review ?? [];
  const tr = state.testrailUrl?.replace(/\/$/, '');
  if (!items.length) return h('p', { class: 'muted block' }, 'Nada pendiente. Aquí aparecen los Retest que qa-auto no pudo confirmar, los hallazgos pendientes de qa-exploratorio y los obsoletos y posibles bugs de qa-drift.');
  const link = (x) => {
    if (tr && x.testId) return h('a', { href: `${tr}/index.php?/tests/view/${x.testId}`, target: '_blank', rel: 'noopener' }, `↗ T${x.testId}`);
    if (tr && x.caseId) return h('a', { href: `${tr}/index.php?/cases/view/${x.caseId}`, target: '_blank', rel: 'noopener' }, `↗ C${x.caseId}`);
    return null;
  };
  return h('div', { class: 'block' }, REVIEW_KINDS.map((k) => {
    const list = items.filter((x) => x.kind === k.kind);
    if (!list.length) return null;
    return h('section', { class: 'review-group' },
      h('div', { class: 'section-label' }, k.label, h('span', { class: 'count' }, ` · ${list.length}`)),
      h('p', { class: 'muted' }, k.help),
      h('div', { class: 'table-wrap' }, h('table', { class: 'cost-table review-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Qué'), h('th', {}, 'Por qué está aquí'), h('th', {}, 'Feature'), h('th', {}, ''))),
        h('tbody', {}, list.map((x) => h('tr', {},
          h('td', {}, x.title),
          h('td', { class: 'muted' }, x.reason || '—'),
          h('td', {}, h('div', {}, x.feature), h('div', { class: 'muted mono', title: x.where }, fmtDate(x.mtime))),
          h('td', { class: 'num' }, link(x))))))));
  }));
}

// ─── Informes · Cobertura (registros de qa-exploratorio) ────────────────────
function coverageBar(c) {
  const total = c.cubierto + c.parcial + c['sin probar'] || 1;
  return h('div', { class: 'cov-bar', role: 'img', 'aria-label': `${c.cubierto} cubiertas, ${c.parcial} parciales, ${c['sin probar']} sin probar` },
    [['cubierto', 'ok'], ['parcial', 'warn'], ['sin probar', 'none']].map(([k, cls]) =>
      c[k] ? h('span', { class: `cov-seg cov-${cls}`, style: `flex-grow:${c[k]}`, title: `${k}: ${c[k]} de ${total}` }) : null));
}

function exploreGaps(f) {
  const gaps = f.units.filter((u) => u.status !== 'cubierto')
    .sort((a, b) => (a.status === 'sin probar' ? 0 : 1) - (b.status === 'sin probar' ? 0 : 1)).slice(0, 8);
  state.prefill = {
    skill: 'qa-exploratorio',
    values: {
      target: f.feature,
      notes: `Sesión ${f.runs + 1}: empieza por lo que falta en el registro de cobertura (${f.slug}): ${gaps.map((u) => `${u.id} (${u.status})`).join(', ')}.`,
    },
  };
  location.hash = '#/skill/qa-exploratorio';
}

function renderCoverage() {
  const list = state.coverage ?? [];
  if (!list.length) return h('p', { class: 'muted block' }, 'Todavía no hay registros de cobertura. qa-exploratorio los crea al cerrar cada sesión, en dogfood-reports/_cobertura/.');
  const unitRow = (u) => h('li', { class: `cov-unit cov-${u.status === 'sin probar' ? 'none' : 'warn'}` },
    h('code', {}, u.id), u.what ? h('span', {}, ` · ${u.what}`) : null,
    u.notes ? h('div', { class: 'muted' }, u.notes) : null);
  return h('div', { class: 'block cov-grid' }, list.map((f) => {
    const todo = f.units.filter((u) => u.status !== 'cubierto')
      .sort((a, b) => (a.status === 'sin probar' ? 0 : 1) - (b.status === 'sin probar' ? 0 : 1));
    return h('article', { class: 'cov-card' },
      h('div', { class: 'cov-head' },
        h('h3', {}, f.feature),
        h('span', { class: 'muted mono' }, `${f.runs} ${f.runs === 1 ? 'sesión' : 'sesiones'}${f.lastDate ? ` · última ${f.lastDate}` : ''}`)),
      f.units.length ? coverageBar(f.counts) : h('p', { class: 'muted' }, 'Registro sin zonas: el informe de origen estaba vacío. La próxima sesión es la primera de verdad.'),
      f.units.length ? h('div', { class: 'cov-legend muted' },
        `${f.counts.cubierto} cubiertas · ${f.counts.parcial} a medias · ${f.counts['sin probar']} sin probar`) : null,
      todo.length ? h('details', { class: 'cov-todo' },
        h('summary', {}, `Lo que falta (${todo.length})`),
        h('ul', {}, todo.map(unitRow))) : null,
      h('div', { class: 'cov-actions' },
        h('button', { class: 'btn small primary', type: 'button', onclick: () => exploreGaps(f) }, 'Explorar lo que falta')));
  }));
}

// Plantillas guardadas de todas las skills, para «Lanzar rápido».
function allPresets() {
  const out = [];
  for (const s of state.skills) for (const name of Object.keys(getPresets(s.name))) out.push({ skill: s, name });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function launchPreset(skillName, presetName) {
  state.prefill = { skill: skillName, values: getPresets(skillName)[presetName], preset: presetName };
  location.hash = `#/skill/${skillName}`;
}

// Fila de accesos: favoritas + plantillas.
function quickLaunch() {
  const favs = getFavs();
  const favSkills = state.skills.filter((s) => favs.has(s.name) && s.installed !== false);
  const presets = allPresets().filter((p) => p.skill.installed !== false);
  if (!favSkills.length && !presets.length) {
    return h('p', { class: 'muted' }, 'Marca skills con ☆ en sus tarjetas o guarda plantillas en un formulario y aparecerán aquí.');
  }
  return h('div', { class: 'quick-grid' },
    favSkills.map((s) => h('a', { class: 'quick-card', href: `#/skill/${s.name}` },
      h('span', { class: 'qk-icon', 'aria-hidden': 'true' }, '★'),
      h('span', { class: 'qk-main' }, h('strong', {}, s.manifest.title || s.name), h('small', {}, `/${s.name}`)))),
    presets.map((p) => h('button', { class: 'quick-card', type: 'button', onclick: () => launchPreset(p.skill.name, p.name) },
      h('span', { class: 'qk-icon', 'aria-hidden': 'true' }, '↻'),
      h('span', { class: 'qk-main' }, h('strong', {}, p.name), h('small', {}, `plantilla · /${p.skill.name}`)))));
}

const runRow = (r) => h('li', {}, h('a', { href: `#/run/${r.id}` },
  h('span', { class: `dot ${r.status}` }),
  h('span', { class: 'run-title' }, r.title),
  h('span', { class: 'run-when' }, fmtDate(r.updatedAt ?? r.createdAt)),
  h('span', { class: `badge ${r.status}` }, STATUS_LABEL[r.status] ?? r.status)));

// ─── Resultados de qa-auto: barra apilada Pass / Fail / Retest / Saltados ───
// Colores de estado validados para daltonismo (dataviz); los números van siempre escritos
// junto a la barra, así el color nunca es la única pista.
const RES_PARTS = [
  { key: 'pass', label: 'Pass', icon: '✓' },
  { key: 'fail', label: 'Fail', icon: '✕' },
  { key: 'retest', label: 'Retest', icon: '↻' },
  { key: 'skip', label: 'Sin ejecutar', icon: '–' },
];
const resTotal = (r) => r.total || (r.pass + (r.warn || 0) + r.fail + r.retest + r.skip) || 0;
const passPct = (r) => (resTotal(r) ? Math.round(((r.pass + (r.warn || 0)) / resTotal(r)) * 100) : 0);

function resultBar(r, { legend = true, size = '' } = {}) {
  const total = resTotal(r);
  const value = (k) => (k === 'pass' ? r.pass + (r.warn || 0) : r[k] || 0);
  const parts = RES_PARTS.filter((p) => value(p.key) > 0);
  const summary = parts.map((p) => `${value(p.key)} ${p.label}`).join(', ');
  return h('div', { class: `res ${size}` },
    h('div', { class: 'res-bar', role: 'img', 'aria-label': `${summary} de ${total}` },
      parts.map((p) => h('span', {
        class: `res-seg res-${p.key}`,
        style: `flex-grow:${value(p.key)}`,
        title: `${p.label}: ${value(p.key)} de ${total} (${Math.round((value(p.key) / total) * 100)} %)`,
      }))),
    legend ? h('div', { class: 'res-legend', 'aria-hidden': 'true' },
      parts.map((p) => h('span', { class: 'res-item' }, h('i', { class: `res-dot res-${p.key}` }), `${p.icon} ${value(p.key)}`)),
      h('span', { class: 'res-total' }, `${passPct(r)} % pass · ${total} casos`)) : null);
}

// Histórico por feature: todas las ejecuciones de qa-auto con resultados, agrupadas.
function qaAutoHistory() {
  const groups = new Map();
  for (const f of allReports()) {
    if (!f.results || f.kind === 'features') continue;
    const key = f.results.feature || reportName(f);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  return [...groups.entries()].map(([key, list]) => {
    list.sort((a, b) => (a.mtime ?? 0) - (b.mtime ?? 0));
    return { key, list, last: list.at(-1), prev: list.at(-2) ?? null };
  }).sort((a, b) => (b.last.mtime ?? 0) - (a.last.mtime ?? 0));
}

function renderQaAutoResults() {
  const tr = state.testrailUrl?.replace(/\/$/, '');
  const rows = qaAutoHistory();
  if (!rows.length) return h('p', { class: 'muted block' }, 'Cuando qa-auto genere informes (REPORT-QA-AUTO o report.md en execution-logs) verás aquí sus resultados.');
  const delta = (g) => {
    if (!g.prev) return h('span', { class: 'muted' }, 'primera');
    const d = passPct(g.last.results) - passPct(g.prev.results);
    const df = g.last.results.fail - g.prev.results.fail;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    return h('span', { class: `res-delta ${cls}`, title: `Antes: ${passPct(g.prev.results)} % pass, ${g.prev.results.fail} fail` },
      `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d > 0 ? '+' : ''}${d} pts`, h('small', {}, ` · fail ${df > 0 ? '+' : ''}${df}`));
  };
  return h('div', { class: 'table-wrap block' }, h('table', { class: 'cost-table res-table' },
    h('thead', {}, h('tr', {},
      h('th', {}, 'Feature'), h('th', {}, 'Última ejecución'), h('th', {}, 'Resultado'),
      h('th', {}, 'Vs. anterior'), h('th', {}, 'Historial'), h('th', {}, ''))),
    h('tbody', {}, rows.map((g) => {
      const r = g.last.results;
      return h('tr', {},
        h('td', { class: 'res-feature' }, h('strong', {}, r.title || g.key), h('div', { class: 'muted' }, `${g.list.length} ${g.list.length === 1 ? 'ejecución' : 'ejecuciones'}`)),
        h('td', {}, fmtDate(g.last.mtime),
          r.runId ? h('div', {}, tr ? h('a', { href: `${tr}/index.php?/runs/view/${r.runId}`, target: '_blank', rel: 'noopener' }, `↗ R${r.runId}`) : `R${r.runId}`) : null),
        h('td', { class: 'res-cell' }, resultBar(r)),
        h('td', {}, delta(g)),
        h('td', {}, h('div', { class: 'res-history' }, g.list.slice(-8).map((f) => h('a', {
          class: 'res-mini', href: viewUrl(f), target: '_blank', rel: 'noopener',
          title: `${fmtDate(f.mtime)} · ${passPct(f.results)} % pass (${f.results.pass} ✓ · ${f.results.fail} ✕ · ${f.results.retest} ↻)`,
        }, resultBar(f.results, { legend: false, size: 'mini' }), h('span', {}, `${passPct(f.results)}%`))))),
        h('td', {}, h('a', { class: 'btn small', href: viewUrl(g.last), target: '_blank', rel: 'noopener' }, 'Abrir')));
    }))));
}

function reportCard(f) {
  return h('article', { class: `report-card kind-${f.kind}` },
    h('div', { class: 'rc-top' },
      h('span', { class: 'rc-kind' }, f.kind === 'features' ? `${f.count} .feature` : FILE_KIND[f.kind] ?? f.kind),
      f.skill ? h('span', { class: 'rc-skill' }, `/${f.skill}`) : null,
      h('span', { class: 'rc-date' }, fmtDate(f.mtime))),
    h('a', { class: 'rc-name', href: viewUrl(f), target: '_blank', rel: 'noopener', title: f.path }, reportName(f)),
    h('div', { class: 'rc-run', title: f.run ? f.run.title : f.path },
      f.run ? f.run.title : h('span', {}, h('span', { class: 'rc-origin' }, 'carpeta'), ` ${f.path.split('/').slice(-3, -1).join('/')}`)),
    f.results ? resultBar(f.results) : null,
    h('div', { class: 'rc-actions' },
      h('a', { class: 'btn small', href: viewUrl(f), target: '_blank', rel: 'noopener' }, 'Abrir'),
      f.kind === 'html' ? publishBtn(f) : null,
      f.run ? h('a', { class: 'btn small ghost', href: `#/run/${f.run.id}` }, 'Ejecución') : null));
}

// ─── Barra de iconos + panel lateral ────────────────────────────────────────
const panelState = { section: null, q: { skills: '', runs: '', reports: '', tasks: '', stats: '', config: '' }, runFilter: 'all', kindFilter: 'all' };

function renderSidebar() {
  const section = sectionOf();
  for (const a of document.querySelectorAll('.rail [data-section]')) {
    a.classList.toggle('active', a.dataset.section === section);
    if (a.dataset.section === section) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const pending = activeRuns().filter((r) => NEEDS_YOU.has(r.status)).length;
  const badge = $('#badge-runs');
  badge.hidden = !pending;
  badge.textContent = String(pending);
  const inQa = (state.qaPending?.teams ?? []).reduce((a, g) => a + g.ready, 0);
  const tBadge = $('#badge-tasks');
  if (tBadge) { tBadge.hidden = !inQa; tBadge.textContent = String(inQa); tBadge.title = `${inQa} en la columna de QA`; }

  // Sin panel en Inicio: la portada ocupa todo el ancho.
  const noPanel = section === 'home';
  document.body.classList.toggle('no-panel', noPanel);
  $('#panel').hidden = noPanel;
  if (noPanel) { panelState.section = null; return; }
  const panelSection = section;
  // El esqueleto (título + buscador) solo se rehace al cambiar de sección: así no se pierde lo escrito.
  if (panelState.section !== panelSection) {
    panelState.section = panelSection;
    const titles = { skills: 'Skills', runs: 'Ejecuciones', reports: 'Informes', tasks: 'Tareas', stats: 'Estadísticas', config: 'Configuración' };
    const placeholders = { skills: 'Buscar skill…', runs: 'Buscar ejecución…', reports: 'Buscar informe…', tasks: 'Buscar tarea…', stats: 'Buscar bug o tarea…', config: 'Buscar ajuste…' };
    const search = h('input', {
      type: 'search', class: 'panel-search', placeholder: placeholders[panelSection], 'aria-label': placeholders[panelSection],
      value: panelState.q[panelSection],
      oninput: (ev) => {
        panelState.q[panelSection] = ev.target.value;
        renderPanelBody();
        if (panelSection === 'reports' && location.hash === '#/informes') renderReportsPage();
        if (panelSection === 'tasks') renderTasksPage();
        if (panelSection === 'stats') renderStatsPage();
      },
    });
    fill($('#panel'),
      h('div', { class: 'panel-head' },
        h('h2', {}, titles[panelSection]),
        state.company ? h('span', { class: 'brand-sub' }, state.company) : null),
      h('div', { class: 'panel-tools' }, search, h('div', { id: 'panel-filters' })),
      h('div', { class: 'panel-body', id: 'panel-body' }));
  }
  renderPanelBody();
}

function chips(options, current, onPick) {
  return h('div', { class: 'chips', role: 'group' }, options.map((o) => h('button', {
    type: 'button', class: `chip${current === o.key ? ' on' : ''}`, 'aria-pressed': current === o.key ? 'true' : 'false',
    onclick: () => onPick(o.key),
  }, o.label, o.n != null ? h('span', { class: 'chip-n' }, String(o.n)) : null)));
}

function renderPanelBody() {
  const section = panelState.section;
  const q = panelState.q[section].trim().toLowerCase();
  const hash = location.hash;
  const body = $('#panel-body');
  const filters = $('#panel-filters');
  if (!body) return;

  if (section === 'skills') {
    fill(filters);
    const favs = getFavs();
    const skillLink = (s) => {
      const on = favs.has(s.name);
      return h('li', { class: `skill-item${on ? ' is-fav' : ''}${s.installed === false ? ' not-installed' : ''}` },
        h('a', { href: `#/skill/${s.name}`, class: hash === `#/skill/${s.name}` ? 'active' : '', title: s.about },
          h('span', { class: s.manifest.generic ? 'generic' : '' }, s.name),
          s.installed === false ? h('span', { class: 'tag-mini', title: 'No la tienes instalada' }, 'sin instalar') : null),
        h('button', {
          class: 'fav', type: 'button',
          title: on ? 'Quitar de favoritas' : 'Marcar como favorita',
          'aria-label': `${on ? 'Quitar' : 'Marcar'} ${s.name} ${on ? 'de' : 'como'} favorita`,
          'aria-pressed': on ? 'true' : 'false',
          onclick: () => { toggleFav(s.name); renderPanelBody(); if (['home', 'skills'].includes(sectionOf()) && !/^#\/skill\//.test(location.hash)) renderPage(); },
        }, on ? '★' : '☆'));
    };
    const match = (s) => !q || s.name.includes(q) || (s.about ?? '').toLowerCase().includes(q) || (s.manifest.title ?? '').toLowerCase().includes(q);
    const openGroups = store.get('openGroups', {});
    const groups = (state.categories ?? [{ name: 'Otras', collapsed: false }])
      .map((c) => ({ ...c, skills: byFav(state.skills.filter((s) => (s.category ?? 'Otras') === c.name && match(s))) }))
      .filter((g) => g.skills.length);
    if (!groups.length) return fill(body, h('p', { class: 'panel-empty' }, 'Ninguna skill coincide.'));
    fill(body, h('ul', { class: 'nav-list' }, groups.map((g) => {
      const open = Boolean(q) || g.skills.some((s) => hash === `#/skill/${s.name}`) || (openGroups[g.name] ?? !g.collapsed);
      const det = h('details', { class: 'nav-group', open },
        h('summary', {}, h('span', {}, g.name), h('span', { class: 'count' }, String(g.skills.length))),
        h('ul', { class: 'nav-list' }, g.skills.map(skillLink)));
      det.addEventListener('toggle', () => {
        if (q) return;
        const cur = store.get('openGroups', {});
        cur[g.name] = det.open;
        store.set('openGroups', cur);
      });
      return h('li', {}, det);
    })));
    return;
  }

  if (section === 'runs') {
    const active = activeRuns();
    const archived = archivedRuns();
    const opts = [{ key: 'all', label: 'Todas' }, ...RUN_GROUPS.map((g) => ({ key: g.key, label: g.label, n: active.filter(g.match).length }))];
    if (archived.length) opts.push({ key: 'archived', label: 'Archivadas', n: archived.length });
    fill(filters, chips(opts, panelState.runFilter, (k) => { panelState.runFilter = k; renderPanelBody(); }));
    const group = RUN_GROUPS.find((g) => g.key === panelState.runFilter);
    const base = panelState.runFilter === 'archived' ? archived : active;
    const list = base.filter((r) => (!group || group.match(r)) && (!q || `${r.title} ${r.skill}`.toLowerCase().includes(q)));
    if (!list.length) return fill(body, h('p', { class: 'panel-empty' }, state.runs.length ? 'Ninguna ejecución coincide.' : 'Aún no hay ejecuciones.'));
    const runItem = (r) => h('li', {}, h('a', { href: `#/run/${r.id}`, class: hash === `#/run/${r.id}` ? 'active' : '', title: r.title },
      h('span', { class: `dot ${r.status}` }),
      h('span', { class: 'run-title' }, r.title)));
    fill(body, h('ul', { class: 'nav-list' }, dateGroups(list.slice(0, 200), runTime).map((g, i) =>
      h('li', {}, h('details', { class: 'nav-group', open: i < 3 || Boolean(q) || g.list.some((r) => hash === `#/run/${r.id}`) },
        h('summary', {}, h('span', {}, g.label), h('span', { class: 'count' }, String(g.list.length))),
        h('ul', { class: 'nav-list runs' }, g.list.map(runItem)))))));
    return;
  }

  if (section === 'tasks') {
    const p = state.qaPending ?? {};
    const teams = p.teams ?? [];
    const cur = currentTeam();
    fill(filters, chips([{ key: 'all', label: 'Todas', n: p.total ?? 0 }, { key: 'ready', label: 'En QA', n: teams.reduce((a, g) => a + g.ready, 0) }],
      panelState.taskFilter ?? 'all', (k) => { panelState.taskFilter = k; renderPanelBody(); renderTasksPage(); }));
    if (!teams.length) return fill(body, h('p', { class: 'panel-empty' }, p.fetchedAt ? 'Nada pendiente de QA.' : 'Aún sin leer: pulsa «Actualizar».'));
    const favs = getTeamFavs();
    const link = (key, label, ready, n) => {
      const on = key && favs.has(key);
      return h('li', { class: `skill-item team-item${on ? ' is-fav' : ''}` },
        h('a', { href: key ? `#/tareas/${encodeURIComponent(key)}` : '#/tareas', class: cur === key ? 'active' : '' },
          h('span', { class: 'run-title' }, label),
          h('span', { class: 'count' }, ready ? `${ready}/${n}` : String(n))),
        key ? h('button', {
          class: 'fav', type: 'button',
          title: on ? 'Quitar de favoritos' : 'Marcar como favorito',
          'aria-label': `${on ? 'Quitar' : 'Marcar'} ${key} ${on ? 'de' : 'como'} favorito`,
          'aria-pressed': on ? 'true' : 'false',
          onclick: () => { toggleTeamFav(key); renderPanelBody(); renderTasksPage(); },
        }, on ? '★' : '☆') : null);
    };
    const sorted = byTeamFav(teams);
    const nFav = sorted.filter((g) => favs.has(g.team)).length;
    fill(body, h('ul', { class: 'nav-list' },
      link(null, 'Todos los equipos', teams.reduce((a, g) => a + g.ready, 0), p.total ?? 0),
      sorted.map((g, i) => [i === nFav && nFav ? h('li', { class: 'nav-sep', role: 'separator' }) : null, link(g.team, g.team, g.ready, g.tasks.length)])));
    return;
  }

  if (section === 'config') {
    fill(filters);
    const tab = cfgTab();
    const items = CFG_TABS.filter((t) => !q || `${t.label} ${t.hint}`.toLowerCase().includes(q));
    return fill(body, h('ul', { class: 'nav-list' }, items.map((t) => h('li', {},
      h('a', { href: `#/configuracion/${t.key}`, class: tab === t.key ? 'active' : '', title: t.hint },
        h('span', { class: 'run-title' }, t.label))))));
  }

  if (section === 'stats') {
    fill(filters);
    const st = state.qaStats ?? {};
    const sprints = [...(st.sprints ?? [])].reverse();
    if (!sprints.length) return fill(body, h('p', { class: 'panel-empty' }, st.running ? 'Leyendo ClickUp…' : 'Aún sin leer: pulsa «Actualizar».'));
    const cur = currentSprint();
    const tags = st.bugTags ?? [];
    const link = (n, label, sub, total) => h('li', {}, h('a', { href: n == null ? '#/estadisticas' : `#/estadisticas/${n}`, class: cur === n ? 'active' : '', title: sub },
      h('span', { class: 'run-title' }, label), h('span', { class: 'count' }, String(total))));
    const bugsOf = (sp) => tags.reduce((a, t) => a + (sp.counts[t] ?? 0), 0);
    fill(body, h('ul', { class: 'nav-list' },
      link(null, 'Todos los sprints', '', sprints.reduce((a, sp) => a + bugsOf(sp), 0)),
      sprints.map((sp) => link(sp.n, `Sprint ${sp.n}${sp.pokemon ? ` · ${sp.pokemon}` : ''}${sp.current ? ' (actual)' : ''}`, `${sp.start} → ${sp.end} · bugs creados`, bugsOf(sp)))));
    return;
  }

  // Informes
  const reports = allReports();
  const kinds = ['html', 'md', 'feature', 'features'].filter((k) => reports.some((f) => f.kind === k));
  fill(filters, chips(
    [{ key: 'all', label: 'Todos', n: reports.length }, ...kinds.map((k) => ({ key: k, label: FILE_KIND[k], n: reports.filter((f) => f.kind === k).length }))],
    panelState.kindFilter, (k) => { panelState.kindFilter = k; renderPanelBody(); if (sectionOf() === 'reports') renderPage(); }));
  const list = reports.filter((f) => (panelState.kindFilter === 'all' || f.kind === panelState.kindFilter)
    && (!q || `${f.path} ${f.skill ?? ''} ${f.title ?? ''}`.toLowerCase().includes(q)));
  if (!list.length) return fill(body, h('p', { class: 'panel-empty' }, reports.length ? 'Ningún informe coincide.' : 'Aún no hay informes: aparecen cuando una skill genera un HTML, un .md o un .feature.'));
  const item = (f) => h('li', {}, h('a', { href: viewUrl(f), target: '_blank', rel: 'noopener', title: f.path },
    h('span', { class: `kind-dot kind-${f.kind}` }),
    h('span', { class: 'run-title' }, reportName(f))));
  fill(body, h('ul', { class: 'nav-list' }, dateGroups(list.slice(0, 200), (f) => f.mtime).map((g, i) =>
    h('li', {}, h('details', { class: 'nav-group', open: i < 3 || Boolean(q) },
      h('summary', {}, h('span', {}, g.label), h('span', { class: 'count' }, String(g.list.length))),
      h('ul', { class: 'nav-list reports' }, g.list.map(item)))))));
}

// Si se ha cambiado la interfaz (app.js, style.css…), recarga la página, salvo que estés escribiendo.
let uiVersion = null;
async function checkUiVersion() {
  try {
    const { v } = await api('/api/version');
    if (uiVersion && v !== uiVersion) {
      const typing = [...document.querySelectorAll('textarea, input[type=text], input[type=url], input[type=search]')].some((el) => el.value.trim());
      if (!typing) return location.reload();
    }
    uiVersion ??= v;
  } catch { /* servidor antiguo o caído */ }
}

let runsSignature = '';
async function refreshRuns() {
  checkUiVersion();
  try {
    state.runs = await api('/api/runs');
    trackStatuses(state.runs);
    renderSidebar();
    // Las portadas solo se repintan si algo ha cambiado (estado, ficheros, lo creado).
    const sig = state.runs.map((r) => `${r.id}:${r.status}:${r.files?.length ?? 0}:${JSON.stringify(r.created ?? {}).length}`).join('|');
    if (sig !== runsSignature) {
      const first = !runsSignature;
      runsSignature = sig;
      const onOverview = !/^#\/(skill|run)\//.test(location.hash);
      if (!first && onOverview && !document.activeElement?.closest?.('#main select, #main input')) renderPage();
    }
  } catch { /* servidor caído: se reintenta */ }
}

// ─── Portadas ───────────────────────────────────────────────────────────────
const sectionHead = (eyebrow, title, lede, ...actions) => h('header', { class: 'section-head' },
  h('div', { class: 'eyebrow' }, eyebrow),
  h('h1', {}, title),
  lede ? h('p', { class: 'lede' }, lede) : null,
  actions.length ? h('div', { class: 'hero-actions' }, actions) : null);

const seeAll = (href, label) => h('a', { class: 'see-all', href }, `${label} →`);

function skillCard(s) {
  const on = getFavs().has(s.name);
  return h('div', { class: `card-wrap${on ? ' is-fav' : ''}` },
    h('a', { class: `card${s.installed === false ? ' not-installed' : ''}`, href: `#/skill/${s.name}` },
      h('h3', {}, `/${s.name}`),
      s.installed === false ? h('span', { class: 'tag warn' }, 'sin instalar')
        : s.manifest.generic ? h('span', { class: 'tag' }, 'formulario genérico') : h('span', { class: 'tag' }, s.manifest.title),
      h('p', {}, s.about)),
    s.installed === false ? null : h('button', {
      class: 'card-fav', type: 'button',
      title: on ? 'Quitar de favoritas' : 'Marcar como favorita',
      'aria-label': `${on ? 'Quitar' : 'Marcar'} ${s.name} ${on ? 'de' : 'como'} favorita`,
      'aria-pressed': on ? 'true' : 'false',
      onclick: () => {
        toggleFav(s.name);
        const y = $('#main .page')?.scrollTop ?? 0;
        renderPage();
        const page = $('#main .page');
        if (page) page.scrollTop = y;
      },
    }, on ? '★' : '☆'));
}

// Inicio: lo urgente, lo que lanzas a menudo y lo último generado.
function renderHome() {
  const yourTurn = activeRuns().filter(RUN_GROUPS[0].match);
  const live = activeRuns().filter((r) => ['running', 'starting'].includes(r.status));
  const reports = allReports();
  const stat = (n, label, href, tone) => h('a', { class: `stat ${tone ?? ''}`, href }, h('div', { class: 'n' }, String(n)), h('div', { class: 'l' }, label));
  const installed = state.skills.filter((s) => s.installed !== false);

  $('#main').replaceChildren(h('div', { class: 'page home' },
    sectionHead(`QAdash${state.company ? ` · ${state.company}` : ''}`, 'Tus skills de QA, paso a paso y sin terminal', null),

    aboutQadash(installed),

    h('section', { class: 'stats three', 'aria-label': 'Resumen' },
      stat(installed.length, 'skills para lanzar', '#/skills'),
      stat(state.runs.length, `ejecuciones realizadas · ${state.runs.filter((r) => (r.createdAt ?? 0) >= Date.now() - 7 * 864e5).length} esta semana`, '#/ejecuciones'),
      stat(reports.length, 'informes generados', '#/informes')),

    h('section', { class: 'block' },
      h('div', { class: 'block-head' }, h('div', { class: 'section-label' }, 'Te toca'), seeAll('#/ejecuciones', 'Todas las ejecuciones')),
      yourTurn.length ? h('ul', { class: 'run-rows' }, yourTurn.map(runRow))
        : h('p', { class: 'muted' }, live.length ? `Nada pendiente. ${live.length} en curso: te aviso cuando Claude te necesite.` : 'Nada pendiente.')),

    h('section', { class: 'block' },
      h('div', { class: 'block-head' }, h('div', { class: 'section-label' }, 'Lanzar rápido'), seeAll('#/skills', 'Todas las skills')),
      quickLaunch()),

    h('section', { class: 'block' },
      h('div', { class: 'block-head' }, h('div', { class: 'section-label' }, 'Últimos informes'), seeAll('#/informes', 'Todos los informes')),
      reports.length ? h('div', { class: 'report-grid' }, reports.slice(0, 4).map(reportCard))
        : h('p', { class: 'muted' }, 'Cuando una skill genere un informe (HTML, .md o .feature) aparecerá aquí.')),

    h('details', { class: 'block more' },
      h('summary', {}, 'Cómo funciona QAdash'),
      h('ol', { class: 'steps' },
        stepCard(1, 'Elige una skill', 'En Skills. Las que tienen manifiesto traen su propio formulario; el resto, un campo libre.'),
        stepCard(2, 'Rellena sus datos', 'Run de TestRail, URL del entorno, notas del bug… Lo que la skill te preguntaría, contestado de antemano.'),
        stepCard(3, 'Síguela en Ejecuciones', 'Una barra de fases enseña por dónde va. Preguntas y permisos salen como tarjetas; te aviso cuando te toca.'),
        stepCard(4, 'Recoge el resultado en Informes', 'HTML, .md y .feature generados, para abrirlos o publicarlos, y lo creado en TestRail y ClickUp.')),
      h('ul', { class: 'facts' },
        h('li', {}, h('strong', {}, 'Tu Claude Code. '), 'Mismo login, MCP, memoria y CLAUDE.md.'),
        h('li', {}, h('strong', {}, 'Solo local. '), 'Escucha en 127.0.0.1.'),
        h('li', {}, h('strong', {}, 'Arranca en: '), h('code', {}, state.workdir ?? '—')))),

    h('footer', { class: 'home-sign' }, 'Un proyecto de ', h('strong', {}, 'Piconera Tech')),
  ));
}

// ─── Estadísticas · bugs y tareas de QA por sprint (ClickUp) ────────────────
const currentSprint = () => { const m = location.hash.match(/^#\/estadisticas\/(\d+)$/); return m ? Number(m[1]) : null; };
const TAG_LABEL = { qa: 'Bugs de QA', 'qa-production': 'Bugs de producción' };
const tagLabel = (t) => TAG_LABEL[t] ?? `Etiqueta ${t}`;

async function refreshQaStats(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Leyendo ClickUp…'; }
  state.qaStats = { ...(state.qaStats ?? {}), running: true };
  renderStatsPage();
  try {
    state.qaStats = await api('/api/qa-stats/refresh', {});
    if (state.qaStats.error && state.qaStats.errorAt > (state.qaStats.fetchedAt ?? 0)) toast(`No he podido leer las estadísticas: ${state.qaStats.error}`);
    else if (btn) toast('Estadísticas actualizadas.', 'ok');
  } catch (e) { toast(e.message); }
  renderStatsPage();
  if (sectionOf() === 'stats') renderSidebar();
}

function renderStatsPage() {
  if (sectionOf() !== 'stats') return;
  const st = state.qaStats ?? {};
  const tags = st.bugTags ?? [];
  const sprints = st.sprints ?? [];
  const cur = currentSprint();
  const idx = cur == null ? -1 : sprints.findIndex((sp) => sp.n === cur);
  const sel = idx >= 0 ? sprints[idx] : null;
  const q = (panelState.q.stats ?? '').trim().toLowerCase();
  const inScope = (x) => (sel ? x.sprint === idx : x.sprint >= 0);
  const bugs = (st.bugs ?? []).filter(inScope);
  const done = (st.qaDone ?? []).filter(inScope);
  const sum = (k) => (sel ? sel.counts[k] ?? 0 : sprints.reduce((a, sp) => a + (sp.counts[k] ?? 0), 0));
  const openSum = (k) => (sel ? sel.open[k] ?? 0 : sprints.reduce((a, sp) => a + (sp.open[k] ?? 0), 0));
  const tones = ['hl-blue', 'hl-pink', 'hl-teal'];
  const tile = (n, label, sub, tone) => h('div', { class: `stat st-tile ${tone}` }, h('div', { class: 'n' }, String(n)), h('div', { class: 'l' }, label), sub ? h('div', { class: 'st-sub muted' }, sub) : null);

  // Tabla por sprint con barras: cada columna escala a su propio máximo.
  const cols = [...tags, 'qaDone'];
  const max = Object.fromEntries(cols.map((k) => [k, Math.max(1, ...sprints.map((sp) => sp.counts[k] ?? 0))]));
  const bar = (v, k, tone) => h('div', { class: 'st-cell' },
    h('span', { class: 'st-bar', style: `width:${Math.round((v / max[k]) * 100)}%`, 'aria-hidden': 'true', 'data-tone': tone }),
    h('span', { class: 'st-val mono' }, String(v)));
  const sprintTable = h('div', { class: 'table-wrap' }, h('table', { class: 'st-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Sprint'), tags.map((t) => h('th', {}, tagLabel(t))), h('th', {}, 'Tareas de QA hechas'))),
    h('tbody', {}, [...sprints].reverse().map((sp) => h('tr', { class: sp.n === cur ? 'on' : '' },
      h('td', {}, h('a', { href: `#/estadisticas/${sp.n}` }, `Sprint ${sp.n}`), sp.pokemon ? h('span', { class: 'muted' }, ` · ${sp.pokemon}`) : null,
        sp.current ? h('span', { class: 'st-now' }, 'en curso') : null,
        h('div', { class: 'muted mono st-dates' }, `${sp.start.slice(5).split('-').reverse().join('/')} – ${sp.end.slice(5).split('-').reverse().join('/')}`)),
      tags.map((t, i) => h('td', {}, bar(sp.counts[t] ?? 0, t, tones[i]), sp.open[t] ? h('div', { class: 'muted st-open' }, `${sp.open[t]} abiertos`) : null)),
      h('td', {}, bar(sp.counts.qaDone ?? 0, 'qaDone', tones[2])))))));

  // Por equipo (en el sprint elegido o en todos)
  const teams = new Map();
  const row = (team) => { if (!teams.has(team)) teams.set(team, Object.fromEntries(cols.map((k) => [k, 0]))); return teams.get(team); };
  for (const b of bugs) row(b.team)[b.kind]++;
  for (const d of done) row(d.team).qaDone++;
  const teamRows = [...teams.entries()].sort((a, b) => cols.reduce((s, k) => s + b[1][k], 0) - cols.reduce((s, k) => s + a[1][k], 0));
  const teamTable = h('div', { class: 'table-wrap' }, h('table', { class: 'cost-table st-teams' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Equipo'), tags.map((t) => h('th', { class: 'num' }, tagLabel(t))), h('th', { class: 'num' }, 'Tareas de QA hechas'))),
    h('tbody', {}, teamRows.map(([team, v]) => h('tr', {}, h('td', {}, team), cols.map((k) => h('td', { class: 'num' }, v[k] ? String(v[k]) : '—')))))));

  // Lista de bugs y tareas (filtrable con el buscador del panel)
  const match = (x) => !q || `${x.customId ?? ''} ${x.name} ${x.team}`.toLowerCase().includes(q);
  const item = (x, kind) => h('li', { class: 'qp-row' },
    h('a', { class: 'qp-id mono', href: x.url, target: '_blank', rel: 'noopener' }, x.customId ?? x.id),
    h('div', { class: 'qp-main' },
      h('a', { class: 'qp-name', href: x.url, target: '_blank', rel: 'noopener' }, x.name),
      h('div', { class: 'qp-meta' },
        h('span', { class: `qp-status${x.open ? ' ready' : ''}` }, kind === 'done' ? 'hecha' : x.open ? `abierto · ${x.status}` : x.status),
        h('span', { class: 'qp-tag' }, kind === 'done' ? 'tarea QA' : x.kind),
        h('span', { class: 'muted' }, x.team),
        !sel && x.sprint >= 0 ? h('span', { class: 'muted' }, `Sprint ${sprints[x.sprint]?.n}`) : null)), null);
  const lists = sel || q ? h('section', { class: 'block' },
    h('div', { class: 'section-label' }, q ? 'Coincidencias' : `Bugs y tareas del sprint ${sel.n}`),
    h('ul', { class: 'qp-list st-list' }, [...bugs.filter(match).map((b) => item(b, 'bug')), ...done.filter(match).map((d) => item(d, 'done'))])) : null;

  const body = st.running && !sprints.length ? h('p', { class: 'muted' }, 'Leyendo ClickUp… (alrededor de un minuto)')
    : !st.fetchedAt ? h('p', { class: 'muted' }, 'Todavía no se ha leído. Pulsa «Actualizar» y Claude consultará ClickUp con tu MCP.')
    : [
      h('section', { class: 'stats three', 'aria-label': 'Resumen' },
        tags.map((t, i) => tile(sum(t), tagLabel(t), `${openSum(t)} siguen abiertos`, tones[i])),
        tile(sum('qaDone'), 'Tareas de QA hechas', 'cerradas en la lista de QA', tones[2])),
      sel ? null : h('section', { class: 'block' }, h('div', { class: 'section-label' }, 'Por sprint'), sprintTable),
      h('section', { class: 'block' }, h('div', { class: 'section-label' }, sel ? `Por equipo · sprint ${sel.n}` : 'Por equipo'), teamTable),
      lists,
      h('p', { class: 'muted st-note' }, `Bugs: tareas con la etiqueta ${tags.join(' o ')} creadas en cada sprint (una con las dos cuenta como ${tags.at(-1)}); el sprint se sabe por el número de su ID. Tareas de QA: las de la lista de tareas de QA del perfil cerradas en el sprint, sin subtareas ni bugs. Sprints: las listas de la carpeta de sprints del perfil.`)];

  $('#main').replaceChildren(h('div', { class: 'page qa-stats' },
    sectionHead('Estadísticas', sel ? `Sprint ${sel.n}${sel.pokemon ? ` · ${sel.pokemon}` : ''}` : `QA en los últimos ${sprints.length || ''} sprints`,
      sel ? `${sel.start} → ${sel.end}${sel.current ? ' (en curso)' : ''}` : 'Bugs que ha abierto QA y tareas de QA cerradas, por sprint y por equipo.',
      h('div', { class: 'qp-actions' },
        st.fetchedAt ? h('span', { class: 'muted mono qp-when' }, `ClickUp ${agoText(st.fetchedAt)}`) : null,
        h('button', { class: 'btn small', type: 'button', disabled: Boolean(st.running), onclick: (ev) => refreshQaStats(ev.currentTarget) }, st.running ? 'Leyendo ClickUp…' : '↻ Actualizar'))),
    st.error && (st.errorAt ?? 0) > (st.fetchedAt ?? 0) ? h('p', { class: 'notice' }, `La última lectura falló: ${st.error}`) : null,
    body));
}

// ─── Configuración · el perfil de equipo ────────────────────────────────────
// Edita el perfil (el YAML que elige `profile:` en tu config personal). Los cambios se guardan clave a
// clave sobre el YAML, así se conservan sus comentarios; «Avanzado» edita el fichero entero.

const CFG_TABS = [
  { key: 'herramientas', label: 'Herramientas', hint: 'Qué herramienta y qué MCP cubre cada función' },
  { key: 'reglas', label: 'Reglas de QA', hint: 'Etiquetas, estados, tarea de QA y bugs' },
  { key: 'equipos', label: 'Equipos', hint: 'Carpetas, listas y opción de TestRail de cada equipo' },
  { key: 'entornos', label: 'Entornos', hint: 'Producción, staging, entornos por PR y credenciales' },
  { key: 'producto', label: 'Producto y personas', hint: 'Repo, quién eres tú y tu equipo' },
  { key: 'sprints', label: 'Sprints y estadísticas', hint: 'Carpeta de sprints, etiqueta de sprint y Estadísticas' },
  { key: 'avanzado', label: 'Avanzado (YAML)', hint: 'El fichero entero: release, soporte, menú…' },
];

const CFG_TOOLS = [
  { key: 'tracker', label: 'Gestor de tareas', adapters: ['clickup'], fields: [
    { label: 'Workspace', path: ['workspaceId'] }, { label: 'Space', path: ['spaceId'], help: 'Donde están las carpetas de los equipos' },
    { label: 'Proyecto de desarrollo', path: ['devProject'], help: 'Cómo se llaman las tareas de desarrollo' },
    { label: 'URL de una tarea', path: ['taskUrl'], placeholder: 'https://app.clickup.com/t/<workspace>/{id}' }] },
  { key: 'testcases', label: 'Gestor de casos', adapters: ['testrail'], fields: [
    { label: 'URL', path: ['url'], placeholder: 'https://tu-empresa.testrail.io' },
    { label: 'Proyecto por defecto (ID)', path: ['defaultProject', 'id'], type: 'number' },
    { label: 'Proyecto por defecto (nombre)', path: ['defaultProject', 'name'] },
    { label: 'Template BDD (ID)', path: ['bddTemplateId'], type: 'number' },
    { label: 'Campo del escenario BDD', path: ['fields', 'scenario'], placeholder: 'custom_testrail_bdd_scenario' },
    { label: 'Campo del equipo', path: ['fields', 'team'] },
    { label: 'Campo de la URL de la tarea', path: ['fields', 'taskUrl'] }] },
  { key: 'design', label: 'Diseño', adapters: ['figma'], fields: [] },
  { key: 'chat', label: 'Chat', adapters: ['slack'], fields: [{ label: 'Dominio del workspace', path: ['workspaceDomain'], placeholder: 'tu-empresa.slack.com' }] },
  { key: 'table', label: 'Tablas', adapters: ['airtable'], fields: [{ label: 'Variable del token', path: ['tokenEnv'], placeholder: 'AIRTABLE_PAT', help: 'Solo el nombre de la variable de entorno, nunca el token' }] },
  { key: 'browser', label: 'Navegador', adapters: [], fields: [] },
  { key: 'performance', label: 'Rendimiento', adapters: [], fields: [] },
];

const CFG_FORMS = {
  reglas: [
    { label: 'Lista para QA', fields: [
      { label: 'Etiquetas', path: ['qa', 'readyForQa', 'tags'], type: 'list', help: 'Una tarea con alguna de estas etiquetas está lista para QA' },
      { label: 'Estados', path: ['qa', 'readyForQa', 'statuses'], type: 'list', help: 'O si está en una de estas columnas' }] },
    { label: 'Ya no está pendiente', fields: [
      { label: 'Etiquetas', path: ['qa', 'finished', 'tags'], type: 'list' },
      { label: 'Estados', path: ['qa', 'finished', 'statuses'], type: 'list' }] },
    { label: 'IDs de tarea', fields: [
      { label: 'Formato (regex)', path: ['qa', 'taskId'], placeholder: '[PREFIJO]-\\d+' },
      { label: 'Ejemplo', path: ['qa', 'taskIdExample'], placeholder: '[PREFIJO]-123' }] },
    { label: 'Tarea de QA de cada desarrollo', fields: [
      { label: 'Lista (ID)', path: ['qa', 'qaTask', 'list', 'id'] }, { label: 'Lista (nombre)', path: ['qa', 'qaTask', 'list', 'name'] },
      { label: 'Título', path: ['qa', 'qaTask', 'title'], help: '{equipo} y {resumen} se rellenan solos' },
      { label: 'Etiquetas', path: ['qa', 'qaTask', 'tags'], type: 'list' }, { label: 'Estado', path: ['qa', 'qaTask', 'status'] }] },
    { label: 'Bug de QA (probando un desarrollo)', fields: [
      { label: 'Título', path: ['qa', 'bugs', 'qa', 'title'] }, { label: 'Etiquetas', path: ['qa', 'bugs', 'qa', 'tags'], type: 'list' },
      { label: 'Etiqueta si se vio en un entorno por PR', path: ['qa', 'bugs', 'qa', 'previewTag'] }, { label: 'Estado', path: ['qa', 'bugs', 'qa', 'status'] }] },
    { label: 'Bug de producción', fields: [
      { label: 'Título', path: ['qa', 'bugs', 'production', 'title'] }, { label: 'Etiquetas', path: ['qa', 'bugs', 'production', 'tags'], type: 'list' },
      { label: 'Estado', path: ['qa', 'bugs', 'production', 'status'] },
      { label: 'Datos de prueba del bug', path: ['qa', 'bugTestData'], help: 'Lo que va en «Más información»' }] },
  ],
  entornos: [
    { label: 'Producción y staging', fields: [
      { label: 'Hosts de producción', path: ['environments', 'production'], type: 'list' },
      { label: 'URL de producción', path: ['environments', 'productionUrl'], help: 'La que se usa cuando dices «en producción»' },
      { label: 'Host de staging', path: ['environments', 'staging'] }] },
    { label: 'Entornos por PR', fields: [
      { label: 'Patrón del host', path: ['environments', 'preview'], placeholder: 'pr-*.preview.tu-app.com' },
      { label: 'URL de ejemplo', path: ['environments', 'previewUrl'] },
      { label: 'Índice de entornos (nombre)', path: ['environments', 'previewIndex', 'name'] },
      { label: 'Índice de entornos (URL)', path: ['environments', 'previewIndex', 'url'] },
      { label: 'Enlace para desplegar', path: ['environments', 'previewIndex', 'deployUrl'], help: 'Con <rama> y <n> (número de PR)' }] },
    { label: 'Cuenta de prueba', fields: [
      { label: 'Variable del email', path: ['environments', 'credentialsEnv', 'email'] },
      { label: 'Variable de la contraseña', path: ['environments', 'credentialsEnv', 'password'], help: 'Nombres de variables de entorno, nunca los valores' }] },
  ],
  producto: [
    { label: 'Producto', fields: [
      { label: 'Nombre', path: ['product', 'name'] }, { label: 'Lo que crea un usuario', path: ['product', 'noun'], placeholder: 'proyecto' },
      { label: 'Repo de GitHub', path: ['product', 'repo', 'github'], placeholder: 'empresa/repo' },
      { label: 'Rama principal', path: ['product', 'repo', 'defaultBranch'], placeholder: 'main' },
      { label: 'Dispositivo principal', path: ['product', 'primaryDevice'], type: 'select', options: ['', 'desktop', 'mobile'] }] },
    { label: 'Tú', fields: [
      { label: 'Nombre', path: ['people', 'me', 'name'], help: 'Firma los informes' }, { label: 'Usuario de GitHub', path: ['people', 'me', 'github'] },
      { label: 'ID de Slack', path: ['people', 'me', 'slack'] }, { label: 'Tu equipo', path: ['people', 'me', 'team'], help: 'El name de uno de tus equipos' }] },
  ],
  sprints: [
    { label: 'Sprints', fields: [
      { label: 'Carpeta de sprints (ID)', path: ['sprints', 'folder'] }, { label: 'Nombre de la carpeta', path: ['sprints', 'folderName'] },
      { label: 'Nombre de cada lista', path: ['sprints', 'name'], placeholder: 'Sprint {n}' },
      { label: 'Días por sprint', path: ['sprints', 'lengthDays'], type: 'number' },
      { label: 'Etiqueta de sprint', path: ['sprints', 'label', 'scheme'], type: 'select', options: ['', 'none', 'number', 'pokemon'] },
      { label: 'Desfase (pokemon)', path: ['sprints', 'label', 'offset'], type: 'number', help: 'Nº Pokédex = nº de sprint + desfase' }] },
    { label: 'Estadísticas', fields: [
      { label: 'Sprints hacia atrás', path: ['stats', 'sprints'], type: 'number' },
      { label: 'Etiquetas de bug', path: ['stats', 'bugTags'], type: 'list' },
      { label: 'Lista de tareas de QA (ID)', path: ['stats', 'qaTasksList'] },
      { label: 'Modelo de las lecturas', path: ['dashboard', 'readModel'], placeholder: 'haiku', help: 'Para Tareas y Estadísticas' }] },
  ],
};

const cfgGet = (obj, p) => p.reduce((o, k) => (o == null ? undefined : o[k]), obj);
const cfgShow = (v, type) => (v == null ? '' : type === 'list' ? (Array.isArray(v) ? v.join(', ') : String(v)) : String(v));
const cfgParse = (raw, type) => {
  if (type === 'list') return raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (type === 'number') return raw.trim() === '' ? undefined : Number(raw);
  return raw;
};
const mcpKeyOf = (s) => String(s ?? '').toLowerCase().replace(/^claude\.ai\s+/, 'claude_ai_').replace(/[^a-z0-9]+/g, '_');

async function loadProfileState(force = false) {
  if (state.cfg && !force) return;
  state.cfg = { ...(state.cfg ?? {}), loading: true };
  try {
    const r = await api('/api/profile');
    state.cfg = { ...state.cfg, ...r, loading: false, draft: null };
  } catch (err) {
    state.cfg = { ...state.cfg, loading: false, loadError: err.message };
  }
  if (sectionOf() === 'config') { renderConfigPage(); renderPanelBody(); }
}

async function loadMcpState(force = false) {
  if (state.mcp && !force && !state.mcp.error) return;
  state.mcp = { ...(state.mcp ?? {}), running: true };
  if (sectionOf() === 'config') renderConfigPage();
  try {
    state.mcp = { ...(await api(`/api/mcp${force ? '?refresh=1' : ''}`)), running: false };
  } catch (err) {
    state.mcp = { running: false, servers: [], error: err.message };
  }
  if (sectionOf() === 'config') renderConfigPage();
}

function mcpBadge(name) {
  const m = state.mcp;
  if (!name) return h('span', { class: 'mcp-badge none' }, 'sin MCP');
  if (!m || m.running && !m.servers) return h('span', { class: 'mcp-badge wait' }, 'comprobando…');
  const key = mcpKeyOf(name);
  const s = (m.servers ?? []).find((x) => x.key === key || x.key.endsWith(`_${key}`) || key.endsWith(`_${x.key}`));
  if (!s) return h('span', { class: 'mcp-badge err', title: 'No aparece en `claude mcp list`' }, 'no configurado');
  const label = { ok: 'conectado', auth: 'falta iniciar sesión', error: 'no conecta' }[s.status];
  return h('span', { class: `mcp-badge ${s.status === 'ok' ? 'ok' : s.status === 'auth' ? 'warn' : 'err'}`, title: s.statusText }, label);
}

// Un campo del formulario. data-path lleva la ruta en el perfil; el valor original se guarda para no
// mandar lo que no ha cambiado.
function cfgField(f, base = []) {
  const p = [...base, ...f.path];
  const value = cfgGet(state.cfg.profile.data, p);
  const attrs = { 'data-path': JSON.stringify(p), 'data-type': f.type ?? 'text', 'data-orig': cfgShow(value, f.type) };
  const id = `cfg-${p.join('-')}`;
  let control;
  if (f.type === 'select') {
    control = h('select', { id, ...attrs }, f.options.map((o) => h('option', { value: o, selected: String(value ?? '') === o ? true : undefined }, o || '—')));
  } else {
    control = h('input', { id, type: 'text', value: cfgShow(value, f.type), placeholder: f.placeholder ?? '', list: f.datalist, ...attrs });
  }
  return h('div', { class: 'field cfg-field' },
    h('label', { class: 'lbl', for: id }, f.label, f.type === 'list' ? h('span', { class: 'muted cfg-hint' }, ' · separadas por comas') : null),
    control,
    f.help ? h('div', { class: 'help' }, f.help) : null);
}

// Tablas editables (equipos, personas): se trabaja sobre una copia y, si cambia, se guarda la lista entera.
function cfgTable(listPath, cols, emptyRow) {
  const draft = state.cfg.draft ?? (state.cfg.draft = {});
  const key = listPath.join('.');
  if (!draft[key]) draft[key] = structuredClone(cfgGet(state.cfg.profile.data, listPath) ?? []);
  const rows = draft[key];
  const redraw = () => renderConfigPage();
  return h('div', { class: 'cfg-table-wrap' },
    h('table', { class: 'cfg-table' },
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', {}, c.label)), h('th', {}, ''))),
      h('tbody', {}, rows.map((row, i) => h('tr', {},
        cols.map((c) => h('td', {}, h('input', {
          type: 'text', value: cfgShow(cfgGet(row, c.path), c.type), placeholder: c.placeholder ?? '', 'aria-label': `${c.label} (fila ${i + 1})`,
          oninput: (ev) => {
            const v = cfgParse(ev.target.value, c.type);
            let o = row;
            for (const k of c.path.slice(0, -1)) o = (o[k] ??= {});
            if (v === undefined || (c.type !== 'list' && v === '')) delete o[c.path.at(-1)]; else o[c.path.at(-1)] = v;
          },
        }))),
        h('td', {}, h('button', { class: 'btn small danger', type: 'button', title: 'Quitar fila', 'aria-label': `Quitar fila ${i + 1}`, onclick: () => { rows.splice(i, 1); redraw(); } }, '✕'))))),
    ),
    h('button', { class: 'btn small', type: 'button', onclick: () => { rows.push(structuredClone(emptyRow)); redraw(); } }, '+ Añadir fila'));
}

async function saveConfig(ev) {
  const btn = ev?.currentTarget;
  const set = [];
  for (const el of $('#main').querySelectorAll('[data-path]')) {
    if (el.value === el.dataset.orig) continue;
    const p = JSON.parse(el.dataset.path);
    const v = cfgParse(el.value, el.dataset.type);
    if (v === undefined || (el.dataset.type === 'select' && v === '')) set.push({ path: p, delete: true });
    else set.push({ path: p, value: v });
  }
  for (const [key, rows] of Object.entries(state.cfg.draft ?? {})) {
    const p = key.split('.');
    if (JSON.stringify(rows) !== JSON.stringify(cfgGet(state.cfg.profile.data, p) ?? [])) set.push({ path: p, value: rows });
  }
  if (!set.length) return toast('No hay cambios que guardar.', 'warn');
  await cfgSubmit({ set }, btn);
}

async function cfgSubmit(body, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  try {
    const r = await api('/api/profile', body);
    state.cfg = { ...state.cfg, ...r, draft: null };
    // El menú, la empresa y el formato de IDs salen del perfil: se vuelven a pedir.
    const [cfg, skills] = await Promise.all([api('/api/config'), api('/api/skills')]);
    Object.assign(state, { company: cfg.company, categories: cfg.categories, testrailUrl: cfg.testrailUrl, skills });
    try { state.taskIdRe = cfg.taskId ? new RegExp(`\\b(${cfg.taskId})\\b`) : null; } catch { state.taskIdRe = null; }
    toast(r.profile?.warnings?.length ? `Guardado, con ${r.profile.warnings.length} aviso(s): míralos arriba.` : 'Guardado en el perfil.', r.profile?.warnings?.length ? 'warn' : 'ok');
  } catch (err) {
    toast(`No se ha guardado: ${err.message}`);
  }
  renderConfigPage();
  renderSidebar();
}

function cfgTab() {
  const t = location.hash.match(/^#\/configuracion\/([\w-]+)/)?.[1];
  return CFG_TABS.some((x) => x.key === t) ? t : 'herramientas';
}

function renderConfigPage() {
  loadProfileState();
  if (!state.mcp) loadMcpState();
  const c = state.cfg ?? {};
  const tab = CFG_TABS.find((t) => t.key === cfgTab());
  const head = sectionHead('Configuración', tab.label, tab.hint);
  if (c.loading && !c.profile) return $('#main').replaceChildren(h('div', { class: 'page cfg' }, head, h('p', { class: 'muted' }, 'Leyendo el perfil…')));
  if (c.loadError) return $('#main').replaceChildren(h('div', { class: 'page cfg' }, head, h('p', { class: 'notice' }, `No se pudo leer el perfil: ${c.loadError}`)));
  if (!c.profile) {
    return $('#main').replaceChildren(h('div', { class: 'page cfg' }, head, h('div', { class: 'notice' },
      h('strong', {}, 'No usas ningún perfil de equipo.'),
      h('p', {}, 'Pon `profile: mi-equipo` (o la ruta a tu perfil) en tu config personal y reinicia QAdash: se crea vacío para rellenarlo aquí.'),
      h('code', {}, c.configFile ?? ''))));
  }
  const p = c.profile;
  const info = h('div', { class: 'cfg-file muted' },
    'Perfil ', h('strong', {}, p.name), ' · ', h('code', {}, p.file));
  const warnings = p.error ? h('p', { class: 'notice auth' }, `El perfil no es YAML válido: ${p.error}. Arréglalo en «Avanzado».`)
    : p.warnings?.length ? h('div', { class: 'notice' }, h('strong', {}, 'Avisos del perfil'), h('ul', {}, p.warnings.map((w) => h('li', {}, w)))) : null;
  const saveBtn = h('button', { class: 'btn primary', type: 'button', onclick: saveConfig }, 'Guardar');

  let body;
  if (p.error && tab.key !== 'avanzado') {
    body = null;
  } else if (tab.key === 'herramientas') {
    const m = state.mcp ?? {};
    const mcpBlock = h('section', { class: 'block' },
      h('div', { class: 'section-label' }, 'MCP de tu Claude Code'),
      h('div', { class: 'cfg-mcp-head' },
        h('span', { class: 'muted' }, m.running ? 'Comprobando con `claude mcp list`… (puede tardar un poco)' : m.at ? `Comprobado ${agoText(m.at)} con «claude mcp list»` : ''),
        h('button', { class: 'btn small', type: 'button', disabled: Boolean(m.running), onclick: () => loadMcpState(true) }, '↻ Comprobar')),
      m.error ? h('p', { class: 'notice auth' }, `No se pudo ejecutar «claude mcp list»: ${m.error}`) : null,
      !m.running && m.note ? h('p', { class: 'notice' }, m.note, h('br'), 'Añade los que uses con «claude mcp add» (o desde los conectores de claude.ai) y vuelve a comprobar.') : null,
      (m.servers ?? []).length ? h('table', { class: 'cfg-table compact' },
        h('thead', {}, h('tr', {}, h('th', {}, 'MCP'), h('th', {}, 'Estado'), h('th', {}, 'Dónde'))),
        h('tbody', {}, m.servers.map((s) => h('tr', {},
          h('td', { class: 'mono' }, s.name),
          h('td', {}, h('span', { class: `mcp-badge ${s.status === 'ok' ? 'ok' : s.status === 'auth' ? 'warn' : 'err'}` }, s.statusText)),
          h('td', { class: 'muted mono cfg-target' }, s.target))))) : null);
    const cards = CFG_TOOLS.map((t) => {
      const base = ['tools', t.key];
      const mcpName = cfgGet(p.data, [...base, 'mcp']);
      return h('section', { class: 'cfg-card' },
        h('div', { class: 'cfg-card-head' }, h('h3', {}, t.label), mcpBadge(mcpName)),
        h('div', { class: 'cfg-grid' },
          t.adapters.length ? cfgField({ label: 'Herramienta', path: ['adapter'], datalist: `cfg-adapters-${t.key}`, help: t.key === 'tracker' ? 'Tareas y Estadísticas de momento solo leen ClickUp' : null }, base) : null,
          cfgField({ label: 'MCP', path: ['mcp'], help: 'El nombre en «claude mcp list»' }, base),
          t.fields.map((f) => cfgField(f, base))),
        t.adapters.length ? h('datalist', { id: `cfg-adapters-${t.key}` }, t.adapters.map((a) => h('option', { value: a }))) : null);
    });
    body = [mcpBlock, h('section', { class: 'block' }, h('div', { class: 'section-label' }, 'Funciones'), h('div', { class: 'cfg-cards' }, cards))];
  } else if (tab.key === 'equipos') {
    body = h('section', { class: 'block' },
      h('p', { class: 'muted' }, 'Las carpetas dicen de qué equipo es una tarea; las zonas, de qué equipo es un bug sin tarea. Las listas son donde van sus bugs sueltos.'),
      cfgTable(['teams'], [
        { label: 'Equipo', path: ['name'] },
        { label: 'Carpetas', path: ['folders'], type: 'list' },
        { label: 'Zonas de la app', path: ['areas'], type: 'list' },
        { label: 'Lista (ID)', path: ['tracker', 'list', 'id'] },
        { label: 'Lista (nombre)', path: ['tracker', 'list', 'name'] },
        { label: 'Etiquetas', path: ['tags'], type: 'list' },
        { label: 'Opción TestRail', path: ['testcases', 'lt'], type: 'number' },
      ], { name: '', folders: [] }));
  } else if (tab.key === 'avanzado') {
    const ta = h('textarea', { class: 'cfg-raw', rows: 32, spellcheck: 'false', 'aria-label': 'Perfil en YAML' });
    ta.value = p.raw;
    body = h('section', { class: 'block' },
      h('p', { class: 'muted' }, 'El perfil entero. Aquí están también release, soporte, prioridades, personas del equipo, menú de skills e informes. Al guardar se comprueba que sea YAML válido y se deja una copia en profile.yaml.bak.'),
      ta,
      h('div', { class: 'form-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: (ev) => cfgSubmit({ raw: ta.value }, ev.currentTarget) }, 'Guardar YAML')));
  } else {
    const sections = CFG_FORMS[tab.key].map((s) => h('section', { class: 'block' },
      h('div', { class: 'section-label' }, s.label),
      h('div', { class: 'cfg-grid' }, s.fields.map((f) => cfgField(f)))));
    if (tab.key === 'producto') {
      sections.push(h('section', { class: 'block' }, h('div', { class: 'section-label' }, 'Tu equipo (revisores y a quién avisar)'),
        cfgTable(['people', 'team'], [
          { label: 'Nombre', path: ['name'] }, { label: 'Alias', path: ['alias'] },
          { label: 'GitHub', path: ['github'] }, { label: 'Slack', path: ['slack'] },
        ], { name: '' })));
    }
    body = sections;
  }

  const showSave = !p.error && tab.key !== 'avanzado';
  $('#main').replaceChildren(h('div', { class: 'page cfg' },
    head, info, warnings,
    body,
    showSave ? h('div', { class: 'form-actions cfg-actions' }, saveBtn,
      h('span', { class: 'muted' }, 'Se guarda en el fichero del perfil (con copia en .bak). Las skills lo leen en su siguiente ejecución.')) : null));
}

// ─── Tareas · Pendiente de QA (ClickUp) ─────────────────────────────────────
// Tareas con la etiqueta de QA o en la columna de QA (config qaPending), agrupadas por equipo.
function agoText(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  const hrs = Math.round(m / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  return `hace ${Math.round(hrs / 24)} d`;
}

async function refreshQaPending(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Leyendo ClickUp…'; }
  state.qaPending = { ...(state.qaPending ?? {}), running: true };
  renderTasksPage();
  try {
    state.qaPending = await api('/api/qa-pending/refresh', {});
    if (state.qaPending.error && state.qaPending.errorAt > (state.qaPending.fetchedAt ?? 0)) toast(`No he podido leer ClickUp: ${state.qaPending.error}`);
    else if (btn) toast(`${state.qaPending.total} tareas pendientes de QA.`, 'ok');
  } catch (e) { toast(e.message); }
  if (sectionOf() === 'tasks') { renderTasksPage(); }
  renderSidebar();
}

// Orden de las columnas de ClickUp, de la más cercana a QA a la más lejana; el resto, al final.
// Los mismos colores que las columnas de ClickUp (Product Development).
const STATUS_COLOR = {
  'qa review': '#b660e0', review: '#d98fb0', 'in progress': '#4466ff', blocked: '#d33d44', 'to-do': '#a8836f',
  'solution validation': '#e16b16', 'analysis and alternatives': '#d99a00', backlog: '#87909e', 'ready for deployment': '#2f9e7a',
};
const statusStyle = (st) => `--st:${STATUS_COLOR[String(st ?? '').toLowerCase()] ?? '#87909e'}`;
const STATUS_ORDER = ['qa review', 'review', 'in progress', 'blocked', 'to-do', 'solution validation', 'analysis and alternatives', 'backlog'];
function byStatus(tasks) {
  const groups = new Map();
  for (const t of tasks) {
    const k = String(t.status ?? '').toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const rank = (k) => { const i = STATUS_ORDER.indexOf(k); return i < 0 ? STATUS_ORDER.length : i; };
  return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}

const currentTeam = () => { const m = location.hash.match(/^#\/tareas\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; };

function renderTasksPage() {
  if (sectionOf() !== 'tasks') return;
  const p = state.qaPending ?? {};
  const cur = currentTeam();
  const q = (panelState.q.tasks ?? '').trim().toLowerCase();
  const onlyReady = panelState.taskFilter === 'ready';
  const open = store.get('qaPendingOpen', {});
  const label = [...(p.tags ?? []).map((t) => `la etiqueta ${t}`), ...(p.statuses ?? []).map((st) => `en la columna «${st}»`)].join(' o ');
  const startQa = (t) => { state.prefill = { skill: 'ready-for-qa', values: { source: t.url } }; location.hash = '#/skill/ready-for-qa'; };
  const keep = (t) => (!onlyReady || t.why.includes('status'))
    && (!q || `${t.customId ?? ''} ${t.name} ${t.list} ${t.status} ${t.assignees.join(' ')}`.toLowerCase().includes(q));
  const favs = getTeamFavs();
  const teams = byTeamFav(p.teams ?? []).filter((g) => !cur || g.team === cur)
    .map((g) => ({ ...g, shown: g.tasks.filter(keep) })).filter((g) => g.shown.length);
  const row = (t) => h('li', { class: `qp-row${t.why.includes('status') ? ' ready' : ''}` },
    h('a', { class: 'qp-id mono', href: t.url, target: '_blank', rel: 'noopener' }, t.customId ?? t.id),
    h('div', { class: 'qp-main' },
      h('a', { class: 'qp-name', href: t.url, target: '_blank', rel: 'noopener' }, t.name),
      h('div', { class: 'qp-meta' },
        h('span', { class: 'qp-status st-colored', style: statusStyle(t.status) }, t.status),
        (t.matchedTags ?? (t.why.includes('tag') ? [(p.tags ?? [])[0] ?? 'qa'] : [])).map((tg) => h('span', { class: 'qp-tag' }, tg)),
        h('span', { class: 'muted' }, t.list),
        t.assignees.length ? h('span', { class: 'muted' }, t.assignees.slice(0, 2).join(', ') + (t.assignees.length > 2 ? ` +${t.assignees.length - 2}` : '')) : null,
        t.updated ? h('span', { class: 'muted' }, `movida ${agoText(t.updated)}`) : null)),
    h('button', { class: 'btn small ghost', type: 'button', title: 'Abrir /ready-for-qa con esta tarea', onclick: () => startQa(t) }, 'Arrancar QA'));

  const body = p.running && !(p.teams ?? []).length ? h('p', { class: 'muted' }, 'Leyendo ClickUp… (unos segundos)')
    : !p.fetchedAt ? h('p', { class: 'muted' }, 'Todavía no se ha leído. Pulsa «Actualizar» y Claude consultará ClickUp con tu MCP.')
    : !teams.length ? h('p', { class: 'muted' }, (p.teams ?? []).length ? 'Ninguna tarea coincide.' : 'Nada pendiente de QA.')
    : h('div', { class: 'qp-teams' }, teams.map((g) => h('details', {
      class: 'qp-team', open: Boolean(cur) || Boolean(q) || (open[g.team] ?? g.ready > 0),
      ontoggle: (ev) => { if (cur || q) return; const o = store.get('qaPendingOpen', {}); o[g.team] = ev.target.open; store.set('qaPendingOpen', o); },
    },
      h('summary', {},
        h('span', { class: 'qp-team-name' }, favs.has(g.team) ? h('span', { class: 'qp-fav', 'aria-label': 'favorito' }, '★ ') : null, g.team),
        h('span', { class: 'qp-counts mono' },
          g.ready ? h('span', { class: 'qp-ready-n' }, `${g.ready} en QA`) : null,
          h('span', { class: 'muted' }, `${g.tasks.length} en total`))),
      byStatus(g.shown).map(([status, list]) => h('div', { class: 'qp-status-group' },
        h('div', { class: 'qp-status-head', style: statusStyle(status) },
          h('span', { class: 'qp-status-name' }, h('i', { class: 'qp-dot', 'aria-hidden': 'true' }), status),
          h('span', { class: 'qp-status-n mono' }, String(list.length))),
        h('ul', { class: 'qp-list' }, list.map(row)))))));

  $('#main').replaceChildren(h('div', { class: 'page qa-pending' },
    sectionHead('Tareas', cur ? `Pendiente de QA · ${cur}` : 'Pendiente de QA',
      label ? `Tareas de ClickUp con ${label}, por equipo. Primero las que ya están en la columna de QA.` : 'Tareas de ClickUp pendientes de QA',
      h('div', { class: 'qp-actions' },
        p.fetchedAt ? h('span', { class: 'muted mono qp-when' }, `ClickUp ${agoText(p.fetchedAt)}`) : null,
        h('button', { class: 'btn small', type: 'button', disabled: Boolean(p.running), onclick: (ev) => refreshQaPending(ev.currentTarget) }, p.running ? 'Leyendo ClickUp…' : '↻ Actualizar'))),
    p.error && (p.errorAt ?? 0) > (p.fetchedAt ?? 0) ? h('p', { class: 'notice' }, `La última lectura falló: ${p.error}`) : null,
    body));
}

// Qué es QAdash: presentación plegable de la portada (se recuerda si la plegaste).
const CATEGORY_ABOUT = {
  'Kickoff': 'Arrancar el QA de una tarea de punta a punta: tarea QA, casos en TestRail y pestañas abiertas.',
  'Diseño de tests': 'Pasar requisitos, diseños o código a casos BDD en TestRail, montar regresiones y detectar casos desfasados.',
  'Ejecución y exploración': 'Ejecutar casos en el navegador, explorar como una usuaria real (también en móviles) y auditar accesibilidad y rendimiento.',
  'Bugs y tareas': 'Buscar si un bug ya existe, reportarlo con la plantilla del equipo y crear tareas en ClickUp.',
  'Informes': 'El informe del release, el sprint en ClickUp, dev-support en Airtable y artefactos con tu estilo.',
  'Dev': 'Arreglar un bug como desarrolladora, de la tarea a la PR.',
  'Mantenimiento': 'Medir si un cambio en una skill la ha empeorado: revisor de Pass, activación de skills y validadores.',
};

function aboutQadash(installed) {
  const open = store.get('homeAbout', true);
  const byName = new Map(installed.map((s) => [s.name, s]));
  const cats = (state.categories ?? [])
    .map((c) => ({ ...c, list: (c.skills ?? []).filter((n) => byName.has(n)) }))
    .filter((c) => c.list.length);
  return h('details', {
    class: 'block about', open,
    ontoggle: (ev) => store.set('homeAbout', ev.target.open),
  },
    h('summary', {}, 'Qué es QAdash'),
    h('p', { class: 'about-lede' },
      'QAdash lanza tus skills de QA de Claude Code desde el navegador. Eliges una skill, rellenas su formulario y Claude hace el trabajo con ',
      h('strong', {}, 'tu mismo login, MCP, memoria y CLAUDE.md'),
      ': lee ClickUp, TestRail, Figma y el código, prueba en el navegador y crea casos, bugs e informes. Tú solo intervienes cuando te pregunta algo o pide permiso, y lo que genera queda recogido en Ejecuciones e Informes.'),
    cats.length ? h('div', { class: 'about-grid' },
      cats.map((c) => h('a', { class: 'about-card', href: '#/skills' },
        h('h3', {}, c.name),
        h('p', {}, CATEGORY_ABOUT[c.name] ?? ''),
        h('div', { class: 'about-skills' }, c.list.map((n) => h('code', {}, `/${n}`)))))) : null,
    h('div', { class: 'section-label about-sub' }, 'Lo que hace por ti'),
    h('ul', { class: 'about-points' },
      h('li', {}, h('strong', {}, 'Formularios en vez de prompts. '), 'Cada skill pide solo lo que no puede deducir; el resto (equipo, entorno, PR, usuario de prueba) lo saca ella.'),
      h('li', {}, h('strong', {}, 'Revisión con ojos nuevos. '), 'Un agente sin contexto (qa-revisor) revisa los Pass de qa-auto, los hallazgos exploratorios y la spec antes de escribir casos, para que no lleguen OK falsos.'),
      h('li', {}, h('strong', {}, 'Avisos y fases. '), 'Ves por dónde va cada ejecución y te llega una notificación cuando te toca o termina; si acaba sin preguntarte, pasa sola a Terminadas.'),
      h('li', {}, h('strong', {}, 'Nada se pierde. '), 'Puedes retomar cualquier ejecución escribiendo en ella, repetirla con los mismos datos o guardar el formulario como plantilla.'),
      h('li', {}, h('strong', {}, 'Todo en local. '), 'Escucha solo en 127.0.0.1 y guarda el historial en data/runs; los informes salen de tus carpetas.')));
}

function stepCard(n, title, text) {
  return h('li', { class: 'step-card' }, h('span', { class: 'step-n' }, String(n).padStart(2, '0')), h('h3', {}, title), h('p', {}, text));
}

// Skills: lanzar rápido + todas por categoría + las que no tienes instaladas.
function renderSkillsPage() {
  const installed = state.skills.filter((s) => s.installed !== false);
  const missing = state.skills.filter((s) => s.installed === false);
  const groups = (state.categories ?? [{ name: 'Otras' }])
    .map((c) => ({ name: c.name, skills: byFav(installed.filter((s) => (s.category ?? 'Otras') === c.name)) }))
    .filter((g) => g.skills.length);
  const card = (s) => {
    const c = skillCard(s);
    c.dataset.search = `${s.name} ${s.manifest.title ?? ''} ${s.about ?? ''}`.toLowerCase();
    return c;
  };
  $('#main').replaceChildren(h('div', { class: 'page home wide' },
    sectionHead('Skills', 'Lanza una skill con su formulario', `${installed.length} skills instaladas. Marca con ☆ las que más uses y guarda plantillas desde cada formulario.`),
    h('section', { class: 'block' }, h('div', { class: 'section-label' }, 'Lanzar rápido'), quickLaunch()),
    groups.map((g) => h('section', { class: 'block skill-group' },
      h('div', { class: 'section-label' }, `${g.name} · ${g.skills.length}`),
      h('div', { class: 'cards' }, g.skills.map(card)))),
    missing.length ? h('details', { class: 'block more' },
      h('summary', {}, `Sin instalar (${missing.length})`),
      h('div', { class: 'cards' }, missing.map(skillCard))) : null));
}

// Ejecuciones: tablero por estado + gasto.
function renderRunsPage() {
  const skills = [...new Set(state.runs.map((r) => r.skill))].sort();
  const pick = store.get('runsSkill', '');
  const showArchived = store.get('runsArchived', false);
  const runs = (showArchived ? archivedRuns() : activeRuns()).filter((r) => !pick || r.skill === pick);
  if (showArchived) return renderArchivedRuns(runs, skills, pick);
  const select = h('select', {
    'aria-label': 'Filtrar por skill',
    onchange: (ev) => { store.set('runsSkill', ev.target.value); renderRunsPage(); },
  }, h('option', { value: '' }, 'Todas las skills'), skills.map((s) => h('option', { value: s, selected: s === pick }, `/${s}`)));

  $('#main').replaceChildren(h('div', { class: 'page home wide' },
    sectionHead('Ejecuciones', 'Lo que está en marcha y lo que ya terminó', 'Te aviso con una notificación cuando una ejecución te necesita. Escribe en cualquiera, aunque esté terminada, para retomarla.'),
    h('div', { class: 'toolbar' }, select, h('span', { class: 'muted' }, `${runs.length} ejecuciones`),
      archivedRuns().length ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { store.set('runsArchived', true); renderRunsPage(); } },
        `Ver archivadas (${archivedRuns().length})`) : null),
    h('section', { class: 'board block' }, RUN_GROUPS.map((g) => {
      const list = runs.filter(g.match);
      const canBulk = (g.key === 'done' || g.key === 'err') && list.length;
      return h('div', { class: `board-col col-${g.key}` },
        h('div', { class: 'board-head' }, h('span', {}, g.label), h('span', { class: 'count' }, String(list.length))),
        canBulk ? h('div', { class: 'board-tools' },
          confirmButton(`Archivar ${list.length === 1 ? 'esta' : `las ${list.length}`}`, '¿Seguro? Pulsa otra vez', () => archiveMany(list), 'btn small ghost')) : null,
        list.length ? dateGroups(list.slice(0, 30), runTime).map((dg) => [
          h('div', { class: 'board-date' }, dg.label),
          h('ul', { class: 'board-list' }, dg.list.map((r) => h('li', {}, h('a', { href: `#/run/${r.id}` },
            h('span', { class: 'bl-title' }, r.title),
            h('span', { class: 'bl-meta' }, `/${r.skill} · ${fmtDate(r.updatedAt ?? r.createdAt)}${r.cost ? ` · $${r.cost.toFixed(2)}` : ''}`)))))])
          : h('p', { class: 'board-empty' }, '—'),
        list.length > 30 ? h('p', { class: 'board-empty' }, `y ${list.length - 30} más (búscalas en el panel)`) : null);
    })),
    costBySkill()));
}

// Vista de archivadas: desarchivar o borrar del todo.
function renderArchivedRuns(runs, skills, pick) {
  const select = h('select', {
    'aria-label': 'Filtrar por skill',
    onchange: (ev) => { store.set('runsSkill', ev.target.value); renderRunsPage(); },
  }, h('option', { value: '' }, 'Todas las skills'), skills.map((s) => h('option', { value: s, selected: s === pick }, `/${s}`)));
  $('#main').replaceChildren(h('div', { class: 'page home wide' },
    sectionHead('Ejecuciones · archivadas', 'Ejecuciones archivadas',
      'No salen en el tablero ni en los avisos, pero se conservan y sus informes siguen en Informes. Borrar elimina el historial de la ejecución; los ficheros que generó no se tocan.'),
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', type: 'button', onclick: () => { store.set('runsArchived', false); renderRunsPage(); } }, '← Volver al tablero'),
      select, h('span', { class: 'muted' }, `${runs.length} archivadas`)),
    runs.length ? dateGroups(runs, (r) => r.archivedAt ?? runTime(r)).map((dg) => h('section', { class: 'date-group' },
      h('div', { class: 'section-label' }, dg.label, h('span', { class: 'count' }, ` · ${dg.list.length}`)),
      h('ul', { class: 'run-rows archived-rows' }, dg.list.map((r) => h('li', {},
      h('a', { href: `#/run/${r.id}` },
        h('span', { class: `dot ${r.status}` }),
        h('span', { class: 'run-title' }, r.title),
        h('span', { class: 'run-when' }, `archivada ${fmtDate(r.archivedAt)}`)),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => archiveRun(r.id, false).then(() => toast('Desarchivada.', 'ok')).catch((e) => toast(e.message)) }, 'Desarchivar'),
        confirmButton('Borrar', '¿Borrar del todo?', () => api(`/api/runs/${r.id}/delete`, {})
          .then(() => refreshRuns()).then(() => { toast('Ejecución borrada.', 'ok'); renderRunsPage(); })
          .catch((e) => toast(e.message)))))))))
      : h('p', { class: 'muted' }, 'No hay ejecuciones archivadas.')));
}

// Informes: ficheros generados + lo creado en TestRail/ClickUp.
const runTime = (r) => r.updatedAt ?? r.createdAt;

// Agrupa por fecha (lo más reciente primero): Hoy, Ayer, Esta semana, Semana pasada y luego por mes.
function dateGroups(items, timeOf) {
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const today = day(Date.now());
  const DAY = 864e5;
  const monday = today - ((new Date(today).getDay() + 6) % 7) * DAY;
  const labelOf = (t) => {
    if (!t) return 'Sin fecha';
    const d = day(t);
    if (d >= today) return 'Hoy';
    if (d >= today - DAY) return 'Ayer';
    if (d >= monday) return 'Esta semana';
    if (d >= monday - 7 * DAY) return 'Semana pasada';
    const s = new Date(t).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    return s[0].toUpperCase() + s.slice(1);
  };
  const groups = new Map();
  for (const it of [...items].sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0))) {
    const k = labelOf(timeOf(it));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  return [...groups.entries()].map(([label, list]) => ({ label, list }));
}

function renderReportsPage() {
  const tab = store.get('reportsTab', 'files');
  const q = panelState.q.reports.trim().toLowerCase();
  const reports = allReports().filter((f) => (panelState.kindFilter === 'all' || f.kind === panelState.kindFilter)
    && (!q || `${f.path} ${f.skill ?? ''} ${f.title ?? ''}`.toLowerCase().includes(q)));
  const withCreated = state.runs.filter((r) => {
    const c = r.created ?? {};
    return (c.cases?.length || c.sections?.length || c.runs?.length || c.tasks?.length);
  });
  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    [['files', `Ficheros (${allReports().length})`], ['review', `Por revisar (${(state.review ?? []).length})`], ['results', `Resultados qa-auto (${qaAutoHistory().length})`], ['coverage', `Cobertura (${(state.coverage ?? []).length})`], ['evals', `Evaluaciones (${(state.evals ?? []).length})`], ['created', `Creado en TestRail / ClickUp (${withCreated.length})`]].map(([k, label]) =>
      h('button', { type: 'button', role: 'tab', class: `tab${tab === k ? ' on' : ''}`, 'aria-selected': tab === k ? 'true' : 'false',
        onclick: () => { store.set('reportsTab', k); renderReportsPage(); } }, label)));

  const tr = state.testrailUrl?.replace(/\/$/, '');
  const createdRow = (r) => {
    const c = r.created ?? {};
    const link = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, `↗ ${label}`);
    return h('tr', {},
      h('td', {}, h('a', { href: `#/run/${r.id}` }, r.title), h('div', { class: 'muted' }, `/${r.skill} · ${fmtDate(r.updatedAt ?? r.createdAt)}`)),
      h('td', {}, tr ? (c.runs ?? []).map((x) => link(x.url ?? `${tr}/index.php?/${x.plan ? 'plans' : 'runs'}/view/${x.id}`, `${x.plan ? 'Plan' : 'Run'} ${x.id}`)) : null),
      h('td', {}, tr ? (c.sections ?? []).filter((s) => s.suite).map((s) => link(`${tr}/index.php?/suites/view/${s.suite}&group_by=cases:section_id&group_id=${s.id}`, `Sección ${s.id}`)) : null),
      h('td', { class: 'num' }, c.cases?.length ? `${c.cases.length}` : '—'),
      h('td', {}, (c.tasks ?? []).map((t) => link(t.url, t.name.length > 30 ? `${t.name.slice(0, 30)}…` : t.name))));
  };

  $('#main').replaceChildren(h('div', { class: 'page home wide' },
    sectionHead('Informes', 'Lo que han generado tus skills',
      'Los de las ejecuciones de QAdash y los de tus carpetas de informes (también los hechos desde la terminal). Filtra por tipo o busca desde el panel.'),
    h('div', { class: 'toolbar' }, tabs,
      h('button', { class: 'btn small ghost', type: 'button', title: 'Vuelve a leer las carpetas de informes',
        onclick: () => loadExternalReports(true).then(() => { renderPanelBody(); renderReportsPage(); toast('Carpetas leídas de nuevo.', 'ok'); }) }, '↻ Volver a leer carpetas')),
    tab === 'results' ? renderQaAutoResults()
    : tab === 'review' ? renderReview()
    : tab === 'coverage' ? renderCoverage()
    : tab === 'evals' ? renderEvals()
    : tab === 'files'
      ? (reports.length ? h('div', { class: 'block' },
        dateGroups(reports.slice(0, 120), (f) => f.mtime).map((g) => h('section', { class: 'date-group' },
          h('div', { class: 'section-label' }, g.label, h('span', { class: 'count' }, ` · ${g.list.length}`)),
          h('div', { class: 'report-grid' }, g.list.map(reportCard)))),
        reports.length > 120 ? h('p', { class: 'muted' }, `Se muestran 120 de ${reports.length}. Busca o filtra desde el panel para encontrar el resto.`) : null)
        : h('p', { class: 'muted block' }, 'No hay informes de este tipo todavía.'))
      : (withCreated.length ? h('div', { class: 'table-wrap block' }, h('table', { class: 'cost-table created-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Ejecución'), h('th', {}, 'Runs / planes'), h('th', {}, 'Secciones'), h('th', { class: 'num' }, 'Casos'), h('th', {}, 'Tareas ClickUp'))),
        h('tbody', {}, withCreated.map(createdRow))))
        : h('p', { class: 'muted block' }, 'Aquí aparecerá lo que creen las skills en TestRail (casos, secciones, runs) y en ClickUp (tareas).'))));
}

function renderPage() {
  const section = sectionOf();
  if (section === 'skills' && !/^#\/skill\//.test(location.hash)) return renderSkillsPage();
  if (section === 'runs' && !/^#\/run\//.test(location.hash)) return renderRunsPage();
  if (section === 'reports') return renderReportsPage();
  if (section === 'tasks') return renderTasksPage();
  if (section === 'stats') return renderStatsPage();
  if (section === 'config') return renderConfigPage();
  if (section === 'home') return renderHome();
}

// Gasto por skill: total, últimos 7 días y media por ejecución.
// Parte estimada del coste de una ejecución que se fue en revisiones de qa-revisor.
const revisorCost = (r) => (r.cost && r.tokens?.weighted ? r.cost * (r.tokens.revisor / r.tokens.weighted) : 0);

function costBySkill() {
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const rows = new Map();
  for (const r of state.runs) {
    const row = rows.get(r.skill) ?? { skill: r.skill, n: 0, total: 0, week: 0, weekN: 0, rev: 0 };
    row.n++;
    row.total += r.cost || 0;
    row.rev += revisorCost(r);
    if ((r.createdAt ?? 0) >= weekAgo) { row.week += r.cost || 0; row.weekN++; }
    rows.set(r.skill, row);
  }
  const list = [...rows.values()].filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  if (!list.length) return null;
  const usd = (n) => `$${n.toFixed(2)}`;
  const week = list.reduce((a, r) => a + r.week, 0);
  const rev = list.reduce((a, r) => a + r.rev, 0);
  const anyRev = rev > 0;
  return h('section', { class: 'block' },
    h('div', { class: 'section-label' }, 'Gasto por skill'),
    h('p', { class: 'muted cost-sum' },
      `Últimos 7 días: ${usd(week)}`,
      list[0] ? ` · la que más ha gastado en total: /${list[0].skill} (${usd(list[0].total)})` : '',
      anyRev ? ` · revisiones de qa-revisor: ~${usd(rev)} en total (estimado)` : ''),
    h('div', { class: 'table-wrap' }, h('table', { class: 'cost-table' },
      h('thead', {}, h('tr', {},
        h('th', {}, 'Skill'), h('th', { class: 'num' }, 'Ejecuciones'), h('th', { class: 'num' }, 'Últimos 7 días'),
        h('th', { class: 'num' }, 'Total'), h('th', { class: 'num' }, 'Media'),
        anyRev ? h('th', { class: 'num', title: 'Parte del total que se fue en revisiones del agente qa-revisor. Estimada por tokens: el SDK no da el coste por subagente.' }, 'Revisión (est.)') : null)),
      h('tbody', {}, list.map((r) => h('tr', {},
        h('td', {}, h('a', { href: `#/skill/${r.skill}` }, `/${r.skill}`)),
        h('td', { class: 'num' }, String(r.n)),
        h('td', { class: 'num' }, r.weekN ? `${usd(r.week)} (${r.weekN})` : '—'),
        h('td', { class: 'num' }, usd(r.total)),
        h('td', { class: 'num' }, usd(r.total / r.n)),
        anyRev ? h('td', { class: 'num' }, r.rev ? `~${usd(r.rev)} (${Math.round((r.rev / r.total) * 100)} %)` : '—') : null))))));
}

// ─── Plantillas guardadas por formulario (solo en este navegador) ───────────
const getPresets = (skill) => store.get(`presets:${skill}`, {});
function savePreset(skill, name, values) {
  const all = getPresets(skill);
  all[name] = values;
  store.set(`presets:${skill}`, all);
}
function deletePreset(skill, name) {
  const all = getPresets(skill);
  delete all[name];
  store.set(`presets:${skill}`, all);
}

// Skill con manifiesto que esta persona no tiene en ~/.claude/skills.
function installNotice(skill) {
  const cmd = skill.install?.command;
  return h('div', { class: 'install-note' },
    h('strong', {}, 'No tienes instalada esta skill. '),
    skill.install?.hint ?? '',
    cmd ? h('div', { class: 'install-cmd' },
      h('code', {}, cmd),
      h('button', { class: 'btn small', type: 'button', onclick: () => navigator.clipboard.writeText(cmd).then(() => toast('Comando copiado.', 'ok'), () => toast('No se pudo copiar.')) }, 'Copiar')) : null,
    h('p', { class: 'muted' }, 'Después recarga esta página: no hace falta reiniciar QAdash.'));
}

// ─── Formulario de skill ────────────────────────────────────────────────────
function isVisible(input, values) {
  if (!input.showIf) return true;
  return Object.entries(input.showIf).every(([k, v]) => (Array.isArray(v) ? v.includes(values[k]) : values[k] === v));
}

function renderSkillForm(name) {
  const skill = state.skills.find((s) => s.name === name);
  if (!skill) return renderHome();
  const m = skill.manifest;
  const remembered = store.get(`values:${name}`, {});
  // «Repetir» desde una ejecución: sus datos mandan sobre lo recordado y los valores por defecto.
  const prefill = state.prefill?.skill === name ? state.prefill : null;
  state.prefill = null;
  const values = {};
  for (const input of m.inputs) {
    const fromRun = prefill?.values?.[input.id];
    values[input.id] = fromRun != null && fromRun !== ''
      ? fromRun
      : input.remember && remembered[input.id] != null ? remembered[input.id] : input.default ?? (input.type === 'checkboxes' ? [] : '');
  }

  const form = h('form', { class: 'skill-form', novalidate: true });
  const preview = h('pre');
  const fields = {};

  const readValues = () => {
    for (const input of m.inputs) {
      const f = fields[input.id];
      if (input.type === 'radio') values[input.id] = $('input:checked', f)?.value ?? '';
      else if (input.type === 'checkboxes') values[input.id] = [...f.querySelectorAll('input:checked')].map((i) => i.value);
      else values[input.id] = $('input,select,textarea', f).value;
    }
  };

  const renderPreview = () => {
    // Previsualización aproximada del prompt (el servidor hace el render definitivo).
    const lines = [];
    for (const line of String(m.prompt).split('\n')) {
      const keys = [...line.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((x) => x[1]).filter((k) => !k.startsWith('config.'));
      const visibleValue = (k) => {
        const rule = m.derived?.[k];
        if (rule) {
          const ok = Object.entries(rule.when ?? {}).every(([f, v]) => {
            const cur = Array.isArray(values[f]) ? values[f].join(', ') : String(values[f] ?? '').trim();
            return v === '' ? cur === '' : Array.isArray(v) ? v.includes(values[f]) : values[f] === v;
          });
          return ok ? String(rule.value).replace(/\{\{\s*(config\.[\w.]+)\s*\}\}/g, '‹$1›') : '';
        }
        const input = m.inputs.find((i) => i.id === k);
        if (input && !isVisible(input, values)) return '';
        const v = values[k];
        return Array.isArray(v) ? v.join(', ') : String(v ?? '').trim();
      };
      if (keys.some((k) => visibleValue(k) === '')) continue;
      lines.push(line.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => (k.startsWith('config.') ? `‹${k}›` : visibleValue(k))));
    }
    preview.textContent = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };

  const sync = () => {
    readValues();
    for (const input of m.inputs) fields[input.id].hidden = !isVisible(input, values);
    renderPreview();
  };

  for (const input of m.inputs) {
    const id = `f-${input.id}`;
    let control;
    if (input.type === 'textarea') {
      control = acceptFiles(h('textarea', { id, rows: input.rows || 4, placeholder: input.placeholder }));
      control.value = values[input.id] ?? '';
    } else if (input.type === 'select') {
      control = h('select', { id },
        h('option', { value: '' }, '— elige —'),
        (input.options ?? []).map((o) => h('option', { value: o.value }, o.label ?? o.value)));
      control.value = values[input.id] ?? '';
    } else if (input.type === 'radio' || input.type === 'checkboxes') {
      const type = input.type === 'radio' ? 'radio' : 'checkbox';
      const current = values[input.id];
      control = h('div', { class: 'choices', role: type === 'radio' ? 'radiogroup' : 'group', 'aria-labelledby': `${id}-l` },
        (input.options ?? []).map((o) => h('label', { class: 'choice' },
          h('input', {
            type, name: input.id, value: o.value,
            checked: type === 'radio' ? current === o.value : (current ?? []).includes(o.value),
          }),
          o.label ?? o.value)));
    } else {
      control = h('input', { id, type: input.type === 'url' ? 'url' : 'text', placeholder: input.placeholder });
      if (input.type !== 'url') acceptFiles(control);
      control.value = values[input.id] ?? '';
    }
    const isGroup = input.type === 'radio' || input.type === 'checkboxes';    fields[input.id] = h('div', { class: 'field' },
      h(isGroup ? 'div' : 'label', { class: 'lbl', for: isGroup ? null : id, id: `${id}-l` },
        input.label || input.id, input.required ? h('span', { class: 'req' }, ' *') : null),
      control,
      input.type === 'textarea' ? h('div', { class: 'field-tools' },
        attachButton(() => control),
        h('span', { class: 'composer-hint' }, 'o arrastra / pega capturas y ficheros aquí')) : null,
      input.help ? h('div', { class: 'help' }, input.help) : null,
      input.error ? h('div', { class: 'err-msg' }, input.error) : null);
    form.append(fields[input.id]);
  }

  const submit = h('button', { class: 'btn primary', type: 'submit', disabled: skill.installed === false }, `Lanzar /${name}`);
  form.append(
    h('div', { class: 'form-actions' }, submit, h('span', { class: 'composer-hint' }, `${MOD}Enter para lanzar · Claude arranca en una sesión nueva con tus MCP, memoria y CLAUDE.md`)),
  );

  form.addEventListener('input', sync);
  form.addEventListener('change', sync);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    sync();
    const missing = m.inputs.filter((i) => i.required && isVisible(i, values) && (Array.isArray(values[i.id]) ? !values[i.id].length : !String(values[i.id] ?? '').trim()));
    if (missing.length) {
      toast(`Faltan campos: ${missing.map((i) => i.label || i.id).join(', ')}`, 'warn');
      $('input,select,textarea', fields[missing[0].id])?.focus();
      return;
    }
    const oneOf = m.requireOneOf ?? [];
    if (oneOf.length && oneOf.every((id) => !String(values[id] ?? '').trim())) {
      toast(`Rellena al menos uno de: ${oneOf.map((id) => m.inputs.find((i) => i.id === id)?.label || id).join(', ')}`, 'warn');
      $('input,select,textarea', fields[oneOf[0]])?.focus();
      return;
    }
    const toRemember = {};
    for (const i of m.inputs) if (i.remember) toRemember[i.id] = values[i.id];
    store.set(`values:${name}`, { ...remembered, ...toRemember });
    submit.disabled = true;
    try {
      const run = await api('/api/runs', { skill: name, values });
      await refreshRuns();
      location.hash = `#/run/${run.id}`;
    } catch (err) {
      toast(err.message);
      submit.disabled = false;
    }
  });

  const header = h('header', { class: 'skill-head' },
    h('div', { class: 'eyebrow' }, `${skill.category ?? 'Otras'} · /${name}`),
    h('h1', {}, m.generic ? `/${name}` : m.title),
    h('p', { class: 'lede' }, skill.about),
    m.generic ? h('p', { class: 'muted' }, 'Esta skill aún no tiene manifiesto: se lanza con un campo libre y Claude te pregunta lo que necesite.') : null);

  // Últimas ejecuciones de esta skill, con «Repetir».
  const recent = state.runs.filter((r) => r.skill === name).slice(0, 5);
  const recentCard = recent.length ? h('section', { class: 'side-card' },
    h('div', { class: 'side-head' }, h('span', { class: 'section-label' }, 'Últimas ejecuciones'),
      h('a', { class: 'see-all', href: '#/ejecuciones', onclick: () => store.set('runsSkill', name) }, 'Ver todas →')),
    h('ul', { class: 'side-runs' }, recent.map((r) => h('li', {},
      h('a', { href: `#/run/${r.id}`, title: r.title },
        h('span', { class: `dot ${r.status}` }),
        h('span', { class: 'sr-title' }, r.title),
        h('span', { class: 'sr-when' }, fmtDate(r.updatedAt ?? r.createdAt))),
      h('button', {
        class: 'btn small ghost', type: 'button', title: 'Rellenar el formulario con sus datos',
        onclick: () => { state.prefill = { skill: name, values: r.values ?? {}, runId: r.id, title: r.title }; renderSkillForm(name); },
      }, '↻'))))) : null;

  // Plantillas: guardar la combinación actual con un nombre y cargarla con un clic.
  const presets = getPresets(name);
  const presetNames = Object.keys(presets).sort((a, b) => a.localeCompare(b));
  const loadPreset = (p) => {
    state.prefill = { skill: name, values: presets[p], preset: p };
    renderSkillForm(name);
  };
  const nameInput = h('input', { type: 'text', placeholder: 'Nombre, p. ej. Regresión panel', 'aria-label': 'Nombre de la plantilla' });
  const saveBox = h('span', { class: 'preset-save', hidden: true },
    nameInput,
    h('button', { class: 'btn small primary', type: 'button', onclick: () => {
      const pname = nameInput.value.trim();
      if (!pname) return nameInput.focus();
      sync();
      const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => (Array.isArray(v) ? v.length : String(v ?? '').trim() !== '')));
      savePreset(name, pname, clean);
      toast(`Plantilla «${pname}» guardada.`, 'ok');
      state.prefill = { skill: name, values: clean, preset: pname };
      renderSkillForm(name);
    } }, 'Guardar'),
    h('button', { class: 'btn small', type: 'button', onclick: () => { saveBox.hidden = true; } }, 'Cancelar'));
  nameInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); saveBox.querySelector('.primary').click(); }
  });
  const presetBar = h('div', { class: 'preset-bar' },
    presetNames.length ? h('select', {
      'aria-label': 'Cargar plantilla',
      onchange: (ev) => { if (ev.target.value) loadPreset(ev.target.value); },
    }, h('option', { value: '' }, '— cargar —'), presetNames.map((p) => h('option', { value: p, selected: prefill?.preset === p }, p))) : null,
    h('button', { class: 'btn small', type: 'button', onclick: () => {
      saveBox.hidden = false;
      nameInput.value = prefill?.preset ?? '';
      nameInput.focus();
    } }, prefill?.preset ? 'Guardar cambios / como…' : 'Guardar como plantilla'),
    prefill?.preset ? h('button', { class: 'btn small danger', type: 'button', onclick: (ev) => {
      if (ev.currentTarget.dataset.armed !== '1') {
        ev.currentTarget.dataset.armed = '1';
        ev.currentTarget.textContent = '¿Seguro? Pulsa otra vez';
        return;
      }
      deletePreset(name, prefill.preset);
      toast(`Plantilla «${prefill.preset}» borrada.`, 'ok');
      renderSkillForm(name);
    } }, `Borrar «${prefill.preset}»`) : null,
    saveBox);

  // Columna derecha: cómo avanza, el prompt en vivo, últimas ejecuciones y plantillas.
  const aside = h('aside', { class: 'skill-side', 'aria-label': 'Detalles de la skill' },
    m.phases?.length ? h('section', { class: 'side-card' },
      h('div', { class: 'section-label' }, 'Cómo avanza'),
      h('ol', { class: 'phase-list' }, m.phases.map((p, i) => h('li', {}, h('span', { class: 'step-n' }, String(i)), p.title)))) : null,
    h('section', { class: 'side-card' },
      h('div', { class: 'section-label' }, 'Plantillas'),
      presetBar),
    recentCard,
    h('section', { class: 'side-card prompt-card' },
      h('div', { class: 'section-label' }, 'Prompt que se enviará'),
      preview,
      h('p', { class: 'muted' }, 'Se actualiza mientras rellenas. Las líneas con campos vacíos no se envían.')));

  $('#main').replaceChildren(h('div', { class: 'page skill-page' },
    header,
    h('div', { class: 'skill-layout' },
    h('div', { class: 'skill-main' },
    prefill?.runId ? h('div', { class: 'prefill-note' },
      '↻ Relleno con los datos de ',
      h('a', { href: `#/run/${prefill.runId}` }, `«${prefill.title}»`),
      '. Cambia lo que quieras (p. ej. la URL del entorno) y lánzala.') : null,
    prefill?.preset ? h('div', { class: 'prefill-note' }, `Plantilla «${prefill.preset}» cargada. Revisa los datos y lánzala.`) : null,
    skill.installed === false ? installNotice(skill) : null,
    m.warnings?.length ? h('details', { class: 'manifest-warn' },
      h('summary', {}, `⚠ ${m.warnings.length} ${m.warnings.length === 1 ? 'aviso' : 'avisos'} en el manifiesto de esta skill`),
      h('ul', {}, m.warnings.map((w) => h('li', {}, w))),
      h('p', { class: 'muted' }, 'El formulario puede no comportarse bien hasta que se corrija.')) : null,
    h('div', { class: 'section-label form-label' }, 'Datos para lanzarla'),
    form),
    aside)));
  sync();
}

// ─── Vista de ejecución ─────────────────────────────────────────────────────
function prettyTool(name) {
  const mcp = name.match(/^mcp__(.+?)__(.+)$/);
  return mcp ? `${mcp[1]} · ${mcp[2]}` : name;
}

function fmtDuration(ms) {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

function openRun(id) {
  state.es?.close();
  const view = {
    id,
    meta: null,
    toolsGroup: null,
    toolEls: new Map(),
    questions: new Map(), // requestId → event
    links: new Map(),
    caseIds: new Set(),
    runIds: new Set(),
    replaying: true,
  };
  state.runView = view;

  // Cabecera fina arriba; debajo, el chat (timeline + respuesta) y una columna con fases, enlaces y ficheros.
  const header = h('div', { class: 'run-header' });
  const timeline = h('div', { class: 'timeline', 'aria-live': 'polite' });
  const dock = h('div', { class: 'dock' });
  const side = h('aside', { class: 'run-side', 'aria-label': 'Progreso y resultados' });
  $('#main').replaceChildren(header, h('div', { class: 'run-body' }, h('div', { class: 'run-chat' }, timeline, dock), side));
  Object.assign(view, { header, timeline, dock, side });

  const es = new EventSource(`/api/runs/${id}/stream`);
  state.es = es;
  es.onmessage = (msg) => handleEvent(view, JSON.parse(msg.data));
  es.onerror = () => { /* EventSource reconecta solo */ };
}

function scrollToEnd(view, force) {
  const t = view.timeline;
  const nearBottom = t.scrollHeight - t.scrollTop - t.clientHeight < 200;
  if (force || nearBottom) t.scrollTop = t.scrollHeight;
}

function collectLinks(view, text) {
  for (const m of String(text).matchAll(/https?:\/\/[^\s)>\]"'`]+/g)) {
    const url = m[0].replace(/[.,;:]+$/, '');
    if (/claude\.ai\/(code\/)?artifact\//.test(url)) view.links.set(url, 'Artefacto');
    else if (/index\.php\?\/runs\/view\//.test(url)) view.runIds.add(Number(url.match(/view\/(\d+)/)?.[1]));
    else if (/index\.php\?\/plans\/view\//.test(url)) view.links.set(url, `Plan ${url.match(/view\/(\d+)/)?.[1] ?? ''}`);
    else if (/index\.php\?\/cases\/view\//.test(url)) view.caseIds.add(Number(url.match(/view\/(\d+)/)?.[1]));
    else if (/group_id=\d+/.test(url) && /testrail/.test(url)) view.links.set(url, `Sección ${url.match(/group_id=(\d+)/)[1]}`);
    else if (/app\.clickup\.com\/t\//.test(url)) view.links.set(url, `ClickUp ${url.split('/t/')[1].split(/[/?#]/).filter(Boolean).pop() ?? ''}`.trim());
    else if (/app\.clickup\.com\/\d+\/(v\/dc|docs)\//.test(url)) view.links.set(url, 'Doc de ClickUp');
    else if (/\.slack\.com\/archives\//.test(url)) view.links.set(url, 'Mensaje de Slack');
  }
  // IDs sueltos de TestRail: C12345678 (caso) y R12345 (run).
  for (const m of String(text).matchAll(/\bC(\d{5,10})\b/g)) view.caseIds.add(Number(m[1]));
  for (const m of String(text).matchAll(/\bR(\d{4,8})\b/g)) view.runIds.add(Number(m[1]));
}

// Enlaces a lo creado o usado: servidor (respuestas de los MCP) + texto de Claude.
function renderLinks(view, m) {
  const tr = state.testrailUrl?.replace(/\/$/, '');
  const created = m.created ?? {};
  const cases = [...new Set([...(created.cases ?? []), ...view.caseIds])].filter(Boolean).sort((a, b) => a - b);
  const runs = new Map();
  for (const r of created.runs ?? []) runs.set(`${r.plan ? 'P' : 'R'}${r.id}`, r);
  for (const id of view.runIds) if (id && !runs.has(`R${id}`)) runs.set(`R${id}`, { id, plan: false });
  const chip = (href, label, title) => h('a', { href, target: '_blank', rel: 'noopener', title: title ?? href }, `↗ ${label}`);

  const items = [];
  if (tr) {
    for (const r of runs.values()) items.push(chip(r.url ?? `${tr}/index.php?/${r.plan ? 'plans' : 'runs'}/view/${r.id}`, `${r.plan ? 'Plan' : 'Run'} ${r.id}`));
    for (const s of created.sections ?? []) {
      if (s.suite) items.push(chip(`${tr}/index.php?/suites/view/${s.suite}&group_by=cases:section_id&group_id=${s.id}`, `Sección ${s.id}`));
    }
    if (cases.length === 1) items.push(chip(`${tr}/index.php?/cases/view/${cases[0]}`, `C${cases[0]}`));
    else if (cases.length > 1) {
      items.push(h('details', { class: 'link-group', 'data-key': 'cases' },
        h('summary', {}, `${cases.length} casos · C${cases[0]}–C${cases.at(-1)}`),
        h('div', { class: 'link-list' }, cases.slice(0, 400).map((c) => chip(`${tr}/index.php?/cases/view/${c}`, `C${c}`)))));
    }
  }
  for (const t of created.tasks ?? []) items.push(chip(t.url, t.name.length > 40 ? `${t.name.slice(0, 40)}…` : t.name, t.url));
  for (const [url, label] of view.links) items.push(chip(url, label, url));
  return items.length ? h('div', { class: 'links' }, items) : null;
}

// Ficheros que ha generado Claude: abrir en QAdash y, los HTML, publicar en claude.ai.
function renderFiles(m) {
  const files = m.files ?? [];
  if (!files.length) return null;
  const open = (f) => h('a', { class: 'btn small', href: `/view/${m.id}/${f.id}/${encodeURIComponent(f.path.split('/').pop())}`, target: '_blank', rel: 'noopener', title: f.path }, `Abrir · ${f.path.split('/').pop()}`);
  const publish = (f) => h('button', {
    class: 'btn small ghost',
    title: `Abre Claude en la terminal para publicar:\n${f.path}`,
    onclick: () => api(`/api/runs/${m.id}/publish`, { file: f.path })
      .then(() => toast('Terminal abierta: aprueba allí la publicación.', 'ok'))
      .catch((e) => toast(e.message)),
  }, 'Publicar en claude.ai');

  const reports = files.filter((f) => f.kind !== 'feature');
  const features = files.filter((f) => f.kind === 'feature');
  return h('div', { class: 'publish-row' },
    h('span', { class: 'publish-label' }, 'Generado'),
    reports.map((f) => h('span', { class: 'file-pair' }, open(f), f.kind === 'html' ? publish(f) : null)),
    features.length ? h('details', { class: 'link-group', 'data-key': 'features' },
      h('summary', {}, `${features.length} .feature`),
      h('div', { class: 'link-list' }, features.map(open))) : null);
}

function handleEvent(view, e) {
  const { timeline } = view;
  switch (e.type) {
    case 'state':
      view.meta = e.meta;
      if (e.replayDone) view.replaying = false;
      renderHeader(view);
      renderDock(view);
      if (e.replayDone) scrollToEnd(view, true);
      refreshRuns();
      return;
    case 'user':
      view.toolsGroup = null;
      timeline.append(e.initial
        ? h('details', { class: 'msg user initial' }, h('summary', {}, 'Prompt inicial'), e.text)
        : h('div', { class: 'msg user' }, e.text));
      break;
    case 'text': {
      view.toolsGroup = null;
      const el = h('div', { class: `msg assistant${e.sub ? ' sub' : ''}`, html: md(e.text) });
      el.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
      timeline.append(el);
      if (!e.sub) collectLinks(view, e.text); // solo lo que Claude te da en su respuesta, no los subagentes
      break;
    }
    case 'tool': {
      if (!view.toolsGroup) {
        const summary = h('summary');
        const group = h('details', { class: 'tools' }, summary);
        view.toolsGroup = { el: group, summary, count: 0 };
        timeline.append(group);
      }
      const g = view.toolsGroup;
      g.count++;
      g.summary.textContent = `${g.count} ${g.count === 1 ? 'acción' : 'acciones'} · última: ${prettyTool(e.name)}`;
      const row = h('div', { class: 'tool pending' },
        h('span', { class: 'tstate' }),
        h('span', { class: 'tname' }, prettyTool(e.name)),
        h('span', { class: 'tsum', title: e.summary ?? '' }, e.summary ?? ''));
      g.el.append(row);
      view.toolEls.set(e.id, row);
      break;
    }
    case 'tool_result': {
      const row = view.toolEls.get(e.id);
      if (row) {
        row.classList.remove('pending');
        row.classList.add(e.isError ? 'err' : 'ok');
        if (e.preview) row.title = e.preview;
      }
      // Lo que Claude lee (tareas, memoria, búsquedas) no cuenta: lo creado ya llega en meta.created.
      return renderHeader(view);
    }
    case 'question':
    case 'permission':
      view.questions.set(e.requestId, e);
      view.toolsGroup = null;
      timeline.append(h('div', { class: 'msg system' }, e.type === 'question' ? `❓ ${e.questions.map((q) => q.question).join(' · ')}` : `🔐 Pide permiso: ${e.title || prettyTool(e.toolName)}`));
      break;
    case 'question-answered': {
      view.questions.delete(e.requestId);
      const ans = e.response?.answers ? Object.values(e.response.answers).join(' · ') : 'sin respuesta';
      timeline.append(h('div', { class: 'msg user' }, ans));
      break;
    }
    case 'permission-answered':
      view.questions.delete(e.requestId);
      timeline.append(h('div', { class: 'msg system' }, e.response?.allow ? '✓ Permitido' : '✕ Denegado'));
      break;
    case 'turn_end':
      view.toolsGroup = null;
      timeline.append(h('div', { class: 'turn-end' },
        [fmtDuration(e.durationMs), e.costUsd ? `$${e.costUsd.toFixed(2)}` : null, e.isError ? e.subtype : null].filter(Boolean).join(' · ') || 'fin de turno'));
      break;
    case 'init':
      timeline.append(h('div', { class: 'msg system' },
        `Sesión iniciada · ${e.model ?? ''} · permisos: ${e.permissionMode ?? ''} · MCP: ${e.mcp.length}`,
        e.failedMcp?.length ? h('span', { style: 'color:var(--err)' }, ` · sin conectar: ${e.failedMcp.join(', ')}`) : null));
      break;
    case 'error':
    case 'stderr':
      timeline.append(h('div', { class: 'msg system err' }, e.text));
      break;
    case 'auth-error': {
      const copy = h('button', { class: 'btn small', type: 'button', onclick: () => {
        navigator.clipboard?.writeText('claude auth login').then(() => toast('Copiado: claude auth login'), () => toast('Escribe en tu terminal: claude auth login'));
      } }, 'Copiar comando');
      const retry = h('button', { class: 'btn small primary', type: 'button', onclick: () => {
        retry.disabled = true;
        api(`/api/runs/${view.id}/message`, { text: 'Continúa donde lo dejaste.' }).catch((err) => { retry.disabled = false; toast(err.message); });
      } }, 'Reintentar');
      timeline.append(h('div', { class: 'notice auth' },
        h('strong', {}, 'Tu sesión de Claude ha caducado.'),
        h('p', {}, 'Vuelve a iniciar sesión en tu terminal con ', h('code', {}, 'claude auth login'), ' (o ', h('code', {}, '/login'), ' dentro de Claude Code) y pulsa Reintentar: la ejecución sigue donde estaba. No hace falta reiniciar QAdash.'),
        h('div', { class: 'notice-actions' }, copy, retry)));
      break;
    }
    case 'save-error':
      timeline.append(h('div', { class: 'notice warn' }, h('strong', {}, 'No se ha podido guardar. '), e.text));
      break;
    case 'save-ok':
      timeline.append(h('div', { class: 'msg system' }, 'Guardado de nuevo correctamente.'));
      break;
    default:
      return;
  }
  if (!view.replaying) {
    scrollToEnd(view);
    if (e.type === 'question' || e.type === 'permission') renderDock(view);
  }
}

function renderHeader(view) {
  const m = view.meta;
  if (!m) return;
  const phases = m.phases ?? [];
  // La columna se repinta con cada evento: se conservan abiertos los desplegables y el scroll.
  const openKeys = new Set([...view.side.querySelectorAll('details[open][data-key]')].map((d) => d.dataset.key));
  const sideScroll = view.side.scrollTop;
  fill(view.header,
    h('div', { class: 'run-top' },
      h('span', { class: `badge ${m.status}` }, STATUS_LABEL[m.status] ?? m.status),
      h('h1', { title: m.title }, m.title),
      h('span', { class: 'run-meta' }, `/${m.skill}${m.cost ? ` · $${m.cost.toFixed(2)}` : ''}`),
      state.skills.some((s) => s.name === m.skill) ? h('button', {
        class: 'btn small',
        title: 'Abre el formulario relleno con los datos de esta ejecución',
        onclick: () => {
          state.prefill = { skill: m.skill, values: m.values ?? {}, runId: m.id, title: m.title };
          location.hash = `#/skill/${m.skill}`;
        },
      }, '↻ Repetir') : null,
      m.status === 'running' ? h('button', { class: 'btn small', onclick: () => api(`/api/runs/${m.id}/interrupt`, {}).catch((e) => toast(e.message)) }, 'Interrumpir') : null,
      !m.alive ? h('button', {
        class: 'btn small ghost', type: 'button',
        title: m.archived ? 'Vuelve a mostrarla en el tablero' : 'La quita del tablero y de los avisos (se conserva)',
        onclick: () => archiveRun(m.id, !m.archived)
          .then(() => toast(m.archived ? 'Desarchivada.' : 'Archivada. La tienes en Ejecuciones → Ver archivadas.', 'ok'))
          .catch((e) => toast(e.message)),
      }, m.archived ? 'Desarchivar' : 'Archivar') : null,
      m.alive ? h('button', { class: 'btn small danger', onclick: () => {
        if (confirmInline(view, '¿Terminar la sesión? Podrás retomarla escribiendo un mensaje.')) api(`/api/runs/${m.id}/stop`, {}).catch((e) => toast(e.message));
      } }, 'Terminar') : null),
    // Barra fina de progreso en la cabecera (el detalle de fases va en la columna).
    phases.length ? h('div', { class: 'stepper mini', 'aria-hidden': 'true' },
      phases.map((p, i) => h('div', { class: `step ${phaseState(m, i)}` }, h('div', { class: 'bar' })))) : null,
  );

  const links = renderLinks(view, m);
  const files = renderFiles(m);
  const values = formValues(m);
  fill(view.side,
    phases.length ? h('section', { class: 'side-card' },
      h('div', { class: 'section-label' }, 'Fases'),
      h('ol', { class: 'phase-list run-phases' }, phases.map((p, i) => h('li', { class: phaseState(m, i) },
        h('span', { class: 'step-n' }, phaseState(m, i) === 'done' ? '✓' : String(i)), p.title)))) : null,
    ...(m.files ?? []).filter((f) => f.results).slice(-1).map((f) => h('section', { class: 'side-card' },
      h('div', { class: 'section-label' }, 'Resultado'), resultBar(f.results))),
    links ? h('section', { class: 'side-card' }, h('div', { class: 'section-label' }, 'Creado / enlaces'), links) : null,
    files ? h('section', { class: 'side-card' }, files) : null,
    h('section', { class: 'side-card' },
      h('div', { class: 'section-label' }, 'Ejecución'),
      h('dl', { class: 'run-facts' },
        h('dt', {}, 'Skill'), h('dd', {}, h('a', { href: `#/skill/${m.skill}` }, `/${m.skill}`)),
        h('dt', {}, 'Empezó'), h('dd', {}, fmtDate(m.createdAt)),
        h('dt', {}, 'Último cambio'), h('dd', {}, fmtDate(m.updatedAt)),
        m.cost ? [h('dt', {}, 'Coste'), h('dd', {}, `$${m.cost.toFixed(2)}`,
          revisorCost(m) ? h('span', { class: 'muted', title: 'Estimado por tokens: el SDK no da el coste por subagente.' },
            ` · revisión ~$${revisorCost(m).toFixed(2)} (${m.tokens.revisorCalls} ${m.tokens.revisorCalls === 1 ? 'revisor' : 'revisores'})`) : null)] : null)),
    values.length ? h('section', { class: 'side-card run-values' },
      h('div', { class: 'section-label' }, 'Datos del formulario'),
      h('dl', { class: 'form-values' }, values.map(({ label, value }) => [h('dt', {}, label), h('dd', {}, value)]))) : null,
  );
  for (const d of view.side.querySelectorAll('details[data-key]')) if (openKeys.has(d.dataset.key)) d.open = true;
  view.side.scrollTop = sideScroll;
}

// Datos del formulario legibles: etiqueta del campo, texto de la opción elegida (no su valor
// interno), enlaces cortos y textos largos plegados. Fuera los vacíos y los campos ocultos.
function formValues(m) {
  const skill = state.skills.find((s) => s.name === m.skill);
  const inputs = skill?.manifest.inputs ?? [];
  const vals = m.values ?? {};
  const optLabel = (input, v) => {
    const o = (input?.options ?? []).find((x) => (typeof x === 'object' ? x.value : x) === v);
    const label = typeof o === 'object' ? o.label ?? o.value : o ?? v;
    return { si: 'Sí', no: 'No', true: 'Sí', false: 'No' }[String(label)] ?? String(label);
  };
  const ids = [...inputs.map((i) => i.id), ...Object.keys(vals).filter((k) => !inputs.some((i) => i.id === k))];
  const out = [];
  for (const id of ids) {
    const input = inputs.find((i) => i.id === id);
    const v = vals[id];
    if (v == null || (Array.isArray(v) ? !v.length : !String(v).trim())) continue;
    if (input && !isVisible(input, vals)) continue;
    const label = input?.label ?? id;
    let value;
    if (Array.isArray(v)) value = h('span', { class: 'fv-chips' }, v.map((x) => h('span', { class: 'chip' }, optLabel(input, x))));
    else if (input?.options?.length) value = optLabel(input, v);
    else value = formText(String(v));
    out.push({ label, value });
  }
  return out;
}

function formText(text) {
  const t = text.trim();
  const lines = t.split('\n').filter((l) => l.trim());
  // Solo enlaces (uno por línea): cada uno corto y clicable.
  if (lines.every((l) => /^https?:\/\/\S+$/.test(l.trim()))) {
    return h('span', { class: 'fv-links' }, lines.map((u) => h('a', { href: u.trim(), target: '_blank', rel: 'noopener', title: u.trim() }, shortUrl(u.trim()))));
  }
  if (t.length <= 140 && lines.length <= 2) return t;
  return h('details', { class: 'fv-long' }, h('summary', {}, `${t.slice(0, 110).replace(/\s+/g, ' ')}…`), h('div', { class: 'fv-full' }, t));
}

function shortUrl(u) {
  try {
    const url = new URL(u);
    const pd = state.taskIdRe ? u.match(state.taskIdRe)?.[1] : null;
    if (/clickup\.com/.test(url.host)) return pd ? `ClickUp ${pd}` : `ClickUp ${url.pathname.split('/').filter(Boolean).pop()}`;
    const pr = u.match(/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/);
    if (pr) return `PR #${pr[2]} (${pr[1]})`;
    if (/figma\.com/.test(url.host)) return 'Figma';
    if (/testrail/.test(url.host)) return `TestRail ${url.search.replace(/^\?\//, '').split('&')[0]}`;
    const path = url.pathname.length > 24 ? `${url.pathname.slice(0, 22)}…` : url.pathname;
    return `${url.host.replace(/^www\./, '')}${path === '/' ? '' : path}`;
  } catch { return u; }
}

function phaseState(m, i) {
  if (i < m.phase || (i === m.phase && m.status === 'done')) return 'done';
  return i === m.phase ? 'current' : '';
}

// Sesión cortada al reiniciar QAdash: explica en qué estaba y ofrece seguir.
function resumeNotice(m, send) {
  const was = {
    running: 'mientras Claude estaba trabajando',
    starting: 'mientras arrancaba',
    'needs-input': 'mientras Claude te hacía una pregunta',
    waiting: 'cuando esperaba tu respuesta',
    'error-turn': 'tras un error en el turno',
  }[m.cutWhile] ?? '';
  const msg = m.cutWhile === 'running' || m.cutWhile === 'starting'
    ? 'La sesión se cortó porque se reinició QAdash. Continúa donde lo dejaste: revisa qué quedó a medias antes de seguir.'
    : m.cutWhile === 'needs-input'
      ? 'La sesión se cortó porque se reinició QAdash y se perdió tu última pregunta. Vuelve a hacérmela.'
      : 'La sesión se cortó porque se reinició QAdash. Sigue donde lo dejaste.';
  return h('div', { class: 'resume-note' },
    h('div', {}, h('strong', {}, 'Sesión cortada. '), `QAdash se reinició ${was}${m.cutAt ? ` (${fmtDate(m.cutAt)})` : ''}. La conversación está guardada: Claude retoma la misma sesión.`),
    h('div', { class: 'card-actions' },
      h('button', { class: 'btn primary small', type: 'button', onclick: () => send(msg) }, m.cutWhile === 'needs-input' ? 'Repetir la pregunta' : 'Continuar donde lo dejó'),
      h('span', { class: 'composer-hint' }, 'o escribe tú qué hacer en el cuadro de abajo')));
}

// Confirmación sin diálogos del navegador: segundo clic en 3 s.
function confirmInline(view, msg) {
  const now = Date.now();
  if (view.confirmAt && now - view.confirmAt < 3000) { view.confirmAt = 0; return true; }
  view.confirmAt = now;
  toast(`${msg} Pulsa otra vez para confirmar.`, 'warn');
  return false;
}

function renderDock(view) {
  const m = view.meta;
  if (!m) return;
  const cards = [];
  const live = new Set(m.pending ?? []);
  for (const [requestId, e] of view.questions) {
    if (!live.has(requestId)) continue;
    cards.push(e.type === 'question' ? questionCard(view, e) : permissionCard(view, e));
  }

  const canTalk = m.status !== 'starting';
  const input = acceptFiles(h('textarea', {
    rows: 2,
    placeholder: m.alive ? 'Responde a Claude…  (Enter envía · Shift+Enter, salto de línea · arrastra o pega capturas)' : 'Escribe para retomar la sesión…',
    'aria-label': 'Mensaje para Claude',
  }));
  const send = async (text) => {
    text = (text ?? input.value).trim();
    if (!text) return;
    input.value = '';
    try { await api(`/api/runs/${m.id}/message`, { text }); } catch (err) { toast(err.message); }
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); send(); }
  });

  const quick = m.status === 'waiting'
    ? h('div', { class: 'quick' },
      ['Sí, continúa', 'Todos', 'No, para aquí'].map((t) => h('button', { class: 'btn small', onclick: () => send(t) }, t)))
    : null;

  const resume = m.status === 'detached' && m.cutWhile ? resumeNotice(m, send) : null;

  const prev = view.dock.querySelector('.composer textarea');
  const hadFocus = prev && document.activeElement === prev;
  fill(view.dock,
    resume,
    ...cards,
    quick,
    canTalk ? h('div', { class: 'composer' }, input, attachButton(() => input), h('button', { class: 'btn primary', onclick: () => send() }, 'Enviar')) : null,
  );
  if (prev?.value) input.value = prev.value;
  if (hadFocus) input.focus();
}

function questionCard(view, e) {
  const form = h('form', { class: 'ask-card' }, h('h4', {}, 'Claude te pregunta'));
  e.questions.forEach((q, qi) => {
    const type = q.multiSelect ? 'checkbox' : 'radio';
    const other = h('input', { type: 'text', class: 'other', placeholder: 'Otra respuesta…', 'aria-label': 'Otra respuesta' });
    form.append(h('div', { class: 'q', role: 'group', 'aria-label': q.question },
      h('div', { class: 'q-head' }, q.header ? h('span', { class: 'q-chip' }, q.header) : null, h('span', { class: 'q-text' }, q.question)),
      h('div', { class: 'opts' }, q.options.map((o) => h('label', { class: 'opt' },
        h('input', { type, name: `q${qi}`, value: o.label }),
        h('div', {}, h('div', { class: 'ol' }, o.label), o.description ? h('div', { class: 'od' }, o.description) : null)))),
      other));
  });
  form.append(h('div', { class: 'card-actions' },
    h('button', { class: 'btn primary', type: 'submit' }, 'Responder'),
    h('button', { class: 'btn', type: 'button', onclick: () => respond(view, e.requestId, { dismissed: true }) }, 'Prefiero contestar por el chat')));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const answers = {};
    e.questions.forEach((q, qi) => {
      const group = form.querySelectorAll('.q')[qi];
      const picked = [...group.querySelectorAll('input:checked')].map((i) => i.value);
      const otherText = $('.other', group).value.trim();
      if (otherText) picked.push(otherText);
      answers[q.question] = picked.join(', ');
    });
    if (Object.values(answers).some((a) => !a)) return toast('Contesta todas las preguntas (o escribe en «Otra respuesta»).', 'warn');
    respond(view, e.requestId, { answers });
  });
  return form;
}

function permissionCard(view, e) {
  return h('div', { class: 'ask-card' },
    h('h4', {}, 'Claude pide permiso'),
    h('div', { class: 'q-text' }, e.title || `Usar ${prettyTool(e.toolName)}`),
    e.description ? h('div', { class: 'od' }, e.description) : null,
    e.decisionReason ? h('div', { class: 'od' }, `Motivo: ${e.decisionReason}`) : null,
    h('pre', { class: 'perm-input' }, e.input),
    h('div', { class: 'card-actions' },
      h('button', { class: 'btn primary', onclick: () => respond(view, e.requestId, { allow: true }) }, 'Permitir'),
      h('button', { class: 'btn danger', onclick: () => respond(view, e.requestId, { allow: false }) }, 'Denegar')));
}

async function respond(view, requestId, response) {
  try {
    await api(`/api/runs/${view.id}/respond`, { requestId, response });
  } catch (err) {
    toast(err.message);
  }
}

// ─── Buscador global (Cmd+K / Ctrl+K) y atajos ──────────────────────────────
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

function paletteItems() {
  const items = [
    { group: 'Ir a', label: 'Inicio', hint: '', run: () => { location.hash = '#/'; } },
    { group: 'Ir a', label: 'Skills', hint: '', run: () => { location.hash = '#/skills'; } },
    { group: 'Ir a', label: 'Ejecuciones', hint: '', run: () => { location.hash = '#/ejecuciones'; } },
    { group: 'Ir a', label: 'Informes', hint: '', run: () => { location.hash = '#/informes'; } },
    { group: 'Ir a', label: 'Tareas pendientes de QA', hint: '', run: () => { location.hash = '#/tareas'; } },
    { group: 'Ir a', label: 'Estadísticas de QA', hint: '', run: () => { location.hash = '#/estadisticas'; } },
  ];
  for (const s of byFav(state.skills.filter((x) => x.installed !== false))) {
    items.push({ group: 'Skills', label: s.manifest.generic ? `/${s.name}` : `${s.manifest.title} · /${s.name}`, hint: s.about ?? '', run: () => { location.hash = `#/skill/${s.name}`; } });
  }
  for (const p of allPresets()) {
    items.push({ group: 'Plantillas', label: p.name, hint: `/${p.skill.name}`, run: () => launchPreset(p.skill.name, p.name) });
  }
  for (const r of [...activeRuns(), ...archivedRuns()].slice(0, 150)) {
    items.push({ group: 'Ejecuciones', label: r.title, hint: `${STATUS_LABEL[r.status] ?? r.status}${r.archived ? ' · archivada' : ''} · ${fmtDate(r.updatedAt ?? r.createdAt)}`, run: () => { location.hash = `#/run/${r.id}`; } });
  }
  for (const f of allReports().slice(0, 300)) {
    items.push({ group: 'Informes', label: reportName(f), hint: `${f.skill ? `/${f.skill} · ` : ''}${fmtDate(f.mtime)}`, run: () => window.open(viewUrl(f), '_blank', 'noopener') });
  }
  return items;
}

function openPalette() {
  if ($('.palette-backdrop')) return;
  const all = paletteItems();
  let shown = [];
  let active = 0;
  const input = h('input', { type: 'search', class: 'palette-input', placeholder: 'Busca una skill, plantilla, ejecución o informe…', 'aria-label': 'Buscar en QAdash', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list' });
  const list = h('ul', { class: 'palette-list', id: 'palette-list', role: 'listbox' });
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey, true); };
  const pick = (i) => { const it = shown[i]; if (!it) return; close(); it.run(); };

  const render = () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter((it) => {
      const text = `${it.label} ${it.hint} ${it.group}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }).slice(0, words.length ? 40 : 12);
    active = Math.min(active, Math.max(shown.length - 1, 0));
    let lastGroup = null;
    fill(list, shown.length ? shown.flatMap((it, i) => {
      const head = it.group !== lastGroup ? h('li', { class: 'palette-group', role: 'presentation' }, it.group) : null;
      lastGroup = it.group;
      return [head, h('li', {
        class: `palette-item${i === active ? ' on' : ''}`, role: 'option', id: `pal-${i}`, 'aria-selected': i === active ? 'true' : 'false',
        onmousemove: () => { if (active !== i) { active = i; render(); } },
        onclick: () => pick(i),
      }, h('span', { class: 'pi-label' }, it.label), it.hint ? h('span', { class: 'pi-hint' }, it.hint) : null)];
    }) : [h('li', { class: 'palette-empty' }, 'Nada coincide.')]);
    input.setAttribute('aria-activedescendant', shown.length ? `pal-${active}` : '');
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };

  const onKey = (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); active = Math.min(active + 1, shown.length - 1); render(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); active = Math.max(active - 1, 0); render(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); pick(active); }
  };

  const backdrop = h('div', { class: 'palette-backdrop', onmousedown: (ev) => { if (ev.target === backdrop) close(); } },
    h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Buscar en QAdash' },
      input, list,
      h('div', { class: 'palette-foot' }, '↑↓ moverse · Enter abrir · Esc cerrar')));
  input.addEventListener('input', () => { active = 0; render(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  render();
  input.focus();
}

document.addEventListener('keydown', (ev) => {
  const mod = ev.metaKey || ev.ctrlKey;
  // Cmd+K: buscador global.
  if (mod && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette(); return; }
  // Cmd+Enter en el formulario de una skill: lanzarla.
  if (mod && ev.key === 'Enter') {
    const form = $('#main form.skill-form');
    if (form) { ev.preventDefault(); form.requestSubmit(); }
    return;
  }
  // Esc en el formulario (sin estar escribiendo): volver a Skills.
  if (ev.key === 'Escape' && /^#\/skill\//.test(location.hash) && !$('.palette-backdrop')) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { document.activeElement.blur(); return; }
    location.hash = '#/skills';
  }
});

$('#open-palette')?.addEventListener('click', openPalette);
$('#open-palette')?.setAttribute('title', `Buscar en QAdash (${MOD}K)`);

// ─── Router ─────────────────────────────────────────────────────────────────
function route() {
  const [, kind, id] = location.hash.match(/^#\/(skill|run)\/(.+)$/) ?? [];
  if (kind !== 'run') { state.es?.close(); state.es = null; state.runView = null; }
  if (kind === 'skill') renderSkillForm(decodeURIComponent(id));
  else if (kind === 'run') openRun(decodeURIComponent(id));
  else renderPage();
  renderSidebar();
  $('#main').scrollTop = 0;
}

(async function init() {
  try {
    const [cfg, skills] = await Promise.all([api('/api/config'), api('/api/skills')]);
    state.company = cfg.company;
    state.workdir = cfg.workdir;
    state.categories = cfg.categories;
    state.testrailUrl = cfg.testrailUrl;
    // Formato de los IDs de tarea (qa.taskId del perfil), para nombrar los enlaces al gestor de tareas.
    try { state.taskIdRe = cfg.taskId ? new RegExp(`\\b(${cfg.taskId})\\b`) : null; } catch { state.taskIdRe = null; }
    state.skills = skills;
  } catch (err) {
    toast(`No se pudo cargar: ${err.message}`);
  }
  await Promise.all([refreshRuns(), loadExternalReports()]);
  // Cada minuto vuelve a mirar las carpetas; solo repinta si ha cambiado algo.
  const extSig = () => (state.external ?? []).map((f) => `${f.id}:${f.mtime}`).join('|');
  setInterval(async () => {
    const before = extSig();
    await loadExternalReports();
    if (extSig() === before) return;
    renderSidebar();
    if (location.hash === '#/informes' || !location.hash || location.hash === '#/') renderPage();
  }, 60_000);
  window.addEventListener('hashchange', route);
  route();
  // Las tareas pendientes de QA se leen de ClickUp una vez al abrir QAdash; luego, solo con «Actualizar».
  if (state.qaPending?.configured !== false) refreshQaPending();
  if (state.qaStats?.configured !== false) refreshQaStats();
  setInterval(refreshRuns, 5000);
})();
