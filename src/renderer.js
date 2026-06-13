const { ipcRenderer } = require('electron');
window.ipcRenderer = ipcRenderer;
const fs = require('fs');
const path = require('path');
const WaveSurfer = require('wavesurfer.js');
const iro = require('@jaames/iro');

var wavesurfer;
var subtitles = [];

// RenderStopwatch logic migrated to src/services/RenderStopwatch.js

// hasCollision migrated to src/services/TimelineMath.js
var minTrackCount = 6;
let markers = [];
let currentStartTime = null;
let isVideo = false;
let currentMediaPath = '';
var currentVideoPath = '';
var currentAudioPath = '';
var currentSubPath = '';
let isDraggingText = false;
let isScalingText = false;
let isRotatingText = false;
var viewportScale = 1.0; // Global scale for coordinate mapping
let isPanningCanvas = false;
let isResizingSidebar = false;
let isResizingTimeline = false;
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

let isSKeyPressed = false;
let isRKeyPressed = false;
let lastMouseY = 0;
let lastMouseX = 0;
let currentColorLayer = 'text'; // 'text', 'bg', 'shadow', or 'canvas'
let globalCanvasColor = '#ffffff';
let lastRenderedVideoPath = null;
var canvasScale = 1.0;
var canvasOffsetX = 0;
var canvasOffsetY = 0;
var hasUserPannedOrZoomed = false; // Flag to track if we should auto-fit
let currentBgImagePath = null;
let currentBgPosX = 50;
let currentBgPosY = 50;
var backgrounds = []; // { id, start, end, path, x, y }
var videoSegments = []; // { id, path, start, end, x, y, scale, rotation }
// projectAssets moved to ProjectAssetsManager
let currentOutputDirectory = null;
var selectedSubtitleIds = [];
var selectedBackgroundId = null;
window.draggingAssetPath = null;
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
var isVideoSelected = false;
var audioEnvelope = null; // Decoded pcm data for reactivity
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
// Migrated to src/services/JassubManager.js

const exportVideoBtn = document.getElementById('export-video-btn');
const playPauseBtn = document.getElementById('play-pause-btn');
const timelineSplitBtn = document.getElementById('timeline-split-btn');
const currentTimeEl = document.getElementById('current-time');
const totalDurationEl = document.getElementById('total-duration');
const zoomSlider = document.getElementById('zoom-slider');
const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
const clearMarkersBtn = document.getElementById('clear-markers-btn');
let projectDefaultFont = 'Milker';

// TimelineMath functions migrated to src/services/TimelineMath.js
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
// selected paths moved to ProjectAssetsManager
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


// Mouse Interaction Logic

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
        setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
        return;
    }

    // 1b. Timeline Resizing
    if (isResizingTimeline) {
        const appHeight = document.documentElement.clientHeight;
        const newHeight = appHeight - e.clientY;
        const clampedHeight = Math.max(150, Math.min(appHeight * 0.8, newHeight));
        timelinePane.style.height = `${clampedHeight}px`;
        setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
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

        if (window.syncCanvasTransform) window.syncCanvasTransform();
        return;
    }

    if (!wavesurfer || typeof wavesurfer.getCurrentTime !== 'function') return;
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

// Canvas Zoom & Pan Migrated to src/services/CanvasManager.js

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

            if (window.syncCanvasTransform) window.syncCanvasTransform();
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

canvasZoomInBtn.onclick = () => { canvasScale = Math.min(10, canvasScale * 1.2); if (window.syncCanvasTransform) window.syncCanvasTransform(); };
canvasZoomOutBtn.onclick = () => { canvasScale = Math.max(0.1, canvasScale / 1.2); if (window.syncCanvasTransform) window.syncCanvasTransform(); };
canvasZoomResetBtn.onclick = () => {
    // Reset to Fit
    hasUserPannedOrZoomed = false; // Re-enable auto-fit
    if (window.updateCanvasSize) window.updateCanvasSize();
};

// Initialize Wavesurfer
// MediaManager functions migrated to src/services/MediaManager.js

// Timeline sync and scrolling logic migrated to src/services/TimelineSyncManager.js

// Subtitle Logic
// Subtitle Logic (Active/Target resolution and selection syncing)
// Migrated to src/services/SelectionManager.js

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
        if (!activeBG && window.draggingAssetPath) {
             activeBG = { path: window.draggingAssetPath, x: 50, y: 50 };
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
let lastTimingSelection = null;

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

// initOverlayControls and syncDesignTabToOverlay migrated to src/services/OverlayControlsManager.js

// renderProjectAssets migrated to ProjectAssetsManager

// Keyboard Shortcuts
let isQDown = false;

window.ShortcutBindings.init();

window.addEventListener('keydown', (e) => {
    return; // DISABLED: using ShortcutBindings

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
                    if (window.renderFontChips) window.renderFontChips();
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
    return; // DISABLED: using ShortcutBindings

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


closeRenderModalBtn.addEventListener('click', () => {
    renderModal.classList.add('hidden');
    renderProgressBar.style.backgroundColor = ''; // Reset color
});

ipcRenderer.on('render-progress', (event, timeStr) => {
    const elapsed = window.FormatUtils.parseTimeStr(timeStr);
    const total = wavesurfer.getDuration();
    if (total > 0) {
        const percent = Math.min(100, Math.round((elapsed / total) * 100));
        renderProgressBar.style.width = `${percent}%`;
        renderPercentage.textContent = `${percent}%`;
        renderTimeStat.textContent = `${timeStr} / ${window.FormatUtils.formatTime(total)}`;
        renderStatus.textContent = 'Rendering...';
        renderDetail.textContent = 'Processing frame data and applying typography filters.';
    }
});

// History API Bindings Migrated to src/services/HistoryBindings.js

// Layout and Alignment Bindings migrated to src/services/LayoutBindings.js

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
            setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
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
        if (window.initOverlayControls) window.initOverlayControls();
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
    setTimeout(() => { 
        if (window.updateCanvasSize) window.updateCanvasSize(); 
        if (window.initJassub) window.initJassub();
    }, 150);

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

// Font logic migrated to src/services/FontManager.js


// Media loader and auto-importers migrated to src/services/MediaManager.js

// Auto Import Logic migrated to ImportManager.js

// updateProjectFilesUI migrated to ProjectAssetsManager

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

// addVideoSegmentAtTime migrated to ProjectAssetsManager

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

    // Render Settings Chips logic migrated to RenderSettingsManager.js
});

// Render Settings Logic Migrated to RenderSettingsManager.js

// --- Project Save & Load ---
// Migrated to src/services/ProjectIOManager.js
