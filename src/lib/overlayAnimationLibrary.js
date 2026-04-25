/**
 * OverlayAnimationLibrary - Keyframe-based animation presets for graphic overlays
 */
class OverlayAnimationLibrary {
    /**
     * Applies a preset animation to an overlay by generating appropriate keyframes.
     * @param {Object} overlay The overlay object to animate
     * @param {string} type Animation type (slide-up, popup, etc.)
     * @param {number} duration Animation duration in seconds (default 0.5)
     */
    /**
     * Applies a preset animation to an overlay by generating appropriate keyframes.
     * @param {Object} overlay The overlay object to animate
     * @param {string} type Animation type (slide-up, popup, etc.)
     * @param {number} duration Animation duration in seconds (default 0.5)
     * @param {boolean} bounce Enable overshoot/elastic effect
     */
    static apply(overlay, type, duration = 0.5, bounce = false) {
        if (!overlay) return null;

        // Capture base state (current properties) - Force numeric types
        const base = {
            x: parseFloat(overlay.x ?? 50),
            y: parseFloat(overlay.y ?? 50),
            scale: parseFloat(overlay.scale ?? 100),
            rotation: parseFloat(overlay.rotation ?? 0),
            opacity: parseFloat(overlay.opacity ?? 100)
        };

        let keyframes = [];

        // Enhanced Bounce Timings
        const t1 = duration * 0.55; // Peak overshoot
        const t2 = duration * 0.85; // Secondary settle

        switch (type) {
            case 'none':
                keyframes = [];
                break;

            case 'slide-up':
                if (bounce) {
                    keyframes = [
                        { timeOffset: 0, ...base, y: base.y + 35, opacity: 0 },
                        { timeOffset: t1, ...base, y: base.y - 8, opacity: 100 },
                        { timeOffset: t2, ...base, y: base.y + 2, opacity: 100 },
                        { timeOffset: duration, ...base }
                    ];
                } else {
                    keyframes = [
                        { timeOffset: 0, ...base, y: base.y + 20, opacity: 0 },
                        { timeOffset: duration, ...base }
                    ];
                }
                break;
                
            case 'slide-down':
                if (bounce) {
                    keyframes = [
                        { timeOffset: 0, ...base, y: base.y - 35, opacity: 0 },
                        { timeOffset: t1, ...base, y: base.y + 8, opacity: 100 },
                        { timeOffset: t2, ...base, y: base.y - 2, opacity: 100 },
                        { timeOffset: duration, ...base }
                    ];
                } else {
                    keyframes = [
                        { timeOffset: 0, ...base, y: base.y - 20, opacity: 0 },
                        { timeOffset: duration, ...base }
                    ];
                }
                break;
                
            case 'slide-left':
                if (bounce) {
                    keyframes = [
                        { timeOffset: 0, ...base, x: base.x + 35, opacity: 0 },
                        { timeOffset: t1, ...base, x: base.x - 8, opacity: 100 },
                        { timeOffset: t2, ...base, x: base.x + 2, opacity: 100 },
                        { timeOffset: duration, ...base }
                    ];
                } else {
                    keyframes = [
                        { timeOffset: 0, ...base, x: base.x + 20, opacity: 0 },
                        { timeOffset: duration, ...base }
                    ];
                }
                break;
                
            case 'slide-right':
                if (bounce) {
                    keyframes = [
                        { timeOffset: 0, ...base, x: base.x - 35, opacity: 0 },
                        { timeOffset: t1, ...base, x: base.x + 8, opacity: 100 },
                        { timeOffset: t2, ...base, x: base.x - 2, opacity: 100 },
                        { timeOffset: duration, ...base }
                    ];
                } else {
                    keyframes = [
                        { timeOffset: 0, ...base, x: base.x - 20, opacity: 0 },
                        { timeOffset: duration, ...base }
                    ];
                }
                break;
                
            case 'popup':
                if (bounce) {
                    keyframes = [
                        { timeOffset: 0, ...base, scale: 0, opacity: 0 },
                        { timeOffset: t1, ...base, scale: base.scale * 1.25, opacity: 100 },
                        { timeOffset: t2, ...base, scale: base.scale * 0.95, opacity: 100 },
                        { timeOffset: duration, ...base }
                    ];
                } else {
                    keyframes = [
                        { timeOffset: 0, ...base, scale: 0, opacity: 0 },
                        { timeOffset: duration, ...base }
                    ];
                }
                break;
                
            case 'popdown':
                keyframes = [
                    { timeOffset: 0, ...base },
                    { timeOffset: duration, ...base, scale: 0, opacity: 0 }
                ];
                break;

            case 'fade-in':
                keyframes = [
                    { timeOffset: 0, ...base, opacity: 0 },
                    { timeOffset: duration, ...base }
                ];
                break;


            default:
                console.warn(`[OverlayAnimationLibrary] Unknown animation type: ${type}`);
                return overlay;
        }

        overlay.keyframes = keyframes;
        console.log(`[OverlayAnimationLibrary] Applied '${type}' (Juicy Bounce) to ${overlay.id}. Bounce: ${bounce}.`);
        return overlay;
    }
}

if (typeof window !== 'undefined') window.OverlayAnimationLibrary = OverlayAnimationLibrary;
if (typeof module !== 'undefined') module.exports = OverlayAnimationLibrary;
