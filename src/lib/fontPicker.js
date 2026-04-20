/**
 * FontPicker - A premium modal-based font selection component
 */
class FontPicker {
    constructor() {
        this.overlay = null;
        this.onSelect = null;
        this.onFavoriteToggle = null;
        this.fonts = [];
        this.favorites = [];
        this.currentFont = '';
        this.filteredFonts = [];
        this.selectedIndex = 0;
        this.activeTab = 'all'; // Default tab
    }

    show(fonts, favorites, currentFont, previewText, onSelect, onPreview, onCancel, onFavoriteToggle) {
        this.fonts = fonts;
        this.favorites = favorites;
        this.currentFont = currentFont;
        this.previewText = previewText || 'Font Preview';
        this.onSelect = onSelect;
        this.onPreview = onPreview;
        this.onCancel = onCancel;
        this.onFavoriteToggle = onFavoriteToggle;
        this.isApplied = false; // Flag to track if choice was finalized
        this._updateFilteredFonts();

        this._createUI();
        this._renderList();
    }

    _updateFilteredFonts(searchQuery = '') {
        const q = searchQuery.toLowerCase();
        let baseList = this.fonts;

        if (this.activeTab === 'starred') {
            baseList = this.fonts.filter(f => this.favorites.includes(f.name));
        } else {
            // "General" tab - only non-favorites
            baseList = this.fonts.filter(f => !this.favorites.includes(f.name));
        }

        this.filteredFonts = baseList.filter(f => f.name.toLowerCase().includes(q));
        this.filteredFonts.sort((a, b) => a.name.localeCompare(b.name));
    }

    _createUI() {
        if (this.overlay) this.overlay.remove();

        const container = document.getElementById('preview-viewport');
        if (!container) {
            console.error('Preview viewport not found');
            return;
        }

        this.overlay = document.createElement('div');
        this.overlay.className = 'font-picker-overlay';
        this.overlay.innerHTML = `
            <div class="font-picker-container">
                <div class="font-picker-header">
                    <div class="picker-header-top">
                        <h3>Fonts</h3>
                        <div class="picker-close">×</div>
                    </div>
                    <div class="picker-tabs">
                        <div class="picker-tab ${this.activeTab === 'starred' ? 'active' : ''}" data-tab="starred">Starred</div>
                        <div class="picker-tab ${this.activeTab === 'all' ? 'active' : ''}" data-tab="all">General</div>
                    </div>
                    <input type="text" class="font-picker-search" placeholder="Search..." spellcheck="false">
                </div>
                <div class="font-picker-list"></div>
            </div>
        `;

        container.appendChild(this.overlay);

        // Tab Switching
        const tabs = this.overlay.querySelectorAll('.picker-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const target = tab.dataset.tab;
                this.activeTab = target;
                tabs.forEach(t => t.classList.toggle('active', t === tab));
                
                const searchVal = this.overlay.querySelector('.font-picker-search').value;
                this._updateFilteredFonts(searchVal);
                this.selectedIndex = 0;
                this._renderList();
            });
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

        const list = this.overlay.querySelector('.font-picker-list');

        // Center-Scroll Selection Logic
        let scrollTimeout;
        list.addEventListener('scroll', () => {
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                const center = list.scrollTop + (list.offsetHeight / 2);
                const items = list.children;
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
                    this._renderList(true); // Shallow update
                    if (this.onPreview && this.filteredFonts[this.selectedIndex]) {
                        this.onPreview(this.filteredFonts[this.selectedIndex].name);
                    }
                }
            }, 50); // Small debounce for smoothness
        });

        // Events
        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) this.close();
        });

        const search = this.overlay.querySelector('.font-picker-search');
        search.addEventListener('input', (e) => {
            this._updateFilteredFonts(e.target.value);
            this.selectedIndex = 0;
            this._renderList();
        });
        
        // Reset preview to current font and CLEAR highlight when mouse leaves the list
        list.addEventListener('mouseleave', () => {
            if (this.onPreview) {
                this.onPreview(this.currentFont);
            }
            this.selectedIndex = -1; // Clear keyboard focus highlight
            this._renderList(true); // Shallow update to fix highlights
        });

        window.addEventListener('keydown', this._handleKeyDown.bind(this));
    }

    // Removed _onSearch as it is now part of _updateFilteredFonts

    _renderList(isShallow = false) {
        const list = this.overlay.querySelector('.font-picker-list');
        
        // If shallow, just update classes to avoid full DOM rebuild on hover
        if (isShallow) {
            Array.from(list.children).forEach((item, idx) => {
                item.classList.toggle('nav-active', idx === this.selectedIndex);
                item.style.borderColor = idx === this.selectedIndex ? '#007aff' : 'transparent';
            });
            return;
        }

        list.innerHTML = '';
        this.filteredFonts.forEach((f, idx) => {
            const item = document.createElement('div');
            item.className = `font-item ${f.name === this.currentFont ? 'selected' : ''} ${idx === this.selectedIndex ? 'nav-active' : ''}`;
            if (idx === this.selectedIndex) item.style.borderColor = '#007aff';
            
            const isFav = this.favorites.includes(f.name);

            item.innerHTML = `
                <div class="font-item-info">
                    <span class="font-item-name">${f.name}</span>
                    <span class="font-item-preview" style="font-family: '${f.name}'">${this.previewText}</span>
                </div>
                <div class="font-item-fav ${isFav ? 'active' : ''}" title="Toggle Favorite">★</div>
            `;

            item.addEventListener('mouseenter', () => {
                if (this.selectedIndex !== idx) {
                    this.selectedIndex = idx;
                    this._renderList(true); // Shallow render to update highlights
                    if (this.onPreview) this.onPreview(f.name);
                }
            });

            item.addEventListener('click', () => {
                this.isApplied = true;
                this.currentFont = f.name; // Update current font
                this.onSelect(f.name);
                this._renderList(true); // Update selection checkmark
                // Removed this.close() for manual dismissal
            });

            const favBtn = item.querySelector('.font-item-fav');
            favBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.onFavoriteToggle(f.name);
                // Simple re-render
                const nowFav = !favBtn.classList.contains('active');
                favBtn.classList.toggle('active', nowFav);
                if (nowFav) this.favorites.push(f.name);
                else this.favorites = this.favorites.filter(name => name !== f.name);
            });

            list.appendChild(item);
        });

        // Scroll to active index
        const activeItem = list.children[this.selectedIndex];
        if (activeItem) {
            activeItem.scrollIntoView({ block: 'nearest' });
        }
    }

    _handleKeyDown(e) {
        if (!this.overlay) return;

        if (e.key === 'Escape') {
            this.close();
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (this.selectedIndex === -1) this.selectedIndex = -1; // Maintain flow
            this.selectedIndex = (this.selectedIndex + 1) % this.filteredFonts.length;
            if (this.selectedIndex < 0) this.selectedIndex = 0; // Reset if -1
            this._renderList(true); // Shallow update
            if (this.onPreview && this.filteredFonts[this.selectedIndex]) {
                this.onPreview(this.filteredFonts[this.selectedIndex].name);
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedIndex = (this.selectedIndex - 1 + this.filteredFonts.length) % this.filteredFonts.length;
            this._renderList(true); // Shallow update
            if (this.onPreview && this.filteredFonts[this.selectedIndex]) {
                this.onPreview(this.filteredFonts[this.selectedIndex].name);
            }
        } else if (e.key === 'Enter') {
            const selected = this.filteredFonts[this.selectedIndex];
            if (selected) {
                this.isApplied = true;
                this.currentFont = selected.name; // Update current font
                this.onSelect(selected.name);
                this._renderList(true); // Update selection checkmark
                // Removed this.close() for manual dismissal
            }
        }
    }

    refresh(newFontName, newPreviewText) {
        this.currentFont = newFontName;
        if (newPreviewText) this.previewText = newPreviewText;
        
        // Update selection highlight to match current font if it exists in filtered list
        const idx = this.filteredFonts.findIndex(f => f.name === this.currentFont);
        if (idx !== -1) {
            this.selectedIndex = idx;
        }

        if (this.overlay) {
            this._renderList();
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
                console.error("FontPicker onCancel failure:", err);
            }
        }

        // 3. Remove UI immediately
        if (this.overlay) {
            const el = this.overlay;
            el.style.animation = 'fontPickerFadeOut 0.2s forwards';
            el.style.pointerEvents = 'none'; // Block double clicks
            
            setTimeout(() => {
                if (el.parentNode) el.remove();
                if (this.overlay === el) this.overlay = null;
            }, 200);
        }
    }
}

// Export as singleton
window.FontPicker = new FontPicker();
