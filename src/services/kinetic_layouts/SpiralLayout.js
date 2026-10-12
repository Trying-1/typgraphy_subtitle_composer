window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.spiral = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const angle = i * 1.5;
        const rad = 0.05 + (i * 0.02);
        positions.push({ x: (0.5 + Math.cos(angle) * rad) * 100, y: (0.5 + Math.sin(angle) * rad) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
