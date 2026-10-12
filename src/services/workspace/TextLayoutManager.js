window.TextLayoutManager = {
    init: function() {
        const layoutGrid = document.getElementById('text-layout-grid');
        if (!layoutGrid) return;

        layoutGrid.addEventListener('click', (e) => {
            const btn = e.target.closest('.layout-btn');
            if (!btn) return;

            const layout = btn.dataset.layout;
            if (!layout) return;

            this.applyLayout(layout);
            
            // Visual feedback
            layoutGrid.querySelectorAll('.layout-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            setTimeout(() => btn.classList.remove('active'), 200);
        });
    },

    applyLayout: function(layoutType) {
        if (!window.subtitles || typeof window.selectedSubtitleIds === 'undefined') return;
        
        let targetSubIds = window.selectedSubtitleIds;
        if (targetSubIds.length === 0) {
            // Apply to active sub if none selected
            const time = typeof window.wavesurfer !== 'undefined' ? window.wavesurfer.getCurrentTime() : 0;
            const activeHead = window.getActivePrimarySub && window.getActivePrimarySub(time);
            if (activeHead) targetSubIds = [activeHead.id];
        }

        if (targetSubIds.length === 0) return;

        let x = 50, y = 50, textAlign = 'center';

        switch (layoutType) {
            case 'top-left':     x = 10; y = 10; textAlign = 'left'; break;
            case 'top-center':   x = 50; y = 10; textAlign = 'center'; break;
            case 'top-right':    x = 90; y = 10; textAlign = 'right'; break;
            case 'mid-left':     x = 10; y = 50; textAlign = 'left'; break;
            case 'mid-center':   x = 50; y = 50; textAlign = 'center'; break;
            case 'mid-right':    x = 90; y = 50; textAlign = 'right'; break;
            case 'bot-left':     x = 10; y = 90; textAlign = 'left'; break;
            case 'bot-center':   x = 50; y = 90; textAlign = 'center'; break;
            case 'bot-right':    x = 90; y = 90; textAlign = 'right'; break;
            case 'lower-third':  x = 50; y = 80; textAlign = 'center'; break;
            case 'upper-third':  x = 50; y = 20; textAlign = 'center'; break;
        }

        let applied = false;
        window.subtitles.forEach(sub => {
            if (targetSubIds.includes(sub.id)) {
                sub.x = x;
                sub.y = y;
                sub.textAlign = textAlign;
                applied = true;
            }
        });

        if (applied) {
            if (window.updatePropertiesSidebar) window.updatePropertiesSidebar();
            if (window.syncJassub) window.syncJassub();
            const time = typeof window.wavesurfer !== 'undefined' ? window.wavesurfer.getCurrentTime() : 0;
            if (window.updatePreview) window.updatePreview(time);
            if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { if (window.TextLayoutManager) window.TextLayoutManager.init(); }, 200);
});
