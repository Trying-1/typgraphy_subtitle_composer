// JASSUB Electron-Compatible Bridge (CommonJS Version)
try {
    require('rvfc-polyfill');
} catch (e) {
    console.warn('rvfc-polyfill failed to load, seeking may be jittery');
}
const { proxy, releaseProxy, wrap } = require('abslink');

const webYCbCrMap = {
    rgb: 'RGB',
    bt709: 'BT709',
    bt470bg: 'BT601',
    smpte170m: 'BT601'
};

class Debug {
    _startFrame() {}
    _endFrame() {}
    _drop() {}
}

window.JASSUB = class JASSUB {
    timeOffset;
    prescaleFactor;
    prescaleHeightLimit;
    maxRenderHeight;
    debug;
    renderer;
    ready;
    busy = false;
    _video;
    _videoWidth = 0;
    _videoHeight = 0;
    _videoColorSpace = null;
    _canvas;
    _canvasParent;
    _ctrl = new AbortController();
    _ro = new ResizeObserver(async () => {
        await this.ready;
        this.resize();
    });
    _destroyed = false;
    _lastDemandTime;
    _skipped = false;
    _worker;
    constructor(opts) {
        if (!globalThis.Worker)
            throw new Error('Worker not supported');
        if (!opts)
            throw new Error('No options provided');
        if (!opts.video && !opts.canvas)
            throw new Error('You should give video or canvas in options.');
        JASSUB._test();
        this.timeOffset = opts.timeOffset ?? 0;
        this._video = opts.video;
        this._canvas = opts.canvas ?? document.createElement('canvas');
        if (this._video && !opts.canvas) {
            this._canvasParent = document.createElement('div');
            this._canvasParent.className = 'JASSUB';
            this._canvasParent.style.position = 'relative';
            this._canvas.style.display = 'block';
            this._canvas.style.position = 'absolute';
            this._canvas.style.pointerEvents = 'none';
            this._canvasParent.appendChild(this._canvas);
            this._video.insertAdjacentElement('afterend', this._canvasParent);
        }
        const ctrl = this._canvas.transferControlToOffscreen();
        this.debug = opts.debug ? new Debug() : null;
        this.prescaleFactor = opts.prescaleFactor ?? 1.0;
        this.prescaleHeightLimit = opts.prescaleHeightLimit ?? 1080;
        this.maxRenderHeight = opts.maxRenderHeight ?? 0; // 0 - no limit.
        
        // Use the Worker from the same directory as this script
        const scriptUrl = new URL(location.href);
        const baseUrl = scriptUrl.href.substring(0, scriptUrl.href.lastIndexOf('/') + 1);
        const workerUrl = opts.workerUrl || (baseUrl + 'lib/jassub/jassub-worker.js');

        this._worker = new Worker(workerUrl, { name: 'jassub-worker', type: 'module' });
        
        const Renderer = wrap(this._worker);
        const normal = opts.wasmUrl || (baseUrl + 'lib/jassub/jassub-worker.wasm');
        const availableFonts = opts.availableFonts ?? {};
        
        this.ready = (async () => {
            this.renderer = await new Renderer({
                wasmUrl: normal, // Simpsonized to 1.1 for parity
                width: ctrl.width,
                height: ctrl.height,
                subUrl: opts.subUrl,
                subContent: opts.subContent ?? null,
                fonts: opts.fonts ?? [],
                availableFonts,
                defaultFont: opts.defaultFont ?? 'Arial',
                debug: !!opts.debug,
                libassMemoryLimit: opts.libassMemoryLimit ?? 0,
                libassGlyphLimit: opts.libassGlyphLimit ?? 0,
                queryFonts: opts.queryFonts ?? 'local'
            }, proxy(font => this._getLocalFont(font)));
            await this.renderer.ready();
        })();
        if (this._video)
            this.setVideo(this._video);
        this._worker.postMessage({ name: 'offscreenCanvas', ctrl }, [ctrl]);
    }
    static _supportsSIMD;
    static _test() {
        if (JASSUB._supportsSIMD != null)
            return;
        try {
            JASSUB._supportsSIMD = WebAssembly.validate(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11));
        }
        catch (e) {
            JASSUB._supportsSIMD = false;
        }
        const module = new WebAssembly.Module(Uint8Array.of(0x0, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00));
        if (!(module instanceof WebAssembly.Module) || !(new WebAssembly.Instance(module) instanceof WebAssembly.Instance))
            throw new Error('WASM not supported');
    }
    async resize(forceRepaint = !!this._video?.paused, width = 0, height = 0, top = 0, left = 0) {
        if ((!width || !height) && this._video) {
            const videoSize = this._getVideoPosition();
            let renderSize = null;
            if (this._videoWidth) {
                const widthRatio = this._video.videoWidth / this._videoWidth;
                const heightRatio = this._video.videoHeight / this._videoHeight;
                renderSize = this._computeCanvasSize((videoSize.width || 0) / widthRatio, (videoSize.height || 0) / heightRatio);
            }
            else {
                renderSize = this._computeCanvasSize(videoSize.width || 0, videoSize.height || 0);
            }
            width = renderSize.width;
            height = renderSize.height;
            if (this._canvasParent) {
                top = videoSize.y - (this._canvasParent.getBoundingClientRect().top - this._video.getBoundingClientRect().top);
                left = videoSize.x;
            }
            this._canvas.style.width = videoSize.width + 'px';
            this._canvas.style.height = videoSize.height + 'px';
        }
        if (this._canvasParent) {
            this._canvas.style.top = top + 'px';
            this._canvas.style.left = left + 'px';
        }
        await this.renderer._resizeCanvas(width, height, (this._videoWidth || this._video?.videoWidth) ?? width, (this._videoHeight || this._video?.videoHeight) ?? height);
        if (this._lastDemandTime)
            await this._demandRender(forceRepaint);
    }
    _getVideoPosition(width = this._video.videoWidth, height = this._video.videoHeight) {
        const videoRatio = width / height;
        const { offsetWidth, offsetHeight } = this._video;
        const elementRatio = offsetWidth / offsetHeight;
        width = offsetWidth;
        height = offsetHeight;
        if (elementRatio > videoRatio) {
            width = Math.floor(offsetHeight * videoRatio);
        }
        else {
            height = Math.floor(offsetWidth / videoRatio);
        }
        const x = (offsetWidth - width) / 2;
        const y = (offsetHeight - height) / 2;
        return { width, height, x, y };
    }
    _computeCanvasSize(width = 0, height = 0) {
        const scalefactor = this.prescaleFactor <= 0 ? 1.0 : this.prescaleFactor;
        const ratio = self.devicePixelRatio || 1;
        if (height <= 0 || width <= 0) {
            width = 0;
            height = 0;
        }
        else {
            const sgn = scalefactor < 1 ? -1 : 1;
            let newH = height * ratio;
            if (sgn * newH * scalefactor <= sgn * this.prescaleHeightLimit) {
                newH *= scalefactor;
            }
            else if (sgn * newH < sgn * this.prescaleHeightLimit) {
                newH = this.prescaleHeightLimit;
            }
            if (this.maxRenderHeight > 0 && newH > this.maxRenderHeight)
                newH = this.maxRenderHeight;
            width *= newH / height;
            height = newH;
        }
        return { width, height };
    }
    async setVideo(video) {
        if (video instanceof HTMLVideoElement) {
            this._removeListeners();
            this._video = video;
            await this.ready;
            this._video.requestVideoFrameCallback((now, data) => this._handleRVFC(data));
            if ('VideoFrame' in globalThis) {
                video.addEventListener('loadedmetadata', () => this._updateColorSpace(), this._ctrl);
                if (video.readyState > 2)
                    this._updateColorSpace();
            }
            if (video.videoWidth > 0)
                this.resize();
            this._ro.observe(video);
        }
        else {
            throw new Error('Video element invalid!');
        }
    }
    async _getLocalFont(font, weight = 'regular') {
        if (navigator.permissions?.query) {
            const { state } = await navigator.permissions.query({ name: 'local-fonts' });
            if (state !== 'granted')
                return;
        }
        for (const data of await self.queryLocalFonts()) {
            const family = data.family.toLowerCase();
            const style = data.style.toLowerCase();
            if (family === font && style === weight) {
                const blob = await data.blob();
                return new Uint8Array(await blob.arrayBuffer());
            }
        }
    }
    _handleRVFC(data) {
        if (this._destroyed)
            return;
        this._lastDemandTime = data;
        this._demandRender();
        this._video.requestVideoFrameCallback((now, data) => this._handleRVFC(data));
    }
    async _demandRender(repaint = false) {
        const { mediaTime, width, height } = this._lastDemandTime;
        if (width !== this._videoWidth || height !== this._videoHeight) {
            this._videoWidth = width;
            this._videoHeight = height;
            return await this.resize(repaint);
        }
        if (this.busy) {
            this._skipped = true;
            return;
        }
        this.busy = true;
        this._skipped = false;
        await this.renderer._draw(mediaTime + this.timeOffset, repaint);
        this.busy = false;
        if (this._skipped)
            await this._demandRender();
    }
    async _updateColorSpace() {
        await this.ready;
        this._video.requestVideoFrameCallback(async () => {
            try {
                const frame = new VideoFrame(this._video);
                frame.close();
                await this.renderer._setColorSpace(webYCbCrMap[frame.colorSpace.matrix]);
            }
            catch (e) {
                console.warn(e);
            }
        });
    }
    _removeListeners() {
        if (this._video) {
            if (this._ro)
                this._ro.unobserve(this._video);
            this._ctrl.abort();
            this._ctrl = new AbortController();
        }
    }
    async destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        if (this._video && this._canvasParent)
            this._video.parentNode?.removeChild(this._canvasParent);
        this._removeListeners();
        await this.renderer?.[releaseProxy]();
        this._worker.terminate();
    }
}
//# sourceMappingURL=jassub.js.map