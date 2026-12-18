// Animated broadcast backdrop: slow drifting light bands over a deep blue gradient, soft vignette.
#pragma ograf speed slider min(0) max(3) step(0.05)
float speed = 1.0;
#pragma ograf glow slider min(0) max(1) step(0.01)
float glow = 0.8;
#pragma ograf baseColor color
vec4 baseColor = vec4(0.03, 0.09, 0.19, 1.0);
#pragma ograf lightColor color
vec4 lightColor = vec4(0.16, 0.5, 0.9, 1.0);

float band(vec2 p, float t, float k, float ph) {
  float a = sin(p.x * k + t * 0.35 + ph + sin(p.y * 1.7 + t * 0.21) * 1.3);
  return smoothstep(0.55, 1.0, a * 0.5 + 0.5);
}

void mainImage(out vec4 color, in vec2 pixel) {
  vec2 uv = pixel / iResolution.xy;
  vec2 p = vec2(uv.x * (iResolution.x / iResolution.y), uv.y);
  float t = iTime * speed;
  vec3 col = mix(baseColor.rgb * 0.7, baseColor.rgb * 1.4, uv.y);
  float b1 = band(p, t, 3.1, 0.0);
  float b2 = band(p * vec2(0.8, 1.2) + 0.3, t * 0.8, 4.3, 2.1);
  float b3 = band(p * 1.3, -t * 0.6, 2.3, 4.2);
  float light = (b1 * 0.5 + b2 * 0.35 + b3 * 0.25) * glow;
  col = mix(col, lightColor.rgb, light * (0.35 + 0.65 * (1.0 - uv.y)));
  float vig = smoothstep(1.15, 0.35, length((uv - 0.5) * vec2(1.25, 1.0)));
  col *= mix(0.62, 1.0, vig);
  color = vec4(col, 1.0);
}
