/**
 * Browser Keyframe / Skeletal / Camera / Vertex Animation Compressor -> ANM1
 */
export function pruneKeyframes(keyframes, posEps = 0.01, rotEps = 1.0) {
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

export function generateSampleAnimation(type = "KFR") {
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
