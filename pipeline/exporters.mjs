import fs from 'node:fs';
import path from 'node:path';
import {
  PUBLISH_QUEUE_DIR,
  copyDirRecursive,
  copyFileSafe,
  getProjectDir,
  loadCharacters,
  loadConfig,
  loadProject,
  resolveWorkspacePath,
  toWorkspaceRelative,
} from './paths.mjs';

function buildCharacterMap() {
  const { characters } = loadCharacters();
  const map = new Map();
  for (const c of characters) map.set(c.id, c);
  return map;
}

function estimateFlowCredits(shot, budget = {}) {
  if (shot.tier !== 'S') return 0;
  const mode = shot.flowMode || budget.defaultMode || 'fast';
  return mode === 'quality'
    ? Number(budget.creditsPerQualityClip || 100)
    : Number(budget.creditsPerFastClip || 20);
}

export function exportFlowPack(projectId) {
  const cfg = loadConfig();
  const project = loadProject(projectId);
  const charMap = buildCharacterMap();
  const projDir = getProjectDir(projectId);
  const packDir = path.join(projDir, 'exports', 'flow_pack');
  fs.rmSync(packDir, { recursive: true, force: true });
  fs.mkdirSync(packDir, { recursive: true });

  const sShots = (project.shots || []).filter((s) => s.tier === 'S');
  let totalEstimatedCredits = 0;
  const manifestItems = [];
  const mdLines = [
    `# Cloud Flagship Video (S-Tier) Submission Pack — ${project.title}`,
    '',
    `- Project ID: \`${project.id}\``,
    `- Aspect Ratio: \`${project.aspectRatio || '9:16'}\` (${project.resolution || '1080x1920'})`,
    `- Routed S-Tier Shots: **${sShots.length}** / ${(project.shots || []).length} total shots (remaining shots routed to Colab / Local GPU to save cloud credits)`,
    '',
    '---',
    '',
  ];

  for (const shot of sShots) {
    const shotDir = path.join(packDir, shot.id);
    fs.mkdirSync(shotDir, { recursive: true });
    const estCredits = estimateFlowCredits(shot, cfg.flowProBudget);
    totalEstimatedCredits += estCredits;

    const copiedFiles = { startFrame: null, endFrame: null, characterRefs: [] };

    if (shot.keyframePath) {
      const abs = resolveWorkspacePath(shot.keyframePath);
      if (abs && fs.existsSync(abs)) {
        const destName = `${shot.id}_start${path.extname(abs)}`;
        copyFileSafe(abs, path.join(shotDir, destName));
        copiedFiles.startFrame = `${shot.id}/${destName}`;
      }
    }
    if (shot.endKeyframePath) {
      const abs = resolveWorkspacePath(shot.endKeyframePath);
      if (abs && fs.existsSync(abs)) {
        const destName = `${shot.id}_end${path.extname(abs)}`;
        copyFileSafe(abs, path.join(shotDir, destName));
        copiedFiles.endFrame = `${shot.id}/${destName}`;
      }
    }

    const anchorsEn = [];
    for (const cid of shot.characters || []) {
      const c = charMap.get(cid);
      if (!c) continue;
      if (c.anchorEn) anchorsEn.push(c.anchorEn);
      if (c.primaryRef) {
        const refAbs = resolveWorkspacePath(c.primaryRef);
        if (refAbs && fs.existsSync(refAbs)) {
          const destName = `ref_${c.id}${path.extname(refAbs)}`;
          copyFileSafe(refAbs, path.join(shotDir, destName));
          copiedFiles.characterRefs.push(`${shot.id}/${destName}`);
        }
      }
    }

    const fullPrompt = [
      project.stylePrompt || '',
      ...anchorsEn,
      shot.promptEn || shot.visualZh || '',
    ]
      .filter(Boolean)
      .join('\n\n');

    fs.writeFileSync(path.join(shotDir, `${shot.id}_prompt.txt`), fullPrompt + '\n', 'utf8');

    const flowMethod =
      copiedFiles.startFrame && copiedFiles.endFrame
        ? 'First-Last Frame I2V (Start + End Anchors)'
        : copiedFiles.startFrame
          ? 'Image-to-Video (Start Keyframe)'
          : 'Subject-Reference Video (Character Ingredients)';

    manifestItems.push({
      shotId: shot.id,
      title: shot.title,
      durationSec: shot.durationSec,
      flowMode: shot.flowMode || cfg.flowProBudget?.defaultMode || 'fast',
      estimatedCredits: estCredits,
      recommendedFlowMethod: flowMethod,
      files: copiedFiles,
      promptFile: `${shot.id}/${shot.id}_prompt.txt`,
      prompt: fullPrompt,
    });

    mdLines.push(`## ${shot.id} | ${shot.title} (${shot.durationSec}s · ${shot.flowMode || 'fast'} · ~${estCredits} credits)`);
    mdLines.push('');
    mdLines.push(`- **Recommended Mode**: ${flowMethod}`);
    mdLines.push(`- **Assets**: Start \`${copiedFiles.startFrame || 'none'}\` | End \`${copiedFiles.endFrame || 'none'}\` | Character Refs \`${copiedFiles.characterRefs.join(', ') || 'none'}\``);
    mdLines.push('');
    mdLines.push('```text');
    mdLines.push(fullPrompt);
    mdLines.push('```');
    mdLines.push('');
  }

  const monthlyBudget = cfg.flowProBudget?.monthlyCredits || 1000;
  mdLines.splice(5, 0, `- Estimated Cloud Credits: **${totalEstimatedCredits} / ${monthlyBudget}**`);

  const manifest = {
    schema: 'hybridcut-flow-pack-v1',
    generatedAt: new Date().toISOString(),
    projectId: project.id,
    projectTitle: project.title,
    aspectRatio: project.aspectRatio || '9:16',
    totalSShots: sShots.length,
    totalEstimatedCredits,
    monthlyBudget,
    shots: manifestItems,
  };

  fs.writeFileSync(path.join(packDir, 'flow_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(packDir, 'FLOW_SUBMISSION_GUIDE.md'), mdLines.join('\n'), 'utf8');

  return {
    packDir,
    packRelDir: toWorkspaceRelative(packDir),
    totalSShots: sShots.length,
    totalEstimatedCredits,
    manifestPath: toWorkspaceRelative(path.join(packDir, 'flow_manifest.json')),
    guidePath: toWorkspaceRelative(path.join(packDir, 'FLOW_SUBMISSION_GUIDE.md')),
  };
}

export function exportColabPack(projectId) {
  const cfg = loadConfig();
  const project = loadProject(projectId);
  const charMap = buildCharacterMap();
  const projDir = getProjectDir(projectId);
  const packDir = path.join(projDir, 'exports', 'colab_pack');
  fs.rmSync(packDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(packDir, 'input'), { recursive: true });
  fs.mkdirSync(path.join(packDir, 'output'), { recursive: true });

  const allShots = project.shots || [];
  const aShots = allShots.filter((s) => s.tier === 'A');
  const voiceShots = allShots.filter((s) => (s.dialogue || '').trim().length > 0);

  const jobs = [];
  for (const shot of aShots) {
    let copiedKeyframe = null;
    if (shot.keyframePath) {
      const abs = resolveWorkspacePath(shot.keyframePath);
      if (abs && fs.existsSync(abs)) {
        const name = `${shot.id}_keyframe${path.extname(abs)}`;
        copyFileSafe(abs, path.join(packDir, 'input', name));
        copiedKeyframe = `input/${name}`;
      }
    }
    const primaryChar = (shot.characters || []).map((id) => charMap.get(id)).find(Boolean);
    jobs.push({
      shotId: shot.id,
      title: shot.title,
      engine: shot.engine || 'colab_lipsync',
      durationSec: shot.durationSec || 4,
      keyframe: copiedKeyframe,
      speaker: shot.dialogueSpeaker || (primaryChar ? primaryChar.name : 'Narrator'),
      voiceProfile: primaryChar ? primaryChar.voiceProfile : 'Natural neutral voice',
      dialogue: shot.dialogue || '',
      promptEn: shot.promptEn || '',
      expectedOutputVideo: `output/${shot.id}.mp4`,
      expectedOutputAudio: `output/${shot.id}.wav`,
    });
  }

  const ttsScript = voiceShots.map((s) => ({
    shotId: s.id,
    speaker: s.dialogueSpeaker || 'Character',
    text: s.dialogue,
    durationSec: s.durationSec || 4,
    outputWav: `output/${s.id}_tts.wav`,
  }));

  const jobManifest = {
    schema: 'hybridcut-colab-job-v1',
    generatedAt: new Date().toISOString(),
    projectId: project.id,
    projectTitle: project.title,
    resolution: project.resolution || '1080x1920',
    fps: project.fps || 24,
    aTierJobs: jobs,
    allDialogueTts: ttsScript,
    instructions:
      `Upload to Google Drive AIGC_Hub/03_colab_jobs/${project.id}/ and run colab/HybridCut_Colab_Worker.ipynb.`,
  };

  fs.writeFileSync(path.join(packDir, 'colab_job.json'), JSON.stringify(jobManifest, null, 2) + '\n', 'utf8');

  let mirroredToDrive = null;
  if (cfg.googleDriveLocalRoot && fs.existsSync(cfg.googleDriveLocalRoot)) {
    const driveDest = path.join(
      cfg.googleDriveLocalRoot,
      cfg.googleDriveHubSubdir || 'AIGC_Hub',
      '03_colab_jobs',
      project.id
    );
    copyDirRecursive(packDir, driveDest);
    mirroredToDrive = driveDest;
  }

  return {
    packDir,
    packRelDir: toWorkspaceRelative(packDir),
    aTierCount: jobs.length,
    ttsCount: ttsScript.length,
    manifestPath: toWorkspaceRelative(path.join(packDir, 'colab_job.json')),
    mirroredToDrive,
  };
}

export function exportMusePublishPack(projectId) {
  const cfg = loadConfig();
  const project = loadProject(projectId);
  const projDir = getProjectDir(projectId);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const bundleName = `${stamp}_${project.id}`;
  const outDir = path.join(PUBLISH_QUEUE_DIR, bundleName);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const douyin = project.douyin || {};
  const filesCopied = {};

  const localMaster = path.join(projDir, 'exports', `${project.id}_1080p.mp4`);
  const localMobile = path.join(projDir, 'exports', `${project.id}_mobile.mp4`);
  const masterSrc = fs.existsSync(localMaster) ? localMaster : resolveWorkspacePath(douyin.masterVideoPath || '');
  const mobileSrc = fs.existsSync(localMobile) ? localMobile : resolveWorkspacePath(douyin.mobilePreviewPath || '');
  const coverSrc = resolveWorkspacePath(douyin.coverPath || '');

  if (masterSrc && fs.existsSync(masterSrc)) {
    const name = `${project.id}_1080p.mp4`;
    copyFileSafe(masterSrc, path.join(outDir, name));
    filesCopied.masterVideo = name;
  }
  if (mobileSrc && fs.existsSync(mobileSrc)) {
    const name = `${project.id}_mobile_preview.mp4`;
    copyFileSafe(mobileSrc, path.join(outDir, name));
    filesCopied.mobilePreview = name;
  }
  if (coverSrc && fs.existsSync(coverSrc)) {
    const name = `${project.id}_cover${path.extname(coverSrc)}`;
    copyFileSafe(coverSrc, path.join(outDir, name));
    filesCopied.cover = name;
  }

  const hashtags = Array.isArray(douyin.hashtags) ? douyin.hashtags.join(' ') : '';
  const captionBody = [douyin.caption || douyin.title || project.title, '', hashtags]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();

  fs.writeFileSync(path.join(outDir, 'publish_caption.txt'), captionBody + '\n', 'utf8');
  filesCopied.captionFile = 'publish_caption.txt';

  const manifest = {
    schema: 'hybridcut-publish-pack-v1',
    createdAt: new Date().toISOString(),
    status: 'pending_human_approval',
    platform: 'short_video_vertical',
    projectId: project.id,
    title: douyin.title || project.title,
    caption: captionBody,
    hashtags: douyin.hashtags || [],
    files: filesCopied,
  };

  fs.writeFileSync(path.join(outDir, 'publish_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  let mirroredToDrive = null;
  if (cfg.googleDriveLocalRoot && fs.existsSync(cfg.googleDriveLocalRoot)) {
    const driveDest = path.join(
      cfg.googleDriveLocalRoot,
      cfg.googleDriveHubSubdir || 'AIGC_Hub',
      '04_publish_queue',
      bundleName
    );
    copyDirRecursive(outDir, driveDest);
    mirroredToDrive = driveDest;
  }

  return {
    bundleName,
    outDir,
    outRelDir: toWorkspaceRelative(outDir),
    filesCopied,
    mirroredToDrive,
  };
}
