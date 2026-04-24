# Architecture Overview: Typography Motion Suite

This document outlines the technical design and processing workflow of the suite, focusing on the specialized logic that ensures 1:1 parity between real-time previews and exported video.

## 1. High-Level Workflow
```mermaid
graph TD
    A[User Input: Audio + JSON] --> B(Project State: renderer.js)
    B --> C{Real-time Preview}
    B --> D{Export Pipeline}
    
    subgraph "Real-time Preview (DOM)"
        C1[Subtitles: Flex/Absolute DIVs]
        C2[Visualizer: Reactive DIVs]
        C3[Entrance/Exit: CSS Transitions]
    end
    
    subgraph "Export Pipeline (Baking)"
        D1[Generate .ASS Script]
        D2[Bake Typography: \an7 + \pos Manual Alignment]
        D3[Bake Visualizer: Vector Drawing Macros \p1]
        D4[FFmpeg: libass Filter]
    end
    
    C -->|Playback| PreviewWindow
    D -->|Render| FinalVideo.mp4
```

---

## 2. Core Components

### A. The Parity Engine (DOM vs. ASS)
To avoid the "jumping" and "drift" typical of web-to-video tools, we use a **Pivot-Lock Strategy**:
- **DOM**: Elements are parented to a `#video-container` that mirrors the video resolution. We use percentage-based positioning (`top: 90%`) combined with `translate(-50%, -100%)` to lock the pivot point.
- **ASS**: We bypass standard alignment (`\an1-9`) which renderers calculate differently. Instead, we force `\an7` (Top-Left) and explicitly calculate `\pos(x,y)` and `\org(x,y)` for every element. This ensures the scaling and rotation origin is pixel-perfect between your screen and the render.

### B. Audio Visualizer Engine ([src/lib/audioVisualizer.js](file:///home/trexx/D_Drive/projects/subtitle_composer/src/lib/audioVisualizer.js))
The visualizer is a "dual-personality" engine:
1. **Preview Mode**: It creates a set of DIVs and manipulates their `transform: scaleY()` in the `requestAnimationFrame` loop by sampling audio amplitude at 25fps.
2. **Baking Mode**: It generates thousands of `Dialogue` lines in the ASS file. Each bar is coordinate-shifted manually and contains a massive stream of `\t` (transform) tags that drive `\fscy` (scale Y). We use **Delta-Encoding** (only writing tags if amplitude changes >1%) to keep file sizes manageable.

### C. The Font System
- **Extraction**: `main.js` uses a robust `fc-scan` system to extract the "Truthful" family and style name from imported font files.
- **Mapping**: The UI generates `@font-face` rules for the browser and maps those exact names to the `Style: Default` section of the ASS header, ensuring no font substitution occurs during export.

### D. Export & FFmpeg
- **Filter Complex**: We use a sophisticated filter chain:
    - `[0:v]subtitles`: Renders the baked `.ass` script.
    - `fontsdir`: Points FFmpeg to our local asset folder so custom fonts work without system installation.
    - `original_size`: Synchronizes the virtual resolution (`PlayResX/Y`) with the output frame size.

---

## 3. Data Processing Loop

1. **Input**: Audio and word-level JSON are linked.
2. **Simulation**: The [getPeakAt(t)](file:///home/trexx/D_Drive/projects/subtitle_composer/src/renderer.js#1179-1185) function provides amplitude data on-demand to both the UI and the Exporter.
3. **Serialization**: [generateAssContent()](file:///home/trexx/D_Drive/projects/subtitle_composer/src/renderer.js#4086-4304) transforms the high-level project state (timings, positions, effects) into a low-level vector script.
4. **Execution**: `ipcRenderer.invoke('export-video')` hands off the heavy lifting to the Node side, which manages the FFmpeg lifecycle and progress reporting.
