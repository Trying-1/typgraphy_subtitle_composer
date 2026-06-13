window.AssetDropManager = {
    init: function() {
        const resourceAddColorInput = document.getElementById('resource-add-color-input');
        const assetsList = document.getElementById('assets-list');

        // Solid Color Import via Color Picker
        if (resourceAddColorInput) {
            resourceAddColorInput.addEventListener('change', (e) => {
                const hex = e.target.value; // e.g., #ff0000
                const colorKey = `color:${hex}`;
                if (typeof projectAssets !== 'undefined' && !projectAssets.includes(colorKey)) {
                    projectAssets.push(colorKey);
                    if (typeof renderProjectAssets === 'function') renderProjectAssets();
                    if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-project-assets', projectAssets);
                }
                // Reset so same color can be picked again if cleared
                e.target.value = '#000000';
            });
        }

        // Direct Drop Handling from OS
        if (assetsList) {
            assetsList.addEventListener('dragover', (e) => {
                e.preventDefault();
                assetsList.classList.add('drag-over');
            });

            assetsList.addEventListener('dragleave', () => {
                assetsList.classList.remove('drag-over');
            });

            assetsList.addEventListener('drop', (e) => {
                e.preventDefault();
                assetsList.classList.remove('drag-over');
                
                const files = Array.from(e.dataTransfer.files);
                console.log('Files dropped into Resources Hub:', files.length);
                
                if (files.length > 0) {
                    const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
                    if (typeof projectAssets !== 'undefined') {
                        files.forEach(file => {
                            const path = file.path;
                            const ext = (path && path.includes('.')) ? path.split('.').pop().toLowerCase() : '';
                            if (path && !projectAssets.includes(path) && (imageExtensions.includes('.' + ext))) {
                                projectAssets.push(path);
                            }
                        });
                        if (typeof renderProjectAssets === 'function') renderProjectAssets();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-project-assets', projectAssets);
                    }
                }
            });
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    // Use a slight timeout to ensure renderer.js has fully initialized its globals
    setTimeout(() => {
        if (window.AssetDropManager) {
            window.AssetDropManager.init();
        }
    }, 100);
});
