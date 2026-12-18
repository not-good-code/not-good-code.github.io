/**
 * Wavefront OBJ (+ optional MTL Kd color lookup) Browser Parser
 * Triangulates quads/n-gons via triangle fan, resolves negative indices, preserves UVs & normals.
 */
export function parseMTL(mtlText) {
    const mats = {};
    let cur = null;
    for (const rawLine of mtlText.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const parts = line.split(/\s+/);
        if (parts[0] === "newmtl" && parts[1]) {
            cur = parts[1];
            mats[cur] = { name: cur, slot: Object.keys(mats).length % 2 };
        } else if (cur && parts[0] === "Kd" && parts.length >= 4) {
            const r = Math.round(Math.min(1, Math.max(0, parseFloat(parts[1]))) * 255);
            const g = Math.round(Math.min(1, Math.max(0, parseFloat(parts[2]))) * 255);
            const b = Math.round(Math.min(1, Math.max(0, parseFloat(parts[3]))) * 255);
            mats[cur].color = (r << 16) | (g << 8) | b;
        }
    }
    return mats;
}

export function parseOBJ(text, mtlText = "") {
    const rawV = [];
    const rawUV = [];
    const rawN = [];
    const verts = [];
    const uvs = [];
    const normals = [];
    const faces = [];
    const vertMap = new Map();
    const materials = mtlText ? parseMTL(mtlText) : {};
    let activeSlot = 0;

    function resolveIdx(token, len) {
        const n = parseInt(token, 10);
        if (Number.isNaN(n)) return -1;
        return n < 0 ? len + n : n - 1;
    }

    function internVertex(tok) {
        const key = tok + "|" + activeSlot;
        const cached = vertMap.get(key);
        if (cached !== undefined) return cached;

        const segs = tok.split("/");
        const vi = resolveIdx(segs[0], rawV.length);
        const ti = segs[1] ? resolveIdx(segs[1], rawUV.length) : -1;
        const ni = segs[2] ? resolveIdx(segs[2], rawN.length) : -1;

        const pos = rawV[vi] || [0, 0, 0];
        const uv = ti >= 0 && rawUV[ti] ? rawUV[ti] : [0, 0];
        const nrm = ni >= 0 && rawN[ni] ? rawN[ni] : [0, 1, 0];

        const outIdx = verts.length / 3;
        verts.push(pos[0], pos[1], pos[2]);
        uvs.push(uv[0], uv[1]);
        normals.push(nrm[0], nrm[1], nrm[2]);
        vertMap.set(key, outIdx);
        return outIdx;
    }

    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const parts = line.split(/\s+/);
        const op = parts[0];
        if (op === "v" && parts.length >= 4) {
            rawV.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0]);
        } else if (op === "vt" && parts.length >= 3) {
            rawUV.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0]);
        } else if (op === "vn" && parts.length >= 4) {
            rawN.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0]);
        } else if (op === "usemtl" && parts[1]) {
            if (materials[parts[1]]) {
                activeSlot = materials[parts[1]].slot;
            } else {
                activeSlot = (activeSlot + 1) % 2;
            }
        } else if (op === "f" && parts.length >= 4) {
            const poly = [];
            for (let i = 1; i < parts.length; i++) {
                poly.push(internVertex(parts[i]));
            }
            for (let i = 1; i + 1 < poly.length; i++) {
                faces.push([poly[0], poly[i], poly[i + 1], activeSlot]);
            }
        }
    }

    return {
        format: "OBJ",
        verts,
        uvs,
        normals,
        faces,
        hasUVs: rawUV.length > 0,
        hasNormals: rawN.length > 0,
        materials: Object.values(materials),
    };
}
