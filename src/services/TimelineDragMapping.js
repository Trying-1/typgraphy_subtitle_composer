window.TimelineDragMapping = {
    init: function() {
        const waveformContainer = document.getElementById('waveform-container');
        const subtitleTrackContainer = document.getElementById('subtitle-track-container');
        const backgroundTrackContainer = document.getElementById('background-track-container');
        const videoTrackContainer = document.getElementById('video-track-container');

        const containers = [waveformContainer, subtitleTrackContainer, backgroundTrackContainer, videoTrackContainer].filter(Boolean);

        containers.forEach(container => {
            container.addEventListener('dragenter', (e) => {
                e.preventDefault();
                container.classList.add('drag-over');
            });

            container.addEventListener('dragleave', () => {
                container.classList.remove('drag-over');
            });

            container.addEventListener('dragover', (e) => {
                e.preventDefault();
                container.classList.add('drag-over');

                if (typeof wavesurfer === 'undefined' || !wavesurfer) return;
                const duration = wavesurfer.getDuration();
                const ghostBlock = document.getElementById('ghost-block');
                const zoomSlider = document.getElementById('zoom-slider');
                
                if (!duration || !ghostBlock || !zoomSlider) return;

                const rect = container.getBoundingClientRect();
                const timelineWrapper = document.getElementById('timeline-scroll-wrapper');
                const scrollLeft = timelineWrapper ? timelineWrapper.scrollLeft : 0;
                
                const localX = e.clientX - rect.left;
                const totalX = localX + scrollLeft;
                
                const zoom = Number(zoomSlider.value);
                const totalWidth = (duration / 100) * zoom;

                if (totalWidth <= 0) return;

                let dropTime = (totalX / totalWidth) * duration;
                const defaultDur = 3;

                ghostBlock.classList.remove('hidden');
                ghostBlock.style.display = 'block'; 
                ghostBlock.style.left = `${(totalX / totalWidth) * 100}%`;
                ghostBlock.style.width = `${(defaultDur / duration) * 100}%`;
                
                if (typeof window.draggingAssetPath !== 'undefined' && window.draggingAssetPath) {
                    ghostBlock.style.backgroundImage = `url('file://${window.draggingAssetPath.replace(/\\/g, '/')}')`;
                    ghostBlock.style.backgroundSize = 'cover';
                    ghostBlock.style.backgroundPosition = 'center';
                }

                if (typeof updatePreview === 'function') {
                    updatePreview(dropTime);
                }
            });

            container.addEventListener('dragleave', () => {
                container.classList.remove('drag-over');
                const ghostBlock = document.getElementById('ghost-block');
                if (ghostBlock) ghostBlock.classList.add('hidden');
            });

            container.addEventListener('drop', async (e) => {
                e.preventDefault();
                container.classList.remove('drag-over');
                const ghostBlock = document.getElementById('ghost-block');
                if (ghostBlock) ghostBlock.classList.add('hidden');
                
                if (typeof wavesurfer === 'undefined' || !wavesurfer) return;
                const duration = wavesurfer.getDuration();
                if (!duration) return;

                const rect = container.getBoundingClientRect();
                const timelineWrapper = document.getElementById('timeline-scroll-wrapper');
                const scrollLeft = timelineWrapper ? timelineWrapper.scrollLeft : 0;
                
                const waveformWrapper = wavesurfer.getWrapper().querySelector('div');
                const totalWidth = waveformWrapper ? waveformWrapper.offsetWidth : container.offsetWidth;

                const localX = e.clientX - rect.left;
                const totalX = localX + scrollLeft;
                let dropTime = (totalX / totalWidth) * duration;
                
                const libAssetPath = e.dataTransfer.getData('application/asset-path');
                const videoAssetPath = e.dataTransfer.getData('application/video-asset-path');
                const osFiles = e.dataTransfer.files;

                if (videoAssetPath) {
                    if (typeof window.addVideoSegmentAtTime === 'function') {
                        window.addVideoSegmentAtTime(videoAssetPath, dropTime);
                    }
                } else if (libAssetPath) {
                    if (typeof window.addSingleBackgroundAtTime === 'function') {
                        window.addSingleBackgroundAtTime(libAssetPath, dropTime);
                    }
                } else if (osFiles && osFiles.length > 0) {
                    const paths = Array.from(osFiles).map(f => f.path).filter(p => !!p);
                    if (paths.length > 0) {
                        if (typeof projectAssets !== 'undefined') {
                            paths.forEach(p => {
                                 if (!projectAssets.includes(p)) projectAssets.push(p);
                            });
                            if (typeof renderProjectAssets === 'function') renderProjectAssets();
                            if (typeof ipcRenderer !== 'undefined') {
                                ipcRenderer.invoke('save-project-assets', projectAssets);
                            }
                        }
                        if (typeof window.addMultipleBackgroundsAtTime === 'function') {
                            window.addMultipleBackgroundsAtTime(paths, dropTime);
                        }
                    }
                }
                e.stopPropagation();
            });
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    if (window.TimelineDragMapping) window.TimelineDragMapping.init();
});
