window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.wave = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const px = 0.15 + t * 0.7;
        const py = 0.5 + Math.sin(i * 0.8) * 0.2;
        positions.push({ x: px * 100, y: py * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
