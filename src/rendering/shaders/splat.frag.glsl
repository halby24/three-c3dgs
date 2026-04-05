#version 300 es
precision highp float;

in vec4 vColor;
in vec2 vPosition;

out vec4 fragColor;

void main() {
    float A = dot(vPosition, vPosition);
    if (A > 8.0) discard;

    float opacity = exp(-0.5 * A) * vColor.a;
    if (opacity < 1.0 / 255.0) discard;

    fragColor = vec4(vColor.rgb * opacity, opacity);
}
