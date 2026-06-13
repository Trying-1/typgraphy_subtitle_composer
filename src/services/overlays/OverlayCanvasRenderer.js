if (!window.OverlayManager) window.OverlayManager = {};

Object.assign(window.OverlayManager, {
    _ensureUICached() {
        if (this.ui.panel) return;
        this.ui = {
            panel: document.getElementById('overlay-props-panel'),
            scale: document.getElementById('overlay-scale'),
            opacity: document.getElementById('overlay-opacity'),
            posX: document.getElementById('overlay-pos-x'),
            posXSlider: document.getElementById('overlay-pos-x-slider'),
            posY: document.getElementById('overlay-pos-y'),
            posYSlider: document.getElementById('overlay-pos-y-slider'),
            rotation: document.getElementById('overlay-rotation'),
            rotationSlider: document.getElementById('overlay-rotation-slider'),
            start: document.getElementById('overlay-start'),
            end: document.getElementById('overlay-end')
        };
    },

    renderCanvas(currentTime) {
        this.currentTime = currentTime;
        const layer = document.getElementById('overlay-layer');
        if (!layer) return;

        layer.innerHTML = '';
        
        layer.onmousedown = (e) => {
            if (e.target === layer) {
                this.deselect();
            }
        };

        const sortedOverlays = [...this.overlays].sort((a,b) => (b.track || 0) - (a.track || 0));
        sortedOverlays.forEach(ov => {
            if (currentTime < ov.start || currentTime > ov.end) return;

            const img = document.createElement('img');
            img.src = ov.path;
            img.className = 'overlay-instance';
            img.dataset.id = ov.id;
            
            const state = window.KeyframeEngine ? window.KeyframeEngine.getInterpolatedState(ov, currentTime) : ov;
            
            if (this.stagedProps[ov.id]) {
                Object.assign(state, this.stagedProps[ov.id]);
            }

            img.style.left = `${state.x}%`;
            img.style.top = `${state.y}%`;
            img.style.transform = `translate(-50%, -50%) scale(${state.scale / 100}) rotate(${state.rotation}deg)`;
            img.style.opacity = state.opacity / 100;
            
            if (ov.id === this.selectedId) {
                img.classList.add('selected');
            }

            let isDraggingXY = false;
            let rafId = null;

            img.onmousedown = (e) => {
                e.stopPropagation();
                e.preventDefault();
                this.selectedId = ov.id;
                if (this.renderList) this.renderList();
                if (this.renderTimeline) this.renderTimeline();
                this._showProps(ov);
                if (this.onSelect) this.onSelect(ov);
                
                isDraggingXY = true;
                const layerRect = layer.getBoundingClientRect();

                const onMouseMoveXY = (ev) => {
                    if (!isDraggingXY) return;
                    
                    const targetX = Math.max(0, Math.min(100, ((ev.clientX - layerRect.left) / layerRect.width) * 100));
                    const targetY = Math.max(0, Math.min(100, ((ev.clientY - layerRect.top) / layerRect.height) * 100));
                    
                    this.updateOverlay(ov.id, { x: targetX, y: targetY });
                    
                    if (rafId) cancelAnimationFrame(rafId);
                    rafId = requestAnimationFrame(() => {
                        img.style.left = `${targetX}%`;
                        img.style.top = `${targetY}%`;
                        this._showProps(ov, true); 
                        if (this.onDrag) this.onDrag(ov);
                    });
                };

                const onMouseUpXY = () => {
                    if (isDraggingXY) {
                        const timeOffset = this.currentTime - ov.start;
                        
                        if (ov.keyframes && ov.keyframes.length > 0 && timeOffset > 0.05) {
                            this.addKeyframeAtCurrentTime(ov.id);
                        } else {
                            this.commitStaging(ov.id);
                        }
                    }

                    isDraggingXY = false;
                    if (rafId) cancelAnimationFrame(rafId);
                    document.removeEventListener('mousemove', onMouseMoveXY);
                    document.removeEventListener('mouseup', onMouseUpXY);
                    if (this.onUpdate) this.onUpdate(this.overlays);
                };

                document.addEventListener('mousemove', onMouseMoveXY);
                document.addEventListener('mouseup', onMouseUpXY);
            };

            layer.appendChild(img);
        });
    },

    _showProps(ov, skipListeners = false) {
        this._ensureUICached();
        if (!this.ui.panel) return;
        this.ui.panel.style.display = 'block';

        const state = this.getLiveProps(ov.id) || ov;

        document.querySelectorAll('.ov-anim-btn').forEach(b => b.classList.remove('active'));

        const isFocused = (el) => document.activeElement === el;

        if (this.ui.scale && !isFocused(this.ui.scale)) this.ui.scale.value = state.scale;
        if (this.ui.opacity && !isFocused(this.ui.opacity)) this.ui.opacity.value = state.opacity;
        
        if (this.ui.posX && !isFocused(this.ui.posX)) this.ui.posX.value = (state.x || 50).toFixed(1);
        if (this.ui.posXSlider && !isFocused(this.ui.posXSlider)) this.ui.posXSlider.value = Math.round(state.x || 50);
        
        if (this.ui.posY && !isFocused(this.ui.posY)) this.ui.posY.value = (state.y || 50).toFixed(1);
        if (this.ui.posYSlider && !isFocused(this.ui.posYSlider)) this.ui.posYSlider.value = Math.round(state.y || 50);
        
        if (this.ui.rotation && !isFocused(this.ui.rotation)) this.ui.rotation.value = Math.round(state.rotation || 0);
        if (this.ui.rotationSlider && !isFocused(this.ui.rotationSlider)) this.ui.rotationSlider.value = Math.round(state.rotation || 0);
        
        if (this.ui.start && !isFocused(this.ui.start)) this.ui.start.value = ov.start.toFixed(2);
        if (this.ui.end && !isFocused(this.ui.end)) this.ui.end.value = ov.end.toFixed(2);

        if (skipListeners) return;
        if (this._selectedListenersId === ov.id) return;

        this._selectedListenersId = ov.id;

        if (this.ui.scale) this.ui.scale.oninput = (e) => this.updateOverlay(ov.id, { scale: parseInt(e.target.value) || 100 });
        if (this.ui.opacity) this.ui.opacity.oninput = (e) => this.updateOverlay(ov.id, { opacity: parseInt(e.target.value) || 100 });
        
        if (this.ui.posX) this.ui.posX.oninput = (e) => {
            const val = parseFloat(e.target.value) || 0;
            this.updateOverlay(ov.id, { x: val });
            if (this.ui.posXSlider) this.ui.posXSlider.value = Math.round(val);
        };
        if (this.ui.posXSlider) this.ui.posXSlider.oninput = (e) => {
            const val = parseFloat(e.target.value);
            this.updateOverlay(ov.id, { x: val });
            if (this.ui.posX) this.ui.posX.value = val.toFixed(1);
        };

        if (this.ui.posY) this.ui.posY.oninput = (e) => {
            const val = parseFloat(e.target.value) || 0;
            this.updateOverlay(ov.id, { y: val });
            if (this.ui.posYSlider) this.ui.posYSlider.value = Math.round(val);
        };
        if (this.ui.posYSlider) this.ui.posYSlider.oninput = (e) => {
            const val = parseFloat(e.target.value);
            this.updateOverlay(ov.id, { y: val });
            if (this.ui.posY) this.ui.posY.value = val.toFixed(1);
        };

        if (this.ui.rotation) this.ui.rotation.oninput = (e) => {
            const val = parseInt(e.target.value) || 0;
            this.updateOverlay(ov.id, { rotation: val });
            if (this.ui.rotationSlider) this.ui.rotationSlider.value = val;
        };
        if (this.ui.rotationSlider) this.ui.rotationSlider.oninput = (e) => {
            const val = parseInt(e.target.value);
            this.updateOverlay(ov.id, { rotation: val });
            if (this.ui.rotation) this.ui.rotation.value = val;
        };

        if (this.ui.start) this.ui.start.oninput = (e) => {
             this.updateOverlay(ov.id, { start: parseFloat(e.target.value) || 0 });
             if (this.renderList) this.renderList();
        };
        if (this.ui.end) this.ui.end.oninput = (e) => {
             this.updateOverlay(ov.id, { end: parseFloat(e.target.value) || 0 });
             if (this.renderList) this.renderList();
        };
    },

    _hideProps() {
        const panel = document.getElementById('overlay-props-panel');
        if (panel) panel.style.display = 'none';
    }
});
