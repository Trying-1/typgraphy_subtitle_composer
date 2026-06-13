var cachedFonts = null;
var cachedFavorites = [];

window.FontManager = {
    init: function() {
        window.initFonts = this.initFonts.bind(this);
        window.renderFontChips = this.renderFontChips.bind(this);
    },

    initFonts: async function(forceReload = false) {
        try {
            if (!cachedFonts || forceReload) {
                if (typeof window.ipcRenderer !== 'undefined') {
                    cachedFonts = await window.ipcRenderer.invoke('get-assets-fonts', forceReload);
                    const config = await window.ipcRenderer.invoke('get-config');
                    cachedFavorites = config.favoriteFonts || [];
                }
            }
            
            if (!cachedFonts || cachedFonts.length === 0) return;

            let styleStr = '';
            cachedFonts.forEach(f => {
                const encodedPath = f.path.replace(/\\/g, '/').split('/').map(segment => encodeURIComponent(segment)).join('/');
                styleStr += `@font-face { font-family: "${f.name}"; src: url("file://${encodedPath}"); }\n`;
            });

            const oldStyle = document.getElementById('dynamic-fonts-style');
            if (oldStyle) oldStyle.remove();

            const style = document.createElement('style');
            style.id = 'dynamic-fonts-style';
            style.textContent = styleStr;
            document.head.appendChild(style);

            this.renderFontChips();
        } catch (e) {
            console.error('Failed to init fonts', e);
        }
    },

    renderFontChips: function() {
        const updateSelector = (selector, isOverride = false) => {
            if (!selector) return;
            const isChips = selector.tagName === 'DIV';
            selector.innerHTML = '';

            if (!isChips) {
                if (isOverride) {
                    const opt = document.createElement('option');
                    opt.value = '';
                    opt.textContent = '(Global Default)';
                    selector.appendChild(opt);
                }
                const sysOpt = document.createElement('option');
                sysOpt.value = 'system-ui';
                sysOpt.textContent = 'System UI';
                selector.appendChild(sysOpt);
            } else {
                if (isOverride) {
                    const chip = document.createElement('div');
                    chip.className = 'font-chip';
                    chip.dataset.value = '';
                    chip.textContent = 'Default';
                    selector.appendChild(chip);
                }
                const chip = document.createElement('div');
                chip.className = 'font-chip';
                chip.dataset.value = 'system-ui';
                chip.textContent = 'System UI';
                chip.style.fontFamily = 'system-ui';
                selector.appendChild(chip);
            }

            if (!cachedFonts) return;

            // Sort: Favorites first, then alphabetical
            const sortedFonts = [...cachedFonts].sort((a, b) => {
                const aFav = cachedFavorites.includes(a.name);
                const bFav = cachedFavorites.includes(b.name);
                if (aFav && !bFav) return -1;
                if (!aFav && bFav) return 1;
                return a.name.localeCompare(b.name);
            });

            sortedFonts.forEach(f => {
                if (!isChips) {
                    const opt = document.createElement('option');
                    opt.value = f.name;
                    opt.textContent = f.name;
                    selector.appendChild(opt);
                } else {
                    const chip = document.createElement('div');
                    chip.className = 'font-chip';
                    chip.dataset.value = f.name;
                    chip.textContent = f.name;
                    chip.style.fontFamily = f.name;

                    const favBtn = document.createElement('span');
                    favBtn.className = 'font-favorite-toggle';
                    const isFav = cachedFavorites.includes(f.name);
                    if (isFav) favBtn.classList.add('active');
                    
                    favBtn.onclick = (e) => {
                        e.stopPropagation();
                        if (cachedFavorites.includes(f.name)) {
                            cachedFavorites = cachedFavorites.filter(name => name !== f.name);
                        } else {
                            cachedFavorites.push(f.name);
                        }
                        // Optimistic update
                        this.renderFontChips();
                        // Background sync
                        if (typeof window.ipcRenderer !== 'undefined') {
                            window.ipcRenderer.invoke('save-favorite-fonts', cachedFavorites);
                        }
                    };

                    chip.appendChild(favBtn);
                    selector.appendChild(chip);
                }
            });
        };

        const subFontOverride = document.getElementById('sub-font-chips');
        if (subFontOverride) {
            updateSelector(subFontOverride, true);
        }
    }
};

window.FontManager.init();
