window.OverlayManager = {
    overlays: [],
    selectedId: null,
    onUpdate: null,
    onSelect: null,
    onDrag: null,
    onChange: null,
    onDeselect: null,
    library: [],
    currentTime: 0,
    ui: {},
    _selectedListenersId: null,
    selectedLibId: null,
    stagedProps: {},

    init: function() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.autoMapLocalAssets());
        } else {
            if (this.autoMapLocalAssets) this.autoMapLocalAssets();
        }
    },

    deselect: function() {
        if (this.selectedId) {
            delete this.stagedProps[this.selectedId];
        }
        this.selectedId = null;
        if (this.renderList) this.renderList();
        if (this.renderTimeline) this.renderTimeline();
        if (this.renderCanvas) this.renderCanvas(this.currentTime);
        if (this._hideProps) this._hideProps();
        if (this.onDeselect) this.onDeselect();
        this._save();
    },

    hasCollision: function(id, track, start, end) {
        return this.overlays.some(ov => {
            if (ov.id === id) return false;
            if ((ov.track || 0) !== track) return false;
            return start < ov.end && end > ov.start;
        });
    },

    removeOverlay: function(id) {
        this.overlays = this.overlays.filter(ov => ov.id !== id);
        if (this.selectedId === id) {
            this.selectedId = null;
            if (this._hideProps) this._hideProps();
        }
        if (this.renderList) this.renderList();
        if (this.renderTimeline) this.renderTimeline();
        if (this.renderCanvas) this.renderCanvas(this.currentTime);
        if (this.onUpdate) this.onUpdate(this.overlays);
        this._save();
    },

    updateOverlay: function(id, props) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            const duration = ov.end - ov.start;
            let timeOffset = this.currentTime - ov.start;
            
            if (timeOffset < 0.02) timeOffset = 0;
            if (Math.abs(timeOffset - duration) < 0.02) timeOffset = duration;

            if (timeOffset === 0) {
                Object.assign(ov, props);
                this._save();
            } else {
                if (!this.stagedProps[id]) this.stagedProps[id] = {};
                Object.assign(this.stagedProps[id], props);
            }

            if (this.renderTimeline) this.renderTimeline();
            if (this.renderCanvas) this.renderCanvas(this.currentTime);
            if (this._showProps) this._showProps(ov);
            if (this.onUpdate) this.onUpdate(this.overlays);
            if (this.onChange) this.onChange(ov);
        }
    },

    commitStaging: function(id) {
        if (!id || !this.stagedProps[id]) return;
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            Object.assign(ov, this.stagedProps[id]);
            delete this.stagedProps[id];
            this._save();
        }
    },

    clearStaging: function(id) {
        if (id) {
            delete this.stagedProps[id];
        } else {
            this.stagedProps = {};
        }
    },

    load: function(overlays) {
        if (!overlays || !Array.isArray(overlays)) return;
        this.overlays = overlays.filter(ov => ov && typeof ov === 'object' && ov.id);
        if (this.renderList) this.renderList();
        if (this.renderTimeline) this.renderTimeline();
        if (this.renderCanvas) this.renderCanvas(this.currentTime);
    },

    addKeyframeAtCurrentTime: function(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            const duration = ov.end - ov.start;
            let timeOffset = this.currentTime - ov.start;
            
            if (timeOffset < 0.02) timeOffset = 0;
            if (Math.abs(timeOffset - duration) < 0.02) timeOffset = duration;
            if (timeOffset < -0.05 || timeOffset > (duration + 0.05)) return;

            if (!ov.keyframes) ov.keyframes = [];
            
            const currentState = window.KeyframeEngine ? window.KeyframeEngine.getInterpolatedState(ov, this.currentTime) : ov;
            const finalState = { ...currentState, ...(this.stagedProps[id] || {}) };
            
            let kf = ov.keyframes.find(k => Math.abs(k.timeOffset - timeOffset) < 0.05);
            if (kf) {
                Object.assign(kf, finalState);
                kf.timeOffset = timeOffset; 
            } else {
                ov.keyframes.push({ ...finalState, timeOffset: timeOffset });
                ov.keyframes.sort((a,b) => a.timeOffset - b.timeOffset);
            }

            delete this.stagedProps[id];
            if (this.renderTimeline) this.renderTimeline();
            if (this.renderCanvas) this.renderCanvas(this.currentTime);
            this._save();
        }
    },

    getLiveProps: function(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (!ov) return null;
        const baseState = window.KeyframeEngine ? window.KeyframeEngine.getInterpolatedState(ov, this.currentTime) : ov;
        return { ...baseState, ...(this.stagedProps[id] || {}) };
    },

    clearKeyframes: function(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            ov.keyframes = [];
            if (this.renderTimeline) this.renderTimeline();
            if (this.renderCanvas) this.renderCanvas(this.currentTime);
            this._save();
        }
    },

    removeKeyframe: function(id, timeOffset) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov && ov.keyframes) {
            ov.keyframes = ov.keyframes.filter(k => Math.abs(k.timeOffset - timeOffset) > 0.05);
            if (this.renderTimeline) this.renderTimeline();
            if (this.renderCanvas) this.renderCanvas(this.currentTime);
            this._save();
        }
    },

    _save: function() {
        if (window.ipcRenderer) {
            const sanitized = this.overlays.filter(ov => ov && typeof ov === 'object' && ov.id);
            window.ipcRenderer.invoke('save-mg-overlays', sanitized);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    if (window.OverlayManager && typeof window.OverlayManager.init === 'function') {
        window.OverlayManager.init();
    }
});
