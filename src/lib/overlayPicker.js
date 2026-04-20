/**
 * OverlayPicker - A high-density quick picker for graphic overlays
 */
class OverlayPicker {
    constructor() {
        this.overlay = null;
        this.onSelect = null;
        this.assets = [];
        this.filteredAssets = [];
        this.selectedIndex = 0;
    }

    show(assets, onSelect) {
        this.assets = assets;
        this.onSelect = onSelect;
        this.filteredAssets = [...assets];
        this.selectedIndex = 0;

        this._createUI();
        this._renderGrid();
    }

    _createUI() {
        if (this.overlay) this.overlay.remove();

        const container = document.getElementById('preview-viewport');
        if (!container) return;

        this.overlay = document.createElement('div');
        this.overlay.className = 'overlay-picker-overlay';
        this.overlay.innerHTML = `
            <div class="overlay-picker-container">
                <div class="overlay-picker-header">
                    <div class="picker-header-top">
                        <h3>Quick Overlay</h3>
                        <div class="picker-close">&times;</div>
                    </div>
                    <input type="text" class="overlay-picker-search" placeholder="Search stickers..." spellcheck="false">
                </div>
                <div class="overlay-picker-grid"></div>
            </div>
        `;

        container.appendChild(this.overlay);

        // Events
        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay || e.target.closest('.picker-close')) {
                this.close();
            }
        });

        const search = this.overlay.querySelector('.overlay-picker-search');
        search.focus();
        search.addEventListener('input', (e) => {
            const q = e.target.value.toLowerCase();
            this.filteredAssets = this.assets.filter(a => a.name.toLowerCase().includes(q));
            this.selectedIndex = 0;
            this._renderGrid();
        });

        this._keydownHandler = this._handleKeyDown.bind(this);
        window.addEventListener('keydown', this._keydownHandler);
    }

    _renderGrid(isShallow = false) {
        const grid = this.overlay.querySelector('.overlay-picker-grid');
        if (isShallow) {
            Array.from(grid.children).forEach((tile, idx) => {
                tile.classList.toggle('nav-active', idx === this.selectedIndex);
            });
            return;
        }

        // Full Re-render
        grid.innerHTML = '';
        this.filteredAssets.forEach((asset, idx) => {
            const tile = document.createElement('div');
            tile.className = `overlay-picker-tile ${idx === this.selectedIndex ? 'nav-active' : ''}`;
            tile.title = asset.name;
            tile.innerHTML = `<img src="${asset.path}" class="picker-tile-img">`;

            tile.onclick = () => {
                this.onSelect(asset.id);
                // Notification could go here
            };
            
            tile.onmouseenter = () => {
                this.selectedIndex = idx;
                this._renderGrid(true);
            };

            grid.appendChild(tile);
        });

        const activeTile = grid.children[this.selectedIndex];
        if (activeTile) activeTile.scrollIntoView({ block: 'nearest' });
    }

    _handleKeyDown(e) {
        if (!this.overlay) return;

        // Grid parameters (columns) - usually fixed in CSS, let's assume 4 for nav
        const cols = 4;

        if (e.key === 'Escape') {
            this.close();
            return;
        }

        if (e.key === 'ArrowRight') {
            e.preventDefault();
            this.selectedIndex = (this.selectedIndex + 1) % this.filteredAssets.length;
            this._renderGrid(true);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            this.selectedIndex = (this.selectedIndex - 1 + this.filteredAssets.length) % this.filteredAssets.length;
            this._renderGrid(true);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.selectedIndex = Math.min(this.filteredAssets.length - 1, this.selectedIndex + cols);
            this._renderGrid(true);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedIndex = Math.max(0, this.selectedIndex - cols);
            this._renderGrid(true);
        } else if (e.key === 'Enter') {
            const selected = this.filteredAssets[this.selectedIndex];
            if (selected) {
                this.onSelect(selected.id);
                // Notification or visual feedback could be added here
            }
        }
    }

    close() {
        window.removeEventListener('keydown', this._keydownHandler);
        if (this.overlay) {
            this.overlay.classList.add('fade-out');
            setTimeout(() => {
                if (this.overlay) {
                    this.overlay.remove();
                    this.overlay = null;
                }
            }, 200);
        }
    }
}

window.OverlayPicker = new OverlayPicker();
