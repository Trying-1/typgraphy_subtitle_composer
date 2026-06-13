// --- Marker Management ---

function addMarker(time) {
    if (typeof time === 'undefined') {
        if (typeof wavesurfer !== 'undefined' && wavesurfer) {
            time = wavesurfer.getCurrentTime();
        } else {
            return;
        }
    }
    
    // Don't add duplicate markers at the same time
    if (markers.some(m => Math.abs(m - time) < 0.1)) return;
    
    markers.push(time);
    markers.sort((a, b) => a - b);
    renderMarkers();
    
    if (typeof ipcRenderer !== 'undefined') {
        ipcRenderer.invoke('save-markers', markers);
    }
}

function renderMarkers() {
    if (typeof markerLayer === 'undefined' || !markerLayer) return;
    markerLayer.innerHTML = '';
    
    if (typeof wavesurfer === 'undefined' || !wavesurfer) return;
    const duration = wavesurfer.getDuration();
    if (!duration) return;

    markers.forEach(time => {
        const marker = document.createElement('div');
        marker.className = 'timeline-marker';
        const left = (time / duration) * 100;
        marker.style.left = `${left}%`;
        markerLayer.appendChild(marker);
    });
}

function clearMarkers() {
    markers = [];
    renderMarkers();
    if (typeof ipcRenderer !== 'undefined') {
        ipcRenderer.invoke('save-markers', markers);
    }
}
