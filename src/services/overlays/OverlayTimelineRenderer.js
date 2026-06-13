if (!window.OverlayManager) window.OverlayManager = {};

Object.assign(window.OverlayManager, {
    renderList() {
        const list = document.getElementById('overlay-timeline-list');
        if (!list) return;

        if (this.overlays.length === 0) {
            list.innerHTML = `<div class="help-text-mini" style="text-align:center; padding: 15px; opacity:0.5;">Empty timeline.</div>`;
            return;
        }

        list.innerHTML = '';
        this.overlays.forEach(ov => {
            const item = document.createElement('div');
            item.className = `overlay-list-item ${ov.id === this.selectedId ? 'active' : ''}`;
            
            const timeStr = `${ov.start.toFixed(1)}s - ${ov.end.toFixed(1)}s`;
            
            item.innerHTML = `
                <div class="ov-item-preview"><img src="${ov.path}"></div>
                <div class="ov-item-info">
                   <div class="ov-item-name">${ov.name}</div>
                   <div class="ov-item-time">${timeStr}</div>
                </div>
                <div class="ov-item-actions">
                    <button class="ov-delete-btn" title="Remove instance">×</button>
                </div>
            `;

            item.addEventListener('click', (e) => {
                const isDelete = e.target.classList.contains('ov-delete-btn');

                if (isDelete) {
                    this.removeOverlay(ov.id);
                } else {
                    this.selectedId = ov.id;
                    this.renderList();
                    this.renderTimeline();
                    if (this._showProps) this._showProps(ov);
                    
                    if (window.wavesurfer) {
                        window.wavesurfer.setTime(ov.start);
                        if (window.mainVideo) window.mainVideo.currentTime = ov.start;
                    }
                }
            });

            list.appendChild(item);
        });
    },

    renderTimeline() {
        const track = document.getElementById('overlay-track');
        if (!track) return;

        const duration = (window.getProjectDuration && window.getProjectDuration()) || (window.wavesurfer && window.wavesurfer.getDuration()) || 0;
        const timelineWidth = (window.getTimelineWidth && window.getTimelineWidth()) || 0;
        if (timelineWidth > 0) {
            track.style.width = `${timelineWidth}px`;
            const wrapper = track.parentElement;
            if (wrapper && wrapper.classList.contains('track-container')) {
                wrapper.style.width = `${timelineWidth}px`;
            }
        }

        track.innerHTML = '';
        if (duration <= 0) return;

        const rowHeight = 40;
        const maxOverlayTrack = this.overlays.length > 0 ? Math.max(...this.overlays.map(ov => ov.track || 0)) : 0;
        const totalTracks = Math.max(2, maxOverlayTrack + 1);

        const h = (totalTracks + 0.5) * rowHeight;
        track.style.height = `${h}px`;
        const container = document.getElementById('overlay-track-container');
        if (container) container.style.height = `${h}px`;

        for (let t = 0; t < totalTracks; t++) {
            const label = document.createElement('div');
            label.className = 'ov-track-label';
            label.textContent = `O${t + 1}`;
            label.style.top = `${t * rowHeight}px`;
            track.appendChild(label);

            const row = document.createElement('div');
            row.className = 'ov-track-row';
            track.appendChild(row);
        }

        this.overlays.forEach(ov => {
            const block = document.createElement('div');
            const hasKfs = ov.keyframes && ov.keyframes.length > 0;
            block.className = `ov-block ${ov.id === this.selectedId ? 'active' : ''} ${hasKfs ? 'has-keyframes' : ''}`;
            
            const trackIndex = ov.track || 0;
            const left = (ov.start / duration) * 100;
            const width = ((ov.end - ov.start) / duration) * 100;
            
            block.style.left = `${left}%`;
            block.style.width = `${width}%`;
            block.style.top = `${trackIndex * rowHeight + 3}px`;
            const nameSpan = document.createElement('span');
            nameSpan.textContent = ov.name;
            nameSpan.style.pointerEvents = 'none';
            nameSpan.style.flex = '1';
            nameSpan.style.overflow = 'hidden';
            nameSpan.style.textOverflow = 'ellipsis';
            block.appendChild(nameSpan);
            block.title = `${ov.name} (${ov.start.toFixed(2)}s - ${ov.end.toFixed(2)}s)`;

            const leftHandle = document.createElement('div');
            leftHandle.className = 'resize-handle handle-left';
            const rightHandle = document.createElement('div');
            rightHandle.className = 'resize-handle handle-right';
            block.appendChild(leftHandle);
            block.appendChild(rightHandle);

            if (ov.keyframes && ov.keyframes.length > 0) {
                const blockDuration = ov.end - ov.start;
                
                ov.keyframes.forEach((kf, idx) => {
                    if (blockDuration <= 0) return;
                    const kfPos = (kf.timeOffset / blockDuration) * 100;
                    
                    const diamond = document.createElement('div');
                    diamond.className = 'ov-kf-diamond';
                    diamond.style.left = `${kfPos}%`;
                    diamond.title = `Keyframe #${idx + 1} at +${kf.timeOffset.toFixed(2)}s`;
                    diamond.textContent = idx + 1;
                    diamond.style.zIndex = '1000';
                    
                    diamond.onmousedown = (e) => {
                        if (e.button === 2) { 
                            e.stopPropagation();
                            this.removeKeyframe(ov.id, kf.timeOffset);
                        }
                    };
                    diamond.oncontextmenu = (e) => e.preventDefault();
                    block.appendChild(diamond);
                });
            }

            let isDragging = false;
            let isResizing = false;
            let handleType = null;
            let startX = 0;
            let startY = 0;
            let startStart = 0;
            let startEnd = 0;
            let startTrack = 0;

            const onMouseDown = (e) => {
                e.stopPropagation();
                this.selectedId = ov.id;
                this.renderList();
                if (this._showProps) this._showProps(ov);
                
                const overlayTabBtn = document.querySelector('button[data-tab="overlay-tab"]');
                if (overlayTabBtn) overlayTabBtn.click();

                if (window.wavesurfer) {
                    const rect = track.getBoundingClientRect();
                    const x = e.clientX - rect.left;
                    const duration = window.wavesurfer.getDuration();
                    const time = (x / rect.width) * duration;
                    const safeTime = Math.max(0, Math.min(duration, time));
                    window.wavesurfer.setTime(safeTime);
                    if (window.mainVideo) window.mainVideo.currentTime = safeTime;
                }

                startX = e.clientX;
                startY = e.clientY;
                startStart = ov.start;
                startEnd = ov.end;
                startTrack = ov.track || 0;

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
                if (!isDragging && !isResizing) return;

                const deltaX = e.clientX - startX;
                const deltaY = e.clientY - startY;
                const trackWidth = track.offsetWidth - 30;
                const deltaT = (deltaX / trackWidth) * duration;

                if (isDragging) {
                    let newStart = startStart + deltaT;
                    let newEnd = startEnd + deltaT;
                    
                    if (newStart < 0) {
                        newEnd -= newStart;
                        newStart = 0;
                    }
                    if (newEnd > duration) {
                        newStart -= (newEnd - duration);
                        newEnd = duration;
                    }

                    const trackDelta = Math.round(deltaY / rowHeight);
                    let targetTrack = Math.max(0, startTrack + trackDelta);

                    if (this.hasCollision(ov.id, targetTrack, newStart, newEnd)) {
                        for (let t = 0; t < 50; t++) {
                            if (!this.hasCollision(ov.id, t, newStart, newEnd)) {
                                targetTrack = t;
                                break;
                            }
                        }
                    }

                    ov.start = newStart;
                    ov.end = newEnd;
                    ov.track = targetTrack;
                } else if (isResizing) {
                    if (handleType === 'left') {
                        let newStart = Math.min(startStart + deltaT, ov.end - 0.1);
                        newStart = Math.max(0, newStart);
                        if (!this.hasCollision(ov.id, ov.track, newStart, ov.end)) {
                            ov.start = newStart;
                        }
                    } else {
                        let newEnd = Math.max(startEnd + deltaT, ov.start + 0.1);
                        newEnd = Math.min(duration, newEnd);
                        if (!this.hasCollision(ov.id, ov.track, ov.start, newEnd)) {
                            ov.end = newEnd;
                        }
                    }
                }

                const newLeft = (ov.start / duration) * 100;
                const newWidth = ((ov.end - ov.start) / duration) * 100;
                block.style.left = `${newLeft}%`;
                block.style.width = `${newWidth}%`;
                block.title = `${ov.name} (${ov.start.toFixed(2)}s - ${ov.end.toFixed(2)}s)`;
                
                if (this.renderCanvas) this.renderCanvas(this.currentTime);
                if (this._showProps) this._showProps(ov);
            };

            const onMouseUp = () => {
                isDragging = false;
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                this.renderList();
                this.renderTimeline();
                if (this.onUpdate) this.onUpdate(this.overlays);
            };

            block.addEventListener('mousedown', onMouseDown);
            track.appendChild(block);
        });

        track.onmousedown = (e) => {
            if (e.target === track) {
                this.deselect();
            }
        };
    }
});
