window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.hero = function(count, bounds) {
    const positions = [];
    positions.push({ x: 50, y: 50, scale: 1.5, textAlign: 'center' });
    if (count > 1) {
        const heroB = bounds[0];
        for (let i = 1; i < count; i++) {
            const posType = (i - 1) % 4;
            const ringOffset = Math.floor((i - 1) / 4);
            const expX = ringOffset * 0.05, expY = ringOffset * 0.05;
            let tx, ty, align;
            if (posType === 0) { tx = heroB.left / 2 - expX; ty = heroB.top / 2 - expY; align = 'left'; }
            else if (posType === 1) { tx = heroB.right + (1.0 - heroB.right) / 2 + expX; ty = heroB.bottom + (1.0 - heroB.bottom) / 2 + expY; align = 'right'; }
            else if (posType === 2) { tx = heroB.right + (1.0 - heroB.right) / 2 + expX; ty = heroB.top / 2 - expY; align = 'right'; }
            else { tx = heroB.left / 2 - expX; ty = heroB.bottom + (1.0 - heroB.bottom) / 2 + expY; align = 'left'; }
            positions.push({ x: tx * 100, y: ty * 100, scale: 0.6, textAlign: align });
        }
    }
    return positions;
};
