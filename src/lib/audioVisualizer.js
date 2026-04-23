class AudioVisualizerEngine {
    constructor() {
        this.enabled = false;
        this.numBars = 5;
        this.baseWidth = 20; // px
        this.baseHeight = 100; // px
        this.gap = 10;
        this.color = '#ffffff';
        this.isMirrored = false;
        this.posX = 50; // %
        this.posY = 90; // %
        this.bars = [];
        this.container = null;
        this.bindEvents();
    }

    bindEvents() {
        // Toggle from UI when DOM loads
        document.addEventListener('DOMContentLoaded', () => {
            const toggle = document.getElementById('anim-visualizer-enabled');
            if (toggle) {
                toggle.addEventListener('change', (e) => {
                    this.enabled = e.target.checked;
                    if (this.enabled) this.initDOM();
                    else this.destroyDOM();
                    
                    // Trigger preview update to bake in / remove from timeline
                    if (typeof window.updatePreview === 'function' && typeof window.wavesurfer !== 'undefined') {
                        window.updatePreview(window.wavesurfer.getCurrentTime());
                    }
                });
            }

            const countInput = document.getElementById('vis-bar-count');
            if (countInput) {
                countInput.addEventListener('input', (e) => {
                    this.numBars = parseInt(e.target.value) || 5;
                    this.numBars = Math.max(1, Math.min(400, this.numBars));
                    if (this.enabled) {
                        this.destroyDOM();
                        this.initDOM();
                    }
                });
            }

            const colorInput = document.getElementById('vis-bar-color');
            if (colorInput) {
                colorInput.addEventListener('input', (e) => {
                    this.color = e.target.value;
                    if (this.enabled) {
                        this.bars.forEach(bar => {
                            bar.style.backgroundColor = this.color;
                        });
                        if (typeof window.updatePreview === 'function' && typeof window.wavesurfer !== 'undefined') {
                            window.updatePreview(window.wavesurfer.getCurrentTime());
                        }
                    }
                });
            }

            const widthInput = document.getElementById('vis-bar-width');
            if (widthInput) {
                widthInput.addEventListener('input', (e) => {
                    this.baseWidth = parseInt(e.target.value) || 20;
                    if (this.enabled) {
                        this.destroyDOM();
                        this.initDOM();
                    }
                });
            }

            const heightInput = document.getElementById('vis-bar-height');
            if (heightInput) {
                heightInput.addEventListener('input', (e) => {
                    this.baseHeight = parseInt(e.target.value) || 100;
                    if (this.enabled) {
                        this.destroyDOM();
                        this.initDOM();
                    }
                });
            }

            const gapInput = document.getElementById('vis-bar-gap');
            if (gapInput) {
                gapInput.addEventListener('input', (e) => {
                    this.gap = parseInt(e.target.value) || 0;
                    if (this.enabled) {
                        this.destroyDOM();
                        this.initDOM();
                    }
                });
            }

            const mirrorInput = document.getElementById('vis-bar-mirror');
            if (mirrorInput) {
                mirrorInput.addEventListener('change', (e) => {
                    this.isMirrored = e.target.checked;
                    if (this.enabled) {
                        this.destroyDOM();
                        this.initDOM();
                    }
                });
            }

            const posXInput = document.getElementById('vis-pos-x');
            if (posXInput) {
                posXInput.addEventListener('input', (e) => {
                    this.posX = parseInt(e.target.value) || 50;
                    const log = document.getElementById('vis-pos-x-val');
                    if (log) log.textContent = `${this.posX}%`;
                    if (this.container) {
                        this.container.style.left = `${this.posX}%`;
                    }
                });
            }

            const posYInput = document.getElementById('vis-pos-y');
            if (posYInput) {
                posYInput.addEventListener('input', (e) => {
                    this.posY = parseInt(e.target.value) || 90;
                    const log = document.getElementById('vis-pos-y-val');
                    if (log) log.textContent = `${this.posY}%`;
                    if (this.container) {
                        this.container.style.top = `${this.posY}%`;
                        this.container.style.bottom = 'auto'; // Disable default bottom anchoring
                    }
                });
            }

            const resetXBtn = document.getElementById('vis-reset-x');
            if (resetXBtn) {
                resetXBtn.addEventListener('click', () => {
                    this.posX = 50;
                    const log = document.getElementById('vis-pos-x-val');
                    const input = document.getElementById('vis-pos-x');
                    if (log) log.textContent = '50%';
                    if (input) input.value = 50;
                    if (this.container) this.container.style.left = '50%';
                });
            }

            const resetYBtn = document.getElementById('vis-reset-y');
            if (resetYBtn) {
                resetYBtn.addEventListener('click', () => {
                    this.posY = 90;
                    const log = document.getElementById('vis-pos-y-val');
                    const input = document.getElementById('vis-pos-y');
                    if (log) log.textContent = '90%';
                    if (input) input.value = 90;
                    if (this.container) this.container.style.top = '90%';
                });
            }
        });
    }

    initDOM() {
        if (!this.container) {
            const viewport = document.getElementById('video-container');
            if (!viewport) return;
            
            this.container = document.createElement('div');
            this.container.id = 'audio-visualizer-overlay';
            this.container.style.position = 'absolute';
            this.container.style.top = `${this.posY}%`;
            this.container.style.left = `${this.posX}%`;
            
            // For Regular mode, we want the footer of the bars to be at the posY.
            // For Mirrored mode, we want the center of the bars to be at posY.
            this.container.style.transform = this.isMirrored ? 'translate(-50%, -50%)' : 'translate(-50%, -100%)';
            
            this.container.style.display = 'flex';
            this.container.style.gap = `${this.gap}px`;
            this.container.style.alignItems = this.isMirrored ? 'center' : 'flex-end'; 
            this.container.style.zIndex = '5';
            
            for (let i = 0; i < this.numBars; i++) {
                const bar = document.createElement('div');
                bar.style.width = `${this.baseWidth}px`;
                bar.style.height = `${this.baseHeight}px`;
                bar.style.backgroundColor = this.color;
                bar.style.borderRadius = '2px';
                bar.style.transformOrigin = this.isMirrored ? 'center' : 'bottom center';
                bar.style.transition = 'transform 0.05s ease-out';
                this.bars.push(bar);
                this.container.appendChild(bar);
            }
            
            viewport.appendChild(this.container);
        }
    }

    destroyDOM() {
        if (this.container) {
            this.container.remove();
            this.container = null;
            this.bars = [];
        }
    }

    /**
     * Called continuously during timeline playback.
     */
    tick(time, getPeakFunc) {
        if (!this.enabled || !this.container || typeof getPeakFunc !== 'function') return;

        // Create a fake spectrum by sampling the envelope at slightly different times
        // A real spectrum needs an AnalyserNode, but our pulse system uses the amplitude envelope.
        for (let i = 0; i < this.numBars; i++) {
            // Offset time slightly for each bar to create a "wave" effect, plus add some fake harmonic scaling
            // Bar 0 & 4: High freq proxy (smaller, more jumpy)
            // Bar 1 & 3: Mid freq proxy
            // Bar 2: Low freq proxy (biggest, center)
            
            const timeOffset = (i - 2) * -0.05; // -0.1, -0.05, 0, 0.05, 0.1
            const sampleTime = Math.max(0, time + timeOffset);
            let peak = getPeakFunc(sampleTime) || 0;
            
            // Adjust scale based on position (center is bass, edges are treble)
            let multiplier = 1.0;
            if (i === 0 || i === (this.numBars - 1)) multiplier = 0.5 + (Math.random() * 0.2); 
            else if (i === 1 || i === (this.numBars - 2)) multiplier = 0.8;
            else multiplier = 1.0; 

            // Cap the scale at 1.0 so it never exceeds `baseHeight` visually
            const scaleY = Math.max(0.01, Math.min(1.0, Math.sqrt(peak) * multiplier * 1.5));

            this.bars[i].style.transform = `scaleY(${scaleY})`;
        }
    }

    /**
     * Injects highly-optimized ASS macros into the final export string.
     */
    generateAss(duration, getPeakFunc, playResX=1920, playResY=1080) {
        if (!this.enabled || typeof getPeakFunc !== 'function') return '';

        const assLines = [];
        
        // Define drawing
        const halfW = Math.round(this.baseWidth / 2);
        let drawingCode = '';
        if (this.isMirrored) {
            const halfH = Math.round(this.baseHeight / 2);
            drawingCode = `m -${halfW} -${halfH} l ${halfW} -${halfH} ${halfW} ${halfH} -${halfW} ${halfH}`;
        } else {
            const yTop = -this.baseHeight;
            drawingCode = `m -${halfW} ${yTop} l ${halfW} ${yTop} ${halfW} 0 -${halfW} 0`;
        }
        
        // Center of screen X, user-defined Y
        const centerX = playResX * (this.posX / 100);
        const baseY = playResY * (this.posY / 100); 
        const spacing = this.baseWidth + this.gap;
        
        const step = 0.04; // 25 fps sampling
        const totalW = (this.numBars * this.baseWidth) + ((this.numBars - 1) * this.gap);
        const startXMap = centerX - (totalW / 2) + (this.baseWidth / 2);
        
        // Optimized Color conversion
        const hexColor = this.color.length === 7 ? this.color : '#ffffff';
        const cr = hexColor.substring(1,3), cg = hexColor.substring(3,5), cb = hexColor.substring(5,7);
        const assColor = `${cb}${cg}${cr}`.toUpperCase();

        for (let i = 0; i < this.numBars; i++) {
            // Use floats for sub-pixel precision parity with CSS percentages
            const xPos = (startXMap + (i * spacing)).toFixed(2);
            const yPos = baseY.toFixed(2);
            
            let transforms = [];
            let lastScaleY = -1;
            
            for (let t = 0; t < duration; t += step) {
                const timeOffset = (i - Math.floor(this.numBars/2)) * -0.05;
                const sampleTime = Math.max(0, t + timeOffset);
                let peak = getPeakFunc(sampleTime) || 0;
                
                let multiplier = 1.0;
                if (i === 0 || i === (this.numBars - 1)) multiplier = 0.5 + Math.random() * 0.2; 
                else if (i === 1 || i === (this.numBars - 2)) multiplier = 0.8;
                
                const scaleY = Math.round(Math.max(1, Math.min(100, Math.sqrt(peak) * multiplier * 1.5 * 100)));
                
                if (Math.abs(scaleY - lastScaleY) >= 1) {
                    const tStart = Math.round(t * 1000);
                    const tEnd = Math.round((t + step) * 1000);
                    transforms.push(`\\t(${tStart},${tEnd},\\fscy${scaleY})`);
                    lastScaleY = scaleY;
                }
            }

            const startStr = "0:00:00.00";
            const dH = Math.floor(duration / 3600);
            const dM = Math.floor((duration % 3600) / 60).toString().padStart(2, '0');
            const dS = Math.floor(duration % 60).toString().padStart(2, '0');
            const dCs = Math.floor((duration % 1) * 100).toString().padStart(2, '0');
            const endStr = `${dH}:${dM}:${dS}.${dCs}`;

            // --- THE PARITY FIX ---
            // 1. alignment = \an7 (Top-Left) to DISABLE the renderer's automatic bounding-box shifting.
            // 2. \pos and \org set to the SAME point. This creates a fixed PIVOT at (xPos, yPos).
            // 3. Scaling (\fscy) will now expand relative to that pivot (0,0 in drawing space).
            const lineData = `{\\an7\\pos(${xPos},${yPos})\\org(${xPos},${yPos})\\1c&H${assColor}&\\bord0\\shad0\\fscx100\\fscy1${transforms.join('')}\\p1}${drawingCode}{\\p0}`;
            
            // We use 'Default' style but override everything in tags to ensure 100% control.
            assLines.push(`Dialogue: 5,${startStr},${endStr},Default,,0,0,0,,${lineData}`);
        }

        return assLines.join('\n') + '\n';
    }

    refresh() {
        if (this.enabled) {
            this.destroyDOM();
            this.initDOM();
        }
    }
}

window.AudioVisualizer = new AudioVisualizerEngine();
