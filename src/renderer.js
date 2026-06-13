const { ipcRenderer } = require('electron');
window.ipcRenderer = ipcRenderer;
const fs = require('fs');
const path = require('path');
const WaveSurfer = require('wavesurfer.js');
const iro = require('@jaames/iro');

let wavesurfer;
let subtitles = [];

function formatFileSize(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

let renderStopwatch = null;
function startRenderStopwatch() {
    const startTime = Date.now();
    const timerEl = document.getElementById('live-timer');
    if (!timerEl) return;
    timerEl.textContent = '0.0s';
    renderStopwatch = setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000;
        timerEl.textContent = elapsed.toFixed(1) + 's';
    }, 100);
}

function stopRenderStopwatch() {
    if (renderStopwatch) clearInterval(renderStopwatch);
}

function hasCollision(subId, track, start, end, excludeIds = []) {
    return subtitles.some(s => 
        s.id !== subId && 
        !excludeIds.includes(s.id) &&
        (s.track ?? 0) === track && 
        !(end <= s.start || start >= s.end)
    );
}
let minTrackCount = 6;
let markers = [];
let currentStartTime = null;
let isVideo = false;
let currentMediaPath = '';
let currentVideoPath = '';
let currentAudioPath = '';
let currentSubPath = '';
let isDraggingText = false;
let isScalingText = false;
let isRotatingText = false;
let viewportScale = 1.0; // Global scale for coordinate mapping
let isPanningCanvas = false;
let isResizingSidebar = false;
let isResizingTimeline = false;
// Zoom Hotkeys (0 for min, 1 for max)
window.addEventListener('keydown', (e) => {
    // Ignore if typing in an input or textarea
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.key === '0') {
        if (zoomSlider) {
            zoomSlider.value = 1;
            zoomSlider.dispatchEvent(new Event('input'));
        }
    } else if (e.key === '1') {
        if (zoomSlider) {
            zoomSlider.value = 1000;
            zoomSlider.dispatchEvent(new Event('input'));
        }
    } else if (e.key === '[') {
        if (window.wavesurfer) {
            window.wavesurfer.setTime(0);
            if (window.mainVideo) window.mainVideo.currentTime = 0;
            const scrollWrapper = document.getElementById('timeline-scroll-wrapper');
            if (scrollWrapper) scrollWrapper.scrollLeft = 0;
            renderCanvas();
        }
    } else if (e.key === ']') {
        if (window.wavesurfer) {
            const duration = window.wavesurfer.getDuration();
            window.wavesurfer.setTime(duration);
            if (window.mainVideo) window.mainVideo.currentTime = duration;
            const scrollWrapper = document.getElementById('timeline-scroll-wrapper');
            if (scrollWrapper) scrollWrapper.scrollLeft = scrollWrapper.scrollWidth;
            renderCanvas();
        }
    } else if (e.key.toLowerCase() === 'u') {
        if (typeof resetSelectedSegmentsTiming === 'function') {
            resetSelectedSegmentsTiming();
        }
    }
});

let isSKeyPressed = false;
let isRKeyPressed = false;
let lastMouseY = 0;
let lastMouseX = 0;
let currentColorLayer = 'text'; // 'text', 'bg', 'shadow', or 'canvas'
let globalCanvasColor = '#ffffff';
let lastRenderedVideoPath = null;
let canvasScale = 1.0;
let canvasOffsetX = 0;
let canvasOffsetY = 0;
let hasUserPannedOrZoomed = false; // Flag to track if we should auto-fit
let currentBgImagePath = null;
let currentBgPosX = 50;
let currentBgPosY = 50;
let backgrounds = []; // { id, start, end, path, x, y }
let videoSegments = []; // { id, path, start, end, x, y, scale, rotation }
let projectAssets = []; // Array of strings (paths)
let undoStack = [];
let redoStack = [];
let currentOutputDirectory = null;
const MAX_HISTORY = 50;
let selectedSubtitleIds = [];
let selectedBackgroundId = null;
let draggingAssetPath = null;
let dragStartX = 0;
let dragStartY = 0;
let initialSubX = 50;
let initialSubY = 50;
let groupInitialStates = [];
let isXKeyPressed = false;
let isYKeyPressed = false;
let hasUsedSKeyAction = false;
let hasUsedRKeyAction = false;
let hasUsedXKeyAction = false;
let hasUsedYKeyAction = false;
let isVideoSelected = false;
let audioEnvelope = null; // Decoded pcm data for reactivity
const pulseIntensitySlider = document.getElementById('pulse-intensity-slider');
const pulseIntensityInput = document.getElementById('pulse-intensity');
let draggingSubtitle = null; // Locked sub being dragged

// DOM Elements
const loadAudioBtn = document.getElementById('load-audio-btn');
const importSubtitlesBtn = document.getElementById('import-subtitles-btn');
const clearSubtitlesProjBtn = document.getElementById('clear-subtitles-btn-proj');
const clearAudioBtn = document.getElementById('clear-audio-btn');
const exportSrtBtn = document.getElementById('export-srt-btn');
const exportAssBtn = document.getElementById('export-ass-btn');
const exportZipBtn = document.getElementById('export-zip-btn');

const mainVideo = document.getElementById('main-video');
const videoContainer = document.getElementById('video-container');
const canvasBg = document.getElementById('canvas-bg');
const guideV = document.getElementById('guide-v');
const guideH = document.getElementById('guide-h');

// --- JASSUB (WASM Libass) Initialization ---
let jassubInstance = null;
let jassubActive = false; // Flag to track if JASSUB is successfully rendering

function initJassub() {
    if (!mainVideo) return;
    const jassubCanvas = document.getElementById('jassub-canvas');
    const statusBadge = document.getElementById('wasm-status-badge');

    if (jassubInstance) {
        console.log('[DEBUG] JASSUB already initialized. Skipping re-init.');
        return;
    }

    try {
        const baseUrl = location.href.substring(0, location.href.lastIndexOf('/') + 1);
        const workerUrl = baseUrl + 'lib/jassub/jassub-worker.bundle.js';

        // --- BLOB URL HACK for WASM & FONT ---
        // Fetching file:// from a worker is blocked by Electron's security.
        let wasmUrl = '';
        let defaultFontUrl = '';
        try {
            const wasmLocalPath = path.join(__dirname, 'lib/jassub/jassub-worker.wasm');
            const wasmBuffer = fs.readFileSync(wasmLocalPath);
            wasmUrl = URL.createObjectURL(new Blob([wasmBuffer], { type: 'application/wasm' }));
            
            const fontLocalPath = path.join(__dirname, 'lib/jassub/default.woff2');
            const fontBuffer = fs.readFileSync(fontLocalPath);
            defaultFontUrl = URL.createObjectURL(new Blob([fontBuffer], { type: 'font/woff2' }));
            
            console.log('[DEBUG] WASM & Font Blob URLs created');
        } catch (err) {
            console.error('[DEBUG] Failed to create Blob URLs:', err);
            wasmUrl = baseUrl + 'lib/jassub/jassub-worker.wasm';
            defaultFontUrl = baseUrl + 'lib/jassub/default.woff2';
        }

        const jassubFonts = (cachedFonts || []).map(f => f.path);

        console.log('[DEBUG] JASSUB Init started. Worker:', workerUrl);
        
        // Handle potential IIFE export wrapping (JASSUB.default)
        const JassubClass = (typeof JASSUB !== 'undefined' && JASSUB.default) ? JASSUB.default : JASSUB;
        
        if (typeof JassubClass === 'undefined' || typeof JassubClass !== 'function') {
             if (statusBadge) statusBadge.textContent = 'WASM: CLASS_MISSING';
             throw new Error('JASSUB library not found on window. Check script tags.');
        }

        console.log('[DEBUG] JASSUB Class found, instantiating...');

        // Minimal valid ASS content to satisfy the parser during initialization
        const minimalAss = '[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080';

        const availableFonts = {
            'liberation sans': defaultFontUrl,
            'arial': defaultFontUrl // Standard fallback
        };

        if (cachedFonts && cachedFonts.length > 0) {
            cachedFonts.forEach(f => {
                // Encode path for file:// URI safety
                const pathUrl = `file://${f.path.replace(/\\/g, '/')}`;
                
                // --- BUCKSHOT MAPPING ---
                // We register every possible name this font might be known by
                // to the same file. This handles messy metadata flawlessly.
                const namesToMap = new Set([
                    f.name.toLowerCase(),
                    f.fileName.toLowerCase(),
                    (f.metadata?.full || '').toLowerCase(),
                    (f.metadata?.family || '').toLowerCase(),
                    (f.metadata?.postscript || '').toLowerCase()
                ]);

                namesToMap.forEach(n => {
                    if (n) availableFonts[n] = pathUrl;
                });
            });
        }

        jassubInstance = new JassubClass({
            canvas: jassubCanvas,
            workerUrl: workerUrl,
            wasmUrl: wasmUrl,
            modernWasmUrl: wasmUrl,
            subContent: minimalAss,
            availableFonts: availableFonts,
            defaultFont: 'liberation sans',
            fonts: jassubFonts,
            debug: true
        });
        
        console.log('[DEBUG] JASSUB Instance created, waiting for ready promise...');

        jassubInstance.ready.then(() => {
             console.log('[DEBUG] JASSUB PROMISE RESOLVED');
             jassubActive = true;
             if (statusBadge) {
                 statusBadge.textContent = 'WASM: ACTIVE';
                 statusBadge.classList.replace('inactive', 'active');
             }
             updatePreview(wavesurfer.getCurrentTime());
             syncJassub();
        }).catch(err => {
             console.error('[DEBUG] JASSUB PROMISE REJECTED:', err);
             jassubActive = false;
             if (statusBadge) {
                 statusBadge.textContent = 'WASM: FAILED (' + (err.message || 'Error') + ')';
                 statusBadge.title = err.stack || '';
             }
        });
    } catch (e) {
        console.error('Fatal JASSUB Error:', e);
        jassubActive = false;
        if (statusBadge) statusBadge.textContent = 'WASM: ERROR (' + e.message + ')';
    }
}

// Sync JASSUB with the latest subtitle data
// Performance optimizations for JASSUB
let isJassubSyncing = false;
let pendingJassubSync = false;
let lastJassubWidth = 0;
let lastJassubHeight = 0;

// Sync JASSUB with the latest subtitle data
async function syncJassub(skipBaking = false) {
    if (!jassubInstance) return;
    
    // Concurrency Guard: Don't stack multiple syncs
    if (isJassubSyncing) {
        pendingJassubSync = true;
        return;
    }
    
    isJassubSyncing = true;
    pendingJassubSync = false;

    try {
        await jassubInstance.ready;
        
        // --- THROTTLED RESIZE SYNC ---
        const container = document.getElementById('video-container');
        const rect = container.getBoundingClientRect();
        
        // Only update WASM internal canvas resolution if container or ratio changed
        if (Math.abs(rect.width - lastJassubWidth) > 2 || Math.abs(rect.height - lastJassubHeight) > 2) {
            const ratio = document.getElementById('aspect-ratio-selector').value;
            let internalWidth = 1920, internalHeight = 1080;
            if (ratio === '9/16') { internalWidth = 1080; internalHeight = 1920; }
            else if (ratio === '1/1') { internalWidth = 1080; internalHeight = 1080; }
            else if (ratio === '4/5') { internalWidth = 1080; internalHeight = 1350; }

            if (jassubInstance.renderer) {
                await jassubInstance.renderer._resizeCanvas(rect.width, rect.height, internalWidth, internalHeight);
                lastJassubWidth = rect.width;
                lastJassubHeight = rect.height;
            }
        }

        const fullAss = generateAssContent();
        if (jassubInstance.renderer && typeof jassubInstance.renderer.setTrack === 'function') {
            await jassubInstance.renderer.setTrack(fullAss);
            
            // Final Draw
            const currentTime = wavesurfer ? wavesurfer.getCurrentTime() : 0;
            jassubInstance.renderer._draw(currentTime, true);
        }
    } catch (e) {
        console.warn('[DEBUG] syncJassub failed:', e);
    } finally {
        isJassubSyncing = false;
        // If an update was requested while we were busy, run it now (Latest State)
        if (pendingJassubSync) {
            syncJassub();
        }
    }
}

// Re-init JASSUB when video changes
mainVideo?.addEventListener('loadedmetadata', () => {
    initJassub();
    syncJassub();
});

const exportVideoBtn = document.getElementById('export-video-btn');
const playPauseBtn = document.getElementById('play-pause-btn');
const timelineSplitBtn = document.getElementById('timeline-split-btn');
const currentTimeEl = document.getElementById('current-time');
const totalDurationEl = document.getElementById('total-duration');
const zoomSlider = document.getElementById('zoom-slider');
const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
const clearMarkersBtn = document.getElementById('clear-markers-btn');
let projectDefaultFont = 'Milker';

/**
 * Returns the effective project duration.
 * Prioritizes loaded media, but falls back to the last segment's end time.
 */
function getProjectDuration() {
    const wsDur = (wavesurfer && typeof wavesurfer.getDuration === 'function') ? wavesurfer.getDuration() : 0;
    const vidDur = (mainVideo && !isNaN(mainVideo.duration)) ? mainVideo.duration : 0;
    const lastSub = subtitles.length > 0 ? Math.max(...subtitles.map(s => s.end)) : 0;
    const lastBG = backgrounds.length > 0 ? Math.max(...backgrounds.map(b => b.end)) : 0;
    const lastOverlay = (window.OverlayManager && window.OverlayManager.overlays.length > 0) 
        ? Math.max(...window.OverlayManager.overlays.map(o => o.end)) 
        : 0;
    const lastAudio = (window.AudioTimelineManager && window.AudioTimelineManager.segments.length > 0)
        ? Math.max(...window.AudioTimelineManager.segments.map(s => s.end))
        : 0;
    
    // Default to at least 10 seconds to keep the timeline usable
    return Math.max(wsDur, vidDur, lastSub, lastBG, lastOverlay, lastAudio, 10);
}

/**
 * Calculates the physical width of the timeline based on zoom and project duration.
 */
function getTimelineWidth() {
    const duration = getProjectDuration();
    const minPxPerSec = Number(zoomSlider.value);
    
    // We must ensure the width is at least the container width, 
    // but calculated in a way that Wavesurfer also uses.
    const calculatedWidth = duration * minPxPerSec;
    const containerWidth = timelineContainer?.offsetWidth || 0;
    
    return Math.max(containerWidth, calculatedWidth);
}
window.getProjectDuration = getProjectDuration;
window.getTimelineWidth = getTimelineWidth;
const fontSelector = { value: 'Arial', addEventListener: () => {} }; 
const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
const clearSubtitlesBtn = document.getElementById('clear-subtitles-btn');
const timelineContainer = document.getElementById('timeline-container');
const timelineRuler = document.getElementById('timeline-ruler');
const markerLayer = document.getElementById('marker-layer');
const subtitleTrack = document.getElementById('subtitle-track');
const subtitleTrackContainer = document.getElementById('subtitle-track-container');
const videoTrack = document.getElementById('video-track');
const videoTrackContainer = document.getElementById('video-track-container');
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
const backgroundTrack = document.getElementById('background-track');
const backgroundTrackContainer = document.getElementById('background-track-container');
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
let selectedAssetPath = null;
let selectedVideoAssetPath = null;
const resourceAddColorInput = document.getElementById('resource-add-color-input');

// Media Pool State
let currentResourceSubtab = 'images';
const mediaPoolImportBtn = document.getElementById('media-pool-import-btn');
const mediaPoolClearBtn = document.getElementById('media-pool-clear-btn');

// Resource Subtab Switching
window.switchResourceSubtab = function(tab) {
    currentResourceSubtab = tab;
    document.querySelectorAll('.resource-subtab-panel').forEach(p => p.classList.remove('visible'));
    document.querySelectorAll('.segmented-control-premium .segment-btn').forEach(b => b.classList.remove('active'));
    
    if (tab === 'images') {
        document.getElementById('subtab-images').classList.add('visible');
        document.getElementById('res-tab-images').classList.add('active');
        document.getElementById('image-color-import').style.display = 'block';
    } else if (tab === 'videos') {
        document.getElementById('subtab-videos').classList.add('visible');
        document.getElementById('res-tab-videos').classList.add('active');
        document.getElementById('image-color-import').style.display = 'none';
    } else if (tab === 'music') {
        document.getElementById('subtab-music').classList.add('visible');
        document.getElementById('res-tab-music').classList.add('active');
        document.getElementById('image-color-import').style.display = 'none';
    }
};

// Unified Media Pool Listeners
mediaPoolImportBtn?.addEventListener('click', async () => {
    if (currentResourceSubtab === 'images') {
        const filePaths = await ipcRenderer.invoke('open-multiple-bg-images');
        if (filePaths && filePaths.length > 0) {
            filePaths.forEach(path => {
                if (!projectAssets.includes(path)) projectAssets.push(path);
            });
            renderProjectAssets();
            ipcRenderer.invoke('save-project-assets', projectAssets);
        }
    } else if (currentResourceSubtab === 'videos') {
        if (window.VideoAssetManager) {
            window.VideoAssetManager.importVideos();
        }
    } else if (currentResourceSubtab === 'music') {
        if (window.AudioAssetManager) {
            window.AudioAssetManager.importAudio();
        }
    }
});

mediaPoolClearBtn?.addEventListener('click', () => {
    let type = 'image';
    if (currentResourceSubtab === 'videos') type = 'video';
    if (currentResourceSubtab === 'music') type = 'audio';

    if (confirm(`Clear all ${type} assets from the library?`)) {
        if (currentResourceSubtab === 'images') {
            projectAssets = [];
            renderProjectAssets();
            ipcRenderer.invoke('save-project-assets', projectAssets);
        } else if (currentResourceSubtab === 'videos') {
            if (window.VideoAssetManager) {
                window.VideoAssetManager.videoAssets = [];
                window.VideoAssetManager.renderLibrary();
                window.VideoAssetManager.save();
            }
        } else if (currentResourceSubtab === 'music') {
            if (window.AudioAssetManager) {
                window.AudioAssetManager.audioAssets = [];
                window.AudioAssetManager.renderLibrary();
                window.AudioAssetManager.save();
            }
        }
    }
});

window.onVideoAssetSelected = (path) => {
    selectedVideoAssetPath = path;
    selectedAssetPath = null;
    
    // Clear selection from image grid
    document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('selected'));
    
    const fileName = path.split(/[\\\/]/).pop();
    if (assetStatusEl) {
        assetStatusEl.textContent = `Selected Video: ${fileName}`;
        assetStatusEl.style.opacity = '1';
    }
};

// Also poll for any initial selection that might have happened before renderer loaded
if (window.VideoAssetManager && window.VideoAssetManager.selectedPath) {
    window.onVideoAssetSelected(window.VideoAssetManager.selectedPath);
}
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


// Mouse Interaction Logic
const toastContainer = document.getElementById('toast-container');

function showToast(message, type = 'success') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? '✅' : '❌';
    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
    toastContainer.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

previewText.addEventListener('mousedown', (e) => {
    pushToHistory(); // Snapshot before change
    if (isSKeyPressed) {
        isScalingText = true;
        hasUsedSKeyAction = true;
        lastMouseY = e.clientY;
    } else if (isRKeyPressed) {
        isRotatingText = true;
        hasUsedRKeyAction = true;
        lastMouseX = e.clientX;
    } else {
        const time = wavesurfer.getCurrentTime();
        const activeSub = getActivePrimarySub(time);
        
        if (activeSub) {
            console.log(`[Selection] Primary Click | id: ${activeSub.id} | text: "${activeSub.text}"`);
            // New Selection Logic: Sync with sidebar/timeline
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                if (selectedSubtitleIds.some(sid => String(sid).trim() === String(activeSub.id).trim())) {
                    selectedSubtitleIds = selectedSubtitleIds.filter(id => String(id).trim() !== String(activeSub.id).trim());
                } else {
                    selectedSubtitleIds.push(activeSub.id);
                }
            } else {
                selectedSubtitleIds = [activeSub.id];
                if (window.OverlayManager) window.OverlayManager.deselect();
            }
            console.log(`[Selection] Direct Selection (Primary) | id: ${activeSub.id} | total: ${selectedSubtitleIds.length}`);
            onSelectionChanged();
            syncTimelineHighlights();
        } else {
            console.warn(`[Selection] Primary Click | No active sub found under playhead at ${time.toFixed(2)}s`);
        }

        draggingSubtitle = activeSub; // LOCK TARGET for dragging
        isDraggingText = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        
        let startX = activeSub ? (activeSub.x ?? 0.5) : 0.5;
        let startY = activeSub ? (activeSub.y ?? 0.8) : 0.8;
        
        // Migration check
        if (startX > 1.2) startX /= 100;
        if (startY > 1.2) startY /= 100;
        
        initialSubX = startX;
        initialSubY = startY;
    }
    e.stopPropagation();
    e.preventDefault();
});

// Sidebar Resizing logic
sidebarResizer.addEventListener('mousedown', (e) => {
    isResizingSidebar = true;
    sidebarResizer.classList.add('active');
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
});

if (timelineResizer) {
    timelineResizer.addEventListener('mousedown', (e) => {
        isResizingTimeline = true;
        timelineResizer.classList.add('active');
        document.body.style.cursor = 'row-resize';
        e.preventDefault();
    });
}

document.addEventListener('mousemove', (e) => {
    // 1. Sidebar Resizing
    if (isResizingSidebar) {
        const newWidth = e.clientX - 15; 
        const clampedWidth = Math.max(250, Math.min(600, newWidth));
        sidebarSection.style.width = `${clampedWidth}px`;
        updateCanvasSize();
        return;
    }

    // 1b. Timeline Resizing
    if (isResizingTimeline) {
        const appHeight = document.documentElement.clientHeight;
        const newHeight = appHeight - e.clientY;
        const clampedHeight = Math.max(150, Math.min(appHeight * 0.8, newHeight));
        timelinePane.style.height = `${clampedHeight}px`;
        updateCanvasSize();
        return;
    }

    // 1c. Canvas Panning
    if (isPanningCanvas) {
        hasUserPannedOrZoomed = true; // User is now taking manual control
        canvasOffsetX += e.clientX - lastMouseX;
        canvasOffsetY += e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;

        // Stable clamping
        const vW = previewViewport.offsetWidth || 1;
        const vH = previewViewport.offsetHeight || 1;
        const cW = videoContainer.offsetWidth * canvasScale;
        const cH = videoContainer.offsetHeight * canvasScale;
        
        const limitX = (vW / 2) + (cW / 2) - 100;
        const limitY = (vH / 2) + (cH / 2) - 100;

        canvasOffsetX = Math.max(-limitX, Math.min(limitX, canvasOffsetX));
        canvasOffsetY = Math.max(-limitY, Math.min(limitY, canvasOffsetY));

        syncCanvasTransform();
        return;
    }

    const time = wavesurfer.getCurrentTime();
    const activeSub = getActivePrimarySub(time);

    // 2. Text Scaling (S + Drag)
    if (isScalingText && activeSub) {
        const deltaY = (lastMouseY - e.clientY) / viewportScale; // Adjust for workspace zoom
        lastMouseY = e.clientY;
        
        const currentSize = activeSub.fontSize || 32;
        const newSize = Math.max(10, Math.min(1000, currentSize + deltaY));
        
        activeSub.fontSize = newSize;
        subSizeInput.value = Math.round(newSize);
        subSizeSlider.value = Math.round(newSize);
        updatePreview(wavesurfer.getCurrentTime(), true);
        return;
    }

    // 3. Text Rotation (R + Drag)
    if (isRotatingText && activeSub) {
        const deltaX = (e.clientX - lastMouseX) / viewportScale; // Adjust for workspace zoom
        lastMouseX = e.clientX;
        
        const currentRot = activeSub.rotation || 0;
        let newRot = currentRot + deltaX;
        
        // Wrap rotation between -180 and 180 for UI consistency
        if (newRot > 180) newRot -= 360;
        if (newRot < -180) newRot += 360;
        
        activeSub.rotation = newRot;
        subRotationInput.value = Math.round(newRot);
        subRotationSlider.value = Math.round(newRot);
        updatePreview(time, true);
        return;
    }

    // 4. Text Dragging
    if (isDraggingText && draggingSubtitle) {
        const activeSub = draggingSubtitle; // Use the locked drag target
        const rect = videoContainer.getBoundingClientRect();
        
        let mouseDX = (e.clientX - dragStartX) / viewportScale;
        let mouseDY = (e.clientY - dragStartY) / viewportScale;

        // Axis Locking (Explicit X or Y keys only)
        if (isXKeyPressed) {
            mouseDY = 0; // Lock to horizontal
            hasUsedXKeyAction = true;
        } else if (isYKeyPressed) {
            mouseDX = 0; // Lock to vertical
            hasUsedYKeyAction = true;
        }
        
        // Convert pixel delta to normalized delta (0.0 - 1.0)
        let normDX = (mouseDX * viewportScale) / rect.width;
        let normDY = (mouseDY * viewportScale) / rect.height;

        let x = initialSubX + normDX;
        let y = initialSubY + normDY;

        // 🚀 ALIGNMENT GUIDES & SNAPPING
        let snapX = null;
        let snapY = null;
        const SNAP_THRESHOLD = 0.015; // 1.5% sensitivity

        // Snapping only active when user holds Q
        if (isQDown) {
            // Candidates: Center (0.5) and Other active subs
            const candidatesX = [0.5];
            const candidatesY = [0.5];
            
            const otherVisibleSubs = subtitles.filter(s => 
                time >= s.start && time <= s.end && 
                String(s.id) !== String(activeSub.id)
            );
            otherVisibleSubs.forEach(s => {
                if (s.x !== undefined) candidatesX.push(s.x);
                if (s.y !== undefined) candidatesY.push(s.y);
            });

            // Horizontal Snapping (Vertical Guide)
            for (const cx of candidatesX) {
                if (Math.abs(x - cx) < SNAP_THRESHOLD) {
                    snapX = cx;
                    break;
                }
            }
            // Vertical Snapping (Horizontal Guide)
            for (const cy of candidatesY) {
                if (Math.abs(y - cy) < SNAP_THRESHOLD) {
                    snapY = cy;
                    break;
                }
            }
        }

        if (snapX !== null) {
            x = snapX;
            guideV.style.left = `${(x * 100).toFixed(2)}%`;

            guideV.classList.add('visible');
        } else {
            guideV.classList.remove('visible');
        }

        if (snapY !== null) {
            y = snapY;
            guideH.style.top = `${(y * 100).toFixed(2)}%`;
            guideH.classList.add('visible');
        } else {
            guideH.classList.remove('visible');
        }

        // Clamping (Allow roughly -100% to 200% reach)
        x = Math.max(-1, Math.min(2, x));
        y = Math.max(-1, Math.min(2, y));

        previewText.style.left = `${(x * 100).toFixed(2)}%`;
        previewText.style.top = `${(y * 100).toFixed(2)}%`;
        previewText.style.bottom = 'auto';
        
        if (activeSub) {
            activeSub.x = x;
            activeSub.y = y;
            updatePreview(time, true);
            syncJassub(); 
        }
    } else {
        // Hide guides if not dragging
        if (guideV) guideV.classList.remove('visible');
        if (guideH) guideH.classList.remove('visible');
    }
});

document.addEventListener('mouseup', () => {
    if (isResizingSidebar) {
        isResizingSidebar = false;
        sidebarResizer.classList.remove('active');
        document.body.style.cursor = '';
    }
    if (isResizingTimeline) {
        isResizingTimeline = false;
        if (timelineResizer) timelineResizer.classList.remove('active');
        document.body.style.cursor = '';
    }
    if (isDraggingText || isScalingText || isRotatingText || isPanningCanvas) {
        isDraggingText = false;
        isScalingText = false;
        isRotatingText = false;
        isPanningCanvas = false;
        draggingSubtitle = null; // Unbind drag target
        previewViewport.style.cursor = '';
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

// Canvas Zoom & Pan
function syncCanvasTransform() {
    // Combine base -50% centering with manual panning offsets
    videoContainer.style.transform = `translate(calc(-50% + ${canvasOffsetX}px), calc(-50% + ${canvasOffsetY}px)) scale(${canvasScale})`;
    canvasZoomValue.textContent = Math.round(canvasScale * 100) + '%';
}

previewViewport.addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
        e.preventDefault();
        
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        const newScale = Math.max(0.1, Math.min(10, canvasScale * delta));
        
        if (newScale !== canvasScale) {
            hasUserPannedOrZoomed = true; // User is now taking manual control
            const vRect = previewViewport.getBoundingClientRect();
            
            // Calculate mouse position relative to the VISUAL center of the viewport
            const mouseX = e.clientX - vRect.left;
            const mouseY = e.clientY - vRect.top;
            const vCenterX = vRect.width / 2;
            const vCenterY = vRect.height / 2;

            // Point on the canvas relative to its center, in UN-SCALED pixels
            const canvasPointX = (mouseX - vCenterX - canvasOffsetX) / canvasScale;
            const canvasPointY = (mouseY - vCenterY - canvasOffsetY) / canvasScale;

            // Update scale
            const oldScale = canvasScale;
            canvasScale = newScale;

            // Adjust offset to keep the point under the cursor
            canvasOffsetX = mouseX - vCenterX - (canvasPointX * canvasScale);
            canvasOffsetY = mouseY - vCenterY - (canvasPointY * canvasScale);

            syncCanvasTransform();
        }
    } else if (isSKeyPressed) {
        // S + Wheel = Scaling
        e.preventDefault();
        const time = wavesurfer.getCurrentTime();
        
        // Priority: Selected Overlay
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
            if (live) {
                hasUsedSKeyAction = true;
                const delta = e.deltaY > 0 ? 0.95 : 1.05;
                const newScale = Math.max(1, Math.min(1000, (live.scale || 100) * delta));
                window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: Math.round(newScale) });
                
                // Sync UI
                const overlayScaleInput = document.getElementById('overlay-scale');
                if (overlayScaleInput) overlayScaleInput.value = Math.round(newScale);
                return;
            }
        }

        // Fallback: Active Subtitle
        const activeSub = getActivePrimarySub(time);
        if (activeSub) {
            hasUsedSKeyAction = true;
            const delta = e.deltaY > 0 ? 0.95 : 1.05;
            const currentScale = activeSub.scale || 1.0;
            const newScale = Math.max(0.1, Math.min(10.0, currentScale * delta));
            activeSub.scale = newScale;
            
            // Sync UI
            subScaleInput.value = Math.round(newScale * 100);
            subScaleSlider.value = Math.round(newScale * 100);
            
            updatePreview(time);
            syncJassub();
        }
    } else if (isRKeyPressed) {
        // R + Wheel = Rotation
        e.preventDefault();
        const time = wavesurfer.getCurrentTime();

        // Priority: Selected Overlay
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
            if (live) {
                hasUsedRKeyAction = true;
                const delta = e.deltaY > 0 ? 5 : -5;
                let newRot = (live.rotation || 0) + delta;
                if (newRot > 180) newRot -= 360;
                if (newRot < -180) newRot += 360;
                window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: Math.round(newRot) });
                
                // Sync UI (Assuming we added rotation if it exists, if not we add it)
                const overlayRotInput = document.getElementById('overlay-rotation');
                if (overlayRotInput) overlayRotInput.value = Math.round(newRot);
                return;
            }
        }

        // Fallback: Active Subtitle
        const activeSub = getActivePrimarySub(time);
        if (activeSub) {
            hasUsedRKeyAction = true;
            const delta = e.deltaY > 0 ? 5 : -5; // 5 degree steps
            let newRot = (activeSub.rotation || 0) + delta;
            
            if (newRot > 180) newRot -= 360;
            if (newRot < -180) newRot += 360;
            
            activeSub.rotation = newRot;
            
            // Sync UI
            subRotationInput.value = Math.round(newRot);
            subRotationSlider.value = Math.round(newRot);
            
            updatePreview(time);
            syncJassub();
        }
    } else if (isXKeyPressed) {
        // X + Wheel = Horizontal Positioning
        e.preventDefault();
        const time = wavesurfer.getCurrentTime();
        const delta = e.deltaY > 0 ? -2.5 : 2.5;

        // Priority: Selected Overlay
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
            if (ov) {
                hasUsedXKeyAction = true;
                const newX = Math.max(0, Math.min(100, (ov.x || 50) + delta));
                window.OverlayManager.updateOverlay(ov.id, { x: newX });
                
                // Sync Overlay UI
                const ovXInput = document.getElementById('overlay-pos-x');
                const ovXSlider = document.getElementById('overlay-pos-x-slider');
                if (ovXInput) ovXInput.value = newX.toFixed(1);
                if (ovXSlider) ovXSlider.value = Math.round(newX);
                return;
            }
        }

        // Fallback: Active Subtitle
        const activeSub = getSidebarTargetSub(time);
        if (activeSub) {
            hasUsedXKeyAction = true;
            activeSub.x = Math.max(0, Math.min(1.0, (activeSub.x || 0.5) + (delta / 100)));
            updatePreview(time);
            syncJassub();
            // Sync UI
            subPosXInput.value = (activeSub.x * 100).toFixed(1);
            subPosXSlider.value = Math.round(activeSub.x * 100);
        }
    } else if (isYKeyPressed) {
        // Y + Wheel = Vertical Positioning
        e.preventDefault();
        const time = wavesurfer.getCurrentTime();
        const delta = e.deltaY > 0 ? -2.5 : 2.5;

        // Priority: Selected Overlay
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
            if (ov) {
                hasUsedYKeyAction = true;
                const newY = Math.max(0, Math.min(100, (ov.y || 50) + delta));
                window.OverlayManager.updateOverlay(ov.id, { y: newY });
                
                // Sync Overlay UI
                const ovYInput = document.getElementById('overlay-pos-y');
                const ovYSlider = document.getElementById('overlay-pos-y-slider');
                if (ovYInput) ovYInput.value = newY.toFixed(1);
                if (ovYSlider) ovYSlider.value = Math.round(newY);
                return;
            }
        }

        // Fallback: Active Subtitle
        const activeSub = getSidebarTargetSub(time);
        if (activeSub) {
            hasUsedYKeyAction = true;
            activeSub.y = Math.max(0, Math.min(1.0, (activeSub.y || 0.5) + (delta / 100)));
            updatePreview(time, true);
            syncJassub();
            // Sync UI
            subPosYInput.value = (activeSub.y * 100).toFixed(1);
            subPosYSlider.value = Math.round(activeSub.y * 100);
        }
    }
}, { passive: false });

previewViewport.addEventListener('mousedown', (e) => {
    if (e.button === 1) { // Middle click (Wheel click)
        isPanningCanvas = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        previewViewport.style.cursor = 'grabbing';
        e.preventDefault();
    }
});

// Consolidated into global mousemove выше

canvasZoomInBtn.onclick = () => { canvasScale = Math.min(10, canvasScale * 1.2); syncCanvasTransform(); };
canvasZoomOutBtn.onclick = () => { canvasScale = Math.max(0.1, canvasScale / 1.2); syncCanvasTransform(); };
canvasZoomResetBtn.onclick = () => {
    // Reset to Fit
    hasUserPannedOrZoomed = false; // Re-enable auto-fit
    updateCanvasSize();
};

// Initialize Wavesurfer
function initWavesurfer() {
    wavesurfer = WaveSurfer.create({
        container: '#waveform',
        waveColor: '#667eea',
        progressColor: '#764ba2',
        cursorColor: '#fff',
        height: 40,
        responsive: true,
        normalize: true,
        partialRender: true,
        minPxPerSec: Number(zoomSlider.value),
        interact: true
    });
    
    // UI FIX: Prevent Wavesurfer from creating a second horizontal scrollbar
    wavesurfer.on('ready', () => {
        const wrapper = wavesurfer.getWrapper();
        if (wrapper) {
            wrapper.style.overflowX = 'hidden';
            const shadowRoot = wrapper.querySelector('div')?.shadowRoot;
            if (shadowRoot) {
               const shadowWrapper = shadowRoot.querySelector('div');
               if (shadowWrapper) shadowWrapper.style.overflowX = 'hidden';
            }
        }
    });
    window.wavesurfer = wavesurfer;

    wavesurfer.on('timeupdate', (time) => {
        updateTime();
        syncTrackScroll();
        if (isVideo || videoSegments.length > 0) {
            syncMultiSegmentVideo(time);
        }
        updatePreview(time, true); // 💎 Critical: Keep UI/Overlays/Subs in sync during playback
        if (window.AudioTimelineManager) {
            window.AudioTimelineManager.syncPlayback(time, wavesurfer.isPlaying());
        }
    });

    wavesurfer.on('seeking', (time) => {
        if (isVideo || videoSegments.length > 0) {
            syncMultiSegmentVideo(time, true); // Force update on seek
        }
        updatePreview(time, false); // 💎 Force full preview refresh on seek
        if (window.AudioTimelineManager) {
            window.AudioTimelineManager.syncPlayback(time, wavesurfer.isPlaying());
        }
        updateTime();
        syncTrackScroll();
    });

    wavesurfer.on('interaction', (time) => {
        if (isVideo || videoSegments.length > 0) {
            syncMultiSegmentVideo(time, true);
        }
    });
    wavesurfer.on('ready', () => {
        totalDurationEl.textContent = formatTime(wavesurfer.getDuration());
        renderSubtitleTrack();
        renderBackgroundTrack();
        if (window.OverlayManager) window.OverlayManager.renderTimeline();
        renderMarkers();
        renderTimelineRuler();
        extractAudioEnvelope();
        updatePreview(0); // Show actual first frame/state immediately
    });
    wavesurfer.on('play', () => {
        playPauseBtn.textContent = '⏸';
        if (isVideo) {
            // Force re-sync on play
            syncMultiSegmentVideo(wavesurfer.getCurrentTime(), true);
            mainVideo.play();
        }
        if (window.AudioTimelineManager) {
            window.AudioTimelineManager.syncPlayback(wavesurfer.getCurrentTime(), true);
        }
    });
    wavesurfer.on('pause', () => {
        playPauseBtn.textContent = '▶';
        if (isVideo) {
            mainVideo.pause();
            syncMultiSegmentVideo(wavesurfer.getCurrentTime(), true);
        }
        if (window.AudioTimelineManager) {
            window.AudioTimelineManager.syncPlayback(wavesurfer.getCurrentTime(), false);
        }
    });
    wavesurfer.on('scroll', (start, end) => {
        syncTrackScroll();
    });
    wavesurfer.on('zoom', () => {
        renderSubtitleTrack();
        renderBackgroundTrack();
        if (window.OverlayManager) window.OverlayManager.renderTimeline();
        renderMarkers();
        renderTimelineRuler();
    });
}

function extractAudioEnvelope() {
    if (!wavesurfer) return;
    try {
        const buffer = wavesurfer.getDecodedData();
        if (!buffer) return;

        const data = buffer.getChannelData(0);
        const sampleRate = buffer.sampleRate;
        const duration = buffer.duration;
        
        const interval = 0.02; 
        const samplesPerInterval = Math.floor(sampleRate * interval);
        const totalIntervals = Math.floor(duration / interval);
        
        audioEnvelope = new Float32Array(totalIntervals);
        let globalMax = 0;
        
        for (let i = 0; i < totalIntervals; i++) {
            let max = 0;
            const start = i * samplesPerInterval;
            const end = Math.min(start + samplesPerInterval, data.length);
            for (let j = start; j < end; j++) {
                const val = Math.abs(data[j]);
                if (val > max) max = val;
            }
            audioEnvelope[i] = max;
            if (max > globalMax) globalMax = max;
        }

        // Normalize if we have volume, otherwise stay at 0
        if (globalMax > 0) {
            for (let i = 0; i < audioEnvelope.length; i++) {
                audioEnvelope[i] /= globalMax;
            }
        }
        
        console.log('[DEBUG] Audio envelope normalized. Max Peak:', globalMax.toFixed(3));
    } catch (e) {
        console.warn('[DEBUG] Failed to extract audio envelope:', e);
    }
}

function getPeakAt(time) {
    if (!audioEnvelope || isNaN(time)) return 0;
    const index = Math.floor(time / 0.02);
    if (index < 0 || index >= audioEnvelope.length) return 0;
    return audioEnvelope[index] || 0;
}

function renderTimelineRuler() {
    timelineRuler.innerHTML = '';
    const duration = getProjectDuration();
    const width = getTimelineWidth();
    
    // Apply the physically wide width to the internal layers, NOT the scroll-wrapper itself
    const widthStr = `${width}px`;
    timelineRuler.style.width = widthStr;
    markerLayer.style.width = widthStr;
    
    // Resize Track Containers AND Their Inner Tracks
    if (videoTrack) videoTrack.style.width = widthStr;
    if (videoTrackContainer) videoTrackContainer.style.width = widthStr;
    
    subtitleTrack.style.width = widthStr;
    if (subtitleTrackContainer) subtitleTrackContainer.style.width = widthStr;
    
    waveformContainer.style.width = widthStr;
    
    backgroundTrack.style.width = widthStr;
    const backgroundTrackContainer = document.getElementById('background-track-container');
    if (backgroundTrackContainer) backgroundTrackContainer.style.width = widthStr;

    // Overlay Track Sync
    const overlayTrackContainer = document.getElementById('overlay-track-container');
    if (overlayTrackContainer) overlayTrackContainer.style.width = widthStr;

    // Audio Track Sync
    const audioTrackContainer = document.querySelector('.audio-track-timeline-container');
    if (audioTrackContainer) {
        audioTrackContainer.querySelectorAll('.audio-track').forEach(t => t.style.width = widthStr);
    }

    // Calculate pxPerSec to determine interval
    const pxPerSec = width / duration;
    let interval = 1; 
    if (pxPerSec < 20) interval = 5;
    if (pxPerSec < 5) interval = 10;
    if (pxPerSec > 100) interval = 0.5;
    if (pxPerSec > 500) interval = 0.1;

    for (let t = 0; t <= duration; t += interval) {
        const tick = document.createElement('div');
        tick.className = 'ruler-tick';
        const left = (t / duration) * 100;
        tick.style.left = `${left}%`;
        
        const label = document.createElement('div');
        label.className = 'ruler-label';
        label.textContent = formatTimeShort(t);
        label.style.left = `${left}%`;
        
        timelineRuler.appendChild(tick);
        timelineRuler.appendChild(label);
    }
}

function formatTimeShort(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    if (mins > 0) {
        return `${mins}:${secs.toString().padStart(2, '0')}.${ms}`;
    }
    return `${secs}.${ms}`;
}

function syncTrackScroll() {
    const duration = getProjectDuration();
    if (!duration || !wavesurfer.isPlaying()) return; // Only auto-center while playing

    const totalWidth = getTimelineWidth();
    const time = wavesurfer.getCurrentTime();
    const playheadPx = (time / duration) * totalWidth;
    
    // Use the correctly identified scroll wrapper
    const containerWidth = timelineScrollWrapper.parentElement.clientWidth;
    const targetScroll = playheadPx - (containerWidth / 2);
    
    if (timelineScrollWrapper) {
        timelineScrollWrapper.scrollLeft = targetScroll;
    }
}

/**
 * NEW: Smoothly center the timeline on a specific subtitle.
 */
function centerTimelineOnSub(sub) {
    if (!sub) return;
    const duration = getProjectDuration();
    if (!duration || duration <= 0) return;
    
    const totalWidth = getTimelineWidth();
    const subPx = (sub.start / duration) * totalWidth;
    
    // Use the correctly identified scroll wrapper
    const containerWidth = timelineScrollWrapper.parentElement.clientWidth;
    const targetScroll = subPx - (containerWidth / 2);
    
    if (timelineScrollWrapper) {
        // Use smooth behavior if possible, or direct jump for responsiveness
        timelineScrollWrapper.scrollTo({
            left: targetScroll,
            behavior: 'smooth'
        });
    }
}

// Time Formatting (MM:SS.ms)
function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
}

function updateTime() {
    const time = wavesurfer.getCurrentTime();
    currentTimeEl.textContent = formatTime(time);
    totalDurationEl.textContent = formatTime(getProjectDuration());
    updatePreview(time);
}

// Subtitle Logic
/**
 * Utility to find the "primary" active sub at a given time.
 * Prioritizes subtitles currently in selectedSubtitleIds.
 */
function getActivePrimarySub(time) {
    const allActiveSubs = subtitles.filter(s => time >= s.start && time <= s.end);
    if (allActiveSubs.length === 0) return null;
    
    // Priority 1: A sub that is currently selected
    const selectedActive = allActiveSubs.find(s => selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));
    if (selectedActive) return selectedActive;
    
    // Priority 2: The chronologically first active sub (default fallback)
    return allActiveSubs[0];
}

/**
 * ⚡ NEW: Centralized function to sync timeline visual highlights without re-rendering everything.
 */
function syncTimelineHighlights() {
    const time = wavesurfer.getCurrentTime();
    const activeSub = getActivePrimarySub(time);
    
    // Convert current selection to strings for foolproof comparison
    const selectedStrings = selectedSubtitleIds.map(sid => String(sid).trim());
    const selectedBGString = selectedBackgroundId ? String(selectedBackgroundId).trim() : null;

    document.querySelectorAll('.track-block').forEach(block => {
        const id = block.dataset.id;
        if (!id) return;

        const id_str = String(id).trim();
        const isSubSelected = selectedStrings.includes(id_str);
        const isBGSelected = selectedBGString === id_str;
        const isVideoSel = isVideoSelected && block.classList.contains('video-block');
        
        const isSelected = isSubSelected || isBGSelected || isVideoSel;
        const isActive = activeSub && String(activeSub.id).trim() === id_str;
        
        if (isSelected) block.classList.add('selected');
        else block.classList.remove('selected');
        
        if (isActive) block.classList.add('active');
        else block.classList.remove('active');
    });
}

/**
 * NEW: Unified helper to determine which subtitle the sidebar should be editing.
 * Priority: Manual Selection (Yellow) > Playhead Active (White).
 */
function getSidebarTargetSub(time) {
    // 1. If we have a manual selection, THAT is the target
    if (selectedSubtitleIds.length > 0) {
        const firstId = String(selectedSubtitleIds[0]);
        return subtitles.find(s => String(s.id) === firstId);
    }
    // 2. Fallback to playhead activity
    return getActivePrimarySub(time);
}

/**
 * Syncs UI panels and open Pickers when the subtitle selection changes.
 */
function onSelectionChanged() {
    console.log(`[Selection] onSelectionChanged | Selection Count: ${selectedSubtitleIds.length} | First ID: ${selectedSubtitleIds[0]}`);
    renderSubtitleTrack();
    renderSubtitleList();
    
    const time = wavesurfer.getCurrentTime();
    const activeSub = getSidebarTargetSub(time);
    
    // 🚀 NEW: Auto-scroll timeline to bring the selection into view
    if (activeSub && selectedSubtitleIds.length > 0) {
        centerTimelineOnSub(activeSub);
    }
    
    syncTimelineHighlights();
    updatePreview(wavesurfer.getCurrentTime());
    
    if (!activeSub) return;

    // Dynamically refresh open Pickers to follow the selection
    if (window.FontPicker && window.FontPicker.overlay) {
        window.FontPicker.refresh(activeSub.fontOverride || projectDefaultFont, activeSub.text);
    }
    if (window.QuickColorPicker && window.QuickColorPicker.overlay) {
        window.QuickColorPicker.refresh(activeSub.color || '#ffffffff');
    }
}

// --- GLOBAL STYLING ENGINE ---
function applySubStyle(el, sub, currentTime = 0) {
    if (!el || !sub) return;
    
    // 1. Text Content
    if (sub.isRich) {
        el.innerHTML = sub.text;
    } else {
        el.textContent = sub.text;
    }

    // 2. Base Styling
    el.style.display = 'inline-block';
    el.style.position = 'absolute';
    el.style.color = sub.color || '#000000';
    el.style.backgroundColor = sub.backgroundColor || 'transparent';
    el.style.borderRadius = '4px';
    el.style.fontFamily = sub.fontOverride || projectDefaultFont;
    el.style.textAlign = sub.textAlign || 'center';
    el.style.whiteSpace = 'pre';
    el.style.lineHeight = '1.0';
    // 3. Scaling & Font Size
    const subScale = sub.scale !== undefined ? sub.scale : 1.0;
    const finalFontSize = (sub.fontSize || 50) * subScale;
    el.style.fontSize = `${finalFontSize}px`;
    el.style.textRendering = 'geometricPrecision';
    const spacing = (sub.letterSpacing || 0) * subScale;
    el.style.letterSpacing = `${spacing}px`;
    el.style.paddingLeft = `${spacing}px`; // Compensation for trailing space to ensure true centering
    
    const hasBg = sub.backgroundColor && sub.backgroundColor !== 'transparent' && sub.backgroundColor !== 'rgba(0,0,0,0)';
    el.style.padding = hasBg ? `${4 * subScale}px` : '0';

    // 4. Wrap Width
    const wrapPercent = sub.wrapWidth || 100;
    let playResX = 1920;
    const ratio = aspectRatioSelector.value;
    if (['9/16', '1/1', '4/5'].includes(ratio)) playResX = 1080;
    el.style.maxWidth = `${(playResX * wrapPercent) / 100}px`;
    el.style.width = 'fit-content';
    el.style.marginRight = '-10000px';

    // 5. Position (0.0 - 1.0 Normalized)
    let posX = parseFloat(sub.x);
    let posY = parseFloat(sub.y);
    if (isNaN(posX)) posX = 0.5;
    if (isNaN(posY)) posY = 0.5;
    // Migration: Handle old 0-100 values
    if (posX > 1.2) posX /= 100;
    if (posY > 1.2) posY /= 100;

    el.style.left = `${(posX * 100).toFixed(2)}%`;
    el.style.top = `${(posY * 100).toFixed(2)}%`;

    // 6. Transform (Alignment, Scale, Rotation)
    const subAlign = sub.textAlign || 'center';
    const rotation = sub.rotation || 0;
    let txBase = '-50%';
    if (subAlign === 'left') txBase = '0%';
    else if (subAlign === 'right') txBase = '-100%';

    let originX = '50%';
    if (subAlign === 'left') originX = '0%';
    else if (subAlign === 'right') originX = '100%';

    el.style.transformOrigin = `${originX} 50%`;
    el.style.transform = `translate(${txBase}, -50%) scale(1.0) rotate(${rotation}deg)`;

    // 7. Shadow
    const isShadowEnabled = sub.shadowEnabled ?? false;
    if (isShadowEnabled) {
        const sx = (sub.shadowX ?? 2) * subScale;
        const sy = (sub.shadowY ?? 2) * subScale;
        const sB = (sub.shadowBlur ?? 4) * subScale;
        const sC = sub.shadowColor || '#000000cc';
        el.style.textShadow = `${sx}px ${sy}px ${sB}px ${sC}`;
    } else {
        el.style.textShadow = 'none';
    }

    // 8. Stroke (Outline)
    const strokeWidth = (sub.strokeWidth ?? 0) * subScale;
    const strokeColor = sub.strokeColor || '#000000';
    if (strokeWidth > 0) {
        el.style.webkitTextStroke = `${strokeWidth}px ${strokeColor}`;
    } else {
        el.style.webkitTextStroke = '0px transparent';
    }

    // 8. Visibility Transition for JASSUB
    // If JASSUB is active, hide HTML visual but keep it interactive.
    if (jassubActive) {
        const isSelected = selectedSubtitleIds.some(sid => String(sid) === String(sub.id));
        el.style.opacity = isSelected ? '1' : '0'; // 🚀 NEW: Make hitbox visible with border if selected
        
        if (isSelected) {
            el.style.color = 'transparent'; // Hide the HTML text to prevent ghosting over JASSUB
            el.style.textShadow = 'none';   // Hide the text shadow as well
            el.style.outline = '1.5px solid #ffcc00';
            el.style.outlineOffset = '2px';
            el.style.backgroundColor = 'rgba(255, 204, 0, 0.1)';
            el.style.borderRadius = '2px';
        } else {
            el.style.outline = 'none';
            el.style.backgroundColor = 'transparent';
        }
    } else {
        // Fallback: show HTML at reduced opacity for secondary subs
        el.style.opacity = (el === previewText) ? '1' : '0.4';
        el.style.outline = 'none';
    }
    
    el.style.pointerEvents = 'auto'; 
    el.style.cursor = 'move';

    // 8. Animation (if currentTime provided)
    // IMPORTANT: Only apply CSS animations to HTML if JASSUB is NOT active.
    // If JASSUB is active, let the WASM engine handle the visual motion. 
    // This prevents "ghost frames" where both renderers show the word.
    if (currentTime > 0 && !jassubActive) {
        const effect = sub.entranceEffect || 'none';
        const dur = sub.animDuration || 300;
        const elapsed = (currentTime - sub.start) * 1000;
        el.style.animation = 'none';
        el.offsetHeight; // trigger reflow
        if (effect !== 'none' && elapsed >= 0 && elapsed <= dur + 100) {
            el.style.animation = `anim-${effect} ${dur}ms ease-out forwards`;
        }
    } else if (jassubActive) {
        el.style.animation = 'none';
    }
}

function updatePreview(time, skipVideoSync = false) {
    if (isVideo || videoSegments.length > 0) {
        // If skipVideoSync is true, we still want to update TRANSFORMS in real-time
        // but skip the potentially jittery currentTime synchronization.
        syncMultiSegmentVideo(time, false, skipVideoSync);
    }
    
    if (window.OverlayManager) {
        window.OverlayManager.currentTime = time;
        window.OverlayManager.renderCanvas(time);
    }
    if (window.AudioVisualizer) {
        window.AudioVisualizer.tick(time, getPeakAt);
    }

    // 💡 REFINED SELECTION LOGIC:
    // Every visible text segment on the canvas MUST be clickable.
    const allActiveSubs = subtitles.filter(s => time >= s.start && time <= s.end);
    
    // Which sub should be the MAIN "Primary" preview (full opacity, standard style)?
    // Only a sub that is CURRENTLY SELECTED and UNDER THE PLAYHEAD gets this status.
    const selectedAtPlayhead = allActiveSubs.find(s => selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));
    
    let mainCanvasSub = null;
    if (selectedAtPlayhead) {
        mainCanvasSub = selectedAtPlayhead;
    } else if (selectedSubtitleIds.length === 0 && allActiveSubs.length > 0) {
        // If nothing is selected anywhere, naturally highlight the first sub under the playhead
        mainCanvasSub = allActiveSubs[0];
    }

    // Every other visible sub (including unselected playhead subs) gets rendered as a clickable "Secondary" layer
    const secondarySubs = allActiveSubs.filter(s => s !== mainCanvasSub);
    
    // Clean up previous secondary preview elements
    const overlay = document.getElementById('subtitle-overlay');
    overlay.querySelectorAll('.preview-text-secondary').forEach(el => el.remove());

    secondarySubs.forEach(sub => {
        const el = document.createElement('div');
        el.className = 'preview-text-secondary';
        el.style.pointerEvents = 'auto'; 
        el.style.cursor = 'pointer';
        el.style.opacity = jassubActive ? '0' : '0.7';
        applySubStyle(el, sub, time);
        
        el.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                if (selectedSubtitleIds.some(sid => String(sid).trim() === String(sub.id).trim())) {
                    selectedSubtitleIds = selectedSubtitleIds.filter(id => String(id).trim() !== String(sub.id).trim());
                } else {
                    selectedSubtitleIds.push(sub.id);
                }
            } else {
                selectedSubtitleIds = [sub.id];
                if (window.OverlayManager) window.OverlayManager.deselect();
            }
            onSelectionChanged();
            draggingSubtitle = sub;
            isDraggingText = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            initialSubX = sub.x > 1.2 ? sub.x / 100 : sub.x;
            initialSubY = sub.y > 1.2 ? sub.y / 100 : sub.y;
        });
        overlay.appendChild(el);
    });

    // Handle Primary Preview Rendering
    if (mainCanvasSub) {
        applySubStyle(previewText, mainCanvasSub, time);
        previewText.style.display = 'block';
        previewText.style.opacity = jassubActive ? '0' : '1';
    } else {
        previewText.style.display = 'none';
    }

    // 🚨 SYNC UI: The sidebar and property panels need an "activeSub" context
    const activeSub = getSidebarTargetSub(time);
    if (activeSub) {
        // Wrap box reset
        previewWrapBox.style.padding = '0';
        previewWrapBox.style.justifyContent = 'flex-start';
        
        // Update Alignment UI
        document.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
        const subAlign = activeSub.textAlign || 'center';
        const activeBtn = document.getElementById(`sub-align-${subAlign}`);
        if (activeBtn) activeBtn.classList.add('active');
        
        // Show Properties Panel
        subPropsPanel.classList.add('visible');
    } else {
        subPropsPanel.classList.remove('visible');
    }
        
        // Background Track Preview Logic - USE THE PASSED TIME PARAMETER
        let activeBG = backgrounds.find(bg => time >= bg.start && time <= bg.end);
        
        
        // If we are currently dragging something from the library, it acts as a "temporary active bg"
        if (!activeBG && draggingAssetPath) {
             activeBG = { path: draggingAssetPath, x: 50, y: 50 };
        }

        if (activeBG) {
            if (activeBG.path.startsWith('color:')) {
                const hex = activeBG.path.split(':')[1];
                videoContainer.style.backgroundImage = 'none';
                if (canvasBg) {
                    canvasBg.style.backgroundImage = 'none';
                    canvasBg.style.backgroundColor = hex;
                    canvasBg.style.transform = 'none'; // Reset transform for solid color
                }
                bgPosControls.classList.add('hidden');
            } else {
                videoContainer.style.backgroundImage = 'none'; 
                if (canvasBg) {
                    canvasBg.style.backgroundColor = 'transparent';
                    canvasBg.style.backgroundImage = `url('file://${activeBG.path.replace(/\\/g, '/')}')`;
                    canvasBg.style.backgroundSize = 'contain'; 
                    canvasBg.style.backgroundRepeat = 'no-repeat';
                    canvasBg.style.backgroundPosition = 'center';

                    // Apply unified transform logic (matching video/sub)
                    const scale = activeBG.scale ?? 1.0;
                    const rotation = activeBG.rotation ?? 0;
                    const x = activeBG.x ?? 50;
                    const y = activeBG.y ?? 50;
                    
                    // Center point is 50%, so we translate relative to that
                    canvasBg.style.transform = `translate(${x - 50}%, ${y - 50}%) scale(${scale}) rotate(${rotation}deg)`;
                    canvasBg.style.width = '100%';
                    canvasBg.style.height = '100%';
                }
                bgPosControls.classList.remove('hidden');
                
                // Sync sliders if selected
                bgPosXSlider.value = activeBG.x ?? 50;
                bgPosYSlider.value = activeBG.y ?? 50;
            }
        } else if (currentBgImagePath) {
            // Legacy/Single Fallback
            videoContainer.style.backgroundImage = `url('file://${currentBgImagePath.replace(/\\/g, '/')}')`;
            videoContainer.style.backgroundSize = 'cover';
            videoContainer.style.backgroundPosition = `${currentBgPosX}% ${currentBgPosY}%`;
            if (canvasBg) canvasBg.style.backgroundColor = 'transparent';
            bgPosControls.classList.remove('hidden');
        } else {
            videoContainer.style.backgroundImage = 'none';
            if (canvasBg) {
                canvasBg.style.backgroundColor = globalCanvasColor.substring(0, 7);
                canvasBg.style.backgroundImage = 'none';
                canvasBg.style.transform = 'none';
            }
            bgPosControls.classList.add('hidden');
        }

        // 🚀 NEW: Sync Design Tab to Video Segment if selected
        if (selectedBackgroundId) {
            const selectedVideoSeg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
            if (selectedVideoSeg && window.VideoTransformManager) {
                VideoTransformManager.updateUI(selectedVideoSeg);
                subPropsPanel.classList.add('visible');
            }
        }

        // ⚡ UI SYNC: Only sync Design Tab sliders if we have an EXPLICIT manual selection
        const isEditingSub = selectedSubtitleIds.length > 0;
        
        if (isEditingSub && activeSub && 
            document.activeElement !== subSizeInput && 
            document.activeElement !== subSizeSlider &&
            !isDraggingColor) { 
            
            syncPickerToActiveLayer();
            
            subSizeInput.value = activeSub.fontSize || 32;
            subSizeSlider.value = activeSub.fontSize || 32;
            subScaleInput.value = Math.round((activeSub.scale || 1.0) * 100);
            subScaleSlider.value = Math.round((activeSub.scale || 1.0) * 100);
            
            // Sync Font Chips
            const activeFont = activeSub.fontOverride || '';
            subFontOverride.querySelectorAll('.font-chip').forEach(c => {
                c.classList.toggle('active', c.dataset.value === activeFont);
            });

            // Sync Case Chips
            const activeCase = activeSub.textCase || 'normal';
            subCaseChips.querySelectorAll('.chip').forEach(c => {
                c.classList.toggle('active', c.dataset.value === activeCase);
            });

            // Normalized to UI (0-100)
            subPosXInput.value = ((activeSub.x ?? 0.5) * 100).toFixed(1);
            subPosXSlider.value = (activeSub.x ?? 0.5) * 100;
            subPosYInput.value = ((activeSub.y ?? 0.8) * 100).toFixed(1);
            subPosYSlider.value = (activeSub.y ?? 0.8) * 100;
            
            subWrapInput.value = activeSub.wrapWidth || 95;
            subWrapSlider.value = activeSub.wrapWidth || 95;
            
            subShadowX.value = activeSub.shadowX ?? (activeSub.shadowOffset ?? 2);
            subShadowXInput.value = activeSub.shadowX ?? (activeSub.shadowOffset ?? 2);
            subShadowY.value = activeSub.shadowY ?? (activeSub.shadowOffset ?? 2);
            subShadowYInput.value = activeSub.shadowY ?? (activeSub.shadowOffset ?? 2);
            subShadowBlur.value = activeSub.shadowBlur ?? 4;
            subShadowBlurInput.value = activeSub.shadowBlur ?? 4;
            subShadowEnabled.checked = activeSub.shadowEnabled ?? false;

            subStrokeWidthSlider.value = activeSub.strokeWidth ?? 0;
            subStrokeWidthInput.value = activeSub.strokeWidth ?? 0;
            subSpacingSlider.value = activeSub.letterSpacing ?? 0;
            subSpacingInput.value = activeSub.letterSpacing ?? 0;

            // Sync Animation Chips
            const activeEffect = activeSub.entranceEffect || 'none';
            animEntranceChips.querySelectorAll('.chip').forEach(c => {
                c.classList.toggle('active', c.dataset.value === activeEffect);
            });

            const activeExitEffect = activeSub.exitEffect || 'none';
            animExitChips.querySelectorAll('.chip').forEach(c => {
                c.classList.toggle('active', c.dataset.value === activeExitEffect);
            });

            animDurationInput.value = activeSub.animDuration || 300;
            animDurationSlider.value = activeSub.animDuration || 300;
            
            pulseIntensityInput.value = activeSub.pulseIntensity || 0;
            pulseIntensitySlider.value = activeSub.pulseIntensity || 0;
            animKaraokePop.checked = activeSub.karaokePop || false;

            renderRecentColors();
        }

        // Live Video Seek if applicable
        if (isVideo && mainVideo.readyState >= 2) {
            mainVideo.currentTime = time;
        }
    
    syncTimelineHighlights();


    // 🚀 NEW: Library Highlighting sync
    if (assetStatusEl) {
        const activeBG = backgrounds.find(bg => time >= bg.start && time <= bg.end);
        
        // Clear previous active states in library
        document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('active-on-timeline'));
        
        if (activeBG) {
            // Find asset in library and highlight it
            const libItems = document.querySelectorAll('.asset-preview');
            libItems.forEach(item => {
                // If the item stores the path, compare it. 
                // Currently, we'll search by dataset if we add it or just re-render check.
                // Let's rely on a dataset-path attribute I'll add in renderProjectAssets.
                if (item.dataset.path === activeBG.path) {
                    item.classList.add('active-on-timeline');
                }
            });
            
            const fileName = activeBG.path.startsWith('color:') ? 
                             `Solid Color (${activeBG.path.split(':')[1]})` :
                             activeBG.path.split(/[\\\/]/).pop();
            
            assetStatusEl.innerHTML = `<span style="color: #ffd700;">● Active on Timeline:</span> ${fileName.substring(0, 18)}...`;
            assetStatusEl.style.opacity = '1';
        } else {
            // No BG under playhead
            if (!selectedAssetPath) {
                assetStatusEl.textContent = 'Select asset above...';
                assetStatusEl.style.opacity = '0.6';
            } else {
                 const selName = selectedAssetPath.startsWith('color:') ? 
                                `Solid Color (${selectedAssetPath.split(':')[1]})` :
                                selectedAssetPath.split(/[\\\/]/).pop();
                 assetStatusEl.textContent = `Selected: ${selName.substring(0, 15)}...`;
                 assetStatusEl.style.opacity = '1';
            }
        }
    }

    if (jassubActive && jassubInstance && jassubInstance.renderer) {
        // Force manual draw for WASM engine
        jassubInstance.renderer._draw(time, true);
    }
}

function seekTimelineToEvent(e, trackElement) {
    const rect = trackElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const duration = wavesurfer.getDuration();
    const time = (x / rect.width) * duration;
    const safeTime = Math.max(0, Math.min(duration, time));
    
    wavesurfer.setTime(safeTime);
    if (isVideo && mainVideo) mainVideo.currentTime = safeTime;
    return safeTime;
}

function renderBackgroundTrack() {
    console.log('Rendering background track. Data count:', backgrounds.length);
    backgroundTrack.innerHTML = '';
    const duration = getProjectDuration();
    const timelineWidth = getTimelineWidth();
    backgroundTrack.style.width = `${timelineWidth}px`;
    const rowHeight = 40;
    
    // Explicit Height Sync with buffer for scrollbar/UI
    const h = rowHeight + 20;
    backgroundTrack.style.height = `${h}px`;
    const bgContainer = document.getElementById('background-track-container');
    if (bgContainer) bgContainer.style.height = `${h}px`;

    backgrounds.forEach((bg, index) => {
        const block = document.createElement('div');
        block.className = 'track-block';
        const currentTime = wavesurfer.getCurrentTime();
        if (currentTime >= bg.start && currentTime <= bg.end) block.classList.add('active');
        block.dataset.id = bg.id;
        if (selectedBackgroundId === bg.id) block.classList.add('selected');

        const textWrapper = document.createElement('div');
        textWrapper.className = 'track-text';
        
        if (bg.path.startsWith('color:')) {
            const hex = bg.path.split(':')[1];
            textWrapper.textContent = `COLOR: ${hex}`;
        } else {
            const fileName = bg.path.split(/[\\\/]/).pop();
            textWrapper.textContent = `IMG: ${fileName}`;
        }
        block.appendChild(textWrapper);
// ...

        const left = (bg.start / duration) * 100;
        const width = ((bg.end - bg.start) / duration) * 100;
        block.style.left = `${left}%`;
        block.style.width = `${width}%`;
        block.style.top = '3px';

        // Resize Handles
        const leftHandle = document.createElement('div');
        leftHandle.className = 'resize-handle handle-left';
        const rightHandle = document.createElement('div');
        rightHandle.className = 'resize-handle handle-right';
        block.appendChild(leftHandle);
        block.appendChild(rightHandle);

        // Interaction
        let isResizing = false;
        let isDraggingBlock = false;
        let startX, startLeft, startWidth, handleType;

        block.onmousedown = (e) => {
            selectedBackgroundId = bg.id;
            selectedSubtitleIds = []; // Deselect subtitles when selecting backgrounds
            if (window.OverlayManager) window.OverlayManager.deselect();
            renderSubtitleList(); 
            renderBackgroundTrack();
            
            if (e.target.classList.contains('resize-handle')) {
                isResizing = true;
                handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
            } else {
                isDraggingBlock = true;
                seekTimelineToEvent(e, backgroundTrack);
            }
            startX = e.clientX;
            startLeft = (bg.start / duration) * backgroundTrack.offsetWidth;
            startWidth = ((bg.end - bg.start) / duration) * backgroundTrack.offsetWidth;
            e.stopPropagation();

            // Sort backgrounds and find neighbors for overlap prevention
            const sortedBGs = [...backgrounds].sort((a,b) => a.start - b.start);
            const myIndex = sortedBGs.findIndex(b => b.id === bg.id);
            const prevBG = myIndex > 0 ? sortedBGs[myIndex - 1] : null;
            const nextBG = myIndex < sortedBGs.length - 1 ? sortedBGs[myIndex + 1] : null;

            const onMouseMove = (e) => {
                if (!isResizing && !isDraggingBlock) return;
                const deltaX = e.clientX - startX;
                const trackWidth = backgroundTrack.offsetWidth;
                const duration = wavesurfer.getDuration();
                
                if (isResizing) {
                    if (handleType === 'left') {
                        let newStartTime = ((startLeft + deltaX) / trackWidth) * duration;
                        // Limit by prev neighbor
                        if (prevBG && newStartTime < prevBG.end) newStartTime = prevBG.end;
                        if (newStartTime < 0) newStartTime = 0;
                        if (newStartTime > bg.end - 0.1) newStartTime = bg.end - 0.1;

                        bg.start = newStartTime;
                        block.style.left = `${(bg.start / duration) * 100}%`;
                        block.style.width = `${((bg.end - bg.start) / duration) * 100}%`;
                    } else {
                        let newEndTime = ((startLeft + startWidth + deltaX) / trackWidth) * duration;
                        // Limit by next neighbor
                        if (nextBG && newEndTime > nextBG.start) newEndTime = nextBG.start;
                        if (newEndTime > duration) newEndTime = duration;
                        if (newEndTime < bg.start + 0.1) newEndTime = bg.start + 0.1;

                        bg.end = newEndTime;
                        block.style.width = `${((bg.end - bg.start) / duration) * 100}%`;
                    }
                } else if (isDraggingBlock) {
                    const blockDur = bg.end - bg.start;
                    let newStartTime = ((startLeft + deltaX) / trackWidth) * duration;
                    
                    // Limit by both neighbors
                    if (prevBG && newStartTime < prevBG.end) newStartTime = prevBG.end;
                    if (nextBG && (newStartTime + blockDur) > nextBG.start) newStartTime = nextBG.start - blockDur;
                    
                    if (newStartTime < 0) newStartTime = 0;
                    if (newStartTime + blockDur > duration) newStartTime = duration - blockDur;

                    bg.start = newStartTime;
                    bg.end = bg.start + blockDur;
                    block.style.left = `${(bg.start / duration) * 100}%`;
                }
                updatePreview(bg.start); // Live preview of the start position
            };

            const onMouseUp = () => {
                if (isResizing || isDraggingBlock) {
                    isResizing = false;
                    isDraggingBlock = false;
                    pushToHistory();
                    backgrounds.sort((a,b) => a.start - b.start);
                    renderBackgroundTrack(); // Clean re-render after interactive edit
                    ipcRenderer.invoke('save-backgrounds', backgrounds);
                }
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        };

        backgroundTrack.appendChild(block);
    });
}

function renderVideoTrack() {
    if (!videoTrack) return;
    videoTrack.innerHTML = '';
    
    // Explicit visibility check: Only show this track if a video background exists
    if (!currentVideoPath) {
        videoTrackContainer.style.display = 'none';
        return;
    }

    const vidDur = (mainVideo && !isNaN(mainVideo.duration)) ? mainVideo.duration : 0;
    const wsDur = (wavesurfer && typeof wavesurfer.getDuration === 'function') ? wavesurfer.getDuration() : 0;
    const mediaDuration = Math.max(vidDur, wsDur);

    if (mediaDuration <= 0) {
        videoTrackContainer.style.display = 'none';
        return;
    }
    
    videoTrackContainer.style.display = 'block';
    const timelineWidth = getTimelineWidth();
    videoTrack.style.width = `${timelineWidth}px`;
    
    const block = document.createElement('div');
    block.className = 'track-block video-block';
    
    // Position 0 to mediaDuration
    const duration = getProjectDuration();
    const widthPercent = (vidDur / duration) * 100;
    block.style.left = '0%';
    block.style.width = `${widthPercent}%`;
    block.style.height = '34px'; // Slightly smaller than track for margin
    block.style.top = '3px';
    
    // Label
    const label = document.createElement('div');
    label.className = 'track-text';
    label.style.fontWeight = 'bold';
    label.textContent = currentVideoPath ? currentVideoPath.split(/[\\/]/).pop() : 'Primary Media';
    block.appendChild(label);
    
    // Duration display
                 const durSpan = document.createElement('div');
    durSpan.className = 'track-duration';
    durSpan.textContent = `${mediaDuration.toFixed(2)}s`;
    block.appendChild(durSpan);
    
    if (isVideoSelected) block.classList.add('selected');
    
    block.addEventListener('click', (e) => {
        e.stopPropagation();
        deselectAll();
        isVideoSelected = true;
        seekTimelineToEvent(e, videoTrack);
        renderVideoTrack();
        renderSubtitleTrack();
        if (window.OverlayManager) window.OverlayManager.renderTimeline();
    });

    videoTrack.appendChild(block);

    // Gutter Label
    const gutter = document.createElement('div');
    gutter.className = 'track-gutter-label';
    gutter.textContent = 'VIDEO';
    gutter.style.backgroundColor = '#1b263b';
    gutter.style.color = '#778da9';
    videoTrack.appendChild(gutter);
}

function renderSubtitleTrack() {
    renderVideoTrack();
    subtitleTrack.innerHTML = '';
    
    // Track width and container setup
    const duration = getProjectDuration();
    const timelineWidth = getTimelineWidth();
    subtitleTrack.style.width = `${timelineWidth}px`;

    // Multi-Track: Determine total track count from persistent sub.track property
    const maxTrack = subtitles.length > 0 ? Math.max(...subtitles.map(s => s.track ?? 0)) : 0;
    const totalTracks = Math.max(minTrackCount, maxTrack + 1);
    const rowHeight = 40;

    // Explicit Height Sync: Add a buffer row for the "+ Track" button and scrollbar space
    const h = (totalTracks + 1) * rowHeight;
    subtitleTrack.style.height = `${h}px`;
    if (subtitleTrackContainer) subtitleTrackContainer.style.height = `${h}px`;

    // Render track gutter labels
    for (let t = 0; t < totalTracks; t++) {
        const label = document.createElement('div');
        label.className = 'track-gutter-label';
        label.textContent = `T${t + 1}`;
        label.style.top = `${t * rowHeight}px`;
        label.style.height = `${rowHeight}px`;
        // Click to select all subs in this track
        label.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedSubtitleIds = subtitles.filter(s => (s.track ?? 0) === t).map(s => s.id);
            renderSubtitleTrack();
            updatePreview(wavesurfer.getCurrentTime());
        });
        subtitleTrack.appendChild(label);
    }

    // "+ Track" button
    const addTrackBtn = document.createElement('div');
    addTrackBtn.className = 'track-gutter-label add-track-btn';
    addTrackBtn.textContent = '+';
    addTrackBtn.title = 'Add Track';
    addTrackBtn.style.top = `${totalTracks * rowHeight}px`;
    addTrackBtn.style.height = `${rowHeight}px`;
    addTrackBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        minTrackCount = totalTracks + 1;
        renderSubtitleTrack();
    });
    subtitleTrack.appendChild(addTrackBtn);

    subtitles.forEach((sub) => {
        const trackIndex = sub.track ?? 0;

        // Get actual index in the original subtitles array for the order label
        const originalIndex = subtitles.findIndex(s => s.id === sub.id);

        const block = document.createElement('div');
        block.className = 'track-block';
        
        const isSelected = selectedSubtitleIds.some(sid => String(sid).trim() === String(sub.id).trim());
        if (isSelected) {
            block.classList.add('selected');
            // console.log(`[Selection] Marking block yellow in renderSubtitleTrack: ${sub.id}`);
        }

        const currentTime = wavesurfer.getCurrentTime();
        if (currentTime >= sub.start && currentTime <= sub.end) block.classList.add('active');
        block.dataset.id = sub.id;
        block.dataset.track = trackIndex;
        
        // Position vertically based on persistent track property
        block.style.top = `${rowHeight * trackIndex + 3}px`;
        
        const orderLabel = document.createElement('div');
        orderLabel.className = 'track-order-label';
        orderLabel.textContent = originalIndex + 1;
        block.appendChild(orderLabel);
        
        const textWrapper = document.createElement('div');
        textWrapper.className = 'track-text';
        textWrapper.textContent = sub.text;
        textWrapper.style.color = sub.color || '#000000';
        block.appendChild(textWrapper);

        const durationSpan = document.createElement('div');
        durationSpan.className = 'track-duration';
        const dur = (sub.end - sub.start).toFixed(2);
        durationSpan.textContent = `${dur}s`;
        block.appendChild(durationSpan);
        
        block.title = `T${trackIndex + 1} | ${originalIndex + 1}. ${sub.text} (${dur}s)`;
        
        const left = (sub.start / duration) * 100;
        const width = ((sub.end - sub.start) / duration) * 100;
        
        block.style.left = `${left}%`;
        block.style.width = `${width}%`;
        
        // Resize Handles
        const leftHandle = document.createElement('div');
        leftHandle.className = 'resize-handle handle-left';
        
        const rightHandle = document.createElement('div');
        rightHandle.className = 'resize-handle handle-right';
        
        block.appendChild(leftHandle);
        block.appendChild(rightHandle);

        // Context Menu for Track Assignment
        block.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            showTrackContextMenu(e.clientX, e.clientY, sub, totalTracks);
        });
        
        // Resize/Drag State
        let isResizing = false;
        let isDraggingBlock = false;
        let startX, startY, startLeft, startWidth, startTrack, handleType;

        const onMouseDown = (e) => {
            if (e.button === 2) return; // Ignore right-click for drag
            const subId = sub.id;

            if (e.target.classList.contains('resize-handle')) {
                isResizing = true;
                handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
            } else if (e.currentTarget.classList.contains('track-block')) {
                isDraggingBlock = true;
                
                // Selection Logic (on Mousedown for instant feedback)
                if (e.ctrlKey || e.metaKey) {
                    if (selectedSubtitleIds.includes(subId)) {
                        selectedSubtitleIds = selectedSubtitleIds.filter(id => id !== subId);
                    } else {
                        selectedSubtitleIds.push(subId);
                    }
                } else if (e.shiftKey && selectedSubtitleIds.length > 0) {
                    const firstId = selectedSubtitleIds[0];
                    const firstIdx = subtitles.findIndex(s => s.id === firstId);
                    const currIdx = subtitles.findIndex(s => s.id === subId);
                    const startIdx = Math.min(firstIdx, currIdx);
                    const endIdx = Math.max(firstIdx, currIdx);
                    selectedSubtitleIds = subtitles.slice(startIdx, endIdx + 1).map(s => s.id);
                } else {
                    // Start dragging/selecting this one
                    if (!selectedSubtitleIds.includes(subId)) {
                        selectedSubtitleIds = [subId];
                    }
                    seekTimelineToEvent(e, subtitleTrack);
                }
                onSelectionChanged();
            } else {
                return;
            }

            startX = e.clientX;
            startY = e.clientY;
            startLeft = parseFloat(block.style.left);
            startWidth = parseFloat(block.style.width);
            startTrack = sub.track ?? 0;

            // Multi-segment Initial State Capture
            groupInitialStates = selectedSubtitleIds.map(id => {
                const s = subtitles.find(item => item.id === id);
                return {
                    id: id,
                    start: s.start,
                    end: s.end,
                    track: s.track ?? 0
                };
            });
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            e.preventDefault();
            e.stopPropagation(); // Prevent deselection from container
        };

            const onMouseMove = (e) => {
            if (!isResizing && !isDraggingBlock) return;
            
            let dx = e.clientX - startX;
            let dy = e.clientY - startY;

            // Axis Locking (Explicit X or Y keys only)
            if (isDraggingBlock) {
                if (isXKeyPressed) {
                    dy = 0; // Lock to horizontal
                } else if (isYKeyPressed) {
                    dx = 0; // Lock to vertical
                }
            }

            const containerWidth = subtitleTrack.offsetWidth;
            const dxPercent = (dx / containerWidth) * 100;
            
            // Snapping Parameters
            const snapThresholdSeconds = (10 / containerWidth) * duration; // Snap if within 10 pixels
            const snapTargets = [...markers];
            subtitles.forEach(s => {
                if (s.id !== sub.id) {
                    snapTargets.push(s.start);
                    snapTargets.push(s.end);
                }
            });

            const findSnapTime = (targetTime) => {
                const nearest = snapTargets.reduce((prev, curr) => {
                    return (Math.abs(curr - targetTime) < Math.abs(prev - targetTime) ? curr : prev);
                }, Infinity);
                return Math.abs(nearest - targetTime) < snapThresholdSeconds ? nearest : targetTime;
            };

            if (isResizing) {
                if (handleType === 'left') {
                    const rawNewLeft = startLeft + dxPercent;
                    let newStartTime = (rawNewLeft / 100) * duration;
                    newStartTime = findSnapTime(newStartTime);
                    
                    const newLeft = (newStartTime / duration) * 100;
                    const newWidth = startWidth - (newLeft - startLeft);
                    
                    if (newWidth > 0.1) {
                        // Check collision on current track for resize
                        if (!hasCollision(sub.id, sub.track, newStartTime, sub.end)) {
                            block.style.left = `${newLeft}%`;
                            block.style.width = `${newWidth}%`;
                            sub.start = newStartTime;
                        }
                    }
                } else {
                    const rawNewWidth = startWidth + dxPercent;
                    let newEndTime = ((startLeft + rawNewWidth) / 100) * duration;
                    newEndTime = findSnapTime(newEndTime);
                    
                    const newWidth = (newEndTime / duration) * 100 - startLeft;
                    if (newWidth > 0.1) {
                        // Check collision on current track for resize
                        if (!hasCollision(sub.id, sub.track, sub.start, newEndTime)) {
                            block.style.width = `${newWidth}%`;
                            sub.end = newEndTime;
                        }
                    }
                }
            } else if (isDraggingBlock) {
                const deltaTime = (dxPercent / 100) * duration;
                const deltaTrack = Math.round(dy / rowHeight);

                // Validation Step: Can the WHOLE group move to these coordinates?
                let canMoveHorizontal = true;
                let canMoveVertical = true;

                groupInitialStates.forEach(state => {
                    const blockDur = state.end - state.start;
                    const potS = state.start + deltaTime;
                    const potT = state.track + deltaTrack;
                    
                    // Check horizontal move validity
                    if (hasCollision(state.id, state.track, potS, potS + blockDur, selectedSubtitleIds)) {
                        canMoveHorizontal = false;
                    }
                    // Check vertical move validity (check against potential horizontal if horizontal was valid)
                    if (hasCollision(state.id, potT, state.start, state.end, selectedSubtitleIds)) {
                        canMoveVertical = false;
                    }
                });

                const finalDTime = canMoveHorizontal ? deltaTime : 0;
                const finalDTrack = canMoveVertical ? deltaTrack : 0;

                // Update ALL selected segments
                groupInitialStates.forEach(state => {
                    const groupSub = subtitles.find(s => s.id === state.id);
                    if (!groupSub) return;

                    const blockDur = state.end - state.start;
                    let newS = state.start + finalDTime;
                    
                    // Snapping for primary sub only
                    if (groupSub.id === sub.id && canMoveHorizontal) {
                        const snappedS = findSnapTime(newS);
                        const snappedE = findSnapTime(newS + blockDur);
                        if (snappedS !== newS) newS = snappedS;
                        else if (snappedE !== (newS + blockDur)) newS = snappedE - blockDur;
                    }

                    if (newS < 0) newS = 0;
                    if (newS + blockDur > duration) newS = duration - blockDur;

                    let targetTrack = Math.max(0, state.track + finalDTrack);

                    // Update sub object
                    groupSub.start = newS;
                    groupSub.end = newS + blockDur;
                    groupSub.track = targetTrack;

                    // Update DOM block for this sub
                    const subBlock = subtitleTrack.querySelector(`.track-block[data-id="${groupSub.id}"]`);
                    if (subBlock) {
                        subBlock.style.left = `${(groupSub.start / duration) * 100}%`;
                        subBlock.style.top = `${targetTrack * rowHeight + 3}px`;
                        // Update duration text
                        const durEl = subBlock.querySelector('.track-duration');
                        if (durEl) durEl.textContent = `${(groupSub.end - groupSub.start).toFixed(2)}s`;
                    }
                });
            }
            updatePreview(wavesurfer.getCurrentTime());
            syncJassub();
        };

        const onMouseUp = () => {
            if (isResizing || isDraggingBlock) {
                isResizing = false;
                isDraggingBlock = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                
                // Re-render the track to handle potential new overlaps
                renderSubtitleTrack();
                renderSubtitleList();
                syncJassub();
                ipcRenderer.invoke('save-subtitles', subtitles);
            }
        };

        block.addEventListener('mousedown', (e) => {
             onMouseDown(e);
             syncJassub(); // Refresh on selection click
        });
        
        subtitleTrack.appendChild(block);
    });

    // Update container height: tracks + add-track button row
    subtitleTrack.style.height = `${(totalTracks + 1) * rowHeight}px`;
}

// Track Context Menu
/**
 * Resets the timing of selected segments (or an explicitly provided one) to their original source values.
 */
function resetSelectedSegmentsTiming(explicitSub = null) {
    const targetSubs = (explicitSub && !selectedSubtitleIds.includes(explicitSub.id))
        ? [explicitSub]
        : subtitles.filter(s => selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));

    if (targetSubs.length === 0) {
        showToast('Select a segment to reset timing.');
        return;
    }
    
    pushToHistory();
    
    targetSubs.forEach(s => {
        if (s.originalStart !== undefined) s.start = s.originalStart;
        if (s.originalEnd !== undefined) s.end = s.originalEnd;
        if (s.originalTrack !== undefined) {
            let finalTrack = s.originalTrack;
            while (hasCollision(s.id, finalTrack, s.start, s.end)) {
                finalTrack++;
            }
            s.track = finalTrack;
        }
    });
    
    renderSubtitleTrack();
    renderSubtitleList();
    updatePreview(wavesurfer.getCurrentTime());
    syncJassub();
    ipcRenderer.invoke('save-subtitles', subtitles);
    showToast(`Reset ${targetSubs.length} segment(s) to original timing`);
}

function showTrackContextMenu(x, y, sub, totalTracks) {
    // Remove any existing context menu
    const existingMenu = document.getElementById('track-context-menu');
    if (existingMenu) existingMenu.remove();

    const menu = document.createElement('div');
    menu.id = 'track-context-menu';
    menu.className = 'track-context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    // "Move to Track" submenu
    for (let t = 0; t < Math.max(totalTracks, 1) + 1; t++) {
        const item = document.createElement('div');
        item.className = 'context-menu-item';
        if ((sub.track ?? 0) === t) item.classList.add('active');
        item.textContent = `Track ${t + 1}`;
        item.addEventListener('click', () => {
            // Apply to all selected subs if this sub is selected, else just this one
            const targetSubs = selectedSubtitleIds.includes(sub.id)
                ? subtitles.filter(s => selectedSubtitleIds.includes(s.id))
                : [sub];
            
            targetSubs.forEach(s => {
                let finalTrack = t;
                while (hasCollision(s.id, finalTrack, s.start, s.end)) {
                    finalTrack++;
                }
                s.track = finalTrack;
            });
            
            menu.remove();
            renderSubtitleTrack();
            ipcRenderer.invoke('save-subtitles', subtitles);
            showToast(`Moved to Track ${t + 1}${targetSubs[0].track !== t ? ' (Offset to avoid collision)' : ''}`);
        });
        menu.appendChild(item);
    }

    // Reset Timing / Track option
    const resetItem = document.createElement('div');
    resetItem.className = 'context-menu-item';
    resetItem.style.borderTop = '1px dashed rgba(255, 255, 255, 0.2)';
    resetItem.style.marginTop = '4px';
    resetItem.textContent = 'Reset Original Timing (U)';
    resetItem.addEventListener('click', () => {
        resetSelectedSegmentsTiming(sub);
        menu.remove();
    });
    menu.appendChild(resetItem);

    document.body.appendChild(menu);

    // Close on outside click
    const closeMenu = (e) => {
        if (!menu.contains(e.target)) {
            menu.remove();
            document.removeEventListener('mousedown', closeMenu);
        }
    };
    setTimeout(() => document.addEventListener('mousedown', closeMenu), 10);
}


// Solid Color Import via Color Picker
if (resourceAddColorInput) {
    resourceAddColorInput.addEventListener('change', (e) => {
        const hex = e.target.value; // e.g., #ff0000
        const colorKey = `color:${hex}`;
        if (!projectAssets.includes(colorKey)) {
            projectAssets.push(colorKey);
            renderProjectAssets();
            ipcRenderer.invoke('save-project-assets', projectAssets);
        }
        // Reset so same color can be picked again if cleared
        e.target.value = '#000000';
    });
}

// Direct Drop Handling from OS
assetsList.addEventListener('dragover', (e) => {
    e.preventDefault();
    assetsList.classList.add('drag-over');
});

assetsList.addEventListener('dragleave', () => {
    assetsList.classList.remove('drag-over');
});

assetsList.addEventListener('drop', (e) => {
    e.preventDefault();
    assetsList.classList.remove('drag-over');
    
    const files = Array.from(e.dataTransfer.files);
    console.log('Files dropped into Resources Hub:', files.length);
    
    if (files.length > 0) {
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
        files.forEach(file => {
            const path = file.path;
            const ext = (path && path.includes('.')) ? path.split('.').pop().toLowerCase() : '';
            if (path && !projectAssets.includes(path) && (imageExtensions.includes('.' + ext))) {
                projectAssets.push(path);
            }
        });
        renderProjectAssets();
        ipcRenderer.invoke('save-project-assets', projectAssets);
    }
});


function deselectAll() {
    console.log('[Selection] deselectAll() called');
    // console.trace(); // Enable if we need to find rogue calls
    selectedSubtitleIds = [];
    selectedBackgroundId = null;
    isVideoSelected = false;
    if (window.OverlayManager) window.OverlayManager.deselect();
    
    // Refresh all tracks to clear highlights
    renderVideoTrack();
    renderSubtitleTrack();
    if (window.OverlayManager) window.OverlayManager.renderTimeline();
    syncTimelineHighlights();
}

function renderSubtitleList() {
    subtitleList.innerHTML = '';
    subtitles.forEach((sub, index) => {
        const item = document.createElement('div');
        item.className = 'subtitle-item';
        
        const contentWrapper = document.createElement('div');
        contentWrapper.className = 'content-wrapper';
        
        const textEl = document.createElement('div');
        textEl.className = 'text editable';
        textEl.contentEditable = 'true';
        textEl.textContent = sub.text;
        
        // Prevent click-to-seek from firing if we are typing
        textEl.onclick = (e) => e.stopPropagation();
        
        textEl.onblur = (e) => {
            const newText = e.target.textContent.trim();
            if (newText !== sub.text) {
                sub.text = newText;
                renderSubtitleTrack(); // Sync timeline view
                syncJassub();
                ipcRenderer.invoke('save-subtitles', subtitles);
            }
        };

        contentWrapper.innerHTML = `
            <div class="order-number">${index + 1}</div>
            <div class="info-group">
                <div class="time-info">${formatTime(sub.start)} --> ${formatTime(sub.end)}</div>
            </div>
        `;
        
        const infoGroup = contentWrapper.querySelector('.info-group');
        infoGroup.appendChild(textEl);
        
        contentWrapper.onclick = () => {
            wavesurfer.setTime(sub.start);
            if (isVideo) mainVideo.currentTime = sub.start;
            
            // Set selection and sync pickers
            selectedSubtitleIds = [sub.id];
            onSelectionChanged();
        };
        
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'delete-btn';
        deleteBtn.innerHTML = '×';
        deleteBtn.title = 'Remove subtitle';
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            deleteSubtitle(sub.id);
        };
        
        item.appendChild(contentWrapper);
        item.appendChild(deleteBtn);
        subtitleList.appendChild(item);
    });
}

function deleteSubtitle(id) {
    subtitles = subtitles.filter(sub => sub.id !== id);
    renderSubtitleList();
    renderSubtitleTrack();
    ipcRenderer.invoke('save-subtitles', subtitles);
}

// Marker Logic
function addMarker() {
    const time = wavesurfer.getCurrentTime();
    // Don't add duplicate markers at the same time
    if (markers.some(m => Math.abs(m - time) < 0.1)) return;
    
    markers.push(time);
    markers.sort((a, b) => a - b);
    renderMarkers();
    ipcRenderer.invoke('save-markers', markers);
}

function renderMarkers() {
    markerLayer.innerHTML = '';
    
    const duration = wavesurfer.getDuration();
    if (!duration) return;

    markers.forEach(time => {
        const marker = document.createElement('div');
        marker.className = 'timeline-marker';
        const left = (time / duration) * 100;
        marker.style.left = `${left}%`;
        markerLayer.appendChild(marker);
    });
}

function clearMarkers() {
    markers = [];
    renderMarkers();
    ipcRenderer.invoke('save-markers', markers);
}

// Drag and Drop Logic for Mapping
let lastTimingSelection = null;

const waveformContainer = document.getElementById('waveform-container');

// Mapping Drop Listeners for both waveform and tracks
[waveformContainer, subtitleTrackContainer, backgroundTrackContainer, videoTrackContainer].forEach(container => {
    container.addEventListener('dragenter', (e) => {
        e.preventDefault();
        container.classList.add('drag-over');
    });

    container.addEventListener('dragleave', () => {
        container.classList.remove('drag-over');
    });

    container.addEventListener('dragover', (e) => {
        e.preventDefault();
        container.classList.add('drag-over');

        const duration = wavesurfer.getDuration();
        if (!duration || !ghostBlock) return;

        const rect = container.getBoundingClientRect();
        const timelineWrapper = document.getElementById('timeline-scroll-wrapper');
        const scrollLeft = timelineWrapper ? timelineWrapper.scrollLeft : 0;
        
        const localX = e.clientX - rect.left;
        const totalX = localX + scrollLeft;
        
        // Use the reliable calculation for total width same as in ruler
        const zoom = Number(zoomSlider.value);
        const totalWidth = (duration / 100) * zoom;

        if (totalWidth <= 0) return;

        let dropTime = (totalX / totalWidth) * duration;
        const defaultDur = 3;

        // Position ghost block
        ghostBlock.classList.remove('hidden');
        ghostBlock.style.display = 'block'; // Force override if needed
        ghostBlock.style.left = `${(totalX / totalWidth) * 100}%`;
        ghostBlock.style.width = `${(defaultDur / duration) * 100}%`;
        
        console.log('Drag Preview:', { dropTime, localX, scrollLeft, totalWidth, dragging: !!draggingAssetPath });

        if (draggingAssetPath) {
            ghostBlock.style.backgroundImage = `url('file://${draggingAssetPath.replace(/\\/g, '/')}')`;
            ghostBlock.style.backgroundSize = 'cover';
            ghostBlock.style.backgroundPosition = 'center';
        }

        // Live Preview on Canvas
        updatePreview(dropTime);
    });

    container.addEventListener('dragleave', () => {
        container.classList.remove('drag-over');
        if (ghostBlock) ghostBlock.classList.add('hidden');
    });

    container.addEventListener('drop', async (e) => {
        e.preventDefault();
        container.classList.remove('drag-over');
        if (ghostBlock) ghostBlock.classList.add('hidden');
        
        const duration = wavesurfer.getDuration();
        if (!duration) return;

        // Correct offset calculation including scroll position
        const rect = container.getBoundingClientRect();
        const timelineWrapper = document.getElementById('timeline-scroll-wrapper');
        const scrollLeft = timelineWrapper ? timelineWrapper.scrollLeft : 0;
        
        // Find the internal content div for total width reference
        const waveformWrapper = wavesurfer.getWrapper().querySelector('div');
        const totalWidth = waveformWrapper ? waveformWrapper.offsetWidth : container.offsetWidth;

        const localX = e.clientX - rect.left;
        const totalX = localX + scrollLeft;
        let dropTime = (totalX / totalWidth) * duration;
        
        const libAssetPath = e.dataTransfer.getData('application/asset-path');
        const videoAssetPath = e.dataTransfer.getData('application/video-asset-path');
        const osFiles = e.dataTransfer.files;

        console.log('Drop data:', { libAssetPath, videoAssetPath, osFileCount: osFiles.length });

        if (videoAssetPath) {
            console.log('Adding video segment from library:', videoAssetPath);
            if (typeof addVideoSegmentAtTime === 'function') {
                addVideoSegmentAtTime(videoAssetPath, dropTime);
            }
        } else if (libAssetPath) {
            console.log('Adding single background from library:', libAssetPath);
            // Case 1: Dragging from Library
            addSingleBackgroundAtTime(libAssetPath, dropTime);
        } else if (osFiles && osFiles.length > 0) {
            console.log('Adding OS files to timeline:', osFiles.length);
            // Case 2: Dragging from OS directly to Timeline
            const paths = Array.from(osFiles).map(f => f.path).filter(p => !!p);
            if (paths.length > 0) {
                // Ensure they are in our project library too
                paths.forEach(p => {
                     if (!projectAssets.includes(p)) projectAssets.push(p);
                });
                renderProjectAssets();
                ipcRenderer.invoke('save-project-assets', projectAssets);
                
                // Add all to timeline sequentially
                addMultipleBackgroundsAtTime(paths, dropTime);
            }
        }
        e.stopPropagation();
    });
});

async function addSingleBackgroundAtTime(path, targetTime, customDur = null) {
    const duration = wavesurfer.getDuration();
    const desiredDuration = customDur || parseFloat(assetDurInput.value) || 3.0;
    
    backgrounds.sort((a,b) => a.start - b.start);
    let safeStartTime = targetTime;
    for (const bg of backgrounds) {
        if (safeStartTime >= bg.start && safeStartTime < bg.end) {
            safeStartTime = bg.end;
        }
    }
    
    if (safeStartTime >= duration) return;

    // Capture Dimensions
    const img = new Image();
    img.src = `file://${path}`;
    await new Promise(r => { img.onload = r; img.onerror = r; });

    backgrounds.push({
        id: Date.now() + Math.random(),
        start: safeStartTime,
        end: Math.min(duration, safeStartTime + desiredDuration),
        path: path,
        width: img.naturalWidth || 1920,
        height: img.naturalHeight || 1080,
        x: 50,
        y: 50,
        scale: 1.0,
        rotation: 0
    });
    
    backgrounds.sort((a,b) => a.start - b.start);
    renderBackgroundTrack();
    updatePreview(safeStartTime);
    ipcRenderer.invoke('save-backgrounds', backgrounds);
}

async function addMultipleBackgroundsAtTime(paths, startTime) {
    const duration = wavesurfer.getDuration();
    const desiredDuration = 3;
    let nextStartTime = startTime;

    for (const path of paths) {
        backgrounds.sort((a,b) => a.start - b.start);
        let safeStartTime = nextStartTime;
        for (const bg of backgrounds) {
             if (safeStartTime >= bg.start && safeStartTime < bg.end) {
                 safeStartTime = bg.end;
             }
        }
        
        if (safeStartTime < duration) {
            // Capture Dimensions
            const img = new Image();
            img.src = `file://${path}`;
            await new Promise(r => { img.onload = r; img.onerror = r; });

            backgrounds.push({
                id: Date.now() + Math.random(),
                start: safeStartTime,
                end: Math.min(duration, safeStartTime + desiredDuration),
                path: path,
                width: img.naturalWidth || 1920,
                height: img.naturalHeight || 1080,
                x: 50,
                y: 50,
                scale: 1.0,
                rotation: 0
            });
            nextStartTime = safeStartTime + desiredDuration;
        }
    }

    backgrounds.sort((a,b) => a.start - b.start);
    renderBackgroundTrack();
    updatePreview(startTime);
    ipcRenderer.invoke('save-backgrounds', backgrounds);
}

// Mouse Wheel Zoom & Scroll
timelineContainer.addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
        // Zoom: Ctrl + Wheel
        e.preventDefault();
        const delta = e.deltaY > 0 ? -20 : 20;
        const newZoom = Math.max(10, Math.min(1000, Number(zoomSlider.value) + delta));
        zoomSlider.value = newZoom;
        wavesurfer.zoom(newZoom);
    } else if (e.shiftKey) {
        // Horizontal Scroll: Shift + Wheel
        e.preventDefault();
        const scrollAmount = e.deltaY;
        if (timelineScrollWrapper) {
            timelineScrollWrapper.scrollLeft += scrollAmount;
            syncTrackScroll();
        }
    } else {
        // Playhead Position: Normal Wheel
        e.preventDefault();
        const seekAmount = e.deltaY > 0 ? 0.5 : -0.5; // Small increment for fine control
        const newTime = Math.max(0, Math.min(wavesurfer.getDuration(), wavesurfer.getCurrentTime() + seekAmount));
        wavesurfer.setTime(newTime);
        if (isVideo) mainVideo.currentTime = newTime;
    }
}, { passive: false });


async function importSubtitleFile(shouldReplace = false) {
    const response = await ipcRenderer.invoke('import-tts-json'); // Keeping the IPC name back-compat for now or refactor
    if (!response) return;

    const { content, filePath } = response;
    let newSubtitles = [];

    if (filePath.toLowerCase().endsWith('.json')) {
        try {
            const data = JSON.parse(content);
            if (Array.isArray(data)) {
                data.forEach(item => {
                    if (item.text && item.start !== undefined) {
                        let start = parseFloat(item.start);
                        let end = item.end !== undefined ? parseFloat(item.end) : 
                                  item.duration !== undefined ? start + parseFloat(item.duration) : 
                                  start + 2;
                        newSubtitles.push({ 
                            id: Date.now() + Math.random(), 
                            start, end, 
                            text: item.text,
                            color: '#000000ff', // Standard black text
                            shadowColor: '#00000000', // No shadow by default on white for cleaner look
                            align: 'center',
                            entranceEffect: 'glitch',
                            x: 50,
                            y: 50
                        });
                    }
                });
            }
        } catch (e) {
            alert('Failed to parse JSON: ' + e.message);
            return;
        }
    } else if (filePath.toLowerCase().endsWith('.srt')) {
        newSubtitles = parseSrt(content);
    } else if (filePath.toLowerCase().endsWith('.ass') || filePath.toLowerCase().endsWith('.ssa')) {
        newSubtitles = parseAss(content);
    }

    if (newSubtitles.length > 0) {
        if (shouldReplace) {
            pushToHistory();
            subtitles = [];
        }
        subtitles = [...subtitles, ...newSubtitles.map(s => ({ 
            ...s, 
            track: s.track ?? 0,
            originalStart: s.originalStart !== undefined ? s.originalStart : s.start,
            originalEnd: s.originalEnd !== undefined ? s.originalEnd : s.end,
            originalTrack: s.originalTrack !== undefined ? s.originalTrack : (s.track ?? 0)
        }))];
        subtitles.sort((a, b) => a.start - b.start);
        currentSubPath = filePath;
        renderSubtitleTrack();
        updateProjectFilesUI();
        ipcRenderer.invoke('save-subtitles', subtitles);

        // Auto-Import Audio logic
        const autoImportToggle = document.getElementById('auto-import-sub-toggle');
        if (autoImportToggle && autoImportToggle.checked) {
            tryAutoImportAudio(filePath);
        }

        alert(`Successfully imported ${newSubtitles.length} subtitles.`);
    } else {
        alert('No valid subtitles found in the file.');
    }
}

function parseSrt(data) {
    const subs = [];
    const blocks = data.trim().split(/\n\s*\n/);
    
    blocks.forEach(block => {
        const lines = block.split('\n');
        if (lines.length >= 3) {
            const timeLine = lines[1];
            const textLines = lines.slice(2).join('\n');
            const match = timeLine.match(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/);
            
            if (match) {
                const start = srtTimeToSeconds(match[1]);
                const end = srtTimeToSeconds(match[2]);
                subs.push({ 
                    id: Date.now() + Math.random(), 
                    start, end, 
                    text: textLines,
                    color: '#000000ff',
                    shadowColor: '#00000000',
                    align: 'center',
                    entranceEffect: 'glitch',
                    x: 50,
                    y: 50
                });
            }
        }
    });
    return subs;
}

function srtTimeToSeconds(time) {
    const [hms, ms] = time.split(',');
    const [h, m, s] = hms.split(':');
    return parseInt(h) * 3600 + parseInt(m) * 60 + parseInt(s) + parseInt(ms) / 1000;
}

function parseAss(content) {
    const subs = [];
    const lines = content.split(/\r?\n/);
    const overwriteInternalStyles = importOverwriteToggle ? importOverwriteToggle.checked : true;
    
    // 1. Initial Style Map
    const styleMap = {};
    lines.forEach(line => {
        if (line.startsWith('Style:')) {
            const parts = line.split(',');
            if (parts.length >= 4) {
                const name = parts[0].replace('Style:', '').trim();
                const colorHex = parts[3].trim(); // Primary color
                // Convert &HAA BB GG RR format to #RRGGBB
                const raw = colorHex.replace('&H', '').replace('&', '');
                const bgr = raw.length >= 6 ? raw.substring(raw.length - 6) : raw.padStart(6, '0');
                const rgb = `${bgr.substring(4,6)}${bgr.substring(2,4)}${bgr.substring(0,2)}`;
                styleMap[name] = `#${rgb.toLowerCase()}`;
            }
        }
    });

    lines.forEach(line => {
        if (line.startsWith('Dialogue:')) {
            const parts = line.split(',');
            if (parts.length >= 10) {
                const styleName = parts[3].trim();
                const startStr = parts[1].trim();
                const endStr = parts[2].trim();
                const rawText = parts.slice(9).join(',').trim();
                
                // Base metadata
                const subObj = {
                    id: Date.now() + Math.random(),
                    start: assTimeToSeconds(startStr),
                    end: assTimeToSeconds(endStr),
                    text: rawText.replace(/\{.*?\}/g, '').replace(/\\N/g, '\n'),
                    shadowColor: '#00000000',
                    color: '#000000ff',
                    align: 'center',
                    entranceEffect: 'glitch',
                    x: 50,
                    y: 50
                };

                // Map default color from Style
                if (styleMap[styleName]) subObj.color = styleMap[styleName] + 'ff';

                if (!overwriteInternalStyles) {
                    subObj.isRich = true;
                    let html = rawText.replace(/\\N/g, '<br>');
                    const tags = html.split(/(\{.*?\})/);
                    let result = '';
                    let openSpan = false;
                    
                    tags.forEach(t => {
                        if (t.startsWith('{') && t.endsWith('}')) {
                            // Extract multi-tags inside brace: {\c&H...&\fs... }
                            const content = t.substring(1, t.length - 1);
                            const segments = content.split('\\').filter(s => s.length > 0);
                            
                            segments.forEach(seg => {
                                const cMatch = seg.match(/^(?:1?c)&H([0-9a-fA-F]{2,8})&?/);
                                if (cMatch) {
                                    const raw = cMatch[1];
                                    const bgr = raw.length >= 6 ? raw.substring(raw.length - 6) : raw.padStart(6, '0');
                                    const rgb = `${bgr.substring(4,6)}${bgr.substring(2,4)}${bgr.substring(0,2)}`;
                                    if (openSpan) result += '</span>';
                                    result += `<span style="color: #${rgb.toLowerCase()};">`;
                                    openSpan = true;
                                }
                                if (seg.startsWith('r')) {
                                    if (openSpan) result += '</span>';
                                    openSpan = false;
                                }
                            });
                        } else {
                            result += t;
                        }
                    });
                    if (openSpan) result += '</span>';
                    subObj.text = result;

                    // pos mapping
                    const posMatch = rawText.match(/\\pos\((\d+),(\d+)\)/);
                    if (posMatch) {
                        const ratio = aspectRatioSelector.value;
                        let resX = 1920, resY = 1080;
                        if (ratio === '9/16') { resX = 1080; resY = 1920; }
                        else if (ratio === '1/1') { resX = 1080; resY = 1080; }
                        else if (ratio === '4/5') { resX = 1080; resY = 1350; }
                        subObj.x = (parseInt(posMatch[1]) / resX) * 100;
                        subObj.y = (parseInt(posMatch[2]) / resY) * 100;
                    }
                }
                
                if (!isNaN(subObj.start) && !isNaN(subObj.end)) {
                    subs.push(subObj);
                }
            }
        }
    });
    return subs;
}

function assTimeToSeconds(time) {
    const parts = time.split(':');
    if (parts.length < 3) return NaN;
    const h = parseInt(parts[0]);
    const m = parseInt(parts[1]);
    const s = parseFloat(parts[2]);
    return h * 3600 + m * 60 + s;
}

// Event Listeners

loadAudioBtn.addEventListener('click', async () => {
    const filePath = await ipcRenderer.invoke('open-media-file');
    if (filePath) {
        loadMedia(filePath, false); // Force Audio
    }
});

assetAddPlayheadBtn.addEventListener('click', () => {
    // Sync with Asset Managers
    if (window.VideoAssetManager && window.VideoAssetManager.selectedPath) {
        selectedVideoAssetPath = window.VideoAssetManager.selectedPath;
    }
    const selectedAudioPath = window.AudioAssetManager ? window.AudioAssetManager.selectedPath : null;

    const playheadTime = wavesurfer.getCurrentTime();
    
    if (selectedAudioPath) {
        if (window.AudioTimelineManager) {
            window.AudioTimelineManager.addSegment(selectedAudioPath, playheadTime);
        }
    } else if (selectedVideoAssetPath) {
        if (typeof addVideoSegmentAtTime === 'function') {
            addVideoSegmentAtTime(selectedVideoAssetPath, playheadTime);
        }
    } else if (selectedAssetPath) {
        addSingleBackgroundAtTime(selectedAssetPath, playheadTime);
    } else {
        alert('Please select an image, video, or audio asset from the library first.');
    }
});

assetFillBtn.addEventListener('click', () => {
    if (window.VideoAssetManager && window.VideoAssetManager.selectedPath) {
        selectedVideoAssetPath = window.VideoAssetManager.selectedPath;
    }

    const path = selectedVideoAssetPath || selectedAssetPath;
    if (!path) {
        alert('Please select an image or video from the list first.');
        return;
    }
    const duration = getProjectDuration();
    if (!duration) return;
    
    const typeLabel = selectedVideoAssetPath ? 'video' : 'image';
    if (confirm(`Fill the entire project timeline with the selected ${typeLabel}? (This will clear existing track data)`)) {
        if (selectedVideoAssetPath) {
            videoSegments = [{
                id: Date.now(),
                start: 0,
                end: duration,
                path: selectedVideoAssetPath,
                x: 50, y: 50, scale: 1.0, rotation: 0
            }];
            renderVideoTrack();
            ipcRenderer.invoke('save-video-segments', videoSegments);
        } else {
            backgrounds = [{
                id: Date.now(),
                start: 0,
                end: duration,
                path: selectedAssetPath,
                x: 50, y: 50
            }];
            renderBackgroundTrack();
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
        updatePreview(wavesurfer.getCurrentTime());
    }
});

assetReplaceSegmentBtn.addEventListener('click', replaceCurrentSegment);

async function replaceCurrentSegment() {
    if (!selectedBackgroundId) {
        showToast('Please select a timeline segment (Background Image or Video) to replace.');
        return;
    }

    // 1. Identify target segment
    let target = backgrounds.find(bg => bg.id === selectedBackgroundId);
    let isVideoSegment = false;
    if (!target) {
        target = videoSegments.find(vs => vs.id === selectedBackgroundId);
        isVideoSegment = true;
    }

    if (!target) {
        showToast('Could not find selected segment data.');
        return;
    }

    // 2. Identify source asset
    // Rule: If target is video segment, prioritize VideoAssetManager selection.
    // If target is background (image/color), prioritize selectedAssetPath.
    let sourcePath = null;
    if (isVideoSegment) {
        sourcePath = (window.VideoAssetManager && window.VideoAssetManager.selectedPath) || selectedVideoAssetPath;
    } else {
        sourcePath = selectedAssetPath;
    }
    
    if (!sourcePath) {
        const type = isVideoSegment ? 'video' : 'image/color';
        showToast(`Please select a ${type} from the library to replace with.`);
        return;
    }

    pushToHistory();

    // 3. Update Path
    target.path = sourcePath;

    // 4. Update Dimensions if it's an image replacement
    // (Preserve scale/rotation/pos but update native resolution for math)
    if (!sourcePath.startsWith('color:') && !isVideoSegment) {
        const img = new Image();
        img.src = `file://${sourcePath}`;
        await new Promise(r => { img.onload = r; img.onerror = r; });
        target.width = img.naturalWidth || 1920;
        target.height = img.naturalHeight || 1080;
    }

    // 5. Finalize
    if (isVideoSegment) {
        renderVideoTrack();
        ipcRenderer.invoke('save-video-segments', videoSegments);
    } else {
        renderBackgroundTrack();
        ipcRenderer.invoke('save-backgrounds', backgrounds);
    }
    
    updatePreview(wavesurfer.getCurrentTime());
    showToast('Segment source replaced successfully');
}

timelineSplitBtn?.addEventListener('click', splitSelectedSegment);

function splitSelectedSegment() {
    const time = wavesurfer.getCurrentTime();
    pushToHistory();

    // 1. Check Backgrounds/Videos (selectedBackgroundId)
    if (selectedBackgroundId) {
        let seg = backgrounds.find(bg => bg.id === selectedBackgroundId) || 
                  videoSegments.find(vs => vs.id === selectedBackgroundId);
        
        if (seg) {
            if (time > seg.start + 0.1 && time < seg.end - 0.1) {
                const newSeg = JSON.parse(JSON.stringify(seg));
                newSeg.id = Date.now() + Math.random();
                newSeg.start = time;
                
                const oldEnd = seg.end;
                seg.end = time;
                
                if (backgrounds.includes(seg)) {
                    backgrounds.push(newSeg);
                    backgrounds.sort((a,b) => a.start - b.start);
                    renderBackgroundTrack();
                    ipcRenderer.invoke('save-backgrounds', backgrounds);
                } else {
                    videoSegments.push(newSeg);
                    videoSegments.sort((a,b) => a.start - b.start);
                    renderVideoTrack();
                    ipcRenderer.invoke('save-video-segments', videoSegments);
                }
                
                selectedBackgroundId = newSeg.id;
                updatePreview(time);
                showToast('Segment Split ✂️');
                return;
            }
        }
    }

    // 2. Check Subtitles (selectedSubtitleIds)
    if (selectedSubtitleIds.length === 1) {
        const subId = selectedSubtitleIds[0];
        const sub = subtitles.find(s => String(s.id).trim() === String(subId).trim());
        if (sub) {
            if (time > sub.start + 0.1 && time < sub.end - 0.1) {
                const newSub = JSON.parse(JSON.stringify(sub));
                newSub.id = Date.now() + Math.random();
                newSub.start = time;
                
                sub.end = time;
                
                subtitles.push(newSub);
                subtitles.sort((a,b) => a.start - b.start);
                
                selectedSubtitleIds = [newSub.id];
                renderSubtitleTrack();
                renderSubtitleList();
                syncJassub();
                updatePreview(time);
                ipcRenderer.invoke('save-subtitles', subtitles);
                showToast('Subtitle Split ✂️');
                return;
            }
        }
    }

    // 3. Check Overlays (window.OverlayManager)
    if (window.OverlayManager && window.OverlayManager.selectedId) {
        const ovId = window.OverlayManager.selectedId;
        const ov = window.OverlayManager.overlays.find(o => o.id === ovId);
        if (ov) {
            if (time > ov.start + 0.1 && time < ov.end - 0.1) {
                const splitOffset = time - ov.start;
                
                // Get interpolated state at split point to set as new base for Segment 2
                // Ensure we use the global instance correctly
                const engine = window.KeyframeEngine || KeyframeEngine;
                if (!engine) {
                    showToast('Keyframe Engine not loaded. Split failed.', 'error');
                    return;
                }
                const splitState = engine.getInterpolatedState(ov, time);

                const newOv = JSON.parse(JSON.stringify(ov));
                newOv.id = 'ov_' + Date.now() + Math.random().toString(36).substr(2, 5);
                newOv.start = time;
                
                // Segment 2 gets splitState as its new base
                Object.assign(newOv, splitState);

                // Re-distribute keyframes
                const originalKFs = ov.keyframes || [];
                ov.keyframes = originalKFs.filter(k => k.timeOffset < splitOffset);
                newOv.keyframes = originalKFs.filter(k => k.timeOffset > splitOffset).map(k => ({
                    ...k,
                    timeOffset: k.timeOffset - splitOffset
                }));

                ov.end = time;

                window.OverlayManager.overlays.push(newOv);
                window.OverlayManager.selectedId = newOv.id;
                
                window.OverlayManager.renderList();
                window.OverlayManager.renderTimeline();
                window.OverlayManager.renderCanvas(time);
                window.OverlayManager._save();
                
                showToast('Overlay Split ✂️');
                return;
            }
        }
    }
    
    showToast('Playhead must be inside a selected segment to split.', 'info');
}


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

// Subtitle Timeline Visibility Toggle
const subTimelineToggle = document.getElementById('sub-timeline-toggle');
if (subTimelineToggle) {
    subTimelineToggle.addEventListener('change', (e) => {
        const subtitleContainer = document.getElementById('subtitle-track-container');
        if (subtitleContainer) {
            if (e.target.checked) subtitleContainer.classList.remove('collapsed-track');
            else subtitleContainer.classList.add('collapsed-track');
            saveTrackVisibility('subs', e.target.checked);
        }
    });
}

// Overlay Timeline Visibility Toggle
const overlayTimelineToggle = document.getElementById('overlay-timeline-toggle');
if (overlayTimelineToggle) {
    overlayTimelineToggle.addEventListener('change', (e) => {
        const container = document.getElementById('overlay-track-container');
        if (container) {
            if (e.target.checked) container.classList.remove('collapsed-track');
            else container.classList.add('collapsed-track');
            saveTrackVisibility('overlays', e.target.checked);
        }
    });
}

// Video Timeline Visibility Toggle
const videoTimelineToggle = document.getElementById('video-timeline-toggle');
if (videoTimelineToggle) {
    videoTimelineToggle.addEventListener('change', (e) => {
        const container = document.getElementById('video-track-container');
        if (container) {
            if (e.target.checked) container.classList.remove('collapsed-track');
            else container.classList.add('collapsed-track');
            saveTrackVisibility('video', e.target.checked);
        }
    });
}

// Background Timeline Visibility Toggle
const bgTimelineToggle = document.getElementById('bg-timeline-toggle');
if (bgTimelineToggle) {
    bgTimelineToggle.addEventListener('change', (e) => {
        const container = document.getElementById('background-track-container');
        if (container) {
            if (e.target.checked) container.classList.remove('collapsed-track');
            else container.classList.add('collapsed-track');
            saveTrackVisibility('bg', e.target.checked);
        }
    });
}

// MACRO: Staircase Stack (Inverted Accumulation)
const macroStaircaseBtn = document.getElementById('macro-staircase-btn');

function applyStaircaseStack() {
    if (selectedSubtitleIds.length < 2) {
        showToast('Select at least 2 segments to use the Staircase Stack.');
        return;
    }

    pushToHistory();

    // 1. Get selected objects as a copy
    const targetSubs = subtitles.filter(s => selectedSubtitleIds.some(sid => String(sid) === String(s.id)));
    
    // 2. Sort by start time (chronological)
    targetSubs.sort((a, b) => a.start - b.start);
    
    // 3. Find the end point of the chronologically last segment
    // Using the last segment's end prevents the stack from "going too far" if a weirdly long segment was selected
    const finalEnd = targetSubs[targetSubs.length - 1].end;
    
    // 4. Apply transformation (Inverted Track Stack + Vertical Arrangement)
    const stackCount = targetSubs.length;
    const spacingY = 8; // 8% vertical spacing between segments
    const startY = 50 - ((stackCount - 1) * spacingY) / 2; // Center the stack vertically
    
    targetSubs.forEach((sub, index) => {
        // Timeline: Earlier subs go to HIGHER track indices (bottom of UI)
        sub.track = stackCount - 1 - index;
        sub.end = finalEnd;
        
        // Preview: Earlier subs (index small) go to TOP of preview (Y small)
        sub.y = startY + (index * spacingY);
        sub.x = 50; // Center horizontally as part of the clean stack
    });

    // 5. Ensure timeline has enough tracks visually
    if (stackCount > minTrackCount) {
        minTrackCount = stackCount;
    }

    renderSubtitleTrack();
    renderSubtitleList();
    updatePreview(wavesurfer.getCurrentTime());
    syncJassub();
    ipcRenderer.invoke('save-subtitles', subtitles);
    
    showToast(`Staircase Stack applied to ${stackCount} segments`);
}

if (macroStaircaseBtn) {
    macroStaircaseBtn.addEventListener('click', applyStaircaseStack);
}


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

importSubtitlesBtn.addEventListener('click', () => importSubtitleFile(false));

const replaceSubtitlesBtn = document.getElementById('replace-subtitles-btn');
if (replaceSubtitlesBtn) {
    replaceSubtitlesBtn.addEventListener('click', () => importSubtitleFile(true));
}

clearSubtitlesBtn.addEventListener('click', () => {
    if (confirm('Clear all subtitles?')) {
        pushToHistory();
        subtitles = [];
        currentSubPath = null;
        renderSubtitleList();
        renderSubtitleTrack();
        updatePreview(wavesurfer.getCurrentTime());
        syncJassub();
        updateProjectFilesUI();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

// Project Tab specific clear button (aliased for convenience)
clearSubtitlesProjBtn?.addEventListener('click', () => {
    clearSubtitlesBtn.click();
});


clearAudioBtn?.addEventListener('click', () => {
    if (confirm('Unload current audio?')) {
        currentAudioPath = null;
        wavesurfer.empty();
        updateProjectFilesUI();
        ipcRenderer.invoke('save-project-paths', {
            video: currentVideoPath,
            audio: null,
            subtitles: currentSubPath
        });
        ipcRenderer.invoke('save-last-file', null);
        
        // Refresh UI to use virtual duration
        renderTimelineRuler();
        renderSubtitleTrack();
        renderBackgroundTrack();
        if (window.OverlayManager) window.OverlayManager.renderTimeline();
    }
});

playPauseBtn.addEventListener('click', () => wavesurfer.playPause());

zoomSlider.addEventListener('input', (e) => {
    const duration = getProjectDuration();
    const width = getTimelineWidth();
    
    // Calculate the EFFECTIVE pixels per second that the visual ruler is using
    // This handles the "Math.max(containerWidth, ...)" case correctly
    const effectivePxPerSec = width / duration;
    
    wavesurfer.zoom(effectivePxPerSec);
    
    // Explicitly update all width-dependent components
    renderTimelineRuler();
    renderVideoTrack();
    renderSubtitleTrack();
    if (window.OverlayManager) window.OverlayManager.renderTimeline();
    if (window.AudioTimelineManager) window.AudioTimelineManager.renderTimeline();
    syncTrackScroll();
});

document.getElementById('audio-timeline-toggle')?.addEventListener('change', (e) => {
    const track = document.getElementById('audio-track-container');
    if (track) {
        track.style.display = e.target.checked ? 'block' : 'none';
        saveTrackVisibility('audio', e.target.checked);
    }
});

function saveTrackVisibility(key, isVisible) {
    localStorage.setItem(`timeline_visibility_${key}`, isVisible);
}

function initTrackVisibility() {
    const tracks = {
        'subs': { toggleId: 'sub-timeline-toggle', containerId: 'subtitle-track-container', type: 'class' },
        'overlays': { toggleId: 'overlay-timeline-toggle', containerId: 'overlay-track-container', type: 'class' },
        'video': { toggleId: 'video-timeline-toggle', containerId: 'video-track-container', type: 'class' },
        'bg': { toggleId: 'bg-timeline-toggle', containerId: 'background-track-container', type: 'class' },
        'audio': { toggleId: 'audio-timeline-toggle', containerId: 'audio-track-container', type: 'display' }
    };

    Object.entries(tracks).forEach(([key, cfg]) => {
        const saved = localStorage.getItem(`timeline_visibility_${key}`);
        if (saved !== null) {
            const isVisible = saved === 'true';
            const toggle = document.getElementById(cfg.toggleId);
            const container = document.getElementById(cfg.containerId);
            
            if (toggle) toggle.checked = isVisible;
            if (container) {
                if (cfg.type === 'class') {
                    if (isVisible) container.classList.remove('collapsed-track');
                    else container.classList.add('collapsed-track');
                } else {
                    container.style.display = isVisible ? 'block' : 'none';
                }
            }
        }
    });
}

// Run init
initTrackVisibility();

aspectRatioSelector.addEventListener('change', () => {
    const value = aspectRatioSelector.value;
    updateCanvasSize();
    if (window.AudioVisualizer) window.AudioVisualizer.refresh();
    if (window.ipcRenderer) {
        window.ipcRenderer.invoke('save-aspect-ratio', value);
    }
});

function updateCanvasSize() {
    const ratioVal = aspectRatioSelector.value;
    let targetW = 1920;
    let targetH = 1080;
    
    if (ratioVal === '9/16') { targetW = 1080; targetH = 1920; }
    else if (ratioVal === '1/1') { targetW = 1080; targetH = 1080; }
    else if (ratioVal === '4/5') { targetW = 1080; targetH = 1350; }
    
    const parent = videoContainer.parentElement;
    if (!parent) return;
    
    // Calculate scale to fit parent viewport
    const maxW = parent.clientWidth - 40; 
    const maxH = parent.clientHeight - 40;
    
    viewportScale = Math.min(maxW / targetW, maxH / targetH);

    // Initial Auto-Fit
    if (!hasUserPannedOrZoomed) {
        canvasScale = viewportScale;
        canvasOffsetX = 0;
        canvasOffsetY = 0;
    }
    
    // Set internal resolution to 1:1 with target
    // We use actual pixels internally, and scale the entire container visually
    videoContainer.style.width = `${targetW}px`;
    videoContainer.style.height = `${targetH}px`;
    videoContainer.style.boxSizing = 'content-box';
    videoContainer.style.border = 'none';
    
    videoContainer.style.position = 'absolute';
    videoContainer.style.left = '50%';
    videoContainer.style.top = '50%';
    // Transform is now handled exclusively by syncCanvasTransform()
    syncCanvasTransform();
}

window.addEventListener('resize', updateCanvasSize);

toggleMarkersBtn.addEventListener('click', () => {
    markerLayer.classList.toggle('hidden');
    const isHidden = markerLayer.classList.contains('hidden');
    toggleMarkersBtn.textContent = isHidden ? 'Show Markers' : 'Hide Markers';
    ipcRenderer.invoke('save-markers-visibility', !isHidden);
});
// Sidebar Tab Switching logic
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        btn.parentElement.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const section = btn.closest('.sidebar-tabs');
        section.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        section.querySelector(`#${target}`).classList.add('active');

        // Sync Overlay Library/List when tab is opened
        if (target === 'overlay-tab' && window.OverlayManager) {
            window.OverlayManager.renderLibrary();
            window.OverlayManager.renderList();
        }
    });
});

// Design Subtab Switching (Transform / Color / Font)
document.querySelectorAll('.design-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.designTab;
        document.querySelectorAll('.design-subtab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.design-subtab-panel').forEach(p => p.classList.remove('active'));
        document.getElementById(target).classList.add('active');
    });
});

// Overlay Subtab Switching (Library / Timeline)
document.querySelectorAll('.ov-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.ovTab;
        document.querySelectorAll('.ov-subtab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.ov-subtab-panel').forEach(p => p.classList.remove('active'));
        document.getElementById(target).classList.add('active');
    });
});

clearMarkersBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all markers?')) {
        clearMarkers();
    }
});

function initOverlayControls() {
    console.log('[Renderer] initOverlayControls() called');
    const importOverlayBtn = document.getElementById('import-overlay-btn');
    if (importOverlayBtn) {
        console.log('[Renderer] Wiring up import-overlay-btn');
        importOverlayBtn.onclick = async () => {
            console.log('[Renderer] import-overlay-btn clicked');
            try {
                if (window.OverlayManager) {
                    await window.OverlayManager.importToLibrary();
                    console.log('[Renderer] OverlayManager.importToLibrary() completed');
                    const libBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-lib-panel"]');
                    if (libBtn) libBtn.click();
                } else {
                    console.error('[Renderer] window.OverlayManager not found!');
                }
            } catch (err) {
                console.error('[Renderer] Error during overlay import:', err);
            }
        };
    }

    const addSelectedBtn = document.getElementById('add-selected-overlay-btn');
    if (addSelectedBtn) {
        addSelectedBtn.onclick = () => {
            if (window.OverlayManager) window.OverlayManager.addSelectedToTimeline();
        };
    }
    
    if (window.OverlayManager) {
        // Link selection events
        window.OverlayManager.onSelect = (ov) => {
            if (!ov) return;

            // Auto-switch to Overlay Timeline sub-tab to show properties
            const timelineSubTabBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-timeline-panel"]');
            if (timelineSubTabBtn && !timelineSubTabBtn.classList.contains('active')) {
                timelineSubTabBtn.click();
            }

            // Deselect subtitles to avoid confusion
            selectedSubtitleIds = [];
            renderSubtitleList();
            renderSubtitleTrack();
            
            // Initial Sync
            syncDesignTabToOverlay(ov);
        };

        window.OverlayManager.onDrag = (ov) => {
            if (ov) syncDesignTabToOverlay(ov);
        };

        window.OverlayManager.onChange = (ov) => {
            if (ov && window.OverlayManager.selectedId === ov.id) {
                syncDesignTabToOverlay(ov);
            }
        };

        window.OverlayManager.onDeselect = () => {
            renderSubtitleList();
            renderSubtitleTrack();
        };
    }
}

function syncDesignTabToOverlay(ov) {
    if (!ov) return;
    
    // 💎 Use LIVE state (interpolated + staged)
    const state = (window.OverlayManager && window.OverlayManager.getLiveProps) 
        ? window.OverlayManager.getLiveProps(ov.id) 
        : ov;

    const isFocused = (el) => document.activeElement === el;

    if (typeof subScaleSlider !== 'undefined' && subScaleSlider) {
        if (!isFocused(subScaleSlider)) subScaleSlider.value = state.scale;
        if (!isFocused(subScaleInput)) subScaleInput.value = state.scale;
    }
    if (typeof subRotationSlider !== 'undefined' && subRotationSlider) {
        if (!isFocused(subRotationSlider)) subRotationSlider.value = state.rotation || 0;
        if (!isFocused(subRotationInput)) subRotationInput.value = state.rotation || 0;
    }
    if (typeof subPosXSlider !== 'undefined' && subPosXSlider) {
        if (!isFocused(subPosXSlider)) subPosXSlider.value = state.x;
        if (!isFocused(subPosXInput)) subPosXInput.value = state.x.toFixed(1);
    }
    if (typeof subPosYSlider !== 'undefined' && subPosYSlider) {
        if (!isFocused(subPosYSlider)) subPosYSlider.value = state.y;
        if (!isFocused(subPosYInput)) subPosYInput.value = state.y.toFixed(1);
    }
}

function renderProjectAssets() {
    if (!assetsList) {
        console.error('assetsList (assets-list) element not found!');
    }
    console.log('Rendering project assets. Current count:', projectAssets.length);
    assetsList.innerHTML = '';
    
    
    projectAssets.forEach(path => {
        const div = document.createElement('div');
        div.className = 'asset-preview';
        
        let fileName = '';
        if (path.startsWith('color:')) {
            const hex = path.split(':')[1];
            div.style.backgroundColor = hex;
            fileName = `Solid Color (${hex})`;
        } else {
            const encodedPath = path.replace(/\\/g, '/').split('/').map(segment => encodeURIComponent(segment)).join('/');
            div.style.backgroundImage = `url('file://${encodedPath}')`;
            fileName = path.split(/[\\\/]/).pop();
        }
        
        div.title = fileName;
        div.draggable = true;
        div.dataset.path = path; // Important for timeline sync highlighting
        
        div.addEventListener('dragstart', (e) => {
            draggingAssetPath = path;
            e.dataTransfer.setData('application/asset-path', path);
            div.classList.add('dragging');
        });

        div.addEventListener('dragend', () => {
            draggingAssetPath = null;
            div.classList.remove('dragging');
        });

        div.onclick = () => {
            console.log('Asset selected:', fileName);
            selectedAssetPath = path;
            selectedVideoAssetPath = null;
            
            // Clear video selection in VideoAssetManager if it has its own UI state
            if (window.VideoAssetManager) {
                window.VideoAssetManager.selectedPath = null;
                document.querySelectorAll('.video-asset-item').forEach(el => el.classList.remove('selected'));
            }
            
            // UI Feedback
            document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('selected'));
            div.classList.add('selected');
            
            assetStatusEl.textContent = `Selected Image: ${fileName.substring(0, 15)}...`;
            assetStatusEl.style.opacity = '1';
        };
        
        assetsList.appendChild(div);
    });
}

// Keyboard Shortcuts
let isQDown = false;

window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'q') {
        isQDown = true;
    }

    // 0. Bail out of ALL global shortcuts if typing in an input/textarea or contentEditable div
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable) {
        return;
    }

    // Undo/Redo
    if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoActions();
        return;
    }
    if ((e.ctrlKey && e.key.toLowerCase() === 'y') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        redoActions();
        return;
    }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        // Ctrl+Shift+A = Select ALL segments across ALL tracks
        e.preventDefault();
        selectedSubtitleIds = subtitles.map(s => s.id);
        renderSubtitleTrack();
        renderSubtitleList();
        updatePreview(wavesurfer.getCurrentTime());
        return;
    }

    // E = Export
    if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        exportVideoBtn.click();
        return;
    }

    // T = Staircase Stack Macro
    if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        applyStaircaseStack();
        return;
    }

    // C = Split Segment
    if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        splitSelectedSegment();
        return;
    }

    // F = Font Picker
    if (e.key.toLowerCase() === 'f') {
        if (selectedSubtitleIds.length > 0) {
            e.preventDefault();
            const firstSub = subtitles.find(s => selectedSubtitleIds.includes(s.id));
            const currentFont = firstSub ? (firstSub.fontOverride || projectDefaultFont) : projectDefaultFont;
            const previewText = firstSub ? firstSub.text : 'Font Preview';
            
            // Capture original fonts for cancellation support
            const originalFonts = new Map();
            subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                originalFonts.set(sub.id, sub.fontOverride);
            });

            window.FontPicker.show(
                cachedFonts, 
                cachedFavorites, 
                currentFont,
                previewText,
                (fontName) => {
                    // 1. Finalize Selection
                    pushToHistory();
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.fontOverride = fontName;
                    });
                    renderSubtitleTrack();
                    renderSubtitleList();
                    updatePreview(wavesurfer.getCurrentTime());
                    syncJassub();
                    updatePreview(wavesurfer.getCurrentTime());
                    ipcRenderer.invoke('save-subtitles', subtitles);
                    showToast(`Font set to: ${fontName}`);
                },
                (fontName) => {
                    // 2. Live Preview (FAST - Skip Baking)
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.fontOverride = fontName;
                    });
                    syncJassub(true); // FAST TRACK
                },
                () => {
                    // 3. Cancel/Revert
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.fontOverride = originalFonts.get(sub.id);
                    });
                    syncJassub();
                    updatePreview(wavesurfer.getCurrentTime());
                },
                (fontName) => {
                    // 4. Toggle Favorite
                    if (cachedFavorites.includes(fontName)) {
                        cachedFavorites = cachedFavorites.filter(f => f !== fontName);
                    } else {
                        cachedFavorites.push(fontName);
                    }
                    ipcRenderer.invoke('save-favorite-fonts', cachedFavorites);
                }
            );
        }
        return;
    }

    // K = Pin Keyframe / Shift+K = Clear Keyframes
    if (e.key.toLowerCase() === 'k') {
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            e.preventDefault();
            if (e.shiftKey) {
                if (confirm('Clear ALL keyframes for this overlay?')) {
                    window.OverlayManager.clearKeyframes(window.OverlayManager.selectedId);
                    showToast('Keyframes Cleared', 'info');
                }
            } else {
                window.OverlayManager.addKeyframeAtCurrentTime(window.OverlayManager.selectedId);
                showToast('Keyframe Pinned 💎');
            }
        }
        return;
    }

    // I = Color Picker
    if (e.key.toLowerCase() === 'i') {
        if (selectedSubtitleIds.length > 0) {
            e.preventDefault();
            const firstSub = subtitles.find(s => selectedSubtitleIds.includes(s.id));
            const currentColor = firstSub ? (firstSub.color || '#000000') : '#000000';

            const originalColors = new Map();
            subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                originalColors.set(sub.id, sub.color);
            });
            // ... color picker logic ...
            window.QuickColorPicker.show(
                currentColor,
                (hex) => {
                    // 1. Finalize
                    pushToHistory();
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.color = hex;
                    });
                    renderSubtitleTrack();
                    renderSubtitleList();
                    updatePreview(wavesurfer.getCurrentTime());
                    syncJassub();
                    updatePreview(wavesurfer.getCurrentTime());
                    ipcRenderer.invoke('save-subtitles', subtitles);
                    showToast(`Color set to: ${hex}`);
                },
                (hex) => {
                    // 2. Preview
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.color = hex;
                    });
                    syncJassub(true);
                },
                () => {
                    // 3. Cancel
                    subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                        sub.color = originalColors.get(sub.id);
                    });
                    syncJassub();
                    updatePreview(wavesurfer.getCurrentTime());
                }
            );
        }
        return;
    }

    // O = Overlay Quick Picker (Quick Add)
    if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (window.OverlayPicker && window.OverlayManager) {
            window.OverlayPicker.show(window.OverlayManager.library, (assetId) => {
                window.OverlayManager.instantiateFromLibrary(assetId);
                
                // Switch to Overlay Timeline view to show properties
                const timelineSubTabBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-timeline-panel"]');
                if (timelineSubTabBtn && !timelineSubTabBtn.classList.contains('active')) {
                    timelineSubTabBtn.click();
                }
            });
        }
        return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const time = wavesurfer.getCurrentTime();
        
        // Find focused sub (either selected or under playhead)
        const focusSub = getActivePrimarySub(time);

        if (focusSub) {
            // Select all in same track channel
            const focusTrack = focusSub.track ?? 0;
            selectedSubtitleIds = subtitles
                .filter(s => (s.track ?? 0) === focusTrack)
                .map(s => s.id);
        } else {
            // If no clear target, select everything as a fallback
            selectedSubtitleIds = subtitles.map(s => s.id);
        }

        renderSubtitleTrack();
        renderSubtitleList();
        updatePreview(time);
        return;
    }

    // Alt+1/2/3... = Move selected segments to Track 1/2/3...
    if (e.altKey && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const targetTrack = parseInt(e.key) - 1; // Alt+1 = Track 0
        if (selectedSubtitleIds.length > 0) {
            subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(s => {
                let finalTrack = targetTrack;
                while (hasCollision(s.id, finalTrack, s.start, s.end)) {
                    finalTrack++;
                }
                s.track = finalTrack;
            });
            renderSubtitleTrack();
            ipcRenderer.invoke('save-subtitles', subtitles);
            showToast(`Moved to Track ${targetTrack + 1}`);
        }
        return;
    }

    // NEW: Backspace/Delete to Remove Selected Segments
    if ((e.key === 'Backspace' || e.key === 'Delete') && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        
        const hasOverlaySelected = window.OverlayManager && window.OverlayManager.selectedId;
        const hasAudioSelected = window.AudioTimelineManager && window.AudioTimelineManager.selectedId;
        
        if (selectedSubtitleIds.length > 0 || selectedBackgroundId || hasOverlaySelected || hasAudioSelected) {
            e.preventDefault();
            pushToHistory(); // Save before deletion
            
            // 1. Handle Subtitles
            if (selectedSubtitleIds.length > 0) {
                subtitles = subtitles.filter(s => !selectedSubtitleIds.includes(s.id));
                selectedSubtitleIds = [];
                renderSubtitleTrack();
                renderSubtitleList();
                ipcRenderer.invoke('save-subtitles', subtitles);
            }
            
            // 2. Handle Backgrounds & Video Segments
            if (selectedBackgroundId) {
                // Check video track first
                const initialVidLen = videoSegments.length;
                videoSegments = videoSegments.filter(seg => seg.id !== selectedBackgroundId);
                if (videoSegments.length < initialVidLen) {
                    renderVideoTrack();
                    ipcRenderer.invoke('save-video-segments', videoSegments);
                }
                
                // Then image backgrounds
                backgrounds = backgrounds.filter(bg => bg.id !== selectedBackgroundId);
                selectedBackgroundId = null;
                renderBackgroundTrack();
                ipcRenderer.invoke('save-backgrounds', backgrounds);
            }

            // 3. Handle Overlays
            if (hasOverlaySelected) {
                window.OverlayManager.removeOverlay(window.OverlayManager.selectedId);
            }

            // 4. Handle Audio
            if (hasAudioSelected) {
                window.AudioTimelineManager.removeSegment(window.AudioTimelineManager.selectedId);
            }
            
            updatePreview(wavesurfer.getCurrentTime());
            // Close props panel since selection is cleared
            subPropsPanel.classList.remove('visible');
        }
        return;
    }


    if (e.key.toLowerCase() === 's' && !isSKeyPressed) {
        isSKeyPressed = true;
        hasUsedSKeyAction = false;
    }
    if (e.key.toLowerCase() === 'r' && !isRKeyPressed) {
        isRKeyPressed = true;
        hasUsedRKeyAction = false;
    }
    if (e.key.toLowerCase() === 'x' && !isXKeyPressed) {
        isXKeyPressed = true;
        hasUsedXKeyAction = false;
    }
    if (e.key.toLowerCase() === 'y' && !isYKeyPressed) {
        isYKeyPressed = true;
        hasUsedYKeyAction = false;
    }

    if (e.altKey && e.key.toLowerCase() === 's') {
        // Start mark with Alt+S
        if (currentStartTime === null) {
            currentStartTime = wavesurfer.getCurrentTime();
            renderSubtitleTrack(); 
        } else {
            console.log('Already marking start');
        }
    }
    if (e.altKey && e.key.toLowerCase() === 'e') {
        // End mark with Alt+E
        if (currentStartTime !== null) {
            const end = wavesurfer.getCurrentTime();
            let finalTrack = 0;
            while (hasCollision(null, finalTrack, currentStartTime, end)) {
                finalTrack++;
            }
            subtitles.push({ 
                id: Date.now(), 
                start: currentStartTime, 
                end: end, 
                text: 'New Segment', 
                x: 50, 
                y: 50, 
                color: '#000000ff',
                shadowColor: '#00000000',
                align: 'center',
                entranceEffect: 'glitch',
                track: finalTrack,
                originalStart: currentStartTime,
                originalEnd: end,
                originalTrack: finalTrack
            });
            currentStartTime = null;
            renderSubtitleTrack();
            renderSubtitleList();
            ipcRenderer.invoke('save-subtitles', subtitles);
        }
    }

    if (e.key === ' ') {
        wavesurfer.playPause();
        e.preventDefault();
    }

    if (e.key.toLowerCase() === 'm') {
        addMarker(wavesurfer.getCurrentTime());
    }
    if (e.key.toLowerCase() === 'c') {
        clearMarkers();
        e.preventDefault();
    }

    // Arrow keys for seeking (Left/Right)
    if (e.key === 'ArrowLeft') {
        const skip = e.shiftKey ? 0.5 : 2;
        const newTime = Math.max(0, wavesurfer.getCurrentTime() - skip);
        wavesurfer.setTime(newTime);
        if (isVideo) mainVideo.currentTime = newTime;
        e.preventDefault();
    } else if (e.key === 'ArrowRight') {
        const skip = e.shiftKey ? 0.5 : 2;
        const newTime = Math.min(wavesurfer.getDuration(), wavesurfer.getCurrentTime() + skip);
        wavesurfer.setTime(newTime);
        if (isVideo) mainVideo.currentTime = newTime;
        e.preventDefault();
    }
});

window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'q') {
        isQDown = false;
    }

    const time = wavesurfer.getCurrentTime();
    const activeSub = getActivePrimarySub(time);

    if (e.key.toLowerCase() === 's') {
        // If it was just a tap (no wheel or drag action), reset scale
        if (!hasUsedSKeyAction) {
            // Priority: Selected Overlay
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: 100 });
                const ovScaleInput = document.getElementById('overlay-scale');
                if (ovScaleInput) ovScaleInput.value = 100;
            } else if (activeSub) {
                // Fallback: Active Subtitle
                pushToHistory();
                activeSub.scale = 1.0;
                subScaleInput.value = 100;
                subScaleSlider.value = 100;
                updatePreview(time);
                syncJassub();
            }
        }
        isSKeyPressed = false;
        hasUsedSKeyAction = false;
    }
    if (e.key.toLowerCase() === 'r') {
        // If it was just a tap, reset rotation
        if (!hasUsedRKeyAction) {
            // Priority: Selected Overlay
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: 0 });
                const ovRotInput = document.getElementById('overlay-rotation');
                if (ovRotInput) ovRotInput.value = 0;
            } else if (activeSub) {
                // Fallback: Active Subtitle
                pushToHistory();
                activeSub.rotation = 0;
                subRotationInput.value = 0;
                subRotationSlider.value = 0;
                updatePreview(time);
                syncJassub();
            }
        }
        isRKeyPressed = false;
        hasUsedRKeyAction = false;
    }
    if (e.key.toLowerCase() === 'x') {
        // Tap to Reset X
        if (!hasUsedXKeyAction) {
            // Overlay reset logic is already in existing buttons, but we add key support here
            const resetBtn = document.getElementById('reset-pos-x-btn');
            if (resetBtn) resetBtn.click();
        }
        isXKeyPressed = false;
        hasUsedXKeyAction = false;
    }
    if (e.key.toLowerCase() === 'y') {
        // Tap to Reset Y
        if (!hasUsedYKeyAction) {
            const resetBtn = document.getElementById('reset-pos-y-btn');
            if (resetBtn) resetBtn.click();
        }
        isYKeyPressed = false;
        hasUsedYKeyAction = false;
    }
});

// Export Logic
exportSrtBtn.addEventListener('click', async () => {
    if (subtitles.length === 0) return;
    
    let srtContent = '';
    subtitles.forEach((sub, index) => {
        srtContent += `${index + 1}\n`;
        srtContent += `${formatSrtTime(sub.start)} --> ${formatSrtTime(sub.end)}\n`;
        srtContent += `${sub.text}\n\n`;
    });

    const resultPath = await ipcRenderer.invoke('save-srt', srtContent);
    if (resultPath) {
        const parts = resultPath.split('/');
        const filename = parts.pop();
        const folder = parts.pop();
        showToast(`SRT saved: <b>${filename}</b> in /${folder}/`);
    } else {
        showToast('SRT Export Failed', 'error');
    }
});

exportAssBtn.addEventListener('click', async () => {
    if (subtitles.length === 0) return;
    
    const assContent = generateAssContent();
    const resultPath = await ipcRenderer.invoke('save-ass', assContent);
    if (resultPath) {
        const parts = resultPath.split('/');
        const filename = parts.pop();
        const folder = parts.pop();
        showToast(`ASS saved: <b>${filename}</b> in /${folder}/`);
    } else {
        showToast('ASS Export Failed', 'error');
    }
});

exportZipBtn.addEventListener('click', async () => {
    if (subtitles.length === 0) {
        showToast('No subtitles to export', 'error');
        return;
    }

    // 1. Gather clean subtitles list (start, end, text, track)
    const cleanSubs = subtitles.map(sub => ({
        start: parseFloat(sub.start.toFixed(3)),
        end: parseFloat(sub.end.toFixed(3)),
        text: sub.text,
        track: sub.track || 0
    }));

    // 2. Determine default filename
    let defaultFileName = 'export.zip';
    if (currentAudioPath) {
        const baseName = path.basename(currentAudioPath, path.extname(currentAudioPath));
        defaultFileName = `${baseName}_export.zip`;
    } else if (currentVideoPath) {
        const baseName = path.basename(currentVideoPath, path.extname(currentVideoPath));
        defaultFileName = `${baseName}_export.zip`;
    }

    showToast('Packaging ZIP...', 'info');

    const result = await ipcRenderer.invoke('export-zip', {
        subtitles: cleanSubs,
        audioPath: currentAudioPath || null,
        videoPath: currentVideoPath || null,
        defaultFileName
    });

    if (result.success) {
        const zipFileBase = result.filePath.split('/').pop();
        showToast(`ZIP exported: <b>${zipFileBase}</b>`, 'success');
    } else {
        if (result.error !== 'Canceled') {
            showToast(`ZIP Export Failed: ${result.error}`, 'error');
        }
    }
});


// Font Mapping for ASS 
function getFontName(val) {
    if (!val || val === 'system-ui') return 'Arial';
    console.log(`[DEBUG] Font Mapping: "${val}"`);
    return val;
}

function generateAssContent(options = {}) {
    const skipBaking = options.skipBaking || false;
    const selectedFont = getFontName(projectDefaultFont);
    
    // Map ratio selection to ASS play resolutions
    const ratio = aspectRatioSelector.value;
    let playResX = 1920;
    let playResY = 1080;
    
    if (ratio === '9/16') { playResX = 1080; playResY = 1920; }
    else if (ratio === '1/1') { playResX = 1080; playResY = 1080; }
    else if (ratio === '4/5') { playResX = 1080; playResY = 1350; }

    let assContent = '[Script Info]\n';
    assContent += 'Title: Subtitle Composer Export\n';
    assContent += 'ScriptType: v4.00+\n';
    assContent += 'WrapStyle: 1\n';
    assContent += `PlayResX: ${playResX}\n`;
    assContent += `PlayResY: ${playResY}\n`;
    assContent += `ScaledBorderAndShadow: yes\n\n`;
    
    assContent += '[V4+ Styles]\n';
    assContent += 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n';
    assContent += `Style: Default,${selectedFont},50,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,2,2,0,0,0,1\n`;
    assContent += `Style: OpaqueBox,${selectedFont},50,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,4,0,5,0,0,0,1\n\n`;
    
    assContent += '[Events]\n';
    assContent += 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
    
    subtitles.forEach((sub) => {
        let rawText = sub.text || '';
        if (sub.textCase === 'uppercase') rawText = rawText.toUpperCase();
        else if (sub.textCase === 'lowercase') rawText = rawText.toLowerCase();
        
        let text = rawText.replace(/\n/g, '\\N');
        let shadowText = text; // Version for the ghost layer

        const subScale = (sub.scale ?? 1.0);
        const spacing = sub.letterSpacing ?? 0;
        const baseScaleX = Math.round(subScale * 100);
        const baseScaleY = Math.round(subScale * 100);
        
        // --- AUDIO REACTIVITY (PULSE BAKING) ---
        let pulseTags = "";
        if (sub.pulseIntensity > 0 && typeof getPeakAt === 'function' && !skipBaking) {
            const step = 0.04; // 25 FPS granularity for the "baking"
            const duration = sub.end - sub.start;
            for (let t = 0; t < duration; t += step) {
                // Use Math.sqrt(peak) to make smaller transients more reactive
                const peak = Math.sqrt(getPeakAt(sub.start + t) || 0);
                const mult = 1.0 + (peak * ((sub.pulseIntensity || 0) / 100));
                const sX = Math.round(baseScaleX * mult);
                const sY = Math.round(baseScaleY * mult);
                const tStart = Math.round(t * 1000);
                const tEnd = Math.round((t + step) * 1000);
                pulseTags += `\\t(${tStart},${tEnd},\\fscx${sX}\\fscy${sY})`;
            }
        }
        
        const rotation = sub.rotation || 0;
        const assSize = ((sub.fontSize || 50) * subScale).toFixed(2);
        const start = formatAssTime(sub.start || 0);
        const end = formatAssTime(sub.end || 0);
        
        let posX = sub.x ?? 0.5;
        let posY = sub.y ?? 0.8;
        if (posX > 1.2) posX /= 100;
        if (posY > 1.2) posY /= 100;

        const assX = parseFloat((posX * playResX).toFixed(2));
        const assY = parseFloat((posY * playResY).toFixed(2));

        // Rich Text Handling
        if (sub.isRich) {
            const baseColorHex = sub.color || '#000000ff';
            const br = baseColorHex.substring(1,3);
            const bg = baseColorHex.substring(3,5);
            const bb = baseColorHex.substring(5,7);
            let recoveryTags = `\\c&H${bb}${bg}${br}&`;
            if (sub.fontOverride) recoveryTags += `\\fn${getFontName(sub.fontOverride)}`;

            text = text.replace(/<span style="color: #([0-9a-fA-F]{6});?">(.*?)<\/span>/gi, (match, rgb, content) => {
                const r = rgb.substring(0, 2);
                const g = rgb.substring(2, 4);
                const b = rgb.substring(4, 6);
                return `{\\c&H${b}${g}${r}&}${content}{${recoveryTags}}`;
            });
            text = text.replace(/<br\s*\/?>/gi, '\\N').replace(/<\/?[^>]+(>|$)/g, "");

            const hShadowHex = sub.highlightShadowColor || sub.shadowColor || '#000000ff';
            const hsr = hShadowHex.substring(1,3);
            const hsg = hShadowHex.substring(3,5);
            const hsb = hShadowHex.substring(5,7);
            const hShadowTag = `\\c&H${hsb}${hsg}${hsr}&`;

            shadowText = shadowText.replace(/<span style="color: #([0-9a-fA-F]{6});?">(.*?)<\/span>/gi, (match, rgb, content) => {
                return `{${hShadowTag}}${content}{${recoveryTags}}`;
            });
            shadowText = shadowText.replace(/<br\s*\/?>/gi, '\\N').replace(/<\/?[^>]+(>|$)/g, "");
        }

        const subAlign = sub.textAlign || 'center';
        let assAn = 5; 
        if (subAlign === 'left') assAn = 4;
        else if (subAlign === 'right') assAn = 6;

        const shadowOX = sub.shadowX ?? 2;
        const shadowOY = sub.shadowY ?? 2;
        const sB = sub.shadowBlur ?? 4;
        
        const finalAssX = assX.toFixed(2);
        const finalAssY = assY.toFixed(2);

        // Wrap Logic
        const wrapPercent = sub.wrapWidth || 95;
        const totalGapPx = Math.round((playResX * (100 - wrapPercent)) / 100);
        let mL = 0, mR = 0;
        if (subAlign === 'center') { mL = Math.round(totalGapPx / 2); mR = mL; }
        else if (subAlign === 'left') mR = totalGapPx;
        else if (subAlign === 'right') mL = totalGapPx;

        // Animations (Modular Engine)
        const effectType = sub.entranceEffect || 'none';
        const effectDur = sub.animDuration || 300;
        const exitType = sub.exitEffect || 'none';
        const exitDur = sub.exitDuration || 300;
        const totalDurMs = Math.round((sub.end - sub.start) * 1000);

        // For typewriter/wipe, we need a rough character count or text width.
        // Assuming ~15px per character as a baseline for the \clip logic.
        const estTextWidth = (text.length * (sub.fontSize || 50) * 0.6 * subScale);

        const mainAnim = AnimationEngine.getEntranceTags(
            effectType, 
            effectDur, 
            assX, 
            assY, 
            playResY, 
            baseScaleX,
            0, 0,
            estTextWidth
        );

        const exitAnimTags = AnimationEngine.getExitTags(
            exitType,
            exitDur,
            totalDurMs,
            assX,
            assY,
            playResX,
            playResY,
            baseScaleX
        );
        
        let finalPosTag = mainAnim.finalPos;
        let animTags = mainAnim.animTags + exitAnimTags + pulseTags;

        // Layer Rendering
        const isShadowEnabled = sub.shadowEnabled ?? false;
        const isBgVisible = sub.backgroundColor && sub.backgroundColor.length === 9 && sub.backgroundColor.substring(7, 9).toLowerCase() !== '00';
        const styleName = isBgVisible ? 'OpaqueBox' : 'Default';

        // Dual Layer System for 1:1 Parity with CSS
        // Layer 0: Shadow ghost (anchored at assX/Y but Offset by user values)
        if (isShadowEnabled && !isBgVisible) {
            const sHex = sub.shadowColor || '#000000cc';
            const sr = sHex.substring(1,3), sg = sHex.substring(3,5), sb = sHex.substring(5,7), sa = sHex.substring(7,9);
            const assSA = (255 - parseInt(sa, 16)).toString(16).padStart(2, '0').toUpperCase();
            
            const shX_off = shadowOX * subScale;
            const shY_off = shadowOY * subScale;

            const shadowAnim = AnimationEngine.getEntranceTags(
                effectType,
                effectDur,
                assX,
                assY,
                playResY,
                baseScaleX,
                shX_off,
                shY_off
            );

            let ghostTags = `\\an${assAn}${shadowAnim.finalPos}\\fs${assSize}\\fscx${baseScaleX}\\fscy${baseScaleY}\\blur${(sB * subScale).toFixed(1)}\\shad0${shadowAnim.animTags}${pulseTags}`;
            if (spacing !== 0) ghostTags += `\\fsp${spacing.toFixed(1)}`;
            ghostTags += `\\c&H${sb}${sg}${sr}&\\1a&H${assSA}&`;
            if (sub.fontOverride) ghostTags += `\\fn${getFontName(sub.fontOverride)}`;
            if (rotation) ghostTags += `\\frz${rotation}`;
            
            assContent += `Dialogue: ${(sub.track || 0)*2},${start},${end},${styleName},,${mL},${mR},0,,{${ghostTags}}${shadowText}\n`;
        }

        // Layer 1: Primary Text (Always anchored at EXACT assX/Y, no shadow drift)
        let primaryTags = `\\an${assAn}${finalPosTag}\\fs${assSize}\\fscx${baseScaleX}\\fscy${baseScaleY}\\blur0\\shad0${animTags}`;
        if (sub.fontOverride) primaryTags += `\\fn${getFontName(sub.fontOverride)}`;
        if (rotation) primaryTags += `\\frz${rotation}`;

        if (sub.color) {
            const r = sub.color.substring(1,3), g = sub.color.substring(3,5), b = sub.color.substring(5,7), a = sub.color.substring(7,9);
            const assA = (255 - parseInt(a || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
            primaryTags += `\\c&H${b}${g}${r}&\\1a&H${assA}&`;
        }

        // Apply User Stroke if enabled and width > 0
        const strokeWidth = sub.strokeWidth ?? 0;
        if (strokeWidth > 0) {
            const sHex = sub.strokeColor || '#000000ff';
            const sr = sHex.substring(1,3), sg = sHex.substring(3,5), sb = sHex.substring(5,7), sa = sHex.substring(7,9);
            const assSA = (255 - parseInt(sa || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
            primaryTags += `\\3c&H${sb}${sg}${sr}&\\3a&H${assSA}&\\bord${(strokeWidth * subScale).toFixed(1)}`;
        }

        // Apply Letter Spacing (Tracking)
        if (spacing !== 0) {
            primaryTags += `\\fsp${spacing.toFixed(1)}`;
        }
        
        if (isBgVisible) {
            const r = sub.backgroundColor.substring(1,3), g = sub.backgroundColor.substring(3,5), b = sub.backgroundColor.substring(5,7), a = sub.backgroundColor.substring(7,9);
            const assA = (255 - parseInt(a || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
            // Note: In ASS OpaqueBox mode (Style 3), the box uses the Outline properties
            primaryTags += `\\3c&H${b}${g}${r}&\\3a&H${assA}&\\bord${(4 * subScale).toFixed(1)}`;
        }

        const layerNum = (sub.track || 0)*2 + 1;
        assContent += `Dialogue: ${layerNum},${start},${end},${styleName},,${mL},${mR},0,,{${primaryTags}}${text}\n`;
    });
    
    if (window.AudioVisualizer && typeof getProjectDuration === 'function') {
        const dur = getProjectDuration();
        assContent += window.AudioVisualizer.generateAss(dur, getPeakAt, playResX, playResY);
    }
    
    return assContent;
}

if (window.AudioTimelineManager) {
    window.AudioTimelineManager.onUpdate = (segments) => {
        ipcRenderer.invoke('save-audio-segments', segments);
    };
}

exportVideoBtn?.addEventListener('click', async () => {
    const bakingStart = Date.now();
    const assContent = generateAssContent();
    const assGenerationTime = Date.now() - bakingStart;

    const ratioVal = aspectRatioSelector.value;
    let targetW = 1920, targetH = 1080;
    if (ratioVal === '9/16') { targetW = 1080; targetH = 1920; }
    else if (ratioVal === '1/1') { targetW = 1080; targetH = 1080; }
    else if (ratioVal === '4/5') { targetW = 1080; targetH = 1350; }

    const crf = document.getElementById('export-crf')?.value || '21';
    const preset = document.getElementById('export-preset')?.value || 'fast';
    
    // Live Info Setup
    document.getElementById('live-crf').textContent = crf;
    document.getElementById('live-preset').textContent = preset;
    document.getElementById('live-render-panel').classList.remove('hidden');
    document.getElementById('post-render-stats').classList.add('hidden');
    startRenderStopwatch();
    
    exportVideoBtn.disabled = true;
    exportVideoBtn.textContent = 'Rendering...';
    
    // Reset Modal for new render
    renderModal.classList.remove('hidden');
    renderStatus.textContent = 'Preparing Render...';
    renderProgressBar.style.width = '0%';
    renderPercentage.textContent = '0%';
    renderDetail.textContent = 'Initializing typography filters and FFmpeg pipeline...';
    closeRenderModalBtn.classList.add('hidden');

    try {
        const result = await ipcRenderer.invoke('export-video', { 
            assContent, 
            videoPath: currentVideoPath,
            audioPath: currentAudioPath,
            targetW, targetH,
            canvasColor: globalCanvasColor,
            backgrounds: backgrounds,
            videoSegments: videoSegments,
            overlays: window.OverlayManager ? window.OverlayManager.overlays : [],
            audioSegments: window.AudioTimelineManager ? window.AudioTimelineManager.segments : [],
            crf,
            preset,
            outputDirectory: currentOutputDirectory
        });
        
        if (result.success) {
            lastRenderedVideoPath = result.path;
            renderStatus.textContent = 'Project Saved!';
            
            renderProgressBar.style.width = '100%';
            renderPercentage.textContent = '100%';
            
            // --- DETAILED PERFORMANCE BREAKDOWN ---
            const t = result.timings || {};
            const breakdownHtml = `
                <div style="font-family: monospace; font-size: 9px; margin-top: 15px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 10px; color: #777;">
                    <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                        <span>ASS BAKING (FE)</span>
                        <span style="color: #bbb">${assGenerationTime}ms</span>
                    </div>
                    <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                        <span>VALIDATION</span>
                        <span style="color: #bbb">${t.validation || 0}ms</span>
                    </div>
                    <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                        <span>COMPOSITION</span>
                        <span style="color: #bbb">${t.prep || 0}ms</span>
                    </div>
                    <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                        <span>ENCODING (FF)</span>
                        <span style="color: #4ade80; font-weight: bold;">${(t.render / 1000).toFixed(1)}s</span>
                    </div>
                </div>
            `;
            const perfContainer = document.getElementById('perf-breakdown');
            if (perfContainer) perfContainer.innerHTML = breakdownHtml;

            renderDetail.innerHTML = `Encoding complete. Check details below.`;
            renderDetail.style.color = '#888';
            
            // Show stats
            const statsPanel = document.getElementById('post-render-stats');
            if (statsPanel) {
                document.getElementById('stat-time').textContent = `${result.processingTime.toFixed(1)}s`;
                document.getElementById('stat-size').textContent = formatFileSize(result.fileSize);
                document.getElementById('stat-crf').textContent = result.crf || 'N/A';
                document.getElementById('stat-preset').textContent = result.preset || 'N/A';
                
                const statLoc = document.getElementById('stat-location');
                if (statLoc) statLoc.textContent = result.path;

                document.getElementById('live-render-panel').classList.add('hidden');
                statsPanel.classList.remove('hidden');
            }
            
            // Show Success Layout
            const successLayout = document.getElementById('render-success-layout');
            const previewVideo = document.getElementById('render-preview-video');
            const playBtn = document.getElementById('preview-play-btn');
            
            if (successLayout && previewVideo) {
                previewVideo.src = `file://${result.path}`;
                successLayout.classList.remove('hidden');
                
                // --- CUSTOM PLAYER LOGIC ---
                const miniPlayBtn = document.getElementById('preview-mini-play-btn');
                const muteBtn = document.getElementById('preview-mute-btn');
                const seekBar = document.getElementById('preview-seek-bar');
                const seekProgress = document.getElementById('preview-seek-progress');

                const togglePlay = () => {
                    if (previewVideo.paused) {
                        previewVideo.play();
                        if (playBtn) playBtn.style.display = 'none';
                        if (miniPlayBtn) miniPlayBtn.textContent = '⏸';
                    } else {
                        previewVideo.pause();
                        if (playBtn) playBtn.style.display = 'flex';
                        if (miniPlayBtn) miniPlayBtn.textContent = '▶';
                    }
                };

                if (playBtn) playBtn.onclick = togglePlay;
                if (miniPlayBtn) miniPlayBtn.onclick = togglePlay;
                previewVideo.onclick = togglePlay;

                if (muteBtn) {
                    muteBtn.onclick = () => {
                        previewVideo.muted = !previewVideo.muted;
                        muteBtn.textContent = previewVideo.muted ? '🔇' : '🔊';
                    };
                }

                const fsBtn = document.getElementById('preview-fs-btn');
                if (fsBtn) {
                    fsBtn.onclick = () => {
                        if (previewVideo.requestFullscreen) {
                            previewVideo.requestFullscreen();
                        } else if (previewVideo.webkitRequestFullscreen) { /* Safari */
                            previewVideo.webkitRequestFullscreen();
                        } else if (previewVideo.msRequestFullscreen) { /* IE11 */
                            previewVideo.msRequestFullscreen();
                        }
                    };
                }

                if (seekBar && seekProgress) {
                    previewVideo.addEventListener('timeupdate', () => {
                        const pct = (previewVideo.currentTime / previewVideo.duration) * 100;
                        seekBar.value = pct;
                        seekProgress.style.width = `${pct}%`;
                    });

                    seekBar.addEventListener('input', () => {
                        const time = (seekBar.value / 100) * previewVideo.duration;
                        previewVideo.currentTime = time;
                        seekProgress.style.width = `${seekBar.value}%`;
                    });
                }

                previewVideo.play().then(() => {
                    if (playBtn) playBtn.style.display = 'none';
                    if (miniPlayBtn) miniPlayBtn.textContent = '⏸';
                }).catch(e => {
                    console.log('Autoplay blocked:', e);
                    if (playBtn) playBtn.style.display = 'flex';
                    if (miniPlayBtn) miniPlayBtn.textContent = '▶';
                });
            }

            document.getElementById('play-rendered-video-btn')?.classList.remove('hidden');
            closeRenderModalBtn.classList.remove('hidden');
        } else {
            renderStatus.textContent = 'Export Failed';
            renderDetail.textContent = 'Error: ' + result.error;
            renderDetail.style.color = '#f87171'; // Red for error
            closeRenderModalBtn.classList.remove('hidden');
        }
    } catch (e) {
        renderStatus.textContent = 'System Error';
        renderDetail.textContent = 'Fatal: ' + e.message;
        renderDetail.style.color = '#f87171';
        closeRenderModalBtn.classList.remove('hidden');
    } finally {
        stopRenderStopwatch();
        exportVideoBtn.disabled = false;
        exportVideoBtn.textContent = 'Export Video';
    }
});

// NEW: Start Fresh Project
newProjectBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to start a new project? This will clear all current media, subtitles, and backgrounds.')) {
        // Reset Project State
        subtitles = [];
        backgrounds = [];
        videoSegments = []; // NEW: Clear video segments
        markers = [];
        undoHistory = []; // Using local rename to match history logic if needed, but let's stick to renderer globals
        redoHistory = [];
        selectedSubtitleIds = [];
        selectedBackgroundId = null;
        currentMediaPath = null;
        currentVideoPath = '';
        currentAudioPath = '';
        currentSubPath = '';
        
        // Reset UI
        updateProjectFilesUI();
        renderSubtitleTrack();
        renderSubtitleList();
        renderBackgroundTrack();
        renderVideoTrack(); // NEW: Refresh video track UI
        renderMarkers();
        renderTimelineRuler();
        
        // Reset Managers
        if (window.AudioTimelineManager) window.AudioTimelineManager.load([]);
        if (window.AudioAssetManager) window.AudioAssetManager.load([]);
        if (window.VideoAssetManager) window.VideoAssetManager.load([]);
        if (window.OverlayManager) window.OverlayManager.load([]);
        
        // Reset Video/Audio Streams
        mainVideo.src = '';
        mainVideo.load();
        
        if (wavesurfer) {
            wavesurfer.destroy();
            // The container needs to be emptied because destroy doesn't always remove the root
            document.getElementById('waveform').innerHTML = ''; 
            initWavesurfer(); 
        }
        
        currentTimeEl.textContent = '00:00.00';
        totalDurationEl.textContent = '00:00.00';
        
        updatePreview(0);
        
        // Persist Cleared State
        ipcRenderer.invoke('save-subtitles', []);
        ipcRenderer.invoke('save-backgrounds', []);
        ipcRenderer.invoke('save-video-segments', []);
        ipcRenderer.invoke('save-audio-segments', []);
        ipcRenderer.invoke('save-audio-assets', []);
        ipcRenderer.invoke('save-video-assets', []);
        ipcRenderer.invoke('save-mg-overlays', []); // NEW: Clear persistent overlays
        ipcRenderer.invoke('save-project-paths', { video: null, audio: null, subtitles: null });

        // Inform user
        alert('New Project Initialized. Your workspace is ready for fresh assets.');
    }
});

closeRenderModalBtn.addEventListener('click', () => {
    const previewVideo = document.getElementById('render-preview-video');
    const successLayout = document.getElementById('render-success-layout');
    
    if (previewVideo) {
        previewVideo.pause();
        previewVideo.src = "";
    }
    if (successLayout) {
        successLayout.classList.add('hidden');
    }

    renderModal.classList.add('hidden');
    // Reset color for next time
    renderDetail.style.color = '';
});


function formatSrtTime(seconds) {
    const date = new Date(0);
    date.setSeconds(seconds);
    const ms = Math.floor((seconds % 1) * 1000);
    return date.toISOString().substr(11, 8) + ',' + ms.toString().padStart(3, '0');
}

function formatAssTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const cs = Math.floor((seconds % 1) * 100);
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
}

// -- Typography Properties Logic --

let recentColors = ['#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#000000'];
let isDraggingColor = false;
// currentColorLayer already declared at top

const layerTextBtn = document.getElementById('layer-primary');
const layerStrokeBtn = document.getElementById('layer-outline'); // Repurposed
const layerBgBtn = document.getElementById('layer-bg'); // New
const layerShadowBtn = document.getElementById('layer-shadow');
const layerHighlightBtn = document.getElementById('layer-highlight');
const layerHighlightShadowBtn = document.getElementById('layer-highlight-shadow');
const layerCanvasBtn = document.getElementById('layer-canvas');

layerTextBtn.onclick = () => {
    currentColorLayer = 'text';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerStrokeBtn.onclick = () => {
    currentColorLayer = 'stroke';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerBgBtn.onclick = () => {
    currentColorLayer = 'bg';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerShadowBtn.onclick = () => {
    currentColorLayer = 'shadow';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerHighlightBtn.onclick = () => {
    currentColorLayer = 'highlight';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerHighlightShadowBtn.onclick = () => {
    currentColorLayer = 'highlight-shadow';
    updateLayerButtons();
    syncPickerToActiveLayer();
};
layerCanvasBtn.onclick = () => {
    currentColorLayer = 'canvas';
    updateLayerButtons();
    syncPickerToActiveLayer();
};

function updateLayerButtons() {
    [layerTextBtn, layerStrokeBtn, layerBgBtn, layerShadowBtn, layerHighlightBtn, layerHighlightShadowBtn, layerCanvasBtn].forEach(btn => {
        if (btn) btn.classList.remove('active');
    });
    if (currentColorLayer === 'text') layerTextBtn.classList.add('active');
    if (currentColorLayer === 'stroke') layerStrokeBtn.classList.add('active');
    if (currentColorLayer === 'bg') layerBgBtn.classList.add('active');
    if (currentColorLayer === 'shadow') layerShadowBtn.classList.add('active');
    if (currentColorLayer === 'highlight') layerHighlightBtn.classList.add('active');
    if (currentColorLayer === 'highlight-shadow') layerHighlightShadowBtn.classList.add('active');
    if (currentColorLayer === 'canvas') layerCanvasBtn.classList.add('active');
}

function syncPickerToActiveLayer() {
    const time = wavesurfer.getCurrentTime();
    const activeSub = getSidebarTargetSub(time);
    
    if (currentColorLayer === 'canvas') {
        colorPicker.color.hex8String = globalCanvasColor;
    } else if (activeSub) {
        if (currentColorLayer === 'text') {
            colorPicker.color.hex8String = activeSub.color || '#000000ff';
        } else if (currentColorLayer === 'stroke') {
            colorPicker.color.hex8String = activeSub.strokeColor || '#000000ff';
        } else if (currentColorLayer === 'bg') {
            colorPicker.color.hex8String = activeSub.backgroundColor || '#00000000';
        } else if (currentColorLayer === 'shadow') {
            colorPicker.color.hex8String = activeSub.shadowColor || '#000000cc';
        } else if (currentColorLayer === 'highlight') {
            colorPicker.color.hex8String = activeSub.highlightColor || '#ffff00ff';
        } else if (currentColorLayer === 'highlight-shadow') {
            colorPicker.color.hex8String = activeSub.highlightShadowColor || '#000000ff';
        }
    }
}

// Initialize iro.js Color Picker
const colorPicker = new iro.ColorPicker("#color-picker-container", {
    width: 150, // Slightly wider for better box ergonomics
    color: "#000000ff",
    padding: 0,
    handleRadius: 6,
    layout: [
        { component: iro.ui.Box },
        { component: iro.ui.Slider, options: { sliderType: 'hue' } },
        { component: iro.ui.Slider, options: { sliderType: 'alpha' } }
    ]
});

colorPicker.on('input:start', () => { isDraggingColor = true; });

colorPicker.on('color:change', (color) => {
    const time = wavesurfer.getCurrentTime();
    const hex = color.hex8String;
    // Strict: Only if manually selected
    let targetSubIds = selectedSubtitleIds;

    if (currentColorLayer === 'text') {
        subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.color = hex; });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'stroke') {
        subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.strokeColor = hex; });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'bg') {
        subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.backgroundColor = hex; });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'shadow') {
        subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.shadowColor = hex; });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'highlight') {
        subtitles.forEach(s => { 
            if (targetSubIds.includes(s.id)) {
                s.highlightColor = hex;
                if (s.isRich) {
                    s.text = s.text.replace(/style="color: #([0-9a-fA-F]{6});?"/gi, `style="color: ${hex.substring(0,7).toLowerCase()};"`);
                }
            }
        });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'highlight-shadow') {
        subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightShadowColor = hex; });
        updatePreview(time);
        syncJassub();
    } else if (currentColorLayer === 'canvas') {
        globalCanvasColor = hex;
        videoContainer.style.backgroundColor = hex.substring(0, 7);
        if (canvasBg) canvasBg.style.backgroundColor = hex.substring(0, 7);
    }
});

colorPicker.on('input:end', (color) => {
    isDraggingColor = false;
    const hex = color.hex8String;
    // Snapshot
    pushToHistory();
    // Add to recent if not exactly first
    if (recentColors[0] !== hex) {
        recentColors = [hex, ...recentColors.filter(c => c !== hex)].slice(0, 10);
        renderRecentColors();
    }
    if (currentColorLayer === 'canvas') {
        ipcRenderer.invoke('save-canvas-color', hex);
    }
    ipcRenderer.invoke('save-subtitles', subtitles);
});

function renderRecentColors() {
    colorPalette.innerHTML = '';
    const time = wavesurfer.getCurrentTime();
    const activeSub = getActivePrimarySub(time);
    const activeColor = activeSub ? (activeSub.color || '#000000ff') : '';

    recentColors.forEach(hex => {
        const swatch = document.createElement('div');
        swatch.className = 'color-swatch';
        swatch.style.background = hex; // browser supports hex8 background natively
        if (hex === activeColor) swatch.classList.add('selected');
        
        swatch.addEventListener('click', () => {
            colorPicker.color.hex8String = hex;
            // Strict: Only if manually selected
            if (selectedSubtitleIds.length > 0) {
                const targetSubIds = selectedSubtitleIds;
                if (currentColorLayer === 'text') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.color = hex; });
                } else if (currentColorLayer === 'bg') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.backgroundColor = hex; });
                } else if (currentColorLayer === 'shadow') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.shadowColor = hex; });
                } else if (currentColorLayer === 'highlight') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightColor = hex; });
                } else if (currentColorLayer === 'highlight-shadow') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightShadowColor = hex; });
                }
                
                updatePreview(time);
                syncJassub();
                renderRecentColors();
                ipcRenderer.invoke('save-subtitles', subtitles);
            }
        });
        
        colorPalette.appendChild(swatch);
    });
}

// Other Property Inputs (Batch Support)
[subSizeInput, subSizeSlider, subRotationInput, subRotationSlider, subScaleSlider, subScaleInput, subWrapInput, subWrapSlider, subShadowX, subShadowXInput, subShadowY, subShadowYInput, subShadowBlur, subShadowBlurInput, subShadowEnabled, subStrokeWidthSlider, subStrokeWidthInput, subSpacingSlider, subSpacingInput, subPosXInput, subPosXSlider, subPosYInput, subPosYSlider, animDurationSlider, animDurationInput, animKaraokePop, pulseIntensitySlider, pulseIntensityInput].forEach(input => {
        input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
        const time = wavesurfer.getCurrentTime();
        const val = input.value;
        const checked = input.checked;
        
        // 1. Instant UI Sync (Visual Mirroring)
        if (input === subSizeSlider) subSizeInput.value = val;
        if (input === subSizeInput) subSizeSlider.value = val;
        if (input === subRotationSlider) subRotationInput.value = val;
        if (input === subRotationInput) subRotationSlider.value = val;
        if (input === subPosXSlider) subPosXInput.value = parseFloat(val).toFixed(1);
        if (input === subPosXInput) subPosXSlider.value = val;
        if (input === subPosYSlider) subPosYInput.value = parseFloat(val).toFixed(1);
        if (input === subPosYInput) subPosYSlider.value = val;
        if (input === subScaleSlider) subScaleInput.value = val;
        if (input === subScaleInput) subScaleSlider.value = val;
        if (input === subStrokeWidthSlider) subStrokeWidthInput.value = val;
        if (input === subStrokeWidthInput) subStrokeWidthSlider.value = val;
        if (input === subSpacingSlider) subSpacingInput.value = val;
        if (input === subSpacingInput) subSpacingSlider.value = val;

        // 2. Route to Active Target
        // Video Target (Takes Precedence in Design Tab when selected)
        if (selectedBackgroundId && window.VideoTransformManager) {
            const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
            if (seg) {
                VideoTransformManager.applyTransform(input, seg);
                return; // Captured by Video Manager
            }
        }

        // Overlay Target
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const ovId = window.OverlayManager.selectedId;
            const props = {};
            if (input === subRotationInput || input === subRotationSlider) props.rotation = parseInt(val);
            if (input === subPosXInput || input === subPosXSlider) props.x = parseFloat(val);
            if (input === subPosYInput || input === subPosYSlider) props.y = parseFloat(val);
            if (input === subScaleInput || input === subScaleSlider) props.scale = parseInt(val);
            
            if (Object.keys(props).length > 0) {
                window.OverlayManager.updateOverlay(ovId, props);
                updatePreview(time);
                return; // Stop here: Graphic focus captures the transformation
            }
        }

        // 2. Fallback to Subtitles (Strict: Only if selected)
        let targetSubIds = selectedSubtitleIds;

        if (targetSubIds.length > 0) {
            subtitles.forEach(sub => {
                if (targetSubIds.includes(sub.id)) {
                    if (input === subSizeInput || input === subSizeSlider) sub.fontSize = parseInt(val);
                    if (input === subRotationInput || input === subRotationSlider) sub.rotation = parseInt(val);
                    if (input === subWrapInput || input === subWrapSlider) sub.wrapWidth = parseInt(val);
                    if (input === animDurationSlider || input === animDurationInput) sub.animDuration = parseInt(val);
                    if (input === subShadowX || input === subShadowXInput) sub.shadowX = parseInt(val);
                    if (input === subShadowY || input === subShadowYInput) sub.shadowY = parseInt(val);
                    if (input === subShadowBlur || input === subShadowBlurInput) sub.shadowBlur = parseInt(val);
                    if (input === subShadowEnabled) {
                        sub.shadowEnabled = checked;
                        if (checked && (sub.shadowColor === '#00000000' || !sub.shadowColor)) {
                            sub.shadowColor = '#000000cc'; // Default to visible black shadow
                        }
                    }
                    if (input === animKaraokePop) sub.karaokePop = checked;
                    if (input === subPosXInput || input === subPosXSlider) sub.x = parseFloat(val) / 100;
                    if (input === subPosYInput || input === subPosYSlider) sub.y = parseFloat(val) / 100;
                    if (input === subScaleInput || input === subScaleSlider) sub.scale = parseFloat(val) / 100;
                    if (input === pulseIntensityInput || input === pulseIntensitySlider) sub.pulseIntensity = parseInt(val);
                    if (input === subStrokeWidthSlider || input === subStrokeWidthInput) sub.strokeWidth = parseFloat(val);
                    if (input === subSpacingSlider || input === subSpacingInput) sub.letterSpacing = parseFloat(val);
                }
            });
            updatePreview(time);
            syncJassub();
        }
    });

        input.addEventListener('change', () => {
        if (selectedBackgroundId) {
            // Save BOTH to ensure all layout data (X/Y, Scale, Rot) survives reloads
            ipcRenderer.invoke('save-video-segments', videoSegments);
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        } else {
            ipcRenderer.invoke('save-subtitles', subtitles);
        }
    });
});

// Quick Scaling Presets
document.querySelectorAll('.q-scale-btn').forEach(btn => {
    btn.onclick = async () => {
        if (!selectedBackgroundId) return;
        const type = btn.dataset.type; // 'width' | 'height'
        const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
        if (!seg) return;

        let assetWidth = seg.width;
        let assetHeight = seg.height;

        if (!assetWidth || !assetHeight) {
            // Lazy-load dimensions for older projects
            const ext = seg.path.split('.').pop().toLowerCase();
            const isVideoExt = ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext);
            if (isVideoExt) {
                assetWidth = mainVideo.videoWidth || 1920;
                assetHeight = mainVideo.videoHeight || 1080;
            } else {
                const img = new Image();
                img.src = `file://${seg.path}`;
                await new Promise(r => { img.onload = r; img.onerror = r; });
                assetWidth = img.naturalWidth || 1920;
                assetHeight = img.naturalHeight || 1080;
                // Cache it for the current session at least
                seg.width = assetWidth;
                seg.height = assetHeight;
            }
        }

        // 1. Get Project/Canvas Aspect Ratio (Absolute, no viewport dependency)
        const ratioVal = aspectRatioSelector.value;
        let canvasW = 1920, canvasH = 1080;
        if (ratioVal === '9/16') { canvasW = 1080; canvasH = 1920; }
        else if (ratioVal === '1/1') { canvasW = 1080; canvasH = 1080; }
        else if (ratioVal === '4/5') { canvasW = 1080; canvasH = 1350; }
        
        const canvasAspect = canvasW / canvasH;
        const assetAspect = assetWidth / assetHeight;
        
        // 2. Account for Rotation (Swap dimensions if rotated 90/270)
        const rot = Math.abs((seg.rotation || 0) % 180);
        const isSwapped = rot > 45 && rot < 135; // Rough check for 90-ish degrees
        
        let effectiveW = isSwapped ? assetHeight : assetWidth;
        let effectiveH = isSwapped ? assetWidth : assetHeight;

        // 3. Calculate Precise Scale relative to "Contain" baseline
        // Note: The 'contain' baseline in the renderer itself is NOT rotation-aware (it contains the original box)
        // BUT our user scale is applied AFTER rotation. 
        // Logic: 
        // Base Contain Scale = min(canvasW/assetWidth, canvasH/assetHeight)
        // Current Displayed Width (unscaled) = assetWidth * BaseContainScale
        // Current Displayed Height (unscaled) = assetHeight * BaseContainScale
        
        // If we rotate 90deg, the displayed "Width" becomes (assetHeight * BaseContainScale)
        const containScale = Math.min(canvasW / assetWidth, canvasH / assetHeight);
        let targetScale = 1.0;
        
        if (type === 'width') {
            const currentDisplayedWidth = effectiveW * containScale;
            targetScale = canvasW / currentDisplayedWidth;
        } else {
            const currentDisplayedHeight = effectiveH * containScale;
            targetScale = canvasH / currentDisplayedHeight;
        }

        console.log(`[QuickScale] Type: ${type} | Canvas: ${canvasW}x${canvasH} | Asset: ${assetWidth}x${assetHeight} | Rot: ${seg.rotation} | Swapped: ${isSwapped} | Target: ${targetScale.toFixed(4)}`);

        // 4. Reset Position to 50/50 for perfect alignment
        if (bgPosXSlider) bgPosXSlider.value = 50;
        if (bgPosYSlider) bgPosYSlider.value = 50;
        if (bgPosXSlider) bgPosXSlider.dispatchEvent(new Event('input'));
        if (bgPosYSlider) bgPosYSlider.dispatchEvent(new Event('input'));
        
        if (subScaleSlider) {
            // Clamp to slider bounds but update input
            const displayValue = Math.min(500, Math.round(targetScale * 100));
            subScaleSlider.value = displayValue;
            subScaleSlider.dispatchEvent(new Event('input'));
            subScaleSlider.dispatchEvent(new Event('change'));
            
            // If the math requires more than 500%, we still apply it to the data
            // (The input logic currently syncs from slider, let's ensure the input is correct)
            if (subScaleInput) {
                subScaleInput.value = Math.round(targetScale * 100);
                subScaleInput.dispatchEvent(new Event('input')); // This triggers the manager save
            }
        }
    };
});

// Quick Rotation Presets
document.querySelectorAll('.q-rot-btn').forEach(btn => {
    btn.onclick = () => {
        const val = btn.dataset.val;
        const offset = btn.dataset.offset;
        if (subRotationSlider) {
            if (offset) {
                let current = parseInt(subRotationSlider.value) || 0;
                let next = current + parseInt(offset);
                // Wrap around or clamp? The slider is -180 to 180.
                if (next > 180) next -= 360;
                if (next < -180) next += 360;
                subRotationSlider.value = next;
            } else {
                subRotationSlider.value = val;
            }
            // Dispatch input (for preview) and change (for persistence)
            subRotationSlider.dispatchEvent(new Event('input'));
            subRotationSlider.dispatchEvent(new Event('change'));
        }
    };
});

// Animation Chip Listener
animEntranceChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;

    const value = chip.dataset.value;
    const time = wavesurfer.getCurrentTime();
    
    let targetSubIds = selectedSubtitleIds;
    if (targetSubIds.length === 0) {
        const activeHead = getActivePrimarySub(time);
        if (activeHead) targetSubIds = [activeHead.id];
    }

    if (targetSubIds.length > 0) {
        subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.entranceEffect = value;
            }
        });
        
        // UI Sync: Highlight active chip
        animEntranceChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
        
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

// Exit Animation Chip Listener
animExitChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;

    const value = chip.dataset.value;
    const time = wavesurfer.getCurrentTime();
    
    let targetSubIds = selectedSubtitleIds;
    if (targetSubIds.length === 0) {
        const activeHead = getActivePrimarySub(time);
        if (activeHead) targetSubIds = [activeHead.id];
    }

    if (targetSubIds.length > 0) {
        subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.exitEffect = value;
            }
        });
        
        // UI Sync: Highlight active chip
        animExitChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
        
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

// Exit Duration input
animExitDurationInput.addEventListener('input', (e) => {
    const value = parseInt(e.target.value);
    const time = wavesurfer.getCurrentTime();
    
    let targetSubIds = selectedSubtitleIds;
    if (targetSubIds.length === 0) {
        const activeHead = getActivePrimarySub(wavesurfer.getCurrentTime());
        if (activeHead) targetSubIds = [activeHead.id];
    }

    if (targetSubIds.length > 0) {
        subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.exitDuration = value;
            }
        });
        updatePreview(time);
        syncJassub();
    }
});

animExitDurationInput.addEventListener('change', () => {
    ipcRenderer.invoke('save-subtitles', subtitles);
});

// Font Chip Listener
subFontOverride.addEventListener('click', (e) => {
    const chip = e.target.closest('.font-chip');
    if (!chip) return;

    const value = chip.dataset.value;
    
    let targetSubIds = selectedSubtitleIds;
    if (targetSubIds.length === 0) {
        const activeHead = getActivePrimarySub(wavesurfer.getCurrentTime());
        if (activeHead) targetSubIds = [activeHead.id];
    }

    if (targetSubIds.length > 0) {
        subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.fontOverride = value;
            }
        });
        
        // UI Sync: Highlight active chip
        subFontOverride.querySelectorAll('.font-chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
        
        updatePreview(wavesurfer.getCurrentTime());
        syncJassub();
    }
});

// Text Case Chip Listener
subCaseChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;

    const value = chip.dataset.value;
    
    let targetSubIds = selectedSubtitleIds;
    if (targetSubIds.length === 0) {
        const activeHead = getActivePrimarySub(wavesurfer.getCurrentTime());
        if (activeHead) targetSubIds = [activeHead.id];
    }

    if (targetSubIds.length > 0) {
        subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.textCase = value;
            }
        });
        
        // UI Sync: Highlight active chip
        subCaseChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
        
        updatePreview(wavesurfer.getCurrentTime());
        syncJassub();
    }
});

resetRotationBtn.addEventListener('click', () => {
    const time = wavesurfer.getCurrentTime();
    
    // 1. Overlay Priority
    if (window.OverlayManager && window.OverlayManager.selectedId) {
        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: 0 });
        subRotationInput.value = 0;
        subRotationSlider.value = 0;
        updatePreview(time);
        return;
    }

    // 2. Video/Background Target
    if (selectedBackgroundId) {
        const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
        if (seg) {
            pushToHistory();
            seg.rotation = 0;
            subRotationInput.value = 0;
            subRotationSlider.value = 0;
            updatePreview(time);
            ipcRenderer.invoke('save-video-segments', videoSegments);
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
        return;
    }

    // 3. Strict Subtitle Selection
    if (selectedSubtitleIds.length > 0) {
        pushToHistory();
        selectedSubtitleIds.forEach(id => {
            const sub = subtitles.find(s => s.id == id);
            if (sub) sub.rotation = 0;
        });
        subRotationInput.value = 0;
        subRotationSlider.value = 0;
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

resetScaleBtn.addEventListener('click', () => {
    const time = wavesurfer.getCurrentTime();
    
    // 1. Overlay Priority
    if (window.OverlayManager && window.OverlayManager.selectedId) {
        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: 100 });
        subScaleInput.value = 100;
        subScaleSlider.value = 100;
        updatePreview(time);
        return;
    }

    // 2. Video/Background Target
    if (selectedBackgroundId) {
        const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
        if (seg) {
            pushToHistory();
            seg.scale = 1.0;
            subScaleInput.value = 100;
            subScaleSlider.value = 100;
            updatePreview(time);
            ipcRenderer.invoke('save-video-segments', videoSegments);
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
        return;
    }

    // 3. Strict Subtitle Selection
    if (selectedSubtitleIds.length > 0) {
        pushToHistory();
        selectedSubtitleIds.forEach(id => {
            const sub = subtitles.find(s => s.id == id);
            if (sub) sub.scale = 1.0;
        });
        subScaleInput.value = 100;
        subScaleSlider.value = 100;
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

resetPosXBtn.addEventListener('click', () => {
    const time = wavesurfer.getCurrentTime();
    
    // 1. Overlay Priority
    if (window.OverlayManager && window.OverlayManager.selectedId) {
        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { x: 50 });
        subPosXInput.value = "50.0";
        subPosXSlider.value = 50;
        updatePreview(time);
        return;
    }

    // 2. Video/Background Target
    if (selectedBackgroundId) {
        const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
        if (seg) {
            pushToHistory();
            seg.x = 50;
            subPosXInput.value = "50.0";
            subPosXSlider.value = 50;
            updatePreview(time);
            ipcRenderer.invoke('save-video-segments', videoSegments);
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
        return;
    }

    // 3. Strict Subtitle Selection
    if (selectedSubtitleIds.length > 0) {
        pushToHistory();
        selectedSubtitleIds.forEach(id => {
            const sub = subtitles.find(s => s.id == id);
            if (sub) sub.x = 0.5;
        });
        subPosXInput.value = "50.0";
        subPosXSlider.value = 50;
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});

resetPosYBtn.addEventListener('click', () => {
    const time = wavesurfer.getCurrentTime();
    
    // 1. Overlay Priority
    if (window.OverlayManager && window.OverlayManager.selectedId) {
        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { y: 50 });
        subPosYInput.value = "50.0";
        subPosYSlider.value = 50;
        updatePreview(time);
        return;
    }

    // 2. Video/Background Target
    if (selectedBackgroundId) {
        const seg = videoSegments.find(s => s.id === selectedBackgroundId) || backgrounds.find(s => s.id === selectedBackgroundId);
        if (seg) {
            pushToHistory();
            seg.y = 50;
            subPosYInput.value = "50.0";
            subPosYSlider.value = 50;
            updatePreview(time);
            ipcRenderer.invoke('save-video-segments', videoSegments);
            ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
        return;
    }

    // 3. Strict Subtitle Selection
    if (selectedSubtitleIds.length > 0) {
        pushToHistory();
        selectedSubtitleIds.forEach(id => {
            const sub = subtitles.find(s => s.id == id);
            if (sub) sub.y = 0.5;
        });
        subPosYInput.value = "50.0";
        subPosYSlider.value = 50;
        updatePreview(time);
        syncJassub();
        ipcRenderer.invoke('save-subtitles', subtitles);
    }
});


closeRenderModalBtn.addEventListener('click', () => {
    renderModal.classList.add('hidden');
    renderProgressBar.style.backgroundColor = ''; // Reset color
});

ipcRenderer.on('render-progress', (event, timeStr) => {
    const elapsed = parseTimeStr(timeStr);
    const total = wavesurfer.getDuration();
    if (total > 0) {
        const percent = Math.min(100, Math.round((elapsed / total) * 100));
        renderProgressBar.style.width = `${percent}%`;
        renderPercentage.textContent = `${percent}%`;
        renderTimeStat.textContent = `${timeStr} / ${formatTime(total)}`;
        renderStatus.textContent = 'Rendering...';
        renderDetail.textContent = 'Processing frame data and applying typography filters.';
    }
});

function parseTimeStr(timeStr) {
    const parts = timeStr.split(':');
    if (parts.length !== 3) return 0;
    const h = parseFloat(parts[0]);
    const m = parseFloat(parts[1]);
    const s = parseFloat(parts[2]);
    return h * 3600 + m * 60 + s;
}

// History Utility
function pushToHistory() {
    // Only save if different from last
    const historyState = { 
        subs: subtitles, 
        bgs: backgrounds 
    };
    if (window.OverlayManager) {
        historyState.ovs = JSON.parse(JSON.stringify(window.OverlayManager.overlays));
    }

    const current = JSON.stringify(historyState);
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === current) return;
    
    undoStack.push(current);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = []; 
    updateHistoryButtons();
}

function undoActions() {
    if (undoStack.length === 0) return;
    
    const currentState = { subs: subtitles, bgs: backgrounds };
    if (window.OverlayManager) {
        currentState.ovs = JSON.parse(JSON.stringify(window.OverlayManager.overlays));
    }
    redoStack.push(JSON.stringify(currentState));
    
    const data = JSON.parse(undoStack.pop());
    subtitles = data.subs;
    backgrounds = data.bgs;
    if (window.OverlayManager && data.ovs) {
        window.OverlayManager.load(data.ovs);
    }
    updateAfterHistoryChange();
}

function redoActions() {
    if (redoStack.length === 0) return;
    
    const currentState = { subs: subtitles, bgs: backgrounds };
    if (window.OverlayManager) {
        currentState.ovs = JSON.parse(JSON.stringify(window.OverlayManager.overlays));
    }
    undoStack.push(JSON.stringify(currentState));
    
    const data = JSON.parse(redoStack.pop());
    subtitles = data.subs;
    backgrounds = data.bgs;
    if (window.OverlayManager && data.ovs) {
        window.OverlayManager.load(data.ovs);
    }
    updateAfterHistoryChange();
}

function updateAfterHistoryChange() {
    const time = wavesurfer.getCurrentTime();
    updatePreview(time);
    renderSubtitleList();
    renderSubtitleTrack();
    renderBackgroundTrack();
    if (window.OverlayManager) {
        window.OverlayManager.renderList();
        window.OverlayManager.renderTimeline();
        window.OverlayManager.renderCanvas(time);
    }
    updateHistoryButtons();
    ipcRenderer.invoke('save-subtitles', subtitles);
    ipcRenderer.invoke('save-backgrounds', backgrounds);
}

function updateHistoryButtons() {
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
}

undoBtn.onclick = undoActions;
redoBtn.onclick = redoActions;

// Alignment Listeners
['left', 'center', 'right'].forEach(align => {
    const btn = document.getElementById(`sub-align-${align}`);
    if (btn) {
        btn.onclick = () => {
            const time = wavesurfer.getCurrentTime();
            const activeSub = getActivePrimarySub(time);
            
            // Batch Selection Check
            const targetIds = selectedSubtitleIds.length > 0 ? selectedSubtitleIds : (activeSub ? [activeSub.id] : []);
            if (targetIds.length === 0) return;

            pushToHistory();
            subtitles.forEach(s => {
                if (targetIds.includes(s.id)) {
                    s.textAlign = align;
                }
            });
            
            updatePreview(time);
            syncJassub();
            ipcRenderer.invoke('save-subtitles', subtitles);
        };
    }
});

// 3x3 Grid Positioning Listeners
const anchorPoints = {
    'pos-tl': { x: 10, y: 10, align: 'left' },
    'pos-tc': { x: 50, y: 10, align: 'center' },
    'pos-tr': { x: 90, y: 10, align: 'right' },
    'pos-ml': { x: 10, y: 50, align: 'left' },
    'pos-mc': { x: 50, y: 50, align: 'center' },
    'pos-mr': { x: 90, y: 50, align: 'right' },
    'pos-bl': { x: 10, y: 90, align: 'left' },
    'pos-bc': { x: 50, y: 90, align: 'center' },
    'pos-br': { x: 90, y: 90, align: 'right' }
};

Object.keys(anchorPoints).forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
        btn.onclick = () => {
            const time = wavesurfer.getCurrentTime();
            const activeSub = getActivePrimarySub(time);
            
            const targetIds = selectedSubtitleIds.length > 0 ? selectedSubtitleIds : (activeSub ? [activeSub.id] : []);
            if (targetIds.length === 0) return;

            const config = anchorPoints[id];
            pushToHistory();
            
            subtitles.forEach(s => {
                if (targetIds.includes(s.id)) {
                    s.x = config.x;
                    s.y = config.y;
                    s.textAlign = config.align;
                }
            });

            // Sync UI Inputs for the primary/active one
            subPosXInput.value = config.x;
            subPosXSlider.value = config.x;
            subPosYInput.value = config.y;
            subPosYSlider.value = config.y;
            
            updatePreview(time);
            syncJassub();
            ipcRenderer.invoke('save-subtitles', subtitles);
        };
    }
});

// Initial Setup
document.addEventListener('DOMContentLoaded', async () => {
    initWavesurfer();
    await initFonts();
    
    // Load last session config
    const config = await ipcRenderer.invoke('get-config');
    if (window.OverlayManager && config.mgOverlays) {
        window.OverlayManager.load(config.mgOverlays);
    }
    if (config) {
        // Preference for split paths if they exist
        if (config.projectPaths) {
            currentVideoPath = config.projectPaths.video || '';
            currentAudioPath = config.projectPaths.audio || '';
            currentSubPath = config.projectPaths.subtitles || '';
            
            if (currentVideoPath) await loadMedia(currentVideoPath, true);
            if (currentAudioPath) await loadMedia(currentAudioPath, false);
            
            if (config.videoAssets && window.VideoAssetManager) {
                window.VideoAssetManager.load(config.videoAssets);
            }
            
            updateProjectFilesUI();
        } else if (config.lastFile) {
            // Legacy fallback
            await loadMedia(config.lastFile, true);
        }
        if (config.lastFont) {
            // Font selector removed
        }
        if (config.subtitles) {
            subtitles = config.subtitles.map(s => ({ 
                ...s, 
                track: s.track ?? 0,
                originalStart: s.originalStart !== undefined ? s.originalStart : s.start,
                originalEnd: s.originalEnd !== undefined ? s.originalEnd : s.end,
                originalTrack: s.originalTrack !== undefined ? s.originalTrack : (s.track ?? 0)
            }));
            renderSubtitleList();
            renderSubtitleTrack();
        }
        if (config.markers) {
            markers = config.markers;
            // Markers will be rendered when wavesurfer is ready
        }
        if (config.aspectRatio) {
            aspectRatioSelector.value = config.aspectRatio;
            updateCanvasSize();
        }
        if (config.markersVisible === false) {
            markerLayer.classList.add('hidden');
            toggleMarkersBtn.textContent = 'Show Markers';
        } else {
            toggleMarkersBtn.textContent = 'Hide Markers';
        }
        if (config.projectAssets) {
            projectAssets = config.projectAssets;
        }
        
        // Unconditional initialization of UI controls
        initOverlayControls();
        renderProjectAssets();
        if (config.videoSegments) {
            videoSegments = config.videoSegments;
            if (videoSegments.length > 0) isVideo = true;
            renderVideoTrack();
        }
        if (config.backgrounds) {
            backgrounds = config.backgrounds;
            // Backgrounds will be rendered when wavesurfer is ready (since it needs duration)
        }
        if (config.audioAssets && window.AudioAssetManager) {
            window.AudioAssetManager.load(config.audioAssets);
        }
        if (config.audioSegments && window.AudioTimelineManager) {
            window.AudioTimelineManager.load(config.audioSegments);
        }
        if (config.projectPaths) {
            // Paths already handled above for media loading
            currentSubPath = config.projectPaths.subtitles || '';
            updateProjectFilesUI();
        }
        if (config.canvasColor) {
            globalCanvasColor = config.canvasColor;
            if (videoContainer) videoContainer.style.backgroundColor = globalCanvasColor.substring(0, 7);
            if (canvasBg) canvasBg.style.backgroundColor = globalCanvasColor.substring(0, 7);
        }
        if (config.outputDirectory) {
            currentOutputDirectory = config.outputDirectory;
            const outPathEl = document.getElementById('export-output-path');
            if (outPathEl) outPathEl.value = currentOutputDirectory;
        }
    }
    updateCanvasSize();
    initJassub();

    // Manual Keyframe Button
    const addKfBtn = document.getElementById('overlay-add-keyframe-btn');
    if (addKfBtn) {
        addKfBtn.onclick = () => {
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                window.OverlayManager.addKeyframeAtCurrentTime(window.OverlayManager.selectedId);
            }
        };
    }

    // Clear Keyframes Button
    const clearKfBtn = document.getElementById('overlay-clear-keyframes-btn');
    if (clearKfBtn) {
        clearKfBtn.onclick = () => {
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                if (confirm('Are you sure you want to remove ALL keyframes for this overlay?')) {
                    window.OverlayManager.clearKeyframes(window.OverlayManager.selectedId);
                }
            }
        };
    }

    // Animation Presets
    document.querySelectorAll('.ov-anim-btn').forEach(btn => {
        btn.onclick = (e) => {
            const animType = e.currentTarget.dataset.anim;
            
            // Visual Highlight (New)
            document.querySelectorAll('.ov-anim-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');

            if (window.OverlayManager && window.OverlayManager.selectedId) {
                const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
                if (ov && window.OverlayAnimationLibrary) {
                    const durInput = document.getElementById('ov-anim-duration');
                    const duration = parseFloat(durInput?.value) || 0.5;
                    const bounceToggle = document.getElementById('ov-anim-bounce');
                    const bounce = bounceToggle ? bounceToggle.checked : false;
                    
                    // ❗ Critical: Commit static staged overrides (from dragging) so animation keyframes use correctly tuned base values
                    window.OverlayManager.commitStaging(ov.id); 
                    window.OverlayAnimationLibrary.apply(ov, animType, duration, bounce);
                    
                    // Refresh view
                    window.OverlayManager.renderTimeline();
                    window.OverlayManager.renderCanvas(window.OverlayManager.currentTime);
                    window.OverlayManager._save();
                    
                    showToast(`🎬 Animation applied: ${animType}`);
                }
            }
        };
    });
});

let cachedFonts = null;
let cachedFavorites = [];

async function initFonts(forceReload = false) {
    try {
        if (!cachedFonts || forceReload) {
            cachedFonts = await ipcRenderer.invoke('get-assets-fonts', forceReload);
            const config = await ipcRenderer.invoke('get-config');
            cachedFavorites = config.favoriteFonts || [];
        }
        
        if (!cachedFonts || cachedFonts.length === 0) return;

        let styleStr = '';
        cachedFonts.forEach(f => {
            const encodedPath = f.path.replace(/\\/g, '/').split('/').map(segment => encodeURIComponent(segment)).join('/');
            styleStr += `@font-face { font-family: "${f.name}"; src: url("file://${encodedPath}"); }\n`;
        });

        const oldStyle = document.getElementById('dynamic-fonts-style');
        if (oldStyle) oldStyle.remove();

        const style = document.createElement('style');
        style.id = 'dynamic-fonts-style';
        style.textContent = styleStr;
        document.head.appendChild(style);

        renderFontChips();
    } catch (e) {
        console.error('Failed to init fonts', e);
    }
}

function renderFontChips() {
    const updateSelector = (selector, isOverride = false) => {
        if (!selector) return;
        const isChips = selector.tagName === 'DIV';
        selector.innerHTML = '';

        if (!isChips) {
            if (isOverride) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = '(Global Default)';
                selector.appendChild(opt);
            }
            const sysOpt = document.createElement('option');
            sysOpt.value = 'system-ui';
            sysOpt.textContent = 'System UI';
            selector.appendChild(sysOpt);
        } else {
            if (isOverride) {
                const chip = document.createElement('div');
                chip.className = 'font-chip';
                chip.dataset.value = '';
                chip.textContent = 'Default';
                selector.appendChild(chip);
            }
            const chip = document.createElement('div');
            chip.className = 'font-chip';
            chip.dataset.value = 'system-ui';
            chip.textContent = 'System UI';
            chip.style.fontFamily = 'system-ui';
            selector.appendChild(chip);
        }

        // Sort: Favorites first, then alphabetical
        const sortedFonts = [...cachedFonts].sort((a, b) => {
            const aFav = cachedFavorites.includes(a.name);
            const bFav = cachedFavorites.includes(b.name);
            if (aFav && !bFav) return -1;
            if (!aFav && bFav) return 1;
            return a.name.localeCompare(b.name);
        });

        sortedFonts.forEach(f => {
            if (!isChips) {
                const opt = document.createElement('option');
                opt.value = f.name;
                opt.textContent = f.name;
                selector.appendChild(opt);
            } else {
                const chip = document.createElement('div');
                chip.className = 'font-chip';
                chip.dataset.value = f.name;
                chip.textContent = f.name;
                chip.style.fontFamily = f.name;

                const favBtn = document.createElement('span');
                favBtn.className = 'font-favorite-toggle';
                const isFav = cachedFavorites.includes(f.name);
                if (isFav) favBtn.classList.add('active');
                
                favBtn.onclick = (e) => {
                    e.stopPropagation();
                    if (cachedFavorites.includes(f.name)) {
                        cachedFavorites = cachedFavorites.filter(name => name !== f.name);
                    } else {
                        cachedFavorites.push(f.name);
                    }
                    // Optimistic update
                    renderFontChips();
                    // Background sync
                    ipcRenderer.invoke('save-favorite-fonts', cachedFavorites);
                };

                chip.appendChild(favBtn);
                selector.appendChild(chip);
            }
        });
    };

    updateSelector(subFontOverride, true);
}


async function loadMedia(filePath, forceSilentVideo = true) {
    const ext = filePath.split('.').pop().toLowerCase();
    const videoExtensions = ['mp4', 'mov', 'avi', 'mkv', 'webm'];
    const isActuallyVideo = videoExtensions.includes(ext);
    
    if (isActuallyVideo) {
        console.log('[DEBUG] Loading Video Substrate:', filePath);
        mainVideo.src = `file://${filePath}`;
        mainVideo.load(); // Force load metadata
        mainVideo.classList.add('visible');
        mainVideo.style.display = 'block'; // Direct enforcement
        mainVideo.muted = true; 
        currentVideoPath = filePath;
        isVideo = true;
        
        if (!forceSilentVideo) {
            wavesurfer.load(filePath);
        } else {
            console.log('[DEBUG] Loading video as silent background substrate');
        }
    } else {
        console.log('[DEBUG] Loading Standalone Audio:', filePath);
        // Explicit Audio Load
        wavesurfer.load(filePath);
        currentAudioPath = filePath;
        // DO NOT set isVideo = false here; we might have a video background active
        // If we have a video background, ensure it remains visible
        if (currentVideoPath) {
            mainVideo.classList.add('visible');
            mainVideo.style.display = 'block';
            isVideo = true;
        }
    }
    
    currentMediaPath = filePath;
    updateProjectFilesUI();

    // Auto-Import Subtitles logic
    const autoImportToggle = document.getElementById('auto-import-sub-toggle');
    if (autoImportToggle && autoImportToggle.checked && !isActuallyVideo) {
        tryAutoImportSubtitles(filePath);
    }

    // Trigger timeline refresh to catch new duration
    renderTimelineRuler();
    renderVideoTrack();
    renderSubtitleTrack();
    if (window.OverlayManager) window.OverlayManager.renderTimeline();
}

/**
 * Helper to extract subtitle items from various JSON transcription formats (Whisper, etc.)
 */
function extractSubtitlesFromData(data) {
    let rawItems = [];
    if (Array.isArray(data)) {
        rawItems = data;
    } else if (data.words && Array.isArray(data.words)) {
        rawItems = data.words;
    } else if (data.segments && Array.isArray(data.segments)) {
        rawItems = data.segments;
    } else if (data.transcription && Array.isArray(data.transcription.words)) {
        rawItems = data.transcription.words;
    } else if (data.results && data.results.items) { // AWS/Other format
        rawItems = data.results.items;
    }

    return rawItems
        .filter(item => (item.text || item.word || item.content) && (item.start !== undefined || item.start_time !== undefined))
        .map(item => {
            const text = item.text || item.word || item.content;
            const start = parseFloat(item.start ?? item.start_time);
            const end = (item.end !== undefined || item.end_time !== undefined) 
                ? parseFloat(item.end ?? item.end_time) 
                : (item.duration !== undefined ? start + parseFloat(item.duration) : start + 1.5);
            
            return {
                id: Date.now() + Math.random(),
                start, end,
                text: text.trim(),
                color: '#000000ff',
                shadowColor: '#00000000',
                align: 'center',
                x: 50, y: 50
            };
        });
}

/**
 * Automates the discovery and loading of sister JSON subtitles.
 * Robust Logic: /audio/file.mp3 -> /json/file_words.json (Case-insensitive)
 */
async function tryAutoImportSubtitles(audioPath) {
    try {
        console.log('[DEBUG] tryAutoImportSubtitles Logic Start:', audioPath);
        
        // Normalize slashes for processing
        const normPath = audioPath.replace(/\\/g, '/');
        const lastSlash = normPath.lastIndexOf('/');
        if (lastSlash === -1) return;

        const dirPath = normPath.substring(0, lastSlash);
        const fileNameWithExt = normPath.substring(lastSlash + 1);
        
        const parentSlash = dirPath.lastIndexOf('/');
        const folderName = dirPath.substring(parentSlash + 1).toLowerCase();
        const baseDir = dirPath.substring(0, parentSlash);

        if (folderName !== 'audio') {
            console.log(`[DEBUG] Skipped: Parent folder is "${folderName}", expected "audio"`);
            return;
        }

        const fileName = fileNameWithExt.split('.').slice(0, -1).join('.');
        
        // Try multiple companion patterns
        const candidates = [
            `${baseDir}/json/${fileName}_words.json`,
            `${baseDir}/JSON/${fileName}_words.json`,
            `${baseDir}/json/${fileName}.json`,
            `${baseDir}/JSON/${fileName}.json`
        ];

        let foundJson = null;
        for (const cand of candidates) {
            if (await ipcRenderer.invoke('check-file-exists', cand)) {
                foundJson = cand;
                break;
            }
        }

        if (!foundJson) {
            console.log('[DEBUG] No companion JSON found in sibling /json/ folder.');
            return;
        }

        // REDUNDANCY GUARD: Avoid re-importing if it's already the current sub path
        if (foundJson === currentSubPath) {
            console.log('[DEBUG] Auto-import skipped: This JSON is already the active subtitle file.');
            return;
        }

        console.log('[DEBUG] Found companion JSON:', foundJson);
        const content = await ipcRenderer.invoke('read-file-content', foundJson);
        if (!content) return;

        const data = JSON.parse(content);
        const newSubtitles = extractSubtitlesFromData(data);

        if (newSubtitles.length > 0) {
            pushToHistory();
            subtitles = [...subtitles, ...newSubtitles.map(s => ({ 
                ...s, 
                track: 0,
                originalStart: s.start,
                originalEnd: s.end
            }))];
            subtitles.sort((a, b) => a.start - b.start);
            currentSubPath = foundJson;
            
            renderSubtitleList();
            renderSubtitleTrack();
            updateProjectFilesUI();
            ipcRenderer.invoke('save-subtitles', subtitles);
            
            showToast(`⚡ Auto-Linked: ${newSubtitles.length} words found`);
        } else {
            console.log('[DEBUG] JSON found but no valid subtitle items extracted.');
        }
    } catch (e) {
        console.error('[DEBUG] Auto-import (JSON) failed:', e);
    }
}

/**
 * Automates the discovery and loading of sister Audio.
 * Robust Logic: /json/file_words.json -> /audio/file.mp3 (Case-insensitive)
 */
async function tryAutoImportAudio(jsonPath) {
    try {
        console.log('[DEBUG] tryAutoImportAudio Logic Start:', jsonPath);
        
        const normPath = jsonPath.replace(/\\/g, '/');
        const lastSlash = normPath.lastIndexOf('/');
        if (lastSlash === -1) return;

        const dirPath = normPath.substring(0, lastSlash);
        const fileNameWithExt = normPath.substring(lastSlash + 1);
        
        const parentSlash = dirPath.lastIndexOf('/');
        const folderName = dirPath.substring(parentSlash + 1).toLowerCase();
        const baseDir = dirPath.substring(0, parentSlash);

        if (folderName !== 'json') {
            console.log(`[DEBUG] Skipped: Parent folder is "${folderName}", expected "json"`);
            return;
        }

        let fileName = fileNameWithExt.split('.').slice(0, -1).join('.');
        // Strip common suffixes
        if (fileName.toLowerCase().endsWith('_words')) {
            fileName = fileName.substring(0, fileName.length - 6);
        }

        const audioExtensions = ['mp3', 'wav', 'm4a', 'aac'];
        const folderAlts = ['audio', 'Audio', 'AUDIO'];
        let foundAudio = null;

        folderLoop:
        for (const f of folderAlts) {
            for (const ext of audioExtensions) {
                const audioPath = `${baseDir}/${f}/${fileName}.${ext}`;
                if (await ipcRenderer.invoke('check-file-exists', audioPath)) {
                    foundAudio = audioPath;
                    break folderLoop;
                }
            }
        }

        if (foundAudio) {
            // REDUNDANCY GUARD: Avoid re-loading if it's already the current audio path
            if (foundAudio === currentAudioPath) {
                console.log('[DEBUG] Auto-import audio skipped: This Audio is already active.');
                return;
            }

            console.log('[DEBUG] Found companion audio:', foundAudio);
            loadMedia(foundAudio, false); 
            showToast(`⚡ Auto-Linked: Project Audio found`);
        } else {
            console.log('[DEBUG] No companion audio found in sibling /audio/ folder.');
        }
    } catch (e) {
        console.error('[DEBUG] Auto-import (Audio) failed:', e);
    }
}

function updateProjectFilesUI() {
    const videoEl = document.getElementById('active-video-path');
    const audioEl = document.getElementById('active-audio-path');
    const subEl = document.getElementById('active-sub-path');

    if (videoEl) videoEl.textContent = currentVideoPath || '';
    if (audioEl) audioEl.textContent = currentAudioPath || '';
    if (subEl) subEl.textContent = currentSubPath || '';

    // Persist to session
    ipcRenderer.invoke('save-project-paths', {
        video: currentVideoPath,
        audio: currentAudioPath,
        subtitles: currentSubPath
    });
}

function createVideoBlock(seg, widthPercent) {
    const block = document.createElement('div');
    block.className = 'track-block video-block';
    block.dataset.id = seg.id;
    const isSelected = selectedBackgroundId === seg.id;
    if (isSelected) block.classList.add('selected');
    
    const duration = getProjectDuration();
    const startPercent = (seg.start / duration) * 100;
    const trackIndex = seg.track || 0;
    const rowHeight = 40;
    
    block.style.left = `${startPercent}%`;
    block.style.width = `${widthPercent}%`;
    block.style.height = '34px';
    block.style.top = `${trackIndex * rowHeight + 3}px`;
    
    const label = document.createElement('div');
    label.className = 'track-text';
    label.style.fontWeight = 'bold';
    label.textContent = seg.path.split(/[\\/]/).pop();
    block.appendChild(label);
    
    const durSpan = document.createElement('div');
    durSpan.className = 'track-dur';
    durSpan.textContent = `${(seg.end - seg.start).toFixed(1)}s`;
    block.appendChild(durSpan);

    // Resize Handles
    const leftHandle = document.createElement('div');
    leftHandle.className = 'resize-handle handle-left';
    const rightHandle = document.createElement('div');
    rightHandle.className = 'resize-handle handle-right';
    block.appendChild(leftHandle);
    block.appendChild(rightHandle);

    let isResizing = false;
    let isDragging = false;
    let handleType = null;
    let startX, startY, startLeft, startWidth, startTrack;

    const onMouseDown = (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        
        deselectAll();
        selectedBackgroundId = seg.id;
        isVideoSelected = true;
        renderVideoTrack();
        
        startX = e.clientX;
        startY = e.clientY;
        startLeft = parseFloat(block.style.left);
        startWidth = parseFloat(block.style.width);
        startTrack = seg.track || 0;
        
        if (e.target.classList.contains('resize-handle')) {
            isResizing = true;
            handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
        } else {
            isDragging = true;
        }

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e) => {
        const dx = e.clientX - startX;
        const containerWidth = videoTrack.offsetWidth;
        const dxPercent = (dx / containerWidth) * 100;

        if (isResizing) {
            if (handleType === 'left') {
                const newLeft = Math.max(0, startLeft + dxPercent);
                const newWidth = startWidth - (newLeft - startLeft);
                if (newWidth > 0.1) {
                    block.style.left = `${newLeft}%`;
                    block.style.width = `${newWidth}%`;
                    seg.start = (newLeft / 100) * duration;
                }
            } else {
                const newWidth = Math.max(0.1, startWidth + dxPercent);
                block.style.width = `${newWidth}%`;
                seg.end = seg.start + (newWidth / 100) * duration;
            }
        } else if (isDragging) {
            const newLeft = Math.max(0, startLeft + dxPercent);
            block.style.left = `${newLeft}%`;
            const blockDur = seg.end - seg.start;
            seg.start = (newLeft / 100) * duration;
            seg.end = seg.start + blockDur;

            // Vertical Track Dragging
            const dy = e.clientY - startY;
            const rowHeight = 40;
            const trackDelta = Math.round(dy / rowHeight);
            seg.track = Math.max(0, startTrack + trackDelta);
            block.style.top = `${seg.track * rowHeight + 3}px`;
        }
        
        durSpan.textContent = `${(seg.end - seg.start).toFixed(1)}s`;
        updatePreview(wavesurfer.getCurrentTime());
    };

    const onMouseUp = () => {
        isDragging = false;
        isResizing = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        ipcRenderer.invoke('save-video-segments', videoSegments);
        renderVideoTrack(); // Snap to final position
    };

    block.addEventListener('mousedown', onMouseDown);

    return block;
}

async function addVideoSegmentAtTime(path, targetTime) {
    const duration = getProjectDuration();
    const desiredDuration = parseFloat(document.getElementById('asset-default-dur')?.value) || 3.0;
    
    // Capture Dimensions (Briefly load in background if not current substrate)
    let vW = 1920, vH = 1080;
    try {
        const vProbe = document.createElement('video');
        vProbe.src = `file://${path}`;
        await new Promise((res) => {
            vProbe.onloadedmetadata = () => {
                vW = vProbe.videoWidth;
                vH = vProbe.videoHeight;
                res();
            };
            vProbe.onerror = () => res(); // Fallback to 1080p
            setTimeout(res, 2000); // 2s timeout safety
        });
    } catch(e) {}

    videoSegments.push({
        id: Date.now() + Math.random(),
        start: targetTime,
        end: Math.min(duration, targetTime + desiredDuration),
        path: path,
        width: vW,
        height: vH,
        x: 50, y: 50,
        scale: 1.0,
        rotation: 0,
        track: 0 // Default to first video track
    });
    
    videoSegments.sort((a,b) => a.start - b.start);
    isVideo = true;
    renderVideoTrack();
    // Persist video segments along with other paths if possible, or separately
    ipcRenderer.invoke('save-video-segments', videoSegments);
}

function renderVideoTrack() {
    if (!videoTrack) return;
    videoTrack.innerHTML = '';
    
    if (!currentVideoPath && videoSegments.length === 0) {
        videoTrackContainer.style.display = 'none';
        return;
    }
    
    videoTrackContainer.style.display = 'block';
    const timelineWidth = getTimelineWidth();
    videoTrack.style.width = `${timelineWidth}px`;
    const projDuration = getProjectDuration();
    const rowHeight = 40;

    // Calculate needed tracks
    const maxTrack = videoSegments.length > 0 ? Math.max(...videoSegments.map(s => s.track || 0)) : 0;
    const totalTracks = Math.max(1, maxTrack + 1);
    
    // Sync container height
    const h = totalTracks * rowHeight + 10;
    videoTrack.style.height = `${h}px`;
    videoTrackContainer.style.height = `${h}px`;

    // Render Rows & Labels
    for (let t = 0; t < totalTracks; t++) {
        const label = document.createElement('div');
        label.className = 'ov-track-label'; // Reuse overlay label styling
        label.textContent = `V${t + 1}`;
        label.style.top = `${t * rowHeight}px`;
        label.style.zIndex = '5';
        videoTrack.appendChild(label);

        const row = document.createElement('div');
        row.className = 'ov-track-row'; // Reuse overlay row styling
        row.style.top = `${t * rowHeight}px`;
        row.style.height = `${rowHeight}px`;
        videoTrack.appendChild(row);
    }

    // 1. Render Legacy/Primary Video (if no segments exist)
    if (videoSegments.length === 0 && currentVideoPath) {
        const vidDur = (mainVideo && !isNaN(mainVideo.duration)) ? mainVideo.duration : 0;
        const widthPercent = (vidDur / projDuration) * 100;
        const block = createVideoBlock({ id: 'primary-media', path: currentVideoPath, start: 0, end: vidDur, track: 0 }, widthPercent);
        videoTrack.appendChild(block);
    }

    // 2. Render Multi-Segments
    videoSegments.sort((a, b) => a.start - b.start).forEach(seg => {
        const widthPercent = ((seg.end - seg.start) / projDuration) * 100;
        const block = createVideoBlock(seg, widthPercent);
        videoTrack.appendChild(block);
    });

    const gutter = document.createElement('div');
    gutter.className = 'track-gutter-label';
    gutter.textContent = 'VIDEO';
    gutter.style.backgroundColor = '#1b263b';
    gutter.style.color = '#778da9';
    gutter.style.bottom = '0';
    videoTrack.appendChild(gutter);
}

function syncMultiSegmentVideo(time, force = false, transformsOnly = false) {
    if (!mainVideo) return;

    // Find topmost segment under playhead
    const activeSegments = videoSegments.filter(s => time >= s.start && time <= s.end);
    const seg = activeSegments.length > 0 ? activeSegments.sort((a,b) => (a.track || 0) - (b.track || 0))[0] : null;

    if (seg) {
        if (!transformsOnly) {
            // Robust path handling for Linux/Electron
            const rawPath = seg.path.replace(/\\/g, '/');
            
            // Simpler reliable comparison
            const currentSrc = mainVideo.currentSrc || mainVideo.src || '';
            const isNewSrc = !currentSrc.includes(rawPath.split('/').pop());

            if (isNewSrc) {
                console.log('[VideoSync] Switching segment source:', rawPath);
                mainVideo.src = `file://${rawPath}`;
                mainVideo.load();
                
                // Force first frame
                mainVideo.currentTime = time - seg.start;
            }

            const relativeTime = time - seg.start;
            const drift = Math.abs(mainVideo.currentTime - relativeTime);
            const threshold = (wavesurfer.isPlaying() && !force) ? 0.3 : 0.01;

            if (drift > threshold || isNewSrc || force) {
                mainVideo.currentTime = relativeTime;
            }
        }

        // Ensure visibility and playback state
        mainVideo.style.display = 'block';
        mainVideo.classList.add('visible');
        mainVideo.muted = true; // Mute video segment audio as requested
        
        // 🚀 NEW: Apply CSS Transforms from segment data
        const vX = seg.x ?? 50;
        const vY = seg.y ?? 50;
        const vScale = seg.scale ?? 1.0;
        const vRot = seg.rotation ?? 0;
        
        mainVideo.style.position = 'absolute';
        mainVideo.style.left = `${vX}%`;
        mainVideo.style.top = `${vY}%`;
        mainVideo.style.transform = `translate(-50%, -50%) scale(${vScale}) rotate(${vRot}deg)`;
        mainVideo.style.transformOrigin = 'center center';

        if (wavesurfer.isPlaying()) {
            if (mainVideo.paused) mainVideo.play().catch(e => {});
        } else {
            if (!mainVideo.paused) mainVideo.pause();
        }
    } else if (currentVideoPath) {
        if (!transformsOnly) {
            // Fallback to legacy path
            const normalizedPath = currentVideoPath.replace(/\\/g, '/');
            const isNewSrc = !mainVideo.src.endsWith(normalizedPath);

            if (isNewSrc) {
                mainVideo.src = `file://${normalizedPath}`;
                mainVideo.load();
            }

            const drift = Math.abs(mainVideo.currentTime - time);
            const threshold = (wavesurfer.isPlaying() && !force) ? 0.3 : 0.01;

            if (drift > threshold || isNewSrc || force) {
                mainVideo.currentTime = time;
            }
        }
        mainVideo.style.display = 'block';
        mainVideo.classList.add('visible');
        
        // Apply transforms even to legacy video (default values usually)
        mainVideo.style.position = 'absolute';
        mainVideo.style.left = `50%`;
        mainVideo.style.top = `50%`;
        mainVideo.style.transform = `translate(-50%, -50%) scale(1.0) rotate(0deg)`;
        mainVideo.style.transformOrigin = 'center center';
    } else {
        // Blank state
        if (!mainVideo.paused) mainVideo.pause();
        mainVideo.style.display = 'none';
        mainVideo.classList.remove('visible');
    }
}

importFontBtn.addEventListener('click', async () => {
    const result = await ipcRenderer.invoke('import-fonts');
    if (result.success) {
        await initFonts(true); // Force real scan for new fonts
        showToast('🔡 Fonts imported successfully!');
    }
});
// --- Render Settings: Preset Chips Logic ---
document.addEventListener('DOMContentLoaded', () => {
    // Audio Properties Initialization
    const audioVolSlider = document.getElementById('audio-volume-slider');
    const audioVolInput = document.getElementById('audio-volume-input');
    const audioStartInput = document.getElementById('audio-prop-start');
    const audioEndInput = document.getElementById('audio-prop-end');
    const audioRemoveBtn = document.getElementById('audio-remove-btn');

    const updateAudioVolume = (val) => {
        if (!window.AudioTimelineManager?.selectedId) return;
        const volume = parseFloat(val);
        window.AudioTimelineManager.updateSegmentVolume(window.AudioTimelineManager.selectedId, volume);
        
        // Sync UI
        if (audioVolSlider) audioVolSlider.value = volume;
        if (audioVolInput) audioVolInput.value = Math.round(volume * 100);
        const text = document.getElementById('audio-vol-text');
        if (text) text.textContent = Math.round(volume * 100) + '%';
    };

    audioVolSlider?.addEventListener('input', (e) => updateAudioVolume(e.target.value));
    audioVolInput?.addEventListener('input', (e) => updateAudioVolume(parseFloat(e.target.value) / 100));

    const updateAudioTiming = () => {
        if (!window.AudioTimelineManager?.selectedId) return;
        const start = parseFloat(audioStartInput.value);
        const end = parseFloat(audioEndInput.value);
        window.AudioTimelineManager.updateSegmentTiming(window.AudioTimelineManager.selectedId, start, end);
    };

    audioStartInput?.addEventListener('change', updateAudioTiming);
    audioEndInput?.addEventListener('change', updateAudioTiming);

    audioRemoveBtn?.addEventListener('click', () => {
        if (window.AudioTimelineManager?.selectedId) {
            window.AudioTimelineManager.removeSegment(window.AudioTimelineManager.selectedId);
        }
    });

    const chipsContainer = document.getElementById('export-preset-chips');
    if (chipsContainer) {
        chipsContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.segment-btn');
            if (!btn) return;
            
            // Visual Update
            chipsContainer.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            // Value Update
            const hidden = document.getElementById('export-preset');
            if (hidden) {
                hidden.value = btn.dataset.value;
                console.log('[DEBUG] Export Preset changed to:', hidden.value);
            }
        });
    }
});

// Manual injection of Live Timer and UI Selection Fix to bypass tool issues
document.addEventListener('DOMContentLoaded', () => {
    // Preset chips interaction
    const chipsContainer = document.getElementById('export-preset-chips');
    if (chipsContainer) {
        // Clear potential duplicate listeners if possible (though we just appended)
        chipsContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.segment-btn');
            if (!btn) return;
            chipsContainer.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const hidden = document.getElementById('export-preset');
            if (hidden) hidden.value = btn.dataset.value;
        });
    }
});

// Render Settings: Browse Output Directory
const browseOutputDirBtn = document.getElementById('browse-output-dir-btn');
if (browseOutputDirBtn) {
    browseOutputDirBtn.addEventListener('click', async () => {
        const dir = await ipcRenderer.invoke('select-output-directory');
        if (dir) {
            currentOutputDirectory = dir;
            const pathDisplay = document.getElementById('export-output-path');
            if (pathDisplay) pathDisplay.value = dir;
            ipcRenderer.invoke('save-output-directory', currentOutputDirectory);
        }
    });
}

document.getElementById('play-rendered-video-btn')?.addEventListener('click', () => {
    if (lastRenderedVideoPath) {
        ipcRenderer.invoke('open-file-in-system', lastRenderedVideoPath);
    }
});

// --- Project Save & Load ---
async function saveProject() {
    try {
        const state = {
            subtitles: subtitles,
            markers: markers,
            backgrounds: backgrounds,
            videoSegments: videoSegments,
            projectAssets: projectAssets,
            mgOverlays: window.OverlayManager ? window.OverlayManager.overlays : [],
            audioSegments: window.AudioTimelineManager ? window.AudioTimelineManager.segments : [],
            canvasColor: globalCanvasColor,
            aspectRatio: document.getElementById('aspect-ratio-selector')?.value || '16:9',
            currentVideoPath: currentVideoPath,
            currentAudioPath: currentAudioPath,
            currentSubPath: currentSubPath,
            outputDirectory: currentOutputDirectory
        };

        const result = await ipcRenderer.invoke('save-project-file', state);
        if (result.success) {
            console.log('[Project] Saved successfully:', result.filePath);
            // Optionally show a notification
        }
    } catch (e) {
        console.error('[Project] Save failed:', e);
    }
}

async function loadProject() {
    try {
        const data = await ipcRenderer.invoke('load-project-file');
        if (!data) return;

        console.log('[Project] Loading data...', data);

        // 1. Hydrate Globals
        subtitles = data.subtitles || [];
        markers = data.markers || [];
        backgrounds = data.backgrounds || [];
        videoSegments = data.videoSegments || [];
        projectAssets = data.projectAssets || [];
        globalCanvasColor = data.canvasColor || '#ffffff';
        currentVideoPath = data.currentVideoPath || '';
        currentAudioPath = data.currentAudioPath || '';
        currentSubPath = data.currentSubPath || '';
        currentOutputDirectory = data.outputDirectory || null;

        // 2. Hydrate Managers
        if (window.OverlayManager && data.mgOverlays) {
            window.OverlayManager.overlays = data.mgOverlays;
        }
        if (window.AudioTimelineManager && data.audioSegments) {
            window.AudioTimelineManager.segments = data.audioSegments;
        }

        // 3. Media Reload
        if (currentVideoPath) {
            mainVideo.src = `file://${currentVideoPath}`;
            isVideo = true;
            videoContainer.style.display = 'block';
            canvasBg.style.display = 'block';
        }
        if (currentAudioPath && wavesurfer) {
            wavesurfer.load(currentAudioPath);
        }

        // 4. Reset Session State
        undoStack = [];
        redoStack = [];
        selectedSubtitleIds = [];
        selectedBackgroundId = null;

        // 5. UI Update
        if (document.getElementById('aspect-ratio-selector') && data.aspectRatio) {
            document.getElementById('aspect-ratio-selector').value = data.aspectRatio;
        }
        
        // Refresh Preview & Timeline
        renderCanvas();
        if (typeof updateProjectDuration === 'function') updateProjectDuration();
        if (typeof renderTimeline === 'function') renderTimeline();
        if (typeof updateSubtitleList === 'function') updateSubtitleList();
        
        // Update Media Info Display
        if (document.getElementById('active-video-path')) document.getElementById('active-video-path').textContent = currentVideoPath || 'None loaded';
        if (document.getElementById('active-audio-path')) document.getElementById('active-audio-path').textContent = currentAudioPath || 'None loaded';
        if (document.getElementById('active-sub-path')) document.getElementById('active-sub-path').textContent = currentSubPath || 'None loaded';

        console.log('[Project] Loaded successfully');
    } catch (e) {
        console.error('[Project] Load failed:', e);
    }
}

// Bind Buttons
document.getElementById('save-project-btn-new')?.addEventListener('click', saveProject);
document.getElementById('load-project-btn-new')?.addEventListener('click', loadProject);
