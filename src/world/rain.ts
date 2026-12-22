import * as THREE from 'three';

/**
 * Hujan: garisan titisan di dalam kotak yang mengikut kamera. Gerakan dikira di GPU,
 * jadi CPU hanya hantar masa & kedudukan kamera.
 */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private u: Record<string, THREE.IUniform>;
  private max: number;

  constructor(count: number) {
    this.max = count;
    const pos = new Float32Array(count * 2 * 3);
    const end = new Float32Array(count * 2);
    let s = 987;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const x = rnd(), y = rnd(), z = rnd();
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.u = {
      uCam: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uBox: { value: new THREE.Vector3(36, 22, 36) },
      uWind: { value: new THREE.Vector2(1.5, 0.6) },
      uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(0.7, 0.75, 0.82) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        attribute float aEnd;
        uniform vec3 uCam; uniform float uTime; uniform vec3 uBox; uniform vec2 uWind;
        varying float vA;
        void main() {
          vec3 vel = vec3(uWind.x, -14.0, uWind.y);
          vec3 p = position * uBox + vel * uTime;
          vec3 base = uCam - uBox * 0.5;
          vec3 wp = base + mod(p - base, uBox);
          wp += normalize(vel) * aEnd * 0.55;
          vA = 1.0 - smoothstep(uBox.x * 0.25, uBox.x * 0.5, length(wp.xz - uCam.xz));
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; uniform vec3 uColor;
        varying float vA;
        void main() { gl_FragColor = vec4(uColor, uAlpha * vA); }
      `,
    });
    this.mesh = new THREE.LineSegments(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  update(cam: THREE.Vector3, time: number, intensity: number, wind: number, brightness: number): void {
    const on = intensity > 0.02;
    this.mesh.visible = on;
    if (!on) return;
    this.u.uCam.value.copy(cam);
    this.u.uTime.value = time;
    this.u.uAlpha.value = 0.22 + intensity * 0.25;
    (this.u.uWind.value as THREE.Vector2).set(1 + wind * 5, 0.4 + wind * 2);
    (this.u.uColor.value as THREE.Color).setScalar(0.25 + brightness * 0.55);
    this.mesh.geometry.setDrawRange(0, Math.floor(this.max * Math.min(1, intensity * 1.1)) * 2);
  }
}
