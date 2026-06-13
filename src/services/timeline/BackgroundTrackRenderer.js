window.BackgroundTrackRenderer = {
    render: function() {
        console.log('Rendering background track. Data count:', window.backgrounds.length);
        window.backgroundTrack.innerHTML = '';
        const duration = window.getProjectDuration();
        const timelineWidth = window.getTimelineWidth();
        window.backgroundTrack.style.width = `${timelineWidth}px`;
        const rowHeight = 40;
        
        // Explicit Height Sync with buffer for scrollbar/UI
        const h = rowHeight + 20;
        window.backgroundTrack.style.height = `${h}px`;
        const bgContainer = document.getElementById('background-track-container');
        if (bgContainer) bgContainer.style.height = `${h}px`;

        window.backgrounds.forEach((bg, index) => {
            const block = document.createElement('div');
            block.className = 'track-block';
            const currentTime = window.wavesurfer.getCurrentTime();
            if (currentTime >= bg.start && currentTime <= bg.end) block.classList.add('active');
            block.dataset.id = bg.id;
            if (window.selectedBackgroundId === bg.id) block.classList.add('selected');

            const textWrapper = document.createElement('div');
            textWrapper.className = 'track-text';
            
            if (bg.path.startsWith('color:')) {
                const hex = bg.path.split(':')[1];
                textWrapper.textContent = `COLOR: ${hex}`;
            } else {
                const fileName = bg.path.split(/[\\\/]/).pop();
                textWrapper.textContent = `IMG: ${fileName}`;
            }
            block.appendChild(textWrapper);

            const left = (bg.start / duration) * 100;
            const width = ((bg.end - bg.start) / duration) * 100;
            block.style.left = `${left}%`;
            block.style.width = `${width}%`;
            block.style.top = '3px';

            // Resize Handles
            const leftHandle = document.createElement('div');
            leftHandle.className = 'resize-handle handle-left';
            const rightHandle = document.createElement('div');
            rightHandle.className = 'resize-handle handle-right';
            block.appendChild(leftHandle);
            block.appendChild(rightHandle);

            // Interaction
            let isResizing = false;
            let isDraggingBlock = false;
            let startX, startLeft, startWidth, handleType;

            block.onmousedown = (e) => {
                window.selectedBackgroundId = bg.id;
                window.selectedSubtitleIds = []; // Deselect subtitles when selecting backgrounds
                if (window.OverlayManager) window.OverlayManager.deselect();
                if (window.renderSubtitleList) window.renderSubtitleList(); 
                this.render();
                
                if (e.target.classList.contains('resize-handle')) {
                    isResizing = true;
                    handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
                } else {
                    isDraggingBlock = true;
                    window.seekTimelineToEvent(e, window.backgroundTrack);
                }
                startX = e.clientX;
                startLeft = (bg.start / duration) * window.backgroundTrack.offsetWidth;
                startWidth = ((bg.end - bg.start) / duration) * window.backgroundTrack.offsetWidth;
                e.stopPropagation();

                // Sort backgrounds and find neighbors for overlap prevention
                const sortedBGs = [...window.backgrounds].sort((a,b) => a.start - b.start);
                const myIndex = sortedBGs.findIndex(b => b.id === bg.id);
                const prevBG = myIndex > 0 ? sortedBGs[myIndex - 1] : null;
                const nextBG = myIndex < sortedBGs.length - 1 ? sortedBGs[myIndex + 1] : null;

                const onMouseMove = (e) => {
                    if (!isResizing && !isDraggingBlock) return;
                    const deltaX = e.clientX - startX;
                    const trackWidth = window.backgroundTrack.offsetWidth;
                    const duration = window.wavesurfer.getDuration();
                    
                    if (isResizing) {
                        if (handleType === 'left') {
                            let newStartTime = ((startLeft + deltaX) / trackWidth) * duration;
                            // Limit by prev neighbor
                            if (prevBG && newStartTime < prevBG.end) newStartTime = prevBG.end;
                            if (newStartTime < 0) newStartTime = 0;
                            if (newStartTime > bg.end - 0.1) newStartTime = bg.end - 0.1;

                            bg.start = newStartTime;
                            block.style.left = `${(bg.start / duration) * 100}%`;
                            block.style.width = `${((bg.end - bg.start) / duration) * 100}%`;
                        } else {
                            let newEndTime = ((startLeft + startWidth + deltaX) / trackWidth) * duration;
                            // Limit by next neighbor
                            if (nextBG && newEndTime > nextBG.start) newEndTime = nextBG.start;
                            if (newEndTime > duration) newEndTime = duration;
                            if (newEndTime < bg.start + 0.1) newEndTime = bg.start + 0.1;

                            bg.end = newEndTime;
                            block.style.width = `${((bg.end - bg.start) / duration) * 100}%`;
                        }
                    } else if (isDraggingBlock) {
                        const blockDur = bg.end - bg.start;
                        let newStartTime = ((startLeft + deltaX) / trackWidth) * duration;
                        
                        // Limit by both neighbors
                        if (prevBG && newStartTime < prevBG.end) newStartTime = prevBG.end;
                        if (nextBG && (newStartTime + blockDur) > nextBG.start) newStartTime = nextBG.start - blockDur;
                        
                        if (newStartTime < 0) newStartTime = 0;
                        if (newStartTime + blockDur > duration) newStartTime = duration - blockDur;

                        bg.start = newStartTime;
                        bg.end = bg.start + blockDur;
                        block.style.left = `${(bg.start / duration) * 100}%`;
                    }
                    if (window.updatePreview) window.updatePreview(bg.start); // Live preview of the start position
                };

                const onMouseUp = () => {
                    if (isResizing || isDraggingBlock) {
                        isResizing = false;
                        isDraggingBlock = false;
                        if (window.pushToHistory) window.pushToHistory();
                        window.backgrounds.sort((a,b) => a.start - b.start);
                        this.render(); // Clean re-render after interactive edit
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
                    }
                    window.removeEventListener('mousemove', onMouseMove);
                    window.removeEventListener('mouseup', onMouseUp);
                };

                window.addEventListener('mousemove', onMouseMove);
                window.addEventListener('mouseup', onMouseUp);
            };

            window.backgroundTrack.appendChild(block);
        });
    }
};

window.renderBackgroundTrack = window.BackgroundTrackRenderer.render.bind(window.BackgroundTrackRenderer);
