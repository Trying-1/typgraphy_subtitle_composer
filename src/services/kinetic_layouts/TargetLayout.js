window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.target = function(count, bounds) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const ring = Math.floor(i / 4) + 1;
        const angle = (i % 4) * (Math.PI / 2);
        const dist = ring * 0.15;
        positions.push({ x: (0.5 + Math.cos(angle) * dist) * 100, y: (0.5 + Math.sin(angle) * dist) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
