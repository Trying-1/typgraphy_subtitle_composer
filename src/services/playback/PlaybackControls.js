window.PlaybackControls = {
    init: function() {
        this.bindPlayPause();
        this.bindZoomSlider();
        this.bindAspectRatio();
    },

    bindPlayPause: function() {
        const playPauseBtn = document.getElementById('play-pause-btn');
        if (playPauseBtn) {
            playPauseBtn.addEventListener('click', () => {
                if (window.wavesurfer) window.wavesurfer.playPause();
            });
        }
    },

    bindZoomSlider: function() {
        const zoomSlider = document.getElementById('zoom-slider');
        if (zoomSlider) {
            zoomSlider.addEventListener('input', (e) => {
                if (!window.getProjectDuration || !window.getTimelineWidth || !window.wavesurfer) return;

                const duration = window.getProjectDuration();
                const width = window.getTimelineWidth();
                
                // Calculate the EFFECTIVE pixels per second that the visual ruler is using
                // This handles the "Math.max(containerWidth, ...)" case correctly
                const effectivePxPerSec = width / duration;
                
                window.wavesurfer.zoom(effectivePxPerSec);
                
                // Explicitly update all width-dependent components
                if (window.renderTimelineRuler) window.renderTimelineRuler();
                if (window.renderVideoTrack) window.renderVideoTrack();
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                if (window.OverlayManager) window.OverlayManager.renderTimeline();
                if (window.AudioTimelineManager) window.AudioTimelineManager.renderTimeline();
                if (window.syncTrackScroll) window.syncTrackScroll();
            });
        }
    },

    bindAspectRatio: function() {
        const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
        if (aspectRatioSelector) {
            aspectRatioSelector.addEventListener('change', () => {
                const value = aspectRatioSelector.value;
                if (window.updateCanvasSize) window.updateCanvasSize();
                if (window.AudioVisualizer) window.AudioVisualizer.refresh();
                if (window.ipcRenderer) {
                    window.ipcRenderer.invoke('save-aspect-ratio', value);
                }
            });
        }
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.PlaybackControls.init();
});
