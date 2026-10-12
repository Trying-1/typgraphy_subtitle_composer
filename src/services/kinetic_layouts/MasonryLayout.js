window.KineticLayouts = window.KineticLayouts || {};
window.KineticLayouts.masonry = function(count, bounds) {
    const positions = [];
    const mItemsPerRow = count <= 4 ? 2 : 3;
    const mRows = [];
    for (let i = 0; i < count; i += mItemsPerRow) {
        const row = [];
        for(let j=0; j<mItemsPerRow && i+j<count; j++) row.push(i+j);
        mRows.push(row);
    }
    let mTotalH = 0;
    const mRowHeights = mRows.map(row => {
        const maxH = Math.max(...row.map(idx => bounds[idx].height));
        mTotalH += maxH; return maxH;
    });
    
    let mCurY = 0.5 - (mTotalH / 2);
    mRows.forEach((row, r) => {
        const rH = mRowHeights[r];
        const rCenterY = mCurY + (rH / 2);
        const totalW = row.reduce((sum, idx) => sum + bounds[idx].width, 0);
        let offsetX = (r % 2 === 1) ? 0.05 : -0.05;
        let curX = 0.5 - (totalW / 2) + offsetX;
        
        row.forEach(idx => {
            positions[idx] = { x: (curX + bounds[idx].width / 2) * 100, y: rCenterY * 100, textAlign: 'center', scale: 1.0 };
            curX += bounds[idx].width;
        });
        mCurY += rH;
    });
    return positions;
};
