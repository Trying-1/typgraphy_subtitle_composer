window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.circle = function(count, bounds) {
    const positions = [];
    const radius = 0.25;
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * 2.0 * Math.PI;
        positions.push({ x: (0.5 + Math.cos(angle) * radius) * 100, y: (0.5 + Math.sin(angle) * radius) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
