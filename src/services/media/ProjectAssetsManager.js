var projectAssets = [];
var selectedAssetPath = null;
var selectedVideoAssetPath = null;

window.ProjectAssetsManager = {
    initGlobals: function() {
        window.addSingleBackgroundAtTime = this.addSingleBackgroundAtTime.bind(this);
        window.addMultipleBackgroundsAtTime = this.addMultipleBackgroundsAtTime.bind(this);
        window.addVideoSegmentAtTime = this.addVideoSegmentAtTime.bind(this);
        window.replaceCurrentSegment = this.replaceCurrentSegment.bind(this);
        window.renderProjectAssets = this.renderProjectAssets.bind(this);
        window.updateProjectFilesUI = this.updateProjectFilesUI.bind(this);
        window.onVideoAssetSelected = this.onVideoAssetSelected.bind(this);
    },

    initDOM: function() {
        const assetReplaceSegmentBtn = document.getElementById('asset-replace-segment-btn');
        if (assetReplaceSegmentBtn) {
            assetReplaceSegmentBtn.addEventListener('click', window.replaceCurrentSegment);
        }
    },

    onVideoAssetSelected: function(path) {
        selectedVideoAssetPath = path;
        selectedAssetPath = null;
        
        // Clear selection from image grid
        document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('selected'));
        
        const fileName = path.split(/[\\\/]/).pop();
        const assetStatusEl = document.getElementById('asset-status');
        if (assetStatusEl) {
            assetStatusEl.textContent = `Selected Video: ${fileName.substring(0, 15)}...`;
            assetStatusEl.style.opacity = '1';
        }
    },

    addSingleBackgroundAtTime: async function(path, targetTime, customDur = null) {
        if (!window.wavesurfer) return;
        const duration = window.wavesurfer.getDuration();
        const assetDurInput = document.getElementById('asset-default-dur');
        const desiredDuration = customDur || parseFloat(assetDurInput ? assetDurInput.value : 3.0) || 3.0;
        
        window.backgrounds = window.backgrounds || [];
        window.backgrounds.sort((a,b) => a.start - b.start);
        let safeStartTime = targetTime;
        for (const bg of window.backgrounds) {
            if (safeStartTime >= bg.start && safeStartTime < bg.end) {
                safeStartTime = bg.end;
            }
        }
        
        if (safeStartTime >= duration) return;

        // Capture Dimensions
        const img = new Image();
        img.src = `file://${path}`;
        await new Promise(r => { img.onload = r; img.onerror = r; });

        window.backgrounds.push({
            id: Date.now() + Math.random(),
            start: safeStartTime,
            end: Math.min(duration, safeStartTime + desiredDuration),
            path: path,
            width: img.naturalWidth || 1920,
            height: img.naturalHeight || 1080,
            x: 50,
            y: 50,
            scale: 1.0,
            rotation: 0
        });
        
        window.backgrounds.sort((a,b) => a.start - b.start);
        if (window.renderBackgroundTrack) window.renderBackgroundTrack();
        if (window.updatePreview) window.updatePreview(safeStartTime);
        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
    },

    addMultipleBackgroundsAtTime: async function(paths, startTime) {
        if (!window.wavesurfer) return;
        const duration = window.wavesurfer.getDuration();
        const desiredDuration = 3;
        let nextStartTime = startTime;

        window.backgrounds = window.backgrounds || [];
        for (const path of paths) {
            window.backgrounds.sort((a,b) => a.start - b.start);
            let safeStartTime = nextStartTime;
            for (const bg of window.backgrounds) {
                 if (safeStartTime >= bg.start && safeStartTime < bg.end) {
                     safeStartTime = bg.end;
                 }
            }
            
            if (safeStartTime < duration) {
                const img = new Image();
                img.src = `file://${path}`;
                await new Promise(r => { img.onload = r; img.onerror = r; });

                window.backgrounds.push({
                    id: Date.now() + Math.random(),
                    start: safeStartTime,
                    end: Math.min(duration, safeStartTime + desiredDuration),
                    path: path,
                    width: img.naturalWidth || 1920,
                    height: img.naturalHeight || 1080,
                    x: 50,
                    y: 50,
                    scale: 1.0,
                    rotation: 0
                });
                nextStartTime = safeStartTime + desiredDuration;
            }
        }

        window.backgrounds.sort((a,b) => a.start - b.start);
        if (window.renderBackgroundTrack) window.renderBackgroundTrack();
        if (window.updatePreview) window.updatePreview(startTime);
        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
    },

    addVideoSegmentAtTime: async function(path, targetTime) {
        const duration = window.getProjectDuration ? window.getProjectDuration() : (window.wavesurfer ? window.wavesurfer.getDuration() : 0);
        const assetDurInput = document.getElementById('asset-default-dur');
        const desiredDuration = parseFloat(assetDurInput ? assetDurInput.value : 3.0) || 3.0;
        
        let vW = 1920, vH = 1080;
        try {
            const vProbe = document.createElement('video');
            vProbe.src = `file://${path}`;
            await new Promise((res) => {
                vProbe.onloadedmetadata = () => {
                    vW = vProbe.videoWidth;
                    vH = vProbe.videoHeight;
                    res();
                };
                vProbe.onerror = () => res(); // Fallback to 1080p
                setTimeout(res, 2000); // 2s timeout safety
            });
        } catch(e) {}

        window.videoSegments = window.videoSegments || [];
        window.videoSegments.push({
            id: Date.now() + Math.random(),
            start: targetTime,
            end: Math.min(duration, targetTime + desiredDuration),
            path: path,
            width: vW,
            height: vH,
            x: 50, y: 50,
            scale: 1.0,
            rotation: 0,
            track: 0 // Default to first video track
        });
        
        window.videoSegments.sort((a,b) => a.start - b.start);
        window.isVideo = true;
        if (window.renderVideoTrack) window.renderVideoTrack();
        if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
    },

    replaceCurrentSegment: async function() {
        if (!window.selectedBackgroundId) {
            if (window.showToast) window.showToast('Please select a timeline segment (Background Image or Video) to replace.');
            return;
        }

        let target = (window.backgrounds || []).find(bg => bg.id === window.selectedBackgroundId);
        let isVideoSegment = false;
        if (!target) {
            target = (window.videoSegments || []).find(vs => vs.id === window.selectedBackgroundId);
            isVideoSegment = true;
        }

        if (!target) {
            if (window.showToast) window.showToast('Could not find selected segment data.');
            return;
        }

        let sourcePath = null;
        if (isVideoSegment) {
            sourcePath = (window.VideoAssetManager && window.VideoAssetManager.selectedPath) || selectedVideoAssetPath;
        } else {
            sourcePath = selectedAssetPath;
        }
        
        if (!sourcePath) {
            const type = isVideoSegment ? 'video' : 'image/color';
            if (window.showToast) window.showToast(`Please select a ${type} from the library to replace with.`);
            return;
        }

        if (window.pushToHistory) window.pushToHistory();

        target.path = sourcePath;

        if (!sourcePath.startsWith('color:') && !isVideoSegment) {
            const img = new Image();
            img.src = `file://${sourcePath}`;
            await new Promise(r => { img.onload = r; img.onerror = r; });
            target.width = img.naturalWidth || 1920;
            target.height = img.naturalHeight || 1080;
        }

        if (isVideoSegment) {
            if (window.renderVideoTrack) window.renderVideoTrack();
            if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
        } else {
            if (window.renderBackgroundTrack) window.renderBackgroundTrack();
            if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
        }
        
        if (window.wavesurfer && window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
        if (window.showToast) window.showToast('Segment source replaced successfully');
    },

    renderProjectAssets: function() {
        const imageAssetsList = document.getElementById('image-assets-list');
        const colorAssetsList = document.getElementById('color-assets-list');
        const assetStatusEl = document.getElementById('asset-status');
        
        if (imageAssetsList) imageAssetsList.innerHTML = '';
        if (colorAssetsList) colorAssetsList.innerHTML = '';
        
        projectAssets.forEach(path => {
            const div = document.createElement('div');
            div.className = 'asset-preview';
            
            let fileName = '';
            const isColor = path.startsWith('color:');
            
            if (isColor) {
                const hex = path.split(':')[1];
                div.style.backgroundColor = hex;
                fileName = `Solid Color (${hex})`;
            } else {
                const encodedPath = path.replace(/\\/g, '/').split('/').map(segment => encodeURIComponent(segment)).join('/');
                div.style.backgroundImage = `url('file://${encodedPath}')`;
                fileName = path.split(/[\\\/]/).pop();
            }
            
            div.title = fileName;
            div.draggable = true;
            div.dataset.path = path; 
            
            div.addEventListener('dragstart', (e) => {
                window.draggingAssetPath = path;
                e.dataTransfer.setData('application/asset-path', path);
                div.classList.add('dragging');
            });

            div.addEventListener('dragend', () => {
                window.draggingAssetPath = null;
                div.classList.remove('dragging');
            });

            div.onclick = () => {
                console.log('Asset selected:', fileName);
                selectedAssetPath = path;
                window.selectedAssetPath = path;
                selectedVideoAssetPath = null;
                
                if (window.VideoAssetManager) {
                    window.VideoAssetManager.selectedPath = null;
                    document.querySelectorAll('.video-asset-item').forEach(el => el.classList.remove('selected'));
                }
                
                document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('selected'));
                div.classList.add('selected');
                
                if (assetStatusEl) {
                    assetStatusEl.textContent = `Selected ${isColor ? 'Color' : 'Image'}: ${fileName.substring(0, 15)}...`;
                    assetStatusEl.style.opacity = '1';
                }
            };
            
            if (isColor && colorAssetsList) {
                colorAssetsList.appendChild(div);
            } else if (!isColor && imageAssetsList) {
                imageAssetsList.appendChild(div);
            }
        });
    },

    updateProjectFilesUI: function() {
        const videoEl = document.getElementById('active-video-path');
        const audioEl = document.getElementById('active-audio-path');
        const subEl = document.getElementById('active-sub-path');

        if (videoEl) videoEl.textContent = window.currentVideoPath || '';
        if (audioEl) audioEl.textContent = window.currentAudioPath || '';
        if (subEl) subEl.textContent = window.currentSubPath || '';

        if (window.ipcRenderer) {
            window.ipcRenderer.invoke('save-project-paths', {
                video: window.currentVideoPath || null,
                audio: window.currentAudioPath || null,
                subtitles: window.currentSubPath || null
            });
        }
    }
};

window.ProjectAssetsManager.initGlobals();

document.addEventListener('DOMContentLoaded', () => {
    window.ProjectAssetsManager.initDOM();
});
