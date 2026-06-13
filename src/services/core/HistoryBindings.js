window.HistoryBindings = {
    init: function() {
        window.getCurrentStateSnapshot = this.getCurrentStateSnapshot;
        window.pushToHistory = this.pushToHistory;
        window.undoActions = this.undoActions;
        window.redoActions = this.redoActions;
        window.updateAfterHistoryChange = this.updateAfterHistoryChange;
        window.updateHistoryButtons = this.updateHistoryButtons;

        const undoBtn = document.getElementById('undo-btn');
        const redoBtn = document.getElementById('redo-btn');
        if (undoBtn) undoBtn.onclick = window.undoActions;
        if (redoBtn) redoBtn.onclick = window.redoActions;
    },

    getCurrentStateSnapshot: function() {
        if (typeof subtitles === 'undefined' || typeof backgrounds === 'undefined') return { subs: [], bgs: [] };
        const state = { subs: subtitles, bgs: backgrounds };
        if (typeof window.OverlayManager !== 'undefined') {
            state.ovs = JSON.parse(JSON.stringify(window.OverlayManager.overlays));
        }
        return state;
    },

    pushToHistory: function() {
        if (typeof window.HistoryManager === 'undefined' || typeof window.getCurrentStateSnapshot !== 'function') return;
        const pushed = window.HistoryManager.push(window.getCurrentStateSnapshot());
        if (pushed && typeof window.updateHistoryButtons === 'function') window.updateHistoryButtons();
    },

    undoActions: function() {
        if (typeof window.HistoryManager === 'undefined' || typeof window.getCurrentStateSnapshot !== 'function') return;
        const previousState = window.HistoryManager.undo(window.getCurrentStateSnapshot());
        if (previousState) {
            // Reassign the global state arrays in the shared lexical environment
            subtitles = previousState.subs;
            backgrounds = previousState.bgs;
            if (typeof window.OverlayManager !== 'undefined' && previousState.ovs) {
                window.OverlayManager.load(previousState.ovs);
            }
            if (typeof window.updateAfterHistoryChange === 'function') window.updateAfterHistoryChange();
        }
    },

    redoActions: function() {
        if (typeof window.HistoryManager === 'undefined' || typeof window.getCurrentStateSnapshot !== 'function') return;
        const nextState = window.HistoryManager.redo(window.getCurrentStateSnapshot());
        if (nextState) {
            // Reassign the global state arrays in the shared lexical environment
            subtitles = nextState.subs;
            backgrounds = nextState.bgs;
            if (typeof window.OverlayManager !== 'undefined' && nextState.ovs) {
                window.OverlayManager.load(nextState.ovs);
            }
            if (typeof window.updateAfterHistoryChange === 'function') window.updateAfterHistoryChange();
        }
    },

    updateAfterHistoryChange: function() {
        if (typeof wavesurfer === 'undefined') return;
        const time = wavesurfer.getCurrentTime();
        if (typeof updatePreview === 'function') updatePreview(time);
        if (typeof renderSubtitleList === 'function') renderSubtitleList();
        if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack();
        if (typeof renderBackgroundTrack === 'function') renderBackgroundTrack();
        if (typeof window.OverlayManager !== 'undefined') {
            window.OverlayManager.renderList();
            window.OverlayManager.renderTimeline();
            window.OverlayManager.renderCanvas(time);
        }
        if (typeof window.updateHistoryButtons === 'function') window.updateHistoryButtons();
        if (typeof ipcRenderer !== 'undefined') {
            if (typeof subtitles !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
            if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
        }
    },

    updateHistoryButtons: function() {
        if (typeof window.HistoryManager === 'undefined') return;
        const undoBtn = document.getElementById('undo-btn');
        const redoBtn = document.getElementById('redo-btn');
        if (undoBtn) undoBtn.disabled = !window.HistoryManager.canUndo();
        if (redoBtn) redoBtn.disabled = !window.HistoryManager.canRedo();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.HistoryBindings) window.HistoryBindings.init();
    }, 100);
});
