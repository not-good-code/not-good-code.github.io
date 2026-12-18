/**
 * Binary & ASCII STL Browser Parser with epsilon vertex welding
 */
export function parseSTL(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    let isBinary = false;
    if (bytes.byteLength >= 84) {
        const triCount = dv.getUint32(80, true);
        const expectedLen = 84 + triCount * 50;
        if (expectedLen === bytes.byteLength) {
            isBinary = true;
        }
    }
    if (!isBinary) {
        const header = new TextDecoder().decode(bytes.subarray(0, Math.min(256, bytes.byteLength))).trimStart();
        isBinary = !header.startsWith("solid") || header.indexOf("facet") === -1;
    }

    const verts = [];
    const normals = [];
    const faces = [];
    const weldMap = new Map();

    function weld(x, y, z, nx, ny, nz) {
        const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
        const hit = weldMap.get(key);
        if (hit !== undefined) return hit;
        const idx = verts.length / 3;
        verts.push(x, y, z);
        normals.push(nx, ny, nz);
        weldMap.set(key, idx);
        return idx;
    }

    if (isBinary && bytes.byteLength >= 84) {
        const count = dv.getUint32(80, true);
        let off = 84;
        for (let i = 0; i < count && off + 50 <= bytes.byteLength; i++, off += 50) {
            const nx = dv.getFloat32(off, true);
            const ny = dv.getFloat32(off + 4, true);
            const nz = dv.getFloat32(off + 8, true);
            const a = weld(dv.getFloat32(off + 12, true), dv.getFloat32(off + 16, true), dv.getFloat32(off + 20, true), nx, ny, nz);
            const b = weld(dv.getFloat32(off + 24, true), dv.getFloat32(off + 28, true), dv.getFloat32(off + 32, true), nx, ny, nz);
            const c = weld(dv.getFloat32(off + 36, true), dv.getFloat32(off + 40, true), dv.getFloat32(off + 44, true), nx, ny, nz);
            faces.push([a, b, c, 0]);
        }
    } else {
        const text = new TextDecoder().decode(bytes);
        let curN = [0, 1, 0];
        let tri = [];
        for (const raw of text.split(/\r?\n/)) {
            const line = raw.trim();
            if (line.startsWith("facet normal")) {
                const p = line.split(/\s+/);
                curN = [parseFloat(p[2]) || 0, parseFloat(p[3]) || 1, parseFloat(p[4]) || 0];
                tri = [];
            } else if (line.startsWith("vertex")) {
                const p = line.split(/\s+/);
                tri.push(weld(parseFloat(p[1]) || 0, parseFloat(p[2]) || 0, parseFloat(p[3]) || 0, curN[0], curN[1], curN[2]));
                if (tri.length === 3) {
                    faces.push([tri[0], tri[1], tri[2], 0]);
                    tri = [];
                }
            }
        }
    }

    const uvs = new Array((verts.length / 3) * 2).fill(0);
    return {
        format: isBinary ? "STL-BIN" : "STL-ASCII",
        verts,
        uvs,
        normals,
        faces,
        hasUVs: false,
        hasNormals: normals.length > 0,
    };
}
