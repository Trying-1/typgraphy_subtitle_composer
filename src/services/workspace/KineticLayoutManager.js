window.KineticLayoutManager = {
    init: function() {
        const container = document.getElementById('kinetic-layouts-grid');
        if (!container) return;

        container.addEventListener('click', (e) => {
            const btn = e.target.closest('.layout-btn');
            if (!btn) return;

            const layout = btn.dataset.layout;
            if (!layout) return;

            this.applyKineticLayout(layout);
        });
    },

    applyKineticLayout: function(layoutType) {
        if (!window.subtitles || typeof window.selectedSubtitleIds === 'undefined') return;
        
        let targetSubIds = window.selectedSubtitleIds;
        if (targetSubIds.length === 0) {
            if (window.showToast) window.showToast('Please select text segments to layout', 'info');
            return;
        }

        let targetSubs = window.subtitles.filter(s => targetSubIds.includes(s.id));
        targetSubs.sort((a, b) => {
            if (a.track !== b.track) return (b.track || 0) - (a.track || 0);
            return a.start - b.start;
        });

        if (window.pushToHistory) window.pushToHistory();

        const count = targetSubs.length;
        if (count === 0) return;

        if (!window.KineticLayouts || !window.KineticLayouts[layoutType]) {
            console.error(`Layout strategy '${layoutType}' not found!`);
            return;
        }

        const bounds = targetSubs.map(sub => window.KineticLayouts.estimateBounds(sub, 0.5, 0.5));
        
        const positions = window.KineticLayouts[layoutType](count, bounds);

        targetSubs.forEach((sub, i) => {
            if (positions[i]) {
                this._applyTransforms(sub, positions[i]);
            }
        });

        if (window.updatePropertiesSidebar) window.updatePropertiesSidebar();
        if (window.syncJassub) window.syncJassub();
        const time = typeof window.wavesurfer !== 'undefined' ? window.wavesurfer.getCurrentTime() : 0;
        if (window.updatePreview) window.updatePreview(time);
        if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
        if (window.showToast) window.showToast(`Applied ${layoutType} layout 🎨`);
    },

    _applyTransforms: function(sub, params) {
        if (params.x !== undefined) sub.x = params.x;
        if (params.y !== undefined) sub.y = params.y;
        if (params.scale !== undefined) sub.scale = params.scale;
        if (params.textAlign !== undefined) sub.textAlign = params.textAlign;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { if (window.KineticLayoutManager) window.KineticLayoutManager.init(); }, 200);
});
