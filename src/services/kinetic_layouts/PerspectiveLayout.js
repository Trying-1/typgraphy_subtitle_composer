window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.perspective = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const step = count > 1 ? i / (count - 1) : 0.5;
        positions.push({ x: 50, y: (0.8 - step * 0.6) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
