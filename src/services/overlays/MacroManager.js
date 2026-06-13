window.MacroManager = {


    splitSelectedSegment: function() {
        if (!window.wavesurfer) return;
        const time = window.wavesurfer.getCurrentTime();
        if (window.pushToHistory) window.pushToHistory();

        // 1. Check Backgrounds/Videos (window.selectedBackgroundId)
        if (window.selectedBackgroundId) {
            let seg = (window.backgrounds || []).find(bg => bg.id === window.selectedBackgroundId) || 
                      (window.videoSegments || []).find(vs => vs.id === window.selectedBackgroundId);
            
            if (seg) {
                if (time > seg.start + 0.1 && time < seg.end - 0.1) {
                    const newSeg = JSON.parse(JSON.stringify(seg));
                    newSeg.id = Date.now() + Math.random();
                    newSeg.start = time;
                    
                    seg.end = time;
                    
                    if (window.backgrounds && window.backgrounds.includes(seg)) {
                        window.backgrounds.push(newSeg);
                        window.backgrounds.sort((a,b) => a.start - b.start);
                        if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
                    } else if (window.videoSegments) {
                        window.videoSegments.push(newSeg);
                        window.videoSegments.sort((a,b) => a.start - b.start);
                        if (window.renderVideoTrack) window.renderVideoTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
                    }
                    
                    window.selectedBackgroundId = newSeg.id;
                    if (window.updatePreview) window.updatePreview(time);
                    if (window.showToast) window.showToast('Segment Split ✂️');
                    return;
                }
            }
        }

        // 2. Check Subtitles (window.selectedSubtitleIds)
        if (window.selectedSubtitleIds && window.selectedSubtitleIds.length === 1) {
            const subId = window.selectedSubtitleIds[0];
            const sub = (window.subtitles || []).find(s => String(s.id).trim() === String(subId).trim());
            if (sub) {
                if (time > sub.start + 0.1 && time < sub.end - 0.1) {
                    const newSub = JSON.parse(JSON.stringify(sub));
                    newSub.id = Date.now() + Math.random();
                    newSub.start = time;
                    
                    sub.end = time;
                    
                    if (window.subtitles) {
                        window.subtitles.push(newSub);
                        window.subtitles.sort((a,b) => a.start - b.start);
                    }
                    
                    window.selectedSubtitleIds = [newSub.id];
                    if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                    if (window.renderSubtitleList) window.renderSubtitleList();
                    if (window.syncJassub) window.syncJassub();
                    if (window.updatePreview) window.updatePreview(time);
                    if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles || []);
                    if (window.showToast) window.showToast('Subtitle Split ✂️');
                    return;
                }
            }
        }

        // 3. Check Overlays (window.OverlayManager)
        if (window.OverlayManager && window.OverlayManager.selectedId) {
            const ovId = window.OverlayManager.selectedId;
            const ov = window.OverlayManager.overlays.find(o => o.id === ovId);
            if (ov) {
                if (time > ov.start + 0.1 && time < ov.end - 0.1) {
                    const splitOffset = time - ov.start;
                    
                    const engine = window.KeyframeEngine;
                    if (!engine) {
                        if (window.showToast) window.showToast('Keyframe Engine not loaded. Split failed.', 'error');
                        return;
                    }
                    const splitState = engine.getInterpolatedState(ov, time);

                    const newOv = JSON.parse(JSON.stringify(ov));
                    newOv.id = 'ov_' + Date.now() + Math.random().toString(36).substr(2, 5);
                    newOv.start = time;
                    
                    Object.assign(newOv, splitState);

                    const originalKFs = ov.keyframes || [];
                    ov.keyframes = originalKFs.filter(k => k.timeOffset < splitOffset);
                    newOv.keyframes = originalKFs.filter(k => k.timeOffset > splitOffset).map(k => ({
                        ...k,
                        timeOffset: k.timeOffset - splitOffset
                    }));

                    ov.end = time;

                    window.OverlayManager.overlays.push(newOv);
                    window.OverlayManager.selectedId = newOv.id;
                    
                    window.OverlayManager.renderList();
                    window.OverlayManager.renderTimeline();
                    window.OverlayManager.renderCanvas(time);
                    window.OverlayManager._save();
                    
                    if (window.showToast) window.showToast('Overlay Split ✂️');
                    return;
                }
            }
        }
        
        if (window.showToast) window.showToast('Playhead must be inside a selected segment to split.', 'info');
    },

    applyStaircaseStack: function() {
        if (!window.selectedSubtitleIds || window.selectedSubtitleIds.length < 2) {
            if (window.showToast) window.showToast('Select at least 2 segments to use the Staircase Stack.');
            return;
        }

        if (window.pushToHistory) window.pushToHistory();

        const targetSubs = (window.subtitles || []).filter(s => window.selectedSubtitleIds.some(sid => String(sid) === String(s.id)));
        
        targetSubs.sort((a, b) => a.start - b.start);
        
        const finalEnd = targetSubs[targetSubs.length - 1].end;
        
        const stackCount = targetSubs.length;
        const spacingY = 8;
        const startY = 50 - ((stackCount - 1) * spacingY) / 2;
        
        targetSubs.forEach((sub, index) => {
            sub.track = stackCount - 1 - index;
            sub.end = finalEnd;
            sub.y = startY + (index * spacingY);
            sub.x = 50; 
        });

        if (stackCount > (window.minTrackCount || 0)) {
            window.minTrackCount = stackCount;
        }

        if (window.renderSubtitleTrack) window.renderSubtitleTrack();
        if (window.renderSubtitleList) window.renderSubtitleList();
        if (window.wavesurfer && window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
        if (window.syncJassub) window.syncJassub();
        if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles || []);
        
        if (window.showToast) window.showToast(`Staircase Stack applied to ${stackCount} segments`);
    },

    deleteSelectedSegments: function() {
        const hasOverlaySelected = window.OverlayManager && window.OverlayManager.selectedId;
        const hasAudioSelected = window.AudioTimelineManager && window.AudioTimelineManager.selectedId;
        
        if ((window.selectedSubtitleIds && window.selectedSubtitleIds.length > 0) || window.selectedBackgroundId || hasOverlaySelected || hasAudioSelected) {
            if (window.pushToHistory) window.pushToHistory(); 
            
            if (window.selectedSubtitleIds && window.selectedSubtitleIds.length > 0) {
                window.subtitles = (window.subtitles || []).filter(s => !window.selectedSubtitleIds.includes(s.id));
                window.selectedSubtitleIds = [];
                if (window.renderSubtitleTrack) window.renderSubtitleTrack();
                if (window.renderSubtitleList) window.renderSubtitleList();
                if (window.ipcRenderer) window.ipcRenderer.invoke('save-subtitles', window.subtitles);
            }
            
            if (window.selectedBackgroundId) {
                if (window.videoSegments) {
                    const initialVidLen = window.videoSegments.length;
                    window.videoSegments = window.videoSegments.filter(seg => seg.id !== window.selectedBackgroundId);
                    if (window.videoSegments.length < initialVidLen) {
                        if (window.renderVideoTrack) window.renderVideoTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-video-segments', window.videoSegments);
                    }
                }
                
                if (window.backgrounds) {
                    const initialBgLen = window.backgrounds.length;
                    window.backgrounds = window.backgrounds.filter(bg => bg.id !== window.selectedBackgroundId);
                    if (window.backgrounds.length < initialBgLen) {
                        window.selectedBackgroundId = null;
                        if (window.renderBackgroundTrack) window.renderBackgroundTrack();
                        if (window.ipcRenderer) window.ipcRenderer.invoke('save-backgrounds', window.backgrounds);
                    }
                }
                // clear anyway
                window.selectedBackgroundId = null;
            }

            if (hasOverlaySelected) {
                window.OverlayManager.removeOverlay(window.OverlayManager.selectedId);
            }

            if (hasAudioSelected) {
                window.AudioTimelineManager.removeSegment(window.AudioTimelineManager.selectedId);
            }
            
            if (window.wavesurfer && window.updatePreview) window.updatePreview(window.wavesurfer.getCurrentTime());
            const subPropsPanel = document.getElementById('sub-props-panel');
            if (subPropsPanel) subPropsPanel.classList.remove('visible');
        }
    }
};

window.MacroManager.initGlobals = function() {
    window.splitSelectedSegment = this.splitSelectedSegment.bind(this);
    window.applyStaircaseStack = this.applyStaircaseStack.bind(this);
    window.deleteSelectedSegments = this.deleteSelectedSegments.bind(this);
};

window.MacroManager.initDOM = function() {
    const timelineSplitBtn = document.getElementById('timeline-split-btn'); 
    if (timelineSplitBtn) timelineSplitBtn.addEventListener('click', window.splitSelectedSegment);

    const macroStaircaseBtn = document.getElementById('macro-staircase-btn');
    if (macroStaircaseBtn) {
        macroStaircaseBtn.addEventListener('click', window.applyStaircaseStack);
    }
};

window.MacroManager.initGlobals.call(window.MacroManager);

document.addEventListener('DOMContentLoaded', () => {
    window.MacroManager.initDOM.call(window.MacroManager);
});
