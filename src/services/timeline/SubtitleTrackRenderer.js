window.SubtitleTrackRenderer = {
    render: function() {
        if (window.renderVideoTrack) window.renderVideoTrack();
        window.subtitleTrack.innerHTML = '';
        
        // Track width and container setup
        const duration = window.getProjectDuration();
        const timelineWidth = window.getTimelineWidth();
        window.subtitleTrack.style.width = `${timelineWidth}px`;

        // Multi-Track: Determine total track count from persistent sub.track property
        const maxTrack = window.subtitles.length > 0 ? Math.max(...window.subtitles.map(s => s.track ?? 0)) : 0;
        const totalTracks = Math.max(window.minTrackCount || 1, maxTrack + 1);
        const rowHeight = 40;

        // Explicit Height Sync: Add a buffer row for the "+ Track" button and scrollbar space
        const h = (totalTracks + 1) * rowHeight;
        window.subtitleTrack.style.height = `${h}px`;
        if (window.subtitleTrackContainer) window.subtitleTrackContainer.style.height = `${h}px`;

        // Render track gutter labels
        for (let t = 0; t < totalTracks; t++) {
            const label = document.createElement('div');
            label.className = 'track-gutter-label';
            label.textContent = `T${t + 1}`;
            label.style.top = `${t * rowHeight}px`;
            label.style.height = `${rowHeight}px`;
            // Click to select all subs in this track
            label.addEventListener('click', (e) => {
                e.stopPropagation();
                window.selectedSubtitleIds = window.subtitles.filter(s => (s.track ?? 0) === t).map(s => s.id);
                this.render();
                if (window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
            });
            window.subtitleTrack.appendChild(label);
        }

        // "+ Track" button
        const addTrackBtn = document.createElement('div');
        addTrackBtn.className = 'track-gutter-label add-track-btn';
        addTrackBtn.textContent = '+';
        addTrackBtn.title = 'Add Track';
        addTrackBtn.style.top = `${totalTracks * rowHeight}px`;
        addTrackBtn.style.height = `${rowHeight}px`;
        addTrackBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.minTrackCount = totalTracks + 1;
            this.render();
        });
        window.subtitleTrack.appendChild(addTrackBtn);

        window.subtitles.forEach((sub) => {
            const trackIndex = sub.track ?? 0;

            // Get actual index in the original subtitles array for the order label
            const originalIndex = window.subtitles.findIndex(s => s.id === sub.id);

            const block = document.createElement('div');
            block.className = 'track-block';
            
            const isSelected = window.selectedSubtitleIds.some(sid => String(sid).trim() === String(sub.id).trim());
            if (isSelected) {
                block.classList.add('selected');
                // console.log(`[Selection] Marking block yellow in renderSubtitleTrack: ${sub.id}`);
            }

            const currentTime = window.wavesurfer.getCurrentTime();
            if (currentTime >= sub.start && currentTime <= sub.end) block.classList.add('active');
            block.dataset.id = sub.id;
            block.dataset.track = trackIndex;
            
            // Position vertically based on persistent track property
            block.style.top = `${rowHeight * trackIndex + 3}px`;
            
            const orderLabel = document.createElement('div');
            orderLabel.className = 'track-order-label';
            orderLabel.textContent = originalIndex + 1;
            block.appendChild(orderLabel);
            
            const textWrapper = document.createElement('div');
            textWrapper.className = 'track-text';
            textWrapper.textContent = sub.text;
            textWrapper.style.color = sub.color || '#000000';
            block.appendChild(textWrapper);

            const durationSpan = document.createElement('div');
            durationSpan.className = 'track-duration';
            const dur = (sub.end - sub.start).toFixed(2);
            durationSpan.textContent = `${dur}s`;
            block.appendChild(durationSpan);
            
            block.title = `T${trackIndex + 1} | ${originalIndex + 1}. ${sub.text} (${dur}s)`;
            
            const left = (sub.start / duration) * 100;
            const width = ((sub.end - sub.start) / duration) * 100;
            
            block.style.left = `${left}%`;
            block.style.width = `${width}%`;
            
            // Resize Handles
            const leftHandle = document.createElement('div');
            leftHandle.className = 'resize-handle handle-left';
            
            const rightHandle = document.createElement('div');
            rightHandle.className = 'resize-handle handle-right';
            
            block.appendChild(leftHandle);
            block.appendChild(rightHandle);

            // Context Menu for Track Assignment
            block.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (window.showTrackContextMenu) window.showTrackContextMenu(e.clientX, e.clientY, sub, totalTracks);
            });
            
            // Resize/Drag State
            let isResizing = false;
            let isDraggingBlock = false;
            let startX, startY, startLeft, startWidth, startTrack, handleType;

            const onMouseDown = (e) => {
                if (e.button === 2) return; // Ignore right-click for drag
                const subId = sub.id;

                if (e.target.classList.contains('resize-handle')) {
                    isResizing = true;
                    handleType = e.target.classList.contains('handle-left') ? 'left' : 'right';
                } else if (e.currentTarget.classList.contains('track-block')) {
                    isDraggingBlock = true;
                    
                    // Selection Logic (on Mousedown for instant feedback)
                    if (e.ctrlKey || e.metaKey) {
                        if (window.selectedSubtitleIds.includes(subId)) {
                            window.selectedSubtitleIds = window.selectedSubtitleIds.filter(id => id !== subId);
                        } else {
                            window.selectedSubtitleIds.push(subId);
                        }
                    } else if (e.shiftKey && window.selectedSubtitleIds.length > 0) {
                        const firstId = window.selectedSubtitleIds[0];
                        const firstIdx = window.subtitles.findIndex(s => s.id === firstId);
                        const currIdx = window.subtitles.findIndex(s => s.id === subId);
                        const startIdx = Math.min(firstIdx, currIdx);
                        const endIdx = Math.max(firstIdx, currIdx);
                        window.selectedSubtitleIds = window.subtitles.slice(startIdx, endIdx + 1).map(s => s.id);
                    } else {
                        // Start dragging/selecting this one
                        if (!window.selectedSubtitleIds.includes(subId)) {
                            window.selectedSubtitleIds = [subId];
                        }
                        if (window.seekTimelineToEvent) window.seekTimelineToEvent(e, window.subtitleTrack);
                    }
                    if (window.onSelectionChanged) window.onSelectionChanged();
                } else {
                    return;
                }

                startX = e.clientX;
                startY = e.clientY;
                startLeft = parseFloat(block.style.left);
                startWidth = parseFloat(block.style.width);
                startTrack = sub.track ?? 0;

                // Multi-segment Initial State Capture
                window.groupInitialStates = window.selectedSubtitleIds.map(id => {
                    const s = window.subtitles.find(item => item.id === id);
                    return {
                        id: id,
                        start: s.start,
                        end: s.end,
                        track: s.track ?? 0
                    };
                });
                
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                e.preventDefault();
                e.stopPropagation(); // Prevent deselection from container
            };

            const onMouseMove = (e) => {
                if (!isResizing && !isDraggingBlock) return;
                
                let dx = e.clientX - startX;
                let dy = e.clientY - startY;

                // Axis Locking (Explicit X or Y keys only)
                if (isDraggingBlock) {
                    if (window.isXKeyPressed) {
                        dy = 0; // Lock to horizontal
                    } else if (window.isYKeyPressed) {
                        dx = 0; // Lock to vertical
                    }
                }

                const containerWidth = window.subtitleTrack.offsetWidth;
                const dxPercent = (dx / containerWidth) * 100;
                
                // Snapping Parameters
                const snapThresholdSeconds = (10 / containerWidth) * duration; // Snap if within 10 pixels
                const snapTargets = [...(window.markers || [])];
                window.subtitles.forEach(s => {
                    if (s.id !== sub.id) {
                        snapTargets.push(s.start);
                        snapTargets.push(s.end);
                    }
                });

                const findSnapTime = (targetTime) => {
                    const nearest = snapTargets.reduce((prev, curr) => {
                        return (Math.abs(curr - targetTime) < Math.abs(prev - targetTime) ? curr : prev);
                    }, Infinity);
                    return Math.abs(nearest - targetTime) < snapThresholdSeconds ? nearest : targetTime;
                };

                if (isResizing) {
                    if (handleType === 'left') {
                        const rawNewLeft = startLeft + dxPercent;
                        let newStartTime = (rawNewLeft / 100) * duration;
                        newStartTime = findSnapTime(newStartTime);
                        
                        const newLeft = (newStartTime / duration) * 100;
                        const newWidth = startWidth - (newLeft - startLeft);
                        
                        if (newWidth > 0.1) {
                            // Check collision on current track for resize
                            if (!window.hasCollision(sub.id, sub.track, newStartTime, sub.end)) {
                                block.style.left = `${newLeft}%`;
                                block.style.width = `${newWidth}%`;
                                sub.start = newStartTime;
                            }
                        }
                    } else {
                        const rawNewWidth = startWidth + dxPercent;
                        let newEndTime = ((startLeft + rawNewWidth) / 100) * duration;
                        newEndTime = findSnapTime(newEndTime);
                        
                        const newWidth = (newEndTime / duration) * 100 - startLeft;
                        if (newWidth > 0.1) {
                            // Check collision on current track for resize
                            if (!window.hasCollision(sub.id, sub.track, sub.start, newEndTime)) {
                                block.style.width = `${newWidth}%`;
                                sub.end = newEndTime;
                            }
                        }
                    }
                } else if (isDraggingBlock) {
                    const deltaTime = (dxPercent / 100) * duration;
                    const deltaTrack = Math.round(dy / rowHeight);

                    // Validation Step: Can the WHOLE group move to these coordinates?
                    let canMoveHorizontal = true;
                    let canMoveVertical = true;

                    window.groupInitialStates.forEach(state => {
                        const blockDur = state.end - state.start;
                        const potS = state.start + deltaTime;
                        const potT = state.track + deltaTrack;
                        
                        // Check horizontal move validity
                        if (window.hasCollision(state.id, state.track, potS, potS + blockDur, window.selectedSubtitleIds)) {
                            canMoveHorizontal = false;
                        }
                        // Check vertical move validity (check against potential horizontal if horizontal was valid)
                        if (window.hasCollision(state.id, potT, state.start, state.end, window.selectedSubtitleIds)) {
                            canMoveVertical = false;
                        }
                    });

                    const finalDTime = canMoveHorizontal ? deltaTime : 0;
                    const finalDTrack = canMoveVertical ? deltaTrack : 0;

                    // Update ALL selected segments
                    window.groupInitialStates.forEach(state => {
                        const groupSub = window.subtitles.find(s => s.id === state.id);
                        if (!groupSub) return;

                        const blockDur = state.end - state.start;
                        let newS = state.start + finalDTime;
                        
                        // Snapping for primary sub only
                        if (groupSub.id === sub.id && canMoveHorizontal) {
                            const snappedS = findSnapTime(newS);
                            const snappedE = findSnapTime(newS + blockDur);
                            if (snappedS !== newS) newS = snappedS;
                            else if (snappedE !== (newS + blockDur)) newS = snappedE - blockDur;
                        }

                        if (newS < 0) newS = 0;
                        if (newS + blockDur > duration) newS = duration - blockDur;

                        let targetTrack = Math.max(0, state.track + finalDTrack);

                        // Update sub object
                        groupSub.start = newS;
                        groupSub.end = newS + blockDur;
                        groupSub.track = targetTrack;

                        // Update DOM block for this sub
                        const subBlock = window.subtitleTrack.querySelector(`.track-block[data-id="${groupSub.id}"]`);
                        if (subBlock) {
                            subBlock.style.left = `${(groupSub.start / duration) * 100}%`;
                            subBlock.style.top = `${targetTrack * rowHeight + 3}px`;
                            // Update duration text
                            const durEl = subBlock.querySelector('.track-duration');
                            if (durEl) durEl.textContent = `${(groupSub.end - groupSub.start).toFixed(2)}s`;
                        }
                    });
                }
                if (window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
                if (window.syncJassub) window.syncJassub();
            };

            const onMouseUp = () => {
                if (isResizing || isDraggingBlock) {
                    isResizing = false;
                    isDraggingBlock = false;
                    document.removeEventListener('mousemove', onMouseMove);
                    document.removeEventListener('mouseup', onMouseUp);
                    
                    // Re-render the track to handle potential new overlaps
                    this.render();
                    if (window.renderSubtitleList) window.renderSubtitleList();
                    if (window.syncJassub) window.syncJassub();
                    if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
                }
            };

            block.addEventListener('mousedown', (e) => {
                 onMouseDown(e);
                 if (window.syncJassub) window.syncJassub(); // Refresh on selection click
            });
            
            window.subtitleTrack.appendChild(block);
        });

        // Update container height: tracks + add-track button row
        window.subtitleTrack.style.height = `${(totalTracks + 1) * rowHeight}px`;
    }
};

window.renderSubtitleTrack = window.SubtitleTrackRenderer.render.bind(window.SubtitleTrackRenderer);
