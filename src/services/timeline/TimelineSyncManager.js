window.TimelineSyncManager = {
    init: function() {
        window.renderTimelineRuler = this.renderTimelineRuler.bind(this);
        window.syncTrackScroll = this.syncTrackScroll.bind(this);
        window.centerTimelineOnSub = this.centerTimelineOnSub.bind(this);
        window.updateTime = this.updateTime.bind(this);

        this.bindWheelEvents();
    },

    renderTimelineRuler: function() {
        const timelineRuler = document.getElementById('timeline-ruler');
        if (!timelineRuler) return;
        
        timelineRuler.innerHTML = '';
        const duration = window.getProjectDuration ? window.getProjectDuration() : 0;
        const width = window.getTimelineWidth ? window.getTimelineWidth() : 0;
        
        // Apply the physically wide width to the internal layers, NOT the scroll-wrapper itself
        const widthStr = `${width}px`;
        timelineRuler.style.width = widthStr;
        
        const markerLayer = document.getElementById('marker-layer');
        if (markerLayer) markerLayer.style.width = widthStr;
        
        // Resize Track Containers AND Their Inner Tracks
        const videoTrack = document.getElementById('video-track');
        if (videoTrack) videoTrack.style.width = widthStr;
        const videoTrackContainer = document.getElementById('video-track-container');
        if (videoTrackContainer) videoTrackContainer.style.width = widthStr;
        
        const subtitleTrack = document.getElementById('subtitle-track');
        if (subtitleTrack) subtitleTrack.style.width = widthStr;
        const subtitleTrackContainer = document.getElementById('subtitle-track-container');
        if (subtitleTrackContainer) subtitleTrackContainer.style.width = widthStr;
        
        const waveformContainer = document.getElementById('waveform-container');
        if (waveformContainer) waveformContainer.style.width = widthStr;
        
        const backgroundTrack = document.getElementById('background-track');
        if (backgroundTrack) backgroundTrack.style.width = widthStr;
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

        if (duration <= 0) return;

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
            if (window.FormatUtils) {
                label.textContent = window.FormatUtils.formatTimeShort(t);
            }
            label.style.left = `${left}%`;
            
            timelineRuler.appendChild(tick);
            timelineRuler.appendChild(label);
        }
    },

    syncTrackScroll: function() {
        const duration = window.getProjectDuration ? window.getProjectDuration() : 0;
        if (!duration || !window.wavesurfer || !window.wavesurfer.isPlaying()) return; // Only auto-center while playing

        const totalWidth = window.getTimelineWidth ? window.getTimelineWidth() : 0;
        const time = window.wavesurfer.getCurrentTime();
        const playheadPx = (time / duration) * totalWidth;
        
        const timelineScrollWrapper = document.getElementById('timeline-scroll-wrapper');
        if (timelineScrollWrapper && timelineScrollWrapper.parentElement) {
            const containerWidth = timelineScrollWrapper.parentElement.clientWidth;
            const targetScroll = playheadPx - (containerWidth / 2);
            timelineScrollWrapper.scrollLeft = targetScroll;
        }
    },

    centerTimelineOnSub: function(sub) {
        if (!sub) return;
        const duration = window.getProjectDuration ? window.getProjectDuration() : 0;
        if (!duration || duration <= 0) return;
        
        const totalWidth = window.getTimelineWidth ? window.getTimelineWidth() : 0;
        const subPx = (sub.start / duration) * totalWidth;
        
        const timelineScrollWrapper = document.getElementById('timeline-scroll-wrapper');
        if (timelineScrollWrapper && timelineScrollWrapper.parentElement) {
            const containerWidth = timelineScrollWrapper.parentElement.clientWidth;
            const targetScroll = subPx - (containerWidth / 2);
            
            timelineScrollWrapper.scrollTo({
                left: targetScroll,
                behavior: 'smooth'
            });
        }
    },

    updateTime: function() {
        if (!window.wavesurfer) return;
        const time = window.wavesurfer.getCurrentTime();
        
        const currentTimeEl = document.getElementById('current-time');
        const totalDurationEl = document.getElementById('total-duration');
        
        if (currentTimeEl && window.FormatUtils) {
            currentTimeEl.textContent = window.FormatUtils.formatTime(time);
        }
        
        if (totalDurationEl && window.FormatUtils && window.getProjectDuration) {
            totalDurationEl.textContent = window.FormatUtils.formatTime(window.getProjectDuration());
        }

        const globalPlayhead = document.getElementById('global-playhead');
        if (globalPlayhead && window.getProjectDuration && window.getTimelineWidth) {
            const duration = window.getProjectDuration();
            const width = window.getTimelineWidth();
            if (duration > 0) {
                globalPlayhead.style.display = 'block';
                const px = (time / duration) * width;
                globalPlayhead.style.left = `${px}px`;
            } else {
                globalPlayhead.style.display = 'none';
            }
        }
        
        if (window.updatePreview) {
            window.updatePreview(time);
        }
    },

    bindWheelEvents: function() {
        const timelineContainer = document.getElementById('timeline-container');
        if (timelineContainer) {
            timelineContainer.addEventListener('wheel', (e) => {
                if (!window.wavesurfer) return;
                const zoomSlider = document.getElementById('zoom-slider');
                
                if (e.ctrlKey) {
                    // Zoom: Ctrl + Wheel
                    e.preventDefault();
                    const delta = e.deltaY > 0 ? -20 : 20;
                    if (zoomSlider) {
                        const newZoom = Math.max(10, Math.min(1000, Number(zoomSlider.value) + delta));
                        zoomSlider.value = newZoom;
                        window.wavesurfer.zoom(newZoom);
                        // Trigger input event to let PlaybackControls handle the re-render
                        zoomSlider.dispatchEvent(new Event('input'));
                    } else {
                        window.wavesurfer.zoom(window.wavesurfer.params.minPxPerSec + delta);
                    }
                } else if (e.shiftKey) {
                    // Horizontal Scroll: Shift + Wheel
                    e.preventDefault();
                    const scrollAmount = e.deltaY;
                    const timelineScrollWrapper = document.getElementById('timeline-scroll-wrapper');
                    if (timelineScrollWrapper) {
                        timelineScrollWrapper.scrollLeft += scrollAmount;
                        this.syncTrackScroll();
                    }
                } else {
                    // Playhead Position: Normal Wheel
                    e.preventDefault();
                    const seekAmount = e.deltaY > 0 ? 0.5 : -0.5; // Small increment for fine control
                    const newTime = Math.max(0, Math.min(window.wavesurfer.getDuration(), window.wavesurfer.getCurrentTime() + seekAmount));
                    window.wavesurfer.setTime(newTime);
                    const mainVideo = document.getElementById('main-video');
                    if (window.isVideo && mainVideo) mainVideo.currentTime = newTime;
                }
            }, { passive: false });
        }
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.TimelineSyncManager.init();
});
