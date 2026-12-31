package app.morn.client;

// Body-local skin pixels. The goldfish faces -Z and its tail points along +Z.
// Keep in sync with src/lib/goldfishMotion.ts. Sample once per draw.
record GoldfishMotion(float x, float y, float z, float cy, float sy, float cp, float sp,
                      float bend, float lag) {
    static GoldfishMotion sample(float seconds) {
        double phase = (seconds % 5) * (2 * Math.PI / 5);
        double a = phase + .84;
        double u = Math.sin(a), v = Math.cos(a);
        // Follow the tangent, including the rise and dive at either end.
        double yaw = Math.atan2(1.76 * u, 3.6 * v);
        double pitch = Math.atan2(1.82 * Math.cos(2*a + .26), Math.hypot(1.76*u, 3.6*v));
        return new GoldfishMotion((float)(-3.4 + 1.76*v), (float)(1.35 + .91 * Math.sin(2*a + .26)),
                (float)(-3.6*u), (float)Math.cos(yaw), (float)Math.sin(yaw),
                (float)Math.cos(pitch), (float)Math.sin(pitch),
                (float)Math.sin(9*phase), (float)Math.sin(9*phase - 1.45));
    }

    // Two offset beats travel from the body to the tail. The head stays rigid.
    static float weight(float z) { return Math.max(0, (z + 1.2f) / 4.5f); }
    float sway(float w) { return w*w*(bend + w*(lag-bend)); }
    float slope(float w) { return w*(2*bend + 3*w*(lag-bend))/4.5f; }
    float rotateX(float x, float y, float z) { return cy*x + sy*(sp*y + cp*z); }
    float rotateY(float y, float z) { return cp*y - sp*z; }
    float rotateZ(float x, float y, float z) { return -sy*x + cy*(sp*y + cp*z); }
}
