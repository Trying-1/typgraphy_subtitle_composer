class PaletteManager {
    constructor() {
        this.palettes = [];
    }
    
    async init() {
        try {
            const ipc = window.ipcRenderer || (typeof ipcRenderer !== 'undefined' ? ipcRenderer : null);
            if (!ipc) return;
            
            const content = await ipc.invoke('get-palettes-data');
            if (content) {
                const data = JSON.parse(content);
                this.palettes = data.palettes || [];
                this.render();
            }
        } catch (e) {
            console.error('Failed to load palettes', e);
        }
    }

    argbToHex(argb) {
        const hex = (argb >>> 0).toString(16).padStart(8, '0');
        // ARGB to #RRGGBB (discard alpha for solid colors)
        return `#${hex.substring(2)}`;
    }

    render() {
        const container = document.getElementById('palettes-assets-list');
        if (!container) return;
        
        container.innerHTML = '';
        
        this.palettes.forEach(p => {
            const colorsHex = p.colors.map(c => this.argbToHex(c));
            const bg = colorsHex[0];
            const mainText = colorsHex[1];
            const subMain = colorsHex[2];
            const normalText = colorsHex[3];

            const card = document.createElement('div');
            card.className = 'asset-item';
            card.style.background = bg;
            card.style.display = 'flex';
            card.style.flexDirection = 'column';
            card.style.justifyContent = 'center';
            card.style.alignItems = 'center';
            card.style.padding = '8px';
            card.style.gap = '8px';
            card.style.border = '1px solid rgba(255,255,255,0.1)';
            card.title = p.name;
            
            const titleEl = document.createElement('div');
            titleEl.style.fontSize = '12px';
            titleEl.style.fontWeight = 'bold';
            titleEl.style.color = mainText;
            titleEl.textContent = 'Main Text';
            
            const subEl = document.createElement('div');
            subEl.style.fontSize = '11px';
            subEl.style.color = subMain;
            subEl.textContent = 'Sub Text';
            
            const normEl = document.createElement('div');
            normEl.style.fontSize = '10px';
            normEl.style.color = normalText;
            normEl.textContent = 'Normal Text';
            
            card.appendChild(titleEl);
            card.appendChild(subEl);
            card.appendChild(normEl);
            
            card.onclick = () => {
                // Visual feedback
                document.querySelectorAll('#palettes-assets-list .asset-item').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
                
                this.applyPalette(colorsHex);
            };
            
            container.appendChild(card);
        });
    }

    applyPalette(colorsHex) {
        const [bg, mainText, subMain, normalText] = colorsHex;
        const bgColorPath = `color:${bg}`;
        
        let targetSubIds = typeof window.selectedSubtitleIds !== 'undefined' ? window.selectedSubtitleIds : [];
        
        if (targetSubIds.length > 0 && window.subtitles) {
            let minStart = Infinity;
            let maxEnd = 0;
            let appliedToSubs = false;
            
            // Apply text colors to selected subtitles
            window.subtitles.forEach(sub => {
                if (targetSubIds.includes(sub.id) || targetSubIds.includes(String(sub.id))) {
                    sub.color = mainText + 'ff'; // Main text color with alpha
                    // Kinetic typography often uses primaryColor / secondaryColor, we set both to be safe
                    sub.primaryColor = mainText;
                    sub.secondaryColor = subMain;
                    if (sub.start < minStart) minStart = sub.start;
                    if (sub.end > maxEnd) maxEnd = sub.end;
                    appliedToSubs = true;
                }
            });
            
            // Add a background segment for the selected duration
            if (appliedToSubs && minStart < maxEnd) {
                window.backgrounds = window.backgrounds || [];
                
                // Remove existing perfectly overlapping background segments to avoid stacking
                window.backgrounds = window.backgrounds.filter(bg => {
                    const isExactMatch = Math.abs(bg.start - minStart) < 0.05 && Math.abs(bg.end - maxEnd) < 0.05;
                    return !isExactMatch;
                });

                window.backgrounds.push({
                    id: crypto.randomUUID(),
                    start: minStart,
                    end: maxEnd,
                    path: bgColorPath
                });
                
                // Keep backgrounds sorted
                window.backgrounds.sort((a, b) => a.start - b.start);
                
                if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
                if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
                if (window.updatePropertiesSidebar) window.updatePropertiesSidebar();
                if (window.renderSubtitlesTrack) window.renderSubtitlesTrack();
                if (window.syncJassub) window.syncJassub();
            }
        } else {
            // Fallback: Apply globally if no subtitle is selected
            if (window.updateCanvasBackgroundColor) {
                window.updateCanvasBackgroundColor(bg);
            } else {
                const picker = document.getElementById('canvas-color-picker');
                if (picker) {
                    picker.value = bg;
                    picker.dispatchEvent(new Event('input'));
                }
            }
        }
        
        window.activePalette = { bg, mainText, subMain, normalText };
        
        if (window.showToast) {
            window.showToast('Color Palette Applied to Selection!');
        }
        
        if (window.wavesurfer && window.updatePreview) {
            window.updatePreview(window.wavesurfer.getCurrentTime());
        }
    }
}

// Bind to global scope and auto-initialize
window.PaletteManager = new PaletteManager();

window.addEventListener('DOMContentLoaded', () => {
    window.PaletteManager.init();
});
