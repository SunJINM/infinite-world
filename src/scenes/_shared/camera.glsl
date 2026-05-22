// Camera / coordinate helpers.
//
// uCamera = (centerX, centerY, zoom)
//   center is the view-center in world-coordinates ([0,1]^2 conceptually).
//   zoom 1.0 = whole layer fills the shorter axis of viewport.
// uViewport = (widthPx, heightPx)
//
// fragWorld() returns the world-space coordinate of the current fragment.
// It is aspect-aware: longer viewport axis sees more world.

vec2 fragWorld(vec2 fragCoord) {
  // Normalize to (-aspect/2..aspect/2, -0.5..0.5) screen-space.
  vec2 uv = (fragCoord / uViewport) - 0.5;
  float aspect = uViewport.x / uViewport.y;
  uv.x *= aspect;
  // Apply zoom (1 / zoom because higher zoom = smaller visible area).
  vec2 visibleHalf = vec2(0.5 / uCamera.z);
  vec2 world = uCamera.xy + uv * (1.0 / uCamera.z);
  return world;
}

// Returns the fragment's UV inside the visible region (0..1 = visible bounds).
vec2 fragViewUV(vec2 fragCoord) {
  return fragCoord / uViewport;
}

// Aspect ratio width/height.
float aspect() {
  return uViewport.x / uViewport.y;
}
