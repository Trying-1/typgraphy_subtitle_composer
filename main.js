const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Helper to save/load config
function saveConfig(data) {
    try {
        const userDataPath = app.getPath('userData');
        const configPath = path.join(userDataPath, 'config.json');
        const currentConfig = loadConfig();
        const newConfig = { ...currentConfig, ...data };
        fs.writeFileSync(configPath, JSON.stringify(newConfig));
    } catch (e) {
        console.error('Failed to save config', e);
    }
}

function loadConfig() {
    try {
        const userDataPath = app.getPath('userData');
        const configPath = path.join(userDataPath, 'config.json');
        if (fs.existsSync(configPath)) {
            return JSON.parse(fs.readFileSync(configPath));
        }
    } catch (e) {
        console.error('Failed to load config', e);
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

ipcMain.handle('open-bg-image', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [
            { name: 'Images', extensions: ['jpg', 'png', 'jpeg', 'webp'] }
        ]
    });
    if (result.canceled) return null;
    return result.filePaths[0];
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

ipcMain.handle('export-video', async (event, assContent, mediaPath, targetW = 1920, targetH = 1080, canvasColor = '#000000', bgImagePath = null, bgPosX = 50, bgPosY = 50, backgrounds = []) => {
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
            
            if (isAudio) {
                // Input 0: Color Base
                const colorHex = normalizedColor.substring(0, 8);
                args.push('-f', 'lavfi', '-i', `color=c=${colorHex}:s=${targetW}x${targetH}:r=30`);
                // Input 1: Audio
                args.push('-i', mediaPath);

                let filterStr = '';
                let lastOutput = '[0:v]';

                if (backgrounds && backgrounds.length > 0) {
                    backgrounds.forEach((bg, index) => {
                        const inputIndex = index + 2; // Color=0, Audio=1, BGs start at 2
                        
                        let px = bg.x / 100;
                        let py = bg.y / 100;
                        const outputName = `[vbg${index}]`;

                        if (bg.path.startsWith('color:')) {
                            const hex = bg.path.split(':')[1].replace('#', '0x');
                            const aColorHex = hex.padEnd(8, 'F').substring(0, 8); // Ensure alpha channel
                            args.push('-f', 'lavfi', '-i', `color=c=${aColorHex}:s=${targetW}x${targetH}:r=30`);
                            // Colors don't need scaling or tracking crop, just pass-through
                            filterStr += `[${inputIndex}:v]format=yuv420p[scaled${index}];`;
                        } else {
                            args.push('-loop', '1', '-i', bg.path);
                            // Scale, crop to fit target ratio, then overlay based on time
                            filterStr += `[${inputIndex}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}:(in_w-${targetW})*${px}:(in_h-${targetH})*${py}[scaled${index}];`;
                        }

                        filterStr += `${lastOutput}[scaled${index}]overlay=enable='between(t,${bg.start},${bg.end})'${outputName};`;
                        
                        lastOutput = outputName;
                    });
                } else if (bgImagePath && fs.existsSync(bgImagePath)) {
                    // Legacy Single BG
                    const px = parseFloat(bgPosX) / 100;
                    const py = parseFloat(bgPosY) / 100;
                    args.push('-loop', '1', '-i', bgImagePath);
                    filterStr += `[2:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}:(in_w-${targetW})*${px}:(in_h-${targetH})*${py}[scaled];`;
                    filterStr += `[0:v][scaled]overlay[vbg];`;
                    lastOutput = '[vbg]';
                }

                // Final Step: Subtitles - explicitly set original_size to avoid resolution drift
                filterStr += `${lastOutput}subtitles='${filterPath}':fontsdir='${assetsDir}':original_size=${targetW}x${targetH}[outv]`;

                args.push('-filter_complex', filterStr);
                args.push('-map', '[outv]', '-map', '1:a');
                args.push('-shortest', '-c:v', 'libx264', '-crf', '21', '-preset', 'fast', '-c:a', 'aac', '-b:a', '192k', outputVideoPath);
            } else {
                // Video to Video: Scale and Crop to match social media aspect ratios
                const filter = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},subtitles='${filterPath}':fontsdir='${assetsDir}':original_size=${targetW}x${targetH}`;
                args = [
                    '-y',
                    '-i', mediaPath,
                    '-vf', filter,
                    '-c:v', 'libx264', '-crf', '18', '-preset', 'medium',
                    '-c:a', 'copy',
                    outputVideoPath
                ];
            }

            const ffmpeg = spawn('ffmpeg', args);

            ffmpeg.stderr.on('data', (data) => {
                const line = data.toString();
                const timeStr = line.match(/time=\s*(\d{2}:\d{2}:\d{2}.\d{2})/);
                if (timeStr && event.sender) {
                    event.sender.send('render-progress', timeStr[1]);
                }
            });
            
            ffmpeg.on('error', (err) => {
                resolve({ success: false, error: err.message });
            });

            ffmpeg.on('close', (code) => {
                if (fs.existsSync(tempAssPath)) fs.unlinkSync(tempAssPath);
                if (code === 0) {
                    resolve({ success: true, path: outputVideoPath });
                } else {
                    resolve({ success: false, error: `FFmpeg exited with code ${code}` });
                }
            });
        });
    } catch (e) {
        if (fs.existsSync(tempAssPath)) fs.unlinkSync(tempAssPath);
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