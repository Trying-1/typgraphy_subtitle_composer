window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.staggered = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const offset = (i % 2 === 0) ? -0.18 : 0.18;
        positions.push({ x: (0.5 + offset) * 100, y: (0.15 + (i * (0.7 / count))) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
