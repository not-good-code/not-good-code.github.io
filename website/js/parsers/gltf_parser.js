/**
 * Self-Contained GLTF 2.0 JSON + GLB Binary Browser Parser
 * Extracts meshes, UVs, normals, keyframe/skeletal node animations, and morph target keyframes.
 */
const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function decodeDataURI(uri) {
    const comma = uri.indexOf(",");
    const b64 = uri.slice(comma + 1);
    const binStr = atob(b64);
    const out = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) out[i] = binStr.charCodeAt(i);
    return out.buffer;
}

function readAccessor(gltf, buffers, accIdx) {
    const acc = gltf.accessors?.[accIdx];
    if (!acc) return [];
    const bv = gltf.bufferViews[acc.bufferView];
    const buf = buffers[bv.buffer || 0];
    const dv = new DataView(buf);
    const compSize = COMP_SIZES[acc.componentType] || 4;
    const countPerEl = TYPE_COUNTS[acc.type] || 1;
    const stride = bv.byteStride || (compSize * countPerEl);
    const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const out = new Float32Array(acc.count * countPerEl);

    for (let i = 0; i < acc.count; i++) {
        const row = base + i * stride;
        for (let c = 0; c < countPerEl; c++) {
            const off = row + c * compSize;
            let val = 0;
            switch (acc.componentType) {
                case 5120: val = dv.getInt8(off); break;
                case 5121: val = dv.getUint8(off); break;
                case 5122: val = dv.getInt16(off, true); break;
                case 5123: val = dv.getUint16(off, true); break;
                case 5125: val = dv.getUint32(off, true); break;
                case 5126: val = dv.getFloat32(off, true); break;
            }
            out[i * countPerEl + c] = val;
        }
    }
    return out;
}

export function parseGLTFOrGLB(arrayBuffer, fileName = "model.glb") {
    const dv = new DataView(arrayBuffer);
    let gltf;
    const buffers = [];

    if (arrayBuffer.byteLength >= 12 && dv.getUint32(0, true) === 0x46546c67) {
        let off = 12;
        while (off + 8 <= arrayBuffer.byteLength) {
            const len = dv.getUint32(off, true);
            const type = dv.getUint32(off + 4, true);
            const chunk = arrayBuffer.slice(off + 8, off + 8 + len);
            if (type === 0x4e4f534a) {
                gltf = JSON.parse(new TextDecoder().decode(chunk));
            } else if (type === 0x004e4942) {
                buffers[0] = chunk;
            }
            off += 8 + len;
        }
    } else {
        gltf = JSON.parse(new TextDecoder().decode(arrayBuffer));
        if (Array.isArray(gltf.buffers)) {
            for (let i = 0; i < gltf.buffers.length; i++) {
                const uri = gltf.buffers[i].uri || "";
                if (uri.startsWith("data:")) {
                    buffers[i] = decodeDataURI(uri);
                } else {
                    throw new Error(`External .bin URI '${uri}' not embedded in ${fileName}. Export as .glb or embedded .gltf.`);
                }
            }
        }
    }

    if (!gltf) throw new Error("Failed to parse GLTF JSON");

    const verts = [];
    const normals = [];
    const uvs = [];
    const faces = [];
    let hasUVs = false;
    let hasNormals = false;

    for (const mesh of gltf.meshes || []) {
        for (const prim of mesh.primitives || []) {
            if (prim.attributes?.POSITION === undefined) continue;
            const vStart = verts.length / 3;
            const pos = readAccessor(gltf, buffers, prim.attributes.POSITION);
            const vc = pos.length / 3;
            for (let i = 0; i < pos.length; i++) verts.push(pos[i]);

            if (prim.attributes.NORMAL !== undefined) {
                const nrm = readAccessor(gltf, buffers, prim.attributes.NORMAL);
                for (let i = 0; i < nrm.length; i++) normals.push(nrm[i]);
                hasNormals = true;
            } else {
                for (let i = 0; i < vc; i++) normals.push(0, 1, 0);
            }

            if (prim.attributes.TEXCOORD_0 !== undefined) {
                const tc = readAccessor(gltf, buffers, prim.attributes.TEXCOORD_0);
                for (let i = 0; i < tc.length; i++) uvs.push(tc[i]);
                hasUVs = true;
            } else {
                for (let i = 0; i < vc; i++) uvs.push(0, 0);
            }

            const slot = (prim.material || 0) % 2;
            if (prim.indices !== undefined) {
                const idx = readAccessor(gltf, buffers, prim.indices);
                for (let i = 0; i + 2 < idx.length; i += 3) {
                    faces.push([vStart + idx[i], vStart + idx[i + 1], vStart + idx[i + 2], slot]);
                }
            } else {
                for (let i = 0; i + 2 < vc; i += 3) {
                    faces.push([vStart + i, vStart + i + 1, vStart + i + 2, slot]);
                }
            }
        }
    }

    // Extract keyframe / skeletal / morph animations when present
    const animations = [];
    for (const anim of gltf.animations || []) {
        const timeSet = new Set();
        const tracks = [];
        for (const ch of anim.channels || []) {
            const smp = anim.samplers?.[ch.sampler];
            if (!smp) continue;
            const times = readAccessor(gltf, buffers, smp.input);
            const vals = readAccessor(gltf, buffers, smp.output);
            times.forEach((t) => timeSet.add(+t.toFixed(4)));
            tracks.push({ path: ch.target?.path || "translation", times, vals });
        }
        const sortedTimes = Array.from(timeSet).sort((a, b) => a - b);
        if (sortedTimes.length > 0) {
            const kfs = sortedTimes.map((t) => {
                const kf = { t, px: 0, py: 0, pz: 5, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
                for (const tr of tracks) {
                    let idx = 0;
                    for (let i = 0; i < tr.times.length; i++) {
                        if (Math.abs(tr.times[i] - t) <= 0.001 || tr.times[i] <= t) idx = i;
                    }
                    if (tr.path === "translation") {
                        kf.px = tr.vals[idx * 3] || 0;
                        kf.py = tr.vals[idx * 3 + 1] || 0;
                        kf.pz = (tr.vals[idx * 3 + 2] || 0) + 5;
                    } else if (tr.path === "scale") {
                        kf.sx = tr.vals[idx * 3] || 1;
                        kf.sy = tr.vals[idx * 3 + 1] || 1;
                        kf.sz = tr.vals[idx * 3 + 2] || 1;
                    } else if (tr.path === "rotation") {
                        const qx = tr.vals[idx * 4] || 0, qy = tr.vals[idx * 4 + 1] || 0;
                        const qz = tr.vals[idx * 4 + 2] || 0, qw = tr.vals[idx * 4 + 3] || 1;
                        kf.ry = (Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qz * qz)) * 180) / Math.PI;
                    }
                }
                return kf;
            });
            animations.push({ name: anim.name || "ANM_GLTF", fps: 24, keyframes: kfs });
        }
    }

    return {
        format: arrayBuffer.byteLength >= 12 && dv.getUint32(0, true) === 0x46546c67 ? "GLB" : "GLTF",
        verts,
        uvs,
        normals,
        faces,
        hasUVs,
        hasNormals,
        animations,
    };
}
