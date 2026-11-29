// QAdash — servidor local que lanza skills de Claude Code con el Agent SDK
// y deja contestar sus preguntas y permisos desde el navegador.
// No contiene nada específico de ninguna empresa: eso está en config/ y manifests/.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import YAML from 'yaml';
import { query } from '@anthropic-ai/claude-agent-sdk';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, 'data', 'runs');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Errores de login de Claude (sesión caducada, token inválido): se enseñan como aviso con la solución.
const AUTH_ERROR_RE = /(login reached its time limit|cannot be renewed|claude (auth )?login|OAuth token (has )?expired|invalid api key|not logged in|please run \/login|authentication_error|Failed to authenticate)/i;

// Un error que se escape no debe tumbar QAdash con ejecuciones en marcha: se registra y se sigue.
process.on('uncaughtException', (err) => console.error('[QAdash] Error inesperado (el servidor sigue):', err));
process.on('unhandledRejection', (err) => console.error('[QAdash] Promesa rechazada sin capturar (el servidor sigue):', err));

const expandHome = (p) => (typeof p === 'string' ? p.replace(/^~(?=$|[\\/])/, os.homedir()) : p);

// ─── Configuración ──────────────────────────────────────────────────────────

// Dos ficheros:
//  · Config personal (tus rutas, puerto, modelo): QA_DASH_CONFIG → config/qadash.config.local.yaml →
//    config/company.config.local.yaml (nombre antiguo) → config/qadash.config.yaml (la de ejemplo).
//  · Perfil de equipo (herramientas, reglas de QA, equipos, entornos, sprints, menú): el que diga
//    `profile:` en la config personal. Ver ../profiles/README.md.
// La config personal manda: cualquier clave suya pisa lo que salga del perfil.

const PROFILES_DIR = path.join(ROOT, '..', 'profiles');
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function deepMerge(base, over) {
  if (!isPlainObject(base) || !isPlainObject(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = deepMerge(base[k], v);
  return out;
}

function personalConfigFile() {
  if (process.env.QA_DASH_CONFIG) return process.env.QA_DASH_CONFIG;
  const dir = path.join(ROOT, 'config');
  return ['qadash.config.local.yaml', 'company.config.local.yaml', 'qadash.config.yaml']
    .map((f) => path.join(dir, f))
    .find((f) => fs.existsSync(f));
}

// `profile: mi-equipo` → ../profiles/mi-equipo/profile.yaml; una ruta (a la carpeta o al .yaml) se
// resuelve desde la carpeta de la config personal.
function resolveProfile(ref, baseDir) {
  if (!ref) return null;
  const s = expandHome(String(ref));
  const looksLikePath = /[\\/]/.test(s) || s.startsWith('.') || /\.ya?ml$/i.test(s);
  const target = looksLikePath ? path.resolve(baseDir, s) : path.join(PROFILES_DIR, s);
  const file = /\.ya?ml$/i.test(target) ? target : path.join(target, 'profile.yaml');
  return { name: looksLikePath ? path.basename(path.dirname(file)) : s, file, isPath: looksLikePath };
}

const PROFILE_KEYS = ['company', 'language', 'product', 'people', 'tools', 'qa', 'teams', 'environments', 'sprints', 'stats', 'release', 'support', 'dashboard', 'vars'];
const IMPLEMENTED_TRACKERS = ['clickup'];

// Avisos de formato del perfil: se enseñan al arrancar, no lo paran.
function checkProfile(p) {
  const w = [];
  if (!isPlainObject(p)) return ['el perfil no es un objeto YAML'];
  for (const k of Object.keys(p)) if (!PROFILE_KEYS.includes(k)) w.push(`clave desconocida «${k}» (válidas: ${PROFILE_KEYS.join(', ')})`);
  for (const [k, t] of Object.entries(p.tools ?? {})) {
    if (!isPlainObject(t)) w.push(`tools.${k} debe ser un objeto con adapter y mcp`);
    else if (t.mcp != null && typeof t.mcp !== 'string') w.push(`tools.${k}.mcp debe ser el nombre del MCP`);
  }
  const tracker = p.tools?.tracker?.adapter;
  if (tracker && !IMPLEMENTED_TRACKERS.includes(tracker)) w.push(`tools.tracker.adapter «${tracker}»: Tareas y Estadísticas de momento solo funcionan con ${IMPLEMENTED_TRACKERS.join(', ')}`);
  for (const path_ of ['qa.readyForQa.tags', 'qa.readyForQa.statuses', 'qa.finished.tags', 'qa.finished.statuses', 'stats.bugTags', 'dashboard.hiddenSkills', 'dashboard.categories', 'dashboard.reports']) {
    const v = path_.split('.').reduce((o, k) => o?.[k], p);
    if (v != null && !Array.isArray(v)) w.push(`${path_} debe ser una lista`);
  }
  if (p.qa?.taskId) { try { new RegExp(p.qa.taskId); } catch { w.push(`qa.taskId no es una regex válida: ${p.qa.taskId}`); } }
  if (p.teams != null && !Array.isArray(p.teams)) w.push('teams debe ser una lista');
  const seen = {};
  for (const [i, t] of (Array.isArray(p.teams) ? p.teams : []).entries()) {
    if (!t?.name) w.push(`teams[${i}] no tiene name`);
    for (const f of t?.folders ?? []) {
      if (seen[f] && seen[f] !== t.name) w.push(`la carpeta «${f}» está en dos equipos: ${seen[f]} y ${t.name}`);
      seen[f] = t?.name;
    }
  }
  return w;
}

// Traduce el perfil a las claves que usa el resto del servidor.
function profileToConfig(p) {
  const tools = p.tools ?? {};
  const qa = p.qa ?? {};
  const dash = p.dashboard ?? {};
  const stats = p.stats ?? {};
  const sprints = p.sprints ?? {};
  const teamMap = {};
  for (const t of Array.isArray(p.teams) ? p.teams : []) for (const f of t?.folders ?? []) teamMap[f] = t.name;
  return {
    company: p.company,
    skills: { hidden: dash.hiddenSkills ?? [], categories: dash.categories ?? [] },
    reports: { sources: dash.reports ?? [] },
    vars: {
      ...(tools.testcases?.url ? { testrailUrl: tools.testcases.url } : {}),
      ...(p.environments?.productionUrl ? { productionUrl: p.environments.productionUrl } : {}),
      ...(p.vars ?? {}),
    },
    qaPending: {
      tags: qa.readyForQa?.tags ?? [], statuses: qa.readyForQa?.statuses ?? [],
      excludeStatuses: qa.finished?.statuses, excludeTags: qa.finished?.tags ?? [],
      spaceId: tools.tracker?.spaceId ?? '', teamMap, model: dash.readModel,
    },
    qaStats: {
      sprints: stats.sprints, sprintFolder: sprints.folder ?? '', bugTags: stats.bugTags,
      qaTasksList: stats.qaTasksList ?? '', excludeTaskTags: stats.excludeTaskTags,
      pokedexOffset: sprints.label?.scheme === 'pokemon' ? sprints.label.offset ?? null : null,
    },
  };
}

function loadConfig() {
  const file = personalConfigFile();
  if (!file) {
    console.error('No encuentro la config: ejecuta npm run setup (o copia config/qadash.config.yaml a config/qadash.config.local.yaml).');
    process.exit(1);
  }
  const raw = fs.readFileSync(file, 'utf8');
  if (/^[^#\n]*\[ruta_local\]/m.test(raw)) {
    console.error(`Falta configurar las rutas: cambia [ruta_local] en ${path.relative(ROOT, file)} (mira el README).`);
    process.exit(1);
  }
  const personal = YAML.parse(raw) ?? {};
  let cfg = personal;
  const profile = resolveProfile(personal.profile, path.dirname(file));
  if (profile) {
    // Primer arranque: un perfil por nombre que aún no existe se crea a partir de la plantilla vacía.
    const template = path.join(PROFILES_DIR, 'plantilla', 'profile.yaml');
    if (!fs.existsSync(profile.file) && !profile.isPath && fs.existsSync(template)) {
      fs.mkdirSync(path.dirname(profile.file), { recursive: true });
      fs.copyFileSync(template, profile.file);
      console.log(`Perfil «${profile.name}» creado desde la plantilla vacía: rellénalo en Ajustes.`);
    }
    if (!fs.existsSync(profile.file)) {
      console.error(`No encuentro el perfil «${personal.profile}» (${profile.file}). Mira profiles/README.md.`);
      process.exit(1);
    }
    const data = YAML.parse(fs.readFileSync(profile.file, 'utf8')) ?? {};
    profile.warnings = checkProfile(data);
    profile.data = data;
    const { profile: _ref, ...rest } = personal;
    cfg = deepMerge(profileToConfig(data), rest);
  }
  cfg.profileInfo = profile ? { name: profile.name, file: profile.file, warnings: profile.warnings } : null;
  cfg.profileData = profile?.data ?? null;
  cfg.configFile = file;
  cfg.server ??= {};
  cfg.claude ??= {};
  cfg.skills ??= {};
  cfg.vars ??= {};
  cfg.server.port = Number(process.env.PORT || cfg.server.port || 4000);
  cfg.claude.executable = expandHome(cfg.claude.executable) || undefined;
  cfg.claude.workdir = expandHome(cfg.claude.workdir) || process.cwd();
  cfg.skills.dir = expandHome(cfg.skills.dir || '~/.claude/skills');
  cfg.skills.hidden ??= [];
  cfg.skills.categories ??= [];
  for (const [k, v] of Object.entries(cfg.vars)) cfg.vars[k] = expandHome(v);
  return cfg;
}
const config = loadConfig();

// Vuelve a leer config personal y perfil sin reiniciar (tras guardar desde la pantalla de Configuración).
function reloadConfig() {
  const fresh = loadConfig();
  for (const k of Object.keys(config)) delete config[k];
  Object.assign(config, fresh);
}

// ─── Configuración: el perfil de equipo desde el navegador ─────────────────

function profileForApi() {
  const info = config.profileInfo;
  if (!info) return { profile: null, configFile: config.configFile };
  const raw = fs.readFileSync(info.file, 'utf8');
  let data = null;
  let error = null;
  try { data = YAML.parse(raw) ?? {}; } catch (err) { error = err.message; }
  return {
    configFile: config.configFile,
    profile: { name: info.name, file: info.file, raw, data, error, warnings: data ? checkProfile(data) : [] },
  };
}

// Guarda el perfil: o el YAML entero (`raw`) o cambios sueltos (`set`: [{ path: [...], value } | { path, delete: true }]).
// Los cambios sueltos se aplican sobre el documento YAML, así se conservan los comentarios del resto.
function saveProfile(body) {
  const info = config.profileInfo;
  if (!info) throw httpError(400, 'Tu config personal no elige ningún perfil (`profile:`).');
  let text;
  if (typeof body?.raw === 'string') {
    const doc = YAML.parseDocument(body.raw);
    if (doc.errors.length) throw httpError(400, `El YAML no es válido: ${doc.errors[0].message}`);
    text = body.raw;
  } else if (Array.isArray(body?.set)) {
    const doc = YAML.parseDocument(fs.readFileSync(info.file, 'utf8'));
    if (doc.errors.length) throw httpError(400, `El perfil actual no es YAML válido: ${doc.errors[0].message}. Arréglalo en «Avanzado».`);
    for (const op of body.set) {
      if (!Array.isArray(op?.path) || !op.path.length || op.path.some((k) => typeof k !== 'string' && typeof k !== 'number')) {
        throw httpError(400, 'Ruta de cambio no válida.');
      }
      if (op.delete) doc.deleteIn(op.path);
      else doc.setIn(op.path, op.value);
    }
    text = String(doc);
  } else {
    throw httpError(400, 'Nada que guardar.');
  }
  const data = YAML.parse(text) ?? {};
  if (!isPlainObject(data)) throw httpError(400, 'El perfil tiene que ser un objeto YAML.');
  fs.copyFileSync(info.file, `${info.file}.bak`);
  fs.writeFileSync(info.file, text);
  reloadConfig();
  return profileForApi();
}

// Estado de los MCP de tu Claude Code (`claude mcp list`, desde la carpeta donde arranca Claude).
let mcpCache = null;
let mcpJob = null;
const mcpKey = (s) => String(s ?? '').toLowerCase().replace(/^claude\.ai\s+/, 'claude_ai_').replace(/[^a-z0-9]+/g, '_');
function readMcpList(force = false) {
  if (mcpCache && !force && Date.now() - mcpCache.at < 5 * 60_000) return Promise.resolve(mcpCache);
  if (mcpJob) return mcpJob;
  const exe = config.claude.executable || 'claude';
  mcpJob = new Promise((resolve) => {
    // En Windows `claude` es un .cmd: hay que pasar por cmd.exe.
    const [file, args] = process.platform === 'win32'
      ? ['cmd.exe', ['/d', '/s', '/c', `"${exe}" mcp list`]]
      : [exe, ['mcp', 'list']];
    execFile(file, args, {
      cwd: config.claude.workdir, timeout: 90_000, encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true,
    }, (err, stdout, stderr) => {
      const out = `${stdout ?? ''}`;
      const servers = [];
      for (const line of out.split(/\r?\n/)) {
        const m = line.match(/^(.+?):\s+(.+?)\s+-\s+(.+)$/);
        if (!m) continue;
        const statusText = m[3].trim();
        const status = /✓|connected/i.test(statusText) && !/fail|✗/i.test(statusText) ? 'ok'
          : /auth/i.test(statusText) ? 'auth' : 'error';
        servers.push({ name: m[1].trim(), key: mcpKey(m[1]), target: m[2].trim(), status, statusText });
      }
      mcpCache = {
        at: Date.now(), servers,
        error: !servers.length && err ? (stderr || err.message || '').trim().slice(0, 300) : null,
        // p. ej. «No MCP servers configured…»: lo que dijo claude cuando no hay ninguno.
        note: !servers.length && !err ? out.trim().slice(0, 300) : null,
      };
      resolve(mcpCache);
    });
  }).finally(() => { mcpJob = null; });
  return mcpJob;
}

// ─── Plantillas {{campo}} ───────────────────────────────────────────────────

function lookup(ctx, key) {
  return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), ctx);
}
function asText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  return String(v).trim();
}
function renderString(str, ctx) {
  return String(str ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => asText(lookup(ctx, k)));
}
// Una línea que referencia un campo vacío se descarta entera.
function renderPrompt(tpl, ctx) {
  const out = [];
  for (const line of String(tpl).split('\n')) {
    const keys = [...line.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
    if (keys.length && keys.some((k) => asText(lookup(ctx, k)) === '')) continue;
    out.push(
      line.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
        const v = asText(lookup(ctx, k));
        return v.includes('\n') ? '\n' + v : v;
      }),
    );
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ─── Skills y manifiestos ───────────────────────────────────────────────────

function parseFrontmatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  try {
    return YAML.parse(m[1]) ?? {};
  } catch {
    return {};
  }
}

function genericManifest(name, description) {
  return {
    skill: name,
    title: name,
    summary: description,
    generic: true,
    runTitle: `${name} · {{request}}`,
    inputs: [
      {
        id: 'request',
        label: 'Qué necesitas',
        type: 'textarea',
        rows: 6,
        required: false,
        placeholder: 'Pega aquí el contexto, enlaces, IDs… (puedes dejarlo vacío y Claude te preguntará)',
      },
    ],
    prompt: `/${name}\n{{request}}`,
    phases: [],
  };
}

function loadManifest(name, skillDir, description) {
  const candidates = [
    skillDir ? path.join(skillDir, 'dashboard.yaml') : null,
    path.join(ROOT, 'manifests', `${name}.yaml`),
  ].filter(Boolean);
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      let m;
      try {
        m = YAML.parse(fs.readFileSync(file, 'utf8')) ?? {};
      } catch (e) {
        const g = genericManifest(name, description);
        g.warnings = [`${path.relative(ROOT, file)} no es YAML válido (${e.message.split('\n')[0]}); se usa el formulario genérico.`];
        return g;
      }
      m.skill ??= name;
      m.title ??= name;
      m.summary ??= description;
      m.inputs ??= [];
      m.phases ??= [];
      m.warnings = validateManifest(m, name);
      return m;
    }
  }
  return genericManifest(name, description);
}

// Errores típicos de un manifiesto que, si no, solo se ven al usar el formulario.
const INPUT_TYPES = new Set(['text', 'url', 'textarea', 'select', 'radio', 'checkboxes']);
function validateManifest(m, name) {
  const w = [];
  const ids = new Set();
  const derived = new Set(Object.keys(m.derived ?? {}));
  for (const input of m.inputs) {
    if (!input.id) { w.push(`Hay un campo sin id (${input.label ?? '¿?'}).`); continue; }
    if (ids.has(input.id)) w.push(`El id «${input.id}» está repetido.`);
    ids.add(input.id);
    if (input.type && !INPUT_TYPES.has(input.type)) w.push(`«${input.id}»: tipo «${input.type}» desconocido.`);
    if (['select', 'radio', 'checkboxes'].includes(input.type) && !input.options?.length && !input.optionsFrom) w.push(`«${input.id}» es ${input.type} pero no tiene options.`);
    const values = (input.options ?? []).map((o) => o.value);
    if (input.default != null && input.options && ![].concat(input.default).every((d) => values.includes(d))) w.push(`«${input.id}»: el default «${input.default}» no está entre sus options.`);
  }
  const byId = Object.fromEntries(m.inputs.map((i) => [i.id, i]));
  const checkRefs = (where, obj) => {
    for (const [k, v] of Object.entries(obj ?? {})) {
      if (!byId[k]) { w.push(`${where} usa «${k}», que no es ningún campo.`); continue; }
      const opts = byId[k].options?.map((o) => o.value);
      if (opts && v !== '' && ![].concat(v).every((x) => opts.includes(x))) w.push(`${where}: «${v}» no es una opción de «${k}».`);
    }
  };
  for (const input of m.inputs) if (input.showIf) checkRefs(`showIf de «${input.id}»`, input.showIf);
  for (const [k, rule] of Object.entries(m.derived ?? {})) {
    if (ids.has(k)) w.push(`derived «${k}» tiene el mismo nombre que un campo.`);
    checkRefs(`derived «${k}»`, rule?.when);
  }
  for (const id of m.requireOneOf ?? []) if (!ids.has(id)) w.push(`requireOneOf usa «${id}», que no es ningún campo.`);
  for (const [where, tpl] of [['prompt', m.prompt], ['runTitle', m.runTitle]]) {
    for (const [, key] of String(tpl ?? '').matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) {
      if (key.startsWith('config.')) { if (lookup({ config: config.vars }, key) == null) w.push(`${where}: {{${key}}} no está en vars de la config.`); }
      else if (!ids.has(key) && !derived.has(key)) w.push(`${where}: {{${key}}} no es ningún campo ni derived.`);
    }
  }
  if (!String(m.prompt ?? '').trim()) w.push('No tiene prompt.');
  else if (!String(m.prompt).includes(`/${name}`)) w.push(`El prompt no invoca /${name}.`);
  for (const p of m.phases) {
    for (const src of p.match ?? []) {
      try { new RegExp(src, 'i'); } catch { w.push(`Fase «${p.title}»: la regex «${src}» no es válida.`); }
    }
  }
  return w;
}

// Cómo instalar una skill que tiene manifiesto pero no está en ~/.claude/skills.
// Las skills del repo están al lado del dashboard, en ../skills.
function installInfo(name) {
  const source = path.join(ROOT, '..', 'skills', name);
  const target = path.join(config.skills.dir, name);
  const has = fs.existsSync(path.join(source, 'SKILL.md'));
  const command = process.platform === 'win32' ? `mklink /J "${target}" "${source}"` : `ln -s ${shq(source)} ${shq(target)}`;
  return {
    command: has ? command : null,
    hint: config.skills.installHint ?? 'Instálala con npm run setup (o enlaza la carpeta de skills/ del repo en ~/.claude/skills).',
  };
}

function loadAbout() {
  const file = path.join(ROOT, 'manifests', '_about.yaml');
  try {
    return fs.existsSync(file) ? YAML.parse(fs.readFileSync(file, 'utf8')) ?? {} : {};
  } catch {
    return {};
  }
}

function listSkills() {
  const dir = config.skills.dir;
  const about = loadAbout();
  const skills = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const name = entry.name;
    if (config.skills.hidden.includes(name)) continue;
    const skillDir = path.join(dir, name);
    const skillFile = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    const fm = parseFrontmatter(fs.readFileSync(skillFile, 'utf8'));
    const description = String(fm.description ?? '').replace(/\s+/g, ' ').trim();
    if (/^DEPRECADA/i.test(description)) continue;
    const cat = config.skills.categories.find((c) => (c.skills ?? []).includes(name));
    const manifest = loadManifest(name, skillDir, description);
    const short = String(manifest.about || about[name] || '').replace(/\s+/g, ' ').trim();
    skills.push({ name, description, about: short || description, category: cat?.name ?? 'Otras', manifest, installed: true });
  }
  // Skills con manifiesto que esta persona no tiene instaladas: salen atenuadas con cómo instalarlas.
  for (const file of fs.readdirSync(path.join(ROOT, 'manifests'))) {
    const name = file.replace(/\.yaml$/, '');
    if (!file.endsWith('.yaml') || name.startsWith('_') || config.skills.hidden.includes(name) || skills.some((s) => s.name === name)) continue;
    const manifest = loadManifest(name, null, '');
    const cat = config.skills.categories.find((c) => (c.skills ?? []).includes(name));
    skills.push({ name, description: '', about: String(about[name] ?? manifest.title ?? '').trim(), category: cat?.name ?? 'Otras', manifest, installed: false, install: installInfo(name) });
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  return skills;
}

// Al arrancar: avisos de manifiestos y categorías, para quien mantiene QAdash.
function reportManifestProblems() {
  const skills = listSkills();
  const lines = [];
  for (const s of skills) for (const msg of s.manifest.warnings ?? []) lines.push(`  · ${s.name}: ${msg}`);
  for (const c of config.skills.categories) {
    for (const n of c.skills ?? []) {
      if (!skills.some((s) => s.name === n) && !config.skills.hidden.includes(n)) lines.push(`  · categoría «${c.name}»: «${n}» no está instalada ni tiene manifiesto.`);
    }
  }
  const missing = skills.filter((s) => !s.installed).map((s) => s.name);
  if (lines.length) console.warn(`Avisos en los manifiestos:\n${lines.join('\n')}`);
  if (missing.length) console.warn(`Skills con manifiesto que no tienes instaladas: ${missing.join(', ')} (npm run setup te las enlaza).`);
}

function getSkill(name) {
  return listSkills().find((s) => s.name === name);
}

// Resuelve opciones dinámicas (p. ej. carpetas de features) y textos con {{config.x}}.
function resolveManifestForClient(manifest) {
  const ctx = { config: config.vars };
  const inputs = manifest.inputs.map((input) => {
    const out = { ...input };
    if (out.placeholder) out.placeholder = renderString(out.placeholder, ctx);
    if (out.help) out.help = renderString(out.help, ctx);
    if (input.optionsFrom?.dir) {
      const dir = renderString(input.optionsFrom.dir, ctx);
      try {
        const dirs = fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
          .map((d) => {
            const full = path.join(dir, d.name);
            const stat = fs.statSync(full);
            let count = null;
            if (input.optionsFrom.count) {
              count = fs.readdirSync(full).filter((f) => f.endsWith(input.optionsFrom.count)).length;
            }
            return { name: d.name, mtime: stat.mtimeMs, count };
          })
          .filter((d) => d.count !== 0); // si se cuentan ficheros, fuera las carpetas vacías
        if (input.optionsFrom.sort === 'mtime') dirs.sort((a, b) => b.mtime - a.mtime);
        else dirs.sort((a, b) => a.name.localeCompare(b.name));
        out.options = dirs.map((d) => ({
          value: d.name,
          label: d.count != null ? `${d.name} · ${d.count}` : d.name,
        }));
      } catch (e) {
        out.options = [];
        out.error = `No se pudo leer ${dir}: ${e.message}`;
      }
    }
    // optionsFrom: { json: <fichero>, list: <clave con la lista>, value: <campo>, label: <campo o plantilla {{campo}}> }
    // p. ej. los perfiles de dispositivo de featuretest/personas.json, para no copiarlos en cada formulario.
    if (input.optionsFrom?.json) {
      const file = renderString(input.optionsFrom.json, ctx);
      try {
        const data = JSON.parse(fs.readFileSync(expandHome(file), 'utf8'));
        const list = input.optionsFrom.list ? data[input.optionsFrom.list] : data;
        const valueKey = input.optionsFrom.value ?? 'id';
        const labelOf = (item) => {
          const tpl = input.optionsFrom.label ?? valueKey;
          const text = tpl.includes('{{') ? tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => item[k] ?? '') : item[tpl];
          return String(text || item[valueKey]);
        };
        out.options = (Array.isArray(list) ? list : []).filter((i) => i?.[valueKey]).map((i) => ({ value: i[valueKey], label: labelOf(i) }));
        if (!out.options.length) out.error = `${file} no tiene opciones.`;
      } catch (e) {
        out.options = [];
        out.error = `No se pudo leer ${file}: ${e.message}`;
      }
    }
    return out;
  });
  return { ...manifest, inputs };
}

// derived: { clave: { when: { campo: valor }, value: "texto" } } → valores extra para el prompt.
// En `when`, "" significa «campo vacío».
function derivedValues(manifest, values) {
  const out = {};
  for (const [key, rule] of Object.entries(manifest.derived ?? {})) {
    const ok = Object.entries(rule.when ?? {}).every(([k, v]) =>
      v === '' ? asText(values[k]) === '' : Array.isArray(v) ? v.includes(values[k]) : values[k] === v,
    );
    if (ok) out[key] = renderString(rule.value, { ...values, config: config.vars });
  }
  return out;
}

function isVisible(input, values) {
  if (!input.showIf) return true;
  return Object.entries(input.showIf).every(([k, v]) =>
    Array.isArray(v) ? v.includes(values[k]) : values[k] === v,
  );
}

// ─── Ejecuciones ────────────────────────────────────────────────────────────

const DASHBOARD_APPEND = `
Estás ejecutándote desde un dashboard web local de QA, no desde la terminal.
La usuaria ve tu texto en una línea de tiempo y responde desde formularios:
- Cuando tengas que preguntar algo con opciones cerradas, usa la herramienta AskUserQuestion: el dashboard la muestra como un formulario con botones.
- Para preguntas abiertas (un ID, una URL, un texto), escribe la pregunta y termina tu turno: la usuaria te responderá por el chat del dashboard.
- Al empezar cada fase de la skill, escribe su nombre tal cual aparece en la skill (p. ej. "FASE 2 — …") para que el indicador de progreso avance.
`.trim();

function makeInbox() {
  const items = [];
  let wake = null;
  let closed = false;
  return {
    push(msg) {
      items.push(msg);
      wake?.();
      wake = null;
    },
    close() {
      closed = true;
      wake?.();
      wake = null;
    },
    async *[Symbol.asyncIterator]() {
      while (true) {
        while (items.length) yield items.shift();
        if (closed) return;
        await new Promise((r) => (wake = r));
      }
    },
  };
}

const userMessage = (text) => ({
  type: 'user',
  message: { role: 'user', content: text },
  parent_tool_use_id: null,
});

const runs = new Map(); // id → Run

// ¿El último mensaje de Claude espera respuesta? Se mira el final (sin código ni URLs):
// una pregunta o una petición directa. «Si quieres algo más, dímelo» no cuenta como pregunta.
function asksUser(text) {
  const clean = String(text)
    .replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  const tail = clean.trim().split(/\n\s*\n/).slice(-2).join('\n');
  const lines = tail.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.some((l) => /\?\s*[*_)»"]*\s*$/.test(l) || /^¿/.test(l))
    || /\b(dime (cu[aá]l|qu[eé]|si)|confirma(me)?|elige|ind[ií]came|necesito que|esperando tu)\b/i.test(tail);
}

class Run {
  constructor(meta, events = []) {
    this.meta = meta;
    this.events = events;
    this.clients = new Set();
    this.pending = new Map(); // requestId → { resolve, kind }
    this.query = null;
    this.inbox = null;
    this.saveTimer = null;
    this.phaseRegexes = (meta.phases ?? []).map((p) =>
      (p.match ?? []).map((src) => {
        try {
          return new RegExp(src, 'i');
        } catch {
          return null;
        }
      }).filter(Boolean),
    );
  }

  get alive() {
    return Boolean(this.query);
  }

  publicMeta() {
    const existing = (this.meta.artifacts ?? []).filter((f) => fs.existsSync(f));
    return {
      ...this.meta,
      alive: this.alive,
      pending: [...this.pending.keys()],
      // artifacts: solo HTML (se pueden publicar). files: todo lo que se puede abrir en QAdash.
      artifacts: existing.filter((f) => /\.html$/i.test(f)),
      files: existing.map((f) => ({ path: f, id: fileId(f), kind: path.extname(f).slice(1).toLowerCase(), mtime: fs.statSync(f).mtimeMs, results: parseQaAutoResults(f) })),
    };
  }

  // Lo que Claude crea en TestRail o ClickUp, sacado de las respuestas de las herramientas.
  trackCreated(name, input, text) {
    const created = (this.meta.created ??= { cases: [], sections: [], runs: [], tasks: [] });
    const obj = parseToolJson(text);
    const add = (list, item, key = (x) => String(x)) => {
      if (item == null || item === '' || list.some((x) => key(x) === key(item))) return false;
      list.push(item);
      return true;
    };
    let changed = false;
    if (/^mcp__testrail__addCase$/.test(name) && obj?.id) {
      changed = add(created.cases, Number(obj.id)) || changed;
      if (obj.section_id) changed = add(created.sections, { id: Number(obj.section_id), suite: obj.suite_id ?? null }, (s) => String(s.id)) || changed;
    } else if (/^mcp__testrail__addSection$/.test(name) && obj?.id) {
      changed = add(created.sections, { id: Number(obj.id), suite: obj.suite_id ?? null }, (s) => String(s.id));
    } else if (/^mcp__testrail__(addRun|addPlan)$/.test(name) && obj?.id) {
      changed = add(created.runs, { id: Number(obj.id), plan: name.endsWith('addPlan'), url: obj.url ?? null }, (r) => `${r.plan}${r.id}`);
    } else if (/^mcp__testrail__addResults?ForCases?$/.test(name)) {
      const runId = input?.runId ?? input?.run_id;
      if (runId) changed = add(created.runs, { id: Number(runId), plan: false, url: null }, (r) => `${r.plan}${r.id}`);
    } else if (/^mcp__clickup__clickup_create_task$/.test(name)) {
      const url = obj?.url ?? String(text).match(/https:\/\/app\.clickup\.com\/t\/[\w/-]+/)?.[0];
      if (url) changed = add(created.tasks, { url, name: obj?.name ?? input?.name ?? 'Tarea' }, (t) => t.url);
    }
    if (changed) {
      this.broadcast({ type: 'state', meta: this.publicMeta() });
      this.scheduleSave();
    }
  }

  // Busca rutas a HTML locales (informes / artefactos) en lo que escribe o usa Claude;
  // con docs=true también .md y .feature (solo cuando Claude los escribe con Write/Edit).
  collectArtifacts(text, docs = false) {
    const found = findOutputPaths(text, docs);
    if (!found.length) return;
    const list = (this.meta.artifacts ??= []);
    let changed = false;
    for (const f of found) if (!list.includes(f)) { list.push(f); changed = true; }
    if (changed) {
      this.broadcast({ type: 'state', meta: this.publicMeta() });
      this.scheduleSave();
    }
  }

  emit(event) {
    const e = { ts: Date.now(), ...event };
    this.events.push(e);
    this.broadcast(e);
    this.scheduleSave();
  }

  broadcast(e) {
    const line = `data: ${JSON.stringify(e)}\n\n`;
    for (const res of this.clients) res.write(line);
  }

  setStatus(status) {
    this.meta.status = status;
    this.meta.updatedAt = Date.now();
    this.broadcast({ type: 'state', meta: this.publicMeta() });
    this.scheduleSave();
  }

  detectPhase(text) {
    for (let i = this.phaseRegexes.length - 1; i > (this.meta.phase ?? -1); i--) {
      if (this.phaseRegexes[i].some((re) => re.test(text))) {
        this.meta.phase = i;
        this.broadcast({ type: 'state', meta: this.publicMeta() });
        return;
      }
    }
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
  }

  // Un fallo al guardar (permisos de macOS, disco lleno…) no debe tumbar el servidor: se avisa y se
  // reintenta en el siguiente guardado. La ejecución sigue viva en memoria mientras tanto.
  save() {
    const file = path.join(DATA_DIR, `${this.meta.id}.json`);
    try {
      fs.writeFileSync(file, JSON.stringify({ meta: this.meta, events: this.events }));
      if (this.saveError) {
        this.saveError = null;
        this.broadcast({ type: 'save-ok' });
      }
    } catch (err) {
      const text = `No se pudo guardar la ejecución en ${file}: ${err.code || err.message}. Sigue en marcha, pero si reinicias QAdash se perderá lo último.`;
      if (this.saveError !== text) {
        console.error(`[QAdash] ${text}`);
        this.broadcast({ type: 'save-error', text, ts: Date.now() });
      }
      this.saveError = text;
    }
  }

  // Coste de las revisiones (agente qa-revisor): el SDK da el coste por turno, no por subagente, así que
  // se reparte el coste de la ejecución en proporción a los tokens ponderados por precio relativo
  // (entrada 1, salida 5, escritura de caché 1,25, lectura de caché 0,1). Es una estimación.
  trackUsage(msg) {
    const u = msg.message?.usage;
    for (const block of msg.message?.content ?? []) {
      if (block.type === 'tool_use' && /^(Agent|Task)$/.test(block.name) && block.input?.subagent_type === 'qa-revisor') {
        (this.revisorCalls ??= new Set()).add(block.id);
      }
    }
    if (!u) return;
    const w = (u.input_tokens ?? 0) + 5 * (u.output_tokens ?? 0) + 1.25 * (u.cache_creation_input_tokens ?? 0) + 0.1 * (u.cache_read_input_tokens ?? 0);
    const t = (this.meta.tokens ??= { weighted: 0, revisor: 0, revisorCalls: 0 });
    t.weighted += w;
    if (msg.parent_tool_use_id && this.revisorCalls?.has(msg.parent_tool_use_id)) t.revisor += w;
    t.revisorCalls = this.revisorCalls?.size ?? 0;
  }

  // Login de Claude caducado o inválido: se avisa con un mensaje claro en vez del error crudo.
  checkAuth(text) {
    if (!text || this.authWarned || !AUTH_ERROR_RE.test(text)) return;
    this.authWarned = true;
    this.emit({ type: 'auth-error', text: truncate(text, 300) });
  }

  ask(kind, payload) {
    const requestId = crypto.randomUUID();
    return new Promise((resolve) => {
      this.pending.set(requestId, { resolve, kind });
      this.emit({ type: kind, requestId, ...payload });
      this.setStatus('needs-input');
    });
  }

  respond(requestId, response) {
    const p = this.pending.get(requestId);
    if (!p) return false;
    this.pending.delete(requestId);
    this.emit({ type: `${p.kind}-answered`, requestId, response });
    p.resolve(response);
    if (!this.pending.size) this.setStatus('running');
    return true;
  }

  async canUseTool(toolName, input, opts) {
    const onAbort = () => {
      for (const [id, p] of this.pending) {
        this.pending.delete(id);
        p.resolve({ aborted: true });
      }
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    if (toolName === 'AskUserQuestion') {
      const res = await this.ask('question', { questions: input.questions ?? [] });
      if (res.aborted || res.dismissed) {
        return { behavior: 'deny', message: 'La usuaria ha cerrado la pregunta sin contestar. Pregunta por el chat si lo necesitas.' };
      }
      return { behavior: 'allow', updatedInput: { ...input, answers: res.answers ?? {} } };
    }

    const res = await this.ask('permission', {
      toolName,
      title: opts.title,
      displayName: opts.displayName,
      description: opts.description,
      decisionReason: opts.decisionReason,
      input: truncate(JSON.stringify(input, null, 2), 4000),
    });
    if (res.aborted) return { behavior: 'deny', message: 'Cancelado.' };
    if (res.allow) return { behavior: 'allow', updatedInput: input };
    return {
      behavior: 'deny',
      message: res.message || 'La usuaria lo ha denegado desde el dashboard. Busca otra forma o pregúntale.',
    };
  }

  start(firstMessage) {
    delete this.meta.cutWhile;
    delete this.meta.cutAt;
    this.inbox = makeInbox();
    this.inbox.push(userMessage(firstMessage));
    const options = {
      cwd: config.claude.workdir,
      settingSources: ['user', 'project', 'local'],
      permissionMode: config.claude.permissionMode || 'auto',
      systemPrompt: { type: 'preset', preset: 'claude_code', append: DASHBOARD_APPEND },
      canUseTool: (name, input, opts) => this.canUseTool(name, input, opts),
      env: { ...process.env, MCP_TIMEOUT: process.env.MCP_TIMEOUT || '60000' },
      stderr: (data) => {
        if (/error/i.test(data)) this.emit({ type: 'stderr', text: truncate(data, 2000) });
        this.checkAuth(data);
      },
    };
    if (config.claude.executable) options.pathToClaudeCodeExecutable = config.claude.executable;
    if (config.claude.model) options.model = config.claude.model;
    if (this.meta.sessionId) options.resume = this.meta.sessionId;
    else options.title = this.meta.title;

    const q = query({ prompt: this.inbox, options });
    this.query = q;
    this.setStatus('running');
    this.authWarned = false;
    this.consume(q).catch((err) => {
      if (this.query !== q) return;
      this.emit({ type: 'error', text: err?.message || String(err) });
      this.checkAuth(err?.message || String(err));
      this.finish('error');
    });
  }

  async consume(q) {
    for await (const msg of q) this.handle(msg);
    if (this.query === q) this.finish(this.meta.status === 'stopped' ? 'stopped' : 'done');
  }

  finish(status) {
    this.query = null;
    this.inbox = null;
    for (const [id, p] of this.pending) {
      this.pending.delete(id);
      p.resolve({ aborted: true });
    }
    this.setStatus(status);
  }

  handle(msg) {
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init') {
          // El SDK repite init en cada turno: solo se muestra la primera vez de cada arranque.
          if (this.initShownFor === this.query) break;
          this.initShownFor = this.query;
          this.meta.sessionId = msg.session_id;
          const hasSkill = (msg.slash_commands ?? msg.skills ?? []).some((s) => (s.name ?? s) === this.meta.skill);
          if (!hasSkill && (msg.slash_commands || msg.skills)) {
            this.emit({ type: 'error', text: `Claude no ve la skill /${this.meta.skill} en esta sesión.` });
          }
          const failed = (msg.mcp_servers ?? []).filter((s) => s.status === 'failed');
          this.emit({
            type: 'init',
            model: msg.model,
            permissionMode: msg.permissionMode,
            mcp: (msg.mcp_servers ?? []).map((s) => ({ name: s.name, status: s.status })),
            failedMcp: failed.map((s) => s.name),
          });
        }
        break;
      case 'assistant': {
        const sub = Boolean(msg.parent_tool_use_id);
        this.trackUsage(msg);
        for (const block of msg.message?.content ?? []) {
          if (block.type === 'text' && block.text.trim()) {
            if (!sub) this.lastText = block.text;
            this.emit({ type: 'text', text: block.text, sub });
            if (!sub && block.text.length < 600) this.checkAuth(block.text);
            this.detectPhase(block.text);
            this.collectArtifacts(block.text);
          } else if (block.type === 'tool_use') {
            this.emit({ type: 'tool', id: block.id, name: block.name, summary: summarizeTool(block.name, block.input), sub });
            this.detectPhase(`${block.name} ${truncate(JSON.stringify(block.input ?? {}), 600)}`);
            this.collectArtifacts(block.input?.file_path ?? block.input?.command ?? '', /^(Write|Edit|MultiEdit)$/.test(block.name));
            (this.toolCalls ??= new Map()).set(block.id, { name: block.name, input: block.input });
          }
        }
        break;
      }
      case 'user': {
        const content = msg.message?.content;
        if (!Array.isArray(content)) break;
        for (const block of content) {
          if (block.type !== 'tool_result') continue;
          this.collectArtifacts(truncate(toolResultText(block.content), 4000));
          const call = this.toolCalls?.get(block.tool_use_id);
          if (call && !block.is_error) {
            this.toolCalls.delete(block.tool_use_id);
            try { this.trackCreated(call.name, call.input, toolResultText(block.content)); } catch { /* respuesta inesperada */ }
          }
          this.emit({
            type: 'tool_result',
            id: block.tool_use_id,
            isError: Boolean(block.is_error),
            preview: truncate(toolResultText(block.content), 1500),
          });
        }
        break;
      }
      case 'result':
        this.meta.cost = (this.meta.cost ?? 0) + (msg.total_cost_usd ?? 0);
        this.emit({
          type: 'turn_end',
          subtype: msg.subtype,
          isError: Boolean(msg.is_error),
          durationMs: msg.duration_ms,
          costUsd: msg.total_cost_usd,
        });
        if (msg.is_error) this.checkAuth(typeof msg.result === 'string' ? msg.result : (msg.errors ?? []).join(' '));
        if (this.meta.status === 'stopped') break;
        // Al acabar el turno sin error y sin nada pendiente: si Claude no le pide nada a la usuaria,
        // se cierra la sesión y queda «terminada» (un mensaje nuevo la retoma). finishOnTurnEnd en el
        // manifiesto lo fuerza: true = termina siempre, false = siempre queda en «Te toca».
        const fin = this.meta.finishOnTurnEnd;
        const lastText = msg.result || this.lastText || '';
        this.lastText = '';
        if (!msg.is_error && !this.pending.size && (fin === true || (fin !== false && !asksUser(lastText)))) {
          const q = this.query;
          this.inbox?.close();
          this.finish('done'); // query = null antes de cerrar: consume() ya no la marca como error
          q?.close();
          break;
        }
        this.setStatus(msg.is_error ? 'error-turn' : 'waiting');
        break;
      default:
        break;
    }
  }

  sendMessage(text) {
    this.emit({ type: 'user', text });
    if (!this.alive) this.start(text); // retoma la sesión (tras reiniciar el servidor o tras terminar)
    else {
      this.inbox.push(userMessage(text));
      this.setStatus('running');
    }
  }

  async interrupt() {
    if (this.query) await this.query.interrupt().catch(() => {});
  }

  stop() {
    this.meta.status = 'stopped';
    this.inbox?.close();
    this.query?.close();
    this.finish('stopped');
  }
}

// Rutas absolutas (o con ~) a ficheros .html (o .md/.feature con docs), sin plantillas ni dependencias.
function findOutputPaths(text, docs = false) {
  const out = new Set();
  const re = docs
    ? /(?<![\w:/.~-])(?:~|\/)[^\s`'"()<>\[\]{}|;*]*\.(?:html|md|feature)\b/g
    : /(?<![\w:/.~-])(?:~|\/)[^\s`'"()<>\[\]{}|;*]*\.html\b/g;
  for (const m of String(text).matchAll(re)) {
    const f = path.resolve(expandHome(m[0]));
    if (/\/(\.claude|node_modules|templates)\//.test(f)) continue;
    out.add(f);
  }
  return [...out];
}

const fileId = (f) => crypto.createHash('sha1').update(f).digest('hex').slice(0, 12);

// ─── Resultados de qa-auto (Pass / Fail / Retest…) leídos de sus informes ───
// REPORT-QA-AUTO-*.html trae tarjetas con clases fijas (st-pass, st-fail…); los report.md de
// execution-logs son texto libre y se intenta con patrones («43 ✅ 25 ❌», «12/12 checks OK»).
const resultsCache = new Map(); // ruta → { mtime, results }

function isQaAutoReport(file) {
  return /REPORT-QA-AUTO[^/]*\.html$/i.test(file) || /\/execution-logs\/[^/]+\/report\.md$/i.test(file);
}

function readHead(file, bytes = 400_000) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}

function featureKey(title) {
  return String(title ?? '').toLowerCase()
    .replace(/report-qa-auto[-\s]*/g, '').replace(/\bqa-auto\b\s*[—-]?\s*/g, '')
    .replace(/[-\s·(]*(\d{1,2}[-/]\d{1,2}([-/]\d{2,4})?|\d{4}-\d{2}-\d{2})\)?\s*$/g, '')
    .replace(/[^a-z0-9áéíóúñü]+/g, '-').replace(/^-+|-+$/g, '');
}

// report.md de qa-auto: se prueban, en orden, los formatos que han ido saliendo.
const MD_KEYS = {
  pass: /^(?:✅\s*)?pass(?:ed)?$|^ok$/i,
  fail: /^(?:❌\s*)?fail(?:ed)?$/i,
  retest: /^(?:🔁\s*)?(?:retest|blocked|bloqueados?)$/i,
  skip: /^(?:⏭️?\s*)?(?:skip(?:ped)?|saltad[oa]s?|untested)$/i,
  total: /^total$/i,
};
const MD_EMOJI = { pass: '✅', fail: '❌', retest: '🔁', skip: '⏭' };

function mdResultCounts(text) {
  const out = { pass: null, warn: 0, fail: null, retest: null, skip: null, total: null };
  const keyOf = (label) => Object.keys(MD_KEYS).find((k) => MD_KEYS[k].test(label.trim()));
  const done = () => out.pass != null && out.fail != null;
  const clean = () => ({ pass: out.pass ?? 0, warn: 0, fail: out.fail ?? 0, retest: out.retest ?? 0, skip: out.skip ?? 0, total: out.total });
  const lines = text.split('\n');
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

  // 1) Tabla resumen: | Total | Pass | Fail | Retest | + fila de números.
  for (let i = 0; i < lines.length - 2; i++) {
    if (!/^\s*\|/.test(lines[i]) || !/\bpass\b/i.test(lines[i]) || !/\bfail\b/i.test(lines[i])) continue;
    const head = cells(lines[i]);
    let j = i + 1;
    if (/^\s*\|?\s*:?-{2,}/.test(lines[j])) j++;
    const vals = cells(lines[j] ?? '');
    if (!vals.length || !vals.every((v) => /^\d+$/.test(v))) continue;
    head.forEach((h, k) => { const key = keyOf(h); if (key) out[key] = Number(vals[k]); });
    if (done()) return clean();
  }
  // 2) Filas etiqueta | número: | ✅ Pass | 48 |
  for (const l of lines) {
    const c = cells(l);
    if (c.length === 2 && /^\d+$/.test(c[1])) { const key = keyOf(c[0]); if (key && out[key] == null) out[key] = Number(c[1]); }
  }
  if (done()) return clean();
  // 3) Emoji seguido de número: ✅ 42 · ❌ 42 · 🔁 9
  for (const [k, e] of Object.entries(MD_EMOJI)) {
    const m = text.match(new RegExp(`${e}\\uFE0F?\\s*(\\d+)\\b`));
    if (m && out[k] == null) out[k] = Number(m[1]);
  }
  if (done()) return clean();
  // 4) Palabra seguida de número: «Passed 122 · Failed 47 · Sin ejecutar 41»
  const word = {
    pass: /\bpass(?:ed)?\s+(\d+)/i, fail: /\bfail(?:ed)?\s+(\d+)/i,
    retest: /\b(?:retest|bloquead[oa]s?|blocked)\s+(\d+)/i, skip: /\b(?:sin ejecutar|untested|skipped|saltad[oa]s?)\s+(\d+)/i,
  };
  for (const [k, re] of Object.entries(word)) { const m = text.match(re); if (m && out[k] == null) out[k] = Number(m[1]); }
  if (done()) return clean();
  // 5) N/M checks OK
  const checks = text.match(/(\d+)\s*\/\s*(\d+)\s*(?:checks?|casos|escenarios)?\s*OK/i);
  if (checks) return { pass: Number(checks[1]), warn: 0, fail: Number(checks[2]) - Number(checks[1]), retest: 0, skip: 0, total: Number(checks[2]) };
  // 6) Contar las filas de la tabla de casos: | … | PASS | …
  const rows = { pass: /\|\s*PASS\s*\|/g, fail: /\|\s*FAIL\s*\|/g, retest: /\|\s*(?:RETEST|BLOCKED)\s*\|/g, skip: /\|\s*(?:SKIP(?:PED)?|UNTESTED)\s*\|/g };
  const counted = Object.fromEntries(Object.entries(rows).map(([k, re]) => [k, (text.match(re) ?? []).length]));
  if (counted.pass + counted.fail + counted.retest) return { ...counted, warn: 0, total: null };
  return null;
}

function parseQaAutoResults(file) {
  if (!isQaAutoReport(file)) return null;
  let mtime;
  try { mtime = fs.statSync(file).mtimeMs; } catch { return null; }
  const hit = resultsCache.get(file);
  if (hit && hit.mtime === mtime) return hit.results;
  let results = null;
  try {
    const text = readHead(file);
    const num = (re) => { const m = text.match(re); return m ? Number(m[1]) : null; };
    if (file.endsWith('.html')) {
      const card = (cls) => num(new RegExp(`stat-card[^"]*\\b${cls}\\b[^"]*"[^>]*>\\s*<div class="n">\\s*(\\d+)`));
      const pass = card('st-pass');
      if (pass != null) {
        const title = (text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? path.basename(file, '.html')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^REPORT-QA-AUTO\s*[—·:-]?\s*/i, '').trim();
        results = {
          pass, warn: card('st-warn') ?? 0, fail: card('st-fail') ?? 0, retest: card('st-retest') ?? 0, skip: card('st-skip') ?? 0,
          total: card('hl-teal'),
          title, feature: featureKey(path.basename(file, '.html')),
          runId: num(/runs\/view\/(\d+)/) ?? num(/\bR(\d{4,6})\b/),
        };
      }
    } else {
      const counts = mdResultCounts(text);
      if (counts) {
        const head = text.match(/^#\s+(.+)$/m)?.[1] ?? path.basename(path.dirname(file));
        const title = head.replace(/^qa-auto\s*[—-]\s*/i, '').trim();
        results = { ...counts, title, feature: featureKey(title), runId: num(/runs\/view\/(\d+)/) ?? num(/\bR(\d{4,6})\b/) };
      }
    }
    if (results && results.total == null) results.total = results.pass + results.warn + results.fail + results.retest + results.skip;
  } catch { results = null; }
  resultsCache.set(file, { mtime, results });
  return results;
}

// ─── Informes de carpetas externas (lo que se hizo desde la terminal) ───────
// config.reports.sources: [{ label, skill, dir, match?, features? }]. Se escanean como mucho
// cada 30 s; con features: true cada subcarpeta con .feature cuenta como un informe.
let externalCache = { at: 0, list: [], byId: new Map() };

function scanExternalReports(force = false) {
  if (!force && Date.now() - externalCache.at < 30_000) return externalCache;
  const list = [];
  for (const src of config.reports?.sources ?? []) {
    const dir = expandHome(renderString(src.dir, { config: config.vars }));
    if (!dir || !fs.existsSync(dir)) continue;
    let re;
    try { re = new RegExp(src.match ?? '(^|/)report\\.md$|\\.html$', 'i'); } catch { continue; }
    const base = { source: src.label ?? path.basename(dir), skill: src.skill ?? null };
    if (src.features) {
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!d.isDirectory() || d.name.startsWith('.')) continue;
        const full = path.join(dir, d.name);
        const n = fs.readdirSync(full).filter((f) => f.endsWith('.feature')).length;
        if (n) list.push({ ...base, path: full, kind: 'features', count: n, mtime: fs.statSync(full).mtimeMs });
      }
      continue;
    }
    const walk = (d, depth) => {
      if (depth > 3 || list.length > 3000) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full, depth + 1);
        else if (re.test(full)) list.push({ ...base, path: full, kind: path.extname(full).slice(1).toLowerCase(), mtime: fs.statSync(full).mtimeMs });
      }
    };
    try { walk(dir, 0); } catch { /* carpeta sin permisos: se ignora */ }
  }
  for (const f of list) {
    f.id = fileId(f.path);
    if (f.kind !== 'features') f.results = parseQaAutoResults(f.path);
  }
  externalCache = { at: Date.now(), list, byId: new Map(list.map((f) => [f.id, f])) };
  return externalCache;
}

// Carpeta de informes de una skill según reports.sources (p. ej. qa-exploratorio → dogfood-reports).
function reportsDirOf(skill) {
  const src = (config.reports?.sources ?? []).find((s) => s.skill === skill && !s.features);
  return src ? expandHome(renderString(src.dir, { config: config.vars })) : null;
}
const featuresRoot = () => expandHome(config.vars?.featuresDir ?? '');
const safeJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const subdirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => path.join(dir, d.name)); } catch { return []; } };

// «Por revisar»: lo que las skills dejan explícitamente para la usuaria.
//  - qa-auto: Retest que la revisión de Pass no pudo confirmar o que piden un dispositivo real.
//  - qa-exploratorio: hallazgos «pendiente» (con el dato que falta).
//  - qa-drift: casos obsoletos y posibles bugs (el código no cumple lo decidido).
function scanReview() {
  const items = [];
  const logs = path.join(featuresRoot(), 'execution-logs');
  const runs = subdirs(logs).map((d) => ({ d, m: fs.statSync(d).mtimeMs })).sort((a, b) => b.m - a.m).slice(0, 60);
  for (const { d, m } of runs) {
    const rep = safeJson(path.join(d, 'report.json'));
    for (const s of rep?.scenarios ?? []) {
      const st = String(s.status ?? '').toLowerCase();
      const why = s.detail || s.verification?.reason || '';
      if (st !== 'retest' || !/pendiente de revisi[oó]n qa|dispositivo real/i.test(why)) continue;
      items.push({
        kind: 'qa-auto', title: s.scenario, feature: rep.feature ?? path.basename(d), reason: why,
        testId: s.testrail?.testId ?? null, caseId: s.testrail?.caseId ?? null, runId: rep.testrailRun?.runId ?? null,
        where: d, mtime: m,
      });
    }
  }
  const explo = reportsDirOf('qa-exploratorio');
  if (explo) {
    for (const d of subdirs(explo)) {
      const f = safeJson(path.join(d, 'findings.json'));
      if (!f) continue;
      const m = fs.statSync(d).mtimeMs;
      for (const x of f.findings ?? []) {
        if (x.verdict !== 'pendiente') continue;
        items.push({ kind: 'exploratorio', title: `${x.id}: ${x.title}`, feature: f.feature ?? path.basename(d), reason: x.missingFact ?? '', where: d, mtime: m });
      }
    }
  }
  for (const feat of subdirs(featuresRoot())) {
    for (const d of subdirs(feat).filter((x) => /(^|\/)drift-[^/]+$/.test(x))) {
      let md;
      try { md = fs.readFileSync(path.join(d, 'DRIFT.md'), 'utf8'); } catch { continue; }
      const m = fs.statSync(d).mtimeMs;
      let section = null;
      for (const line of md.split('\n')) {
        const hd = line.match(/^##\s+(.*)/);
        if (hd) { section = /obsolet/i.test(hd[1]) ? 'drift-obsoleto' : /posibles bugs/i.test(hd[1]) ? 'drift-bug' : null; continue; }
        const li = section && line.match(/^\s*-\s+(.*)/);
        if (!li) continue;
        const [title, ...rest] = li[1].split(' — ');
        items.push({ kind: section, title: title.trim(), feature: path.basename(feat), reason: rest.join(' — ').trim(), caseId: (title.match(/C(\d{5,})/) ?? [])[1] ?? null, where: d, mtime: m });
      }
    }
  }
  return items.sort((a, b) => b.mtime - a.mtime);
}

// «Cobertura»: registros acumulativos de qa-exploratorio (<informes>/_cobertura/<feature>.json).
function scanCoverage() {
  const explo = reportsDirOf('qa-exploratorio');
  if (!explo) return [];
  const dir = path.join(explo, '_cobertura');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return []; }
  return files.map((f) => {
    const led = safeJson(path.join(dir, f));
    if (!led) return null;
    const units = (led.units ?? []).map((u) => ({ id: u.id, what: u.what, status: u.status, notes: u.notes ?? '', findings: u.findings?.length ?? 0, pending: u.pending?.length ?? 0 }));
    const count = (s) => units.filter((u) => u.status === s).length;
    const dates = (led.runs ?? []).map((r) => r.date).filter(Boolean).sort();
    return {
      feature: led.feature ?? f.slice(0, -5), slug: led.slug ?? f.slice(0, -5), file: path.join(dir, f),
      runs: (led.runs ?? []).length, lastDate: dates.at(-1) ?? null,
      counts: { cubierto: count('cubierto'), parcial: count('parcial'), 'sin probar': count('sin probar') },
      units,
    };
  }).filter(Boolean).sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)));
}

// «Evaluaciones»: las pruebas de las propias skills (ver qa-auto/evals y ~/.claude/evals).
const EVALS = {
  revisor: { title: 'Revisor de Pass (qa-revisor)', dir: path.join(os.homedir(), '.claude', 'skills', 'qa-auto', 'evals', 'revisor'), cases: 'cases.json', list: 'cases', needsClaude: true },
  activacion: { title: 'Activación de skills', dir: path.join(os.homedir(), '.claude', 'evals', 'activacion'), cases: 'frases.json', list: 'frases', needsClaude: true },
  check_run: { title: 'Validador check_run.py', dir: path.join(os.homedir(), '.claude', 'skills', 'qa-auto', 'evals', 'check_run'), cases: 'cases.json', list: null, needsClaude: false },
};
const readJsonl = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

function scanEvals() {
  return Object.entries(EVALS).map(([id, e]) => {
    const cases = safeJson(path.join(e.dir, e.cases));
    const n = Array.isArray(cases) ? cases.length : (cases?.[e.list] ?? []).length;
    const history = readJsonl(path.join(e.dir, 'history.jsonl')).map((h, i) => ({ i, ...h }));
    return { id, title: e.title, dir: e.dir, exists: fs.existsSync(e.dir), cases: n, needsClaude: e.needsClaude, history };
  });
}

// check_run no necesita a Claude: se ejecuta aquí y se guarda en su history.jsonl.
function runCheckRunEval() {
  const e = EVALS.check_run;
  const script = path.join(e.dir, 'run.sh');
  if (!fs.existsSync(script)) throw httpError(404, 'No encuentro qa-auto/evals/check_run/run.sh');
  let out = '';
  let code = 0;
  try { out = execFileSync('/bin/bash', [script], { encoding: 'utf8', timeout: 60_000 }); } catch (err) { out = `${err.stdout ?? ''}${err.stderr ?? ''}`; code = err.status ?? 1; }
  const lines = out.split('\n').filter((l) => /^[✓✗]/.test(l));
  const ok = lines.filter((l) => l.startsWith('✓')).length;
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ');
  const entry = { run: `${local} desde QAdash`, ok, total: lines.length, fails: lines.filter((l) => l.startsWith('✗')).map((l) => l.slice(2).split(' ')[0]) };
  fs.appendFileSync(path.join(e.dir, 'history.jsonl'), `${JSON.stringify(entry)}\n`);
  return { ...entry, code, output: truncate(out, 4000) };
}

// «Pendiente de QA»: tareas de ClickUp con la etiqueta de QA o en la columna de QA, por equipo.
// QAdash no tiene token de ClickUp: lanza un Claude corto (solo herramientas de lectura de ClickUp)
// y coge las respuestas de las herramientas tal cual, sin que el modelo las resuma.
const QA_PENDING_FILE = path.join(ROOT, 'data', 'qa-pending.json');
const QA_PENDING_TOOLS = ['mcp__clickup__clickup_filter_tasks', 'mcp__clickup__clickup_get_workspace_hierarchy'];
let qaPendingJob = null;

function qaPendingConfig() {
  const c = config.qaPending ?? {};
  const low = (a) => (a ?? []).map((x) => String(x).toLowerCase());
  return {
    tags: c.tags ?? [], statuses: c.statuses ?? [], spaceId: c.spaceId ? String(c.spaceId) : '',
    excludeStatuses: low(c.excludeStatuses ?? ['done', 'closed']), excludeTags: low(c.excludeTags),
    teamsFile: expandHome(c.teamsFile), teamMap: c.teamMap ?? {}, model: c.model,
  };
}

// | `Carpeta` (comentario) | Equipo | … → { carpeta: equipo }
function readTeamMap(file) {
  const map = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\|\s*`([^`]+)`[^|]*\|\s*([^|]+?)\s*\|/);
      if (m) map[m[1].trim()] = m[2].trim();
    }
  } catch { /* sin tabla: se usa el nombre de la carpeta */ }
  return map;
}

function readQaPending() {
  return { ...(safeJson(QA_PENDING_FILE) ?? { teams: [], total: 0 }), running: Boolean(qaPendingJob), configured: Boolean(qaPendingConfig().tags.length || qaPendingConfig().statuses.length) };
}

async function refreshQaPending() {
  if (qaPendingJob) return qaPendingJob;
  qaPendingJob = fetchQaPending()
    .then((data) => { fs.writeFileSync(QA_PENDING_FILE, JSON.stringify(data, null, 2)); return data; })
    .catch((err) => {
      const prev = safeJson(QA_PENDING_FILE) ?? { teams: [], total: 0 };
      fs.writeFileSync(QA_PENDING_FILE, JSON.stringify({ ...prev, error: err?.message || String(err), errorAt: Date.now() }, null, 2));
      throw err;
    })
    .finally(() => { qaPendingJob = null; });
  return qaPendingJob;
}

// Claude corto que solo puede usar las herramientas de ClickUp indicadas; devuelve las respuestas
// de las herramientas tal cual (JSON), sin pasar por el modelo.
async function runClickupAgent(prompt, tools, model) {
  const calls = new Map();
  const results = [];
  const options = {
    cwd: config.claude.workdir,
    settingSources: ['user'],
    permissionMode: 'default',
    allowedTools: tools,
    canUseTool: async (name, input) => (tools.includes(name)
      ? { behavior: 'allow', updatedInput: input }
      : { behavior: 'deny', message: 'Solo puedes usar las herramientas de ClickUp indicadas.' }),
    maxTurns: 40,
    env: { ...process.env, MCP_TIMEOUT: process.env.MCP_TIMEOUT || '60000' },
  };
  if (config.claude.executable) options.pathToClaudeCodeExecutable = config.claude.executable;
  if (model) options.model = model;
  let cost = 0;
  let failure = null;
  for await (const msg of query({ prompt, options })) {
    if (msg.type === 'assistant') {
      for (const b of msg.message?.content ?? []) if (b.type === 'tool_use') calls.set(b.id, { name: b.name, input: b.input });
    } else if (msg.type === 'user' && Array.isArray(msg.message?.content)) {
      for (const b of msg.message.content) {
        if (b.type !== 'tool_result') continue;
        const call = calls.get(b.tool_use_id);
        if (!call) continue;
        if (b.is_error) { failure = toolResultText(b.content); continue; }
        try { results.push({ ...call, data: JSON.parse(toolResultText(b.content)) }); } catch { failure = `Respuesta de ${call.name} que no es JSON.`; }
      }
    } else if (msg.type === 'result') {
      cost += msg.total_cost_usd ?? 0;
      if (msg.is_error && !results.length) failure ??= msg.result || msg.subtype;
    }
  }
  return { results, cost, failure };
}

// lista → carpeta de primer nivel del Space, a partir de get_workspace_hierarchy
function foldersOfLists(results) {
  const folderOfList = {};
  const walk = (node, folder) => {
    for (const ch of node?.children ?? []) {
      if (ch.type === 'folder') walk(ch, folder ?? ch.name);
      else if (ch.type === 'list') folderOfList[ch.id] = folder ?? null;
      else walk(ch, folder);
    }
  };
  for (const r of results.filter((x) => x.name.endsWith('get_workspace_hierarchy'))) walk(r.data?.hierarchy?.root, null);
  return folderOfList;
}

// Carpeta del gestor → equipo: la tabla teams del perfil o, si no hay, la de teamsFile.
function teamResolver(folderOfList, teamsFile, profileMap = {}) {
  const teamMap = Object.keys(profileMap).length ? profileMap : readTeamMap(teamsFile);
  return (list) => {
    const folder = folderOfList[list?.id];
    if (folder) return teamMap[folder] ?? folder.replace(/^Equipo[\s-]+/i, '').trim();
    return list?.name ?? 'Sin equipo';
  };
}

async function fetchQaPending() {
  const c = qaPendingConfig();
  const fields = '["custom_id","status","tags","list","assignees","date_updated","priority"]';
  const steps = [];
  if (c.tags.length) steps.push(`mcp__clickup__clickup_filter_tasks con tags=${JSON.stringify(c.tags)}, include_closed=false, fields=${fields}`);
  if (c.statuses.length) steps.push(`mcp__clickup__clickup_filter_tasks con statuses=${JSON.stringify(c.statuses)}, include_closed=false, fields=${fields}`);
  if (c.spaceId) steps.push(`mcp__clickup__clickup_get_workspace_hierarchy con space_ids=["${c.spaceId}"] y max_depth="2"`);
  if (!steps.length) throw new Error('Falta qaPending.tags o qaPending.statuses en la configuración.');
  const prompt = [
    'Haz exactamente estas llamadas, sin nada más y sin leer ficheros ni skills:',
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    'Si una respuesta de filter_tasks trae has_more=true, repite esa misma llamada con page=next_page hasta que sea false.',
    'Cuando acabes responde solo «hecho». No resumas los resultados.',
  ].join('\n');

  const { results, cost, failure } = await runClickupAgent(prompt, QA_PENDING_TOOLS, c.model);
  const taskResults = results.filter((r) => r.name.endsWith('filter_tasks'));
  if (!taskResults.length) throw new Error(failure ? `ClickUp: ${truncate(String(failure), 300)}` : 'Claude no llegó a consultar ClickUp.');

  const folderOfList = foldersOfLists(results);
  const teamOf = teamResolver(folderOfList, c.teamsFile, c.teamMap);

  const wantedStatuses = c.statuses.map((x) => x.toLowerCase());
  const tasks = new Map();
  for (const r of taskResults) {
    for (const t of r.data?.tasks ?? []) {
      const status = String(t.status ?? '').toLowerCase();
      const tags = (t.tags ?? []).map((x) => x.name);
      const lowTags = tags.map((x) => x.toLowerCase());
      if (c.excludeStatuses.includes(status)) continue;
      if (lowTags.some((x) => c.excludeTags.includes(x))) continue;
      const prev = tasks.get(t.id);
      const why = new Set(prev?.why ?? []);
      if (wantedStatuses.includes(status)) why.add('status');
      const hit = tags.filter((x) => c.tags.map((y) => y.toLowerCase()).includes(x.toLowerCase()));
      if (hit.length) why.add('tag');
      tasks.set(t.id, {
        id: t.id, customId: t.custom_id ?? null, name: t.name, url: t.url, status: t.status, tags,
        list: t.list?.name ?? '', team: teamOf(t.list), priority: t.priority?.priority ?? t.priority ?? null,
        assignees: (t.assignees ?? []).map((a) => a.username).filter(Boolean),
        updated: Number(t.date_updated) || null, why: [...why], matchedTags: [...new Set([...(prev?.matchedTags ?? []), ...hit])],
      });
    }
  }
  const byTeam = new Map();
  for (const t of tasks.values()) {
    if (!byTeam.has(t.team)) byTeam.set(t.team, []);
    byTeam.get(t.team).push(t);
  }
  const ready = (t) => (t.why.includes('status') ? 0 : 1);
  const teams = [...byTeam.entries()].map(([team, list]) => ({
    team,
    ready: list.filter((t) => t.why.includes('status')).length,
    tasks: list.sort((a, b) => ready(a) - ready(b) || (b.updated ?? 0) - (a.updated ?? 0)),
  })).sort((a, b) => b.ready - a.ready || b.tasks.length - a.tasks.length || a.team.localeCompare(b.team));
  return { fetchedAt: Date.now(), cost, tags: c.tags, statuses: c.statuses, total: tasks.size, teams };
}

// «Estadísticas»: por sprint (listas de la carpeta de sprints de ClickUp), bugs creados con la
// etiqueta qa y qa-production, y tareas de QA cerradas. El MCP de ClickUp no filtra por fecha de
// creación: como los custom_id (p. ej. TASK-123) van en orden de creación, se busca el primero de cada inicio de sprint
// y los bugs se reparten por su número.
const QA_STATS_FILE = path.join(ROOT, 'data', 'qa-stats.json');
const QA_STATS_TOOLS = ['mcp__clickup__clickup_filter_tasks', 'mcp__clickup__clickup_get_workspace_hierarchy', 'mcp__clickup__clickup_search'];
const POKEMON = ['Hitmonlee', 'Hitmonchan', 'Lickitung', 'Koffing', 'Weezing', 'Rhyhorn', 'Rhydon', 'Chansey', 'Tangela', 'Kangaskhan',
  'Horsea', 'Seadra', 'Goldeen', 'Seaking', 'Staryu', 'Starmie', 'Mr. Mime', 'Scyther', 'Jynx', 'Electabuzz', 'Magmar', 'Pinsir', 'Tauros',
  'Magikarp', 'Gyarados', 'Lapras', 'Ditto', 'Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Porygon', 'Omanyte', 'Omastar', 'Kabuto',
  'Kabutops', 'Aerodactyl', 'Snorlax', 'Articuno', 'Zapdos', 'Moltres', 'Dratini', 'Dragonair', 'Dragonite', 'Mewtwo', 'Mew']; // nº 106–151
let qaStatsJob = null;

function qaStatsConfig() {
  const c = config.qaStats ?? {};
  return {
    sprints: Number(c.sprints ?? 6), sprintFolder: c.sprintFolder ?? '', bugTags: c.bugTags ?? ['qa', 'qa-production'],
    qaTasksList: c.qaTasksList ? String(c.qaTasksList) : '', excludeTaskTags: (c.excludeTaskTags ?? ['qa', 'bug']).map((x) => String(x).toLowerCase()),
    pokedexOffset: c.pokedexOffset == null ? null : Number(c.pokedexOffset),
    spaceId: String(c.spaceId ?? config.qaPending?.spaceId ?? ''), teamsFile: expandHome(c.teamsFile ?? config.qaPending?.teamsFile), teamMap: c.teamMap ?? config.qaPending?.teamMap ?? {},
    model: c.model ?? config.qaPending?.model,
  };
}

function readQaStats() {
  const c = qaStatsConfig();
  return { ...(safeJson(QA_STATS_FILE) ?? { sprints: [] }), running: Boolean(qaStatsJob), configured: Boolean(c.sprintFolder && c.spaceId) };
}

async function refreshQaStats() {
  if (qaStatsJob) return qaStatsJob;
  qaStatsJob = fetchQaStats()
    .then((data) => { fs.writeFileSync(QA_STATS_FILE, JSON.stringify(data, null, 2)); return data; })
    .catch((err) => {
      const prev = safeJson(QA_STATS_FILE) ?? { sprints: [] };
      fs.writeFileSync(QA_STATS_FILE, JSON.stringify({ ...prev, error: err?.message || String(err), errorAt: Date.now() }, null, 2));
      throw err;
    })
    .finally(() => { qaStatsJob = null; });
  return qaStatsJob;
}

const pdNum = (id) => Number(String(id ?? '').match(/(\d+)$/)?.[1] ?? NaN);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fail = (r, what) => { if (!r.results.length) throw new Error(r.failure ? `ClickUp: ${truncate(String(r.failure), 300)}` : `Claude no llegó a ${what}.`); };

async function fetchQaStats() {
  const c = qaStatsConfig();
  if (!c.sprintFolder || !c.spaceId) throw new Error('Falta qaStats.sprintFolder o el spaceId en la configuración.');
  let cost = 0;

  // 1) Estructura: sprints (nombre con fechas) y carpeta de cada lista (equipo).
  const r1 = await runClickupAgent([
    'Haz exactamente esta llamada, sin nada más y sin leer ficheros ni skills:',
    `1. mcp__clickup__clickup_get_workspace_hierarchy con space_ids=["${c.spaceId}"] y max_depth="2"`,
    'Cuando acabes responde solo «hecho».',
  ].join('\n'), QA_STATS_TOOLS, c.model);
  cost += r1.cost; fail(r1, 'leer la estructura de ClickUp');
  const folderOfList = foldersOfLists(r1.results);
  const teamOf = teamResolver(folderOfList, c.teamsFile, c.teamMap);
  const sprintLists = [];
  const findFolder = (node) => {
    for (const ch of node?.children ?? []) {
      if (ch.type === 'folder' && ch.name.trim() === c.sprintFolder.trim()) return ch;
      const f = findFolder(ch); if (f) return f;
    }
    return null;
  };
  const folder = findFolder(r1.results[0]?.data?.hierarchy?.root);
  if (!folder) throw new Error(`No encuentro la carpeta «${c.sprintFolder}» en ClickUp.`);
  const parseD = (t) => { const [d, m, y] = t.split('/').map(Number); return new Date(y < 100 ? 2000 + y : y, m - 1, d); };
  for (const l of folder.children ?? []) {
    const m = l.name.match(/Sprint\s+(\d+)\s*\((\d{1,2}\/\d{1,2}\/\d{2,4})\s*[-–]\s*(\d{1,2}\/\d{1,2}\/\d{2,4})\)/i);
    if (m) sprintLists.push({ n: Number(m[1]), name: l.name, start: parseD(m[2]), end: parseD(m[3]) });
  }
  const today = new Date();
  const sprints = sprintLists.filter((x) => x.start <= today).sort((a, b) => a.n - b.n).slice(-c.sprints);
  if (!sprints.length) throw new Error('No hay sprints con fechas en la carpeta de sprints.');

  // 2) Primer PD de cada inicio de sprint + tareas de QA cerradas en cada sprint.
  const steps = sprints.map((sp) => `mcp__clickup__clickup_search con filters={"asset_types":["task"],"created_date_from":"${ymd(sp.start)} 00:00","created_date_to":"${ymd(sp.start)} 11:00","location":{"projects":["${c.spaceId}"]}} y count=20. Si no trae ningún resultado, repítela con "created_date_to":"${ymd(sp.start)} 23:59".`);
  if (c.qaTasksList) {
    for (const sp of sprints) {
      steps.push(`mcp__clickup__clickup_filter_tasks con list_ids=["${c.qaTasksList}"], date_closed_from="${ymd(sp.start)}", date_closed_to="${ymd(sp.end)}", include_closed=true, subtasks=false, fields=["custom_id","status","tags","date_closed"]`);
    }
  }
  const r2 = await runClickupAgent([
    'Haz exactamente estas llamadas, sin nada más y sin leer ficheros ni skills:',
    ...steps.map((x, i) => `${i + 1}. ${x}`),
    'Si una respuesta de filter_tasks trae has_more=true, repite esa misma llamada con page=next_page hasta que sea false.',
    'Cuando acabes responde solo «hecho». No resumas los resultados.',
  ].join('\n'), QA_STATS_TOOLS, c.model);
  cost += r2.cost; fail(r2, 'buscar los inicios de sprint');
  for (const sp of sprints) {
    const day = ymd(sp.start);
    const nums = r2.results.filter((r) => r.name.endsWith('clickup_search') && String(r.input?.filters?.created_date_from ?? '').startsWith(day))
      .flatMap((r) => (r.data?.results ?? []).map((x) => pdNum(x.custom_id))).filter(Number.isFinite);
    // El mínimo, descartando PD sueltos muy antiguos (tareas movidas o duplicadas que conservan su número).
    const sorted = nums.sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const near = sorted.filter((x) => med - x <= 400);
    sp.firstPd = near.length ? near[0] : null;
  }
  // Un inicio sin PD (día sin tareas) se deja como el siguiente conocido.
  for (let i = sprints.length - 1; i >= 0; i--) if (sprints[i].firstPd == null) sprints[i].firstPd = sprints[i + 1]?.firstPd ?? null;
  const minPd = sprints[0].firstPd;
  if (!minPd) throw new Error('No he podido situar la primera tarea de cada sprint (¿están bien la carpeta de sprints y la lista de QA en Ajustes?).');

  const qaDone = [];
  for (const r of r2.results.filter((x) => x.name.endsWith('filter_tasks'))) {
    const from = r.input?.date_closed_from;
    const si = sprints.findIndex((sp) => ymd(sp.start) === from);
    for (const t of r.data?.tasks ?? []) {
      const tags = (t.tags ?? []).map((x) => x.name.toLowerCase());
      if (tags.some((x) => c.excludeTaskTags.includes(x))) continue;
      if (qaDone.some((q) => q.id === t.id)) continue;
      const team = (String(t.name).match(/^QA(?:\s+Manual)?\s*:\s*(.+?)\s+[-–]\s+/i)?.[1]?.trim() ?? 'Otras').replace(/\s+&\s+/g, ' y ');
      qaDone.push({ id: t.id, customId: t.custom_id, name: t.name, url: t.url, team, sprint: si });
    }
  }

  // 3) Bugs con las etiquetas, de los más nuevos hacia atrás hasta pasar el primer PD del periodo.
  const fields = '["custom_id","status","tags","list","date_closed"]';
  const r3 = await runClickupAgent([
    'Haz exactamente estas llamadas, sin nada más y sin leer ficheros ni skills:',
    ...c.bugTags.map((t, i) => `${i + 1}. mcp__clickup__clickup_filter_tasks con tags=["${t}"], include_closed=true, order_by="created", fields=${fields}`),
    `Pagina cada una (page=next_page) mientras has_more sea true Y la última tarea de la página tenga un custom_id cuyo número sea mayor o igual que ${minPd}. En cuanto la última tarea de una página tenga un número menor que ${minPd}, para esa etiqueta.`,
    'Cuando acabes responde solo «hecho». No resumas los resultados.',
  ].join('\n'), QA_STATS_TOOLS, c.model);
  cost += r3.cost; fail(r3, 'leer los bugs');
  const prodTag = c.bugTags.find((t) => /prod/i.test(t)) ?? c.bugTags.at(-1);
  const bugs = new Map();
  for (const r of r3.results.filter((x) => x.name.endsWith('filter_tasks'))) {
    for (const t of r.data?.tasks ?? []) {
      const n = pdNum(t.custom_id);
      if (!Number.isFinite(n) || n < minPd || bugs.has(t.id)) continue;
      let si = -1;
      for (let i = 0; i < sprints.length; i++) if (sprints[i].firstPd != null && n >= sprints[i].firstPd) si = i;
      const tags = (t.tags ?? []).map((x) => x.name.toLowerCase());
      const status = String(t.status ?? '').toLowerCase();
      bugs.set(t.id, {
        id: t.id, customId: t.custom_id, name: t.name, url: t.url, status: t.status,
        kind: tags.includes(prodTag) ? prodTag : c.bugTags.find((x) => tags.includes(x)) ?? c.bugTags[0],
        open: !['done', 'closed'].includes(status), team: teamOf(t.list), sprint: si,
      });
    }
  }

  const out = sprints.map((sp, i) => {
    const b = [...bugs.values()].filter((x) => x.sprint === i);
    const d = qaDone.filter((x) => x.sprint === i);
    const pokedex = c.pokedexOffset != null ? sp.n + c.pokedexOffset : null;
    return {
      n: sp.n, name: sp.name, start: ymd(sp.start), end: ymd(sp.end), current: sp.end >= today,
      pokemon: pokedex >= 106 && pokedex <= 151 ? POKEMON[pokedex - 106] : null, firstPd: sp.firstPd,
      counts: Object.fromEntries([...c.bugTags.map((t) => [t, b.filter((x) => x.kind === t).length]), ['qaDone', d.length]]),
      open: Object.fromEntries(c.bugTags.map((t) => [t, b.filter((x) => x.kind === t && x.open).length])),
    };
  });
  return { fetchedAt: Date.now(), cost, bugTags: c.bugTags, sprints: out, bugs: [...bugs.values()], qaDone };
}

// Las respuestas de los MCP suelen ser JSON, a veces con texto alrededor.
function parseToolJson(text) {
  const s = String(text ?? '');
  for (const start of [s.indexOf('{'), s.indexOf('[')].filter((i) => i >= 0).sort((a, b) => a - b)) {
    try {
      const v = JSON.parse(s.slice(start, Math.max(s.lastIndexOf('}'), s.lastIndexOf(']')) + 1));
      return Array.isArray(v) ? v[0] : v?.case ?? v?.run ?? v?.section ?? v?.task ?? v;
    } catch { /* sigue */ }
  }
  const id = s.match(/"id"\s*:\s*(\d+)/)?.[1];
  return id ? { id } : null;
}

// Abrir en QAdash lo que generó Claude. Se sirve la carpeta del fichero para que
// funcionen sus capturas relativas, nunca nada fuera de ella.
const MIME = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain', '.md': 'text/plain', '.feature': 'text/plain', '.log': 'text/plain',
};

function serveRunFile(req, res, run, id, rest) {
  const file = (run.meta.artifacts ?? []).find((f) => fileId(f) === id);
  if (!file || !fs.existsSync(file)) throw httpError(404, 'Fichero no encontrado');
  return serveFile(req, res, file, rest);
}

const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Página de solo lectura con todos los .feature de una carpeta.
function serveFeatureFolder(res, dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.feature')).sort();
  const body = files.map((f) => `<h2>${escHtml(f)}</h2><pre class="feature">${escHtml(fs.readFileSync(path.join(dir, f), 'utf8'))}</pre>`).join('\n');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
  res.end(`<!doctype html><html lang="es" data-theme="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(path.basename(dir))}</title>
<link rel="stylesheet" href="/style.css"><link rel="icon" href="/logo.svg"></head>
<body class="doc-view"><main class="doc"><div class="doc-path">${escHtml(dir)} · ${files.length} .feature</div>
<article id="doc"><h1>${escHtml(path.basename(dir))}</h1>${body}</article></main>
<script>try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('theme')) || 'dark'; } catch {}</script>
</body></html>`);
}

function serveFile(req, res, file, rest) {
  if (fs.statSync(file).isDirectory()) return serveFeatureFolder(res, file);
  const dir = path.dirname(file);
  const target = path.resolve(dir, decodeURIComponent(rest || path.basename(file)));
  if (target !== file && !target.startsWith(dir + path.sep)) throw httpError(403, 'Fuera de la carpeta del informe');
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw httpError(404, 'Fichero no encontrado');
  const ext = path.extname(target).toLowerCase();
  const raw = new URL(req.url, 'http://x').searchParams.has('raw');

  // .md y .feature se enseñan maquetados.
  if (target === file && (ext === '.md' || ext === '.feature') && !raw) {
    const body = fs.readFileSync(target, 'utf8');
    const title = path.basename(target);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    return res.end(`<!doctype html><html lang="es" data-theme="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title.replace(/</g, '&lt;')}</title>
<link rel="stylesheet" href="/style.css"><link rel="icon" href="/logo.svg">
<script src="/vendor/marked.js"></script><script src="/vendor/purify.js"></script></head>
<body class="doc-view"><main class="doc"><div class="doc-path">${target.replace(/</g, '&lt;')}</div><article id="doc"></article></main>
<script>
  try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('theme')) || 'dark'; } catch {}
  const src = ${JSON.stringify(body).replace(/</g, '\\u003c')};
  const el = document.getElementById('doc');
  ${ext === '.md'
    ? `el.innerHTML = DOMPurify.sanitize(marked.parse(src, { gfm: true }));`
    : `const pre = document.createElement('pre'); pre.className = 'feature'; pre.textContent = src; el.append(pre);`}
</script></body></html>`);
  }

  const headers = { 'content-type': `${MIME[ext] ?? 'application/octet-stream'}${/^text|json|svg/.test(MIME[ext] ?? '') ? '; charset=utf-8' : ''}`, 'cache-control': 'no-cache' };
  // El HTML generado va en un origen aislado: no puede llamar a la API de QAdash.
  if (ext === '.html' || ext === '.htm' || ext === '.svg') headers['content-security-policy'] = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals';
  res.writeHead(200, headers);
  fs.createReadStream(target).pipe(res);
}

const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;

// Abre una sesión interactiva de Claude en la terminal para publicar el HTML como
// artefacto: la herramienta Artifact solo existe en la CLI interactiva, no en el SDK.
function openPublishTerminal(run, file) {
  const dir = path.join(ROOT, 'data', 'publish');
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, `${run.meta.id}-${Date.now()}.command`);
  const prompt = renderString(config.publish?.prompt ?? 'publica {{file}} con qa-artefact', { file, title: run.meta.title, skill: run.meta.skill });
  fs.writeFileSync(script, [
    '#!/bin/zsh -l',
    `cd ${shq(config.claude.workdir)}`,
    `exec ${shq(config.claude.executable || 'claude')} ${shq(prompt)}`,
    '',
  ].join('\n'), { mode: 0o755 });
  const app = config.publish?.terminal || 'Terminal';
  return new Promise((resolve, reject) =>
    execFile('open', ['-a', app, script], (err) => (err ? reject(httpError(500, `No se pudo abrir ${app}: ${err.message}`)) : resolve())));
}

function truncate(s, n) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n) + ' …' : s;
}

function toolResultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((c) => (c.type === 'text' ? c.text : c.type === 'image' ? '[imagen]' : `[${c.type}]`))
    .join('\n');
}

function summarizeTool(name, input = {}) {
  if (name === 'Bash') return input.description || input.command;
  if (name === 'Skill') return input.skill;
  if (['Read', 'Write', 'Edit'].includes(name)) return input.file_path;
  if (name === 'Artifact') return input.file_path || input.action || input.url;
  if (name === 'TodoWrite') return `${(input.todos ?? []).length} tareas`;
  const firstString = Object.values(input).find((v) => typeof v === 'string');
  return truncate(firstString ?? '', 140);
}

// Al arrancar, recupera el historial del disco.
for (const file of fs.readdirSync(DATA_DIR)) {
  if (!file.endsWith('.json')) continue;
  try {
    const { meta, events } = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
    // Al reiniciar QAdash las sesiones vivas se cortan: se guarda en qué estaban para ofrecer retomarlas.
    if (['running', 'starting', 'waiting', 'needs-input', 'error-turn'].includes(meta.status)) {
      meta.cutWhile = meta.status;
      meta.cutAt = meta.updatedAt;
      meta.status = 'detached';
    }
    // Ejecuciones anteriores a la detección de HTML: se buscan en su historial.
    meta.artifacts ??= [...new Set(events.flatMap((e) =>
      e.type === 'text' ? findOutputPaths(e.text) : e.type === 'tool_result' ? findOutputPaths(e.preview) : []))];
    runs.set(meta.id, new Run(meta, events));
  } catch {
    /* fichero corrupto: se ignora */
  }
}

function createRun(skillName, rawValues) {
  const skill = getSkill(skillName);
  if (!skill) throw httpError(404, `No existe la skill ${skillName}`);
  if (!skill.installed) throw httpError(409, `No tienes instalada la skill ${skillName}. ${skill.install?.hint ?? ''}`.trim());
  const manifest = skill.manifest;

  const values = {};
  const missing = [];
  for (const input of manifest.inputs) {
    if (!isVisible(input, rawValues)) continue;
    const v = rawValues[input.id];
    values[input.id] = v;
    if (input.required && asText(v) === '') missing.push(input.label || input.id);
  }
  if (missing.length) throw httpError(400, `Faltan campos: ${missing.join(', ')}`);
  if (manifest.requireOneOf?.length && manifest.requireOneOf.every((id) => asText(values[id]) === '')) {
    const labels = manifest.requireOneOf.map((id) => manifest.inputs.find((i) => i.id === id)?.label || id);
    throw httpError(400, `Rellena al menos uno de: ${labels.join(', ')}`);
  }

  const ctx = { ...values, ...derivedValues(manifest, values), config: config.vars };
  const prompt = renderPrompt(manifest.prompt, ctx);
  const title = renderString(manifest.runTitle || skillName, ctx).replace(/(\s·\s*)+(?=\s·)/g, '').replace(/^\s*·\s*|\s*·\s*$/g, '').slice(0, 140);

  const id = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-' + crypto.randomBytes(3).toString('hex');
  const run = new Run({
    id,
    skill: skillName,
    title,
    values,
    prompt,
    phases: manifest.phases.map((p) => ({ title: p.title, match: p.match })),
    finishOnTurnEnd: manifest.finishOnTurnEnd === true || undefined,
    phase: -1,
    status: 'starting',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    cost: 0,
  });
  runs.set(id, run);
  run.emit({ type: 'user', text: prompt, initial: true });
  run.start(prompt);
  return run;
}

// ─── HTTP ───────────────────────────────────────────────────────────────────

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw httpError(413, 'Cuerpo demasiado grande');
  }
  return body ? JSON.parse(body) : {};
}

// Ficheros que se arrastran o pegan en QAdash (capturas, PDF…). Claude los lee por su ruta.
const UPLOAD_DIR = path.join(ROOT, 'data', 'uploads');
const MAX_UPLOAD = 30 * 1024 * 1024;

async function saveUpload(req) {
  const original = decodeURIComponent(String(req.headers['x-filename'] ?? 'fichero'));
  const ext = path.extname(original).toLowerCase().replace(/[^.\w]/g, '').slice(0, 10);
  const base = path.basename(original, path.extname(original)).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'fichero';
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_UPLOAD) throw httpError(413, 'Fichero demasiado grande (máx. 30 MB)');
    chunks.push(chunk);
  }
  if (!size) throw httpError(400, 'Fichero vacío');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(UPLOAD_DIR, `${stamp}-${crypto.randomBytes(2).toString('hex')}-${base}${ext}`);
  fs.writeFileSync(file, Buffer.concat(chunks));
  return file;
}

// Las capturas adjuntadas se borran pasados uploads.keepDays días (30 por defecto; 0 = nunca).
function cleanOldUploads() {
  const days = Number(config.uploads?.keepDays ?? 30);
  if (!days || !fs.existsSync(UPLOAD_DIR)) return 0;
  const limit = Date.now() - days * 24 * 3600 * 1000;
  let n = 0;
  for (const f of fs.readdirSync(UPLOAD_DIR)) {
    const full = path.join(UPLOAD_DIR, f);
    try {
      const st = fs.statSync(full);
      if (st.isFile() && st.mtimeMs < limit) { fs.unlinkSync(full); n++; }
    } catch { /* se ignora */ }
  }
  return n;
}

const STATIC = {
  '/': ['public/index.html', 'text/html'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/style.css': ['public/style.css', 'text/css'],
  '/logo.svg': ['public/logo.svg', 'image/svg+xml'],
  '/vendor/marked.js': ['node_modules/marked/lib/marked.umd.js', 'text/javascript'],
  '/vendor/purify.js': ['node_modules/dompurify/dist/purify.min.js', 'text/javascript'],
};

const ALLOWED_HOSTS = new Set([`127.0.0.1:${config.server.port}`, `localhost:${config.server.port}`]);

const server = http.createServer(async (req, res) => {
  try {
    // Solo local: bloquea DNS rebinding y peticiones de otras webs.
    if (!ALLOWED_HOSTS.has(req.headers.host)) throw httpError(403, 'Host no permitido');
    if (req.method === 'POST' && req.headers['x-qa-dash'] !== '1') throw httpError(403, 'Falta cabecera');

    const url = new URL(req.url, `http://${req.headers.host}`);
    const parts = url.pathname.split('/').filter(Boolean);

    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-cache' });
      return fs.createReadStream(path.join(ROOT, file)).pipe(res);
    }

    // Versión de la interfaz: cambia cuando se edita algo de public/, y el navegador se recarga solo.
    if (req.method === 'GET' && url.pathname === '/api/version') {
      const v = ['index.html', 'app.js', 'style.css'].map((f) => fs.statSync(path.join(ROOT, 'public', f)).mtimeMs).join('-');
      return sendJson(res, 200, { v });
    }

    if (req.method === 'GET' && url.pathname === '/api/profile') {
      return sendJson(res, 200, profileForApi());
    }
    if (req.method === 'POST' && url.pathname === '/api/profile') {
      return sendJson(res, 200, saveProfile(await readJson(req)));
    }
    if (req.method === 'GET' && url.pathname === '/api/mcp') {
      return sendJson(res, 200, await readMcpList(url.searchParams.get('refresh') === '1'));
    }

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return sendJson(res, 200, {
        company: config.company,
        profile: config.profileInfo?.name ?? null,
        workdir: config.claude.workdir,
        categories: [...config.skills.categories.map((c) => ({ name: c.name, collapsed: Boolean(c.collapsed) })), { name: 'Otras', collapsed: true }],
        testrailUrl: config.vars.testrailUrl ?? null,
        taskId: config.profileData?.qa?.taskId ?? null,
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/skills') {
      return sendJson(
        res,
        200,
        listSkills().map((s) => ({ name: s.name, description: s.description, about: s.about, category: s.category, installed: s.installed, install: s.install, manifest: resolveManifestForClient(s.manifest) })),
      );
    }

    if (url.pathname === '/api/uploads' && req.method === 'POST') {
      return sendJson(res, 201, { path: await saveUpload(req) });
    }

    if (url.pathname === '/api/runs' && req.method === 'GET') {
      const list = [...runs.values()].map((r) => r.publicMeta()).sort((a, b) => b.createdAt - a.createdAt);
      return sendJson(res, 200, list);
    }

    if (url.pathname === '/api/runs' && req.method === 'POST') {
      const { skill, values } = await readJson(req);
      const run = createRun(skill, values ?? {});
      return sendJson(res, 201, run.publicMeta());
    }

    if (req.method === 'GET' && url.pathname === '/api/review') {
      return sendJson(res, 200, scanReview());
    }
    if (req.method === 'GET' && url.pathname === '/api/coverage') {
      return sendJson(res, 200, scanCoverage());
    }
    if (req.method === 'GET' && url.pathname === '/api/evals') {
      return sendJson(res, 200, scanEvals());
    }
    if (req.method === 'POST' && url.pathname === '/api/evals/check-run') {
      return sendJson(res, 200, runCheckRunEval());
    }
    if (req.method === 'GET' && url.pathname === '/api/qa-stats') {
      return sendJson(res, 200, readQaStats());
    }
    if (req.method === 'POST' && url.pathname === '/api/qa-stats/refresh') {
      try { await refreshQaStats(); } catch { /* el error queda en el fichero */ }
      return sendJson(res, 200, readQaStats());
    }
    if (req.method === 'GET' && url.pathname === '/api/qa-pending') {
      return sendJson(res, 200, readQaPending());
    }
    if (req.method === 'POST' && url.pathname === '/api/qa-pending/refresh') {
      try { await refreshQaPending(); } catch { /* el error queda en el fichero */ }
      return sendJson(res, 200, readQaPending());
    }
    if (req.method === 'GET' && url.pathname === '/api/reports/external') {
      return sendJson(res, 200, scanExternalReports(url.searchParams.has('refresh')).list);
    }
    if (req.method === 'POST' && url.pathname === '/api/reports/publish') {
      const { id } = await readJson(req);
      const f = scanExternalReports().byId.get(String(id ?? ''));
      if (!f || f.kind !== 'html' || !fs.existsSync(f.path)) throw httpError(404, 'Informe no encontrado');
      await openPublishTerminal({ meta: { id: `ext-${f.id}`, title: path.basename(f.path), skill: f.skill ?? '' } }, f.path);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && parts[0] === 'view' && parts[1] === 'ext' && parts[2]) {
      const f = scanExternalReports().byId.get(parts[2]);
      if (!f || !fs.existsSync(f.path)) throw httpError(404, 'Informe no encontrado');
      return serveFile(req, res, f.path, parts.slice(3).join('/'));
    }

    if (req.method === 'GET' && parts[0] === 'view' && parts[1] && parts[2]) {
      const run = runs.get(parts[1]);
      if (!run) throw httpError(404, 'Ejecución no encontrada');
      return serveRunFile(req, res, run, parts[2], parts.slice(3).join('/'));
    }

    if (parts[0] === 'api' && parts[1] === 'runs' && parts[2]) {
      const run = runs.get(parts[2]);
      if (!run) throw httpError(404, 'Ejecución no encontrada');
      const action = parts[3];

      if (req.method === 'GET' && !action) return sendJson(res, 200, run.publicMeta());

      if (req.method === 'GET' && action === 'stream') {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        for (const e of run.events) res.write(`data: ${JSON.stringify(e)}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'state', meta: run.publicMeta(), replayDone: true })}\n\n`);
        run.clients.add(res);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => {
          clearInterval(ping);
          run.clients.delete(res);
        });
        return;
      }

      if (req.method === 'POST') {
        const body = await readJson(req);
        if (action === 'message') {
          const text = String(body.text ?? '').trim();
          if (!text) throw httpError(400, 'Mensaje vacío');
          run.sendMessage(text);
          return sendJson(res, 200, run.publicMeta());
        }
        if (action === 'respond') {
          if (!run.respond(body.requestId, body.response ?? {})) throw httpError(409, 'Esa pregunta ya no está pendiente');
          return sendJson(res, 200, run.publicMeta());
        }
        if (action === 'interrupt') {
          await run.interrupt();
          return sendJson(res, 200, run.publicMeta());
        }
        if (action === 'publish') {
          const file = String(body.file ?? '');
          if (!(run.meta.artifacts ?? []).includes(file)) throw httpError(400, 'Ese fichero no salió en esta ejecución');
          if (!fs.existsSync(file)) throw httpError(404, 'El fichero ya no existe');
          await openPublishTerminal(run, file);
          return sendJson(res, 200, { ok: true });
        }
        // Archivar: la ejecución sale de los listados, pero se conserva (y sus informes siguen en Informes).
        if (action === 'archive') {
          if (run.alive) throw httpError(409, 'Termina la sesión antes de archivarla');
          run.meta.archived = body.archived !== false;
          run.meta.archivedAt = run.meta.archived ? Date.now() : undefined;
          run.save();
          run.broadcast({ type: 'state', meta: run.publicMeta() });
          return sendJson(res, 200, run.publicMeta());
        }
        // Borrar del todo: solo archivadas y sin sesión viva. Los ficheros generados no se tocan.
        if (action === 'delete') {
          if (run.alive) throw httpError(409, 'Termina la sesión antes de borrarla');
          if (!run.meta.archived) throw httpError(409, 'Solo se pueden borrar ejecuciones archivadas');
          for (const res2 of run.clients) res2.end();
          fs.rmSync(path.join(DATA_DIR, `${run.meta.id}.json`), { force: true });
          runs.delete(run.meta.id);
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'stop') {
          run.stop();
          return sendJson(res, 200, run.publicMeta());
        }
      }
    }

    throw httpError(404, 'No encontrado');
  } catch (err) {
    sendJson(res, err.status || 500, { error: err.message });
  }
});

server.listen(config.server.port, '127.0.0.1', () => {
  console.log(`QAdash (${config.company || 'sin empresa'}) → http://localhost:${config.server.port}`);
  console.log(`Claude arranca en: ${config.claude.workdir}`);
  if (config.profileInfo) {
    console.log(`Perfil: ${config.profileInfo.name} (${config.profileInfo.file})`);
    for (const w of config.profileInfo.warnings) console.warn(`  ⚠ Perfil: ${w}`);
  } else {
    console.log(`Sin perfil de equipo: todo sale de ${path.relative(ROOT, config.configFile)} (mira profiles/README.md).`);
  }
  try { reportManifestProblems(); } catch (e) { console.warn(`No se pudieron revisar los manifiestos: ${e.message}`); }
  const cleaned = cleanOldUploads();
  if (cleaned) console.log(`Borrados ${cleaned} adjuntos de más de ${config.uploads?.keepDays ?? 30} días en data/uploads/.`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const run of runs.values()) {
      if (run.alive) run.stop();
      run.save();
    }
    process.exit(0);
  });
}
