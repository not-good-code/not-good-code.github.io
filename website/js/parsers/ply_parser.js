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

export function parsePLY(arrayBuffer) {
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
