window.ShortcutManager = {
    bindings: [],

    init: function() {
        window.addEventListener('keydown', (e) => {
            if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
            
            for (let binding of this.bindings) {
                if (binding.type !== 'keydown') continue;
                if (this._matches(binding, e)) {
                    if (binding.preventDefault !== false) e.preventDefault();
                    binding.callback(e);
                    if (binding.stop !== false) return; // By default, stop checking other bindings if matched
                }
            }
        });

        window.addEventListener('keyup', (e) => {
            if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
            
            for (let binding of this.bindings) {
                if (binding.type !== 'keyup') continue;
                if (this._matches(binding, e)) {
                    if (binding.preventDefault !== false) e.preventDefault();
                    binding.callback(e);
                    if (binding.stop !== false) return;
                }
            }
        });
    },

    _matches: function(binding, e) {
        if (typeof binding.key === 'function') {
            if (!binding.key(e.key)) return false;
        } else if (binding.key) {
            // Handle spacebar specifically or just lowercase
            if (e.key.toLowerCase() !== binding.key.toLowerCase()) return false;
        }
        
        if (binding.ctrl !== undefined && !!e.ctrlKey !== !!binding.ctrl) return false;
        if (binding.shift !== undefined && !!e.shiftKey !== !!binding.shift) return false;
        if (binding.alt !== undefined && !!e.altKey !== !!binding.alt) return false;
        return true;
    },

    onKeyDown: function(options, callback) {
        this.bindings.push({ type: 'keydown', ...options, callback });
    },

    onKeyUp: function(options, callback) {
        this.bindings.push({ type: 'keyup', ...options, callback });
    }
};
