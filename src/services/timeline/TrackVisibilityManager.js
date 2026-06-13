window.TrackVisibilityManager = {
    initDOM: function() {
        this.saveTrackVisibility = this.saveTrackVisibility.bind(this);
        this.initTrackVisibility = this.initTrackVisibility.bind(this);
        
        this.bindEvents();
        this.initTrackVisibility();
    },

    saveTrackVisibility: function(key, isVisible) {
        localStorage.setItem(`timeline_visibility_${key}`, isVisible);
    },

    initTrackVisibility: function() {
        const tracks = {
            'subs': { toggleId: 'sub-timeline-toggle', containerId: 'subtitle-track-container', type: 'class' },
            'overlays': { toggleId: 'overlay-timeline-toggle', containerId: 'overlay-track-container', type: 'class' },
            'video': { toggleId: 'video-timeline-toggle', containerId: 'video-track-container', type: 'class' },
            'bg': { toggleId: 'bg-timeline-toggle', containerId: 'background-track-container', type: 'class' },
            'audio': { toggleId: 'audio-timeline-toggle', containerId: 'audio-track-container', type: 'display' }
        };

        Object.entries(tracks).forEach(([key, cfg]) => {
            const saved = localStorage.getItem(`timeline_visibility_${key}`);
            if (saved !== null) {
                const isVisible = saved === 'true';
                const toggle = document.getElementById(cfg.toggleId);
                const container = document.getElementById(cfg.containerId);
                
                if (toggle) toggle.checked = isVisible;
                if (container) {
                    if (cfg.type === 'class') {
                        if (isVisible) container.classList.remove('collapsed-track');
                        else container.classList.add('collapsed-track');
                    } else {
                        container.style.display = isVisible ? 'block' : 'none';
                    }
                }
            }
        });
    },

    bindEvents: function() {
        // Subtitle Timeline Visibility Toggle
        const subTimelineToggle = document.getElementById('sub-timeline-toggle');
        if (subTimelineToggle) {
            subTimelineToggle.addEventListener('change', (e) => {
                const subtitleContainer = document.getElementById('subtitle-track-container');
                if (subtitleContainer) {
                    if (e.target.checked) subtitleContainer.classList.remove('collapsed-track');
                    else subtitleContainer.classList.add('collapsed-track');
                    this.saveTrackVisibility('subs', e.target.checked);
                }
            });
        }

        // Overlay Timeline Visibility Toggle
        const overlayTimelineToggle = document.getElementById('overlay-timeline-toggle');
        if (overlayTimelineToggle) {
            overlayTimelineToggle.addEventListener('change', (e) => {
                const container = document.getElementById('overlay-track-container');
                if (container) {
                    if (e.target.checked) container.classList.remove('collapsed-track');
                    else container.classList.add('collapsed-track');
                    this.saveTrackVisibility('overlays', e.target.checked);
                }
            });
        }

        // Video Timeline Visibility Toggle
        const videoTimelineToggle = document.getElementById('video-timeline-toggle');
        if (videoTimelineToggle) {
            videoTimelineToggle.addEventListener('change', (e) => {
                const container = document.getElementById('video-track-container');
                if (container) {
                    if (e.target.checked) container.classList.remove('collapsed-track');
                    else container.classList.add('collapsed-track');
                    this.saveTrackVisibility('video', e.target.checked);
                }
            });
        }

        // Background Timeline Visibility Toggle
        const bgTimelineToggle = document.getElementById('bg-timeline-toggle');
        if (bgTimelineToggle) {
            bgTimelineToggle.addEventListener('change', (e) => {
                const container = document.getElementById('background-track-container');
                if (container) {
                    if (e.target.checked) container.classList.remove('collapsed-track');
                    else container.classList.add('collapsed-track');
                    this.saveTrackVisibility('bg', e.target.checked);
                }
            });
        }

        // Audio Timeline Visibility Toggle
        const audioTimelineToggle = document.getElementById('audio-timeline-toggle');
        if (audioTimelineToggle) {
            audioTimelineToggle.addEventListener('change', (e) => {
                const track = document.getElementById('audio-track-container');
                if (track) {
                    track.style.display = e.target.checked ? 'block' : 'none';
                    this.saveTrackVisibility('audio', e.target.checked);
                }
            });
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    if (window.TrackVisibilityManager) window.TrackVisibilityManager.initDOM();
});
