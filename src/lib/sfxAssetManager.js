class SfxAssetManager {
    constructor() {
        this.sfxAssets = [];
        this.selectedPath = null;
        this.playingPath = null;
        this.audioPlayer = new Audio();
        
        this.audioPlayer.onended = () => {
            this.playingPath = null;
            this.renderLibrary();
        };
    }

    init() {
        console.log('[SfxAssetManager] Initialization');
    }

    async importAudio() {
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (!ipc) {
            console.error('[SfxAssetManager] ipcRenderer not found!');
            return;
        }
        const filePaths = await ipc.invoke('open-multiple-audio');
        console.log('[SfxAssetManager] Imported paths:', filePaths);
        if (filePaths && filePaths.length > 0) {
            filePaths.forEach(path => {
                if (!this.sfxAssets.includes(path)) {
                    this.sfxAssets.push(path);
                }
            });
            this.renderLibrary();
            this.save();
        }
    }

    load(assets) {
        if (Array.isArray(assets)) {
            this.sfxAssets = assets;
            this.renderLibrary();
        }
    }

    save() {
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (ipc) {
            ipc.invoke('save-sfx-assets', this.sfxAssets);
        }
    }

    togglePlay(path) {
        if (this.playingPath === path) {
            // Stop
            this.audioPlayer.pause();
            this.audioPlayer.src = '';
            this.playingPath = null;
        } else {
            // Play new
            this.audioPlayer.pause();
            this.audioPlayer.src = `file://${path}`;
            this.audioPlayer.play().catch(err => console.error('[SfxAssetManager] Playback error:', err));
            this.playingPath = path;
        }
        this.renderLibrary();
    }

    renderLibrary() {
        const listElement = document.getElementById('sfx-assets-list');
        if (!listElement) {
            console.error('[SfxAssetManager] List element not found!');
            return;
        }
        listElement.innerHTML = '';

        console.log('[SfxAssetManager] Rendering Library. Count:', this.sfxAssets.length);

        if (this.sfxAssets.length === 0) {
            listElement.innerHTML = '<div class="help-text-mini" style="grid-column: 1/-1; text-align: center; padding: 20px; opacity: 0.5;">No SFX assets imported yet.</div>';
            return;
        }

        this.sfxAssets.forEach(path => {
            const item = document.createElement('div');
            item.className = 'audio-asset-item';
            if (this.selectedPath === path) item.classList.add('selected');

            const icon = document.createElement('div');
            icon.className = 'audio-asset-icon';
            icon.textContent = '🔊';

            const nameLabel = document.createElement('div');
            nameLabel.className = 'audio-asset-name';
            nameLabel.textContent = path.split(/[\\\/]/).pop();
            nameLabel.title = path;

            const controls = document.createElement('div');
            controls.className = 'audio-asset-controls';

            const playBtn = document.createElement('button');
            playBtn.className = 'audio-play-btn';
            playBtn.innerHTML = this.playingPath === path ? '<span>⏹️</span>' : '<span>▶️</span>';
            playBtn.onclick = (e) => {
                e.stopPropagation();
                this.togglePlay(path);
            };

            controls.appendChild(playBtn);

            item.appendChild(icon);
            item.appendChild(nameLabel);
            item.appendChild(controls);

            item.onclick = () => {
                this.selectedPath = path;
                document.querySelectorAll('#sfx-assets-list .audio-asset-item').forEach(el => el.classList.remove('selected'));
                item.classList.add('selected');
            };

            item.draggable = true;
            item.ondragstart = (e) => {
                e.dataTransfer.setData('application/audio-asset-path', path);
                e.dataTransfer.effectAllowed = 'copy';
                item.classList.add('dragging');
            };
            item.ondragend = () => item.classList.remove('dragging');

            listElement.appendChild(item);
        });
    }
}

// Global initialization
window.SfxAssetManager = new SfxAssetManager();
window.SfxAssetManager.init();
