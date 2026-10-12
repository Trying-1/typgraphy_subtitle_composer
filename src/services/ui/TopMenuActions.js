window.TopMenuActions = {
    init: function() {
        this.bindLoadAudio();
        this.bindAssetActions();
        this.bindSubtitleActions();
        this.bindProjectActions();
        this.bindMarkers();
    },

    bindLoadAudio: function() {
        const loadAudioBtn = document.getElementById('load-audio-btn');
        if (loadAudioBtn) {
            loadAudioBtn.addEventListener('click', async () => {
                if (window.ipcRenderer) {
                    const filePath = await window.ipcRenderer.invoke('open-media-file');
                    if (filePath && window.loadMedia) {
                        window.loadMedia(filePath, false); // Force Audio
                    }
                }
            });
        }
    },

    bindAssetActions: function() {
        const assetAddPlayheadBtn = document.getElementById('asset-add-playhead-btn');
        if (assetAddPlayheadBtn) {
            assetAddPlayheadBtn.addEventListener('click', () => {
                // Sync with Asset Managers
                let selectedVideoAssetPath = null;
                if (window.VideoAssetManager && window.VideoAssetManager.selectedPath) {
                    selectedVideoAssetPath = window.VideoAssetManager.selectedPath;
                }
                const selectedAudioPath = (window.AudioAssetManager ? window.AudioAssetManager.selectedPath : null) || 
                                          (window.SfxAssetManager ? window.SfxAssetManager.selectedPath : null);
                const playheadTime = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;
                
                if (selectedAudioPath) {
                    if (window.AudioTimelineManager) {
                        window.AudioTimelineManager.addSegment(selectedAudioPath, playheadTime);
                    }
                } else if (selectedVideoAssetPath) {
                    if (typeof window.addVideoSegmentAtTime === 'function') {
                        window.addVideoSegmentAtTime(selectedVideoAssetPath, playheadTime);
                    }
                } else if (window.selectedAssetPath) {
                    if (typeof window.addSingleBackgroundAtTime === 'function') {
                        window.addSingleBackgroundAtTime(window.selectedAssetPath, playheadTime);
                    }
                } else {
                    alert('Please select an image, video, or audio asset from the library first.');
                }
            });
        }

        const assetFillBtn = document.getElementById('asset-fill-timeline-btn');
        if (assetFillBtn) {
            assetFillBtn.addEventListener('click', async () => {
                let selectedVideoAssetPath = null;
                if (window.VideoAssetManager && window.VideoAssetManager.selectedPath) {
                    selectedVideoAssetPath = window.VideoAssetManager.selectedPath;
                }

                const path = selectedVideoAssetPath || window.selectedAssetPath;
                if (!path) {
                    alert('Please select an image or video from the list first.');
                    return;
                }
                const duration = window.getProjectDuration ? window.getProjectDuration() : 0;
                if (!duration) {
                    if (window.showToast) window.showToast('Project duration is 0. Please load audio or video first.');
                    return;
                }
                
                const typeLabel = selectedVideoAssetPath ? 'video' : 'image';
                if (confirm(`Fill the entire project timeline with the selected ${typeLabel}? (This will clear existing track data)`)) {
                    if (window.pushToHistory) window.pushToHistory();
                    if (selectedVideoAssetPath) {
                        let vW = 1920, vH = 1080, vDur = duration;
                        try {
                            const vProbe = document.createElement('video');
                            vProbe.src = `file://${path}`;
                            await new Promise((res) => {
                                vProbe.onloadedmetadata = () => { 
                                    vW = vProbe.videoWidth; 
                                    vH = vProbe.videoHeight; 
                                    if (vProbe.duration && isFinite(vProbe.duration)) {
                                        vDur = vProbe.duration;
                                    }
                                    res(); 
                                };
                                vProbe.onerror = res;
                                setTimeout(res, 2000);
                            });
                        } catch(e) {}
                        
                        window.videoSegments = [];
                        let currentTime = 0;
                        // Minimum viable duration failsafe to prevent infinite loops
                        const safeDur = Math.max(vDur, 0.1); 
                        
                        while (currentTime < duration) {
                            const segEnd = Math.min(currentTime + safeDur, duration);
                            window.videoSegments.push({
                                id: Date.now() + Math.random(),
                                start: currentTime,
                                end: segEnd,
                                path: selectedVideoAssetPath,
                                width: vW, height: vH,
                                x: 50, y: 50, scale: 1.0, rotation: 0, track: 0
                            });
                            currentTime += safeDur;
                        }
                        window.isVideo = true;
                        if (window.renderVideoTrack) window.renderVideoTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
                    } else {
                        let iW = 1920, iH = 1080;
                        if (!path.startsWith('color:')) {
                            const img = new Image();
                            img.src = `file://${path}`;
                            await new Promise(r => { img.onload = r; img.onerror = r; });
                            iW = img.naturalWidth || 1920;
                            iH = img.naturalHeight || 1080;
                        }
                        window.backgrounds = [{
                            id: Date.now(),
                            start: 0,
                            end: duration,
                            path: window.selectedAssetPath,
                            width: iW, height: iH,
                            x: 50, y: 50, scale: 1.0, rotation: 0
                        }];
                        if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
                    }
                    if (window.updatePreview && window.wavesurfer) window.updatePreview(window.wavesurfer.getCurrentTime());
                }
            });
        }
    },

    bindSubtitleActions: function() {
        const importSubtitlesBtn = document.getElementById('import-subtitles-btn');
        if (importSubtitlesBtn) {
            importSubtitlesBtn.addEventListener('click', () => {
                if (window.importSubtitleFile) window.importSubtitleFile(false);
            });
        }

        const replaceSubtitlesBtn = document.getElementById('replace-subtitles-btn');
        if (replaceSubtitlesBtn) {
            replaceSubtitlesBtn.addEventListener('click', () => {
                if (window.importSubtitleFile) window.importSubtitleFile(true);
            });
        }

        const clearSubtitlesBtn = document.getElementById('clear-subtitles-btn');
        if (clearSubtitlesBtn) {
            clearSubtitlesBtn.addEventListener('click', () => {
                if (confirm('Clear all subtitles?')) {
                    if (window.pushToHistory) window.pushToHistory();
                    window.subtitles = [];
                    window.currentSubPath = null;
                    if (window.renderSubtitleList) window.renderSubtitleList();
                    if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                    if (window.updatePreview && window.wavesurfer) window.updatePreview(window.wavesurfer.getCurrentTime());
                    if (window.syncJassub) window.syncJassub();
                    if (window.updateProjectFilesUI) window.updateProjectFilesUI();
                    if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
                }
            });
        }

        const clearSubtitlesProjBtn = document.getElementById('clear-subtitles-btn-proj');
        if (clearSubtitlesProjBtn && clearSubtitlesBtn) {
            clearSubtitlesProjBtn.addEventListener('click', () => {
                clearSubtitlesBtn.click();
            });
        }

        const importFontBtn = document.getElementById('import-font-btn');
        if (importFontBtn) {
            importFontBtn.addEventListener('click', async () => {
                if (window.ipcRenderer) {
                    const result = await window.ipcRenderer.invoke('import-fonts');
                    if (result && result.success) {
                        if (window.initFonts) await window.initFonts(true);
                        if (window.showToast) window.showToast('🔡 Fonts imported successfully!');
                    }
                }
            });
        }
    },

    bindProjectActions: function() {
        const clearAudioBtn = document.getElementById('clear-audio-btn');
        if (clearAudioBtn) {
            clearAudioBtn.addEventListener('click', () => {
                if (confirm('Unload current audio?')) {
                    window.currentAudioPath = null;
                    if (window.wavesurfer) window.wavesurfer.empty();
                    if (window.updateProjectFilesUI) window.updateProjectFilesUI();
                    if (window.ipcRenderer) {
                        window.ipcRenderer.invoke('save-project-paths', {
                            video: window.currentVideoPath || null,
                            audio: null,
                            subtitles: window.currentSubPath || null
                        });
                        window.ipcRenderer.invoke('save-last-file', null);
                    }
                    
                    // Refresh UI to use virtual duration
                    if (window.renderTimelineRuler) window.renderTimelineRuler();
                    if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                    if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                    if (window.OverlayManager) window.OverlayManager.renderTimeline();
                }
            });
        }

        const newProjectBtn = document.getElementById('new-project-btn');
        if (newProjectBtn) {
            newProjectBtn.addEventListener('click', () => {
                if (confirm('Are you sure you want to start a new project? All unsaved track data will be lost.')) {
                    // Reset State
                    window.subtitles = [];
                    window.backgrounds = [];
                    window.videoSegments = [];
                    window.currentVideoPath = '';
                    window.currentAudioPath = '';
                    window.currentSubPath = '';
                    window.currentMediaPath = '';
                    
                    // Reset UI
                    if (window.updateProjectFilesUI) window.updateProjectFilesUI();
                    if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                    if (window.renderSubtitleList) window.renderSubtitleList();
                    if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                    if (window.renderVideoTrack) window.renderVideoTrack(); // Refresh video track UI
                    if (window.renderMarkers) window.renderMarkers();
                    if (window.renderTimelineRuler) window.renderTimelineRuler();
                    
                    // Reset Managers
                    if (window.AudioTimelineManager) window.AudioTimelineManager.load([]);
                    if (window.AudioAssetManager) window.AudioAssetManager.load([]);
                    if (window.SfxAssetManager) window.SfxAssetManager.load([]);
                    if (window.VideoAssetManager) window.VideoAssetManager.load([]);
                    if (window.OverlayManager) window.OverlayManager.load([]);
                    
                    // Reset Video/Audio Streams
                    const mainVideo = document.getElementById('main-video');
                    if (mainVideo) {
                        mainVideo.src = '';
                        mainVideo.load();
                    }
                    
                    if (window.wavesurfer) {
                        window.wavesurfer.destroy();
                        // The container needs to be emptied because destroy doesn't always remove the root
                        const waveformEl = document.getElementById('waveform');
                        if (waveformEl) waveformEl.innerHTML = ''; 
                        if (window.initWavesurfer) window.initWavesurfer(); 
                    }
                    
                    const currentTimeEl = document.getElementById('current-time');
                    const totalDurationEl = document.getElementById('total-duration');
                    if (currentTimeEl) currentTimeEl.textContent = '00:00.00';
                    if (totalDurationEl) totalDurationEl.textContent = '00:00.00';
                    
                    if (window.updatePreview) window.updatePreview(0);
                    
                    // Persist Cleared State
                    if (window.ipcRenderer) {
                        window.ipcRenderer.invoke('save-subtitles', []);
                        window.ipcRenderer.invoke('save-backgrounds', []);
                        window.ipcRenderer.invoke('save-video-segments', []);
                        window.ipcRenderer.invoke('save-audio-segments', []);
                        window.ipcRenderer.invoke('save-audio-assets', []);
                        window.ipcRenderer.invoke('save-sfx-assets', []);
                        window.ipcRenderer.invoke('save-video-assets', []);
                        window.ipcRenderer.invoke('save-mg-overlays', []); // Clear persistent overlays
                        window.ipcRenderer.invoke('save-project-paths', { video: null, audio: null, subtitles: null });
                    }

                    // Inform user
                    alert('New Project Initialized. Your workspace is ready for fresh assets.');
                }
            });
        }
    },

    bindMarkers: function() {
        const toggleMarkersBtn = document.getElementById('toggle-markers-btn');
        const clearMarkersBtn = document.getElementById('clear-markers-btn');
        const markerLayer = document.getElementById('marker-layer');

        if (toggleMarkersBtn && markerLayer) {
            toggleMarkersBtn.addEventListener('click', () => {
                markerLayer.classList.toggle('hidden');
                const isHidden = markerLayer.classList.contains('hidden');
                toggleMarkersBtn.textContent = isHidden ? 'Show Markers' : 'Hide Markers';
                if (window.ipcRenderer) {
                    window.ipcRenderer.invoke('save-markers-visibility', !isHidden);
                }
            });
        }

        if (clearMarkersBtn) {
            clearMarkersBtn.addEventListener('click', () => {
                if (confirm('Are you sure you want to clear all markers?')) {
                    if (window.clearMarkers) window.clearMarkers();
                }
            });
        }
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.TopMenuActions.init();
});
