const VideoTransformManager = {
    // DOM Cache (will be initialized in main renderer)
    inputs: {},

    init(sliderIds) {
        // IDs are passed from renderer for decoupling
        sliderIds.forEach(id => {
            this.inputs[id] = document.getElementById(id);
        });
    },

    /**
     * Syncs the Design tab inputs to the selected video segment's data.
     * @param {Object} seg - The video segment data.
     */
    updateUI(seg) {
        if (!seg) return;

        if (this.inputs['sub-pos-x']) this.inputs['sub-pos-x'].value = (seg.x ?? 50).toFixed(1);
        if (this.inputs['sub-pos-x-slider']) this.inputs['sub-pos-x-slider'].value = seg.x ?? 50;

        if (this.inputs['sub-pos-y']) this.inputs['sub-pos-y'].value = (seg.y ?? 50).toFixed(1);
        if (this.inputs['sub-pos-y-slider']) this.inputs['sub-pos-y-slider'].value = seg.y ?? 50;

        if (this.inputs['sub-scale-input']) this.inputs['sub-scale-input'].value = Math.round((seg.scale ?? 1.0) * 100);
        if (this.inputs['sub-scale-slider']) this.inputs['sub-scale-slider'].value = Math.round((seg.scale ?? 1.0) * 100);

        if (this.inputs['sub-rotation']) this.inputs['sub-rotation'].value = seg.rotation ?? 0;
        if (this.inputs['sub-rotation-slider']) this.inputs['sub-rotation-slider'].value = seg.rotation ?? 0;
    },

    /**
     * Handles a change from the Design tab sliders for a video segment.
     * @param {HTMLElement} input - The input element that changed.
     * @param {Object} seg - The video segment being edited.
     */
    applyTransform(input, seg) {
        if (!seg) return;
        const val = parseFloat(input.value);

        if (input.id.includes('pos-x')) {
            seg.x = val;
        } else if (input.id.includes('pos-y')) {
            seg.y = val;
        } else if (input.id.includes('scale')) {
            seg.scale = val / 100;
        } else if (input.id.includes('rotation')) {
            seg.rotation = val;
        }

        // Trigger preview update (renderer will call syncMultiSegmentVideo)
        if (window.updatePreview) {
            window.updatePreview(window.wavesurfer.getCurrentTime(), true);
        }
    }
};

window.VideoTransformManager = VideoTransformManager;
