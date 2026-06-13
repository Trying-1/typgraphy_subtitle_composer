window.TimelineMath = {
    init: function() {
        window.hasCollision = this.hasCollision.bind(this);
        window.getProjectDuration = this.getProjectDuration.bind(this);
        window.getTimelineWidth = this.getTimelineWidth.bind(this);
    },

    hasCollision: function(subId, track, start, end, excludeIds = []) {
        if (!window.subtitles) return false;
        return window.subtitles.some(s => 
            s.id !== subId && 
            !excludeIds.includes(s.id) &&
            (s.track ?? 0) === track && 
            !(end <= s.start || start >= s.end)
        );
    },

    getProjectDuration: function() {
        const wsDur = (window.wavesurfer && typeof window.wavesurfer.getDuration === 'function') ? window.wavesurfer.getDuration() : 0;
        const vidDur = (window.mainVideo && !isNaN(window.mainVideo.duration)) ? window.mainVideo.duration : 0;
        const lastSub = (window.subtitles && window.subtitles.length > 0) ? Math.max(...window.subtitles.map(s => s.end)) : 0;
        const lastBG = (window.backgrounds && window.backgrounds.length > 0) ? Math.max(...window.backgrounds.map(b => b.end)) : 0;
        const lastOverlay = (window.OverlayManager && window.OverlayManager.overlays.length > 0) 
            ? Math.max(...window.OverlayManager.overlays.map(o => o.end)) 
            : 0;
        const lastAudio = (window.AudioTimelineManager && window.AudioTimelineManager.segments.length > 0)
            ? Math.max(...window.AudioTimelineManager.segments.map(s => s.end))
            : 0;
        
        // Default to at least 10 seconds to keep the timeline usable
        return Math.max(wsDur, vidDur, lastSub, lastBG, lastOverlay, lastAudio, 10);
    },

    getTimelineWidth: function() {
        const duration = this.getProjectDuration();
        const zoomSlider = document.getElementById('zoom-slider');
        const minPxPerSec = Number(zoomSlider ? zoomSlider.value : 50);
        
        const calculatedWidth = duration * minPxPerSec;
        const timelineContainer = document.getElementById('timeline-container');
        const containerWidth = timelineContainer?.offsetWidth || 0;
        
        return Math.max(containerWidth, calculatedWidth);
    }
};

window.TimelineMath.init();
