window.OverlayControlsManager = {
    init: function() {
        this.initOverlayControls = this.initOverlayControls.bind(this);
        this.syncDesignTabToOverlay = this.syncDesignTabToOverlay.bind(this);
        
        window.initOverlayControls = this.initOverlayControls;
        window.syncDesignTabToOverlay = this.syncDesignTabToOverlay;
    },

    initOverlayControls: function() {
        console.log('[Renderer] initOverlayControls() called');
        const importOverlayBtn = document.getElementById('import-overlay-btn');
        if (importOverlayBtn) {
            console.log('[Renderer] Wiring up import-overlay-btn');
            importOverlayBtn.onclick = async () => {
                console.log('[Renderer] import-overlay-btn clicked');
                try {
                    if (window.OverlayManager) {
                        await window.OverlayManager.importToLibrary();
                        console.log('[Renderer] OverlayManager.importToLibrary() completed');
                        const libBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-lib-panel"]');
                        if (libBtn) libBtn.click();
                    } else {
                        console.error('[Renderer] window.OverlayManager not found!');
                    }
                } catch (err) {
                    console.error('[Renderer] Error during overlay import:', err);
                }
            };
        }

        const addSelectedBtn = document.getElementById('add-selected-overlay-btn');
        if (addSelectedBtn) {
            addSelectedBtn.onclick = () => {
                if (window.OverlayManager) window.OverlayManager.addSelectedToTimeline();
            };
        }
        
        if (window.OverlayManager) {
            // Link selection events
            window.OverlayManager.onSelect = (ov) => {
                if (!ov) return;

                // Auto-switch to Overlay Timeline sub-tab to show properties
                const timelineSubTabBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-timeline-panel"]');
                if (timelineSubTabBtn && !timelineSubTabBtn.classList.contains('active')) {
                    timelineSubTabBtn.click();
                }

                // Deselect subtitles to avoid confusion
                if (typeof window.selectedSubtitleIds !== 'undefined') {
                    window.selectedSubtitleIds = [];
                }
                if (window.renderSubtitleList) window.renderSubtitleList();
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                
                // Initial Sync
                this.syncDesignTabToOverlay(ov);
            };

            window.OverlayManager.onDrag = (ov) => {
                if (ov) this.syncDesignTabToOverlay(ov);
            };

            window.OverlayManager.onChange = (ov) => {
                if (ov && window.OverlayManager.selectedId === ov.id) {
                    this.syncDesignTabToOverlay(ov);
                }
            };

            window.OverlayManager.onDeselect = () => {
                if (window.renderSubtitleList) window.renderSubtitleList();
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
            };
        }
    },

    syncDesignTabToOverlay: function(ov) {
        if (!ov) return;
        
        // 💎 Use LIVE state (interpolated + staged)
        const state = (window.OverlayManager && window.OverlayManager.getLiveProps) 
            ? window.OverlayManager.getLiveProps(ov.id) 
            : ov;

        const isFocused = (el) => document.activeElement === el;

        const subScaleSlider = document.getElementById('sub-scale-slider');
        const subScaleInput = document.getElementById('sub-scale-input');
        const subRotationSlider = document.getElementById('sub-rotation-slider');
        const subRotationInput = document.getElementById('sub-rotation');
        const subPosXSlider = document.getElementById('sub-pos-x-slider');
        const subPosXInput = document.getElementById('sub-pos-x');
        const subPosYSlider = document.getElementById('sub-pos-y-slider');
        const subPosYInput = document.getElementById('sub-pos-y');

        if (subScaleSlider && !isFocused(subScaleSlider)) subScaleSlider.value = state.scale;
        if (subScaleInput && !isFocused(subScaleInput)) subScaleInput.value = state.scale;

        if (subRotationSlider && !isFocused(subRotationSlider)) subRotationSlider.value = state.rotation || 0;
        if (subRotationInput && !isFocused(subRotationInput)) subRotationInput.value = state.rotation || 0;

        if (subPosXSlider && !isFocused(subPosXSlider)) subPosXSlider.value = state.x;
        if (subPosXInput && !isFocused(subPosXInput)) subPosXInput.value = state.x.toFixed(1);

        if (subPosYSlider && !isFocused(subPosYSlider)) subPosYSlider.value = state.y;
        if (subPosYInput && !isFocused(subPosYInput)) subPosYInput.value = state.y.toFixed(1);
    }
};

window.OverlayControlsManager.init();
