class OverlayManager {
    constructor() {
        this.overlays = [];
        this.selectedId = null;
        this.onUpdate = null; // Callback for renderer to sync state
        this.onSelect = null;
        this.onDrag = null;
        this.onChange = null; // New callback for sync
        this.onDeselect = null; // New callback for clearing external selections
        this.library = [];
        this.currentTime = 0;
        this.ui = {}; // Cache for property inputs
        this._selectedListenersId = null; // Track which overlay has listeners attached
        this.selectedLibId = null; // Track selection in the asset library
        this.stagedProps = {}; // { overlayId: { x, y, scale... } } - Uncommitted edits
        
        // Auto-map local project assets
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.autoMapLocalAssets());
        } else {
            this.autoMapLocalAssets();
        }
    }

    _ensureUICached() {
        if (this.ui.panel) return;
        this.ui = {
            panel: document.getElementById('overlay-props-panel'),
            scale: document.getElementById('overlay-scale'),
            opacity: document.getElementById('overlay-opacity'),
            posX: document.getElementById('overlay-pos-x'),
            posXSlider: document.getElementById('overlay-pos-x-slider'),
            posY: document.getElementById('overlay-pos-y'),
            posYSlider: document.getElementById('overlay-pos-y-slider'),
            rotation: document.getElementById('overlay-rotation'),
            rotationSlider: document.getElementById('overlay-rotation-slider'),
            start: document.getElementById('overlay-start'),
            end: document.getElementById('overlay-end')
        };
    }

    async importToLibrary() {
        console.log('[OverlayManager] importToLibrary called');
        const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
        if (!ipc) {
            console.error('[OverlayManager] ipcRenderer not found!');
            return;
        }
        console.log('[OverlayManager] Invoking open-bg-image...');
        const filePaths = await ipc.invoke('open-bg-image', true); // Support multiple?
        console.log('[OverlayManager] open-bg-image result:', filePaths);
        
        if (!filePaths || filePaths.length === 0) {
            console.log('[OverlayManager] No files selected or canceled');
            return;
        }
        
        const paths = Array.isArray(filePaths) ? filePaths : [filePaths];

        paths.forEach(filePath => {
            const id = 'lib_' + Date.now() + Math.random().toString(36).substr(2, 5);
            const name = filePath.split(/[\\/]/).pop();
            
            this.library.push({
                id,
                path: filePath,
                name: name
            });
        });

        this.renderLibrary();
    }

    instantiateFromLibrary(libId) {
        const template = this.library.find(l => l.id === libId);
        if (!template) return;

        const id = 'ov_' + Date.now();
        const start = this.currentTime;
        const end = this.currentTime + 1.0;

        // 💎 Find first available track (no overlap)
        let targetTrack = 0;
        while (this.hasCollision(id, targetTrack, start, end)) {
            targetTrack++;
        }

        const newOverlay = {
            id,
            path: template.path,
            name: template.name,
            x: 50,
            y: 50,
            scale: 100,
            opacity: 100,
            rotation: 0,
            start,
            end,
            track: targetTrack,
            keyframes: []
        };

        this.overlays.push(newOverlay);
        this.selectedId = id;
        this.renderList();
        this.renderTimeline();
        this.renderCanvas(this.currentTime);
        this._showProps(newOverlay);
        
        if (this.onSelect) this.onSelect(newOverlay);
        if (this.onUpdate) this.onUpdate(this.overlays);
        this._save();
    }

    removeFromLibrary(libId) {
        this.library = this.library.filter(l => l.id !== libId);
        this.renderLibrary();
    }

    deselect() {
        if (this.selectedId) {
            delete this.stagedProps[this.selectedId];
        }
        this.selectedId = null;
        this.renderList();
        this.renderTimeline();
        this.renderCanvas(this.currentTime);
        this._hideProps();
        if (this.onDeselect) this.onDeselect();
        this._save();
    }

    hasCollision(id, track, start, end) {
        return this.overlays.some(ov => {
            if (ov.id === id) return false;
            if ((ov.track || 0) !== track) return false;
            // Overlap check
            return start < ov.end && end > ov.start;
        });
    }

    removeOverlay(id) {
        this.overlays = this.overlays.filter(ov => ov.id !== id);
        if (this.selectedId === id) {
            this.selectedId = null;
            this._hideProps();
        }
        this.renderList();
        this.renderTimeline();
        this.renderCanvas(this.currentTime);
        if (this.onUpdate) this.onUpdate(this.overlays);
        this._save();
    }

    updateOverlay(id, props) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            const duration = ov.end - ov.start;
            let timeOffset = this.currentTime - ov.start;
            
            console.log(`[OverlayManager] updateOverlay (Manual) | id: ${id} | offset: ${timeOffset.toFixed(3)}s | props:`, props);

            // 💡 Boundary Snapping: 
            // Snapping to frame-level precision (0.02s)
            if (timeOffset < 0.02) timeOffset = 0;
            if (Math.abs(timeOffset - duration) < 0.02) timeOffset = duration;

            if (timeOffset === 0) {
                console.log(`[OverlayManager] Updating BASE props at start`);
                Object.assign(ov, props);
                this._save();
            } else {
                // 🛑 MANUAL MODE: Do not create keyframe. Stage for preview only.
                console.log(`[OverlayManager] Staging props for preview at ${timeOffset.toFixed(3)}s`);
                if (!this.stagedProps[id]) this.stagedProps[id] = {};
                Object.assign(this.stagedProps[id], props);
            }

            this.renderTimeline();
            this.renderCanvas(this.currentTime);
            this._showProps(ov); // Refresh internal sliders
            if (this.onUpdate) this.onUpdate(this.overlays);
            if (this.onChange) this.onChange(ov);
        }
    }

    commitStaging(id) {
        if (!id || !this.stagedProps[id]) return;
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            console.log(`[OverlayManager] Committing staged props to base for ${id}:`, this.stagedProps[id]);
            Object.assign(ov, this.stagedProps[id]);
            delete this.stagedProps[id];
            this._save();
        }
    }

    clearStaging(id) {
        if (id) {
            delete this.stagedProps[id];
        } else {
            this.stagedProps = {};
        }
    }

    load(overlays) {
        console.log(`[OverlayManager] Loading ${overlays ? overlays.length : 0} items from persistence`);
        if (!overlays || !Array.isArray(overlays)) return;
        // Harden: Filter out any null/undefined or non-object junk that might have snuck in via race conditions
        this.overlays = overlays.filter(ov => ov && typeof ov === 'object' && ov.id);
        console.log(`[OverlayManager] Hydrated ${this.overlays.length} sanitized overlays`);
        
        this.renderList();
        this.renderTimeline();
        this.renderCanvas(this.currentTime);
    }

    addKeyframeAtCurrentTime(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            const duration = ov.end - ov.start;
            let timeOffset = this.currentTime - ov.start;
            
            console.log(`[OverlayManager] Manual Pin | id: ${id} | offset: ${timeOffset.toFixed(3)}s`);

            // 💡 Boundary Snapping:
            if (timeOffset < 0.02) timeOffset = 0;
            if (Math.abs(timeOffset - duration) < 0.02) timeOffset = duration;

            // Relaxed Guard: allow slight overshoot
            if (timeOffset < -0.05 || timeOffset > (duration + 0.05)) return;

            if (!ov.keyframes) ov.keyframes = [];
            
            // 💡 COMMIT Logic:
            // 1. Capture absolute current state (interpolated)
            const currentState = KeyframeEngine.getInterpolatedState(ov, this.currentTime);
            // 2. Merge with any STAGED props
            const finalState = {
                ...currentState,
                ...(this.stagedProps[id] || {})
            };
            
            // Find existing or create new
            let kf = ov.keyframes.find(k => Math.abs(k.timeOffset - timeOffset) < 0.05);
            if (kf) {
                console.log(`[OverlayManager] Pinning to EXISTING keyframe`);
                Object.assign(kf, finalState);
                kf.timeOffset = timeOffset; // Ensure snap position
            } else {
                console.log(`[OverlayManager] Pinning to NEW keyframe`);
                ov.keyframes.push({
                    ...finalState,
                    timeOffset: timeOffset // Force the intentional offset to win
                });
                ov.keyframes.sort((a,b) => a.timeOffset - b.timeOffset);
            }

            // Flush staging
            delete this.stagedProps[id];

            this.renderTimeline();
            this.renderCanvas(this.currentTime);
            this._save();
        }
    }

    getLiveProps(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (!ov) return null;

        // 1. Get base/interpolated state
        const baseState = KeyframeEngine.getInterpolatedState(ov, this.currentTime);

        // 2. Overlay with staging
        return {
            ...baseState,
            ...(this.stagedProps[id] || {})
        };
    }

    clearKeyframes(id) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov) {
            ov.keyframes = [];
            this.renderTimeline();
            this.renderCanvas(this.currentTime);
            this._save();
        }
    }

    removeKeyframe(id, timeOffset) {
        const ov = this.overlays.find(o => o.id === id);
        if (ov && ov.keyframes) {
            ov.keyframes = ov.keyframes.filter(k => Math.abs(k.timeOffset - timeOffset) > 0.05);
            this.renderTimeline();
            this.renderCanvas(this.currentTime);
            this._save();
        }
    }

    _save() {
        if (window.ipcRenderer) {
            // Sanitize before saving to ensure we never commit corrupted/null state
            const sanitized = this.overlays.filter(ov => ov && typeof ov === 'object' && ov.id);
            console.log(`[OverlayManager] Triggering save for ${sanitized.length} overlays`);
            window.ipcRenderer.invoke('save-mg-overlays', sanitized);
        }
    }

    async autoMapLocalAssets() {
        try {
            if (!window.ipcRenderer) return;
            const files = await window.ipcRenderer.invoke('scan-overlays');
            this.library = files.map(f => ({
                id: f.name,
                name: f.name,
                path: f.path
            }));
            this.renderLibrary();
        } catch (e) {
            console.error('Auto-map failed', e);
        }
    }

    renderLibrary() {
        const libraryContainer = document.getElementById('overlay-library');
        if (!libraryContainer) return;

        // Sync existence of 'Add To Timeline' button based on selection
        const addBtn = document.getElementById('add-selected-overlay-btn');
        if (addBtn) {
            addBtn.style.display = this.selectedLibId ? 'block' : 'none';
        }

        if (this.library.length === 0) {
            libraryContainer.innerHTML = `<div class="help-text-mini" style="text-align:center; padding: 15px; opacity:0.5;">No assets imported.</div>`;
            return;
        }

        libraryContainer.innerHTML = '';
        this.library.forEach(asset => {
            const isSelected = this.selectedLibId === asset.id;
            const tile = document.createElement('div');
            tile.className = `ov-lib-tile ${isSelected ? 'selected' : ''}`;
            tile.title = asset.name; // Tooltip for full name
            
            tile.innerHTML = `
                <img src="${asset.path}" class="ov-lib-tile-img">
            `;

            tile.onclick = (e) => {
                e.stopPropagation();
                // Toggle selection
                this.selectedLibId = isSelected ? null : asset.id;
                this.renderLibrary();
            };

            // Double click to add immediately
            tile.ondblclick = (e) => {
                e.stopPropagation();
                this.selectedLibId = asset.id;
                this.addSelectedToTimeline();
            };

            libraryContainer.appendChild(tile);
        });
    }

    addSelectedToTimeline() {
        if (!this.selectedLibId) return;
        this.instantiateFromLibrary(this.selectedLibId);
    }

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
                const isAdd = e.target.classList.contains('ov-add-btn');

                if (isDelete) {
                    this.removeOverlay(ov.id);
                } else {
                    this.selectedId = ov.id;
                    this.renderList();
                    this.renderTimeline();
                    this._showProps(ov);
                    
                    // Sync playhead like subtitles
                    if (window.wavesurfer) {
                        window.wavesurfer.setTime(ov.start);
                        if (window.mainVideo) window.mainVideo.currentTime = ov.start;
                    }
                }
            });

            list.appendChild(item);
        });
    }

    renderTimeline() {
        const track = document.getElementById('overlay-track');
        if (!track) return;

        // Sync track width with main timeline
        const duration = (window.getProjectDuration && window.getProjectDuration()) || (window.wavesurfer && window.wavesurfer.getDuration()) || 0;
        const timelineWidth = (window.getTimelineWidth && window.getTimelineWidth()) || 0;
        if (timelineWidth > 0) {
            track.style.width = `${timelineWidth}px`;
            // Ensure any wrapper also matches if it exists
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

        // Explicit Height Sync: Add buffer for UI/Scrollbars
        const h = (totalTracks + 0.5) * rowHeight;
        track.style.height = `${h}px`;
        const container = document.getElementById('overlay-track-container');
        if (container) container.style.height = `${h}px`;

        // Render Track Rows & Labels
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

            // Handles
            const leftHandle = document.createElement('div');
            leftHandle.className = 'resize-handle handle-left';
            const rightHandle = document.createElement('div');
            rightHandle.className = 'resize-handle handle-right';
            block.appendChild(leftHandle);
            block.appendChild(rightHandle);

            // 💎 Keyframe Diamonds
            if (ov.keyframes && ov.keyframes.length > 0) {
                const blockDuration = ov.end - ov.start;
                console.log(`[OverlayManager] RENDER: ${ov.id} has ${ov.keyframes.length} keyframes.`);
                
                ov.keyframes.forEach((kf, idx) => {
                    if (blockDuration <= 0) return;
                    const kfPos = (kf.timeOffset / blockDuration) * 100;
                    
                    const diamond = document.createElement('div');
                    diamond.className = 'ov-kf-diamond';
                    diamond.style.left = `${kfPos}%`;
                    diamond.title = `Keyframe #${idx + 1} at +${kf.timeOffset.toFixed(2)}s`;
                    diamond.textContent = idx + 1; // Visual index
                    diamond.style.zIndex = '1000'; // Final forced elevation
                    
                    console.log(`  -> Drawing Diamond #${idx + 1} at ${kfPos.toFixed(1)}% (offset: ${kf.timeOffset.toFixed(2)}s)`);

                    diamond.onmousedown = (e) => {
                        if (e.button === 2) { // Right Click
                            e.stopPropagation();
                            this.removeKeyframe(ov.id, kf.timeOffset);
                        }
                    };
                    diamond.oncontextmenu = (e) => e.preventDefault();
                    block.appendChild(diamond);
                });
                console.log(`[OverlayManager] Block ${ov.id} total children count: ${block.children.length}`);
            }

            // Interaction State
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
                this._showProps(ov);
                
                // Switch to Overlay tab
                const overlayTabBtn = document.querySelector('button[data-tab="overlay-tab"]');
                if (overlayTabBtn) overlayTabBtn.click();

                // Sync playhead to click position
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
                const trackWidth = track.offsetWidth - 30; // 30 is the label offset
                const deltaT = (deltaX / trackWidth) * duration;

                if (isDragging) {
                    let newStart = startStart + deltaT;
                    let newEnd = startEnd + deltaT;
                    
                    // Constraints
                    if (newStart < 0) {
                        newEnd -= newStart;
                        newStart = 0;
                    }
                    if (newEnd > duration) {
                        newStart -= (newEnd - duration);
                        newEnd = duration;
                    }

                    // Vertical Track Dragging (Initial Target)
                    const trackDelta = Math.round(deltaY / rowHeight);
                    let targetTrack = Math.max(0, startTrack + trackDelta);

                    // 💎 Collision Avoidance (Track Jumping)
                    if (this.hasCollision(ov.id, targetTrack, newStart, newEnd)) {
                        // Find first available track
                        let found = false;
                        for (let t = 0; t < 50; t++) { // check up to 50 tracks
                            if (!this.hasCollision(ov.id, t, newStart, newEnd)) {
                                targetTrack = t;
                                found = true;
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

                // Visual Update (Fast)
                const newLeft = (ov.start / duration) * 100;
                const newWidth = ((ov.end - ov.start) / duration) * 100;
                block.style.left = `${newLeft}%`;
                block.style.width = `${newWidth}%`;
                block.title = `${ov.name} (${ov.start.toFixed(2)}s - ${ov.end.toFixed(2)}s)`;
                
                this.renderCanvas(this.currentTime);
                this._showProps(ov);
            };

            const onMouseUp = () => {
                isDragging = false;
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                this.renderList();
                this.renderTimeline(); // Full sync
                if (this.onUpdate) this.onUpdate(this.overlays);
            };

            block.addEventListener('mousedown', onMouseDown);
            track.appendChild(block);
        });

        // Click track background to deselect
        track.onmousedown = (e) => {
            if (e.target === track) {
                this.deselect();
            }
        };
    }

    renderCanvas(currentTime) {
        this.currentTime = currentTime;
        const layer = document.getElementById('overlay-layer');
        if (!layer) return;
        
        // Also sync timeline if we aren't already (e.g. on playback)
        // But maybe too heavy to do every frame? Let's keep it manual or on selection change.
        // Actually, for temporal visibility, canvas is enough. Timeline only changes on add/remove/edit.

        layer.innerHTML = '';
        
        // Click canvas background to deselect
        layer.onmousedown = (e) => {
            if (e.target === layer) {
                this.deselect();
            }
        };
// ... (rest of renderCanvas)
        // Sort by track descending to ensure higher UI tracks (O1) are rendered last (on top)
        const sortedOverlays = [...this.overlays].sort((a,b) => (b.track || 0) - (a.track || 0));
        sortedOverlays.forEach(ov => {
            // Temporal Filter
            if (currentTime < ov.start || currentTime > ov.end) return;

            const img = document.createElement('img');
            img.src = ov.path;
            img.className = 'overlay-instance';
            img.dataset.id = ov.id;
            
            // 💎 Keyframe Interpolation
            const state = KeyframeEngine.getInterpolatedState(ov, currentTime);
            
            // 💡 STAGING Overlay: Apply uncommitted staged edits on top
            if (this.stagedProps[ov.id]) {
                Object.assign(state, this.stagedProps[ov.id]);
            }

            // Apply properties
            img.style.left = `${state.x}%`;
            img.style.top = `${state.y}%`;
            img.style.transform = `translate(-50%, -50%) scale(${state.scale / 100}) rotate(${state.rotation}deg)`;
            img.style.opacity = state.opacity / 100;
            
            if (ov.id === this.selectedId) {
                img.classList.add('selected');
            }

            // Canvas Dragging (X/Y)
            let isDraggingXY = false;
            let startMouseX, startMouseY, startX, startY;

            img.onmousedown = (e) => {
                e.stopPropagation();
                e.preventDefault();
                this.selectedId = ov.id;
                this.renderList();
                this.renderTimeline();
                this._showProps(ov);
                if (this.onSelect) this.onSelect(ov);
                
                isDraggingXY = true;
                const layerRect = layer.getBoundingClientRect();

                let rafId = null;

                const onMouseMoveXY = (ev) => {
                    if (!isDraggingXY) return;
                    
                    const targetX = Math.max(0, Math.min(100, ((ev.clientX - layerRect.left) / layerRect.width) * 100));
                    const targetY = Math.max(0, Math.min(100, ((ev.clientY - layerRect.top) / layerRect.height) * 100));
                    
                    // ❗ REFACTORED: Use updateOverlay to trigger keyframing/logic
                    this.updateOverlay(ov.id, { x: targetX, y: targetY });
                    
                    // Direct Visual Update (Highest Priority)
                    if (rafId) cancelAnimationFrame(rafId);
                    rafId = requestAnimationFrame(() => {
                        img.style.left = `${ov.x}%`;
                        img.style.top = `${ov.y}%`;
                        this._showProps(ov, true); // True = skip listener re-binding
                        if (this.onDrag) this.onDrag(ov);
                    });
                };

                const onMouseUpXY = () => {
                    if (isDraggingXY) {
                        const timeOffset = this.currentTime - ov.start;
                        
                        // 💎 SMART COMMIT: Persist the drag as either a base prop or a keyframe
                        if (ov.keyframes && ov.keyframes.length > 0 && timeOffset > 0.05) {
                            console.log(`[OverlayManager] Committing drag as KEYFRAME for ${ov.id}`);
                            this.addKeyframeAtCurrentTime(ov.id);
                        } else {
                            console.log(`[OverlayManager] Committing drag as BASE PROP for ${ov.id}`);
                            this.commitStaging(ov.id);
                        }
                    }

                    isDraggingXY = false;
                    if (rafId) cancelAnimationFrame(rafId);
                    document.removeEventListener('mousemove', onMouseMoveXY);
                    document.removeEventListener('mouseup', onMouseUpXY);
                    if (this.onUpdate) this.onUpdate(this.overlays);
                };

                document.addEventListener('mousemove', onMouseMoveXY);
                document.addEventListener('mouseup', onMouseUpXY);
            };

            layer.appendChild(img);
        });
    }

    _showProps(ov, skipListeners = false) {
        this._ensureUICached();
        if (!this.ui.panel) return;
        this.ui.panel.style.display = 'block';

        // 💎 Use LIVE state (interpolated + staged)
        const state = this.getLiveProps(ov.id) || ov;

        // Clear any old animation highlights since we just selected a new overlay
        document.querySelectorAll('.ov-anim-btn').forEach(b => b.classList.remove('active'));

        // Update Values (Only if not being edited)
        const isFocused = (el) => document.activeElement === el;

        if (this.ui.scale && !isFocused(this.ui.scale)) this.ui.scale.value = state.scale;
        if (this.ui.opacity && !isFocused(this.ui.opacity)) this.ui.opacity.value = state.opacity;
        
        if (this.ui.posX && !isFocused(this.ui.posX)) this.ui.posX.value = (state.x || 50).toFixed(1);
        if (this.ui.posXSlider && !isFocused(this.ui.posXSlider)) this.ui.posXSlider.value = Math.round(state.x || 50);
        
        if (this.ui.posY && !isFocused(this.ui.posY)) this.ui.posY.value = (state.y || 50).toFixed(1);
        if (this.ui.posYSlider && !isFocused(this.ui.posYSlider)) this.ui.posYSlider.value = Math.round(state.y || 50);
        
        if (this.ui.rotation && !isFocused(this.ui.rotation)) this.ui.rotation.value = Math.round(state.rotation || 0);
        if (this.ui.rotationSlider && !isFocused(this.ui.rotationSlider)) this.ui.rotationSlider.value = Math.round(state.rotation || 0);
        
        if (this.ui.start && !isFocused(this.ui.start)) this.ui.start.value = ov.start.toFixed(2);
        if (this.ui.end && !isFocused(this.ui.end)) this.ui.end.value = ov.end.toFixed(2);

        if (skipListeners) return;
        if (this._selectedListenersId === ov.id) return; // Already bound

        // Binding Listeners (Only when selection changes)
        this._selectedListenersId = ov.id;

        if (this.ui.scale) this.ui.scale.oninput = (e) => this.updateOverlay(ov.id, { scale: parseInt(e.target.value) || 100 });
        if (this.ui.opacity) this.ui.opacity.oninput = (e) => this.updateOverlay(ov.id, { opacity: parseInt(e.target.value) || 100 });
        
        if (this.ui.posX) this.ui.posX.oninput = (e) => {
            const val = parseFloat(e.target.value) || 0;
            this.updateOverlay(ov.id, { x: val });
            if (this.ui.posXSlider) this.ui.posXSlider.value = Math.round(val);
        };
        if (this.ui.posXSlider) this.ui.posXSlider.oninput = (e) => {
            const val = parseFloat(e.target.value);
            this.updateOverlay(ov.id, { x: val });
            if (this.ui.posX) this.ui.posX.value = val.toFixed(1);
        };

        if (this.ui.posY) this.ui.posY.oninput = (e) => {
            const val = parseFloat(e.target.value) || 0;
            this.updateOverlay(ov.id, { y: val });
            if (this.ui.posYSlider) this.ui.posYSlider.value = Math.round(val);
        };
        if (this.ui.posYSlider) this.ui.posYSlider.oninput = (e) => {
            const val = parseFloat(e.target.value);
            this.updateOverlay(ov.id, { y: val });
            if (this.ui.posY) this.ui.posY.value = val.toFixed(1);
        };

        if (this.ui.rotation) this.ui.rotation.oninput = (e) => {
            const val = parseInt(e.target.value) || 0;
            this.updateOverlay(ov.id, { rotation: val });
            if (this.ui.rotationSlider) this.ui.rotationSlider.value = val;
        };
        if (this.ui.rotationSlider) this.ui.rotationSlider.oninput = (e) => {
            const val = parseInt(e.target.value);
            this.updateOverlay(ov.id, { rotation: val });
            if (this.ui.rotation) this.ui.rotation.value = val;
        };

        if (this.ui.start) this.ui.start.oninput = (e) => {
             this.updateOverlay(ov.id, { start: parseFloat(e.target.value) || 0 });
             this.renderList();
        };
        if (this.ui.end) this.ui.end.oninput = (e) => {
             this.updateOverlay(ov.id, { end: parseFloat(e.target.value) || 0 });
             this.renderList();
        };
    }

    _hideProps() {
        const panel = document.getElementById('overlay-props-panel');
        if (panel) panel.style.display = 'none';
    }
}

window.OverlayManager = new OverlayManager();
