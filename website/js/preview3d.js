/**
 * Zero-Dependency Interactive HTML5 Canvas 3D Turntable / Texture / Font Previewer
 */
export class PreviewViewport {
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
