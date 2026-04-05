#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

// Base quad vertex
in vec3 position;
// Per-instance splat index (sorted order)
in uint splatIndex;

// Data textures
uniform usampler2D centersColorsTexture;
uniform vec2 centersColorsSize;
uniform usampler2D covariancesTexture;
uniform vec2 covariancesSize;

// Camera uniforms
uniform vec2 focal;
uniform vec2 viewport;

// Three.js built-in
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;

out vec4 vColor;
out vec2 vPosition;

ivec2 getDataUV(uint index, vec2 texSize) {
    int idx = int(index);
    int w = int(texSize.x);
    return ivec2(idx % w, idx / w);
}

void main() {
    // 1. Read center + color from texture
    ivec2 ccUV = getDataUV(splatIndex, centersColorsSize);
    uvec4 centerColor = texelFetch(centersColorsTexture, ccUV, 0);

    // Unpack RGBA from uint32
    uint packedColor = centerColor.r;
    vec4 color = vec4(
        float(packedColor & 0xFFu) / 255.0,
        float((packedColor >> 8u) & 0xFFu) / 255.0,
        float((packedColor >> 16u) & 0xFFu) / 255.0,
        float((packedColor >> 24u) & 0xFFu) / 255.0
    );

    // Position from float bits
    vec3 center = vec3(
        uintBitsToFloat(centerColor.g),
        uintBitsToFloat(centerColor.b),
        uintBitsToFloat(centerColor.a)
    );

    // 2. Read covariance (6 half-floats packed in 3 uint32)
    ivec2 covUV = getDataUV(splatIndex, covariancesSize);
    uvec4 covPacked = texelFetch(covariancesTexture, covUV, 0);

    vec2 cov01 = unpackHalf2x16(covPacked.r);
    vec2 cov23 = unpackHalf2x16(covPacked.g);
    vec2 cov45 = unpackHalf2x16(covPacked.b);

    // Reconstruct 3D covariance (symmetric matrix)
    // [M11, M12, M13]
    // [M12, M22, M23]
    // [M13, M23, M33]
    float M11 = cov01.x, M12 = cov01.y, M13 = cov23.x;
    float M22 = cov23.y, M23 = cov45.x, M33 = cov45.y;

    // 3. Transform center to view space
    vec4 viewCenter = modelViewMatrix * vec4(center, 1.0);
    vec4 clipCenter = projectionMatrix * viewCenter;

    // Frustum culling
    float clip = 1.2 * clipCenter.w;
    if (clipCenter.z < -clip || clipCenter.x < -clip || clipCenter.x > clip ||
        clipCenter.y < -clip || clipCenter.y > clip) {
        gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        return;
    }

    // Alpha culling
    if (color.a < 1.0 / 255.0) {
        gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        return;
    }

    vec2 ndcCenter = clipCenter.xy / clipCenter.w;

    // 4. Compute Jacobian of perspective projection
    float zInv = 1.0 / viewCenter.z;
    float zInv2 = zInv * zInv;

    mat3 J = mat3(
        focal.x * zInv, 0.0, -(focal.x * viewCenter.x) * zInv2,
        0.0, focal.y * zInv, -(focal.y * viewCenter.y) * zInv2,
        0.0, 0.0, 0.0
    );

    // 5. View rotation matrix (upper-left 3x3 of modelViewMatrix)
    mat3 W = mat3(modelViewMatrix);
    mat3 T = W * J;

    // 6. Project 3D covariance to 2D: cov2D = T^T * Vrk * T
    mat3 Vrk = mat3(
        M11, M12, M13,
        M12, M22, M23,
        M13, M23, M33
    );

    mat3 cov2Dm = transpose(T) * Vrk * T;

    // Add low-pass filter (anti-aliasing kernel)
    cov2Dm[0][0] += 0.3;
    cov2Dm[1][1] += 0.3;

    // 7. Eigendecomposition of 2D covariance
    float a = cov2Dm[0][0];
    float b = cov2Dm[0][1];
    float d = cov2Dm[1][1];

    float traceOver2 = 0.5 * (a + d);
    float det = a * d - b * b;
    float term2 = sqrt(max(0.1, traceOver2 * traceOver2 - det));
    float lambda1 = traceOver2 + term2;
    float lambda2 = traceOver2 - term2;

    if (lambda2 < 0.0) {
        gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        return;
    }

    vec2 ev1 = normalize(vec2(b, lambda1 - a));
    vec2 ev2 = vec2(ev1.y, -ev1.x);

    float sqrt8 = sqrt(8.0);
    vec2 basis1 = ev1 * min(sqrt8 * sqrt(lambda1), 2048.0);
    vec2 basis2 = ev2 * min(sqrt8 * sqrt(lambda2), 2048.0);

    // 8. Position quad vertex
    vec2 ndcOffset = (position.x * basis1 + position.y * basis2) / viewport;

    gl_Position = vec4(ndcCenter + ndcOffset, clipCenter.z / clipCenter.w, 1.0);
    vColor = color;
    vPosition = position.xy * sqrt8;
}
