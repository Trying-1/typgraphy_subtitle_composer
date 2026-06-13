let recentColors = ['#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#000000'];
let isDraggingColor = false;

window.ColorPickerManager = {
    init: function() {
        const layerTextBtn = document.getElementById('layer-primary');
        const layerStrokeBtn = document.getElementById('layer-outline'); 
        const layerBgBtn = document.getElementById('layer-bg'); 
        const layerShadowBtn = document.getElementById('layer-shadow');
        const layerHighlightBtn = document.getElementById('layer-highlight');
        const layerHighlightShadowBtn = document.getElementById('layer-highlight-shadow');
        const layerCanvasBtn = document.getElementById('layer-canvas');
        const colorPalette = document.getElementById('recent-colors-palette');
        const videoContainer = document.getElementById('video-container');
        const canvasBg = document.getElementById('canvas-bg');

        function updateLayerButtons() {
            [layerTextBtn, layerStrokeBtn, layerBgBtn, layerShadowBtn, layerHighlightBtn, layerHighlightShadowBtn, layerCanvasBtn].forEach(btn => {
                if (btn) btn.classList.remove('active');
            });
            if (typeof currentColorLayer === 'undefined') return;
            if (currentColorLayer === 'text' && layerTextBtn) layerTextBtn.classList.add('active');
            if (currentColorLayer === 'stroke' && layerStrokeBtn) layerStrokeBtn.classList.add('active');
            if (currentColorLayer === 'bg' && layerBgBtn) layerBgBtn.classList.add('active');
            if (currentColorLayer === 'shadow' && layerShadowBtn) layerShadowBtn.classList.add('active');
            if (currentColorLayer === 'highlight' && layerHighlightBtn) layerHighlightBtn.classList.add('active');
            if (currentColorLayer === 'highlight-shadow' && layerHighlightShadowBtn) layerHighlightShadowBtn.classList.add('active');
            if (currentColorLayer === 'canvas' && layerCanvasBtn) layerCanvasBtn.classList.add('active');
        }

        if (layerTextBtn) layerTextBtn.onclick = () => { currentColorLayer = 'text'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerStrokeBtn) layerStrokeBtn.onclick = () => { currentColorLayer = 'stroke'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerBgBtn) layerBgBtn.onclick = () => { currentColorLayer = 'bg'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerShadowBtn) layerShadowBtn.onclick = () => { currentColorLayer = 'shadow'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerHighlightBtn) layerHighlightBtn.onclick = () => { currentColorLayer = 'highlight'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerHighlightShadowBtn) layerHighlightShadowBtn.onclick = () => { currentColorLayer = 'highlight-shadow'; updateLayerButtons(); window.syncPickerToActiveLayer(); };
        if (layerCanvasBtn) layerCanvasBtn.onclick = () => { currentColorLayer = 'canvas'; updateLayerButtons(); window.syncPickerToActiveLayer(); };

        if (typeof iro !== 'undefined' && document.getElementById('color-picker-container')) {
            window.colorPicker = new iro.ColorPicker("#color-picker-container", {
                width: 150, 
                color: "#000000ff",
                padding: 0,
                handleRadius: 6,
                layout: [
                    { component: iro.ui.Box },
                    { component: iro.ui.Slider, options: { sliderType: 'hue' } },
                    { component: iro.ui.Slider, options: { sliderType: 'alpha' } }
                ]
            });

            window.colorPicker.on('input:start', () => { isDraggingColor = true; });

            window.colorPicker.on('color:change', (color) => {
                if (typeof wavesurfer === 'undefined' || typeof currentColorLayer === 'undefined') return;
                const time = wavesurfer.getCurrentTime();
                const hex = color.hex8String;
                let targetSubIds = typeof selectedSubtitleIds !== 'undefined' ? selectedSubtitleIds : [];

                if (currentColorLayer === 'text') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.color = hex; });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'stroke') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.strokeColor = hex; });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'bg') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.backgroundColor = hex; });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'shadow') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.shadowColor = hex; });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'highlight') {
                    subtitles.forEach(s => { 
                        if (targetSubIds.includes(s.id)) {
                            s.highlightColor = hex;
                            if (s.isRich) {
                                s.text = s.text.replace(/style="color: #([0-9a-fA-F]{6});?"/gi, `style="color: ${hex.substring(0,7).toLowerCase()};"`);
                            }
                        }
                    });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'highlight-shadow') {
                    subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightShadowColor = hex; });
                    if (typeof updatePreview === 'function') updatePreview(time);
                    if (typeof syncJassub === 'function') syncJassub();
                } else if (currentColorLayer === 'canvas') {
                    globalCanvasColor = hex;
                    if (videoContainer) videoContainer.style.backgroundColor = hex.substring(0, 7);
                    if (canvasBg) canvasBg.style.backgroundColor = hex.substring(0, 7);
                }
            });

            window.colorPicker.on('input:end', (color) => {
                isDraggingColor = false;
                const hex = color.hex8String;
                if (typeof pushToHistory === 'function') pushToHistory();
                
                if (recentColors[0] !== hex) {
                    recentColors = [hex, ...recentColors.filter(c => c !== hex)].slice(0, 10);
                    window.renderRecentColors();
                }
                if (typeof currentColorLayer !== 'undefined' && currentColorLayer === 'canvas') {
                    if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-canvas-color', hex);
                }
                if (typeof ipcRenderer !== 'undefined' && typeof subtitles !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
            });
        }

        window.syncPickerToActiveLayer = function() {
            if (!window.colorPicker || typeof wavesurfer === 'undefined' || typeof getSidebarTargetSub !== 'function' || typeof currentColorLayer === 'undefined') return;
            const time = wavesurfer.getCurrentTime();
            const activeSub = getSidebarTargetSub(time);
            
            if (currentColorLayer === 'canvas') {
                if (typeof globalCanvasColor !== 'undefined') window.colorPicker.color.hex8String = globalCanvasColor;
            } else if (activeSub) {
                if (currentColorLayer === 'text') {
                    window.colorPicker.color.hex8String = activeSub.color || '#000000ff';
                } else if (currentColorLayer === 'stroke') {
                    window.colorPicker.color.hex8String = activeSub.strokeColor || '#000000ff';
                } else if (currentColorLayer === 'bg') {
                    window.colorPicker.color.hex8String = activeSub.backgroundColor || '#00000000';
                } else if (currentColorLayer === 'shadow') {
                    window.colorPicker.color.hex8String = activeSub.shadowColor || '#000000cc';
                } else if (currentColorLayer === 'highlight') {
                    window.colorPicker.color.hex8String = activeSub.highlightColor || '#ffff00ff';
                } else if (currentColorLayer === 'highlight-shadow') {
                    window.colorPicker.color.hex8String = activeSub.highlightShadowColor || '#000000ff';
                }
            }
        };

        window.renderRecentColors = function() {
            if (!colorPalette) return;
            colorPalette.innerHTML = '';
            
            let activeColor = '';
            if (typeof wavesurfer !== 'undefined' && typeof getActivePrimarySub === 'function') {
                const time = wavesurfer.getCurrentTime();
                const activeSub = getActivePrimarySub(time);
                activeColor = activeSub ? (activeSub.color || '#000000ff') : '';
            }

            recentColors.forEach(hex => {
                const swatch = document.createElement('div');
                swatch.className = 'color-swatch';
                swatch.style.background = hex; 
                if (hex === activeColor) swatch.classList.add('selected');
                
                swatch.addEventListener('click', () => {
                    if (!window.colorPicker || typeof currentColorLayer === 'undefined') return;
                    window.colorPicker.color.hex8String = hex;
                    
                    if (typeof selectedSubtitleIds !== 'undefined' && selectedSubtitleIds.length > 0) {
                        const targetSubIds = selectedSubtitleIds;
                        if (currentColorLayer === 'text') {
                            subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.color = hex; });
                        } else if (currentColorLayer === 'bg') {
                            subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.backgroundColor = hex; });
                        } else if (currentColorLayer === 'shadow') {
                            subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.shadowColor = hex; });
                        } else if (currentColorLayer === 'highlight') {
                            subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightColor = hex; });
                        } else if (currentColorLayer === 'highlight-shadow') {
                            subtitles.forEach(s => { if (targetSubIds.includes(s.id)) s.highlightShadowColor = hex; });
                        }
                        
                        if (typeof updatePreview === 'function' && typeof wavesurfer !== 'undefined') updatePreview(wavesurfer.getCurrentTime());
                        if (typeof syncJassub === 'function') syncJassub();
                        window.renderRecentColors();
                        if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
                    }
                });
                
                colorPalette.appendChild(swatch);
            });
        };
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.ColorPickerManager) window.ColorPickerManager.init();
    }, 150);
});
