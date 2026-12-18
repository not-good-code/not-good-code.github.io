// GENERATED FILE — DO NOT EDIT DIRECTLY.
// Rebuild with: node converter/build_bundle.mjs
(function () {
"use strict";

// === js/parsers/obj_parser.js ===
/**
 * Wavefront OBJ (+ optional MTL Kd color lookup) Browser Parser
 * Triangulates quads/n-gons via triangle fan, resolves negative indices, preserves UVs & normals.
 */
function parseMTL(mtlText) {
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

function parseOBJ(text, mtlText = "") {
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

// === js/parsers/stl_parser.js ===
/**
 * Binary & ASCII STL Browser Parser with epsilon vertex welding
 */
function parseSTL(arrayBuffer) {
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

// === js/parsers/ply_parser.js ===
/**
 * ASCII & Binary Little-Endian PLY Browser Parser
 */
const PLY_SIZES = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };

function readPLYProp(dv, off, type, le) {
    switch (type) {
        case "char": case "int8": return [dv.getInt8(off), 1];
        case "uchar": case "uint8": return [dv.getUint8(off), 1];
        case "short": case "int16": return [dv.getInt16(off, le), 2];
        case "ushort": case "uint16": return [dv.getUint16(off, le), 2];
        case "int": case "int32": return [dv.getInt32(off, le), 4];
        case "uint": case "uint32": return [dv.getUint32(off, le), 4];
        case "float": case "float32": return [dv.getFloat32(off, le), 4];
        case "double": case "float64": return [dv.getFloat64(off, le), 8];
        default: return [0, PLY_SIZES[type] || 4];
    }
}

function parsePLY(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const fullText = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.byteLength, 65536)));
    const endIdx = fullText.indexOf("end_header");
    if (endIdx < 0) throw new Error("Invalid PLY: missing end_header");

    let headerEndByte = endIdx + "end_header".length;
    while (headerEndByte < bytes.length && (bytes[headerEndByte] === 13 || bytes[headerEndByte] === 10)) {
        headerEndByte++;
    }

    const headerLines = fullText.slice(0, endIdx).split(/\r?\n/);
    let format = "ascii";
    let vertexCount = 0;
    let faceCount = 0;
    let curEl = "";
    const vertexProps = [];
    const faceListTypes = { countType: "uchar", idxType: "int" };

    for (const raw of headerLines) {
        const p = raw.trim().split(/\s+/);
        if (p[0] === "format") format = p[1];
        else if (p[0] === "element") {
            curEl = p[1];
            if (curEl === "vertex") vertexCount = parseInt(p[2], 10) || 0;
            else if (curEl === "face") faceCount = parseInt(p[2], 10) || 0;
        } else if (p[0] === "property") {
            if (curEl === "vertex") vertexProps.push({ type: p[1], name: p[2] });
            else if (curEl === "face" && p[1] === "list") {
                faceListTypes.countType = p[2];
                faceListTypes.idxType = p[3];
            }
        }
    }

    const verts = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const faces = [];
    let hasUV = false;
    let hasN = false;

    if (format === "ascii") {
        const body = new TextDecoder().decode(bytes.subarray(headerEndByte)).trim().split(/\r?\n/);
        let linePtr = 0;
        const propNames = vertexProps.map((p) => p.name);
        const ix = propNames.indexOf("x"), iy = propNames.indexOf("y"), iz = propNames.indexOf("z");
        const inx = propNames.indexOf("nx"), iny = propNames.indexOf("ny"), inz = propNames.indexOf("nz");
        const iu = propNames.indexOf("s") >= 0 ? propNames.indexOf("s") : propNames.indexOf("u");
        const iv = propNames.indexOf("t") >= 0 ? propNames.indexOf("t") : propNames.indexOf("v");
        hasN = inx >= 0 && iny >= 0 && inz >= 0;
        hasUV = iu >= 0 && iv >= 0;

        for (let i = 0; i < vertexCount && linePtr < body.length; i++, linePtr++) {
            const p = body[linePtr].trim().split(/\s+/).map(Number);
            verts.push(p[ix] || 0, p[iy] || 0, p[iz] || 0);
            normals.push(hasN ? p[inx] : 0, hasN ? p[iny] : 1, hasN ? p[inz] : 0);
            uvs.push(hasUV ? p[iu] : 0, hasUV ? p[iv] : 0);
        }
        for (let i = 0; i < faceCount && linePtr < body.length; i++, linePtr++) {
            const p = body[linePtr].trim().split(/\s+/).map((x) => parseInt(x, 10));
            const n = p[0] || 0;
            for (let k = 1; k + 1 < n; k++) {
                faces.push([p[1], p[1 + k], p[2 + k], 0]);
            }
        }
    } else {
        const le = format === "binary_little_endian";
        const dv = new DataView(arrayBuffer);
        let off = headerEndByte;
        for (let i = 0; i < vertexCount; i++) {
            let x = 0, y = 0, z = 0, nx = 0, ny = 1, nz = 0, u = 0, v = 0, r = 255, g = 255, b = 255;
            for (const prop of vertexProps) {
                const [val, sz] = readPLYProp(dv, off, prop.type, le);
                off += sz;
                if (prop.name === "x") x = val;
                else if (prop.name === "y") y = val;
                else if (prop.name === "z") z = val;
                else if (prop.name === "nx") { nx = val; hasN = true; }
                else if (prop.name === "ny") ny = val;
                else if (prop.name === "nz") nz = val;
                else if (prop.name === "s" || prop.name === "u") { u = val; hasUV = true; }
                else if (prop.name === "t" || prop.name === "v") v = val;
                else if (prop.name === "red") r = val;
                else if (prop.name === "green") g = val;
                else if (prop.name === "blue") b = val;
            }
            verts.push(x, y, z);
            normals.push(nx, ny, nz);
            uvs.push(u, v);
            colors.push(r, g, b);
        }
        for (let i = 0; i < faceCount && off < bytes.byteLength; i++) {
            const [n, csz] = readPLYProp(dv, off, faceListTypes.countType, le);
            off += csz;
            const poly = [];
            for (let j = 0; j < n; j++) {
                const [idx, isz] = readPLYProp(dv, off, faceListTypes.idxType, le);
                off += isz;
                poly.push(idx);
            }
            for (let k = 1; k + 1 < poly.length; k++) {
                faces.push([poly[0], poly[k], poly[k + 1], 0]);
            }
        }
    }

    return {
        format: "PLY-" + format.toUpperCase(),
        verts,
        uvs,
        normals,
        colors,
        faces,
        hasUVs: hasUV,
        hasNormals: hasN,
    };
}

// === js/parsers/gltf_parser.js ===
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

function parseGLTFOrGLB(arrayBuffer, fileName = "model.glb") {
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

// === js/parsers/fbx_parser.js ===
/**
 * FBX Parser: ASCII FBX geometry & UV extractor + explicit Binary FBX check with optional MIT loader notice
 */
function parseFBX(arrayBuffer) {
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

// === js/mesh_ops.js ===
/**
 * Browser Geometry Processing:
 * Normalization, Smooth Normals, Planar UV Gen, Spatial Vertex Clustering Simplification,
 * Auto LOD0/LOD1/LOD2 Generation, Multi-Mesh Merging & Scratch Validation Reporting.
 */
function cloneMesh(m) {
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

function getBounds(verts) {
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

function normalizeMesh(mesh, targetRadius = 1.0) {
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

function computeNormals(mesh) {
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

function generatePlanarUVs(mesh) {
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
function simplifyMesh(mesh, cellRatio = 0.08) {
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

function generateLODs(mesh) {
    const lod0 = cloneMesh(mesh);
    const lod1 = simplifyMesh(lod0, 0.08);
    const lod2 = simplifyMesh(lod0, 0.18);
    return { lod0, lod1, lod2 };
}

function mergeMeshes(meshes) {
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

function validateGeometry(mesh) {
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

// === js/texture_ops.js ===
/**
 * Browser Texture Resampler & Sample Technical Texture Generator -> TEX1 Segmented RGB24
 */
function resampleCanvasPixels(rgbaData, srcW, srcH, dstW, dstH) {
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

function generateSampleTexture(w = 16, h = 16) {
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

// === js/anim_ops.js ===
/**
 * Browser Keyframe / Skeletal / Camera / Vertex Animation Compressor -> ANM1
 */
function pruneKeyframes(keyframes, posEps = 0.01, rotEps = 1.0) {
    if (!keyframes || keyframes.length <= 2) return keyframes || [];
    const out = [keyframes[0]];
    for (let i = 1; i + 1 < keyframes.length; i++) {
        const prev = out[out.length - 1];
        const cur = keyframes[i];
        const dp = Math.abs(cur.px - prev.px) + Math.abs(cur.py - prev.py) + Math.abs(cur.pz - prev.pz);
        const dr = Math.abs(cur.rx - prev.rx) + Math.abs(cur.ry - prev.ry) + Math.abs(cur.rz - prev.rz);
        if (dp >= posEps || dr >= rotEps) {
            out.push(cur);
        }
    }
    out.push(keyframes[keyframes.length - 1]);
    return out;
}

function generateSampleAnimation(type = "KFR") {
    const keyframes = [];
    const steps = 17;
    const duration = 2.0;
    for (let i = 0; i < steps; i++) {
        const frac = i / (steps - 1);
        const t = +(frac * duration).toFixed(3);
        const ang = frac * 360;
        const rad = (ang * Math.PI) / 180;
        keyframes.push({
            t,
            px: +(Math.sin(rad) * 0.25).toFixed(3),
            py: +(Math.sin(rad) * 0.35).toFixed(3),
            pz: 5.0,
            rx: type === "CAM" ? -12 : 0,
            ry: +ang.toFixed(1),
            rz: 0,
            sx: 1, sy: 1, sz: 1,
        });
    }
    return { type, fps: 24, keyframes };
}

// === js/font_ops.js ===
/**
 * Browser TTF / OTF Font Converter -> Compact FONT1 (0..4 x 0..6 Stroke Segments)
 * Reads SFNT cmap + glyf true contours (and supports FontFace + raster outline trace in browser).
 */
const BUILTIN_4X6_FONT = {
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

function parseTTFOrOTF(arrayBuffer, charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#") {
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

function generateSampleFont(charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#") {
    const glyphs = (charset || "ABC").split("").filter((c) => c !== " ").map((ch) => ({
        ch,
        strokes: BUILTIN_4X6_FONT[ch.toUpperCase()] || BUILTIN_4X6_FONT[ch] || "0105054545414101",
    }));
    return { format: "4x6-VECTOR", glyphs };
}

async function loadFontWithCanvas(arrayBuffer, charset) {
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

// === js/exporter.js ===
/**
 * Segmented Checksummed Engine Archive Exporters & Roundtrip Validators
 * Mirrors source/shared/core/asset_import.gs & source/shared/textures/texture_manager.gs bit-for-bit.
 */
function sanitizeId(id, fallback = "IMP_ASSET") {
    const cleaned = String(id || fallback).toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 24);
    return cleaned || fallback;
}

function exportAST1(mesh, rawId = "IMP_MESH", maxVertsPerSeg = 40, maxFacesPerSeg = 50) {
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

function exportTEX1(tex, rawId = "TEX_IMP", pixelsPerSeg = 128) {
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

function exportANM1(anim, rawId = "ANM_IMP", keysPerSeg = 24) {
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

function exportFONT1(fontData, rawName = "CUSTOM_FONT") {
    const id = sanitizeId(rawName, "CUSTOM_FONT");
    const rows = [`FONT1|HDR|${id}|4|6`];
    for (const g of fontData.glyphs || []) {
        rows.push(`FONT1|GLYPH|${id}|${g.ch}|${g.strokes}`);
    }
    return { text: rows.join("\n"), rows, id, count: rows.length - 1, bytes: rows.join("\n").length };
}

function validateExportText(text) {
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

// === js/preview3d.js ===
/**
 * Zero-Dependency Interactive HTML5 Canvas 3D Turntable / Texture / Font Previewer
 */
class PreviewViewport {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");
        this.yaw = 0.5;
        this.pitch = -0.35;
        this.zoom = 2.6;
        this.mode = "solid"; // solid | wire | uv
        this.mesh = null;
        this.tex = null;
        this.font = null;
        this.animPose = null;
        this.spin = false;

        let dragging = false, lx = 0, ly = 0;
        canvas.addEventListener("pointerdown", (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
        window.addEventListener("pointerup", () => { dragging = false; });
        window.addEventListener("pointermove", (e) => {
            if (!dragging) return;
            this.yaw += (e.clientX - lx) * 0.01;
            this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + (e.clientY - ly) * 0.01));
            lx = e.clientX; ly = e.clientY;
        });
        canvas.addEventListener("wheel", (e) => {
            e.preventDefault();
            this.zoom = Math.max(1.2, Math.min(8.0, this.zoom + e.deltaY * 0.002));
        }, { passive: false });
    }

    _projectPoint(wx, wy, wz, cy, sy, cp, sp, w, h, fov) {
        const x1 = wx * cy - wz * sy;
        const z1 = wx * sy + wz * cy;
        const y2 = wy * cp - z1 * sp;
        const z2 = wy * sp + z1 * cp + this.zoom;
        const zSafe = Math.max(0.2, z2);
        return [w * 0.5 + (x1 * fov) / zSafe, h * 0.5 - (y2 * fov) / zSafe, z2];
    }

    render(dt = 0.016) {
        const ctx = this.ctx;
        const w = this.canvas.width, h = this.canvas.height;
        ctx.fillStyle = "#0a0a0a";
        ctx.fillRect(0, 0, w, h);

        if (this.spin) this.yaw += dt * 0.7;

        if (this.tex) {
            const pad = 24, sz = Math.min(w, h) - pad * 2;
            const cw = sz / this.tex.w, ch = sz / this.tex.h;
            for (let y = 0; y < this.tex.h; y++) {
                for (let x = 0; x < this.tex.w; x++) {
                    const rgb = this.tex.pixels[y * this.tex.w + x];
                    ctx.fillStyle = `#${rgb.toString(16).padStart(6, "0")}`;
                    ctx.fillRect((w - sz) / 2 + x * cw, (h - sz) / 2 + (this.tex.h - 1 - y) * ch, Math.ceil(cw), Math.ceil(ch));
                }
            }
            return;
        }

        if (this.font) {
            // Top specimen banner (shows loaded TTF/OTF FontFace when imported, else vector engine specimen)
            ctx.fillStyle = "#141414";
            ctx.fillRect(16, 12, w - 32, 34);
            ctx.strokeStyle = "#2e2e2e";
            ctx.lineWidth = 1;
            ctx.strokeRect(16, 12, w - 32, 34);

            ctx.fillStyle = "#f2f2f2";
            ctx.font = this.font.fontFamily ? `18px "${this.font.fontFamily}", sans-serif` : "13px ui-monospace, monospace";
            ctx.fillText(this.font.fontFamily ? "Live Specimen: ABCDEFG abcdefg 0123456789 @#~" : `4x6 Engine Vector Strokes (${this.font.glyphs.length} glyphs)`, 26, 34);

            const cols = 10, cell = 46, ox = 22, oy = 56;
            this.font.glyphs.slice(0, 50).forEach((g, idx) => {
                const gx = ox + (idx % cols) * cell, gy = oy + Math.floor(idx / cols) * cell;
                ctx.strokeStyle = "#262626";
                ctx.lineWidth = 1;
                ctx.strokeRect(gx, gy, cell - 4, cell - 4);
                ctx.fillStyle = "#7a7a7a";
                ctx.font = "10px ui-monospace, monospace";
                ctx.fillText(g.ch, gx + 4, gy + 11);

                const sx = (cell - 18) / 4, sy = (cell - 20) / 6;
                const px0 = gx + 10, py0 = gy + 13;
                ctx.strokeStyle = "#f2f2f2";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                for (let k = 0; k + 3 < g.strokes.length; k += 4) {
                    const x1 = Number(g.strokes[k]) * sx, y1 = (6 - Number(g.strokes[k + 1])) * sy;
                    const x2 = Number(g.strokes[k + 2]) * sx, y2 = (6 - Number(g.strokes[k + 3])) * sy;
                    ctx.moveTo(px0 + x1, py0 + y1);
                    ctx.lineTo(px0 + x2, py0 + y2);
                }
                ctx.stroke();
            });
            return;
        }

        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
        const fov = w * 0.72;

        // Subtle perspective ground reference grid
        ctx.strokeStyle = "#1c1c1c";
        ctx.lineWidth = 1;
        ctx.beginPath();
        const gY = -0.55;
        for (let g = -2; g <= 2; g++) {
            const cVal = g * 0.45;
            const [ax, ay, az] = this._projectPoint(-0.9, gY, cVal, cy, sy, cp, sp, w, h, fov);
            const [bx, by, bz] = this._projectPoint(0.9, gY, cVal, cy, sy, cp, sp, w, h, fov);
            if (az > 0.25 && bz > 0.25) {
                ctx.moveTo(ax, ay);
                ctx.lineTo(bx, by);
            }
            const [cx0, cy0, cz0] = this._projectPoint(cVal, gY, -0.9, cy, sy, cp, sp, w, h, fov);
            const [dx0, dy0, dz0] = this._projectPoint(cVal, gY, 0.9, cy, sy, cp, sp, w, h, fov);
            if (cz0 > 0.25 && dz0 > 0.25) {
                ctx.moveTo(cx0, cy0);
                ctx.lineTo(dx0, dy0);
            }
        }
        ctx.stroke();

        if (!this.mesh) return;
        const m = this.mesh;
        const vc = m.verts.length / 3;
        const wxArr = new Float32Array(vc), wyArr = new Float32Array(vc), wzArr = new Float32Array(vc);
        const projX = new Float32Array(vc), projY = new Float32Array(vc), viewZ = new Float32Array(vc);
        const ryOff = this.animPose ? (this.animPose.ry * Math.PI) / 180 : 0;
        const pxOff = this.animPose ? (this.animPose.px || 0) : 0;
        const pyOff = this.animPose ? this.animPose.py : 0;
        const cr = Math.cos(ryOff), sr = Math.sin(ryOff);

        for (let i = 0; i < vc; i++) {
            const lx = m.verts[i * 3], ly = m.verts[i * 3 + 1], lz = m.verts[i * 3 + 2];
            const wx = lx * cr + lz * sr + pxOff, wy = ly + pyOff, wz = -lx * sr + lz * cr;
            wxArr[i] = wx; wyArr[i] = wy; wzArr[i] = wz;
            const [px, py, pz] = this._projectPoint(wx, wy, wz, cy, sy, cp, sp, w, h, fov);
            projX[i] = px;
            projY[i] = py;
            viewZ[i] = pz;
        }

        // Key light direction (normalized)
        const lx = 0.45, ly = 0.78, lz = 0.43;

        const tris = m.faces.map((f) => ({
            a: f[0], b: f[1], c: f[2], slot: f[3] || 0,
            z: (viewZ[f[0]] + viewZ[f[1]] + viewZ[f[2]]) / 3,
        })).sort((p, q) => q.z - p.z);

        for (const t of tris) {
            if (t.z <= 0.25) continue;
            const ax = projX[t.a], ay = projY[t.a], bx = projX[t.b], by = projY[t.b], cx = projX[t.c], cy2 = projY[t.c];
            if (this.mode !== "wire") {
                const ux = wxArr[t.b] - wxArr[t.a], uy = wyArr[t.b] - wyArr[t.a], uz = wzArr[t.b] - wzArr[t.a];
                const vx = wxArr[t.c] - wxArr[t.a], vy = wyArr[t.c] - wyArr[t.a], vz = wzArr[t.c] - wzArr[t.a];
                const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                const nl = Math.hypot(nx, ny, nz) || 1;
                const ndotl = Math.abs((nx * lx + ny * ly + nz * lz) / nl);
                const shade = Math.min(1, Math.max(0.28, 0.32 + 0.68 * ndotl));

                if (this.mode === "uv") {
                    const u = m.uvs[t.a * 2] || 0;
                    const v = m.uvs[t.a * 2 + 1] || 0;
                    ctx.fillStyle = `rgb(${Math.round(55 + u * 175)},${Math.round(55 + v * 175)},95)`;
                } else {
                    ctx.fillStyle = t.slot === 1
                        ? `rgb(${Math.round(162 * shade)},${Math.round(156 * shade)},${Math.round(146 * shade)})`
                        : `rgb(${Math.round(218 * shade)},${Math.round(218 * shade)},${Math.round(218 * shade)})`;
                }
                ctx.beginPath();
                ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy2);
                ctx.closePath();
                ctx.fill();
            }
            ctx.strokeStyle = this.mode === "wire" ? "#d4d4d4" : "#0a0a0a";
            ctx.lineWidth = this.mode === "wire" ? 1.2 : 0.7;
            ctx.beginPath();
            ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy2); ctx.closePath();
            ctx.stroke();
        }
    }
}

// === js/app.js ===
const state = {
    tab: "models",
    baseMesh: null,
    lods: null,
    tex: null,
    texSource: null,
    anim: null,
    font: null,
    fontBuffer: null,
};

const el = (id) => document.getElementById(id);
const viewport = new PreviewViewport(el("previewCanvas"));

let animClock = 0;
let lastFrameMs = performance.now();
function sampleAnimPose(anim, t) {
    const kfs = anim?.keyframes;
    if (!kfs || kfs.length === 0) return null;
    if (kfs.length === 1) return { px: kfs[0].px || 0, py: kfs[0].py || 0, ry: kfs[0].ry || 0 };
    const dur = Math.max(0.05, kfs[kfs.length - 1].t || 1);
    const localT = ((t % dur) + dur) % dur;
    for (let i = 0; i + 1 < kfs.length; i++) {
        const a = kfs[i], b = kfs[i + 1];
        if (localT >= a.t && localT <= b.t) {
            const span = Math.max(0.0001, b.t - a.t);
            const alpha = (localT - a.t) / span;
            return {
                px: (a.px || 0) + ((b.px || 0) - (a.px || 0)) * alpha,
                py: a.py + (b.py - a.py) * alpha,
                ry: a.ry + (b.ry - a.ry) * alpha,
            };
        }
    }
    const last = kfs[kfs.length - 1];
    return { px: last.px || 0, py: last.py || 0, ry: last.ry || 0 };
}

function loop(nowMs = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    if (state.tab === "anims" && state.anim?.keyframes?.length) {
        animClock += dt;
        viewport.animPose = sampleAnimPose(state.anim, animClock);
    } else {
        viewport.animPose = null;
    }
    viewport.render(dt);
    requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function makeSampleCrystalMesh() {
    return parseOBJ([
        "v 0 0.75 0",
        "v -0.5 -0.25 -0.5",
        "v 0.5 -0.25 -0.5",
        "v 0.5 -0.25 0.5",
        "v -0.5 -0.25 0.5",
        "vt 0.5 1", "vt 0 0", "vt 1 0", "vt 1 1", "vt 0 1",
        "f 1/1 2/2 3/3",
        "f 1/1 3/3 4/4",
        "f 1/1 4/4 5/5",
        "f 1/1 5/5 2/2",
        "f 2/2 4/4 3/3",
        "f 2/2 5/5 4/4",
    ].join("\n"));
}

function setFileStatus(msg) {
    const fs = el("fileStatus");
    if (fs) fs.textContent = msg;
}

function refreshModelPipeline() {
    if (!state.baseMesh) return;
    let m = state.baseMesh;
    if (el("chkNormalize").checked) m = normalizeMesh(m, parseFloat(el("normRadius").value) || 1.0);
    if (el("chkNormals").checked || !m.hasNormals) m = computeNormals(m);
    if (el("chkGenUV").checked && !m.hasUVs) m = generatePlanarUVs(m);
    state.lods = generateLODs(m);
    const lodIdx = el("lodSelect").value;
    const active = lodIdx === "1" ? state.lods.lod1 : (lodIdx === "2" ? state.lods.lod2 : state.lods.lod0);
    viewport.mesh = active;
    viewport.tex = null;
    viewport.font = null;

    const rep = validateGeometry(active);
    el("statsBox").innerHTML = [
        `Format: <strong>${active.format}</strong> · Valid: <strong>${rep.valid ? "YES" : "NO"}</strong>`,
        `Vertices: <strong>${rep.vertexCount}</strong> · Triangles: <strong>${rep.faceCount}</strong>`,
        `Degenerate: ${rep.degenerateFaces} · NaN: ${rep.nanValues}`,
        `LOD1: ${state.lods.lod1.faces.length} tris · LOD2: ${state.lods.lod2.faces.length} tris`,
    ].join("<br/>");
}

function runExport() {
    const id = el("assetId").value.trim();
    let res;
    if (state.tab === "models") {
        if (!state.lods) return;
        const lodIdx = el("lodSelect").value;
        const active = lodIdx === "1" ? state.lods.lod1 : (lodIdx === "2" ? state.lods.lod2 : state.lods.lod0);
        const segV = parseInt(el("segSize").value, 10) || 40;
        res = exportAST1(active, id, segV, Math.max(20, Math.round(segV * 1.25)));
    } else if (state.tab === "textures") {
        if (!state.tex) return;
        res = exportTEX1(state.tex, id);
    } else if (state.tab === "anims") {
        if (!state.anim) return;
        const eps = parseFloat(el("animPrune").value) || 0.02;
        const fps = parseInt(el("animFps").value, 10) || state.anim.fps || 24;
        const pruned = pruneKeyframes(state.anim.keyframes, eps, eps * 45);
        res = exportANM1({ ...state.anim, fps, keyframes: pruned }, id);
    } else {
        if (!state.font) return;
        res = exportFONT1(state.font, id);
    }
    el("exportOut").value = res.text;
    const chk = validateExportText(res.text);
    const badge = el("validBadge");
    badge.textContent = chk.ok ? `VALID (${res.rows.length} ROWS · ${(res.bytes / 1024).toFixed(1)} KB)` : "INVALID";
    badge.className = "badge " + (chk.ok ? "ok" : "err");
}

function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    el("modelSettings").classList.toggle("hidden", tab !== "models");
    el("texSettings").classList.toggle("hidden", tab !== "textures");
    el("animSettings").classList.toggle("hidden", tab !== "anims");
    el("fontSettings").classList.toggle("hidden", tab !== "fonts");
    el("btnMerge").classList.toggle("hidden", tab !== "models");

    const hints = {
        models: [".OBJ, .STL, .PLY, .GLTF, .GLB, ASCII .FBX", ".obj,.stl,.ply,.gltf,.glb,.fbx", "IMP_CRYSTAL", "ENGINE_ASSET_ARCHIVE"],
        textures: [".PNG, .JPG, .WEBP, .SVG", ".png,.jpg,.jpeg,.webp,.svg", "TEX_IMP_TILE", "ENGINE_TEXTURE_ARCHIVE"],
        anims: [".GLTF, .GLB Animation", ".gltf,.glb", "ANM_FLOAT", "ENGINE_ANIMATION_ARCHIVE"],
        fonts: [".TTF, .OTF Font File", ".ttf,.otf", "CUSTOM_FONT", "ENGINE_FONT_ARCHIVE"],
    };
    const [dh, acc, defId, listName] = hints[tab];
    el("dropHint").textContent = dh;
    el("fileInput").setAttribute("accept", acc);
    el("assetId").value = defId;
    el("targetListName").textContent = listName;
    loadSample();
}

async function handleFile(file, mergeMode = false) {
    try {
        if (state.tab === "models") {
            const name = file.name.toLowerCase();
            let parsed;
            if (name.endsWith(".obj")) parsed = parseOBJ(await file.text());
            else if (name.endsWith(".stl")) parsed = parseSTL(await file.arrayBuffer());
            else if (name.endsWith(".ply")) parsed = parsePLY(await file.arrayBuffer());
            else if (name.endsWith(".gltf") || name.endsWith(".glb")) parsed = parseGLTFOrGLB(await file.arrayBuffer(), file.name);
            else if (name.endsWith(".fbx")) parsed = parseFBX(await file.arrayBuffer());
            else throw new Error("Unsupported 3D format");
            state.baseMesh = mergeMode && state.baseMesh ? mergeMeshes([state.baseMesh, parsed]) : parsed;
            if (parsed.animations?.length) state.anim = parsed.animations[0];
            refreshModelPipeline();
        } else if (state.tab === "textures") {
            const objUrl = URL.createObjectURL(file);
            try {
                const img = new Image();
                img.src = objUrl;
                await img.decode();
                const sz = parseInt(el("texRes").value, 10) || 32;
                const c = document.createElement("canvas");
                c.width = img.width; c.height = img.height;
                const cx = c.getContext("2d");
                cx.drawImage(img, 0, 0);
                const raw = cx.getImageData(0, 0, img.width, img.height).data;
                state.texSource = { raw, w: img.width, h: img.height, name: file.name };
                state.tex = resampleCanvasPixels(raw, img.width, img.height, sz, sz);
                viewport.tex = state.tex; viewport.mesh = null; viewport.font = null;
                el("statsBox").textContent = `Texture ${sz}×${sz} (${sz * sz} pixels)`;
            } finally {
                URL.revokeObjectURL(objUrl);
            }
        } else if (state.tab === "anims") {
            const parsed = parseGLTFOrGLB(await file.arrayBuffer(), file.name);
            state.anim = parsed.animations?.[0] || generateSampleAnimation("KFR");
            animClock = 0;
            el("statsBox").textContent = `Animation: ${state.anim.keyframes.length} keyframes @ ${el("animFps").value || state.anim.fps} FPS`;
        } else if (state.tab === "fonts") {
            const buf = await file.arrayBuffer();
            state.fontBuffer = buf;
            state.font = await loadFontWithCanvas(buf, el("fontChars").value);
            viewport.font = state.font; viewport.mesh = null; viewport.tex = null;
            el("statsBox").textContent = `${state.font.format} · ${state.font.glyphs.length} glyphs (${state.font.mappedGlyphs || 0} cmap)`;
        }
        setFileStatus(`Loaded: ${file.name}`);
        runExport();
    } catch (err) {
        el("statsBox").textContent = `Error: ${err.message}`;
        el("validBadge").textContent = "ERROR";
        el("validBadge").className = "badge err";
    }
}

function loadSample() {
    if (state.tab === "models") {
        state.baseMesh = makeSampleCrystalMesh();
        refreshModelPipeline();
    } else if (state.tab === "textures") {
        const sz = parseInt(el("texRes").value, 10) || 16;
        state.texSource = null;
        state.tex = generateSampleTexture(sz, sz);
        viewport.tex = state.tex; viewport.mesh = null; viewport.font = null;
        el("statsBox").textContent = `Sample Technical Texture (${sz}×${sz})`;
    } else if (state.tab === "anims") {
        state.anim = generateSampleAnimation("KFR");
        animClock = 0;
        viewport.mesh = state.baseMesh || makeSampleCrystalMesh();
        viewport.tex = null; viewport.font = null;
        el("statsBox").textContent = `Sample Keyframe Animation (${state.anim.keyframes.length} keys)`;
    } else {
        state.fontBuffer = null;
        state.font = generateSampleFont(el("fontChars").value);
        viewport.font = state.font; viewport.mesh = null; viewport.tex = null;
        el("statsBox").textContent = `Sample Vector Font (${state.font.glyphs.length} glyphs)`;
    }
    setFileStatus("Loaded: Built-in Sample");
    runExport();
}

async function copyExportText() {
    const out = el("exportOut");
    const txt = out.value;
    if (!txt) return;
    let copied = false;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(txt);
            copied = true;
        }
    } catch {
        copied = false;
    }
    if (!copied) {
        out.focus();
        out.select();
        try {
            copied = document.execCommand("copy");
        } catch {
            copied = false;
        }
    }
    const btn = el("btnCopy");
    const orig = btn.textContent;
    btn.textContent = copied ? "Copied" : "Select & Ctrl+C";
    setTimeout(() => { btn.textContent = orig; }, 1200);
}

// Prevent browser navigation if a file is dropped outside dropZone
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
document.querySelectorAll("[data-vmode]").forEach((b) => b.addEventListener("click", () => {
    viewport.mode = b.dataset.vmode;
    document.querySelectorAll("[data-vmode]").forEach((p) => p.classList.toggle("active", p === b));
}));
el("btnSpin").addEventListener("click", (e) => { viewport.spin = !viewport.spin; e.target.classList.toggle("active", viewport.spin); });
el("btnSample").addEventListener("click", loadSample);
el("btnConvert").addEventListener("click", runExport);
el("btnCopy").addEventListener("click", copyExportText);
el("btnDownload").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([el("exportOut").value], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${el("assetId").value || "asset"}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

el("btnSelectFile").addEventListener("click", () => el("fileInput").click());

const dz = el("dropZone");
dz.addEventListener("click", () => el("fileInput").click());
dz.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el("fileInput").click();
    }
});
dz.addEventListener("dragenter", (e) => { e.preventDefault(); dz.classList.add("drag"); });
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
dz.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    dz.classList.remove("drag");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
});

el("fileInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleFile(file);
});
el("btnMerge").addEventListener("click", () => el("mergeFileInput").click());
el("mergeFileInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleFile(file, true);
});

["lodSelect", "normRadius", "chkNormalize", "chkNormals", "chkGenUV", "segSize"].forEach((id) => {
    const handler = () => {
        el("segVal").textContent = el("segSize").value;
        refreshModelPipeline();
        runExport();
    };
    el(id).addEventListener("input", handler);
    el(id).addEventListener("change", handler);
});

el("assetId").addEventListener("input", runExport);

el("texRes").addEventListener("change", () => {
    if (state.tab !== "textures") return;
    const sz = parseInt(el("texRes").value, 10) || 32;
    if (state.texSource) {
        const s = state.texSource;
        state.tex = resampleCanvasPixels(s.raw, s.w, s.h, sz, sz);
        viewport.tex = state.tex;
        el("statsBox").textContent = `Texture ${sz}×${sz} (${sz * sz} pixels)`;
        runExport();
    } else {
        loadSample();
    }
});

["animFps", "animPrune"].forEach((id) => {
    el(id).addEventListener("input", () => {
        if (state.tab !== "anims" || !state.anim) return;
        const fps = parseInt(el("animFps").value, 10) || state.anim.fps || 24;
        el("statsBox").textContent = `Animation: ${state.anim.keyframes.length} keyframes @ ${fps} FPS`;
        runExport();
    });
});

el("fontChars").addEventListener("input", async () => {
    if (state.tab !== "fonts") return;
    if (state.fontBuffer) {
        state.font = await loadFontWithCanvas(state.fontBuffer, el("fontChars").value);
        viewport.font = state.font;
        el("statsBox").textContent = `${state.font.format} · ${state.font.glyphs.length} glyphs`;
        runExport();
    } else {
        loadSample();
    }
});

try {
    loadSample();
} catch (err) {
    el("statsBox").textContent = `Init Error: ${err.message}`;
}

})();
