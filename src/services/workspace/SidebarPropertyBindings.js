window.SidebarPropertyBindings = {
    init: function() {
        try {
            // Other Property Inputs (Batch Support)
            const inputs = [
                subSizeInput, subSizeSlider, subRotationInput, subRotationSlider, subScaleSlider, subScaleInput, 
                subWrapInput, subWrapSlider, subShadowX, subShadowXInput, subShadowY, subShadowYInput, 
                subShadowBlur, subShadowBlurInput, subShadowEnabled, subStrokeWidthSlider, subStrokeWidthInput, 
                subSpacingSlider, subSpacingInput, subPosXInput, subPosXSlider, subPosYInput, subPosYSlider, 
                animDurationSlider, animDurationInput, animKaraokePop, pulseIntensitySlider, pulseIntensityInput
            ];

            inputs.forEach(input => {
                if (!input) return;
                input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    const val = input.value;
                    const checked = input.checked;
                    
                    // 1. Instant UI Sync (Visual Mirroring)
                    if (input === subSizeSlider) subSizeInput.value = val;
                    if (input === subSizeInput) subSizeSlider.value = val;
                    if (input === subRotationSlider) subRotationInput.value = val;
                    if (input === subRotationInput) subRotationSlider.value = val;
                    if (input === subPosXSlider) subPosXInput.value = parseFloat(val).toFixed(1);
                    if (input === subPosXInput) subPosXSlider.value = val;
                    if (input === subPosYSlider) subPosYInput.value = parseFloat(val).toFixed(1);
                    if (input === subPosYInput) subPosYSlider.value = val;
                    if (input === subScaleSlider) subScaleInput.value = val;
                    if (input === subScaleInput) subScaleSlider.value = val;
                    if (input === subStrokeWidthSlider) subStrokeWidthInput.value = val;
                    if (input === subStrokeWidthInput) subStrokeWidthSlider.value = val;
                    if (input === subSpacingSlider) subSpacingInput.value = val;
                    if (input === subSpacingInput) subSpacingSlider.value = val;

                    // 2. Route to Active Target
                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId && typeof window.VideoTransformManager !== 'undefined') {
                        const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) || 
                                    (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                        if (seg) {
                            window.VideoTransformManager.applyTransform(input, seg);
                            return; // Captured by Video Manager
                        }
                    }

                    // Overlay Target
                    if (typeof window.OverlayManager !== 'undefined' && window.OverlayManager.selectedId) {
                        const ovId = window.OverlayManager.selectedId;
                        const props = {};
                        if (input === subRotationInput || input === subRotationSlider) props.rotation = parseInt(val);
                        if (input === subPosXInput || input === subPosXSlider) props.x = parseFloat(val);
                        if (input === subPosYInput || input === subPosYSlider) props.y = parseFloat(val);
                        if (input === subScaleInput || input === subScaleSlider) props.scale = parseInt(val);
                        
                        if (Object.keys(props).length > 0) {
                            window.OverlayManager.updateOverlay(ovId, props);
                            if (typeof updatePreview === 'function') updatePreview(time);
                            return;
                        }
                    }

                    // 3. Fallback to Subtitles (Strict: Only if selected)
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                if (input === subSizeInput || input === subSizeSlider) sub.fontSize = parseInt(val);
                                if (input === subRotationInput || input === subRotationSlider) sub.rotation = parseInt(val);
                                if (input === subWrapInput || input === subWrapSlider) sub.wrapWidth = parseInt(val);
                                if (input === animDurationSlider || input === animDurationInput) sub.animDuration = parseInt(val);
                                if (input === subShadowX || input === subShadowXInput) sub.shadowX = parseInt(val);
                                if (input === subShadowY || input === subShadowYInput) sub.shadowY = parseInt(val);
                                if (input === subShadowBlur || input === subShadowBlurInput) sub.shadowBlur = parseInt(val);
                                if (input === subShadowEnabled) {
                                    sub.shadowEnabled = checked;
                                    if (checked && (sub.shadowColor === '#00000000' || !sub.shadowColor)) {
                                        sub.shadowColor = '#000000cc'; // Default to visible black shadow
                                    }
                                }
                                if (input === animKaraokePop) sub.karaokePop = checked;
                                if (input === subPosXInput || input === subPosXSlider) sub.x = parseFloat(val) / 100;
                                if (input === subPosYInput || input === subPosYSlider) sub.y = parseFloat(val) / 100;
                                if (input === subScaleInput || input === subScaleSlider) sub.scale = parseFloat(val) / 100;
                                if (input === pulseIntensityInput || input === pulseIntensitySlider) sub.pulseIntensity = parseInt(val);
                                if (input === subStrokeWidthSlider || input === subStrokeWidthInput) sub.strokeWidth = parseFloat(val);
                                if (input === subSpacingSlider || input === subSpacingInput) sub.letterSpacing = parseFloat(val);
                            }
                        });
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                    }
                });

                input.addEventListener('change', () => {
                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId) {
                        if (typeof ipcRenderer !== 'undefined') {
                            if (typeof videoSegments !== 'undefined') ipcRenderer.invoke('save-video-segments', videoSegments);
                            if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
                        }
                    } else {
                        if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') {
                            ipcRenderer.invoke('save-subtitles', subtitles);
                        }
                    }
                });
            });

            // Animation Chip Listener
            if (typeof animEntranceChips !== 'undefined' && animEntranceChips) {
                animEntranceChips.addEventListener('click', (e) => {
                    const chip = e.target.closest('.chip');
                    if (!chip) return;

                    const value = chip.dataset.value;
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];
                    if (targetSubIds.length === 0 && typeof getActivePrimarySub === 'function') {
                        const activeHead = getActivePrimarySub(time);
                        if (activeHead) targetSubIds = [activeHead.id];
                    }

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                sub.entranceEffect = value;
                            }
                        });
                        
                        animEntranceChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
                        
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Exit Animation Chip Listener
            if (typeof animExitChips !== 'undefined' && animExitChips) {
                animExitChips.addEventListener('click', (e) => {
                    const chip = e.target.closest('.chip');
                    if (!chip) return;

                    const value = chip.dataset.value;
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];
                    if (targetSubIds.length === 0 && typeof getActivePrimarySub === 'function') {
                        const activeHead = getActivePrimarySub(time);
                        if (activeHead) targetSubIds = [activeHead.id];
                    }

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                sub.exitEffect = value;
                            }
                        });
                        
                        animExitChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
                        
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Exit Duration input
            if (typeof animExitDurationInput !== 'undefined' && animExitDurationInput) {
                animExitDurationInput.addEventListener('input', (e) => {
                    const value = parseInt(e.target.value);
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];
                    if (targetSubIds.length === 0 && typeof getActivePrimarySub === 'function') {
                        const activeHead = getActivePrimarySub(time);
                        if (activeHead) targetSubIds = [activeHead.id];
                    }

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                sub.exitDuration = value;
                            }
                        });
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                    }
                });

                animExitDurationInput.addEventListener('change', () => {
                    if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') {
                        ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Font Chip Listener
            if (typeof subFontOverride !== 'undefined' && subFontOverride) {
                subFontOverride.addEventListener('click', (e) => {
                    const chip = e.target.closest('.font-chip');
                    if (!chip) return;

                    const value = chip.dataset.value;
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];
                    if (targetSubIds.length === 0 && typeof getActivePrimarySub === 'function') {
                        const activeHead = getActivePrimarySub(time);
                        if (activeHead) targetSubIds = [activeHead.id];
                    }

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                sub.fontOverride = value;
                            }
                        });
                        
                        subFontOverride.querySelectorAll('.font-chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
                        
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Text Case Chip Listener
            if (typeof subCaseChips !== 'undefined' && subCaseChips) {
                subCaseChips.addEventListener('click', (e) => {
                    const chip = e.target.closest('.chip');
                    if (!chip) return;

                    const value = chip.dataset.value;
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];
                    if (targetSubIds.length === 0 && typeof getActivePrimarySub === 'function') {
                        const activeHead = getActivePrimarySub(time);
                        if (activeHead) targetSubIds = [activeHead.id];
                    }

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                sub.textCase = value;
                            }
                        });
                        
                        subCaseChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === value));
                        
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Reset Rotation Button
            if (typeof resetRotationBtn !== 'undefined' && resetRotationBtn) {
                resetRotationBtn.addEventListener('click', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    if (typeof window.OverlayManager !== 'undefined' && window.OverlayManager.selectedId) {
                        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: 0 });
                        if (typeof subRotationInput !== 'undefined') subRotationInput.value = 0;
                        if (typeof subRotationSlider !== 'undefined') subRotationSlider.value = 0;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        return;
                    }

                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId) {
                        const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) || 
                                    (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                        if (seg) {
                            if (typeof pushToHistory === 'function') pushToHistory();
                            seg.rotation = 0;
                            if (typeof subRotationInput !== 'undefined') subRotationInput.value = 0;
                            if (typeof subRotationSlider !== 'undefined') subRotationSlider.value = 0;
                            if (typeof updatePreview === 'function') updatePreview(time);
                            if (typeof ipcRenderer !== 'undefined') {
                                if (typeof videoSegments !== 'undefined') ipcRenderer.invoke('save-video-segments', videoSegments);
                                if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
                            }
                        }
                        return;
                    }

                    if (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0 && typeof subtitles !== 'undefined') {
                        if (typeof pushToHistory === 'function') pushToHistory();
                        selectedSubtitleIds.forEach(id => {
                            const sub = subtitles.find(s => s.id == id);
                            if (sub) sub.rotation = 0;
                        });
                        if (typeof subRotationInput !== 'undefined') subRotationInput.value = 0;
                        if (typeof subRotationSlider !== 'undefined') subRotationSlider.value = 0;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Reset Scale Button
            if (typeof resetScaleBtn !== 'undefined' && resetScaleBtn) {
                resetScaleBtn.addEventListener('click', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    if (typeof window.OverlayManager !== 'undefined' && window.OverlayManager.selectedId) {
                        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: 100 });
                        if (typeof subScaleInput !== 'undefined') subScaleInput.value = 100;
                        if (typeof subScaleSlider !== 'undefined') subScaleSlider.value = 100;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        return;
                    }

                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId) {
                        const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) || 
                                    (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                        if (seg) {
                            if (typeof pushToHistory === 'function') pushToHistory();
                            seg.scale = 1.0;
                            if (typeof subScaleInput !== 'undefined') subScaleInput.value = 100;
                            if (typeof subScaleSlider !== 'undefined') subScaleSlider.value = 100;
                            if (typeof updatePreview === 'function') updatePreview(time);
                            if (typeof ipcRenderer !== 'undefined') {
                                if (typeof videoSegments !== 'undefined') ipcRenderer.invoke('save-video-segments', videoSegments);
                                if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
                            }
                        }
                        return;
                    }

                    if (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0 && typeof subtitles !== 'undefined') {
                        if (typeof pushToHistory === 'function') pushToHistory();
                        selectedSubtitleIds.forEach(id => {
                            const sub = subtitles.find(s => s.id == id);
                            if (sub) sub.scale = 1.0;
                        });
                        if (typeof subScaleInput !== 'undefined') subScaleInput.value = 100;
                        if (typeof subScaleSlider !== 'undefined') subScaleSlider.value = 100;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Reset Pos X Button
            if (typeof resetPosXBtn !== 'undefined' && resetPosXBtn) {
                resetPosXBtn.addEventListener('click', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    if (typeof window.OverlayManager !== 'undefined' && window.OverlayManager.selectedId) {
                        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { x: 50 });
                        if (typeof subPosXInput !== 'undefined') subPosXInput.value = "50.0";
                        if (typeof subPosXSlider !== 'undefined') subPosXSlider.value = 50;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        return;
                    }

                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId) {
                        const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) || 
                                    (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                        if (seg) {
                            if (typeof pushToHistory === 'function') pushToHistory();
                            seg.x = 50;
                            if (typeof subPosXInput !== 'undefined') subPosXInput.value = "50.0";
                            if (typeof subPosXSlider !== 'undefined') subPosXSlider.value = 50;
                            if (typeof updatePreview === 'function') updatePreview(time);
                            if (typeof ipcRenderer !== 'undefined') {
                                if (typeof videoSegments !== 'undefined') ipcRenderer.invoke('save-video-segments', videoSegments);
                                if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
                            }
                        }
                        return;
                    }

                    if (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0 && typeof subtitles !== 'undefined') {
                        if (typeof pushToHistory === 'function') pushToHistory();
                        selectedSubtitleIds.forEach(id => {
                            const sub = subtitles.find(s => s.id == id);
                            if (sub) sub.x = 0.5;
                        });
                        if (typeof subPosXInput !== 'undefined') subPosXInput.value = "50.0";
                        if (typeof subPosXSlider !== 'undefined') subPosXSlider.value = 50;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

            // Reset Pos Y Button
            if (typeof resetPosYBtn !== 'undefined' && resetPosYBtn) {
                resetPosYBtn.addEventListener('click', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    
                    if (typeof window.OverlayManager !== 'undefined' && window.OverlayManager.selectedId) {
                        window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { y: 50 });
                        if (typeof subPosYInput !== 'undefined') subPosYInput.value = "50.0";
                        if (typeof subPosYSlider !== 'undefined') subPosYSlider.value = 50;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        return;
                    }

                    if (typeof selectedBackgroundId !== 'undefined' && selectedBackgroundId) {
                        const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) || 
                                    (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                        if (seg) {
                            if (typeof pushToHistory === 'function') pushToHistory();
                            seg.y = 50;
                            if (typeof subPosYInput !== 'undefined') subPosYInput.value = "50.0";
                            if (typeof subPosYSlider !== 'undefined') subPosYSlider.value = 50;
                            if (typeof updatePreview === 'function') updatePreview(time);
                            if (typeof ipcRenderer !== 'undefined') {
                                if (typeof videoSegments !== 'undefined') ipcRenderer.invoke('save-video-segments', videoSegments);
                                if (typeof backgrounds !== 'undefined') ipcRenderer.invoke('save-backgrounds', backgrounds);
                            }
                        }
                        return;
                    }

                    if (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0 && typeof subtitles !== 'undefined') {
                        if (typeof pushToHistory === 'function') pushToHistory();
                        selectedSubtitleIds.forEach(id => {
                            const sub = subtitles.find(s => s.id == id);
                            if (sub) sub.y = 0.5;
                        });
                        if (typeof subPosYInput !== 'undefined') subPosYInput.value = "50.0";
                        if (typeof subPosYSlider !== 'undefined') subPosYSlider.value = 50;
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            }

        } catch (error) {
            console.error('[SidebarPropertyBindings] Error initializing bindings:', error);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.SidebarPropertyBindings) window.SidebarPropertyBindings.init();
    }, 100);
});
