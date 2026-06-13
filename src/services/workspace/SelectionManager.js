window.SelectionManager = {
    init: function() {
        window.getActivePrimarySub = this.getActivePrimarySub.bind(this);
        window.syncTimelineHighlights = this.syncTimelineHighlights.bind(this);
        window.getSidebarTargetSub = this.getSidebarTargetSub.bind(this);
        window.onSelectionChanged = this.onSelectionChanged.bind(this);
        window.deselectAll = this.deselectAll.bind(this);
    },

    getActivePrimarySub: function(time) {
        if (typeof window.subtitles === 'undefined' || !window.subtitles) return null;
        const allActiveSubs = window.subtitles.filter(s => time >= s.start && time <= s.end);
        if (allActiveSubs.length === 0) return null;
        
        if (typeof window.selectedSubtitleIds !== 'undefined' && window.selectedSubtitleIds) {
            const selectedActive = allActiveSubs.find(s => window.selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));
            if (selectedActive) return selectedActive;
        }
        
        return allActiveSubs[0];
    },

    syncTimelineHighlights: function() {
        if (typeof window.wavesurfer === 'undefined' || !window.wavesurfer) return;
        const time = typeof window.wavesurfer.getCurrentTime === 'function' ? window.wavesurfer.getCurrentTime() : 0;
        const activeSub = this.getActivePrimarySub(time);
        
        const selectedStrings = (typeof window.selectedSubtitleIds !== 'undefined' && window.selectedSubtitleIds ? window.selectedSubtitleIds : []).map(sid => String(sid).trim());
        const selectedBGString = (typeof window.selectedBackgroundId !== 'undefined' && window.selectedBackgroundId) ? String(window.selectedBackgroundId).trim() : null;
        const isVideoSel = typeof window.isVideoSelected !== 'undefined' && window.isVideoSelected;

        document.querySelectorAll('.track-block').forEach(block => {
            const id = block.dataset.id;
            if (!id) return;

            const id_str = String(id).trim();
            const isSubSelected = selectedStrings.includes(id_str);
            const isBGSelected = selectedBGString === id_str;
            const isVideoSelectedClass = isVideoSel && block.classList.contains('video-block');
            
            const isSelected = isSubSelected || isBGSelected || isVideoSelectedClass;
            const isActive = activeSub && String(activeSub.id).trim() === id_str;
            
            if (isSelected) block.classList.add('selected');
            else block.classList.remove('selected');
            
            if (isActive) block.classList.add('active');
            else block.classList.remove('active');
        });
    },

    getSidebarTargetSub: function(time) {
        if (typeof window.selectedSubtitleIds !== 'undefined' && window.selectedSubtitleIds && window.selectedSubtitleIds.length > 0) {
            const firstId = String(window.selectedSubtitleIds[0]);
            if (typeof window.subtitles !== 'undefined') {
                return window.subtitles.find(s => String(s.id) === firstId);
            }
        }
        return this.getActivePrimarySub(time);
    },

    onSelectionChanged: function() {
        if (typeof window.selectedSubtitleIds === 'undefined') return;
        console.log(`[Selection] onSelectionChanged | Selection Count: ${window.selectedSubtitleIds.length} | First ID: ${window.selectedSubtitleIds[0]}`);
        
        if (typeof window.renderSubtitleTrack === 'function') window.renderSubtitleTrack();
        if (typeof window.renderSubtitleList === 'function') window.renderSubtitleList();
        
        if (typeof window.wavesurfer === 'undefined' || !window.wavesurfer) return;
        const time = window.wavesurfer.getCurrentTime();
        const activeSub = this.getSidebarTargetSub(time);
        
        if (activeSub && window.selectedSubtitleIds.length > 0) {
            if (typeof window.centerTimelineOnSub === 'function') {
                window.centerTimelineOnSub(activeSub);
            }
        }
        
        this.syncTimelineHighlights();
        
        if (typeof window.updatePreview === 'function') {
            window.updatePreview(time);
        }
        
        if (!activeSub) return;

        if (window.FontPicker && window.FontPicker.overlay) {
            const defaultFont = typeof window.projectDefaultFont !== 'undefined' ? window.projectDefaultFont : 'Arial';
            window.FontPicker.refresh(activeSub.fontOverride || defaultFont, activeSub.text);
        }
        if (window.QuickColorPicker && window.QuickColorPicker.overlay) {
            window.QuickColorPicker.refresh(activeSub.color || '#ffffffff');
        }
    },

    deselectAll: function() {
        console.log('[Selection] deselectAll() called');
        window.selectedSubtitleIds = [];
        window.selectedBackgroundId = null;
        window.isVideoSelected = false;
        
        if (window.OverlayManager) window.OverlayManager.deselect();
        
        if (typeof window.renderVideoTrack === 'function') window.renderVideoTrack();
        if (typeof window.renderSubtitleTrack === 'function') window.renderSubtitleTrack();
        if (window.OverlayManager && typeof window.OverlayManager.renderTimeline === 'function') window.OverlayManager.renderTimeline();
        
        this.syncTimelineHighlights();
    }
};

window.SelectionManager.init();
