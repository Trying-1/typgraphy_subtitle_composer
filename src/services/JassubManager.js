window.JassubManager = {
    isJassubSyncing: false,
    pendingJassubSync: false,
    lastJassubWidth: 0,
    lastJassubHeight: 0,

    init: function() {
        window.jassubActive = false;
        window.jassubInstance = null;
        window.initJassub = this.initJassub.bind(this);
        window.syncJassub = this.syncJassub.bind(this);
        
        const mainVideo = document.getElementById('main-video');
        if (mainVideo) {
            mainVideo.addEventListener('loadedmetadata', () => {
                this.initJassub();
                this.syncJassub();
            });
        }
    },

    initJassub: function() {
        const mainVideo = document.getElementById('main-video');
        if (!mainVideo) return;
        const jassubCanvas = document.getElementById('jassub-canvas');
        const statusBadge = document.getElementById('wasm-status-badge');

        if (window.jassubInstance) {
            console.log('[DEBUG] JASSUB already initialized. Skipping re-init.');
            return;
        }

        try {
            const baseUrl = location.href.substring(0, location.href.lastIndexOf('/') + 1);
            const workerUrl = baseUrl + 'lib/jassub/jassub-worker.bundle.js';

            let wasmUrl = '';
            let defaultFontUrl = '';
            
            const fsModule = typeof fs !== 'undefined' ? fs : (typeof require === 'function' ? require('fs') : null);
            const pathModule = typeof path !== 'undefined' ? path : (typeof require === 'function' ? require('path') : null);
            const dirName = typeof __dirname !== 'undefined' ? __dirname : '';

            if (fsModule && pathModule && dirName) {
                try {
                    const wasmLocalPath = pathModule.join(dirName, 'lib/jassub/jassub-worker.wasm');
                    const wasmBuffer = fsModule.readFileSync(wasmLocalPath);
                    wasmUrl = URL.createObjectURL(new Blob([wasmBuffer], { type: 'application/wasm' }));
                    
                    const fontLocalPath = pathModule.join(dirName, 'lib/jassub/default.woff2');
                    const fontBuffer = fsModule.readFileSync(fontLocalPath);
                    defaultFontUrl = URL.createObjectURL(new Blob([fontBuffer], { type: 'font/woff2' }));
                    
                    console.log('[DEBUG] WASM & Font Blob URLs created');
                } catch (err) {
                    console.error('[DEBUG] Failed to create Blob URLs:', err);
                    wasmUrl = baseUrl + 'lib/jassub/jassub-worker.wasm';
                    defaultFontUrl = baseUrl + 'lib/jassub/default.woff2';
                }
            } else {
                wasmUrl = baseUrl + 'lib/jassub/jassub-worker.wasm';
                defaultFontUrl = baseUrl + 'lib/jassub/default.woff2';
            }

            const jassubFonts = (typeof cachedFonts !== 'undefined' && cachedFonts ? cachedFonts : []).map(f => f.path);

            console.log('[DEBUG] JASSUB Init started. Worker:', workerUrl);
            
            const JassubClass = (typeof JASSUB !== 'undefined' && JASSUB.default) ? JASSUB.default : (typeof JASSUB !== 'undefined' ? JASSUB : undefined);
            
            if (typeof JassubClass === 'undefined' || typeof JassubClass !== 'function') {
                 if (statusBadge) statusBadge.textContent = 'WASM: CLASS_MISSING';
                 throw new Error('JASSUB library not found on window. Check script tags.');
            }

            console.log('[DEBUG] JASSUB Class found, instantiating...');

            const minimalAss = '[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080';

            const availableFonts = {
                'liberation sans': defaultFontUrl,
                'arial': defaultFontUrl 
            };

            if (typeof cachedFonts !== 'undefined' && cachedFonts && cachedFonts.length > 0) {
                cachedFonts.forEach(f => {
                    const pathUrl = `file://${f.path.replace(/\\/g, '/')}`;
                    const namesToMap = new Set([
                        f.name.toLowerCase(),
                        f.fileName.toLowerCase(),
                        (f.metadata?.full || '').toLowerCase(),
                        (f.metadata?.family || '').toLowerCase(),
                        (f.metadata?.postscript || '').toLowerCase()
                    ]);

                    namesToMap.forEach(n => {
                        if (n) availableFonts[n] = pathUrl;
                    });
                });
            }

            window.jassubInstance = new JassubClass({
                canvas: jassubCanvas,
                workerUrl: workerUrl,
                wasmUrl: wasmUrl,
                modernWasmUrl: wasmUrl,
                subContent: minimalAss,
                availableFonts: availableFonts,
                defaultFont: 'liberation sans',
                fonts: jassubFonts,
                debug: true
            });
            
            console.log('[DEBUG] JASSUB Instance created, waiting for ready promise...');

            window.jassubInstance.ready.then(() => {
                 console.log('[DEBUG] JASSUB PROMISE RESOLVED');
                 window.jassubActive = true;
                 if (statusBadge) {
                     statusBadge.textContent = 'WASM: ACTIVE';
                     statusBadge.classList.replace('inactive', 'active');
                 }
                 if (typeof updatePreview === 'function' && typeof wavesurfer !== 'undefined' && wavesurfer) {
                     updatePreview(wavesurfer.getCurrentTime());
                 }
                 this.syncJassub();
            }).catch(err => {
                 console.error('[DEBUG] JASSUB PROMISE REJECTED:', err);
                 window.jassubActive = false;
                 if (statusBadge) {
                     statusBadge.textContent = 'WASM: FAILED (' + (err.message || 'Error') + ')';
                     statusBadge.title = err.stack || '';
                 }
            });
        } catch (e) {
            console.error('Fatal JASSUB Error:', e);
            window.jassubActive = false;
            if (statusBadge) statusBadge.textContent = 'WASM: ERROR (' + e.message + ')';
        }
    },

    syncJassub: async function(skipBaking = false) {
        if (!window.jassubInstance) return;
        
        if (this.isJassubSyncing) {
            this.pendingJassubSync = true;
            return;
        }
        
        this.isJassubSyncing = true;
        this.pendingJassubSync = false;

        try {
            await window.jassubInstance.ready;
            
            const container = document.getElementById('video-container');
            const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
            if (!container || !aspectRatioSelector) return;

            const rect = container.getBoundingClientRect();
            
            if (Math.abs(rect.width - this.lastJassubWidth) > 2 || Math.abs(rect.height - this.lastJassubHeight) > 2) {
                const ratio = aspectRatioSelector.value;
                let internalWidth = 1920, internalHeight = 1080;
                if (ratio === '9/16') { internalWidth = 1080; internalHeight = 1920; }
                else if (ratio === '1/1') { internalWidth = 1080; internalHeight = 1080; }
                else if (ratio === '4/5') { internalWidth = 1080; internalHeight = 1350; }

                if (window.jassubInstance.renderer && typeof window.jassubInstance.renderer._resizeCanvas === 'function') {
                    await window.jassubInstance.renderer._resizeCanvas(rect.width, rect.height, internalWidth, internalHeight);
                    this.lastJassubWidth = rect.width;
                    this.lastJassubHeight = rect.height;
                }
            }

            if (typeof window.ExportManager !== 'undefined' && typeof window.ExportManager.generateAssContent === 'function') {
                const fullAss = window.ExportManager.generateAssContent({ 
                    subtitles: typeof subtitles !== 'undefined' ? subtitles : [], 
                    projectDefaultFont: typeof projectDefaultFont !== 'undefined' ? projectDefaultFont : 'Arial', 
                    aspectRatio: aspectRatioSelector.value, 
                    skipBaking: false, 
                    getPeakAt: typeof getPeakAt === 'function' ? getPeakAt : undefined, 
                    getProjectDuration: typeof getProjectDuration === 'function' ? getProjectDuration : undefined, 
                    AnimationEngine: window.AnimationEngine, 
                    AudioVisualizer: window.AudioVisualizer 
                });
                
                if (window.jassubInstance.renderer && typeof window.jassubInstance.renderer.setTrack === 'function') {
                    await window.jassubInstance.renderer.setTrack(fullAss);
                    
                    const currentTime = typeof wavesurfer !== 'undefined' && wavesurfer ? wavesurfer.getCurrentTime() : 0;
                    if (typeof window.jassubInstance.renderer._draw === 'function') {
                        window.jassubInstance.renderer._draw(currentTime, true);
                    }
                }
            }
        } catch (e) {
            console.warn('[DEBUG] syncJassub failed:', e);
        } finally {
            this.isJassubSyncing = false;
            if (this.pendingJassubSync) {
                this.syncJassub();
            }
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.JassubManager) window.JassubManager.init();
    }, 100);
});
