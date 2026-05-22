// Shared PRNG helpers. Output is deterministic across drivers because we
// constrain ourselves to integer mul, xor, shift on uint.

uint pcgHash(uint x) {
  x = x * 747796405u + 2891336453u;
  uint w = ((x >> ((x >> 28) + 4u)) ^ x) * 277803737u;
  return (w >> 22) ^ w;
}

uint hashCombine(uint a, uint b) {
  return pcgHash(a ^ (b + 0x9e3779b9u + (a << 6) + (a >> 2)));
}

// 0..1 uniform float from a single uint seed.
float u32ToFloat(uint x) {
  // Use top 24 bits to map cleanly into [0, 1).
  return float(x >> 8) * (1.0 / 16777216.0);
}

// Hash a 2D integer cell into a 0..1 float, seeded by uSeed.
float hashIVec2(uvec2 seed, ivec2 cell) {
  uint h = hashCombine(seed.x, uint(cell.x));
  h = hashCombine(h, seed.y);
  h = hashCombine(h, uint(cell.y));
  return u32ToFloat(h);
}

// Hash a continuous 2D position into a 0..1 float (cell-based).
float hashCoord(uvec2 seed, vec2 p) {
  ivec2 cell = ivec2(floor(p * 65536.0));
  return hashIVec2(seed, cell);
}

vec2 hash22(vec2 p) {
  // Stateless, simple 2D hash (no seed). For seed-aware use hashCoord above.
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
