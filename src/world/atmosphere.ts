import * as THREE from 'three';

/**
 * Lapisan atmosfera di atas langit fizikal:
 *  - kubah warna (mendung, jerebu, langit malam + cahaya bandar di ufuk)
 *  - awan prosedural (noise di shader, bergerak ikut angin)
 *  - bintang & bulan
 */

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < OCTAVES; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
`;

export interface DomeUniforms {
  uTopColor: { value: THREE.Color };
  uHorColor: { value: THREE.Color };
  uTopA: { value: number };
  uHorA: { value: number };
}

export function createDomeMaterial(u: DomeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.999999;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor; uniform vec3 uHorColor; uniform float uTopA; uniform float uHorA;
      varying vec3 vDir;
      void main() {
        float t = smoothstep(-0.05, 0.45, vDir.y);
        vec3 c = mix(uHorColor, uTopColor, t);
        float a = mix(uHorA, uTopA, t);
        if (vDir.y < -0.02) a = max(a, uHorA);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export interface CloudUniforms {
  uTime: { value: number };
  uCover: { value: number };
  uDark: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uAmbient: { value: THREE.Color };
  uWind: { value: THREE.Vector2 };
  uFar: { value: number };
  uFlash: { value: number };
}

export function createClouds(octaves: number): { mesh: THREE.Mesh; u: CloudUniforms } {
  const u: CloudUniforms = {
    uTime: { value: 0 },
    uCover: { value: 0.2 },
    uDark: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uAmbient: { value: new THREE.Color(0.6, 0.65, 0.75) },
    uWind: { value: new THREE.Vector2(0.004, 0.0015) },
    uFar: { value: 1400 },
    uFlash: { value: 0 },
  };
  const geo = new THREE.PlaneGeometry(6000, 6000, 1, 1);
  geo.rotateX(Math.PI / 2); // menghadap ke bawah
  const mat = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    defines: { OCTAVES: octaves },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        gl_Position.z = gl_Position.w * 0.999999;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uCover, uDark, uFar, uFlash;
      uniform vec3 uSunDir, uSunColor, uAmbient;
      uniform vec2 uWind;
      varying vec3 vWorld;
      ${NOISE}
      void main() {
        vec2 p = vWorld.xz * 0.0011 + uWind * uTime;
        float n = fbm(p);
        float lo = 1.0 - uCover * 1.15;
        float d = smoothstep(lo, lo + 0.28, n);
        // bayang sendiri: sampel ke arah matahari
        float n2 = fbm(p + normalize(uSunDir.xz + 1e-4) * 0.06);
        float lit = clamp(0.55 + (n - n2) * 3.0, 0.15, 1.0);
        vec3 col = mix(uAmbient, uSunColor, lit * clamp(uSunDir.y * 3.0 + 0.2, 0.0, 1.0));
        col *= 1.0 - uDark * 0.55 * d;
        col += vec3(0.8, 0.85, 1.0) * uFlash * d;
        float dist = length(vWorld.xz - cameraPosition.xz);
        float fade = 1.0 - smoothstep(1400.0, 2900.0, dist);
        gl_FragColor = vec4(col, d * fade * 0.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, u };
}

export function createStars(count: number): { points: THREE.Points; opacity: { value: number } } {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    const y = rnd() * 0.95 + 0.05;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 500, y * 500, Math.sin(a) * r * 500], i * 3);
    size[i] = 1 + rnd() * rnd() * 2.6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const opacity = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: opacity, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      varying float vTw;
      uniform float uTime;
      void main() {
        vTw = 0.7 + 0.3 * sin(uTime * 2.0 + position.x * 0.37 + position.z * 0.11);
        gl_PointSize = aSize;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.999999;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vTw;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(c));
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vTw, a * uOpacity);
      }
    `,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = -4;
  return { points, opacity };
}

export function createMoon(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 10, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,245,1)');
  gr.addColorStop(0.38, 'rgba(245,245,235,1)');
  gr.addColorStop(0.42, 'rgba(200,210,255,0.35)');
  gr.addColorStop(1, 'rgba(160,180,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  // tompok bulan
  x.fillStyle = 'rgba(190,190,180,0.45)';
  for (const [px, py, r] of [[54, 52, 8], [74, 70, 6], [60, 76, 4], [76, 50, 4]]) {
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
  );
  (m.material as THREE.Material).onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_Position.z = gl_Position.w * 0.999999;');
  };
  m.frustumCulled = false;
  m.renderOrder = -3;
  return m;
}
