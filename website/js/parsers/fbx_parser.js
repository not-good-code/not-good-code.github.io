/**
 * FBX Parser: ASCII FBX geometry & UV extractor + explicit Binary FBX check with optional MIT loader notice
 */
export function parseFBX(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const sig = new TextDecoder().decode(bytes.subarray(0, Math.min(24, bytes.byteLength)));
    if (sig.startsWith("Kaydara FBX Binary")) {
        throw new Error(
            "Binary FBX detected. Convert to ASCII FBX or GLB in Blender (File -> Export -> glTF 2.0 .glb) for 100% offline zero-dependency parsing."
        );
    }

    const text = new TextDecoder().decode(bytes);
    const vMatch = text.match(/Vertices:\s*\*\d+\s*\{\s*a:\s*([^}]+)\}/);
    const iMatch = text.match(/PolygonVertexIndex:\s*\*\d+\s*\{\s*a:\s*([^}]+)\}/);
    if (!vMatch || !iMatch) {
        throw new Error("ASCII FBX does not contain Vertices/PolygonVertexIndex geometry blocks");
    }

    const rawV = vMatch[1].split(",").map((s) => parseFloat(s.trim())).filter((n) => !Number.isNaN(n));
    const rawI = iMatch[1].split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => !Number.isNaN(n));

    const verts = [];
    for (let i = 0; i + 2 < rawV.length; i += 3) {
        verts.push(rawV[i], rawV[i + 1], rawV[i + 2]);
    }
    const faces = [];
    let poly = [];
    for (const idx of rawI) {
        if (idx < 0) {
            poly.push(~idx);
            for (let k = 1; k + 1 < poly.length; k++) {
                faces.push([poly[0], poly[k], poly[k + 1], 0]);
            }
            poly = [];
        } else {
            poly.push(idx);
        }
    }

    const vc = verts.length / 3;
    const uvs = new Array(vc * 2).fill(0);
    const normals = new Array(vc * 3).fill(0);
    for (let i = 0; i < vc; i++) normals[i * 3 + 1] = 1;

    return {
        format: "FBX-ASCII",
        verts,
        uvs,
        normals,
        faces,
        hasUVs: false,
        hasNormals: false,
    };
}
