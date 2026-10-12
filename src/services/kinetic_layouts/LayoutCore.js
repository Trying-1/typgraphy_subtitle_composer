window.KineticLayouts = window.KineticLayouts || {};

window.KineticLayouts.estimateBounds = function(sub, x, y) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const scale = sub.scale !== undefined ? sub.scale : 1.0;
    const fontSize = (sub.fontSize || 50) * scale;
    const fontFamily = sub.fontOverride || window.projectDefaultFont || 'Arial';
    
    ctx.font = `${fontSize}px "${fontFamily}"`;
    let text = sub.text || '';
    if (sub.isRich) text = text.replace(/<[^>]+>/g, '');
    
    const metrics = ctx.measureText(text);
    const textWidth = metrics.width;
    const textHeight = fontSize * 1.2; 
    
    const letterSpacing = (sub.letterSpacing || 0) * scale;
    const totalWidth = textWidth + (text.length * letterSpacing);
    
    let playResX = 1920, playResY = 1080;
    const ratioEl = document.getElementById('aspect-ratio-selector');
    const ratio = ratioEl ? ratioEl.value : '16/9';
    if (ratio === '9/16') { playResX = 1080; playResY = 1920; }
    else if (ratio === '1/1') { playResX = 1080; playResY = 1080; }
    else if (ratio === '4/5') { playResX = 1080; playResY = 1350; }
    
    const normW = totalWidth / playResX;
    const normH = textHeight / playResY;
    
    return {
        left: x - (normW / 2), top: y - (normH / 2),
        right: x + (normW / 2), bottom: y + (normH / 2),
        width: normW, height: normH
    };
};
