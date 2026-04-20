/**
 * ColorPicker - A premium canvas-integrated color selection component
 */
class ColorPicker {
    constructor() {
        this.overlay = null;
        this.onSelect = null;
        this.onPreview = null;
        this.onCancel = null;
        this.currentColor = '';
        this.selectedIndex = 0;
        this.isApplied = false;
        
        // Professional Motion Graphics Palette (9-char HEX with Alpha FF)
        this.colors = [
            '#FFFFFFCC', '#FFFFFF', '#FF3B30', '#FF9500', '#FFCC00', 
            '#4CD964', '#5AC8FA', '#007AFF', '#5856D6',
            '#FF2D55', '#AF52DE', '#E5E5EA', '#C7C7CC',
            '#8E8E93', '#3A3A3C', '#1C1C1E', '#000000',
            // Vibrant Accents
            '#FF007A', '#00FFCC', '#6E00FF', '#7FFF00',
            '#00E5FF', '#FFD600', '#FF5C00', '#D4FF00',
            // Pastels
            '#FFD1DC', '#DEF3FF', '#E7FFAC', '#F3E5AB',
            '#CBC3E3', '#B2F2BB', '#FFB347', '#AEC6CF'
        ].map(c => c.length === 7 ? c + 'FF' : c);
    }

    show(currentColor, onSelect, onPreview, onCancel) {
        // Normalize input color to 9-char
        let normColor = currentColor.toUpperCase();
        if (normColor.length === 7) normColor += 'FF';
        
        this.currentColor = normColor;
        this.onSelect = onSelect;
        this.onPreview = onPreview;
        this.onCancel = onCancel;
        this.isApplied = false;
        
        // Find closest color or default to 0
        this.selectedIndex = this.colors.findIndex(c => c === this.currentColor);
        if (this.selectedIndex === -1) this.selectedIndex = 0;

        this._createUI();
        this._renderGrid();
    }

    _createUI() {
        if (this.overlay) this.overlay.remove();

        const container = document.getElementById('preview-viewport');
        if (!container) return;

        this.overlay = document.createElement('div');
        this.overlay.className = 'color-picker-overlay';
        this.overlay.innerHTML = `
            <div class="color-picker-container">
                <div class="color-picker-header">
                    <div class="picker-header-top">
                        <h3>Color Picker</h3>
                        <div class="picker-close">×</div>
                    </div>
                    <div class="picker-tabs">
                        <div class="picker-tab" data-tab="advanced">Picker</div>
                        <div class="picker-tab active" data-tab="palette">Palette</div>
                    </div>
                </div>
                
                <div class="picker-content">
                    <div class="tab-pane" id="pane-advanced">
                        <div class="color-picker-advanced">
                            <div id="quick-iro-picker"></div>
                        </div>
                    </div>
                    <div class="tab-pane active" id="pane-palette">
                        <div class="color-picker-grid"></div>
                    </div>
                </div>
            </div>
        `;

        container.appendChild(this.overlay);

        // Tab Switching
        const tabs = this.overlay.querySelectorAll('.picker-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const target = tab.dataset.tab;
                tabs.forEach(t => t.classList.toggle('active', t === tab));
                this.overlay.querySelectorAll('.tab-pane').forEach(p => {
                    p.classList.toggle('active', p.id === `pane-${target}`);
                });
            });
        });

        // Initialize iro.js Picker
        this.iroPicker = new iro.ColorPicker(this.overlay.querySelector('#quick-iro-picker'), {
            width: 180,
            color: this.currentColor,
            padding: 0,
            handleRadius: 5,
            layout: [
                { component: iro.ui.Box },
                { component: iro.ui.Slider, options: { sliderType: 'hue' } },
                { component: iro.ui.Slider, options: { sliderType: 'alpha' } }
            ]
        });

        this.iroPicker.on('color:change', (color) => {
            const hex = color.hex8String;
            this.currentColor = hex.toUpperCase();
            this._updatePaletteSelection();
            if (this.onPreview) this.onPreview(hex);
        });

        // Overlay Events - Only close on explicit 'X' button click
        this.overlay.addEventListener('click', (e) => {
            if (e.target.closest('.picker-close')) {
                e.preventDefault();
                e.stopPropagation();
                this.close();
            }
        });

        // Keydown Handler - Store reference for removal
        this._keydownHandler = this._handleKeyDown.bind(this);
        window.addEventListener('keydown', this._keydownHandler);

        const grid = this.overlay.querySelector('.color-picker-grid');
        
        // Scroll Logic for dynamic preview
        let scrollTimeout;
        grid.addEventListener('scroll', () => {
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                const center = grid.scrollTop + (grid.offsetHeight / 2);
                const items = grid.children;
                let closestIdx = 0;
                let minDiff = Infinity;

                for (let i = 0; i < items.length; i++) {
                    const itemMid = items[i].offsetTop + (items[i].offsetHeight / 2);
                    const diff = Math.abs(itemMid - center);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closestIdx = i;
                    }
                }

                if (this.selectedIndex !== closestIdx) {
                    this.selectedIndex = closestIdx;
                    this._updateHighlights();
                    if (this.onPreview) this.onPreview(this.colors[this.selectedIndex]);
                }
            }, 50);
        });

        // Reset preview to current color and CLEAR highlight when mouse leaves the palette area
        grid.addEventListener('mouseleave', () => {
            if (this.onPreview) {
                this.onPreview(this.currentColor);
            }
            this.selectedIndex = -1; // Clear keyboard focus highlight
            this._updateHighlights(); // Clear visual border
            this._updatePaletteSelection(); // Ensure highlight matches actual color
        });
    }

    _renderGrid(isShallow = false) {
        const grid = this.overlay.querySelector('.color-picker-grid');
        if (!grid) return;

        if (isShallow) {
            Array.from(grid.children).forEach((swatch, idx) => {
                swatch.classList.toggle('nav-active', idx === this.selectedIndex);
                swatch.classList.toggle('selected', this.colors[idx] === this.currentColor);
            });
            return;
        }

        grid.innerHTML = '';

        this.colors.forEach((color, idx) => {
            const swatch = document.createElement('div');
            swatch.className = `color-swatch ${color === this.currentColor ? 'selected' : ''}`;
            swatch.style.backgroundColor = color;
            swatch.title = color;

            if (idx === this.selectedIndex) swatch.classList.add('nav-active');

            swatch.addEventListener('mouseenter', () => {
                if (this.selectedIndex !== idx) {
                    this.selectedIndex = idx;
                    this._updateHighlights();
                    if (this.onPreview) this.onPreview(color);
                }
            });

            swatch.addEventListener('click', () => {
                this.isApplied = true;
                this.currentColor = color.toUpperCase(); // Explicit update
                this.onSelect(color);
                
                // Update iro picker to match palette selection
                if (this.iroPicker) {
                    this.iroPicker.color.hex8String = color;
                }
                this._renderGrid(true); // Update selection highlight
                // Removed this.close() for manual dismissal
            });

            grid.appendChild(swatch);
        });

        // Scroll to active
        const activeItem = grid.children[this.selectedIndex];
        if (activeItem) {
            activeItem.scrollIntoView({ block: 'center' });
        }
    }

    _updateHighlights() {
        const grid = this.overlay.querySelector('.color-picker-grid');
        if (!grid) return;
        Array.from(grid.children).forEach((item, idx) => {
            item.classList.toggle('nav-active', idx === this.selectedIndex);
        });
    }

    _updatePaletteSelection() {
        const grid = this.overlay.querySelector('.color-picker-grid');
        if (!grid) return;
        
        Array.from(grid.children).forEach((swatch, idx) => {
            const color = this.colors[idx];
            swatch.classList.toggle('selected', color === this.currentColor);
        });
    }

    _handleKeyDown(e) {
        if (!this.overlay) return;

        if (e.key === 'Escape') {
            this.close();
            return;
        }

        const columns = 6;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (this.selectedIndex === -1) {
                this.selectedIndex = 0;
            } else {
                this.selectedIndex = Math.min(this.selectedIndex + columns, this.colors.length - 1);
            }
            this._afterNav();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (this.selectedIndex === -1) {
                this.selectedIndex = this.colors.length - 1;
            } else {
                this.selectedIndex = Math.max(this.selectedIndex - columns, 0);
            }
            this._afterNav();
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (this.selectedIndex === -1) {
                this.selectedIndex = 0;
            } else {
                this.selectedIndex = Math.min(this.selectedIndex + 1, this.colors.length - 1);
            }
            this._afterNav();
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (this.selectedIndex === -1) {
                this.selectedIndex = this.colors.length - 1;
            } else {
                this.selectedIndex = Math.max(this.selectedIndex - 1, 0);
            }
            this._afterNav();
        } else if (e.key === 'Enter') {
            const selected = this.colors[this.selectedIndex];
            if (selected) {
                this.isApplied = true;
                this.currentColor = selected.toUpperCase(); // Update current color
                if (this.iroPicker) {
                    this.iroPicker.color.hex8String = selected;
                }
                this.onSelect(selected);
                this._renderGrid(true); // Update selection highlight
                // Removed this.close() for manual dismissal
            }
        }
    }

    _afterNav() {
        this._updateHighlights();
        const grid = this.overlay.querySelector('.color-picker-grid');
        const activeItem = grid.children[this.selectedIndex];
        if (activeItem) activeItem.scrollIntoView({ block: 'nearest' });
        if (this.onPreview) this.onPreview(this.colors[this.selectedIndex]);
    }

    refresh(newColor) {
        // Normalize input color to 9-char
        let normColor = newColor.toUpperCase();
        if (normColor.length === 7) normColor += 'FF';
        
        this.currentColor = normColor;
        
        // Sync iro picker
        if (this.iroPicker) {
            this.iroPicker.color.hex8String = this.currentColor;
        }

        // Find closest color or default to 0
        const idx = this.colors.findIndex(c => c === this.currentColor);
        if (idx !== -1) {
            this.selectedIndex = idx;
        }

        if (this.overlay) {
            this._renderGrid(true); // Shallow update for highlights
        }
    }

    close() {
        // 1. Remove Keydown Listener immediately
        window.removeEventListener('keydown', this._keydownHandler);

        // 2. Perform Revert/Cancel safely
        if (!this.isApplied && this.onCancel) {
            try {
                this.onCancel();
            } catch (err) {
                console.error("ColorPicker onCancel failure:", err);
            }
        }

        // 3. Remove UI immediately
        if (this.overlay) {
            const el = this.overlay;
            el.style.animation = 'colorPickerFadeOutRight 0.2s forwards';
            el.style.pointerEvents = 'none'; // Block double clicks
            
            setTimeout(() => {
                if (el.parentNode) el.remove();
                if (this.overlay === el) this.overlay = null;
            }, 200);
        }
    }
}

// Export as singleton
window.QuickColorPicker = new ColorPicker();
