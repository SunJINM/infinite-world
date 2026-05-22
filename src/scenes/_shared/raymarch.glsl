// Lightweight 2D raymarching helpers. Mostly useful when a scene wants to
// composite multiple SDF layers with proper depth/blending semantics.

struct RmHit {
  bool hit;
  float dist;
  vec2 hitPoint;
};

RmHit rayMarch2D(vec2 origin, vec2 dir, float maxDist, int maxSteps) {
  float t = 0.0;
  vec2 p = origin;
  for (int i = 0; i < 64; i++) {
    if (i >= maxSteps) break;
    // Scenes redefine this macro to compute their own scene distance.
    // Use a default empty-space marker if not redefined.
    #ifdef SCENE_SDF
    float d = SCENE_SDF(p);
    #else
    float d = 1.0;
    #endif
    if (d < 0.001) {
      return RmHit(true, t, p);
    }
    t += d;
    if (t > maxDist) break;
    p = origin + dir * t;
  }
  return RmHit(false, maxDist, p);
}
