window.QuickPresetsManager = {
    init: function() {
        // Quick Scaling Presets
        document.querySelectorAll('.q-scale-btn').forEach(btn => {
            btn.onclick = async () => {
                if (typeof selectedBackgroundId === 'undefined' || !selectedBackgroundId) return;
                const type = btn.dataset.type; // 'width' | 'height'
                const seg = (typeof videoSegments !== 'undefined' ? videoSegments.find(s => s.id === selectedBackgroundId) : null) 
                         || (typeof backgrounds !== 'undefined' ? backgrounds.find(s => s.id === selectedBackgroundId) : null);
                if (!seg) return;

                let assetWidth = seg.width;
                let assetHeight = seg.height;

                if (!assetWidth || !assetHeight) {
                    // Lazy-load dimensions for older projects
                    const ext = seg.path.split('.').pop().toLowerCase();
                    const isVideoExt = ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext);
                    if (isVideoExt) {
                        assetWidth = (typeof mainVideo !== 'undefined' && mainVideo) ? mainVideo.videoWidth : 1920;
                        assetHeight = (typeof mainVideo !== 'undefined' && mainVideo) ? mainVideo.videoHeight : 1080;
                    } else {
                        const img = new Image();
                        img.src = `file://${seg.path}`;
                        await new Promise(r => { img.onload = r; img.onerror = r; });
                        assetWidth = img.naturalWidth || 1920;
                        assetHeight = img.naturalHeight || 1080;
                        seg.width = assetWidth;
                        seg.height = assetHeight;
                    }
                }

                const aspectRatioSelector = document.getElementById('aspect-ratio');
                const ratioVal = aspectRatioSelector ? aspectRatioSelector.value : '16/9';
                let canvasW = 1920, canvasH = 1080;
                if (ratioVal === '9/16') { canvasW = 1080; canvasH = 1920; }
                else if (ratioVal === '1/1') { canvasW = 1080; canvasH = 1080; }
                else if (ratioVal === '4/5') { canvasW = 1080; canvasH = 1350; }
                
                const rot = Math.abs((seg.rotation || 0) % 180);
                const isSwapped = rot > 45 && rot < 135; 
                
                let effectiveW = isSwapped ? assetHeight : assetWidth;
                let effectiveH = isSwapped ? assetWidth : assetHeight;

                const containScale = Math.min(canvasW / assetWidth, canvasH / assetHeight);
                let targetScale = 1.0;
                
                if (type === 'width') {
                    const currentDisplayedWidth = effectiveW * containScale;
                    targetScale = canvasW / currentDisplayedWidth;
                } else {
                    const currentDisplayedHeight = effectiveH * containScale;
                    targetScale = canvasH / currentDisplayedHeight;
                }

                const bgPosXSlider = document.getElementById('bg-pos-x');
                const bgPosYSlider = document.getElementById('bg-pos-y');
                
                if (bgPosXSlider) bgPosXSlider.value = 50;
                if (bgPosYSlider) bgPosYSlider.value = 50;
                if (bgPosXSlider) bgPosXSlider.dispatchEvent(new Event('input'));
                if (bgPosYSlider) bgPosYSlider.dispatchEvent(new Event('input'));
                
                const subScaleSlider = document.getElementById('sub-scale-slider');
                const subScaleInput = document.getElementById('sub-scale');

                if (subScaleSlider) {
                    const displayValue = Math.min(500, Math.round(targetScale * 100));
                    subScaleSlider.value = displayValue;
                    subScaleSlider.dispatchEvent(new Event('input'));
                    subScaleSlider.dispatchEvent(new Event('change'));
                    
                    if (subScaleInput) {
                        subScaleInput.value = Math.round(targetScale * 100);
                        subScaleInput.dispatchEvent(new Event('input')); 
                    }
                }
            };
        });

        // Quick Rotation Presets
        document.querySelectorAll('.q-rot-btn').forEach(btn => {
            btn.onclick = () => {
                const val = btn.dataset.val;
                const offset = btn.dataset.offset;
                const subRotationSlider = document.getElementById('sub-rotation-slider');

                if (subRotationSlider) {
                    if (offset) {
                        let current = parseInt(subRotationSlider.value) || 0;
                        let next = current + parseInt(offset);
                        if (next > 180) next -= 360;
                        if (next < -180) next += 360;
                        subRotationSlider.value = next;
                    } else {
                        subRotationSlider.value = val;
                    }
                    subRotationSlider.dispatchEvent(new Event('input'));
                    subRotationSlider.dispatchEvent(new Event('change'));
                }
            };
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.QuickPresetsManager) window.QuickPresetsManager.init();
    }, 100);
});
