// --- Subtitle Sidebar/List Management ---

function renderSubtitleList() {
    if (typeof subtitleList === 'undefined' || !subtitleList) return;
    subtitleList.innerHTML = '';
    
    if (typeof subtitles === 'undefined' || !subtitles) return;
    
    subtitles.forEach((sub, index) => {
        const item = document.createElement('div');
        item.className = 'subtitle-item';
        
        const contentWrapper = document.createElement('div');
        contentWrapper.className = 'content-wrapper';
        
        const textEl = document.createElement('div');
        textEl.className = 'text editable';
        textEl.contentEditable = 'true';
        textEl.textContent = sub.text;
        
        // Prevent click-to-seek from firing if we are typing
        textEl.onclick = (e) => e.stopPropagation();
        
        textEl.onblur = (e) => {
            const newText = e.target.textContent.trim();
            if (newText !== sub.text) {
                sub.text = newText;
                if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack(); // Sync timeline view
                if (typeof syncJassub === 'function') syncJassub();
                if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
            }
        };

        contentWrapper.innerHTML = `
            <div class="order-number">${index + 1}</div>
            <div class="info-group">
                <div class="time-info">${window.FormatUtils ? window.FormatUtils.formatTime(sub.start) : sub.start} --> ${window.FormatUtils ? window.FormatUtils.formatTime(sub.end) : sub.end}</div>
            </div>
        `;
        
        const infoGroup = contentWrapper.querySelector('.info-group');
        infoGroup.appendChild(textEl);
        
        contentWrapper.onclick = () => {
            if (typeof wavesurfer !== 'undefined' && wavesurfer) wavesurfer.setTime(sub.start);
            if (typeof isVideo !== 'undefined' && isVideo && typeof mainVideo !== 'undefined' && mainVideo) mainVideo.currentTime = sub.start;
            
            // Set selection and sync pickers
            selectedSubtitleIds = [sub.id]; // Assignment works due to shared declarative environment
            if (typeof onSelectionChanged === 'function') onSelectionChanged();
        };
        
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'delete-btn';
        deleteBtn.innerHTML = '×';
        deleteBtn.title = 'Remove subtitle';
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            deleteSubtitle(sub.id);
        };
        
        item.appendChild(contentWrapper);
        item.appendChild(deleteBtn);
        subtitleList.appendChild(item);
    });
}

function deleteSubtitle(id) {
    if (typeof subtitles === 'undefined') return;
    subtitles = subtitles.filter(sub => sub.id !== id);
    renderSubtitleList();
    if (typeof renderSubtitleTrack === 'function') renderSubtitleTrack();
    if (typeof ipcRenderer !== 'undefined') ipcRenderer.invoke('save-subtitles', subtitles);
}
