window.DOMSubtitleRenderer = {
    applySubStyle: function(el, sub, currentTime = 0) {
        if (!el || !sub) return;
        
        if (sub.isRich) el.innerHTML = sub.text;
        else el.textContent = sub.text;

        el.style.display = 'inline-block';
        el.style.position = 'absolute';
        el.style.color = sub.color || '#000000';
        el.style.backgroundColor = sub.backgroundColor || 'transparent';
        el.style.borderRadius = '4px';
        el.style.fontFamily = sub.fontOverride || window.projectDefaultFont;
        el.style.textAlign = sub.textAlign || 'center';
        el.style.whiteSpace = 'pre';
        el.style.lineHeight = '1.0';
        
        const subScale = sub.scale !== undefined ? sub.scale : 1.0;
        const finalFontSize = (sub.fontSize || 50) * subScale;
        el.style.fontSize = `${finalFontSize}px`;
        el.style.textRendering = 'geometricPrecision';
        const spacing = (sub.letterSpacing || 0) * subScale;
        el.style.letterSpacing = `${spacing}px`;
        el.style.paddingLeft = `${spacing}px`; 
        
        const hasBg = sub.backgroundColor && sub.backgroundColor !== 'transparent' && sub.backgroundColor !== 'rgba(0,0,0,0)';
        el.style.padding = hasBg ? `${4 * subScale}px` : '0';

        const wrapPercent = sub.wrapWidth || 100;
        let playResX = 1920;
        const ratioEl = document.getElementById('aspect-ratio-selector');
        const ratio = ratioEl ? ratioEl.value : '16/9';
        if (['9/16', '1/1', '4/5'].includes(ratio)) playResX = 1080;
        el.style.maxWidth = `${(playResX * wrapPercent) / 100}px`;
        el.style.width = 'fit-content';
        el.style.marginRight = '-10000px';

        let posX = parseFloat(sub.x);
        let posY = parseFloat(sub.y);
        if (isNaN(posX)) posX = 0.5;
        if (isNaN(posY)) posY = 0.5;
        if (posX > 1.2) posX /= 100;
        if (posY > 1.2) posY /= 100;

        el.style.left = `${(posX * 100).toFixed(2)}%`;
        el.style.top = `${(posY * 100).toFixed(2)}%`;

        const subAlign = sub.textAlign || 'center';
        const rotation = sub.rotation || 0;
        let txBase = '-50%';
        if (subAlign === 'left') txBase = '0%';
        else if (subAlign === 'right') txBase = '-100%';

        let originX = '50%';
        if (subAlign === 'left') originX = '0%';
        else if (subAlign === 'right') originX = '100%';

        el.style.transformOrigin = `${originX} 50%`;
        el.style.transform = `translate(${txBase}, -50%) scale(1.0) rotate(${rotation}deg)`;

        const isShadowEnabled = sub.shadowEnabled ?? false;
        if (isShadowEnabled) {
            const sx = (sub.shadowX ?? 2) * subScale;
            const sy = (sub.shadowY ?? 2) * subScale;
            const sB = (sub.shadowBlur ?? 4) * subScale;
            const sC = sub.shadowColor || '#000000cc';
            el.style.textShadow = `${sx}px ${sy}px ${sB}px ${sC}`;
        } else {
            el.style.textShadow = 'none';
        }

        const strokeWidth = (sub.strokeWidth ?? 0) * subScale;
        const strokeColor = sub.strokeColor || '#000000';
        if (strokeWidth > 0) {
            el.style.webkitTextStroke = `${strokeWidth}px ${strokeColor}`;
        } else {
            el.style.webkitTextStroke = '0px transparent';
        }

        if (window.jassubActive) {
            const isSelected = window.selectedSubtitleIds.some(sid => String(sid) === String(sub.id));
            el.style.opacity = isSelected ? '1' : '0'; 
            
            if (isSelected) {
                el.style.color = 'transparent'; 
                el.style.textShadow = 'none';   
                el.style.webkitTextStroke = '0px transparent';
                el.style.outline = '1.5px solid #ffcc00';
                el.style.outlineOffset = '2px';
                el.style.backgroundColor = 'rgba(255, 204, 0, 0.1)';
                el.style.borderRadius = '2px';
                
                Array.from(el.querySelectorAll('*')).forEach(child => {
                    child.style.setProperty('color', 'transparent', 'important');
                    child.style.setProperty('-webkit-text-stroke', '0px transparent', 'important');
                    child.style.setProperty('text-shadow', 'none', 'important');
                    child.style.setProperty('background', 'transparent', 'important');
                });
            } else {
                el.style.outline = 'none';
                el.style.backgroundColor = 'transparent';
            }
        } else {
            const previewText = document.getElementById('preview-text');
            el.style.opacity = (el === previewText) ? '1' : '0.4';
            el.style.outline = 'none';
        }
        
        el.style.pointerEvents = 'auto'; 
        el.style.cursor = 'move';

        if (currentTime > 0 && !window.jassubActive) {
            const effect = sub.entranceEffect || 'none';
            const dur = sub.animDuration || 300;
            const elapsed = (currentTime - sub.start) * 1000;
            el.style.animation = 'none';
            el.offsetHeight; 
            if (effect !== 'none' && elapsed >= 0 && elapsed <= dur + 100) {
                el.style.animation = `anim-${effect} ${dur}ms ease-out forwards`;
            }
        } else if (window.jassubActive) {
            el.style.animation = 'none';
        }
    },

    render: function(time) {
        if (!window.subtitles) return;
        const allActiveSubs = window.subtitles.filter(s => time >= s.start && time <= s.end);
        
        const selectedAtPlayhead = allActiveSubs.find(s => window.selectedSubtitleIds.some(sid => String(sid).trim() === String(s.id).trim()));
        
        let mainCanvasSub = null;
        if (selectedAtPlayhead) {
            mainCanvasSub = selectedAtPlayhead;
        } else if (window.selectedSubtitleIds.length === 0 && allActiveSubs.length > 0) {
            mainCanvasSub = allActiveSubs[0];
        }

        const secondarySubs = allActiveSubs.filter(s => s !== mainCanvasSub);
        
        const overlay = document.getElementById('subtitle-overlay');
        if (overlay) {
            overlay.querySelectorAll('.preview-text-secondary').forEach(el => el.remove());

            secondarySubs.forEach(sub => {
                const el = document.createElement('div');
                el.className = 'preview-text-secondary';
                el.style.pointerEvents = 'auto'; 
                el.style.cursor = 'pointer';
                el.style.opacity = window.jassubActive ? '0' : '0.7';
                this.applySubStyle(el, sub, time);
                
                el.addEventListener('mousedown', (e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    if (e.shiftKey || e.ctrlKey || e.metaKey) {
                        if (window.selectedSubtitleIds.some(sid => String(sid).trim() === String(sub.id).trim())) {
                            window.selectedSubtitleIds = window.selectedSubtitleIds.filter(id => String(id).trim() !== String(sub.id).trim());
                        } else {
                            window.selectedSubtitleIds.push(sub.id);
                        }
                    } else {
                        window.selectedSubtitleIds = [sub.id];
                        if (window.OverlayManager) window.OverlayManager.deselect();
                    }
                    if (window.onSelectionChanged) window.onSelectionChanged();
                    if (window.startSubtitleDrag) window.startSubtitleDrag(sub, e.clientX, e.clientY);
                });
                overlay.appendChild(el);
            });
        }

        const previewText = document.getElementById('preview-text');
        if (mainCanvasSub && previewText) {
            this.applySubStyle(previewText, mainCanvasSub, time);
            previewText.style.display = 'block';
            previewText.style.opacity = window.jassubActive ? '0' : '1';
        } else if (previewText) {
            previewText.style.display = 'none';
        }
    }
};

window.applySubStyle = window.DOMSubtitleRenderer.applySubStyle.bind(window.DOMSubtitleRenderer);
