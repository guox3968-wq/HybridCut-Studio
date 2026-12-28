<div align="center">
  <img src="./docs/images/banner.svg" alt="HybridCut Studio Banner" width="100%" />

  <br /><br />

  <p>
    <a href="./README.md">简体中文</a> &nbsp;|&nbsp;
    <a href="./README_EN.md"><strong>English</strong></a>
  </p>

  <p>
    <a href="https://github.com/guox3968-wq/HybridCut-Studio/stargazers"><img src="https://img.shields.io/github/stars/guox3968-wq/HybridCut-Studio?style=flat-square&logo=github&color=4f8cff" alt="Stars" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" alt="MIT License" /></a>
    <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 18+" /></a>
    <img src="https://img.shields.io/badge/Dependencies-0%20npm%20packages-a855f7?style=flat-square" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/ComfyUI-FaceID%20%2B%20ESRGAN-f59e0b?style=flat-square" alt="ComfyUI Ready" />
    <img src="https://img.shields.io/badge/FFmpeg-BT.709%20%2B%20EBU%20R128-ec4899?style=flat-square" alt="FFmpeg QA" />
  </p>

  <h3>Cut Cloud Video Credit Costs by 75% with S / A / B Hybrid-Compute Storyboard Routing</h3>
  <sub>Zero npm dependencies · 3-second local startup · Character Consistency Bible · Direct ComfyUI FaceID API · Automated FFmpeg Dual-Layer ASS Subtitles &amp; EBU R128 QA</sub>
</div>

---

## 📖 Overview

Generating every single shot of a 9:16 AI short drama on flagship cloud video APIs (Google Veo, Kling, Seedance, Sora) burns through monthly credit budgets on static dialogue and transition shots.

**HybridCut Studio** is a **local-first, zero-dependency Node.js production hub** that routes each shot to the most cost-effective compute tier and automates final broadcast-ready FFmpeg assembly and quality assurance:

- **🟣 S-Tier (Cloud Flagship Video · Budget Guard)**: Reserve expensive cloud credits strictly for the first 3-second hook and complex climax motion. Tracks live credit consumption against your monthly budget and bundles character anchor references + locked prompts.
- **🟠 A-Tier (Colab / Open-Weight GPU · Zero Cloud Video Credits)**: Exports dialogue and lip-sync shots into a structured `colab_job.json` paired with the bundled `HybridCut_Colab_Worker.ipynb` notebook for batch TTS + lip-sync rendering.
- **🟢 B-Tier (Local GPU ComfyUI + Dynamic Motion · Free)**: Connects directly to your local `ComfyUI` instance (`IP-Adapter FaceID Plus v2` + `RealESRGAN`) to render 1080×1920 keyframes and applies smooth local FFmpeg Ken Burns camera motion.
- **🎬 1-Click FFmpeg Master Assembly & Automated QA**: Normalizes heterogeneous clips to `1080×1920 @ 24fps H.264 BT.709 + 48kHz stereo AAC`, burns **dual-layer ASS subtitles** (top yellow hook + bottom dialogue), generates a 720p mobile preview, renders a **3×3 QA Contact Sheet**, and audits **EBU R128 loudness, black frames (`blackdetect`), and frozen frames (`freezedetect`)**.

---

## 🖼️ Screenshots

### 1. S / A / B Hybrid-Compute Storyboard Router & Credit Guard
![S/A/B Storyboard Dashboard](./docs/images/storyboard_dashboard.jpg)

### 2. Automated FFmpeg 9:16 Assembly, 3×3 Contact Sheet & EBU R128 QA
![FFmpeg Assembly & QA Contact Sheet](./docs/images/qa_deliver.jpg)

---

## 🚀 30-Second Quick Start (Zero `npm install`)

Built purely on Node.js built-in modules (`node:http`, `node:fs`, `node:child_process`) and vanilla ES modules — **0 third-party npm packages required**.

### Prerequisites
- **Node.js** `18.0+` (`20+` recommended)
- **FFmpeg** & `ffprobe` available in your system `PATH`
- *(Optional)* **ComfyUI** running locally (default `http://127.0.0.1:8188`) for 1-click local FaceID keyframe generation

### Run Locally

```bash
git clone https://github.com/guox3968-wq/HybridCut-Studio.git
cd HybridCut-Studio
node server.mjs
```

Open `http://127.0.0.1:3777` in your desktop or mobile browser (on the same Wi-Fi LAN). A complete playable demo episode (`neon_rain_reversal_demo`) is preloaded out of the box—click **"3. 本地 FFmpeg 一键合片 + 质检"** to run a live assembly and QA check immediately!

---

## 🔗 Sister Project in the Ecosystem

Pair **HybridCut Studio** with **[FrameLock Studio](https://github.com/guox3968-wq/FrameLock-Studio)** — a zero-upload character face-lock AB inspector featuring laser slider wipe, 600% synchronized dual zoom, token-level `.txt` prompt diffing, and 1-click ComfyUI 2x/4x upscaling.

---

## 💛 Sponsors & Custom Enterprise Pipelines

Interested in sponsoring **HybridCut Studio** (API / GPU cloud partner placements) or commissioning a custom private AIGC video/e-commerce pipeline? Open a [GitHub Issue](https://github.com/guox3968-wq/HybridCut-Studio/issues) with the `[Sponsor / Enterprise]` tag.

## 📄 License

Released under the [MIT License](./LICENSE). If HybridCut Studio saves you credits and production time, please consider giving it a **★ Star**!
