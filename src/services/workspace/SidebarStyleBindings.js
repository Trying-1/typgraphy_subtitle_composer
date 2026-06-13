window.SidebarStyleBindings = {
    init: function() {
        try {
            const inputs = [
                subWrapInput, subWrapSlider, subShadowX, subShadowXInput, subShadowY, subShadowYInput, 
                subShadowBlur, subShadowBlurInput, subShadowEnabled, subStrokeWidthSlider, subStrokeWidthInput, 
                subSpacingSlider, subSpacingInput
            ];

            inputs.forEach(input => {
                if (!input) return;
                input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    const val = input.value;
                    const checked = input.checked;
                    
                    if (input === subStrokeWidthSlider) subStrokeWidthInput.value = val;
                    if (input === subStrokeWidthInput) subStrokeWidthSlider.value = val;
                    if (input === subSpacingSlider) subSpacingInput.value = val;
                    if (input === subSpacingInput) subSpacingSlider.value = val;

                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                if (input === subWrapInput || input === subWrapSlider) sub.wrapWidth = parseInt(val);
                                if (input === subShadowX || input === subShadowXInput) sub.shadowX = parseInt(val);
                                if (input === subShadowY || input === subShadowYInput) sub.shadowY = parseInt(val);
                                if (input === subShadowBlur || input === subShadowBlurInput) sub.shadowBlur = parseInt(val);
                                if (input === subShadowEnabled) {
                                    sub.shadowEnabled = checked;
                                    if (checked && (sub.shadowColor === '#00000000' || !sub.shadowColor)) {
                                        sub.shadowColor = '#000000cc'; 
                                    }
                                }
                                if (input === subStrokeWidthSlider || input === subStrokeWidthInput) sub.strokeWidth = parseFloat(val);
                                if (input === subSpacingSlider || input === subSpacingInput) sub.letterSpacing = parseFloat(val);
                            }
                        });
                        if (typeof updatePreview === 'function') updatePreview(time);
                        if (typeof syncJassub === 'function') syncJassub();
                    }
                });

                input.addEventListener('change', () => {
                    if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') {
                        ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
            });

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

        } catch (error) {
            console.error('[SidebarStyleBindings] Error:', error);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { if (window.SidebarStyleBindings) window.SidebarStyleBindings.init(); }, 100);
});
