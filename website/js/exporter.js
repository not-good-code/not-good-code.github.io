/**
 * Segmented Checksummed Engine Archive Exporters & Roundtrip Validators
 * Mirrors source/shared/core/asset_import.gs & source/shared/textures/texture_manager.gs bit-for-bit.
 */
function sanitizeId(id, fallback = "IMP_ASSET") {
    const cleaned = String(id || fallback).toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 24);
    return cleaned || fallback;
}

export function exportAST1(mesh, rawId = "IMP_MESH", maxVertsPerSeg = 40, maxFacesPerSeg = 50) {
    const id = sanitizeId(rawId, "IMP_MESH");
    const vc = Math.floor(mesh.verts.length / 3);
    const fc = mesh.faces.length;
    if (vc <= 0 || fc <= 0) throw new Error("Cannot export empty mesh");

    const vLines = [];
    let sumVMilli = 0;
    let curV = [];
    for (let i = 0; i < vc; i++) {
        const px = Math.round(mesh.verts[i * 3] * 1000) / 1000;
        const py = Math.round(mesh.verts[i * 3 + 1] * 1000) / 1000;
        const pz = Math.round(mesh.verts[i * 3 + 2] * 1000) / 1000;
        const u = Math.round((mesh.uvs[i * 2] || 0) * 1000) / 1000;
        const v = Math.round((mesh.uvs[i * 2 + 1] || 0) * 1000) / 1000;
        sumVMilli += Math.round(px * 1000) + Math.round(py * 1000) + Math.round(pz * 1000);
        curV.push(`${px},${py},${pz},${u},${v}`);
        if (curV.length >= maxVertsPerSeg || i === vc - 1) {
            vLines.push(curV.join(";"));
            curV = [];
        }
    }

    const fLines = [];
    let sumF = 0;
    let curF = [];
    for (let i = 0; i < fc; i++) {
        const [oa, ob, oc, slot] = mesh.faces[i];
        const a = oa + 1, b = ob + 1, c = oc + 1, m = (slot || 0) % 2;
        sumF += a + b + c;
        curF.push(`${a},${b},${c},${m}`);
        if (curF.length >= maxFacesPerSeg || i === fc - 1) {
            fLines.push(curF.join(";"));
            curF = [];
        }
    }

    const totalSegs = vLines.length + fLines.length;
    const chk = (Math.abs(sumVMilli) + sumF * 13 + vc * 97 + fc * 31) % 65521;
    const rows = [`AST1|HDR|${id}|${vc}|${fc}|${totalSegs}|${chk}`];
    let segIdx = 1;
    for (const vl of vLines) rows.push(`AST1|SEG|${id}|${segIdx++}|V|${vl}`);
    for (const fl of fLines) rows.push(`AST1|SEG|${id}|${segIdx++}|F|${fl}`);
    rows.push(`AST1|END|${id}`);

    return { text: rows.join("\n"), rows, id, vc, fc, totalSegs, chk, bytes: rows.join("\n").length };
}

export function exportTEX1(tex, rawId = "TEX_IMP", pixelsPerSeg = 128) {
    const id = sanitizeId(rawId, "TEX_IMP");
    const { w, h, pixels } = tex;
    const segPayloads = [];
    let sumRgb = 0;
    let cur = [];
    for (let i = 0; i < pixels.length; i++) {
        const pv = Math.round(pixels[i]);
        sumRgb += pv;
        cur.push(String(pv));
        if (cur.length >= pixelsPerSeg || i === pixels.length - 1) {
            segPayloads.push(cur.join(";"));
            cur = [];
        }
    }
    const totalSegs = segPayloads.length;
    const chk = (sumRgb + w * 97 + h * 31) % 65521;
    const rows = [`TEX1|HDR|${id}|${w}|${h}|${totalSegs}|${chk}`];
    segPayloads.forEach((p, idx) => rows.push(`TEX1|SEG|${id}|${idx + 1}|${p}`));
    rows.push(`TEX1|END|${id}`);
    return { text: rows.join("\n"), rows, id, w, h, totalSegs, chk, bytes: rows.join("\n").length };
}

export function exportANM1(anim, rawId = "ANM_IMP", keysPerSeg = 24) {
    const id = sanitizeId(rawId, "ANM_IMP");
    const kfs = anim.keyframes || [];
    const fps = Math.round(anim.fps || 24);
    const type = sanitizeId(anim.type || "KFR", "KFR").slice(0, 4);
    const segPayloads = [];
    let sumMilli = 0;
    let cur = [];

    for (let i = 0; i < kfs.length; i++) {
        const k = kfs[i];
        const kt = Math.round(k.t * 1000) / 1000;
        const px = Math.round(k.px * 1000) / 1000, py = Math.round(k.py * 1000) / 1000, pz = Math.round(k.pz * 1000) / 1000;
        const rx = Math.round(k.rx * 1000) / 1000, ry = Math.round(k.ry * 1000) / 1000, rz = Math.round(k.rz * 1000) / 1000;
        const sx = Math.round((k.sx ?? 1) * 1000) / 1000, sy = Math.round((k.sy ?? 1) * 1000) / 1000, sz = Math.round((k.sz ?? 1) * 1000) / 1000;
        sumMilli += Math.round(kt * 1000) + Math.round(px * 1000) + Math.round(py * 1000) + Math.round(pz * 1000) + Math.round(rx * 1000) + Math.round(ry * 1000) + Math.round(rz * 1000);
        cur.push(`${kt},${px},${py},${pz},${rx},${ry},${rz},${sx},${sy},${sz}`);
        if (cur.length >= keysPerSeg || i === kfs.length - 1) {
            segPayloads.push(cur.join(";"));
            cur = [];
        }
    }
    const chk = (Math.abs(sumMilli) + kfs.length * 53 + fps * 19) % 65521;
    const rows = [`ANM1|HDR|${id}|${type}|${kfs.length}|${fps}|${segPayloads.length}|${chk}`];
    segPayloads.forEach((p, idx) => rows.push(`ANM1|SEG|${id}|${idx + 1}|${p}`));
    rows.push(`ANM1|END|${id}`);
    return { text: rows.join("\n"), rows, id, count: kfs.length, totalSegs: segPayloads.length, chk, bytes: rows.join("\n").length };
}

export function exportFONT1(fontData, rawName = "CUSTOM_FONT") {
    const id = sanitizeId(rawName, "CUSTOM_FONT");
    const rows = [`FONT1|HDR|${id}|4|6`];
    for (const g of fontData.glyphs || []) {
        rows.push(`FONT1|GLYPH|${id}|${g.ch}|${g.strokes}`);
    }
    return { text: rows.join("\n"), rows, id, count: rows.length - 1, bytes: rows.join("\n").length };
}

export function validateExportText(text) {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length === 0) return { ok: false, reason: "Empty output" };
    const hdr = lines[0].split("|");
    if (hdr[0] === "AST1" && hdr[1] === "HDR") {
        const expVc = +hdr[3], expFc = +hdr[4], expSegs = +hdr[5], expChk = +hdr[6];
        let segs = 0, vc = 0, fc = 0, sumV = 0, sumF = 0;
        for (const l of lines.slice(1)) {
            const p = l.split("|");
            if (p[1] === "SEG") {
                segs++;
                const items = p[5].split(";").filter(Boolean);
                if (p[4] === "V") {
                    for (const it of items) {
                        const v = it.split(",").map(Number);
                        vc++; sumV += Math.round(v[0] * 1000) + Math.round(v[1] * 1000) + Math.round(v[2] * 1000);
                    }
                } else {
                    for (const it of items) {
                        const f = it.split(",").map(Number);
                        fc++; sumF += f[0] + f[1] + f[2];
                    }
                }
            }
        }
        const chk = (Math.abs(sumV) + sumF * 13 + vc * 97 + fc * 31) % 65521;
        return { ok: segs === expSegs && vc === expVc && fc === expFc && chk === expChk, chk, segs };
    }
    if (hdr[0] === "TEX1" && hdr[1] === "HDR") {
        const w = +hdr[3], h = +hdr[4], expSegs = +hdr[5], expChk = +hdr[6];
        let segs = 0, sum = 0, count = 0;
        for (const l of lines.slice(1)) {
            const p = l.split("|");
            if (p[1] === "SEG") {
                segs++;
                for (const v of p[4].split(";").filter(Boolean)) {
                    count++; sum += Math.round(Number(v));
                }
            }
        }
        const chk = (sum + w * 97 + h * 31) % 65521;
        return { ok: segs === expSegs && count === w * h && chk === expChk, chk, segs };
    }
    if (hdr[0] === "ANM1" && hdr[1] === "HDR") {
        const expKf = +hdr[4], fps = +hdr[5], expSegs = +hdr[6], expChk = +hdr[7];
        let segs = 0, count = 0, sum = 0;
        for (const l of lines.slice(1)) {
            const p = l.split("|");
            if (p[1] === "SEG") {
                segs++;
                for (const it of p[4].split(";").filter(Boolean)) {
                    const k = it.split(",").map(Number);
                    count++;
                    sum += Math.round(k[0] * 1000) + Math.round(k[1] * 1000) + Math.round(k[2] * 1000) + Math.round(k[3] * 1000) + Math.round(k[4] * 1000) + Math.round(k[5] * 1000) + Math.round(k[6] * 1000);
                }
            }
        }
        const chk = (Math.abs(sum) + expKf * 53 + fps * 19) % 65521;
        return { ok: segs === expSegs && count === expKf && chk === expChk, chk, segs };
    }
    return { ok: hdr[0] === "FONT1" && hdr[1] === "HDR" && lines.length >= 2, chk: 0, segs: lines.length - 1 };
}
