// --- Project Save & Load ---
async function saveProject() {
    try {
        const state = {
            subtitles: typeof subtitles !== 'undefined' ? subtitles : [],
            markers: typeof markers !== 'undefined' ? markers : [],
            backgrounds: typeof backgrounds !== 'undefined' ? backgrounds : [],
            videoSegments: typeof videoSegments !== 'undefined' ? videoSegments : [],
            projectAssets: typeof projectAssets !== 'undefined' ? projectAssets : [],
            mgOverlays: window.OverlayManager ? window.OverlayManager.overlays : [],
            audioSegments: window.AudioTimelineManager ? window.AudioTimelineManager.segments : [],
            canvasColor: typeof globalCanvasColor !== 'undefined' ? globalCanvasColor : '#ffffff',
            aspectRatio: document.getElementById('aspect-ratio-selector')?.value || '16:9',
            currentVideoPath: typeof currentVideoPath !== 'undefined' ? currentVideoPath : '',
            currentAudioPath: typeof currentAudioPath !== 'undefined' ? currentAudioPath : '',
            currentSubPath: typeof currentSubPath !== 'undefined' ? currentSubPath : '',
            outputDirectory: typeof currentOutputDirectory !== 'undefined' ? currentOutputDirectory : null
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
        if (window.HistoryManager) window.HistoryManager.clear();
        selectedSubtitleIds = [];
        selectedBackgroundId = null;

        // 5. UI Update
        if (document.getElementById('aspect-ratio-selector') && data.aspectRatio) {
            document.getElementById('aspect-ratio-selector').value = data.aspectRatio;
        }
        
        // Refresh Preview & Timeline
        if (typeof renderCanvas === 'function') renderCanvas();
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
