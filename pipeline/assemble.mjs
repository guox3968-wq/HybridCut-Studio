import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  getProjectDir,
  loadConfig,
  loadProject,
  resolveWorkspacePath,
  saveProject,
  toWorkspaceRelative,
} from './paths.mjs';

function runProc(cmd, args, onLog) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      if (onLog) onLog(text);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      if (onLog) onLog(text);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr, code });
      else reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-800)}`));
    });
  });
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

function formatAssTime(sec) {
  const totalCs = Math.max(0, Math.round(sec * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function generateAssSubtitles(shots, destAssPath, width = 1080, height = 1920) {
  const fontName = process.platform === 'win32' ? 'Microsoft YaHei' : 'Sans';
  const header = `[Script Info]
Title: HybridCut Studio Subtitles
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Hook,${fontName},72,&H0000EAFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,2,0,1,5,2,2,60,60,360,1
Style: Dialogue,${fontName},52,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,1,0,1,4,2,2,70,70,220,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const lines = [header];
  let cursor = 0;
  let hasAnySubtitle = false;
  for (const shot of shots) {
    const dur = Math.max(1, Number(shot.durationSec || 4));
    const start = cursor + 0.15;
    const end = cursor + dur - 0.15;
    if (shot.subtitle && shot.subtitle.trim()) {
      hasAnySubtitle = true;
      lines.push(
        `Dialogue: 1,${formatAssTime(start)},${formatAssTime(end)},Hook,,0,0,0,,${escapeAssText(shot.subtitle.trim())}`
      );
    }
    if (shot.dialogue && shot.dialogue.trim()) {
      hasAnySubtitle = true;
      lines.push(
        `Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Dialogue,,0,0,0,,${escapeAssText(shot.dialogue.trim())}`
      );
    }
    cursor += dur;
  }
  fs.writeFileSync(destAssPath, lines.join('\n') + '\n', 'utf8');
  return hasAnySubtitle;
}

export async function assembleProject(projectId, options = {}, onLog = () => {}) {
  const cfg = loadConfig();
  const project = loadProject(projectId);
  const projDir = getProjectDir(projectId);
  const exportsDir = path.join(projDir, 'exports');
  const tempDir = path.join(exportsDir, '_tmp_clips');
  fs.mkdirSync(exportsDir, { recursive: true });
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });

  const width = cfg.videoDefaults?.width || 1080;
  const height = cfg.videoDefaults?.height || 1920;
  const fps = project.fps || cfg.videoDefaults?.fps || 24;
  const crf = cfg.videoDefaults?.crf || 18;
  const burnSubtitles = options.burnSubtitles !== false;

  const shots = (project.shots || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  if (shots.length === 0) throw new Error('Project has no shots to assemble');

  onLog(`[HybridCut] Starting assembly for "${project.title}" (${shots.length} shots, ${width}x${height} @ ${fps}fps)\n`);

  const normalizedClips = [];
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const dur = Math.max(1, Number(shot.durationSec || 4));
    const clipOut = path.join(tempDir, `${String(i + 1).padStart(2, '0')}_${shot.id}.mp4`);
    const videoAbs = shot.videoClipPath ? resolveWorkspacePath(shot.videoClipPath) : null;
    const keyframeAbs = shot.keyframePath ? resolveWorkspacePath(shot.keyframePath) : null;
    const audioAbs = shot.audioPath ? resolveWorkspacePath(shot.audioPath) : null;

    if (videoAbs && fs.existsSync(videoAbs)) {
      onLog(`  [${shot.id}] Normalizing video clip (${shot.tier}-Tier): ${path.basename(videoAbs)}\n`);
      const vf = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p,setsar=1`;
      const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', videoAbs];
      if (audioAbs && fs.existsSync(audioAbs)) {
        args.push('-i', audioAbs);
      } else {
        args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
      }
      args.push(
        '-t', String(dur), '-vf', vf,
        '-map', '0:v:0',
        '-map', audioAbs && fs.existsSync(audioAbs) ? '1:a:0' : '0:a:0?',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
        '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '224k',
        '-shortest', clipOut
      );
      try {
        await runProc('ffmpeg', args);
      } catch {
        const fallbackArgs = [
          '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
          '-i', videoAbs,
          '-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
          '-t', String(dur), '-vf', vf, '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
          '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '224k', clipOut,
        ];
        await runProc('ffmpeg', fallbackArgs);
      }
      normalizedClips.push(clipOut);
    } else if (keyframeAbs && fs.existsSync(keyframeAbs)) {
      onLog(`  [${shot.id}] Rendering Ken Burns motion from keyframe (${shot.tier}-Tier): ${path.basename(keyframeAbs)}\n`);
      const totalFrames = Math.round(dur * fps);
      const zoomExpr = i % 2 === 0 ? 'min(zoom+0.0008,1.09)' : 'if(eq(on,1),1.08,max(zoom-0.0008,1.0))';
      const vf = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps},format=yuv420p,setsar=1`;

      const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', String(dur), '-i', keyframeAbs];
      if (audioAbs && fs.existsSync(audioAbs)) {
        args.push('-i', audioAbs);
      } else {
        args.push('-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
      }
      args.push(
        '-t', String(dur), '-vf', vf, '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
        '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '224k', clipOut
      );
      await runProc('ffmpeg', args);
      normalizedClips.push(clipOut);
    } else {
      onLog(`  [${shot.id}] Skipped (no video clip or keyframe image attached)\n`);
    }
  }

  if (normalizedClips.length === 0) {
    throw new Error('No playable clips or keyframes found. Attach at least one keyframe or video first.');
  }

  const concatListPath = path.join(tempDir, 'concat.txt');
  fs.writeFileSync(
    concatListPath,
    normalizedClips.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n',
    'utf8'
  );

  const cleanMasterPath = path.join(exportsDir, `${project.id}_clean.mp4`);
  const finalMasterPath = path.join(exportsDir, `${project.id}_1080p.mp4`);
  const mobilePreviewPath = path.join(exportsDir, `${project.id}_mobile.mp4`);
  const assPath = path.join(exportsDir, `${project.id}_subtitles.ass`);
  const qaSheetPath = path.join(exportsDir, `${project.id}_qa_sheet.jpg`);
  const qaLogPath = path.join(exportsDir, `${project.id}_qa_report.json`);

  onLog(`[HybridCut] Stitching ${normalizedClips.length} normalized clips into BT.709 master...\n`);
  await runProc('ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', concatListPath,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
    '-color_range', 'tv', '-color_primaries', 'bt709', '-colorspace', 'bt709', '-color_trc', 'bt709',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-b:a', '224k',
    '-movflags', '+faststart', cleanMasterPath,
  ]);

  const hasSubs = generateAssSubtitles(shots, assPath, width, height);

  if (burnSubtitles && hasSubs) {
    onLog('[HybridCut] Burning dual-layer ASS subtitles (Yellow Hook + White Dialogue)...\n');
    const assFilterPath = assPath.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1\\:');
    try {
      await runProc('ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
        '-i', cleanMasterPath, '-vf', `ass='${assFilterPath}'`,
        '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
        '-color_range', 'tv', '-color_primaries', 'bt709', '-colorspace', 'bt709', '-color_trc', 'bt709',
        '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', finalMasterPath,
      ]);
    } catch (subErr) {
      onLog(`[WARN] libass filter unavailable (${subErr.message}); falling back to clean master.\n`);
      fs.copyFileSync(cleanMasterPath, finalMasterPath);
    }
  } else {
    fs.copyFileSync(cleanMasterPath, finalMasterPath);
  }

  onLog('[HybridCut] Generating 720p fast mobile preview...\n');
  await runProc('ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-i', finalMasterPath, '-vf', 'scale=720:1280:flags=lanczos,setsar=1',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '21', '-c:a', 'copy',
    '-movflags', '+faststart', mobilePreviewPath,
  ]);

  onLog('[HybridCut QA] Generating 3x3 contact sheet & running black/freeze/EBU R128 checks...\n');
  const probe = await runProc('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,sample_rate,channels',
    '-of', 'json', finalMasterPath,
  ]);
  const probeJson = JSON.parse(probe.stdout);
  const durationSec = Number(probeJson.format?.duration || 1);

  const sampleFps = Math.max(0.1, 9 / Math.max(durationSec, 1));
  await runProc('ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-i', finalMasterPath,
    '-vf', `fps=${sampleFps.toFixed(4)},scale=240:426:flags=lanczos,tile=3x3:padding=4:color=0x161B26`,
    '-frames:v', '1', '-q:v', '2', qaSheetPath,
  ]);

  const qaAnalysis = await runProc('ffmpeg', [
    '-nostdin', '-hide_banner', '-i', finalMasterPath,
    '-af', 'ebur128=peak=true',
    '-vf', 'scale=216:384,blackdetect=d=0.1:pix_th=0.07,freezedetect=n=-50dB:d=0.8',
    '-f', 'null', '-',
  ]);

  const blackEvents = (qaAnalysis.stderr.match(/black_start:[^\r\n]+/g) || []).slice(0, 20);
  const freezeEvents = (qaAnalysis.stderr.match(/freeze_start:[^\r\n]+/g) || []).slice(0, 20);
  const loudnessSummary = (qaAnalysis.stderr.match(/I:\s+[-0-9.]+\s+LUFS/g) || []).slice(-1)[0] || 'N/A';

  const qaReport = {
    checkedAt: new Date().toISOString(),
    projectId: project.id,
    durationSec: Number(durationSec.toFixed(2)),
    sizeMB: Number(((Number(probeJson.format?.size || 0)) / (1024 * 1024)).toFixed(2)),
    streams: probeJson.streams,
    loudness: loudnessSummary,
    blackDetectCount: blackEvents.length,
    freezeDetectCount: freezeEvents.length,
    blackEvents,
    freezeEvents,
    outputs: {
      masterVideo: toWorkspaceRelative(finalMasterPath),
      cleanMaster: toWorkspaceRelative(cleanMasterPath),
      mobilePreview: toWorkspaceRelative(mobilePreviewPath),
      subtitlesAss: toWorkspaceRelative(assPath),
      qaSheet: toWorkspaceRelative(qaSheetPath),
    },
  };

  fs.writeFileSync(qaLogPath, JSON.stringify(qaReport, null, 2) + '\n', 'utf8');

  project.douyin = project.douyin || {};
  project.douyin.masterVideoPath = qaReport.outputs.masterVideo;
  project.douyin.mobilePreviewPath = qaReport.outputs.mobilePreview;
  project.lastQaReport = qaReport;
  saveProject(project);

  fs.rmSync(tempDir, { recursive: true, force: true });
  onLog(`[Done] Master exported: ${qaReport.outputs.masterVideo} (${qaReport.durationSec}s / ${qaReport.sizeMB} MB)\n`);
  return qaReport;
}
