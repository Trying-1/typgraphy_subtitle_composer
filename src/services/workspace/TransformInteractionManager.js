window.TransformInteractionManager = {
    isScalingText: false,
    isRotatingText: false,
    isDraggingText: false,
    lastMouseX: 0,
    lastMouseY: 0,
    dragStartX: 0,
    dragStartY: 0,
    initialSubX: 50,
    initialSubY: 50,
    draggingSubtitle: null,

    init: function() {
        window.startSubtitleDrag = this.startDraggingSubtitle.bind(this);
        const previewText = document.getElementById('preview-text');
        
        if (previewText) {
            previewText.addEventListener('mousedown', (e) => {
                if (window.pushToHistory) window.pushToHistory(); 
                
                if (window.isSKeyPressed) {
                    this.isScalingText = true;
                    window.hasUsedSKeyAction = true;
                    this.lastMouseY = e.clientY;
                } else if (window.isRKeyPressed) {
                    this.isRotatingText = true;
                    window.hasUsedRKeyAction = true;
                    this.lastMouseX = e.clientX;
                } else {
                    const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;
                    const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;
                    
                    if (activeSub) {
                        if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            if (window.selectedSubtitleIds.some(sid => String(sid).trim() === String(activeSub.id).trim())) {
                                window.selectedSubtitleIds = window.selectedSubtitleIds.filter(id => String(id).trim() !== String(activeSub.id).trim());
                            } else {
                                window.selectedSubtitleIds.push(activeSub.id);
                            }
                        } else {
                            window.selectedSubtitleIds = [activeSub.id];
                            if (window.OverlayManager) window.OverlayManager.deselect();
                        }
                        if (window.onSelectionChanged) window.onSelectionChanged();
                        if (window.syncTimelineHighlights) window.syncTimelineHighlights();
                    }

                    this.startDraggingSubtitle(activeSub, e.clientX, e.clientY);
                }
                e.stopPropagation();
                e.preventDefault();
            });
        }

        document.addEventListener('mousemove', (e) => this.onMouseMove(e));
        document.addEventListener('mouseup', () => this.onMouseUp());

        const previewViewport = document.getElementById('preview-viewport');
        if (previewViewport) {
            previewViewport.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        }
    },

    startDraggingSubtitle: function(sub, clientX, clientY) {
        this.draggingSubtitle = sub;
        this.isDraggingText = true;
        this.dragStartX = clientX;
        this.dragStartY = clientY;
        this.initialSubX = sub.x > 1.2 ? sub.x / 100 : sub.x;
        this.initialSubY = sub.y > 1.2 ? sub.y / 100 : sub.y;
    },

    onMouseMove: function(e) {
        const videoContainer = document.getElementById('video-container');
        const previewText = document.getElementById('preview-text');
        const guideV = document.getElementById('guide-v');
        const guideH = document.getElementById('guide-h');
        
        if (!window.wavesurfer || typeof window.wavesurfer.getCurrentTime !== 'function') return;
        const time = window.wavesurfer.getCurrentTime();
        const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;

        if (this.isScalingText && activeSub) {
            const deltaY = (this.lastMouseY - e.clientY) / window.viewportScale;
            this.lastMouseY = e.clientY;
            const newSize = Math.max(10, Math.min(1000, (activeSub.fontSize || 32) + deltaY));
            activeSub.fontSize = newSize;
            
            const subSizeInput = document.getElementById('sub-size');
            const subSizeSlider = document.getElementById('sub-size-slider');
            if (subSizeInput) subSizeInput.value = Math.round(newSize);
            if (subSizeSlider) subSizeSlider.value = Math.round(newSize);
            if (window.updatePreview) window.updatePreview(time, true);
            return;
        }

        if (this.isRotatingText && activeSub) {
            const deltaX = (e.clientX - this.lastMouseX) / window.viewportScale;
            this.lastMouseX = e.clientX;
            let newRot = (activeSub.rotation || 0) + deltaX;
            if (newRot > 180) newRot -= 360;
            if (newRot < -180) newRot += 360;
            activeSub.rotation = newRot;
            
            const subRotationInput = document.getElementById('sub-rotation');
            const subRotationSlider = document.getElementById('sub-rotation-slider');
            if (subRotationInput) subRotationInput.value = Math.round(newRot);
            if (subRotationSlider) subRotationSlider.value = Math.round(newRot);
            if (window.updatePreview) window.updatePreview(time, true);
            return;
        }

        if (this.isDraggingText && this.draggingSubtitle && videoContainer && previewText) {
            const dragActiveSub = this.draggingSubtitle;
            const rect = videoContainer.getBoundingClientRect();
            
            let mouseDX = (e.clientX - this.dragStartX) / window.viewportScale;
            let mouseDY = (e.clientY - this.dragStartY) / window.viewportScale;

            if (window.isXKeyPressed) {
                mouseDY = 0;
                window.hasUsedXKeyAction = true;
            } else if (window.isYKeyPressed) {
                mouseDX = 0;
                window.hasUsedYKeyAction = true;
            }
            
            let normDX = (mouseDX * window.viewportScale) / rect.width;
            let normDY = (mouseDY * window.viewportScale) / rect.height;

            let x = this.initialSubX + normDX;
            let y = this.initialSubY + normDY;

            let snapX = null;
            let snapY = null;
            const SNAP_THRESHOLD = 0.015;

            if (window.isQDown) {
                const candidatesX = [0.5];
                const candidatesY = [0.5];
                
                if (window.subtitles) {
                    const otherVisibleSubs = window.subtitles.filter(s => 
                        time >= s.start && time <= s.end && 
                        String(s.id) !== String(dragActiveSub.id)
                    );
                    otherVisibleSubs.forEach(s => {
                        if (s.x !== undefined) candidatesX.push(s.x);
                        if (s.y !== undefined) candidatesY.push(s.y);
                    });
                }

                for (const cx of candidatesX) if (Math.abs(x - cx) < SNAP_THRESHOLD) { snapX = cx; break; }
                for (const cy of candidatesY) if (Math.abs(y - cy) < SNAP_THRESHOLD) { snapY = cy; break; }
            }

            if (snapX !== null && guideV) {
                x = snapX;
                guideV.style.left = `${(x * 100).toFixed(2)}%`;
                guideV.classList.add('visible');
            } else if (guideV) {
                guideV.classList.remove('visible');
            }

            if (snapY !== null && guideH) {
                y = snapY;
                guideH.style.top = `${(y * 100).toFixed(2)}%`;
                guideH.classList.add('visible');
            } else if (guideH) {
                guideH.classList.remove('visible');
            }

            x = Math.max(-1, Math.min(2, x));
            y = Math.max(-1, Math.min(2, y));

            previewText.style.left = `${(x * 100).toFixed(2)}%`;
            previewText.style.top = `${(y * 100).toFixed(2)}%`;
            previewText.style.bottom = 'auto';
            
            if (dragActiveSub) {
                dragActiveSub.x = x;
                dragActiveSub.y = y;
                if (window.updatePreview) window.updatePreview(time, true);
                if (window.syncJassub) window.syncJassub(); 
            }
        } else {
            if (guideV) guideV.classList.remove('visible');
            if (guideH) guideH.classList.remove('visible');
        }
    },

    onMouseUp: function() {
        if (this.isDraggingText || this.isScalingText || this.isRotatingText) {
            this.isDraggingText = false;
            this.isScalingText = false;
            this.isRotatingText = false;
            this.draggingSubtitle = null;
            if (window.ipcRenderer && window.subtitles) {
                window.ipcRenderer.invoke('save-subtitles', window.subtitles);
            }
        }
    },

    onWheel: function(e) {
        if (e.ctrlKey) return; // Handled by CanvasViewportManager

        const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;

        if (window.isSKeyPressed) {
            e.preventDefault();
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
                if (live) {
                    window.hasUsedSKeyAction = true;
                    const delta = e.deltaY > 0 ? 0.95 : 1.05;
                    const newScale = Math.max(1, Math.min(1000, (live.scale || 100) * delta));
                    window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: Math.round(newScale) });
                    const overlayScaleInput = document.getElementById('overlay-scale');
                    if (overlayScaleInput) overlayScaleInput.value = Math.round(newScale);
                    return;
                }
            }

            const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;
            if (activeSub) {
                window.hasUsedSKeyAction = true;
                const delta = e.deltaY > 0 ? 0.95 : 1.05;
                const newScale = Math.max(0.1, Math.min(10.0, (activeSub.scale || 1.0) * delta));
                activeSub.scale = newScale;
                
                const subScaleInput = document.getElementById('sub-scale-input');
                const subScaleSlider = document.getElementById('sub-scale-slider');
                if (subScaleInput) subScaleInput.value = Math.round(newScale * 100);
                if (subScaleSlider) subScaleSlider.value = Math.round(newScale * 100);
                
                if (window.updatePreview) window.updatePreview(time);
                if (window.syncJassub) window.syncJassub();
            }
        } else if (window.isRKeyPressed) {
            e.preventDefault();
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
                if (live) {
                    window.hasUsedRKeyAction = true;
                    const delta = e.deltaY > 0 ? 5 : -5;
                    let newRot = (live.rotation || 0) + delta;
                    if (newRot > 180) newRot -= 360;
                    if (newRot < -180) newRot += 360;
                    window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: Math.round(newRot) });
                    const overlayRotInput = document.getElementById('overlay-rotation');
                    if (overlayRotInput) overlayRotInput.value = Math.round(newRot);
                    return;
                }
            }

            const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;
            if (activeSub) {
                window.hasUsedRKeyAction = true;
                let newRot = (activeSub.rotation || 0) + (e.deltaY > 0 ? 5 : -5);
                if (newRot > 180) newRot -= 360;
                if (newRot < -180) newRot += 360;
                activeSub.rotation = newRot;
                
                const subRotationInput = document.getElementById('sub-rotation');
                const subRotationSlider = document.getElementById('sub-rotation-slider');
                if (subRotationInput) subRotationInput.value = Math.round(newRot);
                if (subRotationSlider) subRotationSlider.value = Math.round(newRot);
                
                if (window.updatePreview) window.updatePreview(time);
                if (window.syncJassub) window.syncJassub();
            }
        } else if (window.isXKeyPressed) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -2.5 : 2.5;

            if (window.OverlayManager && window.OverlayManager.selectedId) {
                const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
                if (ov) {
                    window.hasUsedXKeyAction = true;
                    const newX = Math.max(0, Math.min(100, (ov.x || 50) + delta));
                    window.OverlayManager.updateOverlay(ov.id, { x: newX });
                    
                    const ovXInput = document.getElementById('overlay-pos-x');
                    const ovXSlider = document.getElementById('overlay-pos-x-slider');
                    if (ovXInput) ovXInput.value = newX.toFixed(1);
                    if (ovXSlider) ovXSlider.value = Math.round(newX);
                    return;
                }
            }

            const activeSub = window.getSidebarTargetSub ? window.getSidebarTargetSub(time) : null;
            if (activeSub) {
                window.hasUsedXKeyAction = true;
                activeSub.x = Math.max(0, Math.min(1.0, (activeSub.x || 0.5) + (delta / 100)));
                if (window.updatePreview) window.updatePreview(time);
                if (window.syncJassub) window.syncJassub();
                
                const subPosXInput = document.getElementById('sub-pos-x');
                const subPosXSlider = document.getElementById('sub-pos-x-slider');
                if (subPosXInput) subPosXInput.value = (activeSub.x * 100).toFixed(1);
                if (subPosXSlider) subPosXSlider.value = Math.round(activeSub.x * 100);
            }
        } else if (window.isYKeyPressed) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -2.5 : 2.5;

            if (window.OverlayManager && window.OverlayManager.selectedId) {
                const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
                if (ov) {
                    window.hasUsedYKeyAction = true;
                    const newY = Math.max(0, Math.min(100, (ov.y || 50) + delta));
                    window.OverlayManager.updateOverlay(ov.id, { y: newY });
                    
                    const ovYInput = document.getElementById('overlay-pos-y');
                    const ovYSlider = document.getElementById('overlay-pos-y-slider');
                    if (ovYInput) ovYInput.value = newY.toFixed(1);
                    if (ovYSlider) ovYSlider.value = Math.round(newY);
                    return;
                }
            }

            const activeSub = window.getSidebarTargetSub ? window.getSidebarTargetSub(time) : null;
            if (activeSub) {
                window.hasUsedYKeyAction = true;
                activeSub.y = Math.max(0, Math.min(1.0, (activeSub.y || 0.5) + (delta / 100)));
                if (window.updatePreview) window.updatePreview(time, true);
                if (window.syncJassub) window.syncJassub();
                
                const subPosYInput = document.getElementById('sub-pos-y');
                const subPosYSlider = document.getElementById('sub-pos-y-slider');
                if (subPosYInput) subPosYInput.value = (activeSub.y * 100).toFixed(1);
                if (subPosYSlider) subPosYSlider.value = Math.round(activeSub.y * 100);
            }
        }
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.TransformInteractionManager.init();
});
