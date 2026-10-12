window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.random = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        positions.push({ x: (0.2 + Math.random() * 0.6) * 100, y: (0.2 + Math.random() * 0.6) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
