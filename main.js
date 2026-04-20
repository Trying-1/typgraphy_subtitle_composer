const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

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
            
            // Logging for mgOverlays debugging
            if (data.mgOverlays) {
                console.log(`[Persistence] Saving ${data.mgOverlays.length} overlays to mgOverlays key`);
            }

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
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [
            { name: 'Media Files', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'mp4', 'mov', 'avi', 'mkv', 'webm'] }
        ]
    });
    if (result.canceled) return null;
    const filePath = result.filePaths[0];
    saveConfig({ lastFile: filePath });
    return filePath;
});

ipcMain.handle('open-bg-image', async (event, allowMulti = false) => {
    const result = await dialog.showOpenDialog({
        properties: allowMulti ? ['openFile', 'multiSelections'] : ['openFile'],
        filters: [
            { name: 'Images', extensions: ['jpg', 'png', 'jpeg', 'webp'] }
        ]
    });
    if (result.canceled) return null;
    return allowMulti ? result.filePaths : result.filePaths[0];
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

ipcMain.handle('save-font-config', async (event, font) => {
    saveConfig({ lastFont: font });
});

ipcMain.handle('scan-overlays', async () => {
    // Try absolute path first to be safe, fallback to __dirname
    const baseDir = '/home/trexx/D_Drive/projects/subtitle_composer';
    const overlaysDir = path.join(baseDir, 'assets', 'overlays');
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

let fontCache = null;

ipcMain.handle('get-assets-fonts', async (event, forceRefresh = false) => {
    if (fontCache && !forceRefresh) return fontCache;

    const assetsDir = path.join(__dirname, 'assets');
    if (!fs.existsSync(assetsDir)) return [];
    
    const files = fs.readdirSync(assetsDir);
    const fontFiles = files.filter(f => f.endsWith('.ttf') || f.endsWith('.otf'));
    
    const { execSync } = require('child_process');
    
    const fonts = fontFiles.map(f => {
        const fullPath = path.join(assetsDir, f);
        let familyName = path.parse(f).name; // Default fallback
        
        try {
            // Use fc-query to extract the FULL font name (Family + Style)
            // This is slow, so we cache it!
            const output = execSync(`fc-query -f "%{fullname}" "${fullPath}"`, { encoding: 'utf-8' });
            if (output && output.trim()) {
                familyName = output.split(',')[0].trim();
            }
        } catch (e) {
            console.warn(`Could not query font name for ${f}, using filename fallback.`, e);
        }
        
        return {
            name: familyName, 
            fileName: f,
            path: fullPath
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
    const assetsDir = path.join(__dirname, 'assets');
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

ipcMain.handle('save-backgrounds', async (event, backgrounds) => {
    saveConfig({ backgrounds: backgrounds });
});

ipcMain.handle('save-mg-overlays', async (event, overlays) => {
    saveConfig({ mgOverlays: overlays });
});

ipcMain.handle('save-project-paths', async (event, paths) => {
    saveConfig({ projectPaths: paths });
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

ipcMain.handle('import-tts-json', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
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
        const content = fs.readFileSync(filePath, 'utf-8');
        return { content, filePath };
    } catch (e) {
        console.error('Failed to read subtitle file', e);
        return null;
    }
});

ipcMain.handle('save-ass', async (event, assContent) => {
    const outputDir = '/home/trexx/D_Drive/projects/subtitle_composer/outputvideo';
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    
    const now = new Date();
    const timestamp = now.toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
    const filePath = path.join(outputDir, `subtitles_${timestamp}.ass`);
    
    fs.writeFileSync(filePath, assContent);
    return filePath;
});

ipcMain.handle('export-video', async (event, { assContent, mediaPath, targetW = 1920, targetH = 1080, canvasColor = '#000000', bgImagePath = null, bgPosX = 50, bgPosY = 50, backgrounds = [], overlays = [] }) => {
    const outputDir = '/home/trexx/D_Drive/projects/subtitle_composer/outputvideo';
    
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
    
    try {
        fs.writeFileSync(tempAssPath, assContent);

        return new Promise((resolve) => {
            const ext = path.extname(mediaPath).toLowerCase();
            const isAudio = ['.mp3', '.wav', '.flac', '.m4a'].includes(ext);
            
            const filterPath = tempAssPath.replace(/\\/g, '/').replace(/:/g, '\\:');
            const assetsDir = path.join(__dirname, 'assets').replace(/\\/g, '/').replace(/:/g, '\\:');

            let args = ['-y'];
            let filterStr = '';
            let lastOutput = '[0:v]';
            let audioInputIdx = 1;
            let currentInputIdx = 0;

            if (isAudio) {
                // Input 0: Color Base
                const colorHex = normalizedColor.substring(0, 8);
                args.push('-f', 'lavfi', '-i', `color=c=${colorHex}:s=${targetW}x${targetH}:r=30`);
                // Input 1: Audio
                args.push('-i', mediaPath);
                
                audioInputIdx = 1;
                currentInputIdx = 2; // Next inputs (BGs, Overlays) start here
            } else {
                // Input 0: Video
                args.push('-i', mediaPath);
                
                // Initial Scale/Crop of the video to match target orientation
                filterStr += `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}[vbase];`;
                lastOutput = '[vbase]';
                
                audioInputIdx = 0;
                currentInputIdx = 1; // Next inputs start here
            }

            // 1. Backgrounds
            if (backgrounds && backgrounds.length > 0) {
                backgrounds.forEach((bg, index) => {
                    const inputIndex = currentInputIdx++;
                    let px = bg.x / 100;
                    let py = bg.y / 100;
                    const outputName = `[vbg${index}]`;

                    if (bg.path.startsWith('color:')) {
                        const hex = bg.path.split(':')[1].replace('#', '0x');
                        const aColorHex = hex.padEnd(8, 'F').substring(0, 8);
                        args.push('-f', 'lavfi', '-i', `color=c=${aColorHex}:s=${targetW}x${targetH}:r=30`);
                        filterStr += `[${inputIndex}:v]format=yuv420p[scaledbg${index}];`;
                    } else {
                        args.push('-loop', '1', '-i', bg.path);
                        filterStr += `[${inputIndex}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}:(in_w-${targetW})*${px}:(in_h-${targetH})*${py}[scaledbg${index}];`;
                    }

                    filterStr += `${lastOutput}[scaledbg${index}]overlay=enable='between(t,${bg.start},${bg.end})'${outputName};`;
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
                    
                    const ovName = `[vov${index}]`;
                    const ovScaled = `[ovs${index}]`;
                    const ovScaleVal = ov.scale / 100;

                    // Scale overlay relative to its own size
                    filterStr += `[${inputIndex}:v]scale=iw*${ovScaleVal}:-1${ovScaled};`;
                    
                    // Overlay with user positioning and temporal duration
                    filterStr += `${lastOutput}${ovScaled}overlay=x=${targetW}*${ov.x}/100-w/2:y=${targetH}*${ov.y}/100-h/2:enable='between(t,${ov.start},${ov.end})'${ovName};`;
                    
                    lastOutput = ovName;
                });
            }

            // 3. Final Step: Subtitles
            filterStr += `${lastOutput}subtitles='${filterPath}':fontsdir='${assetsDir}':original_size=${targetW}x${targetH}[outv]`;

            args.push('-filter_complex', filterStr);
            args.push('-map', '[outv]', '-map', `${audioInputIdx}:a`);
            
            if (isAudio) {
                args.push('-shortest');
            }
            
            args.push('-c:v', 'libx264', '-crf', '21', '-preset', 'fast', '-c:a', 'aac', '-b:a', '192k', outputVideoPath);

            console.log('FFmpeg Args:', args.join(' '));
            console.log('Filter Graph:', filterStr);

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
                    resolve({ success: true, path: outputVideoPath });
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