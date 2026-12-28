<div align="center">
  <img src="./docs/images/banner.svg" alt="HybridCut Studio Banner" width="100%" />

  <br /><br />

  <p>
    <a href="./README.md"><strong>简体中文</strong></a> &nbsp;|&nbsp;
    <a href="./README_EN.md">English</a>
  </p>

  <p>
    <a href="https://github.com/guox3968-wq/HybridCut-Studio/stargazers"><img src="https://img.shields.io/github/stars/guox3968-wq/HybridCut-Studio?style=flat-square&logo=github&color=4f8cff" alt="Stars" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" alt="MIT License" /></a>
    <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 18+" /></a>
    <img src="https://img.shields.io/badge/Dependencies-0%20npm%20packages-a855f7?style=flat-square" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/ComfyUI-FaceID%20%2B%20ESRGAN-f59e0b?style=flat-square" alt="ComfyUI Ready" />
    <img src="https://img.shields.io/badge/FFmpeg-BT.709%20%2B%20EBU%20R128-ec4899?style=flat-square" alt="FFmpeg QA" />
  </p>

  <h3>把好钢花在刀刃上：用 S / A / B 三级混合算力路由省下 75% 云端视频额度</h3>
  <sub>零第三方 npm 依赖 · 3秒本地极速启动 · 角色锁脸资产圣经 · 本机 ComfyUI API 直连 · FFmpeg 双层字幕合片与黑屏/响度自动质检</sub>
</div>

---

## 📖 为什么做 HybridCut Studio？

在制作 9:16 竖屏 AI 短剧或剧情短视频时，**如果每一镜都无脑丢给昂贵的云端旗舰视频模型（如 Google Veo、Seedance、Kling、Sora），一集 30–50 秒的短片动辄消耗数百点数（几十上百元），且大量额度浪费在静态对白和道具过场镜头上。**

**HybridCut Studio** 是一套**完全本地优先、零第三方 npm 依赖**的混合算力分镜路由与自动合片质检中控台：

- **🟣 S-Tier（云端旗舰视频 · 严控预算）**：每集仅分配 2–3 镜给前 3 秒黄金钩子或复杂物理高光动作，实时计算月度额度消耗并导出带角色参考图与完整锁脸词的标准提交包。
- **🟠 A-Tier（Colab / 开源 GPU · 零旗舰额度）**：将角色近景台词、情绪配音与对口型镜头一键打包为 `colab_job.json`，配合仓库内置的 `HybridCut_Colab_Worker.ipynb` 免费/低成本批量出片。
- **🟢 B-Tier（本机显卡 ComfyUI + 动态推镜 · 零额度）**：直连本机 `ComfyUI`（支持 `IP-Adapter FaceID Plus v2` 锁脸 + `RealESRGAN` 超分）一键生成 1080×1920 关键帧，并由本地 FFmpeg 自动渲染平滑 Ken Burns 推拉镜头。
- **🎬 一键 FFmpeg 广播级合片与自动质检**：自动统一为 `1080×1920 @ 24fps H.264 BT.709 + 48kHz AAC`，烧录**双层 ASS 字幕（顶层高亮钩子黄字 + 底层标准对白白字）**，同步输出 720p 手机秒开预览版、**3×3 抽帧质检九宫格**以及 **EBU R128 响度 / 黑屏 (`blackdetect`) / 冻帧 (`freezedetect`)** 检测报告。

---

## 🖼️ 实机界面预览

### 1. S / A / B 三级分镜算力路由与云额度实时护栏
![S/A/B Storyboard Dashboard](./docs/images/storyboard_dashboard.jpg)

### 2. FFmpeg 一键合片、3×3 抽帧接触表与 EBU R128 音画自动质检
![FFmpeg Assembly & QA Contact Sheet](./docs/images/qa_deliver.jpg)

---

## 🧩 混合算力流水线架构

```mermaid
flowchart LR
  Inbox["选题巡查台账\n_inbox_dot/"] --> Router["HybridCut 分镜总控\nS / A / B 算力路由"]
  Bible["角色资产圣经\n固定锁脸词 + 参考图"] --> Router
  Router -->|"S级: 2-3镜黄金钩子"| Cloud["云端旗舰视频\nVeo / Seedance / Kling"]
  Router -->|"A级: 近景台词/口型"| Colab["Colab 云端脚本\nTTS + LipSync 批量出片"]
  Router -->|"B级: 本地零成本出图"| Comfy["本机 ComfyUI API\nFaceID + RealESRGAN"]
  Cloud --> FFmpeg["本地 FFmpeg 自动合片引擎\nBT.709 + 双层ASS字幕 + Ken Burns"]
  Colab --> FFmpeg
  Comfy --> FFmpeg
  FFmpeg --> QA["自动质检报告\n3x3九宫格 + EBU R128响度 + 黑屏检测"]
```

---

## 🚀 30 秒极速启动（零 `npm install`）

本项目后端与前端完全基于 **Node.js 原生标准库** 构建，**没有任何第三方 `node_modules` 依赖**，彻底告别环境报错与依赖地狱。

### 环境要求
- **Node.js** `18.0+`（推荐 `20+`）
- **FFmpeg**（已加入系统 `PATH`，用于本地视频合片、双层字幕烧录与自动质检）
- *(可选)* **ComfyUI**（开启 API 模式默认监听 `http://127.0.0.1:8188`，用于本地一键锁脸生图）

### 一键运行

```bash
git clone https://github.com/guox3968-wq/HybridCut-Studio.git
cd HybridCut-Studio
node server.mjs
```

- Windows 用户可直接双击 `start_studio.bat`；macOS / Linux 用户可运行 `./start_studio.sh`。
- 浏览器访问：`http://127.0.0.1:3777`（同一 Wi-Fi 下手机可直接访问终端打印的局域网地址实时审片）。
- **开箱自带完整演示工程**：仓库内置 `雨夜霓虹咖啡馆 · 15秒悬疑反转样片 (Demo)`，启动后直接点击 **「3. 本地 FFmpeg 一键合片 + 质检」** 即可现场体验完整渲染与九宫格质检闭环！

---

## 📂 目录结构

```text
HybridCut-Studio/
├── server.mjs                  # 零依赖 HTTP + Range 流媒体 + 任务调度服务
├── config.example.json         # 默认安全配置模板（个人配置保存至未跟踪的 config.json）
├── pipeline/
│   ├── paths.mjs               # 跨平台路径解析与硬件自动探测
│   ├── comfy_client.mjs        # 本机 ComfyUI SDXL + IP-Adapter FaceID + 超分工作流调用
│   ├── exporters.mjs           # S级云视频清单 / A级 Colab 任务包 / 待发审片包导出器
│   └── assemble.mjs            # FFmpeg 9:16 标准化合片、双层 ASS 字幕与 EBU R128 质检引擎
├── public/                     # 原生暗黑电影感响应式 Web 界面（支持桌面与手机端）
├── colab/
│   └── HybridCut_Colab_Worker.ipynb  # 配套 Google Colab 批量 TTS 配音与视频合成笔记本
├── assets/                     # 角色资产圣经 JSON 与公开演示定妆图
├── projects/                   # 分集短剧工程目录（内置开箱可跑的 neon_rain_reversal_demo）
└── prompts/                    # 多智能体选题巡查与审片复盘标准 Prompt 模板
```

---

## 🔗 AIGC 创作工具链生态（姊妹开源项目）

| 项目 | 定位与核心解决痛点 | 端口 |
| :--- | :--- | :--- |
| **[HybridCut Studio](https://github.com/guox3968-wq/HybridCut-Studio)** *(本项目)* | **多镜头竖屏短剧混合算力路由 + FFmpeg 双层字幕合片与音画自动质检** | `3777` |
| **[FrameLock Studio](https://github.com/guox3968-wq/FrameLock-Studio)** *(强烈推荐搭配)* | **零上传本地目录直读 · 真人锁脸激光滑块/600%双屏同步缩放 AB 审片 · 提示词版本词级 Diff · ComfyUI 2x/4x 超分与抽帧工具箱** | `3788` |

---

## 💛 赞助支持与商务合作 (Sponsors & Enterprise)

HybridCut Studio 采用宽松的 **MIT 开源协议** 免费提供给所有独立创作者与开发者。欢迎算力云厂商、多模态 API 平台与短剧/电商团队洽谈合作：

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🚀 多模态视频 / 图像 API 合作伙伴虚位以待</strong><br />
      <sub>支持在此展示高性价比 Veo / Kling / Seedance / Flux 聚合 API 平台及专属体验金入口，精准触达高频 AIGC 视频开发者与短剧创作者。</sub>
    </td>
    <td width="50%" valign="top">
      <strong>🖥️ 云 GPU / ComfyUI 算力合作伙伴虚位以待</strong><br />
      <sub>支持接入一键拉起 ComfyUI / 对口型镜像的云端算力推荐位，为无本地大显存显卡的用户提供无缝云算力跳转。</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>👉 成为赞助商 / 预约团队私有化工作流定制 👈</strong></summary>

<br />

- **赞助展示**：支持 README 顶部黄金徽章、赞助商卡片及软件设置页默认推荐渠道接入。
- **团队私有化定制**：承接短剧工作室、电商换装团队、MCN 机构的 **人物锁脸管线、批量多语种配音字幕混剪、多模型 API 自动调度** 私有化部署与定制开发。
- **联系入口**：请直接在本仓库提交 [GitHub Issue](https://github.com/guox3968-wq/HybridCut-Studio/issues) 并附上 `[商务合作 / Sponsor]` 标签，我们会第一时间回复对接。

</details>

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。如果这个工具帮你省下了云端视频额度或理顺了短剧工作流，欢迎点亮右上角 **★ Star** 支持！
