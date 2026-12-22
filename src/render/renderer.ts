import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Preset } from '../core/quality';

/** Renderer + pasca-proses ikut preset, dengan skala resolusi dinamik. */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly gpuName: string;
  private composer: EffectComposer | null = null;
  private preset!: Preset;
  scale = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.62;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  }

  /** Nisbah piksel maksimum untuk preset (had ketinggian render). */
  private maxPixelRatio(): number {
    const dpr = window.devicePixelRatio || 1;
    const byHeight = this.preset.maxHeight / Math.max(1, window.innerHeight);
    return Math.max(0.35, Math.min(dpr, byHeight));
  }

  applyPreset(p: Preset, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.preset = p;
    this.composer?.dispose();
    this.composer = null;
    if (p.msaa > 0 || p.bloom) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: p.msaa });
      const c = new EffectComposer(this.renderer, rt);
      c.addPass(new RenderPass(scene, camera));
      if (p.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 1.1));
      c.addPass(new OutputPass());
      this.composer = c;
    }
    camera.far = p.cameraFar;
    camera.updateProjectionMatrix();
    this.resize(camera);
  }

  setScale(s: number, camera: THREE.PerspectiveCamera): void {
    this.scale = s;
    this.resize(camera);
  }

  resize(camera: THREE.PerspectiveCamera): void {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.maxPixelRatio() * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(scene, camera);
  }

  get resolution(): string {
    return `${this.canvas.width}×${this.canvas.height}`;
  }
}
