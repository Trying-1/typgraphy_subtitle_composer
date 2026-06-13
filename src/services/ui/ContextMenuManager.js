window.ContextMenuManager = {
    init: function() {
        // Expose global functions needed by renderer.js and ShortcutManager
        window.resetSelectedSegmentsTiming = this.resetSelectedSegmentsTiming;
        window.showTrackContextMenu = this.showTrackContextMenu;
    },

    resetSelectedSegmentsTiming: function(explicitSub = null) {
        if (typeof selectedSubtitleIds === 'undefined' || typeof subtitles === 'undefined') return;
        
        const targetSubs = (explicitSub && !selectedSubtitleIds.includes(explicitSub.id))
            ? [explicitSub]
            : subtitles.filter(s => selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));

        if (targetSubs.length === 0) {
            if (typeof showToast === 'function') showToast('Select a segment to reset timing.');
            return;
        }
        
        if (typeof pushToHistory === 'function') pushToHistory();
        
        targetSubs.forEach(s => {
            if (s.originalStart !== undefined) s.start = s.originalStart;
            if (s.originalEnd !== undefined) s.end = s.originalEnd;
            if (s.originalTrack !== undefined) {
                let finalTrack = s.originalTrack;
                while (typeof hasCollision === 'function' && hasCollision(s.id, finalTrack, s.start, s.end)) {
                    finalTrack++;
                }
                s.track = finalTrack;
            }
        });
        
        if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack();
        if (typeof renderSubtitleList === 'function') renderSubtitleList();
        if (typeof updatePreview === 'function' && typeof wavesurfer !== 'undefined') updatePreview(wavesurfer.getCurrentTime());
        if (typeof syncJassub === 'function') syncJassub();
        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
        if (typeof showToast === 'function') showToast(`Reset ${targetSubs.length} segment(s) to original timing`);
    },

    showTrackContextMenu: function(x, y, sub, totalTracks) {
        // Remove any existing context menu
        const existingMenu = document.getElementById('track-context-menu');
        if (existingMenu) existingMenu.remove();

        const menu = document.createElement('div');
        menu.id = 'track-context-menu';
        menu.className = 'track-context-menu';
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;

        // "Move to Track" submenu
        for (let t = 0; t < Math.max(totalTracks, 1) + 1; t++) {
            const item = document.createElement('div');
            item.className = 'context-menu-item';
            if ((sub.track ?? 0) === t) item.classList.add('active');
            item.textContent = `Track ${t + 1}`;
            item.addEventListener('click', () => {
                if (typeof selectedSubtitleIds === 'undefined' || typeof subtitles === 'undefined') return;
                
                const targetSubs = selectedSubtitleIds.includes(sub.id)
                    ? subtitles.filter(s => selectedSubtitleIds.includes(s.id))
                    : [sub];
                
                targetSubs.forEach(s => {
                    let finalTrack = t;
                    while (typeof hasCollision === 'function' && hasCollision(s.id, finalTrack, s.start, s.end)) {
                        finalTrack++;
                    }
                    s.track = finalTrack;
                });
                
                menu.remove();
                if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack();
                if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                if (typeof showToast === 'function') showToast(`Moved to Track ${t + 1}${targetSubs[0].track !== t ? ' (Offset to avoid collision)' : ''}`);
            });
            menu.appendChild(item);
        }

        // Reset Timing / Track option
        const resetItem = document.createElement('div');
        resetItem.className = 'context-menu-item';
        resetItem.style.borderTop = '1px dashed rgba(255, 255, 255, 0.2)';
        resetItem.style.marginTop = '4px';
        resetItem.textContent = 'Reset Original Timing (U)';
        resetItem.addEventListener('click', () => {
            if (typeof window.resetSelectedSegmentsTiming === 'function') {
                window.resetSelectedSegmentsTiming(sub);
            }
            menu.remove();
        });
        menu.appendChild(resetItem);

        document.body.appendChild(menu);

        // Close on outside click
        const closeMenu = (e) => {
            if (!menu.contains(e.target)) {
                menu.remove();
                document.removeEventListener('mousedown', closeMenu);
            }
        };
        setTimeout(() => document.addEventListener('mousedown', closeMenu), 10);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    if (window.ContextMenuManager) window.ContextMenuManager.init();
});
