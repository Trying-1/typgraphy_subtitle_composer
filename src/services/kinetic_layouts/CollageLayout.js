window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.collage = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const r = Math.random() * 0.25;
        const angle = Math.random() * 2 * Math.PI;
        positions.push({ x: (0.5 + Math.cos(angle) * r) * 100, y: (0.5 + Math.sin(angle) * r) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
