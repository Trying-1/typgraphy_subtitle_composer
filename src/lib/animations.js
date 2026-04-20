/**
 * AnimationEngine - A modular factory for generating professional ASS animation tags.
 * Designed for real-time preview and 1:1 FFmpeg parity.
 */
window.AnimationEngine = {
    /**
     * Generates ASS tags for a given entrance effect.
     * @param {string} type - The effect name (e.g., 'pop', 'elastic', 'slide-up')
     * @param {number} duration - Effect duration in ms
     * @param {number} x - Target X coordinate (ASS pixels)
     * @param {number} y - Target Y coordinate (ASS pixels)
     * @param {number} playResY - Vertical resolution for offset calculations
     * @param {number} baseScale - The base scale factor (default 100)
     * @returns {Object} { finalPos: string, animTags: string }
     */
    getEntranceTags(type, duration, x, y, playResY, baseScale = 100, offsetX = 0, offsetY = 0, textWidth = 1000) {
        let animTags = "";
        const finalX = x + offsetX;
        const finalY = y + offsetY;
        let finalPos = `\\pos(${finalX.toFixed(2)},${finalY.toFixed(2)})`;

        switch (type) {
            case 'pop':
                animTags = `\\fscx0\\fscy0\\t(0,${duration},1.0,\\fscx${baseScale}\\fscy${baseScale})`;
                break;

            case 'fade':
                animTags = `\\alpha&HFF&\\t(0,${duration},1.0,\\alpha&H00&)`;
                break;

            case 'zoom-in':
                animTags = `\\fscx${Math.round(baseScale * 0.4)}\\fscy${Math.round(baseScale * 0.4)}\\t(0,${duration},1.0,\\fscx${baseScale}\\fscy${baseScale})`;
                break;

            case 'elastic':
                const mid = Math.round(duration * 0.6);
                const overshoot = Math.round(baseScale * 1.15);
                animTags = `\\fscx0\\fscy0\\t(0,${mid},2.0,\\fscx${overshoot}\\fscy${overshoot})` +
                           `\\t(${mid},${duration},0.5,\\fscx${baseScale}\\fscy${baseScale})`;
                break;

            case 'glitch':
                animTags = `\\alpha&HA0&\\t(0,100,\\fscx${baseScale+5}\\fscy${baseScale+5})` +
                           `\\t(100,200,\\fscx${baseScale-5}\\fscy${baseScale-5})` +
                           `\\t(200,${duration},1.0,\\alpha&H00&\\fscx${baseScale}\\fscy${baseScale})`;
                break;

            case 'typewriter':
            case 'wipe':
                // Box wipe reveal using \clip. Assume textWidth passed for precision.
                const clipW = textWidth || 1920;
                animTags = `\\clip(0,0,0,${playResY})\\t(0,${duration},\\clip(0,0,${clipW},${playResY}))`;
                break;

            case 'slide-up':
            case 'slide-down':
            case 'slide-left':
            case 'slide-right':
                const slideOff = Math.round(playResY * 0.1);
                let startX = x, startY = y;
                if (type === 'slide-up') startY += slideOff;
                else if (type === 'slide-down') startY -= slideOff;
                else if (type === 'slide-left') startX += slideOff;
                else if (type === 'slide-right') startX -= slideOff;
                
                finalPos = `\\move(${(startX + offsetX).toFixed(2)},${(startY + offsetY).toFixed(2)},${finalX.toFixed(2)},${finalY.toFixed(2)},0,${duration})`;
                break;

            default:
                animTags = "";
        }

        return { finalPos, animTags };
    },

    /**
     * Generates ASS tags for exit effects.
     */
    getExitTags(type, duration, totalDurationMs, x, y, playResX, playResY, baseScale = 100) {
        let animTags = "";
        const startTime = totalDurationMs - duration;
        if (startTime < 0) return "";

        switch (type) {
            case 'fade-out':
                animTags = `\\t(${startTime},${totalDurationMs},\\alpha&HFF&)`;
                break;
            case 'throw-out':
                // Fast move + scale down
                animTags = `\\t(${startTime},${totalDurationMs},2.0,\\fscx0\\fscy0\\move(${x},${y},${x+200},${y-200}))`;
                // Wait, \move can't be inside \t. Use separate tags or \t with \pos? No.
                // Standard throw: use \t for scale/alpha and just fly out.
                animTags = `\\t(${startTime},${totalDurationMs},1.5,\\fscx0\\fscy0\\alpha&HFF&)`;
                break;
            case 'zoom-out':
                animTags = `\\t(${startTime},${totalDurationMs},\\fscx0\\fscy0)`;
                break;
            default:
                animTags = "";
        }
        return animTags;
    }
};
