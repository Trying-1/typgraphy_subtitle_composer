const { ipcRenderer } = require('electron');
window.ipcRenderer = ipcRenderer;
const fs = require('fs');
const path = require('path');
const WaveSurfer = require('wavesurfer.js');
const iro = require('@jaames/iro');

var wavesurfer;
var subtitles = [];
var jassubActive = false;
var jassubInstance = null;

// RenderStopwatch logic migrated to src/services/RenderStopwatch.js

// hasCollision migrated to src/services/TimelineMath.js
var minTrackCount = 6;
var markers = [];
var currentStartTime = null;
var isVideo = false;
var currentMediaPath = '';
var currentVideoPath = '';
var currentAudioPath = '';
var currentSubPath = '';
var viewportScale = 1.0; // Global scale for coordinate mapping
// Zoom Hotkeys (0 for min, 1 for max)
window.ShortcutManager.onKeyDown({ key: '0', preventDefault: false }, () => {
    if (zoomSlider) { zoomSlider.value = 1; zoomSlider.dispatchEvent(new Event('input')); }
});
window.ShortcutManager.onKeyDown({ key: '1', preventDefault: false }, () => {
    if (zoomSlider) { zoomSlider.value = 1000; zoomSlider.dispatchEvent(new Event('input')); }
});
window.ShortcutManager.onKeyDown({ key: '[', preventDefault: false }, () => {
    if (window.wavesurfer) {
        window.wavesurfer.setTime(0);
        if (window.mainVideo) window.mainVideo.currentTime = 0;
        const scrollWrapper = document.getElementById('timeline-scroll-wrapper');
        if (scrollWrapper) scrollWrapper.scrollLeft = 0;
        renderCanvas();
    }
});
window.ShortcutManager.onKeyDown({ key: ']', preventDefault: false }, () => {
    if (window.wavesurfer) {
        const duration = window.wavesurfer.getDuration();
        window.wavesurfer.setTime(duration);
        if (window.mainVideo) window.mainVideo.currentTime = duration;
        const scrollWrapper = document.getElementById('timeline-scroll-wrapper');
        if (scrollWrapper) scrollWrapper.scrollLeft = scrollWrapper.scrollWidth;
        renderCanvas();
    }
});
window.ShortcutManager.onKeyDown({ key: 'u', preventDefault: false }, () => {
    if (typeof resetSelectedSegmentsTiming === 'function') resetSelectedSegmentsTiming();
});

var isSKeyPressed = false;
var isRKeyPressed = false;

var currentColorLayer = 'text'; // 'text', 'bg', 'shadow', or 'canvas'
var globalCanvasColor = '#ffffff';
var lastRenderedVideoPath = null;
var canvasScale = 1.0;
var canvasOffsetX = 0;
var canvasOffsetY = 0;
var hasUserPannedOrZoomed = false; // Flag to track if we should auto-fit
var currentBgImagePath = null;
var currentBgPosX = 50;
var currentBgPosY = 50;
var backgrounds = []; // { id, start, end, path, x, y }
var videoSegments = []; // { id, path, start, end, x, y, scale, rotation }
// projectAssets moved to ProjectAssetsManager
var currentOutputDirectory = null;
var selectedSubtitleIds = [];
var selectedBackgroundId = null;
window.draggingAssetPath = null;

var groupInitialStates = [];
var isXKeyPressed = false;
var isYKeyPressed = false;
var hasUsedSKeyAction = false;
var hasUsedRKeyAction = false;
var hasUsedXKeyAction = false;
var hasUsedYKeyAction = false;
var isVideoSelected = false;
var audioEnvelope = null; // Decoded pcm data for reactivity
const pulseIntensitySlider = document.getElementById('pulse-intensity-slider');
const pulseIntensityInput = document.getElementById('pulse-intensity');


// DOM Elements
const loadAudioBtn = document.getElementById('load-audio-btn');
const importSubtitlesBtn = document.getElementById('import-subtitles-btn');
const clearSubtitlesProjBtn = document.getElementById('clear-subtitles-btn-proj');
const clearAudioBtn = document.getElementById('clear-audio-btn');
const exportSrtBtn = document.getElementById('export-srt-btn');
const exportAssBtn = document.getElementById('export-ass-btn');
const exportZipBtn = document.getElementById('export-zip-btn');

var mainVideo = document.getElementById('main-video');
const videoContainer = document.getElementById('video-container');
const canvasBg = document.getElementById('canvas-bg');
const guideV = document.getElementById('guide-v');
const guideH = document.getElementById('guide-h');

// --- JASSUB (WASM Libass) Initialization ---
// Migrated to src/services/JassubManager.js

const exportVideoBtn = document.getElementById('export-video-btn');
const playPauseBtn = document.getElementById('play-pause-btn');
const timelineSplitBtn = document.getElementById('timeline-split-btn');
const currentTimeEl = document.getElementById('current-time');
const totalDurationEl = document.getElementById('total-duration');
const zoomSlider = document.getElementById('zoom-slider');
const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
const clearMarkersBtn = document.getElementById('clear-markers-btn');
var projectDefaultFont = 'Milker';

// TimelineMath functions migrated to src/services/TimelineMath.js
const fontSelector = { value: 'Arial', addEventListener: () => {} }; 
const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
const clearSubtitlesBtn = document.getElementById('clear-subtitles-btn');
const timelineContainer = document.getElementById('timeline-container');
const timelineRuler = document.getElementById('timeline-ruler');
const markerLayer = document.getElementById('marker-layer');
var subtitleTrack = document.getElementById('subtitle-track');
var subtitleTrackContainer = document.getElementById('subtitle-track-container');
var videoTrack = document.getElementById('video-track');
var videoTrackContainer = document.getElementById('video-track-container');
const timelineScrollWrapper = document.getElementById('timeline-scroll-wrapper');

// Global Deselect on clicking empty timeline space
if (timelineScrollWrapper) {
    timelineScrollWrapper.addEventListener('mousedown', (e) => {
        // Only if clicking the wrapper itself (empty space)
        if (e.target === timelineScrollWrapper || e.target.id === 'timeline-container') {
            deselectAll();
        }
    });
}
const subtitleList = document.getElementById('subtitle-list');
const previewText = document.getElementById('preview-text');
const previewWrapBox = document.getElementById('preview-wrap-box');
const subFontOverride = document.getElementById('sub-font-chips');
const subPropsPanel = document.getElementById('sub-props-panel');
const subSizeInput = document.getElementById('sub-size');
const subSizeSlider = document.getElementById('sub-size-slider');
const subRotationInput = document.getElementById('sub-rotation');
const subRotationSlider = document.getElementById('sub-rotation-slider');
const resetRotationBtn = document.getElementById('reset-rotation-btn');
const subScaleSlider = document.getElementById('sub-scale-slider');
const subScaleInput = document.getElementById('sub-scale-input');
const resetScaleBtn = document.getElementById('reset-scale-btn');
const subPosXInput = document.getElementById('sub-pos-x');
const subPosXSlider = document.getElementById('sub-pos-x-slider');
const subPosYInput = document.getElementById('sub-pos-y');
const subPosYSlider = document.getElementById('sub-pos-y-slider');
const resetPosXBtn = document.getElementById('reset-pos-x-btn');
const resetPosYBtn = document.getElementById('reset-pos-y-btn');
const subShadowX = document.getElementById('sub-shadow-x');
const subShadowXInput = document.getElementById('sub-shadow-x-input');
const subShadowY = document.getElementById('sub-shadow-y');
const subShadowYInput = document.getElementById('sub-shadow-y-input');
const subShadowBlur = document.getElementById('sub-shadow-blur');
const subShadowBlurInput = document.getElementById('sub-shadow-blur-input');
const subShadowEnabled = document.getElementById('sub-shadow-enabled');
const subWrapInput = document.getElementById('sub-wrap');
const subWrapSlider = document.getElementById('sub-wrap-slider');
const subCaseChips = document.getElementById('sub-case-chips');
const subSpacingSlider = document.getElementById('sub-spacing-slider');
const subSpacingInput = document.getElementById('sub-spacing-input');
const subStrokeWidthSlider = document.getElementById('sub-stroke-width');
const subStrokeWidthInput = document.getElementById('sub-stroke-width-input');
const colorPalette = document.getElementById('color-palette');
const sidebarResizer = document.getElementById('sidebar-resizer');
const timelineResizer = document.getElementById('timeline-resizer');
const timelinePane = document.getElementById('timeline-pane');
const topRowPane = document.querySelector('.top-row-pane');
const sidebarSection = document.querySelector('.mapped-timeline-section');
const previewViewport = document.getElementById('preview-viewport');
const canvasZoomInBtn = document.getElementById('canvas-zoom-in');
const canvasZoomOutBtn = document.getElementById('canvas-zoom-out');
const canvasZoomResetBtn = document.getElementById('canvas-zoom-reset');
const canvasZoomValue = document.getElementById('canvas-zoom-value');
const renderModal = document.getElementById('render-modal');
const renderProgressBar = document.getElementById('render-progress-bar');
const renderPercentage = document.getElementById('render-percentage');
const renderStatus = document.getElementById('render-status');
const renderTimeStat = document.getElementById('render-time-stat');
const renderDetail = document.getElementById('render-detail');
const closeRenderModalBtn = document.getElementById('close-render-modal-btn');
const undoBtn = document.getElementById('undo-btn');
const redoBtn = document.getElementById('redo-btn');
var backgroundTrack = document.getElementById('background-track');
var backgroundTrackContainer = document.getElementById('background-track-container');
const bgPosXSlider = document.getElementById('bg-pos-x');
const newProjectBtn = document.getElementById('new-project-btn');
const bgPosYSlider = document.getElementById('bg-pos-y');
const bgPosControls = document.getElementById('bg-pos-controls');
const assetsList = document.getElementById('assets-list');
const assetDurInput = document.getElementById('asset-default-dur');
const assetFillBtn = document.getElementById('asset-fill-timeline-btn');
const assetReplaceSegmentBtn = document.getElementById('asset-replace-segment-btn');
const assetAddPlayheadBtn = document.getElementById('asset-add-playhead-btn');
const assetStatusEl = document.getElementById('asset-selection-status');
const importOverwriteToggle = document.getElementById('import-overwrite-styles');
const animEntranceChips = document.getElementById('anim-entrance-chips');
const animExitChips = document.getElementById('anim-exit-chips');
const animExitDurationInput = document.getElementById('anim-exit-duration');
const animDurationSlider = document.getElementById('anim-duration-slider');
const animDurationInput = document.getElementById('anim-duration');
const animKaraokePop = document.getElementById('anim-karaoke-pop');
// selected paths moved to ProjectAssetsManager
const resourceAddColorInput = document.getElementById('resource-add-color-input');

// Media Pool State
// Media Pool UI controls migrated to src/services/MediaPoolManager.js

// VideoAsset selection migrated
const ghostBlock = document.getElementById('ghost-block');
const importFontBtn = document.getElementById('import-font-btn');

// Initialize Managers
if (window.VideoTransformManager) {
    VideoTransformManager.init([
        'sub-pos-x', 'sub-pos-x-slider',
        'sub-pos-y', 'sub-pos-y-slider',
        'sub-scale-input', 'sub-scale-slider',
        'sub-rotation', 'sub-rotation-slider'
    ]);
}


// Workspace Interaction Logic migrated to src/services/WorkspaceInteractionManager.js

// Initialize Wavesurfer
// MediaManager functions migrated to src/services/MediaManager.js

// Timeline sync and scrolling logic migrated to src/services/TimelineSyncManager.js

// Subtitle Logic
// Subtitle Logic (Active/Target resolution and selection syncing)
// Migrated to src/services/SelectionManager.js

// --- GLOBAL STYLING ENGINE ---
// Playback synchronization and preview updates migrated to src/services/playback/PlaybackSyncEngine.js

// Rendering track engines migrated to src/services/timeline/

// --- Track Context Menu ---
// Migrated to src/services/ContextMenuManager.js


// --- Asset Drop Management ---
// Migrated to src/services/AssetDropManager.js


// deselectAll function migrated to src/services/SelectionManager.js

// --- Subtitle Sidebar/List Management ---
// Migrated to src/services/SidebarManager.js

// --- Marker Management ---
// Migrated to src/services/MarkerManager.js

// Drag and Drop Logic for Mapping
var lastTimingSelection = null;

const waveformContainer = document.getElementById('waveform-container');

// Mapping Drop Listeners for both waveform and tracks
// Migrated to src/services/TimelineDragMapping.js

// Background addition utilities migrated to ProjectAssetsManager

// Mouse Wheel Zoom & Scroll
// Mouse wheel event logic migrated to src/services/TimelineSyncManager.js


// Migrated to src/services/ImportManager.js



// Event Listeners

// Top menu and asset actions migrated to src/services/TopMenuActions.js

// replaceCurrentSegment migrated to ProjectAssetsManager

// splitSelectedSegment migrated to src/services/MacroManager.js


// Deselection Listener: Click outside blocks to clear
[timelineContainer, subtitleTrack, backgroundTrack, document.getElementById('overlay-track'), document.getElementById('audio-track')].forEach(container => {
    if (!container) return;
    container.addEventListener('mousedown', (e) => {
        // ONLY clear if we click the track background directly, or the gutter labels
        // This prevents Waveform or Ruler clicks from clearing selection!
        const isSelf = e.target === container;
        const isGutter = e.target.classList.contains('track-gutter-label');
        
        if (!isSelf && !isGutter) return;

        if (e.button === 0) {
            selectedSubtitleIds = [];
            selectedBackgroundId = null;
            if (window.OverlayManager) window.OverlayManager.deselect();
            renderSubtitleTrack();
            renderSubtitleList();
            updatePreview(wavesurfer.getCurrentTime());
            
            // Hide props panel if no active sub
            const time = wavesurfer.getCurrentTime();
            const activeSub = getActivePrimarySub(time);
            if (!activeSub) subPropsPanel.classList.remove('visible');
        }
    });
});

// Track visibility toggles migrated to src/services/TrackVisibilityManager.js

// MACRO: Staircase Stack Migrated to src/services/MacroManager.js


bgPosXSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    const activeBG = backgrounds.find(bg => wavesurfer.getCurrentTime() >= bg.start && wavesurfer.getCurrentTime() <= bg.end);
    if (activeBG) {
        activeBG.x = val;
    } else {
        currentBgPosX = val;
    }
    updatePreview(wavesurfer.getCurrentTime());
});

bgPosYSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    const activeBG = backgrounds.find(bg => wavesurfer.getCurrentTime() >= bg.start && wavesurfer.getCurrentTime() <= bg.end);
    if (activeBG) {
        activeBG.y = val;
    } else {
        currentBgPosY = val;
    }
    updatePreview(wavesurfer.getCurrentTime());
});

// Subtitle and project clear actions migrated to src/services/TopMenuActions.js

// Playback UI controls (playPauseBtn, zoomSlider, aspectRatioSelector) migrated to src/services/PlaybackControls.js

// updateCanvasSize migrated to src/services/CanvasManager.js

// Sidebar Tab Switching logic migrated to src/services/SidebarTabController.js

// initOverlayControls and syncDesignTabToOverlay migrated to src/services/OverlayControlsManager.js

// renderProjectAssets migrated to ProjectAssetsManager

// Keyboard Shortcuts
var isQDown = false;

window.ShortcutBindings.init();

// Keyboard shortcuts migrated to src/services/ShortcutBindings.js

// Export Logic
// Migrated SRT/ASS/ZIP Export UI to ExportController.js




if (window.AudioTimelineManager) {
    window.AudioTimelineManager.onUpdate = (segments) => {
        ipcRenderer.invoke('save-audio-segments', segments);
    };
}

// Migrated Video Export to ExportController.js

// NEW: Start Fresh Project
// New project action migrated to src/services/TopMenuActions.js

// Migrated Modal Close to ExportController.js




// --- Typography and Color Picker Logic ---
// Migrated to src/services/ColorPickerManager.js

// Sidebar Property Bindings migrated to src/services/SidebarPropertyBindings.js


// Render Progress modal bindings migrated to src/services/ExportController.js

// History API Bindings Migrated to src/services/HistoryBindings.js

// Layout and Alignment Bindings migrated to src/services/LayoutBindings.js

// Initial Setup
document.addEventListener('DOMContentLoaded', async () => {
    // Application config load migrated to src/services/AppInitializer.js
    if (window.AppInitializer) {
        await window.AppInitializer.init();
    }

    // Overlay controls migrated to src/services/OverlayControlsManager.js
});

// Font logic migrated to src/services/FontManager.js


// Media loader and auto-importers migrated to src/services/MediaManager.js

// Auto Import Logic migrated to ImportManager.js

// updateProjectFilesUI migrated to ProjectAssetsManager

// Video Track Rendering migrated to src/services/timeline/VideoTrackRenderer.js

// syncMultiSegmentVideo migrated to src/services/playback/PlaybackSyncEngine.js

// Import font logic migrated to src/services/TopMenuActions.js
// --- Render Settings: Preset Chips Logic ---
document.addEventListener('DOMContentLoaded', () => {
    // Audio Properties UI mapped via src/services/AudioPropertiesPanel.js

    // Render Settings Chips logic migrated to RenderSettingsManager.js
});

// Render Settings Logic Migrated to RenderSettingsManager.js

// --- Project Save & Load ---
// Migrated to src/services/ProjectIOManager.js
