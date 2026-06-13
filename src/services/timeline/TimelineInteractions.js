window.TimelineInteractions = {
    seekTimelineToEvent: function(e, trackElement) {
        const rect = trackElement.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const duration = window.wavesurfer.getDuration();
        const time = (x / rect.width) * duration;
        const safeTime = Math.max(0, Math.min(duration, time));
        
        window.wavesurfer.setTime(safeTime);
        if (window.isVideo && window.mainVideo) window.mainVideo.currentTime = safeTime;
        return safeTime;
    }
};

window.seekTimelineToEvent = window.TimelineInteractions.seekTimelineToEvent.bind(window.TimelineInteractions);
