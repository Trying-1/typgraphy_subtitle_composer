window.RenderStopwatch = {
    renderStopwatch: null,

    init: function() {
        window.startRenderStopwatch = this.startRenderStopwatch.bind(this);
        window.stopRenderStopwatch = this.stopRenderStopwatch.bind(this);
    },

    startRenderStopwatch: function() {
        const startTime = Date.now();
        const timerEl = document.getElementById('live-timer');
        if (!timerEl) return;
        timerEl.textContent = '0.0s';
        this.renderStopwatch = setInterval(() => {
            const elapsed = (Date.now() - startTime) / 1000;
            timerEl.textContent = elapsed.toFixed(1) + 's';
        }, 100);
    },

    stopRenderStopwatch: function() {
        if (this.renderStopwatch) {
            clearInterval(this.renderStopwatch);
            this.renderStopwatch = null;
        }
    }
};

window.RenderStopwatch.init();
