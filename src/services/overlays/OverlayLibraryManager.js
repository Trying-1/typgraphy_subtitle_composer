if (!window.OverlayManager) window.OverlayManager = {};

Object.assign(window.OverlayManager, {
    async importToLibrary() {
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (!ipc) return;
        const filePaths = await ipc.invoke('open-bg-image', true);
        
        if (!filePaths || filePaths.length === 0) return;
        
        const paths = Array.isArray(filePaths) ? filePaths : [filePaths];

        paths.forEach(filePath => {
            const id = 'lib_' + Date.now() + Math.random().toString(36).substr(2, 5);
            const name = filePath.split(/[\\/]/).pop();
            
            this.library.push({
                id,
                path: filePath,
                name: name
            });
        });

        if (this.renderLibrary) this.renderLibrary();
    },

    instantiateFromLibrary(libId) {
        const template = this.library.find(l => l.id === libId);
        if (!template) return;

        const id = 'ov_' + Date.now();
        const start = this.currentTime;
        const end = this.currentTime + 1.0;

        let targetTrack = 0;
        while (this.hasCollision(id, targetTrack, start, end)) {
            targetTrack++;
        }

        const newOverlay = {
            id,
            path: template.path,
            name: template.name,
            x: 50, y: 50,
            scale: 100, opacity: 100, rotation: 0,
            start, end, track: targetTrack, keyframes: []
        };

        this.overlays.push(newOverlay);
        this.selectedId = id;
        
        if (this.renderList) this.renderList();
        if (this.renderTimeline) this.renderTimeline();
        if (this.renderCanvas) this.renderCanvas(this.currentTime);
        if (this._showProps) this._showProps(newOverlay);
        
        if (this.onSelect) this.onSelect(newOverlay);
        if (this.onUpdate) this.onUpdate(this.overlays);
        this._save();
    },

    removeFromLibrary(libId) {
        this.library = this.library.filter(l => l.id !== libId);
        if (this.renderLibrary) this.renderLibrary();
    },

    async autoMapLocalAssets() {
        try {
            if (!window.ipcRenderer) return;
            const files = await window.ipcRenderer.invoke('scan-overlays');
            this.library = files.map(f => ({
                id: f.name,
                name: f.name,
                path: f.path
            }));
            if (this.renderLibrary) this.renderLibrary();
        } catch (e) {
            console.error('Auto-map failed', e);
        }
    },

    renderLibrary() {
        const libraryContainer = document.getElementById('overlay-library');
        if (!libraryContainer) return;

        const addBtn = document.getElementById('add-selected-overlay-btn');
        if (addBtn) addBtn.style.display = this.selectedLibId ? 'block' : 'none';

        if (this.library.length === 0) {
            libraryContainer.innerHTML = `<div class="help-text-mini" style="text-align:center; padding: 15px; opacity:0.5;">No assets imported.</div>`;
            return;
        }

        libraryContainer.innerHTML = '';
        this.library.forEach(asset => {
            const isSelected = this.selectedLibId === asset.id;
            const tile = document.createElement('div');
            tile.className = `ov-lib-tile ${isSelected ? 'selected' : ''}`;
            tile.title = asset.name;
            
            tile.innerHTML = `<img src="${asset.path}" class="ov-lib-tile-img">`;

            tile.onclick = (e) => {
                e.stopPropagation();
                this.selectedLibId = isSelected ? null : asset.id;
                this.renderLibrary();
            };

            tile.ondblclick = (e) => {
                e.stopPropagation();
                this.selectedLibId = asset.id;
                this.addSelectedToTimeline();
            };

            libraryContainer.appendChild(tile);
        });
    },

    addSelectedToTimeline() {
        if (!this.selectedLibId) return;
        this.instantiateFromLibrary(this.selectedLibId);
    }
});
