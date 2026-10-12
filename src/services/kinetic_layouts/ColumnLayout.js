window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.column = function(count, bounds) {
    return window.KineticLayouts['vertical-stack'](count, bounds);
};
window.KineticLayouts['vertical-stack'] = function(count, bounds) {
    const positions = [];
    const gap = 0.12;
    const cTotalH = (count - 1) * gap;
    const cStartY = (1.0 - cTotalH) / 2;
    for (let i = 0; i < count; i++) {
        positions.push({ x: 50, y: (cStartY + i * gap) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
