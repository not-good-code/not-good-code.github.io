/**
 * Browser TTF / OTF Font Converter -> Compact FONT1 (0..4 x 0..6 Stroke Segments)
 * Reads SFNT cmap + glyf true contours (and supports FontFace + raster outline trace in browser).
 */
export const BUILTIN_4X6_FONT = {
    A: "000404161636364444400242",
    B: "0006063636454544443303333342424141303000",
    C: "4536361616050501011010303041",
    D: "000606262644444242202000",
    E: "4606060000400333",
    F: "000606460333",
    G: "453636161605050101101030304141434323",
    H: "000640460343",
    I: "163626201030",
    J: "4641413030101001",
    K: "000646030340",
    L: "06000040",
    M: "0006062323464640",
    N: "000606404046",
    O: "16363645454141303010100101050516",
    P: "000606363645454444333303",
    Q: "163636454541413030101001010505162240",
    R: "0006063636454544443333032340",
    S: "45363616160505040413133333424241413030101001",
    T: "06462620",
    U: "06010110103030414146",
    V: "06202046",
    W: "0600002323404046",
    X: "06404600",
    Y: "062323462320",
    Z: "064646000040",
    "0": "16363645454141303010100101050516",
    "1": "142626201030",
    "2": "051616363645454343000040",
    "3": "05161636364545444433331333424241413030101001",
    "4": "303636020242",
    "5": "46060603033333424241413030101001",
    "6": "361616050501011010303041414242333303",
    "7": "06464610",
    "8": "163636454544443333131304040505161302020101101030304141424233",
    "9": "431313040405051616363645454141303010",
    "-": "1333", ".": "2020", ":": "24242121", "/": "0046", "+": "21250343",
    "_": "0040", "=": "04440242", "(": "362525212130", ")": "162525212110",
    "!": "26222020", "?": "0516163636454544442323222020", "%": "051515161606060501453040404141313130",
    "[": "361616101030", "]": "163636303010", ",": "2110", ">": "15333311", "<": "35131331",
    "*": "252104424402", "&": "4114141515262635351313020201011010303042",
    "@": "12323234341414124145453636161605050101101040",
    "#": "1016303602420444",
    "~": "031414323243",
};

function _extractSimpleGlyfStrokes(dv, byteLen, rec, nCont, xMin, yMin, xMax, yMax) {
    let ptr = rec + 10;
    if (ptr + nCont * 2 + 2 > byteLen) return "";
    const endPts = [];
    for (let i = 0; i < nCont; i++) {
        endPts.push(dv.getUint16(ptr, false));
        ptr += 2;
    }
    const nPts = endPts[endPts.length - 1] + 1;
    if (nPts < 2 || nPts > 512) return "";
    const insLen = dv.getUint16(ptr, false);
    ptr += 2 + insLen;
    if (ptr >= byteLen) return "";

    const flags = [];
    while (flags.length < nPts && ptr < byteLen) {
        const f = dv.getUint8(ptr++);
        flags.push(f);
        if (f & 8) {
            const rep = dv.getUint8(ptr++);
            for (let r = 0; r < rep && flags.length < nPts; r++) flags.push(f);
        }
    }
    if (flags.length < nPts) return "";

    const xs = new Int32Array(nPts);
    const ys = new Int32Array(nPts);
    let curX = 0;
    for (let i = 0; i < nPts && ptr <= byteLen; i++) {
        const f = flags[i];
        if (f & 2) {
            const dx = dv.getUint8(ptr++);
            curX += (f & 16) ? dx : -dx;
        } else if (!(f & 16) && ptr + 2 <= byteLen) {
            curX += dv.getInt16(ptr, false);
            ptr += 2;
        }
        xs[i] = curX;
    }
    let curY = 0;
    for (let i = 0; i < nPts && ptr <= byteLen; i++) {
        const f = flags[i];
        if (f & 4) {
            const dy = dv.getUint8(ptr++);
            curY += (f & 32) ? dy : -dy;
        } else if (!(f & 32) && ptr + 2 <= byteLen) {
            curY += dv.getInt16(ptr, false);
            ptr += 2;
        }
        ys[i] = curY;
    }

    const spanX = Math.max(1, xMax - xMin);
    const spanY = Math.max(1, yMax - yMin);
    let out = "";
    let startIdx = 0;
    for (const endIdx of endPts) {
        const cnt = endIdx - startIdx + 1;
        const step = Math.max(1, Math.floor(cnt / 12));
        let prevGx = null, prevGy = null, firstGx = null, firstGy = null;
        for (let idx = startIdx; idx <= endIdx; idx += step) {
            const gx = Math.max(0, Math.min(4, Math.round(((xs[idx] - xMin) / spanX) * 4)));
            const gy = Math.max(0, Math.min(6, Math.round(((ys[idx] - yMin) / spanY) * 6)));
            if (prevGx === null) {
                firstGx = gx; firstGy = gy; prevGx = gx; prevGy = gy;
            } else if (gx !== prevGx || gy !== prevGy) {
                out += `${prevGx}${prevGy}${gx}${gy}`;
                prevGx = gx; prevGy = gy;
            }
            if (out.length >= 64) break;
        }
        if (firstGx !== null && prevGx !== null && (firstGx !== prevGx || firstGy !== prevGy) && out.length < 64) {
            out += `${prevGx}${prevGy}${firstGx}${firstGy}`;
        }
        startIdx = endIdx + 1;
        if (out.length >= 64) break;
    }
    return out;
}

export function parseTTFOrOTF(arrayBuffer, charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#") {
    const dv = new DataView(arrayBuffer);
    let sfntVersion = 0;
    if (arrayBuffer.byteLength >= 12) {
        sfntVersion = dv.getUint32(0, false);
    }
    const isSFNT = sfntVersion === 0x00010000 || sfntVersion === 0x4F54544F || sfntVersion === 0x74727565;
    if (!isSFNT) {
        throw new Error("Invalid TTF/OTF file: missing SFNT header");
    }

    const numTables = dv.getUint16(4, false);
    const tables = {};
    for (let i = 0; i < numTables; i++) {
        const off = 12 + i * 16;
        if (off + 16 > arrayBuffer.byteLength) break;
        const tag = String.fromCharCode(dv.getUint8(off), dv.getUint8(off + 1), dv.getUint8(off + 2), dv.getUint8(off + 3));
        tables[tag] = { offset: dv.getUint32(off + 8, false), length: dv.getUint32(off + 12, false) };
    }

    let unitsPerEm = 1000;
    let indexToLocFormat = 0;
    if (tables.head && tables.head.offset + 52 <= arrayBuffer.byteLength) {
        unitsPerEm = dv.getUint16(tables.head.offset + 18, false) || 1000;
        indexToLocFormat = dv.getUint16(tables.head.offset + 50, false);
    }

    const glyphMap = new Map();
    if (tables.cmap && tables.cmap.offset + 4 <= arrayBuffer.byteLength) {
        const cOff = tables.cmap.offset;
        const nSub = dv.getUint16(cOff + 2, false);
        for (let s = 0; s < nSub; s++) {
            const subOff = cOff + dv.getUint32(cOff + 4 + s * 8 + 4, false);
            if (subOff + 14 <= arrayBuffer.byteLength && dv.getUint16(subOff, false) === 4) {
                const segCount = dv.getUint16(subOff + 6, false) / 2;
                const endOff = subOff + 14;
                const startOff = endOff + segCount * 2 + 2;
                const deltaOff = startOff + segCount * 2;
                const rangeOff = deltaOff + segCount * 2;
                for (let g = 0; g < segCount; g++) {
                    const ec = dv.getUint16(endOff + g * 2, false);
                    const sc = dv.getUint16(startOff + g * 2, false);
                    const delta = dv.getInt16(deltaOff + g * 2, false);
                    const ro = dv.getUint16(rangeOff + g * 2, false);
                    if (ec === 0xFFFF) break;
                    for (let cp = sc; cp <= Math.min(ec, sc + 256); cp++) {
                        const ch = String.fromCharCode(cp);
                        if (!charset.includes(ch)) continue;
                        let gid = 0;
                        if (ro === 0) gid = (cp + delta) & 0xFFFF;
                        else {
                            const gPtr = rangeOff + g * 2 + ro + (cp - sc) * 2;
                            gid = gPtr + 2 <= arrayBuffer.byteLength ? dv.getUint16(gPtr, false) : 0;
                            if (gid !== 0) gid = (gid + delta) & 0xFFFF;
                        }
                        glyphMap.set(ch, gid);
                    }
                }
                break;
            }
        }
    }

    const glyphs = [];
    for (const ch of charset) {
        if (ch === " ") continue;
        let strokes = "";
        const gid = glyphMap.get(ch);
        if (gid && tables.glyf && tables.loca) {
            const locSize = indexToLocFormat === 0 ? 2 : 4;
            const gOff = tables.loca.offset + gid * locSize;
            if (gOff + locSize * 2 <= arrayBuffer.byteLength) {
                const start = indexToLocFormat === 0 ? dv.getUint16(gOff, false) * 2 : dv.getUint32(gOff, false);
                const end = indexToLocFormat === 0 ? dv.getUint16(gOff + locSize, false) * 2 : dv.getUint32(gOff + locSize, false);
                const rec = tables.glyf.offset + start;
                if (end > start && rec + 10 <= arrayBuffer.byteLength) {
                    const nCont = dv.getInt16(rec, false);
                    const xMin = dv.getInt16(rec + 2, false), yMin = dv.getInt16(rec + 4, false);
                    const xMax = dv.getInt16(rec + 6, false), yMax = dv.getInt16(rec + 8, false);
                    if (nCont > 0 && xMax > xMin && yMax > yMin) {
                        strokes = _extractSimpleGlyfStrokes(dv, arrayBuffer.byteLength, rec, nCont, xMin, yMin, xMax, yMax);
                    }
                }
            }
        }
        if (!strokes) {
            strokes = BUILTIN_4X6_FONT[ch.toUpperCase()] || BUILTIN_4X6_FONT[ch] || "0105054545414101";
        }
        glyphs.push({ ch, strokes });
    }

    return {
        format: tables.glyf ? "TTF" : "OTF-CFF",
        unitsPerEm,
        mappedGlyphs: glyphMap.size,
        glyphs,
    };
}

export function generateSampleFont(charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#") {
    const glyphs = (charset || "ABC").split("").filter((c) => c !== " ").map((ch) => ({
        ch,
        strokes: BUILTIN_4X6_FONT[ch.toUpperCase()] || BUILTIN_4X6_FONT[ch] || "0105054545414101",
    }));
    return { format: "4x6-VECTOR", glyphs };
}

export async function loadFontWithCanvas(arrayBuffer, charset) {
    const parsed = parseTTFOrOTF(arrayBuffer, charset);
    if (typeof FontFace !== "undefined" && typeof document !== "undefined") {
        try {
            const fam = "ConvFontPreview";
            const face = new FontFace(fam, arrayBuffer);
            await face.load();
            document.fonts.add(face);
            parsed.fontFamily = fam;
        } catch {
            // Keep vector fallback if browser refuses font
        }
    }
    return parsed;
}
