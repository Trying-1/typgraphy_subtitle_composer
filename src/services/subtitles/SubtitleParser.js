window.SubtitleParser = {
    parseSrt: function(data) {
        const subs = [];
        const blocks = data.trim().split(/\n\s*\n/);
        
        blocks.forEach(block => {
            const lines = block.split('\n');
            if (lines.length >= 3) {
                const timeLine = lines[1];
                const textLines = lines.slice(2).join('\n');
                const match = timeLine.match(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/);
                
                if (match) {
                    const start = this.srtTimeToSeconds(match[1]);
                    const end = this.srtTimeToSeconds(match[2]);
                    subs.push({ 
                        id: Date.now() + Math.random(), 
                        start, end, 
                        text: textLines,
                        color: '#000000ff',
                        shadowColor: '#00000000',
                        align: 'center',
                        entranceEffect: 'glitch',
                        x: 50,
                        y: 50
                    });
                }
            }
        });
        return subs;
    },

    srtTimeToSeconds: function(time) {
        const [hms, ms] = time.split(',');
        const [h, m, s] = hms.split(':');
        return parseInt(h) * 3600 + parseInt(m) * 60 + parseInt(s) + parseInt(ms) / 1000;
    },

    parseAss: function(content, overwriteInternalStyles = true, aspectRatio = '16/9') {
        const subs = [];
        const lines = content.split(/\r?\n/);
        
        // 1. Initial Style Map
        const styleMap = {};
        lines.forEach(line => {
            if (line.startsWith('Style:')) {
                const parts = line.split(',');
                if (parts.length >= 4) {
                    const name = parts[0].replace('Style:', '').trim();
                    const colorHex = parts[3].trim(); // Primary color
                    // Convert &HAA BB GG RR format to #RRGGBB
                    const raw = colorHex.replace('&H', '').replace('&', '');
                    const bgr = raw.length >= 6 ? raw.substring(raw.length - 6) : raw.padStart(6, '0');
                    const rgb = `${bgr.substring(4,6)}${bgr.substring(2,4)}${bgr.substring(0,2)}`;
                    styleMap[name] = `#${rgb.toLowerCase()}`;
                }
            }
        });

        lines.forEach(line => {
            if (line.startsWith('Dialogue:')) {
                const parts = line.split(',');
                if (parts.length >= 10) {
                    const styleName = parts[3].trim();
                    const startStr = parts[1].trim();
                    const endStr = parts[2].trim();
                    const rawText = parts.slice(9).join(',').trim();
                    
                    // Base metadata
                    const subObj = {
                        id: Date.now() + Math.random(),
                        start: this.assTimeToSeconds(startStr),
                        end: this.assTimeToSeconds(endStr),
                        text: rawText.replace(/\{.*?\}/g, '').replace(/\\N/g, '\n'),
                        shadowColor: '#00000000',
                        color: '#000000ff',
                        align: 'center',
                        entranceEffect: 'glitch',
                        x: 50,
                        y: 50
                    };

                    // Map default color from Style
                    if (styleMap[styleName]) subObj.color = styleMap[styleName] + 'ff';

                    if (!overwriteInternalStyles) {
                        subObj.isRich = true;
                        let html = rawText.replace(/\\N/g, '<br>');
                        const tags = html.split(/(\{.*?\})/);
                        let result = '';
                        let openSpan = false;
                        
                        tags.forEach(t => {
                            if (t.startsWith('{') && t.endsWith('}')) {
                                // Extract multi-tags inside brace: {\c&H...&\fs... }
                                const content = t.substring(1, t.length - 1);
                                const segments = content.split('\\').filter(s => s.length > 0);
                                
                                segments.forEach(seg => {
                                    const cMatch = seg.match(/^(?:1?c)&H([0-9a-fA-F]{2,8})&?/);
                                    if (cMatch) {
                                        const raw = cMatch[1];
                                        const bgr = raw.length >= 6 ? raw.substring(raw.length - 6) : raw.padStart(6, '0');
                                        const rgb = `${bgr.substring(4,6)}${bgr.substring(2,4)}${bgr.substring(0,2)}`;
                                        if (openSpan) result += '</span>';
                                        result += `<span style="color: #${rgb.toLowerCase()};">`;
                                        openSpan = true;
                                    }
                                    if (seg.startsWith('r')) {
                                        if (openSpan) result += '</span>';
                                        openSpan = false;
                                    }
                                });
                            } else {
                                result += t;
                            }
                        });
                        if (openSpan) result += '</span>';
                        subObj.text = result;

                        // pos mapping
                        const posMatch = rawText.match(/\\pos\((\d+),(\d+)\)/);
                        if (posMatch) {
                            const ratio = aspectRatio;
                            let resX = 1920, resY = 1080;
                            if (ratio === '9/16') { resX = 1080; resY = 1920; }
                            else if (ratio === '1/1') { resX = 1080; resY = 1080; }
                            else if (ratio === '4/5') { resX = 1080; resY = 1350; }
                            subObj.x = (parseInt(posMatch[1]) / resX) * 100;
                            subObj.y = (parseInt(posMatch[2]) / resY) * 100;
                        }
                    }
                    
                    if (!isNaN(subObj.start) && !isNaN(subObj.end)) {
                        subs.push(subObj);
                    }
                }
            }
        });
        return subs;
    },

    assTimeToSeconds: function(time) {
        const parts = time.split(':');
        if (parts.length < 3) return NaN;
        const h = parseInt(parts[0]);
        const m = parseInt(parts[1]);
        const s = parseFloat(parts[2]);
        return h * 3600 + m * 60 + s;
    }
};
