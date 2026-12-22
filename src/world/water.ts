import * as THREE from 'three';

export const SEA_LEVEL = -0.35;

/** Ketinggian permukaan laut di (x,z) pada masa t - formula sama dengan shader (untuk bot & berenang). */
export function waterHeight(x: number, z: number, t: number): number {
  const s = Math.min(1, Math.max(0, (z - 150) / 80));
  const shore = s * s * (3 - 2 * s) * 0.8 + 0.2;
  const a1 = x * 0.07 + t * 1.1;
  const a2 = z * 0.1 + x * 0.03 - t * 1.3;
  const a3 = (x + z) * 0.19 + t * 1.9;
  return SEA_LEVEL + (Math.sin(a1) * 0.22 + Math.sin(a2) * 0.18 + Math.sin(a3) * 0.07) * shore;
}

/** Laut beralun ringan: ombak di vertex shader, pantulan langit (fresnel) + kilauan matahari. */
export function createWater(segments: number, sunDir: THREE.Vector3, horizon: THREE.Color, zenith: THREE.Color): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(3000, 1400, segments, Math.round(segments / 2));
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 130 + 700);

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
      uDeep: { value: new THREE.Color('#0b3a4f') },
      uShallow: { value: new THREE.Color('#1f8a8c') },
      uSky: { value: zenith },
      uHorizon: { value: horizon },
    },
  ]);
  // merge() klon nilai; sambung semula rujukan supaya ikut perubahan matahari
  uniforms.uSunDir.value = sunDir;
  uniforms.uSky.value = zenith;
  uniforms.uHorizon.value = horizon;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormal;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float a1 = wp.x * 0.07 + uTime * 1.1;
        float a2 = wp.z * 0.10 + wp.x * 0.03 - uTime * 1.3;
        float a3 = (wp.x + wp.z) * 0.19 + uTime * 1.9;
        // ombak kecil berhampiran pantai
        float shore = smoothstep(150.0, 230.0, wp.z) * 0.8 + 0.2;
        wp.y += (sin(a1) * 0.22 + sin(a2) * 0.18 + sin(a3) * 0.07) * shore;
        float dx = (cos(a1) * 0.22 * 0.07 + cos(a2) * 0.18 * 0.03 + cos(a3) * 0.07 * 0.19) * shore;
        float dz = (cos(a2) * 0.18 * 0.10 + cos(a3) * 0.07 * 0.19) * shore;
        vNormal = normalize(vec3(-dx, 1.0, -dz));
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform vec3 uHorizon;
      varying vec3 vWorld;
      varying vec3 vNormal;
      #include <fog_pars_fragment>
      void main() {
        vec3 n = vNormal;
        n.x += sin(vWorld.x * 1.3 + uTime * 3.0) * 0.035 + sin(vWorld.z * 2.1 - uTime * 2.2) * 0.025;
        n.z += cos(vWorld.z * 1.1 + uTime * 2.6) * 0.035 + cos(vWorld.x * 1.9 + uTime * 1.7) * 0.02;
        n = normalize(n);
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = 0.02 + 0.6 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 skyc = mix(uHorizon * 0.55, uSky * 0.8, clamp(r.y * 2.5, 0.0, 1.0));
        vec3 base = mix(uShallow, uDeep, smoothstep(160.0, 420.0, vWorld.z));
        vec3 col = mix(base * (0.35 + 0.65 * max(uSunDir.y, 0.15)), skyc, fres);
        float spec = pow(max(dot(r, uSunDir), 0.0), 350.0) * 6.0 + pow(max(dot(r, uSunDir), 0.0), 40.0) * 0.25;
        col += uSunColor * spec;
        float foam = smoothstep(157.0, 149.0, vWorld.z) * (0.55 + 0.45 * sin(vWorld.x * 0.45 + uTime * 1.6));
        col = mix(col, vec3(0.75, 0.78, 0.78), clamp(foam, 0.0, 1.0) * 0.5);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.35;
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  return mesh;
}
