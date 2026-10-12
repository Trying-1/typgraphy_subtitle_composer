window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.bento = function(count, bounds) {
    const positions = [];
    const bentoRows = [];
    for (let i = 0; i < count; i += 2) {
        if (i + 1 < count && count !== 3) bentoRows.push([i, i+1]);
        else if (count === 3 && i === 0) bentoRows.push([0, 1]);
        else if (count === 3 && i === 2) bentoRows.push([2]);
        else bentoRows.push([i]);
    }
    let totalH = 0;
    const rowHeights = bentoRows.map(row => {
        const maxH = Math.max(...row.map(idx => bounds[idx].height));
        totalH += maxH; return maxH;
    });
    
    let curY = 0.5 - (totalH / 2);
    bentoRows.forEach((row, r) => {
        const rH = rowHeights[r];
        const rCenterY = curY + (rH / 2);
        const totalW = row.reduce((sum, idx) => sum + bounds[idx].width, 0);
        let curX = 0.5 - (totalW / 2);
        row.forEach(idx => {
            positions[idx] = { x: (curX + bounds[idx].width / 2) * 100, y: rCenterY * 100, textAlign: 'center', scale: 1.0 };
            curX += bounds[idx].width;
        });
        curY += rH;
    });
    return positions;
};
