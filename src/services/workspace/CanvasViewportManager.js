window.CanvasViewportManager = {
    isPanningCanvas: false,
    lastMouseX: 0,
    lastMouseY: 0,

    init: function() {
        const previewViewport = document.getElementById('preview-viewport');
        const canvasZoomInBtn = document.getElementById('canvas-zoom-in');
        const canvasZoomOutBtn = document.getElementById('canvas-zoom-out');
        const canvasZoomResetBtn = document.getElementById('canvas-zoom-reset');

        if (previewViewport) {
            previewViewport.addEventListener('mousedown', (e) => {
                if (e.button === 1) { 
                    this.isPanningCanvas = true;
                    this.lastMouseX = e.clientX;
                    this.lastMouseY = e.clientY;
                    previewViewport.style.cursor = 'grabbing';
                    e.preventDefault();
                }
            });

            previewViewport.addEventListener('wheel', (e) => {
                if (e.ctrlKey) {
                    e.preventDefault();
                    const delta = e.deltaY > 0 ? 0.9 : 1.1;
                    const newScale = Math.max(0.1, Math.min(10, window.canvasScale * delta));
                    
                    if (newScale !== window.canvasScale) {
                        window.hasUserPannedOrZoomed = true; 
                        const vRect = previewViewport.getBoundingClientRect();
                        
                        const mouseX = e.clientX - vRect.left;
                        const mouseY = e.clientY - vRect.top;
                        const vCenterX = vRect.width / 2;
                        const vCenterY = vRect.height / 2;

                        const canvasPointX = (mouseX - vCenterX - window.canvasOffsetX) / window.canvasScale;
                        const canvasPointY = (mouseY - vCenterY - window.canvasOffsetY) / window.canvasScale;

                        window.canvasScale = newScale;
                        window.canvasOffsetX = mouseX - vCenterX - (canvasPointX * window.canvasScale);
                        window.canvasOffsetY = mouseY - vCenterY - (canvasPointY * window.canvasScale);

                        if (window.syncCanvasTransform) window.syncCanvasTransform();
                    }
                }
            }, { passive: false });
        }

        document.addEventListener('mousemove', (e) => {
            if (this.isPanningCanvas && previewViewport) {
                const videoContainer = document.getElementById('video-container');
                if (videoContainer) {
                    window.hasUserPannedOrZoomed = true; 
                    window.canvasOffsetX += e.clientX - this.lastMouseX;
                    window.canvasOffsetY += e.clientY - this.lastMouseY;
                    this.lastMouseX = e.clientX;
                    this.lastMouseY = e.clientY;

                    const vW = previewViewport.offsetWidth || 1;
                    const vH = previewViewport.offsetHeight || 1;
                    const cW = videoContainer.offsetWidth * window.canvasScale;
                    const cH = videoContainer.offsetHeight * window.canvasScale;
                    
                    const limitX = (vW / 2) + (cW / 2) - 100;
                    const limitY = (vH / 2) + (cH / 2) - 100;

                    window.canvasOffsetX = Math.max(-limitX, Math.min(limitX, window.canvasOffsetX));
                    window.canvasOffsetY = Math.max(-limitY, Math.min(limitY, window.canvasOffsetY));

                    if (window.syncCanvasTransform) window.syncCanvasTransform();
                }
            }
        });

        document.addEventListener('mouseup', () => {
            if (this.isPanningCanvas) {
                this.isPanningCanvas = false;
                if (previewViewport) previewViewport.style.cursor = '';
            }
        });

        if (canvasZoomInBtn) {
            canvasZoomInBtn.onclick = () => { 
                window.canvasScale = Math.min(10, window.canvasScale * 1.2); 
                if (window.syncCanvasTransform) window.syncCanvasTransform(); 
            };
        }
        if (canvasZoomOutBtn) {
            canvasZoomOutBtn.onclick = () => { 
                window.canvasScale = Math.max(0.1, window.canvasScale / 1.2); 
                if (window.syncCanvasTransform) window.syncCanvasTransform(); 
            };
        }
        if (canvasZoomResetBtn) {
            canvasZoomResetBtn.onclick = () => {
                window.hasUserPannedOrZoomed = false; 
                if (window.updateCanvasSize) window.updateCanvasSize();
            };
        }
    }
};

window.addEventListener('DOMContentLoaded', () => {
    window.CanvasViewportManager.init();
});
