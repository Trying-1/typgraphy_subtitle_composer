window.MediaPoolManager = {
    currentResourceSubtab: 'images',
    
    init: function() {
        const mediaPoolImportBtn = document.getElementById('media-pool-import-btn');
        const mediaPoolClearBtn = document.getElementById('media-pool-clear-btn');
        
        mediaPoolImportBtn?.addEventListener('click', this.handleImport.bind(this));
        mediaPoolClearBtn?.addEventListener('click', this.handleClear.bind(this));
        
        window.switchResourceSubtab = this.switchResourceSubtab.bind(this);
    },
    
    switchResourceSubtab: function(tab) {
        this.currentResourceSubtab = tab;
        document.querySelectorAll('.resource-subtab-panel').forEach(p => p.classList.remove('visible'));
        document.querySelectorAll('.segmented-control-premium .segment-btn').forEach(b => b.classList.remove('active'));
        
        const mediaPoolImportBtn = document.getElementById('media-pool-import-btn');

        if (tab === 'images') {
            document.getElementById('subtab-images').classList.add('visible');
            document.getElementById('res-tab-images').classList.add('active');
            document.getElementById('image-color-import').style.display = 'none';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'flex'; mediaPoolImportBtn.innerHTML = '<span>📥</span> Import Image'; }
        } else if (tab === 'colors') {
            document.getElementById('subtab-colors').classList.add('visible');
            document.getElementById('res-tab-colors').classList.add('active');
            document.getElementById('image-color-import').style.display = 'block';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'none'; }
        } else if (tab === 'videos') {
            document.getElementById('subtab-videos').classList.add('visible');
            document.getElementById('res-tab-videos').classList.add('active');
            document.getElementById('image-color-import').style.display = 'none';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'flex'; mediaPoolImportBtn.innerHTML = '<span>📥</span> Import Video'; }
        } else if (tab === 'sfx') {
            document.getElementById('subtab-sfx').classList.add('visible');
            document.getElementById('res-tab-sfx').classList.add('active');
            document.getElementById('image-color-import').style.display = 'none';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'flex'; mediaPoolImportBtn.innerHTML = '<span>📥</span> Import SFX'; }
        } else if (tab === 'music') {
            document.getElementById('subtab-music').classList.add('visible');
            document.getElementById('res-tab-music').classList.add('active');
            document.getElementById('image-color-import').style.display = 'none';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'flex'; mediaPoolImportBtn.innerHTML = '<span>📥</span> Import Music'; }
        } else if (tab === 'palettes') {
            document.getElementById('subtab-palettes').classList.add('visible');
            document.getElementById('res-tab-palettes').classList.add('active');
            document.getElementById('image-color-import').style.display = 'none';
            if (mediaPoolImportBtn) { mediaPoolImportBtn.style.display = 'none'; }
        }
        
        window.selectedAssetPath = null;
    },
    
    handleImport: async function() {
        if (this.currentResourceSubtab === 'images') {
            const filePaths = await window.ipcRenderer.invoke('open-multiple-bg-images');
            if (filePaths && filePaths.length > 0) {
                filePaths.forEach(path => {
                    if (!window.projectAssets.includes(path)) window.projectAssets.push(path);
                });
                if (window.renderProjectAssets) window.renderProjectAssets();
                window.ipcRenderer.invoke('save-project-assets', window.projectAssets);
            }
        } else if (this.currentResourceSubtab === 'videos') {
            if (window.VideoAssetManager) {
                window.VideoAssetManager.importVideos();
            }
        } else if (this.currentResourceSubtab === 'sfx') {
            if (window.SfxAssetManager) {
                window.SfxAssetManager.importAudio();
            }
        } else if (this.currentResourceSubtab === 'music') {
            if (window.AudioAssetManager) {
                window.AudioAssetManager.importAudio();
            }
        }
    },
    
    handleClear: function() {
        let type = 'images';
        if (this.currentResourceSubtab === 'colors') type = 'colors';
        if (this.currentResourceSubtab === 'videos') type = 'video';
        if (this.currentResourceSubtab === 'sfx') type = 'sfx';
        if (this.currentResourceSubtab === 'music') type = 'music';

        if (confirm(`Clear all ${type} assets from the library?`)) {
            if (this.currentResourceSubtab === 'images') {
                window.projectAssets = window.projectAssets.filter(path => path.startsWith('color:'));
                if (window.renderProjectAssets) window.renderProjectAssets();
                window.ipcRenderer.invoke('save-project-assets', window.projectAssets);
            } else if (this.currentResourceSubtab === 'colors') {
                window.projectAssets = window.projectAssets.filter(path => !path.startsWith('color:'));
                if (window.renderProjectAssets) window.renderProjectAssets();
                window.ipcRenderer.invoke('save-project-assets', window.projectAssets);
            } else if (this.currentResourceSubtab === 'videos') {
                if (window.VideoAssetManager) {
                    window.VideoAssetManager.videoAssets = [];
                    window.VideoAssetManager.renderLibrary();
                    window.VideoAssetManager.save();
                }
            } else if (this.currentResourceSubtab === 'sfx') {
                if (window.SfxAssetManager) {
                    window.SfxAssetManager.sfxAssets = [];
                    window.SfxAssetManager.renderLibrary();
                    window.SfxAssetManager.save();
                }
            } else if (this.currentResourceSubtab === 'music') {
                if (window.AudioAssetManager) {
                    window.AudioAssetManager.audioAssets = [];
                    window.AudioAssetManager.renderLibrary();
                    window.AudioAssetManager.save();
                }
            }
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.MediaPoolManager.init();
    // Force UI sync on start
    window.MediaPoolManager.switchResourceSubtab('images');
});
