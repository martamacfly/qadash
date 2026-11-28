// npm run setup — primera configuración de QAdash para una persona nueva.
// 1. Crea config/qadash.config.local.yaml a partir de la de ejemplo, preguntando las rutas y el perfil de equipo.
// 2. Ofrece enlazar las skills del repo, los agentes (qa-revisor), las evaluaciones y los perfiles de dispositivo que falten.
// 3. Recuerda definir [ruta_local] y [perfil_qa] en ~/.claude/CLAUDE.md (los usan las skills del repo).
// No sobrescribe nada sin preguntar.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const EXAMPLE = path.join(ROOT, 'config', 'qadash.config.yaml');
const LOCAL = path.join(ROOT, 'config', 'qadash.config.local.yaml');
const LEGACY_LOCAL = path.join(ROOT, 'config', 'company.config.local.yaml');
const PROFILES_DIR = path.join(ROOT, '..', 'profiles');
const SKILLS_DIR = path.join(HOME, '.claude', 'skills');
const REPO_SKILLS = path.join(ROOT, '..', 'skills');
const skillSource = (n) => [path.join(REPO_SKILLS, n)].find((d) => fs.existsSync(path.join(d, 'SKILL.md')));
const IS_WIN = process.platform === 'win32';
// Enlaces: en Windows las carpetas van con junction (no piden permisos de administrador) y los
// ficheros con symlink si se puede (modo desarrollador) o, si no, con un hard link.
function linkDir(src, dst) {
  fs.symlinkSync(src, dst, IS_WIN ? 'junction' : 'dir');
}
function linkFile(src, dst) {
  try {
    fs.symlinkSync(src, dst, 'file');
  } catch (err) {
    if (!IS_WIN) throw err;
    fs.linkSync(src, dst);
    console.log(`    (hard link: si un git pull reescribe ${path.basename(src)}, vuelve a ejecutar npm run setup)`);
  }
}
// Agentes que usan las skills (p. ej. qa-revisor, el revisor sin contexto de qa-auto, qa, qa-drift y qa-exploratorio).
const AGENTS_DIR = path.join(HOME, '.claude', 'agents');
const REPO_AGENTS = path.join(ROOT, '..', 'agents');
// Evaluación de activación de skills (la usa /qa-evals y la pestaña Evaluaciones).
const EVALS_DIR = path.join(HOME, '.claude', 'evals');
const REPO_EVALS = path.join(ROOT, '..', 'evals');
// Perfiles de dispositivo («En móviles») y el módulo que los abre, para la carpeta de features.
const REPO_FEATURES = path.join(ROOT, '..', 'device-profiles');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const tilde = (p) => (p.startsWith(HOME) ? `~${p.slice(HOME.length)}` : p);
const expand = (p) => path.resolve(p.replace(/^~(?=$|[\\/])/, HOME));

async function ask(question, def) {
  const a = (await rl.question(`${question}${def ? ` [${def}]` : ''}: `)).trim();
  return a || def || '';
}
async function yes(question, def = true) {
  const a = (await rl.question(`${question} ${def ? '(S/n)' : '(s/N)'}: `)).trim().toLowerCase();
  return a ? a.startsWith('s') || a.startsWith('y') : def;
}
async function askPath(question, def, { file = false } = {}) {
  while (true) {
    const p = await ask(question, def);
    const full = expand(p);
    if (fs.existsSync(full) && (file ? fs.statSync(full).isFile() : fs.statSync(full).isDirectory())) return tilde(full);
    if (await yes(`  ${full} no existe. ¿La uso igualmente?`, false)) return tilde(full);
  }
}

function detectClaude() {
  try {
    if (IS_WIN) return execFileSync('where', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).find((l) => /\.(cmd|exe)$/i.test(l.trim()))?.trim() ?? '';
    return execFileSync('/bin/zsh', ['-lc', 'command -v claude'], { encoding: 'utf8' }).trim();
  } catch {
    const fallback = path.join(HOME, '.local', 'bin', 'claude');
    return fs.existsSync(fallback) ? fallback : '';
  }
}

function firstExisting(...candidates) {
  return candidates.find((c) => fs.existsSync(expand(c))) ?? candidates[0];
}

async function writeConfig() {
  console.log('\n— 1/3 · Configuración —');
  if (!fs.existsSync(LOCAL) && fs.existsSync(LEGACY_LOCAL)) {
    console.log(`  Tienes ${path.relative(ROOT, LEGACY_LOCAL)} (nombre antiguo): QAdash la sigue leyendo, pero lo de tu equipo`);
    console.log('  (etiquetas, equipos, categorías) debería pasar a un perfil. Mira profiles/README.md.');
  }
  if (fs.existsSync(LOCAL) && !(await yes(`Ya tienes ${path.relative(ROOT, LOCAL)}. ¿La rehago?`, false))) {
    console.log('  La dejo como está.');
    return;
  }
  // Vacío = el Claude Code que trae el Agent SDK (usa tu mismo login). En Windows es lo recomendado.
  const executable = IS_WIN ? '' : await askPath('Ruta al ejecutable de Claude Code', tilde(detectClaude()) || '~/.local/bin/claude', { file: true });
  const workdir = await askPath(
    'Carpeta donde arranca Claude (el repo de producto, para que vea su código y CLAUDE.md)',
    firstExisting('~'),
  );
  const featuresDir = await askPath('Carpeta de .feature e informes (featuretest)', firstExisting('~/Documents/featuretest', '~/featuretest'));
  const reportsRoot = await askPath('Carpeta donde están tus informes (dogfood-reports, accessibility-reports…)', tilde(path.dirname(expand(featuresDir))));
  // El perfil empieza vacío: se crea en profiles/<nombre>/ a partir de la plantilla y se rellena en Ajustes.
  const profiles = fs.existsSync(PROFILES_DIR)
    ? fs.readdirSync(PROFILES_DIR).filter((d) => d !== 'plantilla' && fs.existsSync(path.join(PROFILES_DIR, d, 'profile.yaml')))
    : [];
  console.log('  Perfil de equipo: un nombre (se crea vacío en profiles/ y lo rellenas en QAdash › Ajustes)');
  console.log(`  o la ruta a la carpeta de un perfil que ya tengas.${profiles.length ? ` Ya hay: ${profiles.join(', ')}.` : ''}`);
  const profile = await ask('Perfil de equipo', profiles[0] ?? 'mi-equipo');
  const template = path.join(PROFILES_DIR, 'plantilla', 'profile.yaml');
  const named = path.join(PROFILES_DIR, profile, 'profile.yaml');
  if (!/[\\/]/.test(profile) && !fs.existsSync(named) && fs.existsSync(template)) {
    fs.mkdirSync(path.dirname(named), { recursive: true });
    fs.copyFileSync(template, named);
    console.log(`  ✓ Perfil vacío creado en profiles/${profile}/ (no se sube a git).`);
  }
  const terminal = IS_WIN ? 'Terminal' : await ask('Terminal para el botón «Publicar en claude.ai» (Terminal, Warp, iTerm…)', fs.existsSync('/Applications/Warp.app') ? 'Warp' : 'Terminal');

  let text = fs.readFileSync(EXAMPLE, 'utf8');
  const setKey = (key, value) => {
    const re = new RegExp(`^(\\s*${key}:\\s*).*$`, 'm');
    if (!re.test(text)) throw new Error(`No encuentro «${key}:» en la config de ejemplo.`);
    text = text.replace(re, `$1${JSON.stringify(value)}`);
  };
  setKey('executable', executable);
  setKey('workdir', workdir);
  setKey('featuresDir', featuresDir);
  setKey('terminal', terminal);
  setKey('reportsRoot', reportsRoot);
  setKey('profile', /[\\/]/.test(profile) ? tilde(expand(profile)) : profile);

  const left = text.split('\n').filter((l) => !/^\s*#/.test(l) && l.includes('[ruta_local]'));
  fs.writeFileSync(LOCAL, text);
  console.log(`  ✓ Guardada en ${path.relative(ROOT, LOCAL)} (no se sube a git).`);
  if (left.length) console.log(`  ⚠ Quedan [ruta_local] por cambiar a mano:\n${left.map((l) => `    ${l.trim()}`).join('\n')}`);
}

async function linkSkills() {
  console.log('\n— 2/3 · Skills —');
  if (!fs.existsSync(REPO_SKILLS)) {
    console.log('  No encuentro la carpeta skills/ junto a dashboard/: instala las skills a mano (README del repo).');
    return;
  }
  const withManifest = fs.readdirSync(path.join(ROOT, 'manifests')).filter((f) => f.endsWith('.yaml') && !f.startsWith('_')).map((f) => f.slice(0, -5));
  const missing = withManifest.filter((n) => skillSource(n) && !fs.existsSync(path.join(SKILLS_DIR, n)));
  if (!missing.length) {
    console.log('  ✓ Ya tienes todas las skills que usa QAdash.');
  } else {
    console.log(`  Te faltan: ${missing.join(', ')}`);
    console.log('  Se enlazan (no se copian): cuando hagas git pull en scrum-qa se actualizan solas.');
    if (await yes('  ¿Las enlazo en ~/.claude/skills?')) {
      fs.mkdirSync(SKILLS_DIR, { recursive: true });
      for (const n of missing) {
        const source = skillSource(n);
        linkDir(source, path.join(SKILLS_DIR, n));
        console.log(`  ✓ ${n}`);
      }
    }
  }
  await linkAgents();
  await linkEvals();
  await linkDeviceProfiles();
}

async function linkEvals() {
  if (!fs.existsSync(REPO_EVALS)) return;
  const missing = fs.readdirSync(REPO_EVALS).filter((d) => !fs.existsSync(path.join(EVALS_DIR, d)));
  if (!missing.length) return;
  if (!(await yes(`  ¿Enlazo las evaluaciones (${missing.join(', ')}) en ~/.claude/evals?`))) return;
  fs.mkdirSync(EVALS_DIR, { recursive: true });
  for (const d of missing) {
    linkDir(path.join(REPO_EVALS, d), path.join(EVALS_DIR, d));
    console.log(`  ✓ evals/${d}`);
  }
}

// Agentes: sin qa-revisor, las revisiones «con ojos nuevos» caen a un agente genérico.
async function linkAgents() {
  if (!fs.existsSync(REPO_AGENTS)) return;
  const missing = fs.readdirSync(REPO_AGENTS).filter((f) => f.endsWith('.md') && !fs.existsSync(path.join(AGENTS_DIR, f)));
  if (!missing.length) {
    console.log('  ✓ Ya tienes los agentes que usan las skills.');
    return;
  }
  console.log(`  Agentes que usan las skills y te faltan: ${missing.map((f) => f.slice(0, -3)).join(', ')}`);
  if (!(await yes('  ¿Los enlazo en ~/.claude/agents?'))) return;
  fs.mkdirSync(AGENTS_DIR, { recursive: true });
  for (const f of missing) {
    linkFile(path.join(REPO_AGENTS, f), path.join(AGENTS_DIR, f));
    console.log(`  ✓ ${f.slice(0, -3)}`);
  }
}

// Perfiles de dispositivo para «En móviles» (qa-auto y qa-exploratorio): van en la carpeta de features.
async function linkDeviceProfiles() {
  const cfg = fs.existsSync(LOCAL) ? fs.readFileSync(LOCAL, 'utf8') : '';
  const m = cfg.match(/^\s*featuresDir:\s*"?([^"\n]+)"?/m);
  if (!m || !fs.existsSync(path.join(REPO_FEATURES, 'personas.json'))) return;
  const features = expand(m[1]);
  const pairs = [['personas.json', 'personas.json'], [path.join('qa-lib', 'personas.js'), path.join('qa-lib', 'personas.js')]]
    .filter(([src, dst]) => fs.existsSync(path.join(REPO_FEATURES, src)) && !fs.existsSync(path.join(features, dst)));
  if (!pairs.length) {
    console.log('  ✓ Ya tienes los perfiles de dispositivo («En móviles»).');
    return;
  }
  if (!(await yes(`  ¿Enlazo los perfiles de dispositivo («En móviles») en ${tilde(features)}?`))) return;
  for (const [src, dst] of pairs) {
    fs.mkdirSync(path.dirname(path.join(features, dst)), { recursive: true });
    linkFile(path.join(REPO_FEATURES, src), path.join(features, dst));
    console.log(`  ✓ ${dst}`);
  }
}

async function rutaLocal() {
  console.log('\n— 3/3 · [ruta_local] en las skills —');
  const file = path.join(HOME, '.claude', 'CLAUDE.md');
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/\[ruta_local\]\s*=/.test(current)) {
    console.log('  ✓ Ya la tienes definida en ~/.claude/CLAUDE.md.');
    return;
  }
  console.log('  Las skills del repo escriben [ruta_local] en vez de tu carpeta. Claude la resuelve con una línea en ~/.claude/CLAUDE.md.');
  const dir = await askPath('  ¿Qué carpeta es [ruta_local]? (la que contiene featuretest)', firstExisting('~/Documents', '~'));
  const line = `[ruta_local] = ${expand(dir)}`;
  if (await yes(`  ¿Añado «${line}» al final de ~/.claude/CLAUDE.md?`)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${current && !current.endsWith('\n') ? '\n' : ''}\n${line}\n`);
    console.log('  ✓ Añadida.');
  } else {
    console.log(`  Añádela tú cuando quieras: ${line}`);
  }
}

// Las skills leen los datos del equipo del perfil: lo encuentran con [perfil_qa] en ~/.claude/CLAUDE.md.
function profileFileFromConfig() {
  const cfg = fs.existsSync(LOCAL) ? fs.readFileSync(LOCAL, 'utf8') : '';
  const ref = cfg.match(/^profile:\s*"?([^"#\n]+?)"?\s*(#.*)?$/m)?.[1]?.trim();
  if (!ref) return null;
  const s = ref.replace(/^~(?=$|[\\/])/, HOME);
  const looksLikePath = /[\\/]/.test(s) || s.startsWith('.') || /\.ya?ml$/i.test(s);
  const target = looksLikePath ? path.resolve(path.dirname(LOCAL), s) : path.join(PROFILES_DIR, s);
  return /\.ya?ml$/i.test(target) ? target : path.join(target, 'profile.yaml');
}

async function perfilQa() {
  console.log('\n— [perfil_qa] en las skills —');
  const file = path.join(HOME, '.claude', 'CLAUDE.md');
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const profile = profileFileFromConfig();
  if (!profile) {
    console.log('  Tu config no elige perfil: las skills no sabrán de qué equipo son. Pon `profile:` y vuelve a ejecutar el setup.');
    return;
  }
  const line = `[perfil_qa] = ${profile}`;
  const existing = current.match(/^\[perfil_qa\]\s*=\s*(.+)$/m)?.[1]?.trim();
  if (existing === profile) {
    console.log('  ✓ Ya apunta a tu perfil.');
    return;
  }
  if (existing) {
    console.log(`  Ahora apunta a ${existing}. Cámbialo a mano si quieres usar ${profile}.`);
    return;
  }
  console.log('  Las skills leen listas, equipos, etiquetas y entornos de tu perfil de equipo, con una línea en ~/.claude/CLAUDE.md.');
  if (await yes(`  ¿Añado «${line}» al final de ~/.claude/CLAUDE.md?`)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`);
    console.log('  ✓ Añadida.');
  } else {
    console.log(`  Añádela tú cuando quieras: ${line}`);
  }
}

try {
  console.log('Configuración de QAdash. Pulsa Enter para aceptar lo que va entre corchetes.');
  await writeConfig();
  await linkSkills();
  await rutaLocal();
  await perfilQa();
  console.log('\nListo. Arráncalo con: npm start  →  http://localhost:4000');
} catch (err) {
  console.error(`\n✕ ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
}
