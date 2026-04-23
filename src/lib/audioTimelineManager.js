class AudioTimelineManager {
    constructor() {
        this.segments = [];
        this.selectedId = null;
        this.currentTime = 0;
        this.onUpdate = null; 
        this.audioPool = new Map();
        this.trackCount = 3;
    }

    init() {
        console.log('[AudioTimelineManager] Initialization');
        this.initDragAndDrop();
    }

    initDragAndDrop() {
        // We listen for drops on each track lane
        for (let i = 0; i < this.trackCount; i++) {
            const track = document.getElementById(`audio-track-${i}`);
            if (!track) continue;

            track.ondragover = (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                track.classList.add('drag-over');
            };

            track.ondragleave = () => {
                track.classList.remove('drag-over');
            };

            track.ondrop = (e) => {
                e.preventDefault();
                track.classList.remove('drag-over');
                
                const path = e.dataTransfer.getData('application/audio-asset-path');
                if (!path) return;

                // Calculate drop time based on mouse position
                const rect = track.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const scrollLeft = document.getElementById('timeline-scroll-wrapper')?.scrollLeft || 0;
                const totalWidth = track.offsetWidth;
                const duration = typeof getProjectDuration === 'function' ? getProjectDuration() : (window.mainVideo?.duration || 1);
                const dropTime = ((x + scrollLeft) / totalWidth) * duration;

                // For dropping, we use the specific track index i
                this.addSegment(path, dropTime, i);
            };
        }
    }

    deselect() {
        this.selectedId = null;
        const panel = document.getElementById('audio-props-panel');
        if (panel) panel.classList.add('hidden');
        this.renderTimeline();
    }

    selectSegment(id) {
        this.selectedId = id;
        const seg = this.segments.find(s => s.id === id);
        if (seg) {
            const panel = document.getElementById('audio-props-panel');
            if (panel) {
                panel.classList.remove('hidden');
                document.getElementById('audio-volume-slider').value = seg.volume || 1.0;
                document.getElementById('audio-volume-input').value = Math.round((seg.volume || 1.0) * 100);
                document.getElementById('audio-vol-text').textContent = Math.round((seg.volume || 1.0) * 100) + '%';
                document.getElementById('audio-prop-start').value = seg.start.toFixed(2);
                document.getElementById('audio-prop-end').value = seg.end.toFixed(2);
            }
        }
        this.renderTimeline();
    }

    removeSegment(id) {
        this.segments = this.segments.filter(s => s.id !== id);
        if (this.selectedId === id) this.selectedId = null;
        
        // Clean up from pool if active
        if (this.audioPool.has(id)) {
            const audio = this.audioPool.get(id);
            audio.pause();
            audio.src = '';
            this.audioPool.delete(id);
        }

        this.renderTimeline();
        if (this.onUpdate) this.onUpdate(this.segments);
    }

    load(segments) {
        // Clear existing playback pool before loading new state
        this.stopAll();
        
        if (Array.isArray(segments)) {
            this.segments = segments.map(seg => ({
                ...seg,
                track: (typeof seg.track === 'number') ? seg.track : 0
            }));
            this.renderTimeline();
        }
    }

    syncPlayback(time, isPlaying) {
        this.segments.forEach(seg => {
            const isActive = time >= seg.start && time < seg.end;
            
            if (isActive) {
                let audio = this.audioPool.get(seg.id);
                if (!audio) {
                    audio = new Audio('file://' + seg.path);
                    audio.volume = seg.volume || 1.0;
                    this.audioPool.set(seg.id, audio);
                }

                // Update volume real-time if it changed in data
                if (audio.volume !== (seg.volume || 1.0)) {
                    audio.volume = seg.volume || 1.0;
                }

                // Sync internal time
                const internalTime = time - seg.start;
                // Only seek if drift is significant (e.g. > 100ms) to avoid stuttering
                if (Math.abs(audio.currentTime - internalTime) > 0.1) {
                    audio.currentTime = internalTime;
                }

                // Sync play/pause state
                if (isPlaying && audio.paused) {
                    audio.play().catch(e => console.error('[SFX Sync] Play failed:', e));
                } else if (!isPlaying && !audio.paused) {
                    audio.pause();
                }
            } else {
                // Not active: check if in pool and clean up
                if (this.audioPool.has(seg.id)) {
                    const audio = this.audioPool.get(seg.id);
                    audio.pause();
                    this.audioPool.delete(seg.id);
                }
            }
        });
    }

    stopAll() {
        this.audioPool.forEach(audio => {
            audio.pause();
            audio.src = '';
        });
        this.audioPool.clear();
    }

    addSegment(path, startTime, forcedTrack = null) {
        const id = 'aud_' + Date.now() + Math.random().toString(36).substr(2, 5);
        const name = path.split(/[\\/]/).pop();
        const duration = 2.0;

        // Find available track
        let targetTrack = forcedTrack !== null ? forcedTrack : 0;
        
        // If forcedTrack collides, find next available starting from targetTrack
        while (targetTrack < this.trackCount && this.hasCollision(id, targetTrack, startTime, startTime + duration)) {
            if (forcedTrack !== null) {
                 // If we were forced into a track but it collides, stop if we don't want auto-shifting
                 // Or just let it shift? Usually NLEs let you drop even if it collides by shifting?
                 // Subtitles do auto-shifting. Let's do same.
            }
            targetTrack++;
        }

        if (targetTrack >= this.trackCount) {
            alert('No space available on any audio track!');
            return;
        }
        
        const newSegment = {
            id,
            path,
            name,
            start: startTime,
            end: startTime + duration,
            volume: 1.0,
            track: targetTrack
        };

        this.segments.push(newSegment);
        this.renderTimeline();
        if (this.onUpdate) this.onUpdate(this.segments);
        this.selectSegment(id);
    }

    hasCollision(id, track, start, end) {
        return this.segments.some(seg => {
            if (seg.id === id) return false;
            if (seg.track !== track) return false;
            // Standard overlap: (StartA < EndB) && (EndA > StartB)
            return (start < seg.end && end > seg.start) || (seg.start < end && seg.end > start);
        });
    }

    renderTimeline() {
        // Clear all tracks
        for (let i = 0; i < this.trackCount; i++) {
            const tEl = document.getElementById(`audio-track-${i}`);
            if (tEl) tEl.innerHTML = '';
        }

        const duration = typeof getProjectDuration === 'function' ? getProjectDuration() : (window.mainVideo?.duration || 1);

        this.segments.forEach(seg => {
            const trackIdx = (typeof seg.track === 'number') ? seg.track : 0;
            const trackEl = document.getElementById(`audio-track-${trackIdx}`);
            if (!trackEl) return;

            const block = document.createElement('div');
            block.className = 'audio-block';
            if (this.selectedId === seg.id) block.classList.add('selected');

            const left = (seg.start / duration) * 100;
            const width = ((seg.end - seg.start) / duration) * 100;
            block.style.left = `${left}%`;
            block.style.width = `${width}%`;
            block.textContent = seg.name;
            block.title = `${seg.name} (${seg.start.toFixed(2)}s - ${seg.end.toFixed(2)}s)`;

            // Drag to Move / Resize logic
            let isDragging = false;
            let isResizing = false;
            let handleType = null;
            let startX, startY, startStart, startEnd, startTrack;

            const onMouseDown = (e) => {
                e.stopPropagation();
                
                if (window.OverlayManager) window.OverlayManager.deselect();
                if (typeof deselectAllSubtitles === 'function') deselectAllSubtitles();
                if (typeof clearSidebarSelection === 'function') clearSidebarSelection();

                this.selectedId = seg.id;
                
                // Manually update selected classes
                for (let i = 0; i < this.trackCount; i++) {
                    const tEl = document.getElementById(`audio-track-${i}`);
                    if (tEl) tEl.querySelectorAll('.audio-block').forEach(b => b.classList.remove('selected'));
                }
                block.classList.add('selected');

                startX = e.clientX;
                startY = e.clientY;
                startStart = seg.start;
                startEnd = seg.end;
                startTrack = seg.track;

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
                const deltaY = e.clientY - startY; // Vertical drag
                
                const trackWidth = trackEl.offsetWidth;
                const deltaT = (deltaX / trackWidth) * duration;

                let tentativeStart = startStart;
                let tentativeEnd = startEnd;
                let tentativeTrack = startTrack;

                if (isDragging) {
                    tentativeStart = Math.max(0, startStart + deltaT);
                    tentativeEnd = Math.min(duration, startEnd + deltaT);
                    
                    // Track switching logic: lane height is approx 40px
                    const trackShift = Math.round(deltaY / 40);
                    tentativeTrack = Math.max(0, Math.min(this.trackCount - 1, startTrack + trackShift));
                } else if (isResizing) {
                    if (handleType === 'left') {
                        tentativeStart = Math.max(0, Math.min(startStart + deltaT, seg.end - 0.1));
                    } else {
                        tentativeEnd = Math.min(duration, Math.max(startEnd + deltaT, seg.start + 0.1));
                    }
                }

                // Check for collision - if collide, block movement (or revert to last valid)
                // For smoother feel, we only update data if NO collision
                if (!this.hasCollision(seg.id, tentativeTrack, tentativeStart, tentativeEnd)) {
                    seg.start = tentativeStart;
                    seg.end = tentativeEnd;
                    seg.track = tentativeTrack;

                    // Fast update (Switching visual track if changed)
                    const targetTrackEl = document.getElementById(`audio-track-${seg.track}`);
                    if (targetTrackEl && block.parentElement !== targetTrackEl) {
                        targetTrackEl.appendChild(block);
                    }
                    
                    const nLeft = (seg.start / duration) * 100;
                    const nWidth = ((seg.end - seg.start) / duration) * 100;
                    block.style.left = `${nLeft}%`;
                    block.style.width = `${nWidth}%`;
                    block.title = `${seg.name} (${seg.start.toFixed(2)}s - ${seg.end.toFixed(2)}s)`;
                }

                // Real-time Seek Feedback
                if (window.wavesurfer) {
                    window.wavesurfer.setTime(seg.start);
                    if (window.mainVideo) window.mainVideo.currentTime = seg.start;
                }
            };

            const onMouseUp = () => {
                isDragging = false;
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                if (this.onUpdate) this.onUpdate(this.segments);
                this.renderTimeline();
            };

            // Resize Handles
            const leftHandle = document.createElement('div');
            leftHandle.className = 'resize-handle handle-left';
            const rightHandle = document.createElement('div');
            rightHandle.className = 'resize-handle handle-right';

            block.appendChild(leftHandle);
            block.appendChild(rightHandle);
            block.addEventListener('mousedown', onMouseDown);

            // Double click to delete
            block.ondblclick = (e) => {
                e.stopPropagation();
                if (confirm(`Delete audio segment "${seg.name}"?`)) {
                    this.segments = this.segments.filter(s => s.id !== seg.id);
                    this.renderTimeline();
                    if (this.onUpdate) this.onUpdate(this.segments);
                }
            };

            trackEl.appendChild(block);
        });
    }

    updateSegmentVolume(id, volume) {
        const seg = this.segments.find(s => s.id === id);
        if (seg) {
            seg.volume = parseFloat(volume);
            if (this.onUpdate) this.onUpdate(this.segments);
            // Real-time pool update is handled in syncPlayback
        }
    }

    updateSegmentTiming(id, start, end) {
        const seg = this.segments.find(s => s.id === id);
        if (seg) {
            const duration = typeof getProjectDuration === 'function' ? getProjectDuration() : (window.mainVideo?.duration || 1);
            const nStart = Math.max(0, parseFloat(start));
            const nEnd = Math.min(duration, parseFloat(end));

            if (!this.hasCollision(id, seg.track, nStart, nEnd)) {
                seg.start = nStart;
                seg.end = nEnd;
                this.renderTimeline();
                if (this.onUpdate) this.onUpdate(this.segments);
            }
        }
    }
}

// Global instance
window.AudioTimelineManager = new AudioTimelineManager();
window.AudioTimelineManager.init();
