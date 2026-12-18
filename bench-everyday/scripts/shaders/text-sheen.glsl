// Animated sheen for large type: a bright diagonal sweep and a slow tint shift over a white-to-ice gradient.
#pragma ograf speed slider min(0) max(3) step(0.05)
float speed = 1.0;
#pragma ograf sheen slider min(0) max(1) step(0.01)
float sheen = 0.7;
#pragma ograf tintColor color
vec4 tintColor = vec4(0.62, 0.82, 1.0, 1.0);

void mainImage(out vec4 color, in vec2 pixel) {
  vec2 uv = pixel / iResolution.xy;
  float t = iTime * speed;
  vec3 base = mix(vec3(1.0), tintColor.rgb, smoothstep(0.1, 1.0, uv.y));
  float sweepPos = fract(t * 0.16) * 2.4 - 0.7;
  float d = abs(uv.x * 0.8 + uv.y * 0.35 - sweepPos);
  float sweep = pow(max(0.0, 1.0 - d / 0.22), 2.5);
  float ripple = 0.5 + 0.5 * sin(uv.x * 14.0 + uv.y * 6.0 - t * 1.4);
  vec3 col = base * (0.92 + 0.08 * ripple) + vec3(1.0) * sweep * sheen;
  color = vec4(min(col, vec3(1.0)), 1.0);
}
