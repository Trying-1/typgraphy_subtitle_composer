window.WorkspaceInteractionManager = {
    isScalingText: false,
    isRotatingText: false,
    isDraggingText: false,
    isPanningCanvas: false,
    isResizingSidebar: false,
    isResizingTimeline: false,
    lastMouseX: 0,
    lastMouseY: 0,
    dragStartX: 0,
    dragStartY: 0,
    initialSubX: 50,
    initialSubY: 50,
    draggingSubtitle: null,

    init: function() {
        this.bindCanvasInteractions();
        this.bindResizers();
        this.bindGlobalMouse();
        this.bindWheelZoomPan();
        
        // Expose method for external elements (like JASSUB hitboxes) to initiate drag
        window.startSubtitleDrag = this.startDraggingSubtitle.bind(this);
    },

    startDraggingSubtitle: function(sub, clientX, clientY) {
        this.draggingSubtitle = sub;
        this.isDraggingText = true;
        this.dragStartX = clientX;
        this.dragStartY = clientY;
        this.initialSubX = sub.x > 1.2 ? sub.x / 100 : sub.x;
        this.initialSubY = sub.y > 1.2 ? sub.y / 100 : sub.y;
    },

    bindCanvasInteractions: function() {
        const previewText = document.getElementById('preview-text');
        const previewViewport = document.getElementById('preview-viewport');
        
        if (previewText) {
            previewText.addEventListener('mousedown', (e) => {
                if (window.pushToHistory) window.pushToHistory(); // Snapshot before change
                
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
                        console.log(`[Selection] Primary Click | id: ${activeSub.id} | text: "${activeSub.text}"`);
                        // New Selection Logic: Sync with sidebar/timeline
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
                        console.log(`[Selection] Direct Selection (Primary) | id: ${activeSub.id} | total: ${window.selectedSubtitleIds.length}`);
                        if (window.onSelectionChanged) window.onSelectionChanged();
                        if (window.syncTimelineHighlights) window.syncTimelineHighlights();
                    } else {
                        console.warn(`[Selection] Primary Click | No active sub found under playhead at ${time.toFixed(2)}s`);
                    }

                    this.startDraggingSubtitle(activeSub, e.clientX, e.clientY);
                }
                e.stopPropagation();
                e.preventDefault();
            });
        }

        if (previewViewport) {
            previewViewport.addEventListener('mousedown', (e) => {
                if (e.button === 1) { // Middle click (Wheel click)
                    this.isPanningCanvas = true;
                    this.lastMouseX = e.clientX;
                    this.lastMouseY = e.clientY;
                    previewViewport.style.cursor = 'grabbing';
                    e.preventDefault();
                }
            });
        }
    },

    bindResizers: function() {
        const sidebarResizer = document.getElementById('sidebar-resizer');
        const timelineResizer = document.getElementById('timeline-resizer');

        if (sidebarResizer) {
            sidebarResizer.addEventListener('mousedown', (e) => {
                this.isResizingSidebar = true;
                sidebarResizer.classList.add('active');
                document.body.style.cursor = 'col-resize';
                e.preventDefault();
            });
        }

        if (timelineResizer) {
            timelineResizer.addEventListener('mousedown', (e) => {
                this.isResizingTimeline = true;
                timelineResizer.classList.add('active');
                document.body.style.cursor = 'row-resize';
                e.preventDefault();
            });
        }
    },

    bindGlobalMouse: function() {
        document.addEventListener('mousemove', (e) => {
            const sidebarSection = document.querySelector('.mapped-timeline-section');
            const timelinePane = document.getElementById('timeline-pane');
            const previewViewport = document.getElementById('preview-viewport');
            const videoContainer = document.getElementById('video-container');
            const guideV = document.getElementById('guide-v');
            const guideH = document.getElementById('guide-h');
            const previewText = document.getElementById('preview-text');
            const subSizeInput = document.getElementById('sub-size');
            const subSizeSlider = document.getElementById('sub-size-slider');
            const subRotationInput = document.getElementById('sub-rotation');
            const subRotationSlider = document.getElementById('sub-rotation-slider');

            // 1. Sidebar Resizing
            if (this.isResizingSidebar && sidebarSection) {
                const newWidth = e.clientX - 15; 
                const clampedWidth = Math.max(250, Math.min(600, newWidth));
                sidebarSection.style.width = `${clampedWidth}px`;
                setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
                return;
            }

            // 1b. Timeline Resizing
            if (this.isResizingTimeline && timelinePane) {
                const appHeight = document.documentElement.clientHeight;
                const newHeight = appHeight - e.clientY;
                const clampedHeight = Math.max(150, Math.min(appHeight * 0.8, newHeight));
                timelinePane.style.height = `${clampedHeight}px`;
                setTimeout(() => { if (window.updateCanvasSize) window.updateCanvasSize(); }, 150);
                return;
            }

            // 1c. Canvas Panning
            if (this.isPanningCanvas && previewViewport && videoContainer) {
                window.hasUserPannedOrZoomed = true; // User is now taking manual control
                window.canvasOffsetX += e.clientX - this.lastMouseX;
                window.canvasOffsetY += e.clientY - this.lastMouseY;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;

                // Stable clamping
                const vW = previewViewport.offsetWidth || 1;
                const vH = previewViewport.offsetHeight || 1;
                const cW = videoContainer.offsetWidth * window.canvasScale;
                const cH = videoContainer.offsetHeight * window.canvasScale;
                
                const limitX = (vW / 2) + (cW / 2) - 100;
                const limitY = (vH / 2) + (cH / 2) - 100;

                window.canvasOffsetX = Math.max(-limitX, Math.min(limitX, window.canvasOffsetX));
                window.canvasOffsetY = Math.max(-limitY, Math.min(limitY, window.canvasOffsetY));

                if (window.syncCanvasTransform) window.syncCanvasTransform();
                return;
            }

            if (!window.wavesurfer || typeof window.wavesurfer.getCurrentTime !== 'function') return;
            const time = window.wavesurfer.getCurrentTime();
            const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;

            // 2. Text Scaling (S + Drag)
            if (this.isScalingText && activeSub) {
                const deltaY = (this.lastMouseY - e.clientY) / window.viewportScale; // Adjust for workspace zoom
                this.lastMouseY = e.clientY;
                
                const currentSize = activeSub.fontSize || 32;
                const newSize = Math.max(10, Math.min(1000, currentSize + deltaY));
                
                activeSub.fontSize = newSize;
                if (subSizeInput) subSizeInput.value = Math.round(newSize);
                if (subSizeSlider) subSizeSlider.value = Math.round(newSize);
                if (window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime(), true);
                return;
            }

            // 3. Text Rotation (R + Drag)
            if (this.isRotatingText && activeSub) {
                const deltaX = (e.clientX - this.lastMouseX) / window.viewportScale; // Adjust for workspace zoom
                this.lastMouseX = e.clientX;
                
                const currentRot = activeSub.rotation || 0;
                let newRot = currentRot + deltaX;
                
                // Wrap rotation between -180 and 180 for UI consistency
                if (newRot > 180) newRot -= 360;
                if (newRot < -180) newRot += 360;
                
                activeSub.rotation = newRot;
                if (subRotationInput) subRotationInput.value = Math.round(newRot);
                if (subRotationSlider) subRotationSlider.value = Math.round(newRot);
                if (window.updatePreview) window.updatePreview(time, true);
                return;
            }

            // 4. Text Dragging
            if (this.isDraggingText && this.draggingSubtitle && videoContainer && previewText) {
                const dragActiveSub = this.draggingSubtitle; // Use the locked drag target
                const rect = videoContainer.getBoundingClientRect();
                
                let mouseDX = (e.clientX - this.dragStartX) / window.viewportScale;
                let mouseDY = (e.clientY - this.dragStartY) / window.viewportScale;

                // Axis Locking (Explicit X or Y keys only)
                if (window.isXKeyPressed) {
                    mouseDY = 0; // Lock to horizontal
                    window.hasUsedXKeyAction = true;
                } else if (window.isYKeyPressed) {
                    mouseDX = 0; // Lock to vertical
                    window.hasUsedYKeyAction = true;
                }
                
                // Convert pixel delta to normalized delta (0.0 - 1.0)
                let normDX = (mouseDX * window.viewportScale) / rect.width;
                let normDY = (mouseDY * window.viewportScale) / rect.height;

                let x = this.initialSubX + normDX;
                let y = this.initialSubY + normDY;

                // ALIGNMENT GUIDES & SNAPPING
                let snapX = null;
                let snapY = null;
                const SNAP_THRESHOLD = 0.015; // 1.5% sensitivity

                // Snapping only active when user holds Q
                if (window.isQDown) {
                    // Candidates: Center (0.5) and Other active subs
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

                    // Horizontal Snapping (Vertical Guide)
                    for (const cx of candidatesX) {
                        if (Math.abs(x - cx) < SNAP_THRESHOLD) {
                            snapX = cx;
                            break;
                        }
                    }
                    // Vertical Snapping (Horizontal Guide)
                    for (const cy of candidatesY) {
                        if (Math.abs(y - cy) < SNAP_THRESHOLD) {
                            snapY = cy;
                            break;
                        }
                    }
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

                // Clamping (Allow roughly -100% to 200% reach)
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
                // Hide guides if not dragging
                if (guideV) guideV.classList.remove('visible');
                if (guideH) guideH.classList.remove('visible');
            }
        });

        document.addEventListener('mouseup', () => {
            const sidebarResizer = document.getElementById('sidebar-resizer');
            const timelineResizer = document.getElementById('timeline-resizer');
            const previewViewport = document.getElementById('preview-viewport');

            if (this.isResizingSidebar) {
                this.isResizingSidebar = false;
                if (sidebarResizer) sidebarResizer.classList.remove('active');
                document.body.style.cursor = '';
            }
            if (this.isResizingTimeline) {
                this.isResizingTimeline = false;
                if (timelineResizer) timelineResizer.classList.remove('active');
                document.body.style.cursor = '';
            }
            if (this.isDraggingText || this.isScalingText || this.isRotatingText || this.isPanningCanvas) {
                this.isDraggingText = false;
                this.isScalingText = false;
                this.isRotatingText = false;
                this.isPanningCanvas = false;
                this.draggingSubtitle = null; // Unbind drag target
                if (previewViewport) previewViewport.style.cursor = '';
                if (window.ipcRenderer && window.subtitles) {
                    window.ipcRenderer.invoke('save-subtitles', window.subtitles);
                }
            }
        });
    },

    bindWheelZoomPan: function() {
        const previewViewport = document.getElementById('preview-viewport');
        const canvasZoomInBtn = document.getElementById('canvas-zoom-in');
        const canvasZoomOutBtn = document.getElementById('canvas-zoom-out');
        const canvasZoomResetBtn = document.getElementById('canvas-zoom-reset');

        if (previewViewport) {
            previewViewport.addEventListener('wheel', (e) => {
                if (e.ctrlKey) {
                    e.preventDefault();
                    
                    const delta = e.deltaY > 0 ? 0.9 : 1.1;
                    const newScale = Math.max(0.1, Math.min(10, window.canvasScale * delta));
                    
                    if (newScale !== window.canvasScale) {
                        window.hasUserPannedOrZoomed = true; // User is now taking manual control
                        const vRect = previewViewport.getBoundingClientRect();
                        
                        // Calculate mouse position relative to the VISUAL center of the viewport
                        const mouseX = e.clientX - vRect.left;
                        const mouseY = e.clientY - vRect.top;
                        const vCenterX = vRect.width / 2;
                        const vCenterY = vRect.height / 2;

                        // Point on the canvas relative to its center, in UN-SCALED pixels
                        const canvasPointX = (mouseX - vCenterX - window.canvasOffsetX) / window.canvasScale;
                        const canvasPointY = (mouseY - vCenterY - window.canvasOffsetY) / window.canvasScale;

                        // Update scale
                        window.canvasScale = newScale;

                        // Adjust offset to keep the point under the cursor
                        window.canvasOffsetX = mouseX - vCenterX - (canvasPointX * window.canvasScale);
                        window.canvasOffsetY = mouseY - vCenterY - (canvasPointY * window.canvasScale);

                        if (window.syncCanvasTransform) window.syncCanvasTransform();
                    }
                } else if (window.isSKeyPressed) {
                    // S + Wheel = Scaling
                    e.preventDefault();
                    const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;
                    
                    // Priority: Selected Overlay
                    if (window.OverlayManager && window.OverlayManager.selectedId) {
                        const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
                        if (live) {
                            window.hasUsedSKeyAction = true;
                            const delta = e.deltaY > 0 ? 0.95 : 1.05;
                            const newScale = Math.max(1, Math.min(1000, (live.scale || 100) * delta));
                            window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: Math.round(newScale) });
                            
                            // Sync UI
                            const overlayScaleInput = document.getElementById('overlay-scale');
                            if (overlayScaleInput) overlayScaleInput.value = Math.round(newScale);
                            return;
                        }
                    }

                    // Fallback: Active Subtitle
                    const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;
                    if (activeSub) {
                        window.hasUsedSKeyAction = true;
                        const delta = e.deltaY > 0 ? 0.95 : 1.05;
                        const currentScale = activeSub.scale || 1.0;
                        const newScale = Math.max(0.1, Math.min(10.0, currentScale * delta));
                        activeSub.scale = newScale;
                        
                        // Sync UI
                        const subScaleInput = document.getElementById('sub-scale-input');
                        const subScaleSlider = document.getElementById('sub-scale-slider');
                        if (subScaleInput) subScaleInput.value = Math.round(newScale * 100);
                        if (subScaleSlider) subScaleSlider.value = Math.round(newScale * 100);
                        
                        if (window.updatePreview) window.updatePreview(time);
                        if (window.syncJassub) window.syncJassub();
                    }
                } else if (window.isRKeyPressed) {
                    // R + Wheel = Rotation
                    e.preventDefault();
                    const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;

                    // Priority: Selected Overlay
                    if (window.OverlayManager && window.OverlayManager.selectedId) {
                        const live = window.OverlayManager.getLiveProps(window.OverlayManager.selectedId);
                        if (live) {
                            window.hasUsedRKeyAction = true;
                            const delta = e.deltaY > 0 ? 5 : -5;
                            let newRot = (live.rotation || 0) + delta;
                            if (newRot > 180) newRot -= 360;
                            if (newRot < -180) newRot += 360;
                            window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: Math.round(newRot) });
                            
                            // Sync UI
                            const overlayRotInput = document.getElementById('overlay-rotation');
                            if (overlayRotInput) overlayRotInput.value = Math.round(newRot);
                            return;
                        }
                    }

                    // Fallback: Active Subtitle
                    const activeSub = window.getActivePrimarySub ? window.getActivePrimarySub(time) : null;
                    if (activeSub) {
                        window.hasUsedRKeyAction = true;
                        const delta = e.deltaY > 0 ? 5 : -5; // 5 degree steps
                        let newRot = (activeSub.rotation || 0) + delta;
                        
                        if (newRot > 180) newRot -= 360;
                        if (newRot < -180) newRot += 360;
                        
                        activeSub.rotation = newRot;
                        
                        // Sync UI
                        const subRotationInput = document.getElementById('sub-rotation');
                        const subRotationSlider = document.getElementById('sub-rotation-slider');
                        if (subRotationInput) subRotationInput.value = Math.round(newRot);
                        if (subRotationSlider) subRotationSlider.value = Math.round(newRot);
                        
                        if (window.updatePreview) window.updatePreview(time);
                        if (window.syncJassub) window.syncJassub();
                    }
                } else if (window.isXKeyPressed) {
                    // X + Wheel = Horizontal Positioning
                    e.preventDefault();
                    const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;
                    const delta = e.deltaY > 0 ? -2.5 : 2.5;

                    // Priority: Selected Overlay
                    if (window.OverlayManager && window.OverlayManager.selectedId) {
                        const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
                        if (ov) {
                            window.hasUsedXKeyAction = true;
                            const newX = Math.max(0, Math.min(100, (ov.x || 50) + delta));
                            window.OverlayManager.updateOverlay(ov.id, { x: newX });
                            
                            // Sync Overlay UI
                            const ovXInput = document.getElementById('overlay-pos-x');
                            const ovXSlider = document.getElementById('overlay-pos-x-slider');
                            if (ovXInput) ovXInput.value = newX.toFixed(1);
                            if (ovXSlider) ovXSlider.value = Math.round(newX);
                            return;
                        }
                    }

                    // Fallback: Active Subtitle
                    const activeSub = window.getSidebarTargetSub ? window.getSidebarTargetSub(time) : null;
                    if (activeSub) {
                        window.hasUsedXKeyAction = true;
                        activeSub.x = Math.max(0, Math.min(1.0, (activeSub.x || 0.5) + (delta / 100)));
                        if (window.updatePreview) window.updatePreview(time);
                        if (window.syncJassub) window.syncJassub();
                        // Sync UI
                        const subPosXInput = document.getElementById('sub-pos-x');
                        const subPosXSlider = document.getElementById('sub-pos-x-slider');
                        if (subPosXInput) subPosXInput.value = (activeSub.x * 100).toFixed(1);
                        if (subPosXSlider) subPosXSlider.value = Math.round(activeSub.x * 100);
                    }
                } else if (window.isYKeyPressed) {
                    // Y + Wheel = Vertical Positioning
                    e.preventDefault();
                    const time = window.wavesurfer ? window.wavesurfer.getCurrentTime() : 0;
                    const delta = e.deltaY > 0 ? -2.5 : 2.5;

                    // Priority: Selected Overlay
                    if (window.OverlayManager && window.OverlayManager.selectedId) {
                        const ov = window.OverlayManager.overlays.find(o => o.id === window.OverlayManager.selectedId);
                        if (ov) {
                            window.hasUsedYKeyAction = true;
                            const newY = Math.max(0, Math.min(100, (ov.y || 50) + delta));
                            window.OverlayManager.updateOverlay(ov.id, { y: newY });
                            
                            // Sync Overlay UI
                            const ovYInput = document.getElementById('overlay-pos-y');
                            const ovYSlider = document.getElementById('overlay-pos-y-slider');
                            if (ovYInput) ovYInput.value = newY.toFixed(1);
                            if (ovYSlider) ovYSlider.value = Math.round(newY);
                            return;
                        }
                    }

                    // Fallback: Active Subtitle
                    const activeSub = window.getSidebarTargetSub ? window.getSidebarTargetSub(time) : null;
                    if (activeSub) {
                        window.hasUsedYKeyAction = true;
                        activeSub.y = Math.max(0, Math.min(1.0, (activeSub.y || 0.5) + (delta / 100)));
                        if (window.updatePreview) window.updatePreview(time, true);
                        if (window.syncJassub) window.syncJassub();
                        // Sync UI
                        const subPosYInput = document.getElementById('sub-pos-y');
                        const subPosYSlider = document.getElementById('sub-pos-y-slider');
                        if (subPosYInput) subPosYInput.value = (activeSub.y * 100).toFixed(1);
                        if (subPosYSlider) subPosYSlider.value = Math.round(activeSub.y * 100);
                    }
                }
            }, { passive: false });
        }

        if (canvasZoomInBtn) canvasZoomInBtn.onclick = () => { window.canvasScale = Math.min(10, window.canvasScale * 1.2); if (window.syncCanvasTransform) window.syncCanvasTransform(); };
        if (canvasZoomOutBtn) canvasZoomOutBtn.onclick = () => { window.canvasScale = Math.max(0.1, window.canvasScale / 1.2); if (window.syncCanvasTransform) window.syncCanvasTransform(); };
        if (canvasZoomResetBtn) canvasZoomResetBtn.onclick = () => {
            // Reset to Fit
            window.hasUserPannedOrZoomed = false; // Re-enable auto-fit
            if (window.updateCanvasSize) window.updateCanvasSize();
        };
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.WorkspaceInteractionManager.init();
});
