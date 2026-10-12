const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Force native system dialogs on Linux via XDG Desktop Portal
process.env.GTK_USE_PORTAL = '1';

let configPromise = Promise.resolve();

async function saveConfig(data) {
    configPromise = configPromise.then(async () => {
        try {
            const userDataPath = app.getPath('userData');
            const configPath = path.join(userDataPath, 'config.json');
            const tempPath = configPath + '.tmp';
            
            const currentConfig = loadConfig();
            // Critical: If we failed to load config and it's not empty, don't overwrite it with junk
            if (Object.keys(currentConfig).length === 0 && fs.existsSync(configPath)) {
                const raw = fs.readFileSync(configPath, 'utf8').trim();
                if (raw.length > 0) {
                     console.error('Persistence Guard: Aborting save to prevent clobbering corrupted config');
                     return;
                }
            }

            const newConfig = { ...currentConfig, ...data };
            
            fs.writeFileSync(tempPath, JSON.stringify(newConfig, null, 2));
            fs.renameSync(tempPath, configPath);
        } catch (e) {
            console.error('Failed to save config atomically', e);
        }
    });
    return configPromise;
}

function loadConfig() {
    try {
        const userDataPath = app.getPath('userData');
        const configPath = path.join(userDataPath, 'config.json');
        if (fs.existsSync(configPath)) {
            const content = fs.readFileSync(configPath, 'utf8');
            if (!content || content.trim().length === 0) return {};
            return JSON.parse(content);
        }
    } catch (e) {
        console.error('Failed to load config', e);
        return {};
    }
    return {};
}

function getAssetsPath(...relative) {
    const root = app.isPackaged 
        ? path.join(process.resourcesPath, 'app.asar.unpacked')
        : __dirname;
    return path.join(root, 'assets', ...relative);
}

// Enable hot reload if in dev mode
if (process.argv.includes('--dev')) {
    try {
        require('electron-reloader')(module);
    } catch (_) {}
}

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            webSecurity: false
        }
    });

    mainWindow.loadFile('src/index.html');
    mainWindow.maximize(); 
    
    if (process.argv.includes('--dev')) {
        mainWindow.webContents.openDevTools();
    }
}

// IPC Handlers for File System operations
ipcMain.handle('get-config', async () => {
    // Crucial: Wait for any pending writes to complete before returning the config
    await configPromise;
    return loadConfig();
});

ipcMain.handle('open-media-file', async () => {
    const config = loadConfig();
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        defaultPath: config.lastMediaDir || undefined,
        filters: [
            { name: 'Media Files', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'mp4', 'mov', 'avi', 'mkv', 'webm'] }
        ]
    });
    if (result.canceled) return null;
    const filePath = result.filePaths[0];
    const lastDir = path.dirname(filePath);
    saveConfig({ lastFile: filePath, lastMediaDir: lastDir });
    return filePath;
});

ipcMain.handle('open-bg-image', async (event, allowMulti = false) => {
    const config = loadConfig();
    const result = await dialog.showOpenDialog({
        properties: allowMulti ? ['openFile', 'multiSelections'] : ['openFile'],
        defaultPath: config.lastImageDir || undefined,
        filters: [
            { name: 'Images', extensions: ['jpg', 'png', 'jpeg', 'webp'] }
        ]
    });
    if (result.canceled) return null;
    const paths = result.filePaths;
    if (paths.length > 0) {
        const lastDir = path.dirname(paths[0]);
        saveConfig({ lastImageDir: lastDir });
    }
    return allowMulti ? paths : paths[0];
});

ipcMain.handle('open-multiple-bg-images', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'Images', extensions: ['jpg', 'png', 'jpeg', 'webp'] }
        ]
    });
    if (result.canceled) return null;
    return result.filePaths;
});

ipcMain.handle('open-multiple-audio', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg'] }
        ]
    });
    if (result.canceled) return null;
    return result.filePaths;
});

ipcMain.handle('open-multiple-videos', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'Videos', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm'] }
        ]
    });
    if (result.canceled) return null;
    return result.filePaths;
});

function buildKfExpr(overlay, prop, defaultVal, targetSize = null) {
    if (!overlay.keyframes || overlay.keyframes.length === 0) {
        if (targetSize) return `${targetSize}*${defaultVal}/100`;
        return `${defaultVal}`;
    }

    const start = overlay.start || 0;
    const kfs = [...overlay.keyframes].sort((a, b) => a.timeOffset - b.timeOffset);
    
    // Fallback if no keyframes (usually handled above)
    let safeDefault = defaultVal !== undefined && defaultVal !== null ? defaultVal : 0;
    let expr = `${safeDefault}`;
    if (targetSize) expr = `${targetSize}*${safeDefault}/100`;

    // Process keyframes into nested if-expressions
    // Match preview behavior: SNAP before first KF, LERP between KFs, HOLD after last KF
    
    // Tail: after last keyframe, hold last KF value
    const lastKf = kfs[kfs.length - 1];
    let tailVal = lastKf[prop] !== undefined ? lastKf[prop] : defaultVal;
    if (targetSize) tailVal = `${targetSize}*${tailVal}/100`;
    expr = `${tailVal}`;

    // Lerp between consecutive keyframes (i > 0 only — no base-to-first interpolation)
    for (let i = kfs.length - 1; i > 0; i--) {
        const k1 = kfs[i - 1];
        const k2 = kfs[i];

        const t1 = start + k1.timeOffset;
        const t2 = start + k2.timeOffset;
        const v1 = (k1[prop] !== undefined && k1[prop] !== null) ? k1[prop] : safeDefault;
        const v2 = (k2[prop] !== undefined && k2[prop] !== null) ? k2[prop] : safeDefault;
        
        let v1_expr = `${(Number(v1) || 0).toFixed(3)}`;
        let delta_expr = `${(Number(v2 - v1) || 0).toFixed(3)}`;
        if (targetSize) {
            v1_expr = `${targetSize}*${v1}/100`;
            delta_expr = `${targetSize}*${v2 - v1}/100`;
        }

        const duration = t2 - t1;
        if (duration > 0) {
            const lerp = `(${v1_expr}+(${delta_expr})*(t-${t1.toFixed(3)})/${duration.toFixed(3)})`;
            expr = `if(between(t,${t1.toFixed(3)},${t2.toFixed(3)}),${lerp},${expr})`;
        }
    }

    // Head: before first keyframe, SNAP to first KF value (matches KeyframeEngine preview)
    const firstKf = kfs[0];
    const firstKfTime = start + firstKf.timeOffset;
    if (firstKf.timeOffset > 0) {
        let headVal = firstKf[prop] !== undefined ? firstKf[prop] : safeDefault;
        if (targetSize) headVal = `${targetSize}*${headVal}/100`;
        expr = `if(lt(t,${firstKfTime.toFixed(3)}),${headVal},${expr})`;
    }
    
    return expr;
}

ipcMain.handle('save-font-config', async (event, font) => {
    saveConfig({ lastFont: font });
});

ipcMain.handle('scan-overlays', async () => {
    const overlaysDir = getAssetsPath('overlays');
    console.log('Scanning overlays in:', overlaysDir);
    
    if (!fs.existsSync(overlaysDir)) {
        console.error('Overlays directory not found:', overlaysDir);
        return [];
    }

    try {
        const files = fs.readdirSync(overlaysDir);
        const imageFiles = files.filter(f => {
            const ext = path.extname(f).toLowerCase();
            return ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);
        });

        return imageFiles.map(filename => ({
            name: filename,
            path: path.join(overlaysDir, filename)
        }));
    } catch (e) {
        console.error('Failed to scan overlays', e);
        return [];
    }
});

ipcMain.handle('get-default-assets', async (event, subfolder) => {
    const targetDir = getAssetsPath(subfolder);
    if (!fs.existsSync(targetDir)) return [];
    
    const files = fs.readdirSync(targetDir);
    const result = [];
    for (const f of files) {
        if (!f.startsWith('.')) {
            const full = path.join(targetDir, f);
            if (fs.statSync(full).isFile()) result.push(full);
        }
    }
    return result;
});

ipcMain.handle('get-palettes-data', async (event) => {
    const palettePath = getAssetsPath('palettes/palette.typopalette');
    if (fs.existsSync(palettePath)) {
        return fs.readFileSync(palettePath, 'utf-8');
    }
    return null;
});

let fontCache = null;

ipcMain.handle('get-assets-fonts', async (event, forceRefresh = false) => {
    if (fontCache && !forceRefresh) return fontCache;

    const assetsDir = getAssetsPath();
    if (!fs.existsSync(assetsDir)) return [];
    
    const files = fs.readdirSync(assetsDir);
    const fontFiles = files.filter(f => f.endsWith('.ttf') || f.endsWith('.otf'));
    
    const { execSync } = require('child_process');
    
    const fonts = fontFiles.map(f => {
        const fullPath = path.join(assetsDir, f);
        let familyName = path.parse(f).name; // Default fallback
        
        let nameData = { full: '', family: '', style: '', postscript: '' };
        try {
            nameData.full = execSync(`fc-scan --format "%{fullname[0]}\\n" "${fullPath}"`, { encoding: 'utf-8' }).split('\n')[0].trim();
            nameData.family = execSync(`fc-scan --format "%{family[0]}\\n" "${fullPath}"`, { encoding: 'utf-8' }).split('\n')[0].trim();
            nameData.style = execSync(`fc-scan --format "%{style[0]}\\n" "${fullPath}"`, { encoding: 'utf-8' }).split('\n')[0].trim();
            nameData.postscript = execSync(`fc-scan --format "%{postscriptname[0]}\\n" "${fullPath}"`, { encoding: 'utf-8' }).split('\n')[0].trim();
            
            if (nameData.full && !nameData.full.includes('?')) {
                familyName = nameData.full;
            } else if (nameData.family) {
                familyName = nameData.family;
                if (nameData.style && nameData.style !== 'Regular') {
                    familyName += ` ${nameData.style}`;
                }
            }
        } catch (e) {
            console.warn(`Could not query font name for ${f}, using filename fallback.`, e);
        }
        
        return {
            name: familyName, 
            fileName: f,
            path: fullPath,
            metadata: nameData // Include raw bits for aliasing
        };
    });

    // Deduplicate names: If multiple files share the same "name", add a discriminator
    const nameCounts = {};
    fontCache = fonts.map(f => {
        let uniqueName = f.name;
        if (nameCounts[f.name]) {
            nameCounts[f.name]++;
            uniqueName = `${f.name} (${nameCounts[f.name]})`;
        } else {
            nameCounts[f.name] = 1;
        }
        return { ...f, name: uniqueName };
    });

    return fontCache;
});


ipcMain.handle('import-fonts', async () => {
    const assetsDir = getAssetsPath();
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });

    const result = await dialog.showOpenDialog({
        title: 'Select Fonts to Import',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Fonts', extensions: ['ttf', 'otf'] }]
    });

    if (result.canceled) return { success: false, message: 'Canceled' };

    let importedCount = 0;
    result.filePaths.forEach(srcPath => {
        const fileName = path.basename(srcPath);
        const destPath = path.join(assetsDir, fileName);
        try {
            fs.copyFileSync(srcPath, destPath);
            importedCount++;
        } catch (e) {
            console.error(`Failed to copy font ${fileName}`, e);
        }
    });

    // Invalidate cache and re-scan
    fontCache = null;
    return { success: true, count: importedCount };
});



ipcMain.handle('save-subtitles', async (event, subs) => {
    saveConfig({ subtitles: subs });
});

ipcMain.handle('save-markers', async (event, markers) => {
    saveConfig({ markers: markers });
});

ipcMain.handle('save-markers-visibility', async (event, visible) => {
    saveConfig({ markersVisible: visible });
});

ipcMain.handle('save-favorite-fonts', async (event, favorites) => {
    saveConfig({ favoriteFonts: favorites });
});

ipcMain.handle('save-project-assets', async (event, assets) => {
    saveConfig({ projectAssets: assets });
});

ipcMain.handle('save-video-assets', async (event, assets) => {
    saveConfig({ videoAssets: assets });
});

ipcMain.handle('save-audio-assets', async (event, assets) => {
    saveConfig({ audioAssets: assets });
});

ipcMain.handle('save-sfx-assets', async (event, assets) => {
    saveConfig({ sfxAssets: assets });
});

ipcMain.handle('save-audio-segments', async (event, segments) => {
    saveConfig({ audioSegments: segments });
});

ipcMain.handle('save-video-segments', async (event, segments) => {
    saveConfig({ videoSegments: segments });
});

ipcMain.handle('save-backgrounds', async (event, backgrounds) => {
    saveConfig({ backgrounds: backgrounds });
});

ipcMain.handle('save-mg-overlays', async (event, overlays) => {
    saveConfig({ mgOverlays: overlays });
});

ipcMain.handle('save-project-paths', async (event, paths) => {
    saveConfig({ projectPaths: paths });
});

ipcMain.handle('save-canvas-color', async (event, color) => {
    saveConfig({ canvasColor: color });
});

ipcMain.handle('save-aspect-ratio', async (event, ratio) => {
    saveConfig({ aspectRatio: ratio });
});

ipcMain.handle('select-output-directory', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
        title: 'Select Output Directory for Videos'
    });
    if (result.canceled) return null;
    return result.filePaths[0];
});

ipcMain.handle('save-output-directory', async (event, dirPath) => {
    saveConfig({ outputDirectory: dirPath });
});

ipcMain.handle('save-last-file', async (event, filePath) => {
    saveConfig({ lastFile: filePath });
});

ipcMain.handle('save-srt', async (event, srtContent) => {
    const outputDir = '/home/trexx/D_Drive/projects/subtitle_composer/outputvideo';
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    
    const now = new Date();
    const timestamp = now.toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
    const filePath = path.join(outputDir, `subtitles_${timestamp}.srt`);
    
    fs.writeFileSync(filePath, srtContent);
    return filePath;
});

ipcMain.handle('save-project-file', async (event, projectData) => {
    const result = await dialog.showSaveDialog({
        title: 'Save Project',
        defaultPath: 'project.json',
        filters: [{ name: 'Project JSON', extensions: ['json'] }]
    });
    
    if (result.canceled) return { success: false };
    
    try {
        fs.writeFileSync(result.filePath, JSON.stringify(projectData, null, 2));
        return { success: true, filePath: result.filePath };
    } catch (e) {
        console.error('Failed to save project file', e);
        return { success: false, error: e.message };
    }
});

ipcMain.handle('load-project-file', async () => {
    const result = await dialog.showOpenDialog({
        title: 'Open Project',
        filters: [{ name: 'Project JSON', extensions: ['json'] }],
        properties: ['openFile']
    });
    
    if (result.canceled) return null;
    
    try {
        const content = fs.readFileSync(result.filePaths[0], 'utf-8');
        return JSON.parse(content);
    } catch (e) {
        console.error('Failed to load project file', e);
        return null;
    }
});

ipcMain.handle('import-tts-json', async () => {
    const config = loadConfig();
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        defaultPath: config.lastSubDir || undefined,
        filters: [
            { name: 'Subtitle Files', extensions: ['json', 'srt', 'ass', 'ssa'] },
            { name: 'Advanced Substation Alpha', extensions: ['ass', 'ssa'] },
            { name: 'JSON Metadata', extensions: ['json'] },
            { name: 'SubRip Subtitles', extensions: ['srt'] }
        ]
    });

    if (result.canceled) return null;

    try {
        const filePath = result.filePaths[0];
        const lastDir = path.dirname(filePath);
        saveConfig({ lastSubDir: lastDir });
        const content = fs.readFileSync(filePath, 'utf-8');
        return { content, filePath };
    } catch (e) {
        console.error('Failed to read subtitle file', e);
        return null;
    }
});

ipcMain.handle('check-file-exists', async (event, filePath) => {
    return fs.existsSync(filePath);
});

ipcMain.handle('read-file-content', async (event, filePath) => {
    try {
        if (!fs.existsSync(filePath)) return null;
        return fs.readFileSync(filePath, 'utf-8');
    } catch (e) {
        console.error('Failed to read file:', filePath, e);
        return null;
    }
});

// --- ZIP Export Helper Functions ---
function crc32(buffer) {
    const table = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) {
            c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
        }
        table[i] = c;
    }
    let crc = -1;
    for (let i = 0; i < buffer.length; i++) {
        crc = (crc >>> 8) ^ table[(crc ^ buffer[i]) & 0xFF];
    }
    return (crc ^ -1) >>> 0;
}

function createZip(files) {
    const zlib = require('zlib');
    const buffers = [];
    const localHeaders = [];
    const centralDirectory = [];
    let offset = 0;

    for (const file of files) {
        const nameBuf = Buffer.from(file.name, 'utf8');
        const compressed = zlib.deflateRawSync(file.content);
        const crc = crc32(file.content);

        // Local header
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0); // signature
        lh.writeUInt16LE(20, 4); // version needed to extract
        lh.writeUInt16LE(0, 6); // general purpose bit
        lh.writeUInt16LE(8, 8); // compression method (deflate)
        lh.writeUInt16LE(0, 10); // last mod time
        lh.writeUInt16LE(0, 12); // last mod date
        lh.writeUInt32LE(crc, 14); // crc-32
        lh.writeUInt32LE(compressed.length, 18); // compressed size
        lh.writeUInt32LE(file.content.length, 22); // uncompressed size
        lh.writeUInt16LE(nameBuf.length, 26); // file name length
        lh.writeUInt16LE(0, 28); // extra field length

        localHeaders.push(lh, nameBuf, compressed);
        
        // Central directory header
        const cdh = Buffer.alloc(46);
        cdh.writeUInt32LE(0x02014b50, 0); // signature
        cdh.writeUInt16LE(20, 4); // version made by
        cdh.writeUInt16LE(20, 6); // version needed
        cdh.writeUInt16LE(0, 8); // general purpose bit
        cdh.writeUInt16LE(8, 10); // compression method (deflate)
        cdh.writeUInt16LE(0, 12); // last mod time
        cdh.writeUInt16LE(0, 14); // last mod date
        cdh.writeUInt32LE(crc, 16); // crc-32
        cdh.writeUInt32LE(compressed.length, 20); // compressed size
        cdh.writeUInt32LE(file.content.length, 24); // uncompressed size
        cdh.writeUInt16LE(nameBuf.length, 28); // file name length
        cdh.writeUInt16LE(0, 30); // extra field length
        cdh.writeUInt16LE(0, 32); // file comment length
        cdh.writeUInt16LE(0, 34); // disk number start
        cdh.writeUInt16LE(0, 36); // internal file attributes
        cdh.writeUInt32LE(0, 38); // external file attributes
        cdh.writeUInt32LE(offset, 42); // relative offset of local header

        centralDirectory.push(cdh, nameBuf);

        offset += 30 + nameBuf.length + compressed.length;
    }

    const cdBuf = Buffer.concat(centralDirectory);
    
    // End of central directory record
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); // signature
    eocd.writeUInt16LE(0, 4); // disk number
    eocd.writeUInt16LE(0, 6); // disk with central dir
    eocd.writeUInt16LE(files.length, 8); // central dir entries on disk
    eocd.writeUInt16LE(files.length, 10); // total central dir entries
    eocd.writeUInt32LE(cdBuf.length, 12); // central dir size
    eocd.writeUInt32LE(offset, 16); // offset of central dir relative to start
    eocd.writeUInt16LE(0, 20); // comment length

    return Buffer.concat([...localHeaders, cdBuf, eocd]);
}

ipcMain.handle('save-ass', async (event, assContent) => {
    const outputDir = '/home/trexx/D_Drive/projects/subtitle_composer/outputvideo';
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    
    const now = new Date();
    const timestamp = now.toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
    const filePath = path.join(outputDir, `subtitles_${timestamp}.ass`);
    
    fs.writeFileSync(filePath, assContent);
    return filePath;
});

ipcMain.handle('export-zip', async (event, data) => {
    const { subtitles, audioPath, videoPath, defaultFileName } = data;
    let actualAudioPath = audioPath;
    let isExtracted = false;
    const tempAudioPath = path.join(app.getPath('temp'), 'temp_extracted_audio.mp3');

    try {
        // 1. Locate/Extract Audio Source
        if (!actualAudioPath && videoPath) {
            console.log('[ZIP Export] Video loaded without standalone audio path. Extracting audio from video:', videoPath);
            if (!fs.existsSync(videoPath)) {
                return { success: false, error: 'Source video file does not exist.' };
            }
            
            // Extract audio stream to temporary mp3 file
            await new Promise((resolve, reject) => {
                const ffmpeg = spawn('ffmpeg', [
                    '-y',
                    '-i', videoPath,
                    '-vn',
                    '-acodec', 'libmp3lame',
                    '-q:a', '2',
                    tempAudioPath
                ]);
                ffmpeg.on('close', (code) => {
                    if (code === 0) resolve();
                    else reject(new Error(`FFmpeg exited with code ${code}`));
                });
                ffmpeg.on('error', (err) => reject(err));
            });
            
            actualAudioPath = tempAudioPath;
            isExtracted = true;
        }

        if (!actualAudioPath || !fs.existsSync(actualAudioPath)) {
            return { success: false, error: 'No audio source found or media file does not exist.' };
        }

        // 2. Prompt save destination
        const baseName = defaultFileName ? path.parse(defaultFileName).name : 'export';
        const result = await dialog.showSaveDialog({
            title: 'Export Audio + JSON ZIP',
            defaultPath: defaultFileName || 'export.zip',
            filters: [{ name: 'ZIP Archives', extensions: ['zip'] }]
        });

        if (result.canceled) {
            if (isExtracted && fs.existsSync(tempAudioPath)) fs.unlinkSync(tempAudioPath);
            return { success: false, error: 'Canceled' };
        }

        // 3. Compile ZIP buffer
        const audioBuffer = fs.readFileSync(actualAudioPath);
        const audioExt = path.extname(actualAudioPath);
        const audioInZipName = `${baseName}${audioExt}`;
        const jsonInZipName = `${baseName}.json`;

        const zipBuffer = createZip([
            { name: jsonInZipName, content: Buffer.from(JSON.stringify(subtitles, null, 2), 'utf8') },
            { name: audioInZipName, content: audioBuffer }
        ]);

        // 4. Write to disk
        fs.writeFileSync(result.filePath, zipBuffer);
        
        // Cleanup temp file
        if (isExtracted && fs.existsSync(tempAudioPath)) {
            fs.unlinkSync(tempAudioPath);
        }

        return { success: true, filePath: result.filePath };
    } catch (e) {
        console.error('[ZIP Export Error]', e);
        if (isExtracted && fs.existsSync(tempAudioPath)) {
            try { fs.unlinkSync(tempAudioPath); } catch (_) {}
        }
        return { success: false, error: e.message };
    }
});

ipcMain.handle('export-video', async (event, data) => {
    const { 
        assContent, 
        videoPath = null,
        audioPath = null,
        targetW = 1920, 
        targetH = 1080, 
        canvasColor = '#000000', 
        bgImagePath = null, 
        bgPosX = 50, 
        bgPosY = 50, 
        backgrounds = [], 
        videoSegments = [],
        overlays = [],
        audioSegments = [],
        crf = '21',
        preset = 'fast',
        outputDirectory = null
    } = data;
    
    const exportStartTime = Date.now();
    const timings = {
        validation: 0,
        prep: 0,
        render: 0
    };

    try {
        // 1. Validate all input files exist
        const validationStart = Date.now();
        const filesToCheck = [];
        if (videoPath) filesToCheck.push({ path: videoPath, label: 'Base Video' });
        if (audioPath) filesToCheck.push({ path: audioPath, label: 'Audio' });
        
        backgrounds.forEach((bg, i) => {
            if (bg.path && !bg.path.startsWith('color:')) filesToCheck.push({ path: bg.path, label: `Background Image (${i})` });
        });
        
        videoSegments.forEach((seg, i) => {
            if (seg.path) filesToCheck.push({ path: seg.path, label: `Video Segment (${i})` });
        });
        
        overlays.forEach((ov, i) => {
            if (ov.path) filesToCheck.push({ path: ov.path, label: `Overlay Asset (${i})` });
        });

        for (const file of filesToCheck) {
            if (!fs.existsSync(file.path)) {
                return { success: false, error: `Missing File: ${file.label} not found at "${file.path}". Please check if you have moved or deleted it.` };
            }
        }
        timings.validation = Date.now() - validationStart;

        const prepStart = Date.now();
        let outputDir = outputDirectory;
        if (!outputDir || !fs.existsSync(outputDir)) {
            outputDir = '/home/trexx/D_Drive/projects/subtitle_composer/outputvideo';
        }
        
        // Normalize color
        const normalizedColor = canvasColor.replace('#', '0x');
        
        // Ensure output directory exists
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }

        // Generate time-based filename
        const now = new Date();
        const timestamp = now.toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
        const outputVideoPath = path.join(outputDir, `render_${timestamp}.mp4`);
        const tempAssPath = path.join(app.getPath('userData'), 'temp_export.ass');
        
        fs.writeFileSync(tempAssPath, assContent);

        return new Promise((resolve) => {
            const filterPath = tempAssPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "'\\\\''");
            const rawAssetsDir = getAssetsPath();
            const assetsDir = rawAssetsDir.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "'\\\\''");


            let args = ['-y'];
            let filterStr = '';
            let lastOutput = '[0:v]';
            let audioInputIdx = -1; // -1 means none, 0 or 1 etc. means stream
            let currentInputIdx = 0;

            // 1. Determine Video Base
            if (videoPath) {
                // Input 0: Video
                args.push('-i', videoPath);
                filterStr += `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}[vbase];`;
                lastOutput = '[vbase]';
                currentInputIdx = 1;
                // Default audio to video if nothing better found yet
                audioInputIdx = 0;
            } else {
                // Input 0: Color Base
                const colorHex = normalizedColor.substring(0, 8);
                args.push('-f', 'lavfi', '-i', `color=c=${colorHex}:s=${targetW}x${targetH}:r=30`);
                lastOutput = '[0:v]';
                currentInputIdx = 1;
            }

            // 2. Determine Audio Source
            if (audioPath) {
                // Add explicit audio input
                audioInputIdx = currentInputIdx++;
                args.push('-i', audioPath);
            }

            // 1. Backgrounds (Images)
            if (backgrounds && backgrounds.length > 0) {
                backgrounds.forEach((bg, index) => {
                    const inputIndex = currentInputIdx++;
                    const outputName = `[vbg${index}]`;
                    const vX = bg.x ?? 50;
                    const vY = bg.y ?? 50;
                    const vScale = bg.scale ?? 1.0;
                    const vRot = bg.rotation ?? 0;

                    if (bg.path.startsWith('color:')) {
                        const hex = bg.path.split(':')[1].replace('#', '0x');
                        const aColorHex = hex.padEnd(8, 'F').substring(0, 8);
                        // Still use color generator as it's very efficient, but limit its duration
                        args.push('-f', 'lavfi', '-t', (bg.end - bg.start).toFixed(3), '-i', `color=c=${aColorHex}:s=${targetW}x${targetH}:r=30`);
                        filterStr += `[${inputIndex}:v]format=yuva420p[vbgsrc${index}];`;
                    } else {
                        // CRITICAL PERFORMANCE OPTIMIZATION: 
                        // Instead of -loop 1 (which processes every frame), we read the image ONCE (-i),
                        // apply expensive filters (scale, rotate) exactly ONCE, and then loop the RESULT.
                        args.push('-i', bg.path);
                        const rotateFilter = vRot !== 0 ? `,rotate='(${vRot})*PI/180':c=none:ow='hypot(iw,ih)':oh='hypot(iw,ih)'` : '';
                        
                        // Ultra-High-Parity Scaling: Use single-pass min() logic to achieve 'background-size: contain'
                        // using the source resolution (iw, ih) rather than pre-scaling to target.
                        // This ensures the FULL image is visible by default (no auto-crop).
                        filterStr += `[${inputIndex}:v]format=yuva420p,scale='iw*min(${targetW}.0/iw,${targetH}.0/ih)*${vScale}':-1${rotateFilter},` +
                                     `loop=loop=-1:size=1:start=0,trim=duration=${(bg.end - bg.start).toFixed(3)},setpts=PTS-STARTPTS[vbgsrc${index}];`;
                    }

                    filterStr += `${lastOutput}[vbgsrc${index}]overlay=x='(${targetW}*${vX}/100)-(w/2)':y='(${targetH}*${vY}/100)-(h/2)':enable='between(t,${bg.start},${bg.end})'${outputName};`;
                    lastOutput = outputName;
                });
            }

            // 1.5 Video Segments
            if (videoSegments && videoSegments.length > 0) {
                const sortedSegments = [...videoSegments].sort((a, b) => (b.track || 0) - (a.track || 0));
                
                sortedSegments.forEach((seg, index) => {
                    const inputIndex = currentInputIdx++;
                    const outputName = `[vseg${index}]`;
                    const vX = seg.x ?? 50;
                    const vY = seg.y ?? 50;
                    const vScale = seg.scale ?? 1.0;
                    const vRot = seg.rotation ?? 0;
                    
                    args.push('-i', seg.path);
                    
                    const rotateFilter = vRot !== 0 ? `,rotate='(${vRot})*PI/180':c=none:ow='hypot(iw,ih)':oh='hypot(iw,ih)'` : '';
                    // Apply the same high-parity 'contain' scaling logic to video segments
                    filterStr += `[${inputIndex}:v]format=yuva420p,scale='iw*min(${targetW}.0/iw,${targetH}.0/ih)*${vScale}':-1${rotateFilter},` +
                                 `setpts=PTS-STARTPTS+${seg.start}/TB[vsegsrc${index}];`;
                    
                    filterStr += `${lastOutput}[vsegsrc${index}]overlay=x='(${targetW}*${vX}/100)-(w/2)':y='(${targetH}*${vY}/100)-(h/2)':enable='between(t,${seg.start},${seg.end})'${outputName};`;
                    lastOutput = outputName;
                });
            }

            // 2. Overlays (Graphic Assets)
            if (overlays && overlays.length > 0) {
                // Sort by track descending to ensure correct Z-order layering (higher tracks on top)
                const sortedOverlays = [...overlays].sort((a,b) => (b.track || 0) - (a.track || 0));
                
                sortedOverlays.forEach((ov, index) => {
                    const inputIndex = currentInputIdx++;
                    
                    // GIF Looping support
                    if (ov.path.toLowerCase().endsWith('.gif')) {
                        args.push('-ignore_loop', '0', '-i', ov.path);
                    } else {
                        args.push('-i', ov.path);
                    }
                    
                    const ovScaled = `[ovs${index}]`;
                    const ovName = `[ov${index}]`;

                    const xExpr = buildKfExpr(ov, 'x', ov.x || 0, 'W') + '-w/2';
                    const yExpr = buildKfExpr(ov, 'y', ov.y || 0, 'H') + '-h/2';
                    const scaleExpr = buildKfExpr(ov, 'scale', ov.scale || 100);
                    const rotationExpr = buildKfExpr(ov, 'rotation', ov.rotation || 0);

                    // 1. Format, Rotate, and Scale Filter Chain
                    // We must convert rotation degrees to radians for FFmpeg
                    // Adopt the proven pattern from the reference project
                    // format=yuva420p (alpha support) -> rotate -> scale
                    let rotAndScale = `scale='(${scaleExpr})/100*iw':-1:eval=frame`;
                    
                    const hasRotationAnims = ov.keyframes && ov.keyframes.some(kf => kf.rotation !== undefined && kf.rotation !== null);
                    if ((ov.rotation && ov.rotation !== 0) || hasRotationAnims) {
                        const rotRadExpr = `(${rotationExpr})*PI/180`;
                        rotAndScale = `rotate='${rotRadExpr}':c=none:ow='hypot(iw,ih)':oh='hypot(iw,ih)',${rotAndScale}`;
                    }
                    
                    // Optimization: If NOT animated for scale or rotation, loop the processed frame.
                    // This avoids per-frame scale/rotate work. Position (x/y) anims are still handled by overlay filter.
                    const hasScaleAnims = ov.keyframes && ov.keyframes.some(kf => kf.scale !== undefined && kf.scale !== null);
                    if (!hasRotationAnims && !hasScaleAnims && !ov.path.toLowerCase().endsWith('.gif')) {
                        rotAndScale += `,loop=loop=-1:size=1:start=0,trim=duration=${(ov.end - ov.start).toFixed(3)},setpts=PTS-STARTPTS`;
                    }
                    
                    filterStr += `[${inputIndex}:v]format=yuva420p,${rotAndScale}${ovScaled};`;
                    
                    // 2. Overlay with dynamic X/Y and enable duration
                    filterStr += `${lastOutput}${ovScaled}overlay=x='${xExpr}':y='${yExpr}':enable='between(t,${ov.start},${ov.end})'${ovName};`;
                    
                    lastOutput = ovName;
                });
            }

            // 2.5 Audio Segments (SFX)
            let audioLabels = [];
            if (audioInputIdx !== -1) {
                audioLabels.push(`[${audioInputIdx}:a]`);
            }

            if (audioSegments && audioSegments.length > 0) {
                audioSegments.forEach((seg, index) => {
                    const inputIdx = currentInputIdx++;
                    args.push('-i', seg.path);
                    
                    const delayMs = Math.round(seg.start * 1000);
                    const vol = seg.volume || 1.0;
                    filterStr += `[${inputIdx}:a]volume=${vol},adelay=${delayMs}|${delayMs}[aud${index}];`;
                    audioLabels.push(`[aud${index}]`);
                });
            }

            let finalAudioOutput = '';
            if (audioLabels.length > 1) {
                const mixInputs = audioLabels.length;
                filterStr += `${audioLabels.join('')}amix=inputs=${mixInputs}:duration=longest[outa];`;
                finalAudioOutput = '[outa]';
            } else if (audioLabels.length === 1) {
                filterStr += `${audioLabels[0]}anull[outa];`;
                finalAudioOutput = '[outa]';
            }

            // 3. Final Step: Subtitles
            filterStr += `${lastOutput}subtitles='${filterPath}':fontsdir='${assetsDir}':original_size=${targetW}x${targetH}[outv]`;

            args.push('-filter_complex', filterStr);
            args.push('-map', '[outv]');
            
            if (finalAudioOutput) {
                args.push('-map', finalAudioOutput);
            } else if (audioInputIdx !== -1) {
                args.push('-map', `${audioInputIdx}:a`);
            }
            
            if (!videoPath && audioPath) {
                args.push('-shortest');
            }
            
            args.push('-c:v', 'libx264', '-crf', crf, '-preset', preset, '-c:a', 'aac', '-b:a', '192k', outputVideoPath);

            console.log('FFmpeg Args:', args.join(' '));
            timings.prep = Date.now() - prepStart;

            const renderStart = Date.now();
            const ffmpeg = spawn('ffmpeg', args);
            let fullStderr = '';

            ffmpeg.stderr.on('data', (data) => {
                const line = data.toString();
                fullStderr += line;
                const timeStr = line.match(/time=\s*(\d{2}:\d{2}:\d{2}.\d{2})/);
                if (timeStr && event.sender) {
                    event.sender.send('render-progress', timeStr[1]);
                }
            });
            
            ffmpeg.on('error', (err) => {
                console.error('FFmpeg Process Error:', err);
                resolve({ success: false, error: err.message });
            });

            ffmpeg.on('close', (code) => {
                if (fs.existsSync(tempAssPath)) fs.unlinkSync(tempAssPath);
                if (code === 0) {
                    const endTime = Date.now();
                    timings.render = endTime - renderStart;
                    const processingTime = (endTime - exportStartTime) / 1000;
                    let fileSize = 0;
                    try {
                        const stats = fs.statSync(outputVideoPath);
                        fileSize = stats.size;
                    } catch (e) {
                        console.error('Error getting file size:', e);
                    }
                    resolve({ 
                        success: true, 
                        path: outputVideoPath, 
                        processingTime, 
                        fileSize,
                        crf,
                        preset,
                        timings
                    });
                } else {
                    console.error('FFmpeg Stderr:', fullStderr);
                    resolve({ success: false, error: `FFmpeg failed (code ${code}). See console for details.` });
                }
            });
        });
    } catch (e) {
        if (fs.existsSync(tempAssPath)) fs.unlinkSync(tempAssPath);
        console.error('Export Handler Error:', e);
        return { success: false, error: e.message };
    }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
ipcMain.handle('open-file-in-system', async (event, filePath) => {
    if (!filePath) return;
    try {
        await shell.openPath(filePath);
    } catch (e) {
        console.error('Failed to open file:', e);
    }
});

ipcMain.handle('restore-menu-bar', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) {
        win.setMenuBarVisibility(true);
        win.setFullScreen(false);
    }
});
