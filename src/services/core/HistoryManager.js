window.HistoryManager = {
    undoStack: [],
    redoStack: [],
    MAX_HISTORY: 50,

    push: function(stateSnapshot) {
        const current = JSON.stringify(stateSnapshot);
        if (this.undoStack.length > 0 && this.undoStack[this.undoStack.length - 1] === current) return false;
        
        this.undoStack.push(current);
        if (this.undoStack.length > this.MAX_HISTORY) this.undoStack.shift();
        this.redoStack = []; 
        return true;
    },

    undo: function(currentStateSnapshot) {
        if (this.undoStack.length === 0) return null;
        this.redoStack.push(JSON.stringify(currentStateSnapshot));
        return JSON.parse(this.undoStack.pop());
    },

    redo: function(currentStateSnapshot) {
        if (this.redoStack.length === 0) return null;
        this.undoStack.push(JSON.stringify(currentStateSnapshot));
        return JSON.parse(this.redoStack.pop());
    },

    canUndo: function() { return this.undoStack.length > 0; },
    canRedo: function() { return this.redoStack.length > 0; },
    clear: function() { this.undoStack = []; this.redoStack = []; }
};
