import fs from 'node:fs';
import path from 'node:path';
import {
  WORKSPACE_ROOT,
  getProjectDir,
  loadCharacters,
  loadConfig,
  loadProject,
  sanitizeSlug,
  saveProject,
  toWorkspaceRelative,
} from './paths.mjs';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const DEFAULT_ANTI_AI_NEGATIVE =
  'generic AI beauty face, symmetrical doll face, plastic airbrushed skin, beauty filter smoothing, ' +
  'oversized anime eyes, 8k over-sharpened halos, anime, cartoon, 3d render, watermark, text, logo, ' +
  'blurry, deformed hands, extra fingers';

export function buildRealVis9x16Workflow({ positive, negative, seed, ckptName, upscaleModel }) {
  const realSeed = Number.isFinite(Number(seed)) ? Number(seed) : Math.floor(Math.random() * 1e9);
  return {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: ckptName || 'RealVisXL_V5.0_Lightning_fp16.safetensors' },
    },
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: { text: positive, clip: ['1', 1] },
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: { text: negative || DEFAULT_ANTI_AI_NEGATIVE, clip: ['1', 1] },
    },
    '4': {
      class_type: 'EmptyLatentImage',
      inputs: { width: 832, height: 1216, batch_size: 1 },
    },
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed: realSeed,
        steps: 7,
        cfg: 1.9,
        sampler_name: 'dpmpp_sde',
        scheduler: 'karras',
        denoise: 1.0,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: ['4', 0],
      },
    },
    '6': {
      class_type: 'VAEDecode',
      inputs: { samples: ['5', 0], vae: ['1', 2] },
    },
    '7': {
      class_type: 'UpscaleModelLoader',
      inputs: { model_name: upscaleModel || 'RealESRGAN_x2.pth' },
    },
    '8': {
      class_type: 'ImageUpscaleWithModel',
      inputs: { upscale_model: ['7', 0], image: ['6', 0] },
    },
    '9': {
      class_type: 'ImageScale',
      inputs: { upscale_method: 'lanczos', width: 1080, height: 1920, crop: 'center', image: ['8', 0] },
    },
    '10': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'hybridcut_9x16', images: ['9', 0] },
    },
  };
}

export function buildRealVisFaceID9x16Workflow({
  positive,
  negative,
  refImageName,
  seed,
  ckptName,
  upscaleModel,
  loraStrength = 0.65,
  weight = 0.88,
  weightFaceidv2 = 1.45,
}) {
  const realSeed = Number.isFinite(Number(seed)) ? Number(seed) : Math.floor(Math.random() * 1e9);
  return {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: ckptName || 'RealVisXL_V5.0_Lightning_fp16.safetensors' },
    },
    '2': {
      class_type: 'IPAdapterUnifiedLoaderFaceID',
      inputs: { model: ['1', 0], preset: 'FACEID PLUS V2', lora_strength: loraStrength, provider: 'CPU' },
    },
    '3': {
      class_type: 'LoadImage',
      inputs: { image: refImageName },
    },
    '4': {
      class_type: 'IPAdapterFaceID',
      inputs: {
        model: ['2', 0],
        ipadapter: ['2', 1],
        image: ['3', 0],
        weight,
        weight_faceidv2: weightFaceidv2,
        weight_type: 'linear',
        combine_embeds: 'concat',
        start_at: 0.0,
        end_at: 0.95,
        embeds_scaling: 'K+V',
      },
    },
    '5': { class_type: 'CLIPTextEncode', inputs: { text: positive, clip: ['1', 1] } },
    '6': {
      class_type: 'CLIPTextEncode',
      inputs: { text: negative || DEFAULT_ANTI_AI_NEGATIVE, clip: ['1', 1] },
    },
    '7': { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
    '8': {
      class_type: 'KSampler',
      inputs: {
        seed: realSeed,
        steps: 8,
        cfg: 2.0,
        sampler_name: 'dpmpp_sde',
        scheduler: 'karras',
        denoise: 1.0,
        model: ['4', 0],
        positive: ['5', 0],
        negative: ['6', 0],
        latent_image: ['7', 0],
      },
    },
    '9': { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['1', 2] } },
    '10': { class_type: 'UpscaleModelLoader', inputs: { model_name: upscaleModel || 'RealESRGAN_x2.pth' } },
    '11': { class_type: 'ImageUpscaleWithModel', inputs: { upscale_model: ['10', 0], image: ['9', 0] } },
    '12': {
      class_type: 'ImageScale',
      inputs: { upscale_method: 'lanczos', width: 1080, height: 1920, crop: 'center', image: ['11', 0] },
    },
    '13': { class_type: 'SaveImage', inputs: { filename_prefix: 'hybridcut_faceid_9x16', images: ['12', 0] } },
  };
}

function resolveComfyFaceRefImage(matchedChars, cfg) {
  const comfyDir = cfg.comfyui?.installDir;
  if (!comfyDir || !fs.existsSync(comfyDir)) return null;
  const comfyInputDir = path.join(comfyDir, 'input');
  const faceIdBin = path.join(comfyDir, 'models', 'ipadapter', 'ip-adapter-faceid-plusv2_sdxl.bin');
  if (!fs.existsSync(faceIdBin)) return null;

  for (const ch of matchedChars) {
    const candidates = [ch.faceCropRef, ch.primaryRef, ...(ch.refs || [])].filter(Boolean);
    for (const rel of candidates) {
      const abs = path.isAbsolute(rel) ? rel : path.join(WORKSPACE_ROOT, rel);
      if (!fs.existsSync(abs)) continue;
      fs.mkdirSync(comfyInputDir, { recursive: true });
      const base = path.basename(abs);
      const target = path.join(comfyInputDir, base);
      if (path.resolve(abs).toLowerCase() !== path.resolve(target).toLowerCase()) {
        fs.copyFileSync(abs, target);
      }
      return base;
    }
  }
  return null;
}

export async function generateShotKeyframeWithComfy({
  projectId,
  shotId,
  field = 'keyframePath',
  seed,
  customPrompt,
}) {
  const cfg = loadConfig();
  const comfyUrl = (cfg.comfyui?.url || 'http://127.0.0.1:8188').replace(/\/+$/, '');
  const project = loadProject(projectId);
  const shot = (project.shots || []).find((s) => s.id === shotId);
  if (!shot) throw new Error(`Shot not found: ${shotId}`);

  const { characters } = loadCharacters();
  const matchedChars = (shot.characters || [])
    .map((id) => characters.find((c) => c.id === id))
    .filter(Boolean);
  const anchors = matchedChars.map((c) => c.anchorEn).filter(Boolean);

  const positive =
    customPrompt ||
    [
      'cinematic 9:16 vertical film frame, authentic natural skin texture, rich lighting',
      ...anchors,
      shot.promptEn || shot.visualZh || shot.title,
    ]
      .filter(Boolean)
      .join(', ');

  const refImageName = resolveComfyFaceRefImage(matchedChars, cfg);
  const ckptName = cfg.comfyui?.checkpoint || 'RealVisXL_V5.0_Lightning_fp16.safetensors';
  const upscaleModel = cfg.comfyui?.upscaleModel || 'RealESRGAN_x2.pth';

  const workflow = refImageName
    ? buildRealVisFaceID9x16Workflow({ positive, refImageName, seed, ckptName, upscaleModel })
    : buildRealVis9x16Workflow({ positive, seed, ckptName, upscaleModel });

  const submitRes = await fetch(`${comfyUrl}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow }),
  });
  if (!submitRes.ok) {
    const errText = await submitRes.text();
    throw new Error(`ComfyUI submission failed (${submitRes.status}): ${errText.slice(0, 400)}`);
  }
  const { prompt_id: promptId } = await submitRes.json();
  if (!promptId) throw new Error('ComfyUI did not return prompt_id');

  let imageMeta = null;
  for (let i = 0; i < 240; i++) {
    await sleep(1000);
    const hRes = await fetch(`${comfyUrl}/history/${encodeURIComponent(promptId)}`);
    if (!hRes.ok) continue;
    const history = await hRes.json();
    const record = history[promptId];
    if (!record) continue;
    if (record.status?.status_str === 'error') {
      throw new Error(`ComfyUI execution error: ${JSON.stringify(record.status?.messages || []).slice(0, 400)}`);
    }
    for (const nodeOut of Object.values(record.outputs || {})) {
      if (Array.isArray(nodeOut.images) && nodeOut.images.length > 0) {
        imageMeta = nodeOut.images[0];
        break;
      }
    }
    if (imageMeta) break;
  }

  if (!imageMeta) throw new Error('ComfyUI keyframe generation timed out (240s)');

  const viewUrl =
    `${comfyUrl}/view?filename=${encodeURIComponent(imageMeta.filename)}` +
    `&subfolder=${encodeURIComponent(imageMeta.subfolder || '')}` +
    `&type=${encodeURIComponent(imageMeta.type || 'output')}`;
  const imgRes = await fetch(viewUrl);
  if (!imgRes.ok) throw new Error(`Failed to fetch ComfyUI output (${imgRes.status})`);
  const buf = Buffer.from(await imgRes.arrayBuffer());

  const keyframesDir = path.join(getProjectDir(projectId), 'keyframes');
  fs.mkdirSync(keyframesDir, { recursive: true });
  const suffix = field === 'endKeyframePath' ? '_end' : '_start';
  const tag = refImageName ? 'comfy_faceid' : 'comfy';
  const fileName = `${sanitizeSlug(shotId)}${suffix}_${tag}_${Date.now().toString(36)}.png`;
  const destAbs = path.join(keyframesDir, fileName);
  fs.writeFileSync(destAbs, buf);

  const relPath = toWorkspaceRelative(destAbs);
  shot[field] = relPath;
  saveProject(project);

  return {
    promptId,
    relPath,
    absPath: destAbs,
    bytes: buf.length,
    faceIdEnabled: Boolean(refImageName),
    faceRefImage: refImageName || null,
    shot,
    project,
  };
}
