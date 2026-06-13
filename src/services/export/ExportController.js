window.ExportController = {
    init: function() {
        const exportSrtBtn = document.getElementById('export-srt-btn');
        const exportAssBtn = document.getElementById('export-ass-btn');
        const exportZipBtn = document.getElementById('export-zip-btn');
        const exportVideoBtn = document.getElementById('export-video-btn');
        const closeRenderModalBtn = document.getElementById('close-render-modal-btn');
        const renderModal = document.getElementById('render-modal');
        const renderStatus = document.getElementById('render-status');
        const renderProgressBar = document.getElementById('render-progress-bar');
        const renderDetail = document.getElementById('render-detail');
        const renderTimeStat = document.getElementById('render-time-stat');
        const aspectRatioSelector = document.getElementById('aspect-ratio-selector');
        
        this.bindIPCListeners(renderProgressBar, renderPercentage, renderTimeStat, renderStatus, renderDetail);

        if (exportSrtBtn) {
            exportSrtBtn.addEventListener('click', async () => {
                if (typeof subtitles === 'undefined' || subtitles.length === 0) return;
                
                let srtContent = '';
                subtitles.forEach((sub, index) => {
                    srtContent += `${index + 1}\n`;
                    srtContent += `${window.ExportManager.formatSrtTime(sub.start)} --> ${window.ExportManager.formatSrtTime(sub.end)}\n`;
                    srtContent += `${sub.text}\n\n`;
                });

                const resultPath = await ipcRenderer.invoke('save-srt', srtContent);
                if (resultPath) {
                    const parts = resultPath.split(/[\\/]/);
                    const filename = parts.pop();
                    const folder = parts.pop() || '';
                    if (typeof showToast === 'function') showToast(`SRT saved: <b>${filename}</b> in /${folder}/`);
                } else {
                    if (typeof showToast === 'function') showToast('SRT Export Failed', 'error');
                }
            });
        }

        if (exportAssBtn) {
            exportAssBtn.addEventListener('click', async () => {
                if (typeof subtitles === 'undefined' || subtitles.length === 0) return;
                
                const assContent = window.ExportManager.generateAssContent({ 
                    subtitles, 
                    projectDefaultFont: typeof projectDefaultFont !== 'undefined' ? projectDefaultFont : 'Arial', 
                    aspectRatio: aspectRatioSelector ? aspectRatioSelector.value : '16/9', 
                    getPeakAt: typeof getPeakAt === 'function' ? getPeakAt : undefined, 
                    getProjectDuration: typeof getProjectDuration === 'function' ? getProjectDuration : undefined, 
                    AnimationEngine: window.AnimationEngine, 
                    AudioVisualizer: window.AudioVisualizer 
                });
                const resultPath = await ipcRenderer.invoke('save-ass', assContent);
                if (resultPath) {
                    const parts = resultPath.split(/[\\/]/);
                    const filename = parts.pop();
                    const folder = parts.pop() || '';
                    if (typeof showToast === 'function') showToast(`ASS saved: <b>${filename}</b> in /${folder}/`);
                } else {
                    if (typeof showToast === 'function') showToast('ASS Export Failed', 'error');
                }
            });
        }

        if (exportZipBtn) {
            exportZipBtn.addEventListener('click', async () => {
                if (typeof subtitles === 'undefined' || subtitles.length === 0) {
                    if (typeof showToast === 'function') showToast('No subtitles to export', 'error');
                    return;
                }

                const cleanSubs = subtitles.map(sub => ({
                    start: parseFloat(sub.start.toFixed(3)),
                    end: parseFloat(sub.end.toFixed(3)),
                    text: sub.text,
                    track: sub.track || 0
                }));

                let defaultFileName = 'export.zip';
                if (typeof currentAudioPath !== 'undefined' && currentAudioPath) {
                    const baseName = currentAudioPath.split(/[\\/]/).pop().split('.')[0];
                    defaultFileName = `${baseName}_export.zip`;
                } else if (typeof currentVideoPath !== 'undefined' && currentVideoPath) {
                    const baseName = currentVideoPath.split(/[\\/]/).pop().split('.')[0];
                    defaultFileName = `${baseName}_export.zip`;
                }

                if (typeof showToast === 'function') showToast('Packaging ZIP...', 'info');

                const result = await ipcRenderer.invoke('export-zip', {
                    subtitles: cleanSubs,
                    audioPath: typeof currentAudioPath !== 'undefined' ? currentAudioPath : null,
                    videoPath: typeof currentVideoPath !== 'undefined' ? currentVideoPath : null,
                    defaultFileName
                });

                if (result.success) {
                    const zipFileBase = result.filePath.split(/[\\/]/).pop();
                    if (typeof showToast === 'function') showToast(`ZIP exported: <b>${zipFileBase}</b>`, 'success');
                } else {
                    if (result.error !== 'Canceled') {
                        if (typeof showToast === 'function') showToast(`ZIP Export Failed: ${result.error}`, 'error');
                    }
                }
            });
        }

        if (exportVideoBtn) {
            exportVideoBtn.addEventListener('click', async () => {
                const bakingStart = Date.now();
                const assContent = window.ExportManager.generateAssContent({ 
                    subtitles, 
                    projectDefaultFont: typeof projectDefaultFont !== 'undefined' ? projectDefaultFont : 'Arial', 
                    aspectRatio: aspectRatioSelector ? aspectRatioSelector.value : '16/9', 
                    skipBaking: false, 
                    getPeakAt: typeof getPeakAt === 'function' ? getPeakAt : undefined, 
                    getProjectDuration: typeof getProjectDuration === 'function' ? getProjectDuration : undefined, 
                    AnimationEngine: window.AnimationEngine, 
                    AudioVisualizer: window.AudioVisualizer 
                });
                const assGenerationTime = Date.now() - bakingStart;

                const ratioVal = aspectRatioSelector ? aspectRatioSelector.value : '16/9';
                let targetW = 1920, targetH = 1080;
                if (ratioVal === '9/16') { targetW = 1080; targetH = 1920; }
                else if (ratioVal === '1/1') { targetW = 1080; targetH = 1080; }
                else if (ratioVal === '4/5') { targetW = 1080; targetH = 1350; }

                const crfEl = document.getElementById('export-crf');
                const presetEl = document.getElementById('export-preset');
                const crf = crfEl ? crfEl.value : '21';
                const preset = presetEl ? presetEl.value : 'fast';
                
                const liveCrf = document.getElementById('live-crf');
                const livePreset = document.getElementById('live-preset');
                const liveRenderPanel = document.getElementById('live-render-panel');
                const postRenderStats = document.getElementById('post-render-stats');

                if (liveCrf) liveCrf.textContent = crf;
                if (livePreset) livePreset.textContent = preset;
                if (liveRenderPanel) liveRenderPanel.classList.remove('hidden');
                if (postRenderStats) postRenderStats.classList.add('hidden');
                
                if (typeof startRenderStopwatch === 'function') startRenderStopwatch();
                
                exportVideoBtn.disabled = true;
                exportVideoBtn.textContent = 'Rendering...';
                
                if (renderModal) renderModal.classList.remove('hidden');
                if (renderStatus) renderStatus.textContent = 'Preparing Render...';
                if (renderProgressBar) renderProgressBar.style.width = '0%';
                if (renderPercentage) renderPercentage.textContent = '0%';
                if (renderDetail) renderDetail.textContent = 'Initializing typography filters and FFmpeg pipeline...';
                if (closeRenderModalBtn) closeRenderModalBtn.classList.add('hidden');

                try {
                    const result = await ipcRenderer.invoke('export-video', { 
                        assContent, 
                        videoPath: typeof currentVideoPath !== 'undefined' ? currentVideoPath : null,
                        audioPath: typeof currentAudioPath !== 'undefined' ? currentAudioPath : null,
                        targetW, targetH,
                        canvasColor: typeof globalCanvasColor !== 'undefined' ? globalCanvasColor : '#000000',
                        backgrounds: typeof backgrounds !== 'undefined' ? backgrounds : [],
                        videoSegments: typeof videoSegments !== 'undefined' ? videoSegments : [],
                        overlays: window.OverlayManager ? window.OverlayManager.overlays : [],
                        audioSegments: window.AudioTimelineManager ? window.AudioTimelineManager.segments : [],
                        crf,
                        preset,
                        outputDirectory: typeof currentOutputDirectory !== 'undefined' ? currentOutputDirectory : null
                    });
                    
                    if (result.success) {
                        if (typeof lastRenderedVideoPath !== 'undefined') {
                            window.lastRenderedVideoPath = result.path;
                        }
                        if (renderStatus) renderStatus.textContent = 'Project Saved!';
                        if (renderProgressBar) renderProgressBar.style.width = '100%';
                        if (renderPercentage) renderPercentage.textContent = '100%';
                        
                        const t = result.timings || {};
                        const breakdownHtml = `
                            <div style="font-family: monospace; font-size: 9px; margin-top: 15px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 10px; color: #777;">
                                <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                                    <span>ASS BAKING (FE)</span>
                                    <span style="color: #bbb">${assGenerationTime}ms</span>
                                </div>
                                <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                                    <span>VALIDATION</span>
                                    <span style="color: #bbb">${t.validation || 0}ms</span>
                                </div>
                                <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                                    <span>COMPOSITION</span>
                                    <span style="color: #bbb">${t.prep || 0}ms</span>
                                </div>
                                <div style="display:flex; justify-content: space-between; margin-bottom: 2px;">
                                    <span>ENCODING (FF)</span>
                                    <span style="color: #4ade80; font-weight: bold;">${((t.render || 0) / 1000).toFixed(1)}s</span>
                                </div>
                            </div>
                        `;
                        const perfContainer = document.getElementById('perf-breakdown');
                        if (perfContainer) perfContainer.innerHTML = breakdownHtml;

                        if (renderDetail) {
                            renderDetail.innerHTML = `Encoding complete. Check details below.`;
                            renderDetail.style.color = '#888';
                        }
                        
                        if (postRenderStats) {
                            document.getElementById('stat-time').textContent = `${(result.processingTime || 0).toFixed(1)}s`;
                            document.getElementById('stat-size').textContent = window.FormatUtils ? window.FormatUtils.formatFileSize(result.fileSize) : `${result.fileSize} bytes`;
                            document.getElementById('stat-crf').textContent = result.crf || 'N/A';
                            document.getElementById('stat-preset').textContent = result.preset || 'N/A';
                            
                            const statLoc = document.getElementById('stat-location');
                            if (statLoc) statLoc.textContent = result.path;

                            if (liveRenderPanel) liveRenderPanel.classList.add('hidden');
                            postRenderStats.classList.remove('hidden');
                        }
                        
                        const successLayout = document.getElementById('render-success-layout');
                        const previewVideo = document.getElementById('render-preview-video');
                        const playBtn = document.getElementById('preview-play-btn');
                        
                        if (successLayout && previewVideo) {
                            previewVideo.src = `file://${result.path}`;
                            successLayout.classList.remove('hidden');
                            
                            const miniPlayBtn = document.getElementById('preview-mini-play-btn');
                            const muteBtn = document.getElementById('preview-mute-btn');
                            const seekBar = document.getElementById('preview-seek-bar');
                            const seekProgress = document.getElementById('preview-seek-progress');

                            const togglePlay = () => {
                                if (previewVideo.paused) {
                                    previewVideo.play();
                                    if (playBtn) playBtn.style.display = 'none';
                                    if (miniPlayBtn) miniPlayBtn.textContent = '⏸';
                                } else {
                                    previewVideo.pause();
                                    if (playBtn) playBtn.style.display = 'flex';
                                    if (miniPlayBtn) miniPlayBtn.textContent = '▶';
                                }
                            };

                            if (playBtn) playBtn.onclick = togglePlay;
                            if (miniPlayBtn) miniPlayBtn.onclick = togglePlay;
                            previewVideo.onclick = togglePlay;

                            if (muteBtn) {
                                muteBtn.onclick = () => {
                                    previewVideo.muted = !previewVideo.muted;
                                    muteBtn.textContent = previewVideo.muted ? '🔇' : '🔊';
                                };
                            }

                            const fsBtn = document.getElementById('preview-fs-btn');
                            if (fsBtn) {
                                fsBtn.onclick = () => {
                                    if (previewVideo.requestFullscreen) previewVideo.requestFullscreen();
                                    else if (previewVideo.webkitRequestFullscreen) previewVideo.webkitRequestFullscreen();
                                    else if (previewVideo.msRequestFullscreen) previewVideo.msRequestFullscreen();
                                };
                            }

                            if (seekBar && seekProgress) {
                                previewVideo.addEventListener('timeupdate', () => {
                                    const pct = (previewVideo.currentTime / previewVideo.duration) * 100;
                                    seekBar.value = pct;
                                    seekProgress.style.width = `${pct}%`;
                                });

                                seekBar.addEventListener('input', () => {
                                    const time = (seekBar.value / 100) * previewVideo.duration;
                                    previewVideo.currentTime = time;
                                    seekProgress.style.width = `${seekBar.value}%`;
                                });
                            }

                            previewVideo.play().then(() => {
                                if (playBtn) playBtn.style.display = 'none';
                                if (miniPlayBtn) miniPlayBtn.textContent = '⏸';
                            }).catch(e => {
                                console.log('Autoplay blocked:', e);
                                if (playBtn) playBtn.style.display = 'flex';
                                if (miniPlayBtn) miniPlayBtn.textContent = '▶';
                            });
                        }

                        const playRenderedVideoBtn = document.getElementById('play-rendered-video-btn');
                        if (playRenderedVideoBtn) playRenderedVideoBtn.classList.remove('hidden');
                        if (closeRenderModalBtn) closeRenderModalBtn.classList.remove('hidden');
                    } else {
                        if (renderStatus) renderStatus.textContent = 'Export Failed';
                        if (renderDetail) {
                            renderDetail.textContent = 'Error: ' + result.error;
                            renderDetail.style.color = '#f87171'; 
                        }
                        if (closeRenderModalBtn) closeRenderModalBtn.classList.remove('hidden');
                    }
                } catch (e) {
                    if (renderStatus) renderStatus.textContent = 'System Error';
                    if (renderDetail) {
                        renderDetail.textContent = 'Fatal: ' + e.message;
                        renderDetail.style.color = '#f87171';
                    }
                    if (closeRenderModalBtn) closeRenderModalBtn.classList.remove('hidden');
                } finally {
                    if (typeof stopRenderStopwatch === 'function') stopRenderStopwatch();
                    exportVideoBtn.disabled = false;
                    exportVideoBtn.textContent = 'Export Video';
                }
            });
        }

        if (closeRenderModalBtn) {
            closeRenderModalBtn.addEventListener('click', () => {
                const previewVideo = document.getElementById('render-preview-video');
                const successLayout = document.getElementById('render-success-layout');
                
                if (previewVideo) {
                    previewVideo.pause();
                    previewVideo.src = "";
                }
                if (successLayout) {
                    successLayout.classList.add('hidden');
                }

                if (renderModal) renderModal.classList.add('hidden');
                if (renderDetail) renderDetail.style.color = '';
            });
        }
    },

    bindIPCListeners: function(renderProgressBar, renderPercentage, renderTimeStat, renderStatus, renderDetail) {
        if (window.ipcRenderer) {
            window.ipcRenderer.on('render-progress', (event, timeStr) => {
                if (!window.FormatUtils || !window.wavesurfer) return;
                const elapsed = window.FormatUtils.parseTimeStr(timeStr);
                const total = window.wavesurfer.getDuration();
                if (total > 0) {
                    const percent = Math.min(100, Math.round((elapsed / total) * 100));
                    if (renderProgressBar) renderProgressBar.style.width = `${percent}%`;
                    if (renderPercentage) renderPercentage.textContent = `${percent}%`;
                    if (renderTimeStat) renderTimeStat.textContent = `${timeStr} / ${window.FormatUtils.formatTime(total)}`;
                    if (renderStatus) renderStatus.textContent = 'Rendering...';
                    if (renderDetail) renderDetail.textContent = 'Processing frame data and applying typography filters.';
                }
            });
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.ExportController) window.ExportController.init();
    }, 100);
});
