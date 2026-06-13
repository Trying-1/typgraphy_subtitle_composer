window.PlaybackSyncEngine = {
    updatePreview: function(time, skipVideoSync = false) {
        if (window.isVideo || (window.videoSegments && window.videoSegments.length > 0)) {
            if (window.VideoPlaybackManager) window.VideoPlaybackManager.syncMultiSegmentVideo(time, false, skipVideoSync);
        }
        
        if (window.OverlayManager) {
            window.OverlayManager.currentTime = time;
            window.OverlayManager.renderCanvas(time);
        }
        if (window.AudioVisualizer) {
            window.AudioVisualizer.tick(time, window.getPeakAt);
        }

        if (window.DOMSubtitleRenderer) {
            window.DOMSubtitleRenderer.render(time);
        }

        const activeSub = window.getSidebarTargetSub ? window.getSidebarTargetSub(time) : null;
        if (window.PlaybackSidebarSync) {
            window.PlaybackSidebarSync.sync(time, activeSub);
        }

        if (window.VideoPlaybackManager) {
            window.VideoPlaybackManager.syncBackgrounds(time);
            window.VideoPlaybackManager.syncStatus(time);
        }

        const mainVideo = window.mainVideo;
        if (window.isVideo && mainVideo && mainVideo.readyState >= 2) {
            mainVideo.currentTime = time;
        }
    
        if (window.syncTimelineHighlights) window.syncTimelineHighlights();

        if (window.jassubActive && window.jassubInstance && window.jassubInstance.renderer) {
            window.jassubInstance.renderer._draw(time, true);
        }
    }
};

window.updatePreview = window.PlaybackSyncEngine.updatePreview.bind(window.PlaybackSyncEngine);

