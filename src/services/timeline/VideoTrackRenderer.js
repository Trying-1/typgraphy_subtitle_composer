window.VideoTrackRenderer = {
    createVideoBlock: function(seg, widthPercent) {
        const block = document.createElement('div');
        block.className = 'track-block video-block';
        block.dataset.id = seg.id;
        const isSelected = window.selectedBackgroundId === seg.id;
        if (isSelected) block.classList.add('selected');
        
        const duration = window.getProjectDuration();
        const startPercent = (seg.start / duration) * 100;
        const trackIndex = seg.track || 0;
        const rowHeight = 40;
        
        block.style.left = `${startPercent}%`;
        block.style.width = `${widthPercent}%`;
        block.style.height = '34px';
        block.style.top = `${trackIndex * rowHeight + 3}px`;
        
        const label = document.createElement('div');
        label.className = 'track-text';
        label.style.fontWeight = 'bold';
        label.textContent = seg.path.split(/[\\/]/).pop();
        block.appendChild(label);
        
        const durSpan = document.createElement('div');
        durSpan.className = 'track-dur';
        durSpan.textContent = `${(seg.end - seg.start).toFixed(1)}s`;
        block.appendChild(durSpan);

        // Resize Handles
        const leftHandle = document.createElement('div');
        leftHandle.className = 'resize-handle handle-left';
        const rightHandle = document.createElement('div');
        rightHandle.className = 'resize-handle handle-right';
        block.appendChild(leftHandle);
        block.appendChild(rightHandle);

        let isResizing = false;
        let isDragging = false;
        let handleType = null;
        let startX, startY, startLeft, startWidth, startTrack;

        const onMouseDown = (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            
            if (window.deselectAll) window.deselectAll();
            window.selectedBackgroundId = seg.id;
            window.isVideoSelected = true;
            this.render();
            
            startX = e.clientX;
            startY = e.clientY;
            startLeft = parseFloat(block.style.left);
            startWidth = parseFloat(block.style.width);
            startTrack = seg.track || 0;
            
            if (e.target.classList.contains('resize-handle')) {
                isResizing = true;
                handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
            } else {
                isDragging = true;
            }

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            const dx = e.clientX - startX;
            const containerWidth = window.videoTrack.offsetWidth;
            const dxPercent = (dx / containerWidth) * 100;

            if (isResizing) {
                if (handleType === 'left') {
                    const newLeft = Math.max(0, startLeft + dxPercent);
                    const newWidth = startWidth - (newLeft - startLeft);
                    if (newWidth > 0.1) {
                        block.style.left = `${newLeft}%`;
                        block.style.width = `${newWidth}%`;
                        seg.start = (newLeft / 100) * duration;
                    }
                } else {
                    const newWidth = Math.max(0.1, startWidth + dxPercent);
                    block.style.width = `${newWidth}%`;
                    seg.end = seg.start + (newWidth / 100) * duration;
                }
            } else if (isDragging) {
                const newLeft = Math.max(0, startLeft + dxPercent);
                block.style.left = `${newLeft}%`;
                const blockDur = seg.end - seg.start;
                seg.start = (newLeft / 100) * duration;
                seg.end = seg.start + blockDur;

                // Vertical Track Dragging
                const dy = e.clientY - startY;
                const rowHeight = 40;
                const trackDelta = Math.round(dy / rowHeight);
                seg.track = Math.max(0, startTrack + trackDelta);
                block.style.top = `${seg.track * rowHeight + 3}px`;
            }
            
            durSpan.textContent = `${(seg.end - seg.start).toFixed(1)}s`;
            if (window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
        };

        const onMouseUp = () => {
            isDragging = false;
            isResizing = false;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
            this.render(); // Snap to final position
        };

        block.addEventListener('mousedown', onMouseDown);

        return block;
    },

    render: function() {
        if (!window.videoTrack) return;
        window.videoTrack.innerHTML = '';
        
        if (!window.currentVideoPath && window.videoSegments.length === 0) {
            window.videoTrackContainer.style.display = 'none';
            return;
        }
        
        window.videoTrackContainer.style.display = 'block';
        const timelineWidth = window.getTimelineWidth();
        window.videoTrack.style.width = `${timelineWidth}px`;
        const projDuration = window.getProjectDuration();
        const rowHeight = 40;

        // Calculate needed tracks
        const maxTrack = window.videoSegments.length > 0 ? Math.max(...window.videoSegments.map(s => s.track || 0)) : 0;
        const totalTracks = Math.max(1, maxTrack + 1);
        
        // Sync container height
        const h = totalTracks * rowHeight + 10;
        window.videoTrack.style.height = `${h}px`;
        window.videoTrackContainer.style.height = `${h}px`;

        // Render Rows & Labels
        for (let t = 0; t < totalTracks; t++) {
            const label = document.createElement('div');
            label.className = 'ov-track-label'; // Reuse overlay label styling
            label.textContent = `V${t + 1}`;
            label.style.top = `${t * rowHeight}px`;
            label.style.zIndex = '5';
            window.videoTrack.appendChild(label);

            const row = document.createElement('div');
            row.className = 'ov-track-row'; // Reuse overlay row styling
            row.style.top = `${t * rowHeight}px`;
            row.style.height = `${rowHeight}px`;
            window.videoTrack.appendChild(row);
        }

        // 1. Render Legacy/Primary Video (if no segments exist)
        if (window.videoSegments.length === 0 && window.currentVideoPath) {
            const vidDur = (window.mainVideo && !isNaN(window.mainVideo.duration)) ? window.mainVideo.duration : 0;
            const widthPercent = (vidDur / projDuration) * 100;
            const block = this.createVideoBlock({ id: 'primary-media', path: window.currentVideoPath, start: 0, end: vidDur, track: 0 }, widthPercent);
            window.videoTrack.appendChild(block);
        }

        // 2. Render Multi-Segments
        window.videoSegments.sort((a, b) => a.start - b.start).forEach(seg => {
            const widthPercent = ((seg.end - seg.start) / projDuration) * 100;
            const block = this.createVideoBlock(seg, widthPercent);
            window.videoTrack.appendChild(block);
        });

        const gutter = document.createElement('div');
        gutter.className = 'track-gutter-label';
        gutter.textContent = 'VIDEO';
        gutter.style.backgroundColor = '#1b263b';
        gutter.style.color = '#778da9';
        gutter.style.bottom = '0';
        window.videoTrack.appendChild(gutter);
    }
};

window.renderVideoTrack = window.VideoTrackRenderer.render.bind(window.VideoTrackRenderer);
window.createVideoBlock = window.VideoTrackRenderer.createVideoBlock.bind(window.VideoTrackRenderer);
