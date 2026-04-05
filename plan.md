# PROJECT: Minimalist Subtitle Composer (Electron)

## 1. Development Environment Setup
* Initialize Project: `npm init -js`
* Install Dependencies: `npm install electron wavesurfer.js`
* Development Tool: `npm install --save-dev electron-reloader` (for hot-reloading)

## 2. File Structure
/subtitle-app
├── package.json
├── main.js              # Electron Window & System OS handling
├── src/
│   ├── index.html       # UI Layout (Preview & Timeline)
│   ├── style.css        # Custom Font definitions & UI skin
│   ├── renderer.js      # Timeline logic & Audio synchronization
│   └── fonts/           # Folder for your .ttf / .otf files
└── assets/              # Icons and UI images

## 3. Core Feature Implementation Logic

### Phase A: Audio & Waveform (The "Eyes")
* Use `wavesurfer.js` to render the audio file.
* Map the 'Scroll' event to the waveform so you can "scrub" through the audio precisely.
* Implement a "Zoom" slider to see word-level gaps in the waveform.

### Phase B: The Transcription Engine (The "Brain")
* Data Model: An Array of Objects `[{start, end, text, id}]`.
* Input Field: A persistent text area that pushes the current string into the Array.
* "Tap-to-Sync": 
    - Press [Space] to play.
    - Press [S] to mark 'Start Time' of current sentence.
    - Press [E] to mark 'End Time' and save the block.

### Phase C: Visual Preview (The "Look")
* CSS @font-face: Link your custom font to a `.preview-overlay` class.
* Real-time Update: A `requestAnimationFrame` loop that checks `audio.currentTime` against the Subtitle Array and updates the text on screen.

## 4. Keyboard Shortcuts (UX Priority)
* [Space]: Play/Pause.
* [Left/Right]: Seek +/- 2 seconds.
* [Ctrl + N]: New Subtitle Entry.
* [Ctrl + S]: Export to .SRT or .ASS (Advanced Substation Alpha).

## 5. Export Logic
* Convert the internal JS Array into a string format:
  1
  00:00:01,000 --> 00:00:04,000
  Your custom text here.
* Use Electron's `dialog.showSaveDialog` to save the file to the desktop.
