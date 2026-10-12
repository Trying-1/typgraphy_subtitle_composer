window.VideoPlaybackManager = {
    syncMultiSegmentVideo: function(time, force = false, transformsOnly = false) {
        const mainVideo = window.mainVideo;
        if (!mainVideo) return;

        const activeSegments = window.videoSegments.filter(s => time >= s.start && time <= s.end);
        const seg = activeSegments.length > 0 ? activeSegments.sort((a,b) => (a.track || 0) - (b.track || 0))[0] : null;

        if (seg) {
            if (!transformsOnly) {
                const rawPath = seg.path.replace(/\\/g, '/');
                const currentSrc = mainVideo.currentSrc || mainVideo.src || '';
                const isNewSrc = !currentSrc.includes(rawPath.split('/').pop());

                if (isNewSrc) {
                    mainVideo.src = `file://${rawPath}`;
                    mainVideo.load();
                    mainVideo.currentTime = time - seg.start;
                }

                const relativeTime = time - seg.start;
                const drift = Math.abs(mainVideo.currentTime - relativeTime);
                const threshold = (window.wavesurfer && window.wavesurfer.isPlaying() && !force) ? 0.3 : 0.01;

                if (drift > threshold || isNewSrc || force) {
                    mainVideo.currentTime = relativeTime;
                }
            }

            mainVideo.style.display = 'block';
            mainVideo.classList.add('visible');
            mainVideo.muted = true; 
            
            const vX = seg.x ?? 50;
            const vY = seg.y ?? 50;
            const vScale = seg.scale ?? 1.0;
            const vRot = seg.rotation ?? 0;
            
            mainVideo.style.position = 'absolute';
            mainVideo.style.left = `${vX}%`;
            mainVideo.style.top = `${vY}%`;
            mainVideo.style.transform = `translate(-50%, -50%) scale(${vScale}) rotate(${vRot}deg)`;
            mainVideo.style.transformOrigin = 'center center';

            if (window.wavesurfer && window.wavesurfer.isPlaying()) {
                if (mainVideo.paused) mainVideo.play().catch(e => {});
            } else {
                if (!mainVideo.paused) mainVideo.pause();
            }
        } else if (window.currentVideoPath) {
            if (!transformsOnly) {
                const normalizedPath = window.currentVideoPath.replace(/\\/g, '/');
                const isNewSrc = !mainVideo.src.endsWith(normalizedPath);

                if (isNewSrc) {
                    mainVideo.src = `file://${normalizedPath}`;
                    mainVideo.load();
                }

                const drift = Math.abs(mainVideo.currentTime - time);
                const threshold = (window.wavesurfer && window.wavesurfer.isPlaying() && !force) ? 0.3 : 0.01;

                if (drift > threshold || isNewSrc || force) {
                    mainVideo.currentTime = time;
                }
            }
            mainVideo.style.display = 'block';
            mainVideo.classList.add('visible');
            
            mainVideo.style.position = 'absolute';
            mainVideo.style.left = `50%`;
            mainVideo.style.top = `50%`;
            mainVideo.style.transform = `translate(-50%, -50%) scale(1.0) rotate(0deg)`;
            mainVideo.style.transformOrigin = 'center center';
        } else {
            if (!mainVideo.paused) mainVideo.pause();
            mainVideo.style.display = 'none';
            mainVideo.classList.remove('visible');
        }
    },

    syncBackgrounds: function(time) {
        let activeBG = null;
        if (window.backgrounds && window.backgrounds.length > 0) {
            const activeBGs = window.backgrounds.filter(bg => time >= bg.start && time <= bg.end);
            if (activeBGs.length > 0) {
                // If multiple backgrounds overlap, pick the most specific one (shortest duration)
                activeBGs.sort((a, b) => (a.end - a.start) - (b.end - b.start));
                activeBG = activeBGs[0];
            }
        }
        
        if (!activeBG && window.draggingAssetPath) {
             activeBG = { path: window.draggingAssetPath, x: 50, y: 50 };
        }

        const videoContainer = document.getElementById('video-container');
        const canvasBg = document.getElementById('canvas-bg');
        const bgPosControls = document.getElementById('bg-pos-controls');
        const bgPosXSlider = document.getElementById('bg-pos-x');
        const bgPosYSlider = document.getElementById('bg-pos-y');

        if (activeBG) {
            if (activeBG.path.startsWith('color:')) {
                const hex = activeBG.path.split(':')[1];
                if (videoContainer) videoContainer.style.backgroundImage = 'none';
                if (canvasBg) {
                    canvasBg.style.backgroundImage = 'none';
                    canvasBg.style.backgroundColor = hex;
                    canvasBg.style.transform = 'none'; 
                }
                if (bgPosControls) bgPosControls.classList.add('hidden');
            } else {
                if (videoContainer) videoContainer.style.backgroundImage = 'none'; 
                if (canvasBg) {
                    canvasBg.style.backgroundColor = 'transparent';
                    canvasBg.style.backgroundImage = `url('file://${activeBG.path.replace(/\\/g, '/')}')`;
                    canvasBg.style.backgroundSize = 'contain'; 
                    canvasBg.style.backgroundRepeat = 'no-repeat';
                    canvasBg.style.backgroundPosition = 'center';

                    const scale = activeBG.scale ?? 1.0;
                    const rotation = activeBG.rotation ?? 0;
                    const x = activeBG.x ?? 50;
                    const y = activeBG.y ?? 50;
                    
                    canvasBg.style.transform = `translate(${x - 50}%, ${y - 50}%) scale(${scale}) rotate(${rotation}deg)`;
                    canvasBg.style.width = '100%';
                    canvasBg.style.height = '100%';
                }
                if (bgPosControls) bgPosControls.classList.remove('hidden');
                
                if (bgPosXSlider) bgPosXSlider.value = activeBG.x ?? 50;
                if (bgPosYSlider) bgPosYSlider.value = activeBG.y ?? 50;
            }
        } else if (window.currentBgImagePath) {
            if (videoContainer) {
                videoContainer.style.backgroundImage = `url('file://${window.currentBgImagePath.replace(/\\/g, '/')}')`;
                videoContainer.style.backgroundSize = 'cover';
                videoContainer.style.backgroundPosition = `${window.currentBgPosX || 50}% ${window.currentBgPosY || 50}%`;
            }
            if (canvasBg) canvasBg.style.backgroundColor = 'transparent';
            if (bgPosControls) bgPosControls.classList.remove('hidden');
        } else {
            if (videoContainer) videoContainer.style.backgroundImage = 'none';
            if (canvasBg) {
                canvasBg.style.backgroundColor = window.globalCanvasColor ? window.globalCanvasColor.substring(0, 7) : '#000000';
                canvasBg.style.backgroundImage = 'none';
                canvasBg.style.transform = 'none';
            }
            if (bgPosControls) bgPosControls.classList.add('hidden');
        }
    },

    syncStatus: function(time) {
        const assetStatusEl = document.getElementById('asset-status');
        if (assetStatusEl) {
            let activeBG = null;
            if (window.backgrounds && window.backgrounds.length > 0) {
                const activeBGs = window.backgrounds.filter(bg => time >= bg.start && time <= bg.end);
                if (activeBGs.length > 0) {
                    activeBGs.sort((a, b) => (a.end - a.start) - (b.end - b.start));
                    activeBG = activeBGs[0];
                }
            }
            
            document.querySelectorAll('.asset-preview').forEach(p => p.classList.remove('active-on-timeline'));
            
            if (activeBG) {
                const libItems = document.querySelectorAll('.asset-preview');
                libItems.forEach(item => {
                    if (item.dataset.path === activeBG.path) {
                        item.classList.add('active-on-timeline');
                    }
                });
                
                const fileName = activeBG.path.startsWith('color:') ? 
                                 `Solid Color (${activeBG.path.split(':')[1]})` :
                                 activeBG.path.split(/[\\/]/).pop();
                
                assetStatusEl.innerHTML = `<span style="color: #ffd700;">● Active on Timeline:</span> ${fileName.substring(0, 18)}...`;
                assetStatusEl.style.opacity = '1';
            } else {
                if (!window.selectedAssetPath) {
                    assetStatusEl.textContent = 'Select asset above...';
                    assetStatusEl.style.opacity = '0.6';
                } else {
                     const selName = window.selectedAssetPath.startsWith('color:') ? 
                                    `Solid Color (${window.selectedAssetPath.split(':')[1]})` :
                                    window.selectedAssetPath.split(/[\\/]/).pop();
                     assetStatusEl.textContent = `Selected: ${selName.substring(0, 15)}...`;
                     assetStatusEl.style.opacity = '1';
                }
            }
        }
    }
};

window.syncMultiSegmentVideo = window.VideoPlaybackManager.syncMultiSegmentVideo.bind(window.VideoPlaybackManager);
