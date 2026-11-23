<p align="center">
  <img src="public/icons/icon.png" width="128" height="128" alt="Mathlib App Icon">
</p>

# Mathlib - AI Math Knowledge Base, Problem Solver & Mistake Notebook

> A modern mathematics learning platform designed for junior high school curricula, integrating photo problem solving, step-by-step AI explanation, mistake notebook management, variation practice, interactive SVG dynamic animations, and exam paper generation.

[简体中文](README.md) | **English**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub Release](https://img.shields.io/github/v/release/Magic-Turtlecn/Mathlib?include_prereleases)](https://github.com/Magic-Turtlecn/Mathlib/releases)
[![Build Status](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml/badge.svg)](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml)
[![CI](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/ci.yml/badge.svg)](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/ci.yml)
[![GitHub Repo stars](https://img.shields.io/github/stars/Magic-Turtlecn/Mathlib?style=social)](https://github.com/Magic-Turtlecn/Mathlib)

Mathlib is an intelligent mathematical study assistant powered by multimodal Large Language Models (LLMs). Whether for self-study, tutoring, or classroom preparation, simply take a photo or paste a problem: AI instantly extracts formulas, delivers step-by-step solutions, identifies error causes, and categorizes problems into a comprehensive curriculum knowledge tree.

---

### 💻 Desktop Out-of-the-Box (Recommended)

For personal and offline-first use, Mathlib provides a dedicated **Windows Desktop Application (EXE)**:
- **Zero Configuration**: Built-in local backend and lightweight SQLite database. No Docker or Node.js environment required.
- **Ready Out of the Box (No Login Needed)**: Launch the app to directly enter the main workspace. No registration or password prompt required.
- **Seamless Auto-Update**: Checks for new versions on startup with smooth incremental background updates, or manually via `Alt` → **Help** → **Check for Updates...**.
- **100% Local Data Privacy**: All notebooks and problem records are stored locally on your machine and preserved across updates.

📥 **Download**: Visit [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases) to download:
- **Installer**: `Mathlib-Win-Setup-<version>-x64.exe` (Recommended, supports silent auto-update and upgrade)
- **Portable**: `Mathlib-Win-Portable-<version>-x64.exe` (Single green executable, extract and run)

---

## 🖼️ Feature Previews

**Notebook & Filtering**: View problem summaries, difficulty stars, and knowledge tags in one place. Filter by grade, semester, mastery status, and difficulty level. Search via 6-character short IDs or print in bulk.

![Notebook Cards and Filtering](doc/screenshots/en/notebook.png)

<details>
<summary><strong>📷 Input Methods: Photo Upload, Clipboard Paste & Duplicate Detection</strong></summary>

Upload images, paste screenshots from clipboard (`Ctrl/Cmd+V`), or input text directly. Includes pre-import review and automatic similarity calculation to prevent duplicate entries.

![Input and Shortcuts](doc/screenshots/en/upload.png)

</details>

<details>
<summary><strong>📝 Formula Typesetting & SVG Figure Regeneration</strong></summary>

Mathematical expressions are rendered using KaTeX for crisp publication-quality formatting. AI extracts problem figures and redraws them as clean SVG vectors.

![Question Details and Math Formatting](doc/screenshots/en/question-detail.png)

</details>

<details>
<summary><strong>🎬 SVG Dynamic Animations: Step-by-Step Problem Solving</strong></summary>

For geometry proofs or algebraic reasoning, AI generates interactive step-by-step SVG animations with playback controls, progress scrubbing, and full-screen display.

![SVG Animated Explanation](doc/screenshots/en/svg-animation.png)

</details>

<details>
<summary><strong>🔄 Variation Practice & Ebbinghaus Review Cycles</strong></summary>

Generate similar practice problems targeting weak points. AI evaluates mastery probability from history and schedules reviews based on the Ebbinghaus forgetting curve.

![Practice History and Mastery Tracking](doc/screenshots/en/mastery-history.png)

</details>

---

## ✨ Key Features

### 1. Smart Input & Recognition
- **Versatile Input**: Supports mobile photo capture, clipboard paste, multi-crop batch import, and direct text/Markdown/LaTeX input.
- **Multimodal AI Solver**: Automatically recognizes questions, standard answers, step-by-step analysis, and mistake reasons while tagging curriculum topics.
- **Intelligent Duplicate Prevention**: Built-in similarity algorithm (default threshold 90%, customizable) groups repeated mistakes instead of duplicating records.
- **6-Character Short IDs**: Every question receives a unique ID, printed on physical papers for quick offline-to-online lookups.

### 2. Deep Pedagogical Assistance
- **Professional Math Typography**: Full KaTeX equation rendering (`$...$`, `$$...$$`) with AI-assisted one-click LaTeX syntax repair.
- **Vectorized SVG Diagrams**: AI reconstructs fuzzy image figures into clear, scalable SVG vector drawings.
- **Interactive GeoGebra & SVG Animations**: Supports dynamic geometry demonstrations and SMIL-based step-by-step problem-solving animations.
- **Curriculum-Standard Difficulty Rating**: Rates problems from 1 to 5 stars according to Olympiad and middle school standard examination levels.

### 3. Systematic Review Workflow
- **Targeted Variation Exercises**: Real-time generation of comparable problems with automated AI grading.
- **Mastery Estimation Algorithm**: Tracks retention progress across practice history (`To Review`, `Reviewing`, `Mastered`).
- **Ebbinghaus Memory Scheduling**: Smart intervals (1, 2, 4, 7, 15, 30 days) highlight "Due Today" review items on the dashboard.
- **Exam Builder & Export**: Select problems by tag or notebook to generate clean A4 exam papers, exportable to HTML or PDF with answer keys.

---

## 🚀 Deployment & Quick Start

### Option 1: Windows Desktop (Recommended for Individual Users ⭐⭐⭐⭐⭐)
1. Go to [Releases](https://github.com/Magic-Turtlecn/Mathlib/releases).
2. Download `Mathlib-Win-Setup-<version>-x64.exe` and run the installer.
3. Open the app to start using immediately without login. Enter your AI API Key in **Settings** to activate AI features.
4. Automatic update notifications will trigger on startup, or press `Alt` to access **Help** → **Check for Updates...**.

### Option 2: Docker Container (Recommended for Private Servers / NAS ⭐⭐⭐⭐)
Ideal for Synology, QNAP, fnOS, or cloud Linux servers for multi-device access.

```bash
# 1. Create data directories
mkdir -p mathlib/data mathlib/config
cd mathlib

# 2. Run container (supports linux/amd64 and linux/arm64)
docker run -d --name mathlib \
  --restart always \
  -p 3000:3000 \
  -e NEXTAUTH_SECRET="$(openssl rand -base64 32)" \
  -v "$(pwd)/data:/app/data" \
  -v "$(pwd)/config:/app/config" \
  ghcr.io/magic-turtlecn/mathlib:latest
```

Or run via Docker Compose:
```yaml
services:
  mathlib:
    image: ghcr.io/magic-turtlecn/mathlib:latest
    container_name: mathlib
    restart: always
    ports:
      - "3000:3000"
    environment:
      - NEXTAUTH_SECRET=your_random_secret_here
    volumes:
      - ./data:/app/data
      - ./config:/app/config
```

### Option 3: Global npm Package
```bash
npm install -g wrong-notebook
mathlib --port 3000
```

### Option 4: Local Source Code Development
```bash
# 1. Clone repository
git clone https://github.com/Magic-Turtlecn/Mathlib.git
cd Mathlib

# 2. Install dependencies
npm ci

# 3. Setup environment & database
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/rebuild-system-tags.ts

# 4. Start local development server
npm run dev
```

---

## ⚙️ Supported AI Providers

Configure your model keys in the web UI under **Settings** without restarting the service.

| Provider | Recommended Model | Notes |
|:---|:---|:---|
| **Google Gemini** | `gemini-3.8-flash` | Highly recommended; excellent vision analysis and SVG drafting |
| **Anthropic Claude** | `claude-sonnet-5-5` | Exceptional reasoning, code execution, and structured generation |
| **MiniMax** | `MiniMax-M3.1-Flash` | Fast official multimodal endpoint |
| **Zhipu GLM** | `glm-5.3-flash` | Multimodal model via official platform API |
| **DeepSeek** | `deepseek-flash` | High-accuracy mathematical deduction |
| **Kimi (Moonshot)** | `kimi-k3` | Large context window handling complex documents |
| **OpenAI / Compatible** | `gpt-6.1-sol` / Custom | Compatible with third-party OpenAI-compatible endpoints |
| **Azure OpenAI** | Custom Deployments | Specify custom Azure endpoint and deployment name |

> **Requirement**: Models must support image vision inputs (multimodal) and handle structured SVG code output.

---

## 🛠️ Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router) + [React 19](https://react.dev/) + TypeScript
- **Desktop Runtime**: [Electron](https://www.electronjs.org/) + `electron-builder` + `electron-updater` (Incremental blockmap updates)
- **Database**: [SQLite](https://www.sqlite.org/) + [Prisma 5](https://www.prisma.io/) (Automated migrations)
- **UI & Styling**: Tailwind CSS v4 + Radix UI + KaTeX Math Engine
- **Test Suite**: Vitest (Unit & Integration) + Playwright (E2E)

---

## 📚 Documentation

- [Full Packaging Guide (INSTALL_PACKAGES.md)](doc/INSTALL_PACKAGES.md)
- [Release Guide (release-guide.md)](doc/release-guide.md)
- [HTTPS Setup for Screen Capture (HTTPS_SETUP.md)](doc/HTTPS_SETUP.md)
- [Time Zone Configuration (TIME_ZONE.md)](doc/TIME_ZONE.md)
- [Contributor & Architecture Guidelines (AGENTS.md)](AGENTS.md)

---

## 🤝 Contributing & License

- Licensed under the [MIT License](LICENSE).
- Issues and Pull Requests are welcome!
