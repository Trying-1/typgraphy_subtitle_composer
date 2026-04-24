/**
 * KeyframeEngine - High-precision interpolation for graphic overlays
 */
class KeyframeEngine {
    /**
     * Performs linear interpolation (Lerp) between two values
     */
    static lerp(v1, v2, progress) {
        return v1 + (v2 - v1) * progress;
    }

    /**
     * Calculates the state (x, y, scale, etc.) of an overlay at a specific time
     * @param {Object} overlay The overlay object containing base props and keyframes array
     * @param {number} globalTime Current playhead time in seconds
     */
    static getInterpolatedState(overlay, globalTime) {
        // 1. Calculate time offset relative to block start
        const timeOffset = globalTime - (overlay.start || 0);
        
        // Default state if no keyframes or before first keyframe
        const defaultState = {
            x: overlay.x,
            y: overlay.y,
            scale: overlay.scale,
            rotation: overlay.rotation,
            opacity: overlay.opacity
        };

        if (!overlay.keyframes || overlay.keyframes.length === 0) {
            return defaultState;
        }

        // Sort keyframes just in case
        const kfs = [...overlay.keyframes].sort((a, b) => a.timeOffset - b.timeOffset);

        // 2. Boundary Handling
        if (timeOffset <= kfs[0].timeOffset) {
            const { x, y, scale, rotation, opacity } = kfs[0];
            return { ...defaultState, x, y, scale, rotation, opacity };
        }
        if (timeOffset >= kfs[kfs.length - 1].timeOffset) {
            const { x, y, scale, rotation, opacity } = kfs[kfs.length - 1];
            return { ...defaultState, x, y, scale, rotation, opacity };
        }

        // 3. Find neighboring keyframes
        let k1 = kfs[0];
        let k2 = kfs[1];
        
        for (let i = 0; i < kfs.length - 1; i++) {
            if (timeOffset >= kfs[i].timeOffset && timeOffset <= kfs[i+1].timeOffset) {
                k1 = kfs[i];
                k2 = kfs[i+1];
                break;
            }
        }

        // 4. Calculate progress (0-1) between k1 and k2
        const range = k2.timeOffset - k1.timeOffset;
        const progress = range > 0 ? (timeOffset - k1.timeOffset) / range : 0;
        
        console.log(`[KeyframeEngine] Interpolating: t=${timeOffset.toFixed(3)}s | range: [${k1.timeOffset.toFixed(2)}, ${k2.timeOffset.toFixed(2)}] | progress: ${progress.toFixed(2)}`);

        // 5. Interpolate all animatable properties
        return {
            x: this.lerp(k1.x !== undefined ? k1.x : defaultState.x, k2.x !== undefined ? k2.x : defaultState.x, progress),
            y: this.lerp(k1.y !== undefined ? k1.y : defaultState.y, k2.y !== undefined ? k2.y : defaultState.y, progress),
            scale: this.lerp(k1.scale !== undefined ? k1.scale : defaultState.scale, k2.scale !== undefined ? k2.scale : defaultState.scale, progress),
            rotation: this.lerp(k1.rotation !== undefined ? k1.rotation : defaultState.rotation, k2.rotation !== undefined ? k2.rotation : defaultState.rotation, progress),
            opacity: this.lerp(k1.opacity !== undefined ? k1.opacity : defaultState.opacity, k2.opacity !== undefined ? k2.opacity : defaultState.opacity, progress)
        };
    }
}

if (typeof window !== 'undefined') {
    window.KeyframeEngine = KeyframeEngine;
}

if (typeof module !== 'undefined') {
    module.exports = KeyframeEngine;
}
