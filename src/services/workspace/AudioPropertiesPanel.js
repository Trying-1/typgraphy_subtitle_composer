window.AudioPropertiesPanel = {
    init: function() {
        const audioVolSlider = document.getElementById('audio-volume-slider');
        const audioVolInput = document.getElementById('audio-volume-input');
        const audioStartInput = document.getElementById('audio-prop-start');
        const audioEndInput = document.getElementById('audio-prop-end');
        const audioRemoveBtn = document.getElementById('audio-remove-btn');

        const updateAudioVolume = (val) => {
            if (!window.AudioTimelineManager?.selectedId) return;
            const volume = parseFloat(val);
            window.AudioTimelineManager.updateSegmentVolume(window.AudioTimelineManager.selectedId, volume);
            
            // Sync UI
            if (audioVolSlider) audioVolSlider.value = volume;
            if (audioVolInput) audioVolInput.value = Math.round(volume * 100);
            const text = document.getElementById('audio-vol-text');
            if (text) text.textContent = Math.round(volume * 100) + '%';
        };

        if (audioVolSlider) audioVolSlider.addEventListener('input', (e) => updateAudioVolume(e.target.value));
        if (audioVolInput) audioVolInput.addEventListener('input', (e) => updateAudioVolume(parseFloat(e.target.value) / 100));

        const updateAudioTiming = () => {
            if (!window.AudioTimelineManager?.selectedId) return;
            const start = parseFloat(audioStartInput.value);
            const end = parseFloat(audioEndInput.value);
            window.AudioTimelineManager.updateSegmentTiming(window.AudioTimelineManager.selectedId, start, end);
        };

        if (audioStartInput) audioStartInput.addEventListener('change', updateAudioTiming);
        if (audioEndInput) audioEndInput.addEventListener('change', updateAudioTiming);

        if (audioRemoveBtn) {
            audioRemoveBtn.addEventListener('click', () => {
                if (window.AudioTimelineManager?.selectedId) {
                    window.AudioTimelineManager.removeSegment(window.AudioTimelineManager.selectedId);
                }
            });
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    // Delay initialization slightly to ensure elements exist
    setTimeout(() => {
        window.AudioPropertiesPanel.init();
    }, 50);
});
