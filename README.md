# 🎬 SubTitle Composer: Professional Typography NLE

A high-fidelity, professional-grade typography video editor designed for high-engagement social media content (9:16 mobile-first). Built on Electron with a surgical focus on typographic precision and seamless NLE workflows.

---

## 🚀 Key Features

- **Professional NLE Interface**: Native timeline with playhead management, audio waveform visualization, and real-time canvas preview. 
- **Advanced Typography Engine**: Surgical control over font-scaling, rotation, multi-layer coloring (Text, Background, Shadow), and dynamic **Wrap Width (%)** for beautiful multiline layouts.
- **Smart .ASS Support**: Full support for Substation Alpha (.ASS) imports, including **Karaoke-style word highlighting** and mid-sentence color overrides.
- **High-Fidelity Rendering**: FFmpeg-powered final video exports with high-accuracy font embedding and bit-accurate color preservation.
- **Synchronized Resource Workflow**: Decoupled "Stage-then-Commit" asset management mirror professional software like Davinci Resolve.
- **Multi-Ratio Canvas**: Default 9:16 aspect ratio with support for 1:1, 4:5, and more, optimized for modern social platforms.

## 🛠️ Technical Stack

- **Framework**: Electron.js
- **Audio Engine**: WaveSurfer.js (Real-time waveform and playhead sync)
- **Aesthetic Center**: iro.js (Multi-layer professional color management)
- **Processing Engine**: FFmpeg (Final Output & Watermarking)

## 📦 Setup & Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (v16 or higher)
- **FFmpeg**: Must be globally installed and accessible via your system PATH.

### Installation
1. **Clone the Repo**:
   ```bash
   git clone <repository-url>
   cd subtitle_composer
   ```
2. **Install Libraries**:
   ```bash
   npm install
   ```
3. **Launch Workspace**:
   ```bash
   npm start
   ```

## 🎨 Workflow Guide

1. **Project Initiation**: Load your primary video/audio via the Project Actions.
2. **Dialogue Import**: Load .SRT or .ASS files. Choose "Overwrite Styles" for a fresh look or disable it to preserve original karaoke highlighting.
3. **Typography Design**: Select segments on the timeline. Use the Design Tab to adjust **Wrap Width**, scale, and rotation.
4. **Color Mastering**: Use the multi-tab picker to define Primary, Shadow, and **Highlight** (Karaoke) colors.
5. **Final Render**: Hit **Export Video** to generate your professional, high-impact subtitle movie.

---

## 📄 License
MIT | Created for professional typography artists and social media creators.
