const state = {
  overview: null,
  project: null,
  filterTier: 'ALL',
  activeJobId: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mediaUrl(relPath) {
  if (!relPath) return '';
  return `/media?path=${encodeURIComponent(relPath)}`;
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function switchTab(tabName) {
  $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

function showBanner(html, isError = false) {
  const el = $('#action-banner');
  el.innerHTML = html;
  el.style.borderColor = isError ? 'rgba(239,68,68,0.6)' : 'rgba(79,140,255,0.5)';
  el.style.background = isError ? 'rgba(239,68,68,0.14)' : 'rgba(79,140,255,0.14)';
  el.classList.remove('hidden');
}

async function copyText(text, label = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    showBanner(`✓ ${esc(label)}`);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showBanner(`✓ ${esc(label)}`);
  }
}

function calcFlowCredits(shots, budget) {
  let total = 0;
  for (const s of shots) {
    if (s.tier !== 'S') continue;
    total +=
      s.flowMode === 'quality'
        ? Number(budget.creditsPerQualityClip || 100)
        : Number(budget.creditsPerFastClip || 20);
  }
  return total;
}

async function loadOverview(preferredProjectId = null) {
  const data = await api('/api/overview');
  state.overview = data;

  const cfg = data.config;
  $('#studio-title').textContent = `${cfg.studioName || 'HybridCut Studio'} · 混合算力短剧制片台`;
  $('#hardware-line').textContent = `Local-First Hybrid Compute · http://127.0.0.1:${cfg.port || 3777} (LAN Mobile Preview Ready)`;

  const sel = $('#project-select');
  if (data.projects.length === 0) {
    sel.innerHTML = '<option value="">暂无在制工程（请从选题台账一键立项）</option>';
    state.project = null;
  } else {
    sel.innerHTML = data.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.title)} (${p.shots?.length || 0}镜)</option>`)
      .join('');
    const targetId = preferredProjectId || state.project?.id || data.projects[0]?.id;
    if (targetId && data.projects.some((p) => p.id === targetId)) {
      sel.value = targetId;
      state.project = data.projects.find((p) => p.id === targetId);
    } else {
      state.project = data.projects[0];
    }
  }

  renderAll();
}

function renderAll() {
  renderModuleStrip();
  renderPatrolTab();
  renderKPIs();
  renderShots();
  renderCharacters();
  renderDeliverTab();
  renderPlaybooksTab();
}

function renderModuleStrip() {
  const mods = state.overview?.modules || [];
  $('#module-strip').innerHTML = mods
    .map(
      (m) => `
      <div class="mod-card">
        <div class="mod-head">
          <span style="display:flex;align-items:center;"><span class="dot ${esc(m.state)}"></span>${esc(m.name)}</span>
          <span class="mod-badge">${esc(m.badge)}</span>
        </div>
        <div class="mod-detail" title="${esc(m.detail)}">
          ${m.link ? `<a href="${esc(m.link)}" target="_blank">${esc(m.detail)} ↗</a>` : esc(m.detail)}
        </div>
      </div>`
    )
    .join('');
}

function renderPatrolTab() {
  const patrol = state.overview?.patrol || {};
  const records = patrol.records || [];

  $('#patrol-meta').textContent = patrol.syncedAt
    ? `最近更新：${patrol.syncedAt.replace('T', ' ').slice(0, 19)} ｜ 候选爆款选题 ${records.length} 条`
    : `内置种子选题 ${records.length} 条`;

  $('#link-patrol-sheet').href = patrol.spreadsheetUrl || '#';
  $('#link-patrol-folder').href = patrol.keyframesFolderUrl || '#';

  const grid = $('#patrol-cards');
  if (!records.length) {
    grid.innerHTML = '<div class="empty-box">选题台账暂无记录。</div>';
    return;
  }

  grid.innerHTML = records
    .map(
      (r, idx) => `
      <article class="patrol-card">
        <div class="patrol-top">
          <div>
            <span class="pill pill-S">${esc(r.category || '爆款选题')}</span>
            <h3 class="patrol-title" style="margin-top:6px;">${esc(r.topic)}</h3>
          </div>
          <span class="muted" style="white-space:nowrap;">${esc(r.patrolTime || '')}</span>
        </div>

        <div class="metric-row">
          ${r.rank ? `<span class="metric-chip">热榜 #${esc(r.rank)}</span>` : ''}
          ${r.heat ? `<span class="metric-chip">热度 ${esc(r.heat)}w+</span>` : ''}
          ${r.likes ? `<span class="metric-chip">点赞 ${esc(r.likes)}</span>` : ''}
          <span class="metric-chip">状态：${esc(r.status || '可立项')}</span>
        </div>

        <p style="margin:0;font-size:13px;line-height:1.55;color:#cbd5e1;"><b>钩子与反转拆解：</b>${esc(r.analysis || '无')}</p>

        ${
          r.prompt
            ? `<div class="patrol-prompt"><b>首镜视觉重构 Prompt：</b><br/>${esc(r.prompt)}</div>`
            : ''
        }

        <div class="row-actions" style="margin-top:auto;">
          <button class="btn btn-primary btn-sm" data-launch-patrol="${idx}">一键立项并按 S/A/B 分流</button>
          ${r.prompt ? `<button class="btn btn-ghost btn-sm" data-copy-patrol="${idx}">复制首镜词</button>` : ''}
        </div>
      </article>`
    )
    .join('');

  grid.querySelectorAll('[data-copy-patrol]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = records[Number(btn.dataset.copyPatrol)];
      if (r) copyText(r.prompt, `已复制「${r.topic}」提示词`);
    });
  });

  grid.querySelectorAll('[data-launch-patrol]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const r = records[Number(btn.dataset.launchPatrol)];
      if (!r) return;
      const res = await api('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: r.topic,
          series: r.category || '9:16 反转短剧',
          shotCount: 6,
          sourceUrl: r.sourceUrl || '',
          analysis: r.analysis || '',
          seedPrompt: r.prompt || '',
        }),
      });
      await loadOverview(res.project.id);
      switchTab('storyboard');
      showBanner(`✓ 已一键立项并完成 S/A/B 省额度路由：<b>${esc(res.project.title)}</b>`);
    });
  });
}

function renderKPIs() {
  const p = state.project;
  const budget = state.overview?.config?.flowProBudget || { monthlyCredits: 1000 };
  if (!p) {
    $('#kpi-flow-count').textContent = '0 镜';
    $('#kpi-flow-credits').textContent = `预计消耗 0 / ${budget.monthlyCredits} 额度`;
    $('#bar-flow-credits').style.width = '0%';
    $('#kpi-colab-count').textContent = '0 镜';
    $('#kpi-local-count').textContent = '0 镜';
    $('#kpi-progress').textContent = '0 / 0';
    $('#kpi-duration').textContent = '尚未选择在制工程';
    $('#bar-progress').style.width = '0%';
    return;
  }

  const shots = p.shots || [];
  const sShots = shots.filter((s) => s.tier === 'S');
  const aShots = shots.filter((s) => s.tier === 'A');
  const bShots = shots.filter((s) => s.tier === 'B');
  const passCount = shots.filter((s) => s.status === 'pass').length;
  const estCredits = calcFlowCredits(shots, budget);
  const totalSec = shots.reduce((acc, s) => acc + Number(s.durationSec || 0), 0);

  $('#kpi-flow-count').textContent = `${sShots.length} 镜`;
  $('#kpi-flow-credits').textContent = `预计消耗 ${estCredits} / ${budget.monthlyCredits} 云额度`;
  $('#bar-flow-credits').style.width = `${Math.min(100, Math.round((estCredits / Math.max(1, budget.monthlyCredits)) * 100))}%`;

  $('#kpi-colab-count').textContent = `${aShots.length} 镜`;
  $('#kpi-local-count').textContent = `${bShots.length} 镜`;

  $('#kpi-progress').textContent = `${passCount} / ${shots.length} 通过`;
  $('#kpi-duration').textContent = `总时长约 ${totalSec} 秒 · ${p.aspectRatio || '9:16'} ${p.resolution || '1080x1920'}`;
  $('#bar-progress').style.width = `${shots.length ? Math.round((passCount / shots.length) * 100) : 0}%`;
}

function buildFlowPromptForShot(shot) {
  const p = state.project;
  const chars = state.overview?.characters || [];
  const anchors = (shot.characters || [])
    .map((id) => chars.find((c) => c.id === id)?.anchorEn)
    .filter(Boolean);
  return [p.stylePrompt, ...anchors, shot.promptEn || shot.visualZh].filter(Boolean).join('\n\n');
}

function renderShots() {
  const grid = $('#shots-grid');
  const p = state.project;
  if (!p) {
    grid.innerHTML =
      '<div class="empty-box" style="grid-column:1/-1;">暂无在制短剧工程。请到「选题巡查台账」一键立项，或点击右上角「+ 新建短剧」。</div>';
    return;
  }

  const shots = (p.shots || [])
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .filter((s) => state.filterTier === 'ALL' || s.tier === state.filterTier);

  const tierNames = { S: 'S-Tier · 云高光', A: 'A-Tier · Colab', B: 'B-Tier · 本地GPU' };

  grid.innerHTML = shots
    .map((shot) => {
      const hasVideo = Boolean(shot.videoClipPath);
      const hasImg = Boolean(shot.keyframePath);
      const previewHtml = hasVideo
        ? `<video src="${mediaUrl(shot.videoClipPath)}" controls muted playsinline preload="metadata"></video><span class="thumb-tag">Video Clip</span>`
        : hasImg
          ? `<img src="${mediaUrl(shot.keyframePath)}" alt="${esc(shot.id)}" /><span class="thumb-tag">Keyframe</span>`
          : `<span class="empty-box" style="border:none;background:none;font-size:11px;">待绑定画面<br/>上传或本地生图</span>`;

      return `
      <article class="shot-card tier-${esc(shot.tier)}" data-shot-id="${esc(shot.id)}">
        <div class="shot-head">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span class="shot-id">${esc(shot.id)}</span>
            <input class="text-input shot-title-in" style="padding:3px 7px;font-size:12px;width:170px;" value="${esc(shot.title)}" />
          </div>
          <span class="pill pill-${esc(shot.tier)}">${tierNames[shot.tier] || shot.tier}</span>
        </div>

        <div class="shot-body">
          <div class="media-col">
            <div class="shot-thumb">${previewHtml}</div>
            <div class="upload-row">
              <label class="upload-label">传首帧<input type="file" accept="image/*" data-upload="keyframePath" /></label>
              <label class="upload-label">传尾帧<input type="file" accept="image/*" data-upload="endKeyframePath" /></label>
              <label class="upload-label">传视频<input type="file" accept="video/*" data-upload="videoClipPath" /></label>
              <label class="upload-label">传配音<input type="file" accept="audio/*" data-upload="audioPath" /></label>
            </div>
          </div>

          <div class="fields-col">
            <div class="field-inline">
              <label class="field-label">算力路由
                <select class="select-input compact f-tier">
                  <option value="S" ${shot.tier === 'S' ? 'selected' : ''}>S · Cloud Video</option>
                  <option value="A" ${shot.tier === 'A' ? 'selected' : ''}>A · Colab TTS/I2V</option>
                  <option value="B" ${shot.tier === 'B' ? 'selected' : ''}>B · Local ComfyUI</option>
                </select>
              </label>
              <label class="field-label">质检状态
                <select class="select-input compact f-status">
                  <option value="draft" ${shot.status === 'draft' ? 'selected' : ''}>待制作 (Draft)</option>
                  <option value="review" ${shot.status === 'review' ? 'selected' : ''}>待质检 (Review)</option>
                  <option value="pass" ${shot.status === 'pass' ? 'selected' : ''}>已通过 (Pass)</option>
                  <option value="redo" ${shot.status === 'redo' ? 'selected' : ''}>重制 (Redo)</option>
                </select>
              </label>
              <label class="field-label">时长(s)
                <input type="number" min="1" max="15" class="text-input f-dur" style="padding:5px 6px;" value="${Number(shot.durationSec || 4)}" />
              </label>
            </div>

            ${
              shot.tier === 'S'
                ? `<label class="field-label">云端视频模型档位 (Credit Control)
                    <select class="select-input compact f-flowmode">
                      <option value="fast" ${shot.flowMode !== 'quality' ? 'selected' : ''}>Fast Mode (低成本快出)</option>
                      <option value="quality" ${shot.flowMode === 'quality' ? 'selected' : ''}>Quality Mode (高光复杂物理运动)</option>
                    </select>
                  </label>`
                : ''
            }

            <label class="field-label">画面动作 / 角色对白
              <textarea class="shot-textarea f-dialogue" rows="2" placeholder="对白或镜头动作说明...">${esc(shot.dialogue || shot.visualZh)}</textarea>
            </label>

            <label class="field-label">顶部高亮钩子字幕 (ASS Hook Layer)
              <input class="text-input f-subtitle" style="padding:5px 8px;font-size:12px;" value="${esc(shot.subtitle)}" placeholder="烧录至顶层的黄字钩子字幕..." />
            </label>

            <label class="field-label">英文生图/生视频 Prompt
              <textarea class="shot-textarea f-prompt" rows="2" placeholder="English prompt for Veo / ComfyUI / Wan...">${esc(shot.promptEn)}</textarea>
            </label>
          </div>
        </div>

        <div class="shot-foot">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-local btn-sm btn-comfy-gen" title="调用本机 ComfyUI API (含 FaceID) 生成 1080×1920 关键帧">Comfy生图</button>
            <button class="btn btn-ghost btn-sm btn-copy-prompt">复制锁定词</button>
            <button class="btn btn-primary btn-sm btn-save-shot">保存</button>
          </div>
          <button class="btn btn-danger btn-sm btn-del-shot">删镜</button>
        </div>
      </article>`;
    })
    .join('');

  $$('.shot-card').forEach((card) => {
    const shotId = card.dataset.shotId;
    const getShot = () => state.project.shots.find((s) => s.id === shotId);

    const saveShot = async () => {
      const tier = card.querySelector('.f-tier').value;
      const patch = {
        title: card.querySelector('.shot-title-in').value.trim(),
        tier,
        engine: tier === 'S' ? 'flow_veo' : tier === 'B' ? 'local_motion' : 'colab_lipsync',
        flowMode: card.querySelector('.f-flowmode')?.value || (tier === 'S' ? 'fast' : 'none'),
        status: card.querySelector('.f-status').value,
        durationSec: Number(card.querySelector('.f-dur').value || 4),
        dialogue: card.querySelector('.f-dialogue').value,
        subtitle: card.querySelector('.f-subtitle').value,
        promptEn: card.querySelector('.f-prompt').value,
      };
      const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/shots/${encodeURIComponent(shotId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      state.project = res.project;
      renderAll();
      showBanner(`✓ 镜头 <b>${esc(shotId)}</b> 已更新`);
    };

    card.querySelector('.btn-save-shot').addEventListener('click', saveShot);
    card.querySelector('.f-tier').addEventListener('change', saveShot);
    card.querySelector('.f-status').addEventListener('change', saveShot);
    card.querySelector('.btn-comfy-gen').addEventListener('click', async () => {
      showBanner(`⚡ 正在调用本机 ComfyUI API 为 <b>${esc(shotId)}</b> 渲染 1080×1920 关键帧...`);
      try {
        const res = await api(
          `/api/projects/${encodeURIComponent(state.project.id)}/shots/${encodeURIComponent(shotId)}/comfy-generate`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ field: 'keyframePath' }),
          }
        );
        state.project = res.project;
        renderAll();
        showBanner(`✓ ComfyUI 关键帧已生成并自动挂载：<code>${esc(res.relPath)}</code>`);
      } catch (err) {
        showBanner(`ComfyUI 调用失败：${esc(err.message)}`, true);
      }
    });
    card.querySelector('.btn-copy-prompt').addEventListener('click', () => {
      copyText(buildFlowPromptForShot(getShot()), `已复制 ${shotId} 含角色锚定词的完整 Prompt`);
    });
    card.querySelector('.btn-del-shot').addEventListener('click', async () => {
      if (!confirm(`确定删除镜头 ${shotId}？`)) return;
      const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/shots/${encodeURIComponent(shotId)}`, {
        method: 'DELETE',
      });
      state.project = res.project;
      renderAll();
    });
    card.querySelectorAll('input[type="file"]').forEach((input) => {
      input.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const field = input.dataset.upload;
        showBanner(`正在导入 ${esc(file.name)} 至镜头 ${esc(shotId)}...`);
        const url = `/api/projects/${encodeURIComponent(state.project.id)}/shots/${encodeURIComponent(shotId)}/upload?field=${encodeURIComponent(field)}&filename=${encodeURIComponent(file.name)}`;
        const res = await api(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        });
        state.project = res.project;
        renderAll();
        showBanner(`✓ 已挂载素材：<code>${esc(res.relPath)}</code>`);
      });
    });
  });
}

function renderCharacters() {
  const chars = state.overview?.characters || [];
  const grid = $('#characters-grid');
  grid.innerHTML = chars
    .map((c) => {
      const thumbs = (c.refs || []).map((r) => `<img src="${mediaUrl(r)}" alt="${esc(c.name)}" loading="lazy" />`).join('');
      return `
      <div class="char-card">
        <div class="char-top">
          <img class="char-avatar" src="${mediaUrl(c.primaryRef)}" alt="${esc(c.name)}" />
          <div style="min-width:0;flex:1;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${esc(c.name)}</strong>
              <span class="pill pill-B">${esc(c.series || '通用')}</span>
            </div>
            <p class="muted" style="margin:6px 0;">${esc(c.role || '')}</p>
            <p style="font-size:12px;margin:4px 0;"><b>音色设定：</b>${esc(c.voiceProfile || '未设定')}</p>
            <p style="font-size:12px;margin:4px 0;color:#cbd5e1;"><b>外观锚定：</b>${esc(c.anchorZh || '')}</p>
          </div>
        </div>
        <div class="char-thumbs">${thumbs}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-ghost btn-sm" data-copy-en="${esc(c.id)}">复制英文锁脸 Prompt</button>
          <button class="btn btn-ghost btn-sm" data-copy-zh="${esc(c.id)}">复制中文外观锚定词</button>
        </div>
      </div>`;
    })
    .join('');

  grid.querySelectorAll('[data-copy-en]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = chars.find((x) => x.id === btn.dataset.copyEn);
      if (c) copyText(c.anchorEn || c.anchorZh, `已复制 ${c.name} 英文锚定词`);
    });
  });
  grid.querySelectorAll('[data-copy-zh]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = chars.find((x) => x.id === btn.dataset.copyZh);
      if (c) copyText(c.anchorZh || '', `已复制 ${c.name} 中文锚定词`);
    });
  });
}

function renderDeliverTab() {
  const p = state.project;
  const videoEl = $('#master-video');
  const emptyEl = $('#master-video-empty');

  if (!p) {
    $('#dy-title').value = '';
    $('#dy-caption').value = '';
    $('#dy-tags').value = '';
    videoEl.removeAttribute('src');
    videoEl.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    $('#qa-summary').innerHTML = '暂无在制工程。';
    $('#qa-sheet-wrap').classList.add('hidden');
  } else {
    const dy = p.douyin || {};
    $('#dy-title').value = dy.title || p.title || '';
    $('#dy-caption').value = dy.caption || '';
    $('#dy-tags').value = Array.isArray(dy.hashtags) ? dy.hashtags.join(' ') : '';
    const videoPath = dy.mobilePreviewPath || dy.masterVideoPath;
    if (videoPath) {
      videoEl.src = mediaUrl(videoPath);
      videoEl.classList.remove('hidden');
      emptyEl.classList.add('hidden');
    } else {
      videoEl.removeAttribute('src');
      videoEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
    }

    const qa = p.lastQaReport;
    if (qa) {
      $('#qa-summary').innerHTML = `
        <b>最近一次 FFmpeg 自动质检报告</b>（${esc(qa.checkedAt?.slice(0, 19).replace('T', ' '))}）<br/>
        时长：<b>${qa.durationSec}s</b> ｜ 体积：<b>${qa.sizeMB} MB</b> ｜ 综合响度：<code>${esc(qa.loudness)}</code><br/>
        黑屏检出：<b>${qa.blackDetectCount}</b> 处 ｜ 画面冻结检出：<b>${qa.freezeDetectCount}</b> 处`;
      if (qa.outputs?.qaSheet) {
        $('#qa-sheet-img').src = mediaUrl(qa.outputs.qaSheet) + '&t=' + Date.now();
        $('#qa-sheet-wrap').classList.remove('hidden');
      }
    } else {
      $('#qa-summary').innerHTML = '尚未对当前工程运行 FFmpeg 合片质检。点击分镜栏上方「3. 本地 FFmpeg 一键合片 + 质检」即可生成。';
      $('#qa-sheet-wrap').classList.add('hidden');
    }
  }

  const qList = state.overview?.publishQueue || [];
  $('#publish-queue-list').innerHTML = qList.length
    ? qList
        .map(
          (item) => `
        <div class="queue-item">
          <div><b>${esc(item.name)}</b> · <span class="muted">${esc(item.updatedAt.slice(0, 19).replace('T', ' '))}</span></div>
          <div class="muted">路径：<code>${esc(item.relPath)}</code></div>
          ${item.manifest ? `<div>状态：<code>${esc(item.manifest.status)}</code> ｜ 标题：${esc(item.manifest.title)}</div>` : ''}
        </div>`
        )
        .join('')
    : '<div class="muted">待发箱为空，成片导出后可一键打包至此处。</div>';
}

function renderPlaybooksTab() {
  const books = state.overview?.playbooks || [];
  $('#playbooks-list').innerHTML = books
    .map(
      (b, idx) => `
      <div class="playbook-item">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong>${esc(b.title)}</strong>
          <button class="btn btn-primary btn-sm" data-copy-book="${idx}">一键复制指令</button>
        </div>
        <pre>${esc(b.content)}</pre>
      </div>`
    )
    .join('');

  $$('[data-copy-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = books[Number(btn.dataset.copyBook)];
      if (b) copyText(b.content, `已复制指令模板：${b.title}`);
    });
  });

  const inbox = state.overview?.inboxDot || [];
  $('#dot-inbox-list').innerHTML = inbox.length
    ? inbox.map((f) => `<div class="queue-item"><b>${esc(f.name)}</b> <span class="muted">(${Math.max(1, Math.round(f.size / 1024))} KB)</span></div>`).join('')
    : '<div class="muted">暂无额外本地选题文件。</div>';

  const urls = state.overview?.urls || [];
  $('#lan-urls-box').innerHTML = urls.map((u) => `<div><a href="${esc(u)}" target="_blank">${esc(u)}</a></div>`).join('');
}

async function pollJob(jobId) {
  state.activeJobId = jobId;
  const logEl = $('#job-log');
  const timer = setInterval(async () => {
    try {
      const job = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
      logEl.textContent = (job.logs || []).join('') || '正在执行 FFmpeg...';
      logEl.scrollTop = logEl.scrollHeight;
      if (job.status === 'done') {
        clearInterval(timer);
        showBanner(`✓ 合片与自动质检完成！输出：<code>${esc(job.result?.outputs?.masterVideo)}</code>`);
        await loadOverview(state.project?.id);
      } else if (job.status === 'error') {
        clearInterval(timer);
        showBanner(`合片失败：${esc(job.error)}`, true);
      }
    } catch (err) {
      clearInterval(timer);
      showBanner(`轮询任务失败：${esc(err.message)}`, true);
    }
  }, 900);
}

$$('.tab-btn').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
$$('[data-close]').forEach((btn) => btn.addEventListener('click', () => $(`#${btn.dataset.close}`).classList.add('hidden')));

$('#project-select').addEventListener('change', (e) => {
  const id = e.target.value;
  state.project = state.overview.projects.find((p) => p.id === id) || null;
  renderAll();
});

$('#filter-tier').addEventListener('change', (e) => {
  state.filterTier = e.target.value;
  renderShots();
});

$('#btn-refresh-status').addEventListener('click', () => loadOverview(state.project?.id));
$('#btn-new-project').addEventListener('click', () => $('#modal-new-project').classList.remove('hidden'));

$('#btn-create-project-confirm').addEventListener('click', async () => {
  const title = $('#np-title').value.trim();
  if (!title) return alert('请输入短剧标题');
  const res = await api('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      series: $('#np-series').value.trim(),
      shotCount: Number($('#np-shots').value || 6),
      stylePrompt: $('#np-style').value.trim(),
    }),
  });
  $('#modal-new-project').classList.add('hidden');
  $('#np-title').value = '';
  await loadOverview(res.project.id);
  switchTab('storyboard');
  showBanner(`✓ 已创建短剧工程：<b>${esc(res.project.title)}</b>`);
});

$('#btn-open-settings').addEventListener('click', () => {
  const cfg = state.overview?.config || {};
  const b = cfg.flowProBudget || {};
  $('#cfg-comfy-url').value = cfg.comfyui?.url || 'http://127.0.0.1:8188';
  $('#cfg-drive-root').value = cfg.googleDriveLocalRoot || '';
  $('#cfg-drive-subdir').value = cfg.googleDriveHubSubdir || 'AIGC_Hub';
  $('#cfg-flow-monthly').value = b.monthlyCredits ?? 1000;
  $('#cfg-flow-fast').value = b.creditsPerFastClip ?? 20;
  $('#cfg-flow-quality').value = b.creditsPerQualityClip ?? 100;
  $('#cfg-flow-maxs').value = b.recommendedMaxSShotsPerEpisode ?? 3;
  $('#modal-settings').classList.remove('hidden');
});

$('#btn-save-settings').addEventListener('click', async () => {
  await api('/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      comfyui: { url: $('#cfg-comfy-url').value.trim() || 'http://127.0.0.1:8188' },
      googleDriveLocalRoot: $('#cfg-drive-root').value.trim(),
      googleDriveHubSubdir: $('#cfg-drive-subdir').value.trim(),
      flowProBudget: {
        monthlyCredits: Number($('#cfg-flow-monthly').value || 1000),
        creditsPerFastClip: Number($('#cfg-flow-fast').value || 20),
        creditsPerQualityClip: Number($('#cfg-flow-quality').value || 100),
        recommendedMaxSShotsPerEpisode: Number($('#cfg-flow-maxs').value || 3),
      },
    }),
  });
  $('#modal-settings').classList.add('hidden');
  await loadOverview(state.project?.id);
  showBanner('✓ 配置已保存至本地 config.json');
});

function requireProject() {
  if (!state.project) {
    showBanner('请先选择或新建一个短剧工程。', true);
    return false;
  }
  return true;
}

$('#btn-add-shot').addEventListener('click', async () => {
  if (!requireProject()) return;
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/shots`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tier: 'A', durationSec: 4 }),
  });
  state.project = res.project;
  renderAll();
});

$('#btn-export-flow').addEventListener('click', async () => {
  if (!requireProject()) return;
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/export/flow`, { method: 'POST' });
  const r = res.result;
  showBanner(`✓ 已导出 <b>S 级云端视频提交包</b>（${r.totalSShots} 镜，预计消耗 ${r.totalEstimatedCredits} 额度）：<code>${esc(r.guidePath)}</code>`);
});

$('#btn-export-colab').addEventListener('click', async () => {
  if (!requireProject()) return;
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/export/colab`, { method: 'POST' });
  const r = res.result;
  showBanner(`✓ 已导出 <b>A 级 Colab 任务包</b>（${r.aTierCount} 镜 + ${r.ttsCount} 条对白 TTS）：<code>${esc(r.packRelDir)}</code>`);
});

async function triggerMuseExport() {
  if (!requireProject()) return;
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/export/muse`, { method: 'POST' });
  const r = res.result;
  showBanner(`✓ 已生成待发审片交接包：<code>${esc(r.outRelDir)}</code>`);
  await loadOverview(state.project?.id);
}

$('#btn-export-muse').addEventListener('click', triggerMuseExport);
$('#btn-export-muse-2').addEventListener('click', triggerMuseExport);

$('#btn-assemble').addEventListener('click', async () => {
  if (!requireProject()) return;
  switchTab('deliver');
  $('#job-log').textContent = '正在启动本地 FFmpeg 合片与 EBU R128 / 黑屏质检...\n';
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}/assemble`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ burnSubtitles: true }),
  });
  pollJob(res.jobId);
});

$('#btn-save-douyin').addEventListener('click', async () => {
  if (!requireProject()) return;
  state.project.douyin = state.project.douyin || {};
  state.project.douyin.title = $('#dy-title').value.trim();
  state.project.douyin.caption = $('#dy-caption').value;
  state.project.douyin.hashtags = $('#dy-tags').value.trim().split(/\s+/).filter(Boolean);
  const res = await api(`/api/projects/${encodeURIComponent(state.project.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state.project),
  });
  state.project = res.project;
  showBanner('✓ 发布标题、文案与话题标签已保存');
});

$('#btn-add-char').addEventListener('click', () => $('#modal-new-char').classList.remove('hidden'));
$('#btn-save-char').addEventListener('click', async () => {
  const name = $('#nc-name').value.trim();
  if (!name) return alert('请填写角色名称');
  await api('/api/characters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      series: $('#nc-series').value.trim(),
      anchorZh: $('#nc-zh').value.trim(),
      anchorEn: $('#nc-en').value.trim(),
      voiceProfile: $('#nc-voice').value.trim(),
      primaryRef: $('#nc-ref').value.trim(),
    }),
  });
  $('#modal-new-char').classList.add('hidden');
  ['#nc-name', '#nc-series', '#nc-zh', '#nc-en', '#nc-voice', '#nc-ref'].forEach((s) => ($(s).value = ''));
  await loadOverview(state.project?.id);
  showBanner(`✓ 已添加角色卡：<b>${esc(name)}</b>`);
});

loadOverview().catch((err) => showBanner(`初始化失败：${esc(err.message)}`, true));
