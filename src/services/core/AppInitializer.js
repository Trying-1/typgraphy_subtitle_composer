window.AppInitializer = {
    init: async function() {
        if (window.initWavesurfer) window.initWavesurfer();
        if (window.initFonts) await window.initFonts();
        
        // Load last session config
        const config = await window.ipcRenderer.invoke('get-config');
        if (window.OverlayManager && config.mgOverlays) {
            window.OverlayManager.load(config.mgOverlays);
        }
        if (config) {
            // Preference for split paths if they exist
            if (config.projectPaths) {
                window.currentVideoPath = config.projectPaths.video || '';
                window.currentAudioPath = config.projectPaths.audio || '';
                window.currentSubPath = config.projectPaths.subtitles || '';
                
                if (window.currentVideoPath && window.loadMedia) await window.loadMedia(window.currentVideoPath, true);
                if (window.currentAudioPath && window.loadMedia) await window.loadMedia(window.currentAudioPath, false);

                if (window.updateProjectFilesUI) window.updateProjectFilesUI();
            } else if (config.lastFile && window.loadMedia) {
                // Legacy fallback
                await window.loadMedia(config.lastFile, true);
            }
            if (config.subtitles) {
                const seenIds = new Set();
                window.subtitles = config.subtitles.map(s => {
                    let finalId = s.id;
                    if (!finalId || seenIds.has(finalId)) {
                        finalId = crypto.randomUUID();
                    }
                    seenIds.add(finalId);
                    
                    return {
                        ...s, 
                        id: finalId,
                        track: s.track ?? 0,
                        originalStart: s.originalStart !== undefined ? s.originalStart : s.start,
                        originalEnd: s.originalEnd !== undefined ? s.originalEnd : s.end,
                        originalTrack: s.originalTrack !== undefined ? s.originalTrack : (s.track ?? 0)
                    };
                });
                if (window.renderSubtitleList) window.renderSubtitleList();
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
            }
            if (config.markers) {
                window.markers = config.markers;
            }
            if (config.aspectRatio) {
                const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
                if (aspectRatioSelector) aspectRatioSelector.value = config.aspectRatio;
                setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
            }
            if (config.markersVisible === false) {
                const markerLayer = document.getElementById('marker-layer');
                const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
                if (markerLayer) markerLayer.classList.add('hidden');
                if (toggleMarkersBtn) toggleMarkersBtn.textContent = 'Show Markers';
            } else {
                const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
                if (toggleMarkersBtn) toggleMarkersBtn.textContent = 'Hide Markers';
            }
            let defaultBgRaw = await window.ipcRenderer.invoke('get-default-assets', 'backgrounds') || [];
            let defaultBg = [];
            let defaultVideos = [];
            const videoExts = ['.mp4', '.webm', '.mov', '.avi', '.mkv'];
            
            defaultBgRaw.forEach(f => {
                if (videoExts.some(ext => f.toLowerCase().endsWith(ext))) {
                    defaultVideos.push(f);
                } else {
                    defaultBg.push(f);
                }
            });

            let savedBg = config.projectAssets || [];
            window.projectAssets = Array.from(new Set([...defaultBg, ...savedBg]));

            let savedVideos = config.videoAssets || [];
            if (window.VideoAssetManager) {
                window.VideoAssetManager.load(Array.from(new Set([...defaultVideos, ...savedVideos])));
            }
            
            // Unconditional initialization of UI controls
            if (window.initOverlayControls) window.initOverlayControls();
            if (window.renderProjectAssets) window.renderProjectAssets();
            if (config.videoSegments) {
                window.videoSegments = config.videoSegments;
                if (window.videoSegments.length > 0) window.isVideo = true;
                if (window.renderVideoTrack) window.renderVideoTrack();
            }
            if (config.backgrounds) {
                window.backgrounds = config.backgrounds;
            }
            
            let defaultMusic = await window.ipcRenderer.invoke('get-default-assets', 'music') || [];
            let savedMusic = config.audioAssets || [];
            if (window.AudioAssetManager) {
                window.AudioAssetManager.load(Array.from(new Set([...defaultMusic, ...savedMusic])));
            }
            
            let defaultSfx = await window.ipcRenderer.invoke('get-default-assets', 'sfx') || [];
            let savedSfx = config.sfxAssets || [];
            if (window.SfxAssetManager) {
                window.SfxAssetManager.load(Array.from(new Set([...defaultSfx, ...savedSfx])));
            }
            if (config.audioSegments && window.AudioTimelineManager) {
                window.AudioTimelineManager.load(config.audioSegments);
            }
            if (config.projectPaths) {
                // Paths already handled above for media loading
                window.currentSubPath = config.projectPaths.subtitles || '';
                if (window.updateProjectFilesUI) window.updateProjectFilesUI();
            }
            if (config.canvasColor) {
                window.globalCanvasColor = config.canvasColor;
                const videoContainer = document.getElementById('video-container');
                const canvasBg = document.getElementById('canvas-bg');
                if (videoContainer) videoContainer.style.backgroundColor = window.globalCanvasColor.substring(0, 7);
                if (canvasBg) canvasBg.style.backgroundColor = window.globalCanvasColor.substring(0, 7);
            }
            if (config.outputDirectory) {
                window.currentOutputDirectory = config.outputDirectory;
                const outPathEl = document.getElementById('export-output-path');
                if (outPathEl) outPathEl.value = window.currentOutputDirectory;
            }
        }
        setTimeout(() => { 
            if (window.updateCanvasSize) window.updateCanvasSize(); 
            if (window.initJassub) window.initJassub();
        }, 150);
    }
};
