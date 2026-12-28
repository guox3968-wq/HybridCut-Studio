import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { URL } from 'node:url';
import {
  INBOX_DOT_DIR,
  PROMPTS_DIR,
  PUBLISH_QUEUE_DIR,
  STUDIO_ROOT,
  getProjectDir,
  listProjects,
  loadCharacters,
  loadConfig,
  loadProject,
  resolveWorkspacePath,
  sanitizeSlug,
  saveCharacters,
  saveConfig,
  saveProject,
  toWorkspaceRelative,
} from './pipeline/paths.mjs';
import {
  exportColabPack,
  exportFlowPack,
  exportMusePublishPack,
} from './pipeline/exporters.mjs';
import { assembleProject } from './pipeline/assemble.mjs';
import { generateShotKeyframeWithComfy } from './pipeline/comfy_client.mjs';

const PUBLIC_DIR = path.join(STUDIO_ROOT, 'public');
const PATROL_SYNC_PATH = path.join(INBOX_DOT_DIR, 'patrol_sync.json');
const jobs = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};

function getLanUrls(port) {
  const urls = [`http://127.0.0.1:${port}`];
  const nets = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(nets)) {
    if (/loopback|vethernet|clash|tailscale|tun|utun/i.test(name)) continue;
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
        urls.push(`http://${addr.address}:${port}`);
      }
    }
  }
  return urls;
}

function loadPatrolSync() {
  if (!fs.existsSync(PATROL_SYNC_PATH)) {
    return { syncedAt: null, records: [], keyframesFiles: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(PATROL_SYNC_PATH, 'utf8'));
  } catch {
    return { syncedAt: null, records: [], keyframesFiles: [] };
  }
}

async function probeComfyUI(cfg) {
  const url = cfg.comfyui?.url || 'http://127.0.0.1:8188';
  const installDir = cfg.comfyui?.installDir || '';
  const installed = Boolean(installDir && fs.existsSync(path.join(installDir, 'main.py')));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1100);
  try {
    const res = await fetch(`${url}/system_stats`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { installed, online: false, url, installDir };
    const stats = await res.json();
    const dev = (stats.devices || [])[0] || null;
    let queueRunning = 0;
    let queuePending = 0;
    try {
      const qRes = await fetch(`${url}/queue`, { signal: AbortSignal.timeout(800) });
      if (qRes.ok) {
        const q = await qRes.json();
        queueRunning = (q.queue_running || []).length;
        queuePending = (q.queue_pending || []).length;
      }
    } catch {
      // ignore queue probe errors
    }
    return {
      installed: true,
      online: true,
      url,
      installDir,
      gpuName: dev?.name || '',
      vramTotalGB: dev?.vram_total ? Number((dev.vram_total / 1024 ** 3).toFixed(2)) : null,
      vramFreeGB: dev?.vram_free ? Number((dev.vram_free / 1024 ** 3).toFixed(2)) : null,
      queueRunning,
      queuePending,
    };
  } catch {
    clearTimeout(timer);
    return { installed, online: false, url, installDir };
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 20 * 1024 * 1024) {
        reject(new Error('JSON body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readBinaryBodyToFile(req, destPath) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const stream = fs.createWriteStream(destPath);
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
    });
    req.pipe(stream);
    stream.on('finish', () => resolve(size));
    stream.on('error', reject);
    req.on('error', reject);
  });
}

function streamFile(req, res, absPath) {
  if (!absPath || !fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const stat = fs.statSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416);
      res.end();
      return;
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(absPath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(absPath).pipe(res);
}

function scanDirectorySummaries(dirPath, includeFiles = true) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.') && e.name !== 'README.md' && e.name !== 'patrol_sync.json')
    .map((e) => {
      const full = path.join(dirPath, e.name);
      const st = fs.statSync(full);
      let manifest = null;
      if (e.isDirectory()) {
        const mp = path.join(full, 'publish_manifest.json');
        if (fs.existsSync(mp)) {
          try {
            manifest = JSON.parse(fs.readFileSync(mp, 'utf8'));
          } catch {
            // ignore
          }
        }
      }
      return {
        name: e.name,
        isDir: e.isDirectory(),
        size: st.size,
        updatedAt: st.mtime.toISOString(),
        relPath: toWorkspaceRelative(full),
        manifest,
      };
    })
    .filter((item) => includeFiles || item.isDir)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function loadPlaybooks() {
  if (!fs.existsSync(PROMPTS_DIR)) return [];
  return fs
    .readdirSync(PROMPTS_DIR)
    .filter((f) => f.endsWith('.md') || f.endsWith('.txt'))
    .map((f) => ({
      filename: f,
      title: f.replace(/\.[^.]+$/, ''),
      content: fs.readFileSync(path.join(PROMPTS_DIR, f), 'utf8'),
    }));
}

function createStarterProject({ title, series, stylePrompt, characterIds, shotCount, sourceUrl, analysis, seedPrompt }) {
  const slug =
    sanitizeSlug(title).slice(0, 36) +
    '_' +
    new Date().toISOString().slice(0, 10).replace(/-/g, '') +
    '_' +
    Date.now().toString(36).slice(-3);
  const count = Math.max(1, Math.min(20, Number(shotCount || 6)));
  const shots = [];
  for (let i = 0; i < count; i++) {
    let tier = 'A';
    let engine = 'colab_lipsync';
    let flowMode = 'none';
    if (count <= 2) {
      tier = 'S';
      engine = 'flow_veo';
      flowMode = 'fast';
    } else if (i === 0 || i === count - 2) {
      tier = 'S';
      engine = 'flow_veo';
      flowMode = i === count - 2 ? 'quality' : 'fast';
    } else if (i === count - 1 || i % 3 === 2) {
      tier = 'B';
      engine = 'local_motion';
    }
    shots.push({
      id: `S${String(i + 1).padStart(2, '0')}`,
      order: i + 1,
      title:
        i === 0
          ? '3s Hook Shot (前3秒钩子)'
          : i === count - 2 && count > 2
            ? 'Climax Action (高光反转)'
            : i === count - 1 && count > 1
              ? 'Ending Freeze Twist (结尾定格)'
              : `Story Beat ${i + 1} (剧情推进)`,
      timeRange: `${i * 5}-${(i + 1) * 5}s`,
      durationSec: 5,
      tier,
      engine,
      flowMode,
      status: 'draft',
      characters: Array.isArray(characterIds) ? characterIds : [],
      camera: 'Medium push-in',
      visualZh: i === 0 && seedPrompt ? seedPrompt : '',
      promptEn: '',
      dialogueSpeaker: '',
      dialogue: '',
      subtitle: '',
      sfx: '',
      keyframePath: '',
      endKeyframePath: '',
      videoClipPath: '',
      audioPath: '',
      notes: i === 0 && analysis ? `Trend Analysis: ${analysis}` : '',
    });
  }

  const project = {
    id: slug,
    title: title || 'Untitled AIGC Short Drama',
    series: series || '9:16 Reversal Short Drama',
    aspectRatio: '9:16',
    resolution: '1080x1920',
    fps: 24,
    targetDurationSec: count * 5,
    status: 'in_production',
    sourceUrl: sourceUrl || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    characterIds: Array.isArray(characterIds) ? characterIds : [],
    stylePrompt:
      stylePrompt ||
      'Photorealistic cinematic film still, vertical 9:16 framing, natural lighting, rich textures, no text, no watermark.',
    douyin: {
      title: title || 'Untitled AIGC Short Drama',
      caption: analysis || '',
      hashtags: ['#AIShortDrama', '#AIGC', '#HybridCut'],
      coverPath: '',
      masterVideoPath: '',
      mobilePreviewPath: '',
    },
    shots,
  };

  const dir = getProjectDir(slug);
  for (const sub of ['keyframes', 'clips', 'audio', 'exports']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
  return saveProject(project);
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (req.method === 'GET' && pathname === '/media') {
      const relPath = reqUrl.searchParams.get('path');
      const abs = resolveWorkspacePath(relPath);
      streamFile(req, res, abs);
      return;
    }

    if (pathname.startsWith('/api/')) {
      const cfg = loadConfig();

      if (req.method === 'GET' && pathname === '/api/overview') {
        const projects = listProjects();
        const characters = loadCharacters().characters;
        const publishQueue = scanDirectorySummaries(PUBLISH_QUEUE_DIR, false);
        const patrol = loadPatrolSync();
        const comfy = await probeComfyUI(cfg);
        const runningJobs = Array.from(jobs.values()).filter((j) => j.status === 'running').length;

        let totalSShots = 0;
        let totalAShots = 0;
        let estFlowCredits = 0;
        const b = cfg.flowProBudget || {};
        for (const p of projects) {
          for (const s of p.shots || []) {
            if (s.tier === 'S') {
              totalSShots++;
              estFlowCredits +=
                s.flowMode === 'quality'
                  ? Number(b.creditsPerQualityClip || 100)
                  : Number(b.creditsPerFastClip || 20);
            } else if (s.tier === 'A') {
              totalAShots++;
            }
          }
        }

        const modules = [
          {
            key: 'patrol',
            name: 'Trend Inbox · 选题台账',
            state: patrol.records?.length ? 'active' : 'idle',
            badge: patrol.records?.length ? `${patrol.records.length} Topics` : 'Idle',
            detail: patrol.syncedAt ? `Synced ${patrol.syncedAt.slice(5, 16).replace('T', ' ')}` : 'Local seed topics ready',
            link: patrol.spreadsheetUrl || cfg.googleCloud?.patrolSpreadsheetUrl || '',
          },
          {
            key: 'characters',
            name: 'Character Bible · 角色库',
            state: characters.length ? 'ready' : 'idle',
            badge: `${characters.length} Cast`,
            detail: 'FaceID + Anchor Prompts',
          },
          {
            key: 'flow',
            name: 'S-Tier Cloud Video · 云高光',
            state: totalSShots > 0 ? 'ready' : 'idle',
            badge: `${estFlowCredits}/${b.monthlyCredits || 1000} Cr`,
            detail: `Active S-Tier: ${totalSShots} shots`,
          },
          {
            key: 'colab',
            name: 'A-Tier Colab GPU · 配音口型',
            state: totalAShots > 0 ? 'ready' : 'idle',
            badge: `${totalAShots} Shots`,
            detail: 'TTS / Lip-Sync / Open I2V',
          },
          {
            key: 'comfyui',
            name: 'B-Tier Local ComfyUI · 本地算力',
            state: comfy.online ? 'active' : comfy.installed ? 'idle' : 'warn',
            badge: comfy.online
              ? comfy.queueRunning > 0
                ? `Running (${comfy.queueRunning})`
                : 'Online'
              : 'Standby (API)',
            detail: comfy.online
              ? `VRAM Free ${comfy.vramFreeGB ?? '?'} / ${comfy.vramTotalGB ?? '?'} GB`
              : comfy.url,
            link: comfy.online ? comfy.url : '',
          },
          {
            key: 'muse',
            name: 'FFmpeg QA & Publish · 质检交接',
            state: publishQueue.length > 0 || runningJobs > 0 ? 'active' : 'ready',
            badge: `${publishQueue.length} Packs`,
            detail: runningJobs > 0 ? `FFmpeg Rendering (${runningJobs})` : 'EBU R128 + Contact Sheet Ready',
          },
        ];

        sendJson(res, 200, {
          config: cfg,
          urls: getLanUrls(cfg.port || 3777),
          modules,
          comfy,
          patrol,
          projects,
          characters,
          inboxDot: scanDirectorySummaries(INBOX_DOT_DIR, true),
          publishQueue,
          playbooks: loadPlaybooks(),
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/config') {
        const patch = await readJsonBody(req);
        const updated = {
          ...cfg,
          googleDriveLocalRoot:
            patch.googleDriveLocalRoot !== undefined
              ? String(patch.googleDriveLocalRoot).trim()
              : cfg.googleDriveLocalRoot,
          googleDriveHubSubdir:
            patch.googleDriveHubSubdir !== undefined
              ? String(patch.googleDriveHubSubdir).trim() || 'AIGC_Hub'
              : cfg.googleDriveHubSubdir,
          comfyui: {
            ...(cfg.comfyui || {}),
            ...(patch.comfyui || {}),
          },
          flowProBudget: {
            ...cfg.flowProBudget,
            ...(patch.flowProBudget || {}),
          },
        };
        saveConfig(updated);
        sendJson(res, 200, { ok: true, config: updated });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/projects') {
        const body = await readJsonBody(req);
        if (!body.title || !String(body.title).trim()) {
          sendJson(res, 400, { error: 'Project title is required' });
          return;
        }
        const project = createStarterProject(body);
        sendJson(res, 201, { ok: true, project });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/characters') {
        const body = await readJsonBody(req);
        if (!body.name) {
          sendJson(res, 400, { error: 'Character name is required' });
          return;
        }
        const store = loadCharacters();
        const id = body.id ? sanitizeSlug(body.id) : sanitizeSlug(body.name) + '_' + Date.now().toString(36).slice(-4);
        const record = {
          id,
          name: body.name,
          series: body.series || 'General Cast',
          role: body.role || '',
          anchorZh: body.anchorZh || '',
          anchorEn: body.anchorEn || '',
          voiceProfile: body.voiceProfile || '',
          primaryRef: body.primaryRef || '',
          refs: Array.isArray(body.refs) ? body.refs : body.primaryRef ? [body.primaryRef] : [],
        };
        const idx = store.characters.findIndex((c) => c.id === id);
        if (idx >= 0) store.characters[idx] = record;
        else store.characters.push(record);
        saveCharacters(store);
        sendJson(res, 200, { ok: true, character: record, characters: store.characters });
        return;
      }

      const projMatch = /^\/api\/projects\/([^/]+)(?:\/(.*))?$/.exec(pathname);
      if (projMatch) {
        const projectId = projMatch[1];
        const tail = projMatch[2] || '';

        if (req.method === 'GET' && tail === '') {
          sendJson(res, 200, loadProject(projectId));
          return;
        }

        if (req.method === 'PUT' && tail === '') {
          const body = await readJsonBody(req);
          body.id = projectId;
          const saved = saveProject(body);
          sendJson(res, 200, { ok: true, project: saved });
          return;
        }

        if (req.method === 'DELETE' && tail === '') {
          const dir = getProjectDir(projectId);
          if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
          sendJson(res, 200, { ok: true });
          return;
        }

        if (req.method === 'POST' && tail === 'shots') {
          const body = await readJsonBody(req);
          const project = loadProject(projectId);
          const nextNum = (project.shots?.length || 0) + 1;
          const newShot = {
            id: `S${String(nextNum).padStart(2, '0')}`,
            order: nextNum,
            title: body.title || `Shot ${nextNum}`,
            timeRange: '',
            durationSec: Number(body.durationSec || 4),
            tier: body.tier || 'A',
            engine: body.tier === 'S' ? 'flow_veo' : body.tier === 'B' ? 'local_motion' : 'colab_lipsync',
            flowMode: body.tier === 'S' ? 'fast' : 'none',
            status: 'draft',
            characters: body.characters || [],
            camera: body.camera || '',
            visualZh: body.visualZh || '',
            promptEn: body.promptEn || '',
            dialogueSpeaker: body.dialogueSpeaker || '',
            dialogue: body.dialogue || '',
            subtitle: body.subtitle || '',
            sfx: body.sfx || '',
            keyframePath: '',
            endKeyframePath: '',
            videoClipPath: '',
            audioPath: '',
            notes: '',
          };
          project.shots = project.shots || [];
          project.shots.push(newShot);
          saveProject(project);
          sendJson(res, 201, { ok: true, shot: newShot, project });
          return;
        }

        const shotUploadMatch = /^shots\/([^/]+)\/upload$/.exec(tail);
        if (req.method === 'POST' && shotUploadMatch) {
          const shotId = shotUploadMatch[1];
          const field = reqUrl.searchParams.get('field') || 'videoClipPath';
          const allowed = {
            keyframePath: 'keyframes',
            endKeyframePath: 'keyframes',
            videoClipPath: 'clips',
            audioPath: 'audio',
          };
          if (!allowed[field]) {
            sendJson(res, 400, { error: `Unsupported upload field: ${field}` });
            return;
          }
          const origName = reqUrl.searchParams.get('filename') || 'upload.bin';
          const ext = path.extname(origName).toLowerCase() || '.bin';
          const destDir = path.join(getProjectDir(projectId), allowed[field]);
          const suffix = field === 'endKeyframePath' ? '_end' : '';
          const destFile = path.join(destDir, `${sanitizeSlug(shotId)}${suffix}_${Date.now().toString(36)}${ext}`);
          const bytes = await readBinaryBodyToFile(req, destFile);
          const relPath = toWorkspaceRelative(destFile);

          const project = loadProject(projectId);
          const shot = (project.shots || []).find((s) => s.id === shotId);
          if (!shot) {
            sendJson(res, 404, { error: `Shot not found: ${shotId}` });
            return;
          }
          shot[field] = relPath;
          if (field === 'videoClipPath' && shot.status === 'draft') {
            shot.status = 'review';
          }
          saveProject(project);
          sendJson(res, 200, { ok: true, relPath, bytes, shot, project });
          return;
        }

        const shotComfyMatch = /^shots\/([^/]+)\/comfy-generate$/.exec(tail);
        if (req.method === 'POST' && shotComfyMatch) {
          const shotId = shotComfyMatch[1];
          const body = await readJsonBody(req);
          const result = await generateShotKeyframeWithComfy({
            projectId,
            shotId,
            field: body.field || 'keyframePath',
            seed: body.seed,
            customPrompt: body.customPrompt,
          });
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        const shotMatch = /^shots\/([^/]+)$/.exec(tail);
        if (shotMatch) {
          const shotId = shotMatch[1];
          const project = loadProject(projectId);
          const idx = (project.shots || []).findIndex((s) => s.id === shotId);
          if (idx < 0) {
            sendJson(res, 404, { error: `Shot not found: ${shotId}` });
            return;
          }
          if (req.method === 'PUT') {
            const patch = await readJsonBody(req);
            project.shots[idx] = { ...project.shots[idx], ...patch, id: shotId };
            saveProject(project);
            sendJson(res, 200, { ok: true, shot: project.shots[idx], project });
            return;
          }
          if (req.method === 'DELETE') {
            project.shots.splice(idx, 1);
            project.shots.forEach((s, i) => {
              s.order = i + 1;
            });
            saveProject(project);
            sendJson(res, 200, { ok: true, project });
            return;
          }
        }

        if (req.method === 'POST' && tail === 'export/flow') {
          const result = exportFlowPack(projectId);
          sendJson(res, 200, { ok: true, result });
          return;
        }
        if (req.method === 'POST' && tail === 'export/colab') {
          const result = exportColabPack(projectId);
          sendJson(res, 200, { ok: true, result });
          return;
        }
        if (req.method === 'POST' && tail === 'export/muse') {
          const result = exportMusePublishPack(projectId);
          sendJson(res, 200, { ok: true, result });
          return;
        }
        if (req.method === 'POST' && tail === 'assemble') {
          const body = await readJsonBody(req);
          const jobId = `job_${Date.now().toString(36)}`;
          const job = {
            id: jobId,
            projectId,
            status: 'running',
            startedAt: new Date().toISOString(),
            logs: [],
            result: null,
            error: null,
          };
          jobs.set(jobId, job);
          assembleProject(projectId, body, (line) => {
            job.logs.push(line);
          })
            .then((report) => {
              job.status = 'done';
              job.finishedAt = new Date().toISOString();
              job.result = report;
            })
            .catch((err) => {
              job.status = 'error';
              job.finishedAt = new Date().toISOString();
              job.error = err.message;
              job.logs.push(`[ERROR] ${err.message}\n`);
            });
          sendJson(res, 202, { ok: true, jobId });
          return;
        }
      }

      const jobMatch = /^\/api\/jobs\/([^/]+)$/.exec(pathname);
      if (req.method === 'GET' && jobMatch) {
        const job = jobs.get(jobMatch[1]);
        if (!job) {
          sendJson(res, 404, { error: 'Job not found' });
          return;
        }
        sendJson(res, 200, job);
        return;
      }

      sendJson(res, 404, { error: `Unknown API route: ${pathname}` });
      return;
    }

    const relStatic = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const staticAbs = path.resolve(PUBLIC_DIR, relStatic);
    const check = path.relative(PUBLIC_DIR, staticAbs);
    if (check.startsWith('..') || path.isAbsolute(check)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    streamFile(req, res, staticAbs);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

const cfg = loadConfig();
const port = Number(process.env.STUDIO_PORT || cfg.port || 3777);
const host = cfg.host || '0.0.0.0';

server.listen(port, host, () => {
  console.log(`\n======================================================`);
  console.log(`  🎬 ${cfg.studioName} v${cfg.version} is running!`);
  for (const url of getLanUrls(port)) {
    console.log(`  -> ${url}`);
  }
  console.log(`  Studio Root: ${STUDIO_ROOT}`);
  console.log(`======================================================\n`);
});
