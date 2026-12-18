import { parseOBJ } from "./parsers/obj_parser.js";
import { parseSTL } from "./parsers/stl_parser.js";
import { parsePLY } from "./parsers/ply_parser.js";
import { parseGLTFOrGLB } from "./parsers/gltf_parser.js";
import { parseFBX } from "./parsers/fbx_parser.js";
import { normalizeMesh, computeNormals, generatePlanarUVs, generateLODs, mergeMeshes, validateGeometry } from "./mesh_ops.js";
import { resampleCanvasPixels, generateSampleTexture } from "./texture_ops.js";
import { pruneKeyframes, generateSampleAnimation } from "./anim_ops.js";
import { parseTTFOrOTF, generateSampleFont, loadFontWithCanvas } from "./font_ops.js";
import { exportAST1, exportTEX1, exportANM1, exportFONT1, validateExportText } from "./exporter.js";
import { PreviewViewport } from "./preview3d.js";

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
