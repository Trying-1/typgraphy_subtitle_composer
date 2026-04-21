class VideoAssetManager {
    constructor() {
        this.videoAssets = [];
        this.selectedPath = null;
    }

    init() {
        console.log('[VideoAssetManager] Initialization');
    }

    async importVideos() {
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (!ipc) {
            console.error('[VideoAssetManager] ipcRenderer not found!');
            return;
        }
        const filePaths = await ipc.invoke('open-multiple-videos');
        console.log('[VideoAssetManager] Imported paths:', filePaths);
        if (filePaths && filePaths.length > 0) {
            filePaths.forEach(path => {
                if (!this.videoAssets.includes(path)) {
                    this.videoAssets.push(path);
                }
            });
            this.renderLibrary();
            this.save();
        }
    }

    load(assets) {
        if (Array.isArray(assets)) {
            this.videoAssets = assets;
            this.renderLibrary();
        }
    }

    save() {
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (ipc) {
            ipc.invoke('save-video-assets', this.videoAssets);
        }
    }

    renderLibrary() {
        const listElement = document.getElementById('active-video-assets-list');
        if (!listElement) {
            console.error('[VideoAssetManager] List element not found!');
            return;
        }
        listElement.innerHTML = '';

        console.log('[VideoAssetManager] Rendering Library. Count:', this.videoAssets.length);

        if (this.videoAssets.length === 0) {
            listElement.innerHTML = '<div class="help-text-mini" style="grid-column: 1/-1; text-align: center; padding: 20px; opacity: 0.5;">No videos imported yet.</div>';
            return;
        }

        this.videoAssets.forEach(path => {
            const item = document.createElement('div');
            item.className = 'video-asset-item';
            if (this.selectedPath === path) item.classList.add('selected');

            const video = document.createElement('video');
            video.src = `file://${path}`;
            video.preload = 'metadata';
            video.muted = true;
            
            const durationBadge = document.createElement('div');
            durationBadge.className = 'video-duration-badge';
            durationBadge.textContent = '...';

            video.onloadedmetadata = () => {
                const d = video.duration;
                const m = Math.floor(d / 60);
                const s = Math.floor(d % 60);
                durationBadge.textContent = `${m}:${s.toString().padStart(2, '0')}`;
                // Snap to 1 second for thumbnail
                video.currentTime = Math.min(1.0, d / 2);
            };

            item.appendChild(video);
            item.appendChild(durationBadge);

            // ... rest of the logic remains the same
            item.onclick = () => {
                this.selectedPath = path;
                document.querySelectorAll('.video-asset-item').forEach(el => el.classList.remove('selected'));
                item.classList.add('selected');
                if (window.onVideoAssetSelected) window.onVideoAssetSelected(path);
            };

            item.draggable = true;
            item.ondragstart = (e) => {
                e.dataTransfer.setData('application/video-asset-path', path);
                e.dataTransfer.effectAllowed = 'copy';
                item.classList.add('dragging');
            };
            item.ondragend = () => item.classList.remove('dragging');

            listElement.appendChild(item);
        });
    }
}

// Global initialization
window.VideoAssetManager = new VideoAssetManager();
window.VideoAssetManager.init();
