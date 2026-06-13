window.RenderSettingsManager = {
    init: function() {
        const chipsContainer = document.getElementById('export-preset-chips');
        if (chipsContainer) {
            chipsContainer.addEventListener('click', (e) => {
                const btn = e.target.closest('.segment-btn');
                if (!btn) return;
                
                // Visual Update
                chipsContainer.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                // Value Update
                const hidden = document.getElementById('export-preset');
                if (hidden) {
                    hidden.value = btn.dataset.value;
                    console.log('[DEBUG] Export Preset changed to:', hidden.value);
                }
            });
        }

        // Render Settings: Browse Output Directory
        const browseOutputDirBtn = document.getElementById('browse-output-dir-btn');
        if (browseOutputDirBtn) {
            browseOutputDirBtn.addEventListener('click', async () => {
                if (typeof ipcRenderer === 'undefined') return;
                const dir = await ipcRenderer.invoke('select-output-directory');
                if (dir) {
                    if (typeof currentOutputDirectory !== 'undefined') window.currentOutputDirectory = dir;
                    const pathDisplay = document.getElementById('export-output-path');
                    if (pathDisplay) pathDisplay.value = dir;
                    ipcRenderer.invoke('save-output-directory', dir);
                }
            });
        }

        const playRenderedVideoBtn = document.getElementById('play-rendered-video-btn');
        if (playRenderedVideoBtn) {
            playRenderedVideoBtn.addEventListener('click', () => {
                if (typeof lastRenderedVideoPath !== 'undefined' && lastRenderedVideoPath) {
                    if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('open-file-in-system', lastRenderedVideoPath);
                }
            });
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.RenderSettingsManager) window.RenderSettingsManager.init();
    }, 100);
});
