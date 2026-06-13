window.ShortcutBindings = {
    init: function() {
        window.ShortcutManager.init();

        window.ShortcutManager.onKeyDown({ key: 'q', preventDefault: false }, () => {
            isQDown = true;
        });

        window.ShortcutManager.onKeyDown({ key: 'z', ctrl: true }, () => { if (typeof window.undoActions === 'function') window.undoActions(); });
        window.ShortcutManager.onKeyDown({ key: 'y', ctrl: true }, () => { if (typeof window.redoActions === 'function') window.redoActions(); });
        window.ShortcutManager.onKeyDown({ key: 'z', ctrl: true, shift: true }, () => { if (typeof window.redoActions === 'function') window.redoActions(); });

        window.ShortcutManager.onKeyDown({ key: 'a', ctrl: true, shift: true }, () => {
            selectedSubtitleIds = subtitles.map(s => s.id);
            renderSubtitleTrack();
            renderSubtitleList();
            updatePreview(wavesurfer.getCurrentTime());
        });

        window.ShortcutManager.onKeyDown({ key: 'e', ctrl: false, shift: false, alt: false }, () => {
            exportVideoBtn.click();
        });

        window.ShortcutManager.onKeyDown({ key: 't' }, () => {
            applyStaircaseStack();
        });

        window.ShortcutManager.onKeyDown({ key: 'c', ctrl: false, shift: false, alt: false }, () => {
            splitSelectedSegment();
        });

        window.ShortcutManager.onKeyDown({ key: 'f' }, () => {
            if (selectedSubtitleIds.length > 0) {
                const firstSub = subtitles.find(s => selectedSubtitleIds.includes(s.id));
                const currentFont = firstSub ? (firstSub.fontOverride || projectDefaultFont) : projectDefaultFont;
                const previewText = firstSub ? firstSub.text : 'Font Preview';
                
                const originalFonts = new Map();
                subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                    originalFonts.set(sub.id, sub.fontOverride);
                });

                window.FontPicker.show(
                    cachedFonts, 
                    cachedFavorites, 
                    currentFont,
                    previewText,
                    (fontName) => {
                        pushToHistory();
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.fontOverride = fontName;
                        });
                        renderSubtitleTrack();
                        renderSubtitleList();
                        updatePreview(wavesurfer.getCurrentTime());
                        syncJassub();
                        updatePreview(wavesurfer.getCurrentTime());
                        ipcRenderer.invoke('save-subtitles', subtitles);
                        showToast(`Font set to: ${fontName}`);
                    },
                    (fontName) => {
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.fontOverride = fontName;
                        });
                        syncJassub(true);
                    },
                    () => {
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.fontOverride = originalFonts.get(sub.id);
                        });
                        syncJassub();
                        updatePreview(wavesurfer.getCurrentTime());
                    },
                    (fontName) => {
                        if (cachedFavorites.includes(fontName)) {
                            cachedFavorites = cachedFavorites.filter(f => f !== fontName);
                        } else {
                            cachedFavorites.push(fontName);
                        }
                        ipcRenderer.invoke('save-favorite-fonts', cachedFavorites);
                    }
                );
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'k' }, (e) => {
            if (window.OverlayManager && window.OverlayManager.selectedId) {
                if (e.shiftKey) {
                    if (confirm('Clear ALL keyframes for this overlay?')) {
                        window.OverlayManager.clearKeyframes(window.OverlayManager.selectedId);
                        showToast('Keyframes Cleared', 'info');
                    }
                } else {
                    window.OverlayManager.addKeyframeAtCurrentTime(window.OverlayManager.selectedId);
                    showToast('Keyframe Pinned 💎');
                }
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'i' }, () => {
            if (selectedSubtitleIds.length > 0) {
                const firstSub = subtitles.find(s => selectedSubtitleIds.includes(s.id));
                const currentColor = firstSub ? (firstSub.color || '#000000') : '#000000';

                const originalColors = new Map();
                subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                    originalColors.set(sub.id, sub.color);
                });
                
                window.QuickColorPicker.show(
                    currentColor,
                    (hex) => {
                        pushToHistory();
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.color = hex;
                        });
                        renderSubtitleTrack();
                        renderSubtitleList();
                        updatePreview(wavesurfer.getCurrentTime());
                        syncJassub();
                        updatePreview(wavesurfer.getCurrentTime());
                        ipcRenderer.invoke('save-subtitles', subtitles);
                        showToast(`Color set to: ${hex}`);
                    },
                    (hex) => {
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.color = hex;
                        });
                        syncJassub(true);
                    },
                    () => {
                        subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(sub => {
                            sub.color = originalColors.get(sub.id);
                        });
                        syncJassub();
                        updatePreview(wavesurfer.getCurrentTime());
                    }
                );
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'o' }, () => {
            if (window.OverlayPicker && window.OverlayManager) {
                window.OverlayPicker.show(window.OverlayManager.library, (assetId) => {
                    window.OverlayManager.instantiateFromLibrary(assetId);
                    
                    const timelineSubTabBtn = document.querySelector('.ov-subtab-btn[data-ov-tab="ov-timeline-panel"]');
                    if (timelineSubTabBtn && !timelineSubTabBtn.classList.contains('active')) {
                        timelineSubTabBtn.click();
                    }
                });
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'a', ctrl: true }, () => {
            const time = wavesurfer.getCurrentTime();
            const focusSub = getActivePrimarySub(time);

            if (focusSub) {
                const focusTrack = focusSub.track ?? 0;
                selectedSubtitleIds = subtitles
                    .filter(s => (s.track ?? 0) === focusTrack)
                    .map(s => s.id);
            } else {
                selectedSubtitleIds = subtitles.map(s => s.id);
            }

            renderSubtitleTrack();
            renderSubtitleList();
            updatePreview(time);
        });

        window.ShortcutManager.onKeyDown({ alt: true, key: (k) => k >= '1' && k <= '9' }, (e) => {
            const targetTrack = parseInt(e.key) - 1;
            if (selectedSubtitleIds.length > 0) {
                subtitles.filter(s => selectedSubtitleIds.includes(s.id)).forEach(s => {
                    let finalTrack = targetTrack;
                    while (hasCollision(s.id, finalTrack, s.start, s.end)) {
                        finalTrack++;
                    }
                    s.track = finalTrack;
                });
                renderSubtitleTrack();
                ipcRenderer.invoke('save-subtitles', subtitles);
                showToast(`Moved to Track ${targetTrack + 1}`);
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'Backspace' }, () => { if (window.MacroManager) window.MacroManager.deleteSelectedSegments(); });
        window.ShortcutManager.onKeyDown({ key: 'Delete' }, () => { if (window.MacroManager) window.MacroManager.deleteSelectedSegments(); });

        window.ShortcutManager.onKeyDown({ key: 's', preventDefault: false }, () => {
            if (!isSKeyPressed) { isSKeyPressed = true; hasUsedSKeyAction = false; }
        });
        window.ShortcutManager.onKeyDown({ key: 'r', preventDefault: false }, () => {
            if (!isRKeyPressed) { isRKeyPressed = true; hasUsedRKeyAction = false; }
        });
        window.ShortcutManager.onKeyDown({ key: 'x', preventDefault: false }, () => {
            if (!isXKeyPressed) { isXKeyPressed = true; hasUsedXKeyAction = false; }
        });
        window.ShortcutManager.onKeyDown({ key: 'y', preventDefault: false }, () => {
            if (!isYKeyPressed) { isYKeyPressed = true; hasUsedYKeyAction = false; }
        });

        window.ShortcutManager.onKeyDown({ key: 's', alt: true, preventDefault: false }, () => {
            if (currentStartTime === null) {
                currentStartTime = wavesurfer.getCurrentTime();
                renderSubtitleTrack(); 
            } else {
                console.log('Already marking start');
            }
        });

        window.ShortcutManager.onKeyDown({ key: 'e', alt: true, preventDefault: false }, () => {
            if (currentStartTime !== null) {
                const end = wavesurfer.getCurrentTime();
                let finalTrack = 0;
                while (hasCollision(null, finalTrack, currentStartTime, end)) {
                    finalTrack++;
                }
                subtitles.push({ 
                    id: Date.now(), 
                    start: currentStartTime, 
                    end: end, 
                    text: 'New Segment', 
                    x: 50, 
                    y: 50, 
                    color: '#000000ff',
                    shadowColor: '#00000000',
                    align: 'center',
                    entranceEffect: 'glitch',
                    track: finalTrack,
                    originalStart: currentStartTime,
                    originalEnd: end,
                    originalTrack: finalTrack
                });
                currentStartTime = null;
                renderSubtitleTrack();
                renderSubtitleList();
                ipcRenderer.invoke('save-subtitles', subtitles);
            }
        });

        window.ShortcutManager.onKeyDown({ key: ' ' }, () => {
            wavesurfer.playPause();
        });

        window.ShortcutManager.onKeyDown({ key: 'm', preventDefault: false }, () => {
            addMarker(wavesurfer.getCurrentTime());
        });

        window.ShortcutManager.onKeyDown({ key: 'c', preventDefault: false }, () => {
            clearMarkers(); // Wait, in renderer.js this was `if (e.key.toLowerCase() === 'c') clearMarkers();`. Since splitSegment had `!ctrl !shift !alt`, clearMarkers is only reachable if modifiers are pressed. I will map it to ctrl+c for sanity, but let's keep original logic. If user pressed 'c' without modifiers, it hits splitSegment and stops. If user presses Ctrl+C, it hits this.
            // Let's bind it to Ctrl+M or Shift+M, wait, the original logic didn't have modifiers, so it was just buggy. Let's make it Ctrl+M to clear markers for sanity, or shift+C. I will use shift+c.
        });
        window.ShortcutManager.onKeyDown({ key: 'c', shift: true, preventDefault: false }, () => {
            clearMarkers();
        });

        window.ShortcutManager.onKeyDown({ key: 'ArrowLeft' }, (e) => {
            const skip = e.shiftKey ? 0.5 : 2;
            const newTime = Math.max(0, wavesurfer.getCurrentTime() - skip);
            wavesurfer.setTime(newTime);
            if (isVideo) mainVideo.currentTime = newTime;
        });

        window.ShortcutManager.onKeyDown({ key: 'ArrowRight' }, (e) => {
            const skip = e.shiftKey ? 0.5 : 2;
            const newTime = Math.min(wavesurfer.getDuration(), wavesurfer.getCurrentTime() + skip);
            wavesurfer.setTime(newTime);
            if (isVideo) mainVideo.currentTime = newTime;
        });

        // --- KEYUP ---
        window.ShortcutManager.onKeyUp({ key: 'q', preventDefault: false }, () => {
            isQDown = false;
        });

        window.ShortcutManager.onKeyUp({ key: 's', preventDefault: false }, () => {
            const time = wavesurfer.getCurrentTime();
            const activeSub = getActivePrimarySub(time);
            if (!hasUsedSKeyAction) {
                if (window.OverlayManager && window.OverlayManager.selectedId) {
                    window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { scale: 100 });
                    const ovScaleInput = document.getElementById('overlay-scale');
                    if (ovScaleInput) ovScaleInput.value = 100;
                } else if (activeSub) {
                    pushToHistory();
                    activeSub.scale = 1.0;
                    subScaleInput.value = 100;
                    subScaleSlider.value = 100;
                    updatePreview(time);
                    syncJassub();
                }
            }
            isSKeyPressed = false;
            hasUsedSKeyAction = false;
        });

        window.ShortcutManager.onKeyUp({ key: 'r', preventDefault: false }, () => {
            const time = wavesurfer.getCurrentTime();
            const activeSub = getActivePrimarySub(time);
            if (!hasUsedRKeyAction) {
                if (window.OverlayManager && window.OverlayManager.selectedId) {
                    window.OverlayManager.updateOverlay(window.OverlayManager.selectedId, { rotation: 0 });
                    const ovRotInput = document.getElementById('overlay-rotation');
                    if (ovRotInput) ovRotInput.value = 0;
                } else if (activeSub) {
                    pushToHistory();
                    activeSub.rotation = 0;
                    subRotationInput.value = 0;
                    subRotationSlider.value = 0;
                    updatePreview(time);
                    syncJassub();
                }
            }
            isRKeyPressed = false;
            hasUsedRKeyAction = false;
        });

        window.ShortcutManager.onKeyUp({ key: 'x', preventDefault: false }, () => {
            if (!hasUsedXKeyAction) {
                const resetBtn = document.getElementById('reset-pos-x-btn');
                if (resetBtn) resetBtn.click();
            }
            isXKeyPressed = false;
            hasUsedXKeyAction = false;
        });

        window.ShortcutManager.onKeyUp({ key: 'y', preventDefault: false }, () => {
            if (!hasUsedYKeyAction) {
                const resetBtn = document.getElementById('reset-pos-y-btn');
                if (resetBtn) resetBtn.click();
            }
            isYKeyPressed = false;
            hasUsedYKeyAction = false;
        });
    }
};
