# Subtitle Composer - Development Progress & Architecture

A high-performance, visual subtitle synchronization tool built with **Electron**, **Wavesurfer.js**, and **Tailwind-inspired CSS**.

## 🚀 Current Progress: Core Features
As of March 12, 2026, the application is fully functional for professional subtitle workflows.

### 1. Visual Timeline & Audio Synchronization
- **Waveform Rendering**: High-fidelity audio peaks using `Wavesurfer.js`.
- **A/V Sync**: Frame-perfect tracking between the waveform playhead and the video preview.
- **Ruler System**: Adaptive timestamps that scale dynamically with zoom levels.
- **Markers**: Visual yellow "needles" (dropped with `M`) for pinning specific audio cues.

### 2. Sentence Pool Workflow
- **Unmapped Pool**: A staging area for your script/sentences.
- **Bulk Mapping**: The "Map All" feature places every sentence onto the timeline sequentially starting from the playhead.
- **Drag & Drop**: Manual placement of sentences from the pool directly onto the waveform.

### 3. Multi-Track Subtitle Editor
- **Overlap Handling**: Automatic vertical stacking. If two subtitles overlap in time, the second one moves to a new row below.
- **Interactive Blocks**: 
  - Drag the center to move the position.
  - Drag the edges to resize duration.
  - Real-time duration labels (e.g., `2.34s`) on every block.
- **Order Labels**: Sequential numbering (1, 2, 3...) on both the timeline and the list for easy reference.

### 4. Advanced Controls
- **Mouse Wheel Logic**:
  - **Scroll**: Move Playhead (Seek).
  - **Shift + Scroll**: Pan Timeline (Horizontal Scroll).
  - **Ctrl + Scroll**: Zoom In/Out.
- **Shortcuts**: 
  - `Space`: Play/Pause.
  - `Arrows`: Seek 2s.
  - `Shift + Arrows`: Fine seek 0.5s.
  - `M`: Drop Marker.
  - `Alt + S/E`: Mark custom timing for the next drag-drop.

---

## 🛠 How We Implemented It

### Architecture
- **Main Process (`main.js`)**: Handles window creation, file dialogs, and persistent configuration saving (`config.json` in UserData).
- **Renderer Process (`renderer.js`)**: Manages the `Wavesurfer` instance, coordinate-to-time math for the timeline, and all DOM interactions.
- **Styling (`style.css`)**: Uses a layered approach (Ruler > Waveform > Tracks > Markers) to ensure no visual overlaps.

### Key Logic: Multi-Track Stacking
The overlap logic uses a "Track Allocation" algorithm:
1. Sort all subtitles by `start_time`.
2. For each subtitle, find the first available row where its `start_time` is greater than the previous block's `end_time`.
3. If no row is available, create a new row.
4. Update the container height dynamically based on the number of rows.

---

## ➕ How to Add New Features

### 1. Adding UI Elements
- Add the HTML to `@/home/trexx/D_Drive/projects/subtitle_composer/src/index.html`.
- Add styling to `@/home/trexx/D_Drive/projects/subtitle_composer/src/style.css`.
- Target the element in `@/home/trexx/D_Drive/projects/subtitle_composer/src/renderer.js` using `document.getElementById()`.

### 2. Adding IPC (Inter-Process Communication)
- If the feature needs to save data or touch the OS (like file saving):
  - Register a handler in `@/home/trexx/D_Drive/projects/subtitle_composer/main.js` using `ipcMain.handle()`.
  - Call it from `@/home/trexx/D_Drive/projects/subtitle_composer/src/renderer.js` using `ipcRenderer.invoke()`.

### 3. Adding Timeline Interactions
- If adding a new mouse/keyboard interaction, look at the `window.addEventListener('keydown')` or `timelineContainer.addEventListener('wheel')` blocks in `@/home/trexx/D_Drive/projects/subtitle_composer/src/renderer.js`.

---

## 📝 Recent Task Completion
- [x] Fixed A/V Sync lag.
- [x] Implemented Multi-Track stacking.
- [x] Added Order Labels and Duration labels.
- [x] Fixed Marker visibility and scroll-sync.
- [x] Added "Clear" management buttons for Pool, Subtitles, and Markers.
- [x] Added **Import Subtitles** feature supporting both **JSON** and **SRT** formats.
- [x] Optimized **Layout**: Moved Mapped Subtitles to the top left and reduced video preview to the top right for a more professional workspace.
- [x] Added **Transcription Helper**: Standalone Python script (`scripts/transcribe.py`) using **Faster-Whisper** and **FFmpeg** to automatically extract audio from video and generate compatible JSON/ASS files.
- [x] Added **JSON to ASS Converter**: Separate utility (`scripts/json_to_ass.py`) for quick file format conversion with HD styling.
