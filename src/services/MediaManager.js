window.MediaManager = {
    init: function() {
        window.initWavesurfer = this.initWavesurfer.bind(this);
        window.extractAudioEnvelope = this.extractAudioEnvelope.bind(this);
        window.getPeakAt = this.getPeakAt.bind(this);
        window.loadMedia = this.loadMedia.bind(this);
        window.extractSubtitlesFromData = this.extractSubtitlesFromData.bind(this);
        window.tryAutoImportSubtitles = this.tryAutoImportSubtitles.bind(this);
    },

    initWavesurfer: function() {
        const zoomSlider = document.getElementById('zoom-slider');
        window.wavesurfer = WaveSurfer.create({
            container: '#waveform',
            waveColor: '#667eea',
            progressColor: '#764ba2',
            cursorColor: '#fff',
            height: 40,
            responsive: true,
            normalize: true,
            partialRender: true,
            minPxPerSec: Number(zoomSlider ? zoomSlider.value : 50),
            interact: true
        });
        
        // UI FIX: Prevent Wavesurfer from creating a second horizontal scrollbar
        window.wavesurfer.on('ready', () => {
            const wrapper = window.wavesurfer.getWrapper();
            if (wrapper) {
                wrapper.style.overflowX = 'hidden';
                const shadowRoot = wrapper.querySelector('div')?.shadowRoot;
                if (shadowRoot) {
                   const shadowWrapper = shadowRoot.querySelector('div');
                   if (shadowWrapper) shadowWrapper.style.overflowX = 'hidden';
                }
            }
        });

        window.wavesurfer.on('timeupdate', (time) => {
            if (window.updateTime) window.updateTime();
            if (window.syncTrackScroll) window.syncTrackScroll();
            if (window.isVideo || (window.videoSegments && window.videoSegments.length > 0)) {
                if (window.syncMultiSegmentVideo) window.syncMultiSegmentVideo(time);
            }
            if (window.updatePreview) window.updatePreview(time, true); // 💎 Critical: Keep UI/Overlays/Subs in sync during playback
            if (window.AudioTimelineManager) {
                window.AudioTimelineManager.syncPlayback(time, window.wavesurfer.isPlaying());
            }
        });

        window.wavesurfer.on('seeking', (time) => {
            if (window.isVideo || (window.videoSegments && window.videoSegments.length > 0)) {
                if (window.syncMultiSegmentVideo) window.syncMultiSegmentVideo(time, true); // Force update on seek
            }
            if (window.updatePreview) window.updatePreview(time, false); // 💎 Force full preview refresh on seek
            if (window.AudioTimelineManager) {
                window.AudioTimelineManager.syncPlayback(time, window.wavesurfer.isPlaying());
            }
            if (window.updateTime) window.updateTime();
            if (window.syncTrackScroll) window.syncTrackScroll();
        });

        window.wavesurfer.on('interaction', (time) => {
            if (window.isVideo || (window.videoSegments && window.videoSegments.length > 0)) {
                if (window.syncMultiSegmentVideo) window.syncMultiSegmentVideo(time, true);
            }
        });
        
        window.wavesurfer.on('ready', () => {
            const totalDurationEl = document.getElementById('total-duration');
            if (totalDurationEl && window.FormatUtils) totalDurationEl.textContent = window.FormatUtils.formatTime(window.wavesurfer.getDuration());
            if (window.renderSubtitleTrack) window.renderSubtitleTrack();
            if (window.renderBackgroundTrack) window.renderBackgroundTrack();
            if (window.OverlayManager) window.OverlayManager.renderTimeline();
            if (window.renderMarkers) window.renderMarkers();
            if (window.renderTimelineRuler) window.renderTimelineRuler();
            this.extractAudioEnvelope();
            if (window.updatePreview) window.updatePreview(0); // Show actual first frame/state immediately
        });
        
        window.wavesurfer.on('play', () => {
            const playPauseBtn = document.getElementById('play-pause-btn');
            if (playPauseBtn) playPauseBtn.textContent = '⏸';
            if (window.isVideo) {
                // Force re-sync on play
                if (window.syncMultiSegmentVideo) window.syncMultiSegmentVideo(window.wavesurfer.getCurrentTime(), true);
                const mainVideo = document.getElementById('main-video');
                if (mainVideo) mainVideo.play();
            }
            if (window.AudioTimelineManager) {
                window.AudioTimelineManager.syncPlayback(window.wavesurfer.getCurrentTime(), true);
            }
        });
        
        window.wavesurfer.on('pause', () => {
            const playPauseBtn = document.getElementById('play-pause-btn');
            if (playPauseBtn) playPauseBtn.textContent = '▶';
            if (window.isVideo) {
                const mainVideo = document.getElementById('main-video');
                if (mainVideo) mainVideo.pause();
                if (window.syncMultiSegmentVideo) window.syncMultiSegmentVideo(window.wavesurfer.getCurrentTime(), true);
            }
            if (window.AudioTimelineManager) {
                window.AudioTimelineManager.syncPlayback(window.wavesurfer.getCurrentTime(), false);
            }
        });
        
        window.wavesurfer.on('scroll', (start, end) => {
            if (window.syncTrackScroll) window.syncTrackScroll();
        });
        
        window.wavesurfer.on('zoom', () => {
            if (window.renderSubtitleTrack) window.renderSubtitleTrack();
            if (window.renderBackgroundTrack) window.renderBackgroundTrack();
            if (window.OverlayManager) window.OverlayManager.renderTimeline();
            if (window.renderMarkers) window.renderMarkers();
            if (window.renderTimelineRuler) window.renderTimelineRuler();
        });
    },

    extractAudioEnvelope: function() {
        if (!window.wavesurfer) return;
        try {
            const buffer = window.wavesurfer.getDecodedData();
            if (!buffer) return;

            const data = buffer.getChannelData(0);
            const sampleRate = buffer.sampleRate;
            const duration = buffer.duration;
            
            const interval = 0.02; 
            const samplesPerInterval = Math.floor(sampleRate * interval);
            const totalIntervals = Math.floor(duration / interval);
            
            window.audioEnvelope = new Float32Array(totalIntervals);
            let globalMax = 0;
            
            for (let i = 0; i < totalIntervals; i++) {
                let max = 0;
                const start = i * samplesPerInterval;
                const end = Math.min(start + samplesPerInterval, data.length);
                for (let j = start; j < end; j++) {
                    const val = Math.abs(data[j]);
                    if (val > max) max = val;
                }
                window.audioEnvelope[i] = max;
                if (max > globalMax) globalMax = max;
            }

            // Normalize if we have volume, otherwise stay at 0
            if (globalMax > 0) {
                for (let i = 0; i < window.audioEnvelope.length; i++) {
                    window.audioEnvelope[i] /= globalMax;
                }
            }
            
            console.log('[DEBUG] Audio envelope normalized. Max Peak:', globalMax.toFixed(3));
        } catch (e) {
            console.warn('[DEBUG] Failed to extract audio envelope:', e);
        }
    },

    getPeakAt: function(time) {
        if (!window.audioEnvelope || isNaN(time)) return 0;
        const index = Math.floor(time / 0.02);
        if (index < 0 || index >= window.audioEnvelope.length) return 0;
        return window.audioEnvelope[index] || 0;
    },

    loadMedia: async function(filePath, forceSilentVideo = true) {
        const ext = filePath.split('.').pop().toLowerCase();
        const videoExtensions = ['mp4', 'mov', 'avi', 'mkv', 'webm'];
        const isActuallyVideo = videoExtensions.includes(ext);
        
        const mainVideo = document.getElementById('main-video');
        
        if (isActuallyVideo) {
            console.log('[DEBUG] Loading Video Substrate:', filePath);
            if (mainVideo) {
                mainVideo.src = `file://${filePath}`;
                mainVideo.load(); // Force load metadata
                mainVideo.classList.add('visible');
                mainVideo.style.display = 'block'; // Direct enforcement
                mainVideo.muted = true; 
            }
            window.currentVideoPath = filePath;
            window.isVideo = true;
            
            if (!forceSilentVideo && window.wavesurfer) {
                window.wavesurfer.load(filePath);
            } else {
                console.log('[DEBUG] Loading video as silent background substrate');
            }
        } else {
            console.log('[DEBUG] Loading Standalone Audio:', filePath);
            // Explicit Audio Load
            if (window.wavesurfer) window.wavesurfer.load(filePath);
            window.currentAudioPath = filePath;
            // DO NOT set isVideo = false here; we might have a video background active
            // If we have a video background, ensure it remains visible
            if (window.currentVideoPath && mainVideo) {
                mainVideo.classList.add('visible');
                mainVideo.style.display = 'block';
                window.isVideo = true;
            }
        }
        
        window.currentMediaPath = filePath;
        if (window.updateProjectFilesUI) window.updateProjectFilesUI();

        // Auto-Import Subtitles logic
        const autoImportToggle = document.getElementById('auto-import-sub-toggle');
        if (autoImportToggle && autoImportToggle.checked && !isActuallyVideo) {
            this.tryAutoImportSubtitles(filePath);
        }

        // Trigger timeline refresh to catch new duration
        if (window.renderTimelineRuler) window.renderTimelineRuler();
        if (window.renderVideoTrack) window.renderVideoTrack();
        if (window.renderSubtitleTrack) window.renderSubtitleTrack();
        if (window.OverlayManager) window.OverlayManager.renderTimeline();
    },

    extractSubtitlesFromData: function(data) {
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
    },

    tryAutoImportSubtitles: async function(audioPath) {
        try {
            console.log('[DEBUG] tryAutoImportSubtitles Logic Start:', audioPath);
            
            if (!window.ipcRenderer) return;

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
                if (await window.ipcRenderer.invoke('check-file-exists', cand)) {
                    foundJson = cand;
                    break;
                }
            }

            if (!foundJson) {
                console.log('[DEBUG] No companion JSON found in sibling /json/ folder.');
                return;
            }

            // REDUNDANCY GUARD: Avoid re-importing if it's already the current sub path
            if (foundJson === window.currentSubPath) {
                console.log('[DEBUG] Auto-import skipped: This JSON is already the active subtitle file.');
                return;
            }

            console.log('[DEBUG] Found companion JSON:', foundJson);
            const content = await window.ipcRenderer.invoke('read-file-content', foundJson);
            if (!content) return;

            const data = JSON.parse(content);
            const newSubtitles = this.extractSubtitlesFromData(data);

            if (newSubtitles.length > 0) {
                if (window.pushToHistory) window.pushToHistory();
                window.subtitles = [...(window.subtitles || []), ...newSubtitles.map(s => ({ 
                    ...s, 
                    track: 0,
                    originalStart: s.start,
                    originalEnd: s.end
                }))];
                window.subtitles.sort((a, b) => a.start - b.start);
                window.currentSubPath = foundJson;
                
                if (window.renderSubtitleList) window.renderSubtitleList();
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                if (window.updateProjectFilesUI) window.updateProjectFilesUI();
                if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
                
                if (window.showToast) window.showToast(`⚡ Auto-Linked: ${newSubtitles.length} words found`);
            } else {
                console.log('[DEBUG] JSON found but no valid subtitle items extracted.');
            }
        } catch (e) {
            console.error('[DEBUG] Auto-import (JSON) failed:', e);
        }
    }
};

window.MediaManager.init();
