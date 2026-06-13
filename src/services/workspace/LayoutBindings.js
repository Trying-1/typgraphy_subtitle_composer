window.LayoutBindings = {
    init: function() {
        // Alignment Listeners
        ['left', 'center', 'right'].forEach(align => {
            const btn = document.getElementById(`sub-align-${align}`);
            if (btn) {
                btn.onclick = () => {
                    if (typeof wavesurfer === 'undefined' || typeof getActivePrimarySub !== 'function') return;
                    const time = wavesurfer.getCurrentTime();
                    const activeSub = getActivePrimarySub(time);
                    
                    // Batch Selection Check
                    const targetIds = (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0) ? selectedSubtitleIds : (activeSub ? [activeSub.id] : []);
                    if (targetIds.length === 0) return;

                    if (typeof pushToHistory === 'function') pushToHistory();
                    if (typeof subtitles !== 'undefined') {
                        subtitles.forEach(s => {
                            if (targetIds.includes(s.id)) {
                                s.textAlign = align;
                            }
                        });
                    }
                    
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                    if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                };
            }
        });

        // 3x3 Grid Positioning Listeners
        const anchorPoints = {
            'pos-tl': { x: 10, y: 10, align: 'left' },
            'pos-tc': { x: 50, y: 10, align: 'center' },
            'pos-tr': { x: 90, y: 10, align: 'right' },
            'pos-ml': { x: 10, y: 50, align: 'left' },
            'pos-mc': { x: 50, y: 50, align: 'center' },
            'pos-mr': { x: 90, y: 50, align: 'right' },
            'pos-bl': { x: 10, y: 90, align: 'left' },
            'pos-bc': { x: 50, y: 90, align: 'center' },
            'pos-br': { x: 90, y: 90, align: 'right' }
        };

        Object.keys(anchorPoints).forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.onclick = () => {
                    if (typeof wavesurfer === 'undefined' || typeof getActivePrimarySub !== 'function') return;
                    const time = wavesurfer.getCurrentTime();
                    const activeSub = getActivePrimarySub(time);
                    
                    const targetIds = (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0) ? selectedSubtitleIds : (activeSub ? [activeSub.id] : []);
                    if (targetIds.length === 0) return;

                    const config = anchorPoints[id];
                    if (typeof pushToHistory === 'function') pushToHistory();
                    
                    if (typeof subtitles !== 'undefined') {
                        subtitles.forEach(s => {
                            if (targetIds.includes(s.id)) {
                                // s.x and s.y are 0.0 to 1.0 (percentages), while config is 0 to 100
                                s.x = config.x / 100;
                                s.y = config.y / 100;
                                s.textAlign = config.align;
                            }
                        });
                    }

                    // Sync UI Inputs for the primary/active one
                    const subPosXInput = document.getElementById('sub-pos-x');
                    const subPosXSlider = document.getElementById('sub-pos-x-slider');
                    const subPosYInput = document.getElementById('sub-pos-y');
                    const subPosYSlider = document.getElementById('sub-pos-y-slider');

                    if (subPosXInput) subPosXInput.value = config.x;
                    if (subPosXSlider) subPosXSlider.value = config.x;
                    if (subPosYInput) subPosYInput.value = config.y;
                    if (subPosYSlider) subPosYSlider.value = config.y;
                    
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                    if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                };
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.LayoutBindings) window.LayoutBindings.init();
    }, 100);
});
