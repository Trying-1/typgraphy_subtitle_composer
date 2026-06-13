window.PlaybackSidebarSync = {
    sync: function(time, activeSub) {
        const subPropsPanel = document.getElementById('sub-props-panel');
        const previewWrapBox = document.getElementById('preview-wrap-box');
        
        if (activeSub && subPropsPanel && previewWrapBox) {
            previewWrapBox.style.padding = '0';
            previewWrapBox.style.justifyContent = 'flex-start';
            
            document.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
            const subAlign = activeSub.textAlign || 'center';
            const activeBtn = document.getElementById(`sub-align-${subAlign}`);
            if (activeBtn) activeBtn.classList.add('active');
            
            subPropsPanel.classList.add('visible');
        } else if (subPropsPanel) {
            subPropsPanel.classList.remove('visible');
        }

        if (window.selectedBackgroundId) {
            const selectedVideoSeg = (window.videoSegments || []).find(s => s.id === window.selectedBackgroundId) || 
                                     (window.backgrounds || []).find(s => s.id === window.selectedBackgroundId);
            if (selectedVideoSeg && window.VideoTransformManager) {
                window.VideoTransformManager.updateUI(selectedVideoSeg);
                if (subPropsPanel) subPropsPanel.classList.add('visible');
            }
        }

        const isEditingSub = window.selectedSubtitleIds && window.selectedSubtitleIds.length > 0;
        
        if (isEditingSub && activeSub && 
            document.activeElement !== document.getElementById('sub-size-input') && 
            document.activeElement !== document.getElementById('sub-size') &&
            !window.isDraggingColor) { 
            
            if (window.syncPickerToActiveLayer) window.syncPickerToActiveLayer();
            
            const setVal = (id, val) => { const el = document.getElementById(id); if(el) el.value = val; };
            setVal('sub-size-input', activeSub.fontSize || 32);
            setVal('sub-size', activeSub.fontSize || 32);
            setVal('sub-scale-input', Math.round((activeSub.scale || 1.0) * 100));
            setVal('sub-scale', Math.round((activeSub.scale || 1.0) * 100));
            
            const activeFont = activeSub.fontOverride || '';
            const subFontOverride = document.getElementById('sub-font-override');
            if (subFontOverride) {
                subFontOverride.querySelectorAll('.font-chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.value === activeFont);
                });
            }

            const activeCase = activeSub.textCase || 'normal';
            const subCaseChips = document.getElementById('sub-case-chips');
            if (subCaseChips) {
                subCaseChips.querySelectorAll('.chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.value === activeCase);
                });
            }

            setVal('sub-pos-x-input', ((activeSub.x ?? 0.5) * 100).toFixed(1));
            setVal('sub-pos-x', (activeSub.x ?? 0.5) * 100);
            setVal('sub-pos-y-input', ((activeSub.y ?? 0.8) * 100).toFixed(1));
            setVal('sub-pos-y', (activeSub.y ?? 0.8) * 100);
            
            setVal('sub-wrap-input', activeSub.wrapWidth || 95);
            setVal('sub-wrap', activeSub.wrapWidth || 95);
            
            setVal('sub-shadow-x', activeSub.shadowX ?? (activeSub.shadowOffset ?? 2));
            setVal('sub-shadow-x-input', activeSub.shadowX ?? (activeSub.shadowOffset ?? 2));
            setVal('sub-shadow-y', activeSub.shadowY ?? (activeSub.shadowOffset ?? 2));
            setVal('sub-shadow-y-input', activeSub.shadowY ?? (activeSub.shadowOffset ?? 2));
            setVal('sub-shadow-blur', activeSub.shadowBlur ?? 4);
            setVal('sub-shadow-blur-input', activeSub.shadowBlur ?? 4);
            
            const shadowEnabled = document.getElementById('sub-shadow-enabled');
            if (shadowEnabled) shadowEnabled.checked = activeSub.shadowEnabled ?? false;

            setVal('sub-stroke-width', activeSub.strokeWidth ?? 0);
            setVal('sub-stroke-width-input', activeSub.strokeWidth ?? 0);
            setVal('sub-spacing', activeSub.letterSpacing ?? 0);
            setVal('sub-spacing-input', activeSub.letterSpacing ?? 0);

            const activeEffect = activeSub.entranceEffect || 'none';
            const animEntranceChips = document.getElementById('anim-entrance-chips');
            if (animEntranceChips) {
                animEntranceChips.querySelectorAll('.chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.value === activeEffect);
                });
            }

            const activeExitEffect = activeSub.exitEffect || 'none';
            const animExitChips = document.getElementById('anim-exit-chips');
            if (animExitChips) {
                animExitChips.querySelectorAll('.chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.value === activeExitEffect);
                });
            }

            setVal('anim-duration-input', activeSub.animDuration || 300);
            setVal('anim-duration', activeSub.animDuration || 300);
            
            setVal('pulse-intensity-input', activeSub.pulseIntensity || 0);
            setVal('pulse-intensity', activeSub.pulseIntensity || 0);
            
            const karaokePop = document.getElementById('anim-karaoke-pop');
            if (karaokePop) karaokePop.checked = activeSub.karaokePop || false;

            if (window.renderRecentColors) window.renderRecentColors();
        }
    }
};
