/**
 * Browser Geometry Processing:
 * Normalization, Smooth Normals, Planar UV Gen, Spatial Vertex Clustering Simplification,
 * Auto LOD0/LOD1/LOD2 Generation, Multi-Mesh Merging & Scratch Validation Reporting.
 */
export function cloneMesh(m) {
    return {
        format: m.format || "CUSTOM",
        verts: m.verts.slice(),
        uvs: m.uvs.slice(),
        normals: m.normals.slice(),
        faces: m.faces.map((f) => [f[0], f[1], f[2], f[3] || 0]),
        hasUVs: !!m.hasUVs,
        hasNormals: !!m.hasNormals,
    };
}

export function getBounds(verts) {
    if (verts.length < 3) return { min: [0, 0, 0], max: [0, 0, 0], size: [1, 1, 1], center: [0, 0, 0] };
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < verts.length; i += 3) {
        const x = verts[i], y = verts[i + 1], z = verts[i + 2];
        if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
    }
    return {
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
        center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
        size: [Math.max(1e-5, maxX - minX), Math.max(1e-5, maxY - minY), Math.max(1e-5, maxZ - minZ)],
    };
}

export function normalizeMesh(mesh, targetRadius = 1.0) {
    const out = cloneMesh(mesh);
    const b = getBounds(out.verts);
    const maxDim = Math.max(b.size[0], b.size[1], b.size[2]);
    const scale = (targetRadius * 1.4) / Math.max(1e-5, maxDim);
    for (let i = 0; i < out.verts.length; i += 3) {
        out.verts[i] = (out.verts[i] - b.center[0]) * scale;
        out.verts[i + 1] = (out.verts[i + 1] - b.center[1]) * scale;
        out.verts[i + 2] = (out.verts[i + 2] - b.center[2]) * scale;
    }
    return out;
}

export function computeNormals(mesh) {
    const out = cloneMesh(mesh);
    const vc = out.verts.length / 3;
    const acc = new Float32Array(vc * 3);
    for (const [a, b, c] of out.faces) {
        const ax = out.verts[a * 3], ay = out.verts[a * 3 + 1], az = out.verts[a * 3 + 2];
        const bx = out.verts[b * 3] - ax, by = out.verts[b * 3 + 1] - ay, bz = out.verts[b * 3 + 2] - az;
        const cx = out.verts[c * 3] - ax, cy = out.verts[c * 3 + 1] - ay, cz = out.verts[c * 3 + 2] - az;
        const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
        for (const v of [a, b, c]) {
            acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz;
        }
    }
    for (let i = 0; i < vc; i++) {
        const nx = acc[i * 3], ny = acc[i * 3 + 1], nz = acc[i * 3 + 2];
        const l = Math.hypot(nx, ny, nz) || 1;
        out.normals[i * 3] = nx / l;
        out.normals[i * 3 + 1] = ny / l;
        out.normals[i * 3 + 2] = nz / l;
    }
    out.hasNormals = true;
    return out;
}

export function generatePlanarUVs(mesh) {
    const out = cloneMesh(mesh);
    const b = getBounds(out.verts);
    const vc = out.verts.length / 3;
    for (let i = 0; i < vc; i++) {
        const u = (out.verts[i * 3] - b.min[0]) / b.size[0];
        const v = (out.verts[i * 3 + 1] - b.min[1]) / b.size[1];
        out.uvs[i * 2] = Math.max(0, Math.min(1, u));
        out.uvs[i * 2 + 1] = Math.max(0, Math.min(1, v));
    }
    out.hasUVs = true;
    return out;
}

/**
 * Spatial Grid Vertex-Clustering Polygon Reduction
 * cellRatio in (0.01 .. 0.35): higher values reduce triangles more aggressively.
 */
export function simplifyMesh(mesh, cellRatio = 0.08) {
    if (cellRatio <= 0.001 || mesh.faces.length <= 12) return cloneMesh(mesh);
    const b = getBounds(mesh.verts);
    const maxDim = Math.max(b.size[0], b.size[1], b.size[2]);
    const cell = Math.max(1e-4, maxDim * cellRatio);

    const clusterMap = new Map();
    const remap = new Int32Array(mesh.verts.length / 3);
    const sums = [];

    for (let i = 0; i < mesh.verts.length / 3; i++) {
        const x = mesh.verts[i * 3], y = mesh.verts[i * 3 + 1], z = mesh.verts[i * 3 + 2];
        const gx = Math.floor((x - b.min[0]) / cell);
        const gy = Math.floor((y - b.min[1]) / cell);
        const gz = Math.floor((z - b.min[2]) / cell);
        const key = `${gx},${gy},${gz}`;
        let cid = clusterMap.get(key);
        if (cid === undefined) {
            cid = sums.length;
            clusterMap.set(key, cid);
            sums.push({ x: 0, y: 0, z: 0, u: 0, v: 0, n: 0 });
        }
        const s = sums[cid];
        s.x += x; s.y += y; s.z += z;
        s.u += mesh.uvs[i * 2] || 0;
        s.v += mesh.uvs[i * 2 + 1] || 0;
        s.n++;
        remap[i] = cid;
    }

    const verts = [], uvs = [], normals = [];
    for (const s of sums) {
        verts.push(s.x / s.n, s.y / s.n, s.z / s.n);
        uvs.push(s.u / s.n, s.v / s.n);
        normals.push(0, 1, 0);
    }

    const seenTris = new Set();
    const faces = [];
    for (const [oa, ob, oc, slot] of mesh.faces) {
        const a = remap[oa], b2 = remap[ob], c = remap[oc];
        if (a === b2 || b2 === c || c === a) continue;
        const tkey = [a, b2, c].slice().sort((p, q) => p - q).join(",") + "|" + (slot || 0);
        if (!seenTris.has(tkey)) {
            seenTris.add(tkey);
            faces.push([a, b2, c, slot || 0]);
        }
    }

    return computeNormals({ format: mesh.format, verts, uvs, normals, faces, hasUVs: mesh.hasUVs, hasNormals: true });
}

export function generateLODs(mesh) {
    const lod0 = cloneMesh(mesh);
    const lod1 = simplifyMesh(lod0, 0.08);
    const lod2 = simplifyMesh(lod0, 0.18);
    return { lod0, lod1, lod2 };
}

export function mergeMeshes(meshes) {
    const verts = [], uvs = [], normals = [], faces = [];
    let vOff = 0;
    for (const m of meshes) {
        verts.push(...m.verts);
        uvs.push(...m.uvs);
        normals.push(...m.normals);
        for (const [a, b, c, slot] of m.faces) {
            faces.push([a + vOff, b + vOff, c + vOff, slot || 0]);
        }
        vOff += m.verts.length / 3;
    }
    return { format: "MERGED", verts, uvs, normals, faces, hasUVs: true, hasNormals: true };
}

export function validateGeometry(mesh) {
    const vc = mesh.verts.length / 3;
    let degenerate = 0, outOfRange = 0, nanCount = 0;
    for (const val of mesh.verts) {
        if (!Number.isFinite(val)) nanCount++;
    }
    for (const [a, b, c] of mesh.faces) {
        if (a < 0 || b < 0 || c < 0 || a >= vc || b >= vc || c >= vc) {
            outOfRange++;
        } else if (a === b || b === c || c === a) {
            degenerate++;
        }
    }
    return {
        valid: nanCount === 0 && outOfRange === 0 && vc > 0 && mesh.faces.length > 0,
        vertexCount: vc,
        faceCount: mesh.faces.length,
        degenerateFaces: degenerate,
        outOfRangeIndices: outOfRange,
        nanValues: nanCount,
    };
}
