window.SidebarAnimationBindings = {
    init: function() {
        try {
            const inputs = [
                animDurationSlider, animDurationInput, animKaraokePop, pulseIntensitySlider, pulseIntensityInput
            ];

            inputs.forEach(input => {
                if (!input) return;
                input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
                    const time = typeof wavesurfer !== 'undefined' ? wavesurfer.getCurrentTime() : 0;
                    const val = input.value;
                    const checked = input.checked;
                    
                    let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];

                    if (targetSubIds.length > 0 && typeof subtitles !== 'undefined') {
                        subtitles.forEach(sub => {
                            if (targetSubIds.includes(sub.id)) {
                                if (input === animDurationSlider || input === animDurationInput) sub.animDuration = parseInt(val);
                                if (input === animKaraokePop) sub.karaokePop = checked;
                                if (input === pulseIntensityInput || input === pulseIntensitySlider) sub.pulseIntensity = parseInt(val);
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

        } catch (error) {
            console.error('[SidebarAnimationBindings] Error:', error);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { if (window.SidebarAnimationBindings) window.SidebarAnimationBindings.init(); }, 100);
});
