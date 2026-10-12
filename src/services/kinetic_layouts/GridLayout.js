window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.grid = function(count, bounds) {
    const positions = [];
    const cols = count <= 4 ? 2 : (count <= 9 ? 3 : 4);
    const rows = Math.ceil(count / cols);
    const cellW = 0.7 / cols;
    const cellH = 0.6 / rows;
    for (let i = 0; i < count; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        positions.push({ x: (0.15 + (c + 0.5) * cellW) * 100, y: (0.2 + (r + 0.5) * cellH) * 100, textAlign: 'center', scale: 1.0 });
    }
    return positions;
};
