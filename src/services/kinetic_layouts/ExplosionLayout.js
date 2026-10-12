window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.explosion = function(count, bounds) {
    const positions = [];
    if (count > 0) positions.push({ x: 50, y: 50, textAlign: 'center', scale: 1.0 });
    for (let i = 1; i < count; i++) {
        const angle = (i / (count - 1)) * 2 * Math.PI;
        const distance = 0.3;
        positions.push({ x: (0.5 + Math.cos(angle) * distance) * 100, y: (0.5 + Math.sin(angle) * distance) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
