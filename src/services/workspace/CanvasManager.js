window.CanvasManager = {
    init: function() {
        window.syncCanvasTransform = this.syncCanvasTransform.bind(this);
        window.updateCanvasSize = this.updateCanvasSize.bind(this);
        
        window.addEventListener('resize', window.updateCanvasSize);
    },

    syncCanvasTransform: function() {
        const videoContainer = document.getElementById('video-container');
        const canvasZoomValue = document.getElementById('canvas-zoom-value');
        
        if (!videoContainer) return;

        // Combine base -50% centering with manual panning offsets
        videoContainer.style.transform = `translate(calc(-50% + ${window.canvasOffsetX}px), calc(-50% + ${window.canvasOffsetY}px)) scale(${window.canvasScale})`;
        if (canvasZoomValue) {
            canvasZoomValue.textContent = Math.round(window.canvasScale * 100) + '%';
        }
    },

    updateCanvasSize: function() {
        const videoContainer = document.getElementById('video-container');
        const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
        if (!videoContainer || !aspectRatioSelector) return;

        const ratioVal = aspectRatioSelector.value;
        let targetW = 1920;
        let targetH = 1080;
        
        if (ratioVal === '9/16') { targetW = 1080; targetH = 1920; }
        else if (ratioVal === '1/1') { targetW = 1080; targetH = 1080; }
        else if (ratioVal === '4/5') { targetW = 1080; targetH = 1350; }
        
        const parent = videoContainer.parentElement;
        if (!parent) return;
        
        // Calculate scale to fit parent viewport
        const maxW = parent.clientWidth - 40; 
        const maxH = parent.clientHeight - 40;
        
        window.viewportScale = Math.min(maxW / targetW, maxH / targetH);

        // Initial Auto-Fit
        if (!window.hasUserPannedOrZoomed) {
            window.canvasScale = window.viewportScale;
            window.canvasOffsetX = 0;
            window.canvasOffsetY = 0;
        }
        
        // Set internal resolution to 1:1 with target
        // We use actual pixels internally, and scale the entire container visually
        videoContainer.style.width = `${targetW}px`;
        videoContainer.style.height = `${targetH}px`;
        videoContainer.style.boxSizing = 'content-box';
        videoContainer.style.border = 'none';
        
        videoContainer.style.position = 'absolute';
        videoContainer.style.left = '50%';
        videoContainer.style.top = '50%';
        // Transform is now handled exclusively by syncCanvasTransform()
        this.syncCanvasTransform();
    }
};

window.CanvasManager.init();
