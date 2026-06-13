// --- Subtitle and Companion Audio Import Management ---

async function importSubtitleFile(shouldReplace = false) {
    if (typeof ipcRenderer === 'undefined') return;
    const response = await ipcRenderer.invoke('import-tts-json'); 
    if (!response) return;

    const { content, filePath } = response;
    let newSubtitles = [];

    if (filePath.toLowerCase().endsWith('.json')) {
        try {
            const data = JSON.parse(content);
            if (Array.isArray(data)) {
                data.forEach(item => {
                    if (item.text && item.start !== undefined) {
                        let start = parseFloat(item.start);
                        let end = item.end !== undefined ? parseFloat(item.end) : 
                                  item.duration !== undefined ? start + parseFloat(item.duration) : 
                                  start + 2;
                        newSubtitles.push({ 
                            id: Date.now() + Math.random(), 
                            start, end, 
                            text: item.text,
                            color: '#000000ff',
                            shadowColor: '#00000000',
                            align: 'center',
                            entranceEffect: 'glitch',
                            x: 50,
                            y: 50
                        });
                    }
                });
            }
        } catch (e) {
            alert('Failed to parse JSON: ' + e.message);
            return;
        }
    } else if (filePath.toLowerCase().endsWith('.srt')) {
        if (window.SubtitleParser) {
            newSubtitles = window.SubtitleParser.parseSrt(content);
        }
    } else if (filePath.toLowerCase().endsWith('.ass') || filePath.toLowerCase().endsWith('.ssa')) {
        if (window.SubtitleParser) {
            const importOverwriteToggle = document.getElementById('import-overwrite-toggle');
            const overwrite = importOverwriteToggle ? importOverwriteToggle.checked : true;
            const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
            const ratio = aspectRatioSelector ? aspectRatioSelector.value : '16/9';
            newSubtitles = window.SubtitleParser.parseAss(content, overwrite, ratio);
        }
    }

    if (newSubtitles.length > 0) {
        if (shouldReplace) {
            if (typeof pushToHistory === 'function') pushToHistory();
            subtitles = [];
        }
        subtitles = [...subtitles, ...newSubtitles.map(s => ({ 
            ...s, 
            track: s.track ?? 0,
            originalStart: s.originalStart !== undefined ? s.originalStart : s.start,
            originalEnd: s.originalEnd !== undefined ? s.originalEnd : s.end,
            originalTrack: s.originalTrack !== undefined ? s.originalTrack : (s.track ?? 0)
        }))];
        subtitles.sort((a, b) => a.start - b.start);
        currentSubPath = filePath;
        
        if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack();
        if (typeof updateProjectFilesUI === 'function') updateProjectFilesUI();
        ipcRenderer.invoke('save-subtitles', subtitles);

        // Auto-Import Audio logic
        const autoImportToggle = document.getElementById('auto-import-sub-toggle');
        if (autoImportToggle && autoImportToggle.checked) {
            tryAutoImportAudio(filePath);
        }

        alert(`Successfully imported ${newSubtitles.length} subtitles.`);
    } else {
        alert('No valid subtitles found in the file.');
    }
}

async function tryAutoImportAudio(jsonPath) {
    try {
        console.log('[DEBUG] tryAutoImportAudio Logic Start:', jsonPath);
        
        const normPath = jsonPath.replace(/\\/g, '/');
        const lastSlash = normPath.lastIndexOf('/');
        if (lastSlash === -1) return;

        const dirPath = normPath.substring(0, lastSlash);
        const fileNameWithExt = normPath.substring(lastSlash + 1);
        
        const parentSlash = dirPath.lastIndexOf('/');
        const folderName = dirPath.substring(parentSlash + 1).toLowerCase();
        const baseDir = dirPath.substring(0, parentSlash);

        if (folderName !== 'json') {
            console.log(`[DEBUG] Skipped: Parent folder is "${folderName}", expected "json"`);
            return;
        }

        let fileName = fileNameWithExt.split('.').slice(0, -1).join('.');
        if (fileName.toLowerCase().endsWith('_words')) {
            fileName = fileName.substring(0, fileName.length - 6);
        }

        const audioExtensions = ['mp3', 'wav', 'm4a', 'aac'];
        const folderAlts = ['audio', 'Audio', 'AUDIO'];
        let foundAudio = null;

        folderLoop:
        for (const f of folderAlts) {
            for (const ext of audioExtensions) {
                const audioPath = `${baseDir}/${f}/${fileName}.${ext}`;
                if (typeof ipcRenderer !== 'undefined' && await ipcRenderer.invoke('check-file-exists', audioPath)) {
                    foundAudio = audioPath;
                    break folderLoop;
                }
            }
        }

        if (foundAudio) {
            if (typeof currentAudioPath !== 'undefined' && foundAudio === currentAudioPath) {
                console.log('[DEBUG] Auto-import audio skipped: This Audio is already active.');
                return;
            }

            console.log('[DEBUG] Found companion audio:', foundAudio);
            if (typeof loadMedia === 'function') loadMedia(foundAudio, false); 
            if (typeof showToast === 'function') showToast(`⚡ Auto-Linked: Project Audio found`);
        } else {
            console.log('[DEBUG] No companion audio found in sibling /audio/ folder.');
        }
    } catch (e) {
        console.error('[DEBUG] Auto-import (Audio) failed:', e);
    }
}
