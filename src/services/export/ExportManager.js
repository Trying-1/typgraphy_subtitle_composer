window.ExportManager = {
    formatSrtTime: function(seconds) {
        const date = new Date(0);
        date.setSeconds(seconds);
        const ms = Math.floor((seconds % 1) * 1000);
        return date.toISOString().substr(11, 8) + ',' + ms.toString().padStart(3, '0');
    },

    formatAssTime: function(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        const cs = Math.floor((seconds % 1) * 100);
        return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
    },

    getFontName: function(val) {
        if (!val || val === 'system-ui') return 'Arial';
        console.log(`[DEBUG] Font Mapping: "${val}"`);
        return val;
    },

    generateAssContent: function(context) {
        const {
            subtitles,
            projectDefaultFont,
            aspectRatio,
            skipBaking = false,
            getPeakAt,
            getProjectDuration,
            AnimationEngine,
            AudioVisualizer
        } = context;

        const selectedFont = this.getFontName(projectDefaultFont);
        
        let playResX = 1920;
        let playResY = 1080;
        
        if (aspectRatio === '9/16') { playResX = 1080; playResY = 1920; }
        else if (aspectRatio === '1/1') { playResX = 1080; playResY = 1080; }
        else if (aspectRatio === '4/5') { playResX = 1080; playResY = 1350; }

        let assContent = '[Script Info]\n';
        assContent += 'Title: Subtitle Composer Export\n';
        assContent += 'ScriptType: v4.00+\n';
        assContent += 'WrapStyle: 1\n';
        assContent += `PlayResX: ${playResX}\n`;
        assContent += `PlayResY: ${playResY}\n`;
        assContent += `ScaledBorderAndShadow: yes\n\n`;
        
        assContent += '[V4+ Styles]\n';
        assContent += 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n';
        assContent += `Style: Default,${selectedFont},50,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,2,2,0,0,0,1\n`;
        assContent += `Style: OpaqueBox,${selectedFont},50,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,4,0,5,0,0,0,1\n\n`;
        
        assContent += '[Events]\n';
        assContent += 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
        
        subtitles.forEach((sub) => {
            let rawText = sub.text || '';
            if (sub.textCase === 'uppercase') rawText = rawText.toUpperCase();
            else if (sub.textCase === 'lowercase') rawText = rawText.toLowerCase();
            
            let text = rawText.replace(/\n/g, '\\N');
            let shadowText = text;

            const subScale = (sub.scale ?? 1.0);
            const spacing = sub.letterSpacing ?? 0;
            const baseScaleX = Math.round(subScale * 100);
            const baseScaleY = Math.round(subScale * 100);
            
            let pulseTags = "";
            if (sub.pulseIntensity > 0 && typeof getPeakAt === 'function' && !skipBaking) {
                const step = 0.04;
                const duration = sub.end - sub.start;
                for (let t = 0; t < duration; t += step) {
                    const peak = Math.sqrt(getPeakAt(sub.start + t) || 0);
                    const mult = 1.0 + (peak * ((sub.pulseIntensity || 0) / 100));
                    const sX = Math.round(baseScaleX * mult);
                    const sY = Math.round(baseScaleY * mult);
                    const tStart = Math.round(t * 1000);
                    const tEnd = Math.round((t + step) * 1000);
                    pulseTags += `\\t(${tStart},${tEnd},\\fscx${sX}\\fscy${sY})`;
                }
            }
            
            const rotation = sub.rotation || 0;
            const assSize = ((sub.fontSize || 50) * subScale).toFixed(2);
            const start = this.formatAssTime(sub.start || 0);
            const end = this.formatAssTime(sub.end || 0);
            
            let posX = sub.x ?? 0.5;
            let posY = sub.y ?? 0.8;
            if (posX > 1.2) posX /= 100;
            if (posY > 1.2) posY /= 100;

            const assX = parseFloat((posX * playResX).toFixed(2));
            const assY = parseFloat((posY * playResY).toFixed(2));

            if (sub.isRich) {
                const baseColorHex = sub.color || '#000000ff';
                const br = baseColorHex.substring(1,3);
                const bg = baseColorHex.substring(3,5);
                const bb = baseColorHex.substring(5,7);
                let recoveryTags = `\\c&H${bb}${bg}${br}&`;
                if (sub.fontOverride) recoveryTags += `\\fn${this.getFontName(sub.fontOverride)}`;

                text = text.replace(/<span style="color: #([0-9a-fA-F]{6});?">(.*?)<\/span>/gi, (match, rgb, content) => {
                    const r = rgb.substring(0, 2);
                    const g = rgb.substring(2, 4);
                    const b = rgb.substring(4, 6);
                    return `{\\c&H${b}${g}${r}&}${content}{${recoveryTags}}`;
                });
                text = text.replace(/<br\s*\/?>/gi, '\\N').replace(/<\/?[^>]+(>|$)/g, "");

                const hShadowHex = sub.highlightShadowColor || sub.shadowColor || '#000000ff';
                const hsr = hShadowHex.substring(1,3);
                const hsg = hShadowHex.substring(3,5);
                const hsb = hShadowHex.substring(5,7);
                const hShadowTag = `\\c&H${hsb}${hsg}${hsr}&`;

                shadowText = shadowText.replace(/<span style="color: #([0-9a-fA-F]{6});?">(.*?)<\/span>/gi, (match, rgb, content) => {
                    return `{${hShadowTag}}${content}{${recoveryTags}}`;
                });
                shadowText = shadowText.replace(/<br\s*\/?>/gi, '\\N').replace(/<\/?[^>]+(>|$)/g, "");
            }

            const subAlign = sub.textAlign || 'center';
            let assAn = 5; 
            if (subAlign === 'left') assAn = 4;
            else if (subAlign === 'right') assAn = 6;

            const shadowOX = sub.shadowX ?? 2;
            const shadowOY = sub.shadowY ?? 2;
            const sB = sub.shadowBlur ?? 4;
            
            const finalAssX = assX.toFixed(2);
            const finalAssY = assY.toFixed(2);

            const wrapPercent = sub.wrapWidth || 95;
            const totalGapPx = Math.round((playResX * (100 - wrapPercent)) / 100);
            let mL = 0, mR = 0;
            if (subAlign === 'center') { mL = Math.round(totalGapPx / 2); mR = mL; }
            else if (subAlign === 'left') mR = totalGapPx;
            else if (subAlign === 'right') mL = totalGapPx;

            const effectType = sub.entranceEffect || 'none';
            const effectDur = sub.animDuration || 300;
            const exitType = sub.exitEffect || 'none';
            const exitDur = sub.exitDuration || 300;
            const totalDurMs = Math.round((sub.end - sub.start) * 1000);

            const estTextWidth = (text.length * (sub.fontSize || 50) * 0.6 * subScale);

            const mainAnim = AnimationEngine.getEntranceTags(
                effectType, effectDur, assX, assY, playResY, baseScaleX, 0, 0, estTextWidth
            );

            const exitAnimTags = AnimationEngine.getExitTags(
                exitType, exitDur, totalDurMs, assX, assY, playResX, playResY, baseScaleX
            );
            
            let finalPosTag = mainAnim.finalPos;
            let animTags = mainAnim.animTags + exitAnimTags + pulseTags;

            const isShadowEnabled = sub.shadowEnabled ?? false;
            const isBgVisible = sub.backgroundColor && sub.backgroundColor.length === 9 && sub.backgroundColor.substring(7, 9).toLowerCase() !== '00';
            const styleName = isBgVisible ? 'OpaqueBox' : 'Default';

            if (isShadowEnabled && !isBgVisible) {
                const sHex = sub.shadowColor || '#000000cc';
                const sr = sHex.substring(1,3), sg = sHex.substring(3,5), sb = sHex.substring(5,7), sa = sHex.substring(7,9);
                const assSA = (255 - parseInt(sa, 16)).toString(16).padStart(2, '0').toUpperCase();
                
                const shX_off = shadowOX * subScale;
                const shY_off = shadowOY * subScale;

                const shadowAnim = AnimationEngine.getEntranceTags(
                    effectType, effectDur, assX, assY, playResY, baseScaleX, shX_off, shY_off
                );

                let ghostTags = `\\an${assAn}${shadowAnim.finalPos}\\fs${assSize}\\fscx${baseScaleX}\\fscy${baseScaleY}\\blur${(sB * subScale).toFixed(1)}\\shad0${shadowAnim.animTags}${pulseTags}`;
                if (spacing !== 0) ghostTags += `\\fsp${spacing.toFixed(1)}`;
                ghostTags += `\\c&H${sb}${sg}${sr}&\\1a&H${assSA}&`;
                if (sub.fontOverride) ghostTags += `\\fn${this.getFontName(sub.fontOverride)}`;
                if (rotation) ghostTags += `\\frz${rotation}`;
                
                assContent += `Dialogue: ${(sub.track || 0)*2},${start},${end},${styleName},,${mL},${mR},0,,{${ghostTags}}${shadowText}\n`;
            }

            let primaryTags = `\\an${assAn}${finalPosTag}\\fs${assSize}\\fscx${baseScaleX}\\fscy${baseScaleY}\\blur0\\shad0${animTags}`;
            if (sub.fontOverride) primaryTags += `\\fn${this.getFontName(sub.fontOverride)}`;
            if (rotation) primaryTags += `\\frz${rotation}`;

            if (sub.color) {
                const r = sub.color.substring(1,3), g = sub.color.substring(3,5), b = sub.color.substring(5,7), a = sub.color.substring(7,9);
                const assA = (255 - parseInt(a || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
                primaryTags += `\\c&H${b}${g}${r}&\\1a&H${assA}&`;
            }

            const strokeWidth = sub.strokeWidth ?? 0;
            if (strokeWidth > 0) {
                const sHex = sub.strokeColor || '#000000ff';
                const sr = sHex.substring(1,3), sg = sHex.substring(3,5), sb = sHex.substring(5,7), sa = sHex.substring(7,9);
                const assSA = (255 - parseInt(sa || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
                primaryTags += `\\3c&H${sb}${sg}${sr}&\\3a&H${assSA}&\\bord${(strokeWidth * subScale).toFixed(1)}`;
            }

            if (spacing !== 0) {
                primaryTags += `\\fsp${spacing.toFixed(1)}`;
            }
            
            if (isBgVisible) {
                const r = sub.backgroundColor.substring(1,3), g = sub.backgroundColor.substring(3,5), b = sub.backgroundColor.substring(5,7), a = sub.backgroundColor.substring(7,9);
                const assA = (255 - parseInt(a || 'ff', 16)).toString(16).padStart(2, '0').toUpperCase();
                primaryTags += `\\3c&H${b}${g}${r}&\\3a&H${assA}&\\bord${(4 * subScale).toFixed(1)}`;
            }

            const layerNum = (sub.track || 0)*2 + 1;
            assContent += `Dialogue: ${layerNum},${start},${end},${styleName},,${mL},${mR},0,,{${primaryTags}}${text}\n`;
        });
        
        if (AudioVisualizer && typeof getProjectDuration === 'function') {
            const dur = getProjectDuration();
            assContent += AudioVisualizer.generateAss(dur, getPeakAt, playResX, playResY);
        }
        
        return assContent;
    }
};
