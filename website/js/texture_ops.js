/**
 * Browser Texture Resampler & Sample Technical Texture Generator -> TEX1 Segmented RGB24
 */
export function resampleCanvasPixels(rgbaData, srcW, srcH, dstW, dstH) {
    const pixels = [];
    for (let y = 0; y < dstH; y++) {
        const sy = Math.min(srcH - 1, Math.floor((y + 0.5) * srcH / dstH));
        for (let x = 0; x < dstW; x++) {
            const sx = Math.min(srcW - 1, Math.floor((x + 0.5) * srcW / dstW));
            const off = (sy * srcW + sx) * 4;
            const r = rgbaData[off];
            const g = rgbaData[off + 1];
            const b = rgbaData[off + 2];
            pixels.push(((r & 255) << 16) | ((g & 255) << 8) | (b & 255));
        }
    }
    return { w: dstW, h: dstH, pixels };
}

export function generateSampleTexture(w = 16, h = 16) {
    const pixels = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ring = ((x >> 1) + (y >> 1)) % 2 === 0;
            const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            const col = border ? 0xD4D4D4 : (ring ? 0x737373 : 0x262626);
            pixels.push(col);
        }
    }
    return { w, h, pixels };
}
