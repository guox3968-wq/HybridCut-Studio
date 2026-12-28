import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const STUDIO_ROOT = path.resolve(__dirname, '..');
export const WORKSPACE_ROOT = STUDIO_ROOT;
export const PROJECTS_DIR = path.join(STUDIO_ROOT, 'projects');
export const ASSETS_DIR = path.join(STUDIO_ROOT, 'assets');
export const INBOX_DOT_DIR = path.join(STUDIO_ROOT, '_inbox_dot');
export const PUBLISH_QUEUE_DIR = path.join(STUDIO_ROOT, '_publish_queue');
export const PROMPTS_DIR = path.join(STUDIO_ROOT, 'prompts');
export const COLAB_DIR = path.join(STUDIO_ROOT, 'colab');
export const CONFIG_PATH = path.join(STUDIO_ROOT, 'config.json');
export const CONFIG_EXAMPLE_PATH = path.join(STUDIO_ROOT, 'config.example.json');
export const CHARACTERS_PATH = path.join(ASSETS_DIR, 'characters.json');

export function detectHostHardware() {
  return { cpu: 'Local Workstation', ramGB: Math.round(os.totalmem() / 1024 ** 3) };
}

export function loadConfig() {
  let base = {};
  if (fs.existsSync(CONFIG_EXAMPLE_PATH)) {
    base = JSON.parse(fs.readFileSync(CONFIG_EXAMPLE_PATH, 'utf8'));
  }
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const userCfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...base,
        ...userCfg,
        comfyui: { ...(base.comfyui || {}), ...(userCfg.comfyui || {}) },
        flowProBudget: { ...(base.flowProBudget || {}), ...(userCfg.flowProBudget || {}) },
        videoDefaults: { ...(base.videoDefaults || {}), ...(userCfg.videoDefaults || {}) },
        hardware: userCfg.hardware || detectHostHardware(),
      };
    } catch {
      // fall back to example config
    }
  }
  return { ...base, hardware: detectHostHardware() };
}

export function saveConfig(cfg) {
  const toSave = { ...cfg };
  delete toSave.hardware;
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(toSave, null, 2) + '\n', 'utf8');
}

export function loadCharacters() {
  if (!fs.existsSync(CHARACTERS_PATH)) {
    return { updatedAt: new Date().toISOString(), characters: [] };
  }
  return JSON.parse(fs.readFileSync(CHARACTERS_PATH, 'utf8'));
}

export function saveCharacters(data) {
  data.updatedAt = new Date().toISOString();
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.writeFileSync(CHARACTERS_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function resolveWorkspacePath(relOrAbs) {
  if (!relOrAbs || typeof relOrAbs !== 'string') return null;
  const cleaned = relOrAbs.trim();
  if (!cleaned) return null;
  const candidate = path.isAbsolute(cleaned)
    ? path.resolve(cleaned)
    : path.resolve(WORKSPACE_ROOT, cleaned);
  const rel = path.relative(WORKSPACE_ROOT, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path outside studio root denied: ${relOrAbs}`);
  }
  return candidate;
}

export function toWorkspaceRelative(absPath) {
  const rel = path.relative(WORKSPACE_ROOT, path.resolve(absPath));
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path outside studio root: ${absPath}`);
  }
  return rel.split(path.sep).join('/');
}

export function sanitizeSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) throw new Error('Invalid identifier');
  return cleaned;
}

export function getProjectDir(projectId) {
  const safeId = sanitizeSlug(projectId);
  const dir = path.resolve(PROJECTS_DIR, safeId);
  const rel = path.relative(PROJECTS_DIR, dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Invalid project directory');
  }
  return dir;
}

export function loadProject(projectId) {
  const dir = getProjectDir(projectId);
  const manifestPath = path.join(dir, 'project.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Project not found: ${projectId}`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

export function saveProject(project) {
  const dir = getProjectDir(project.id);
  fs.mkdirSync(dir, { recursive: true });
  project.updatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');
  return project;
}

export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  const entries = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const mp = path.join(PROJECTS_DIR, e.name, 'project.json');
    if (!fs.existsSync(mp)) continue;
    try {
      list.push(JSON.parse(fs.readFileSync(mp, 'utf8')));
    } catch {
      // skip malformed manifest
    }
  }
  list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return list;
}

export function copyFileSafe(srcAbs, destAbs) {
  if (!srcAbs || !fs.existsSync(srcAbs)) return false;
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  fs.copyFileSync(srcAbs, destAbs);
  return true;
}

export function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) copyDirRecursive(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}
