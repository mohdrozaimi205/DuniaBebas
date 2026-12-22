import * as THREE from 'three';
import { Physics } from './core/physics';
import { Input } from './core/input';
import { FixedLoop, FrameLimiter } from './core/loop';
import {
  PRESETS, PRESET_ORDER, classifyGpu, isIntegratedGpu, estimateRefreshRate, DynamicResolution, type PresetId, type Preset,
} from './core/quality';
import { GameRenderer } from './render/renderer';
import { SkySystem } from './world/sky';
import { createWater } from './world/water';
import { buildCity } from './world/city';
import { zoneName } from './world/layout';
import { Player } from './player/player';
import { ThirdPersonCamera } from './player/camera';
import { VehicleSystem } from './vehicles/system';
import { Sfx } from './audio/sfx';
import { EventBus } from './core/events';

// ---------- Tetapan tersimpan ----------
interface Settings { preset?: PresetId; cap: number; dynres: boolean; showFps: boolean; sens: number }
const KEY = 'duniabebas.settings.v1';
function loadSettings(): Settings {
  const def: Settings = { cap: 0, dynres: true, showFps: false, sens: 1 };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return def;
  }
}
const settings = loadSettings();
const saveSettings = () => localStorage.setItem(KEY, JSON.stringify(settings));

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// Masa adegan tetap (senja) - FASA 3 akan jadikan dinamik
const SCENE_CLOCK = '18:40';
const SUN_ELEVATION = 7;
const SUN_AZIMUTH = 290;

async function boot(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('game');
  const gr = new GameRenderer(canvas);
  const detected = classifyGpu(gr.gpuName);
  let preset: Preset = PRESETS[settings.preset ?? detected];
  const loadedPresetId = preset.id;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, preset.cameraFar);

  const sky = new SkySystem(scene);
  sky.setSun(SUN_ELEVATION, SUN_AZIMUTH);

  const physics = await Physics.create();
  const city = buildCity(physics, preset);
  scene.add(city.group);
  const water = createWater(preset.waterSegments, sky.sunDir, sky.horizonColor, sky.zenithColor);
  scene.add(water);
  const waterTime = (water.material as THREE.ShaderMaterial).uniforms.uTime;

  const player = new Player(physics, city.spawn);
  scene.add(player.model);
  const cam = new ThirdPersonCamera(camera, physics);
  cam.sensitivity = 0.0022 * settings.sens;
  const input = new Input(canvas);
  const sfx = new Sfx();
  const events = new EventBus();
  const vehicles = new VehicleSystem(physics, scene, preset, player, sfx, events);
  player.onRescued = () => events.emit('subtitle', { text: 'Anda dibawa ke pantai (berenang belum ada).', seconds: 3 });
  const dyn = new DynamicResolution(preset.minScale);
  dyn.enabled = settings.dynres;

  gr.renderer.info.autoReset = false;

  function applyPreset(p: Preset): void {
    preset = p;
    gr.applyPreset(p, scene, camera);
    sky.applyPreset(p);
    city.setAnisotropy(Math.min(p.anisotropy, gr.renderer.capabilities.getMaxAnisotropy()));
    player.setBlobShadow(p.shadowMap === 0, scene);
    dyn.setRange(p.minScale, 1);
    gr.setScale(dyn.scale, camera);
    $('reload-note').classList.toggle('hidden', p.id === loadedPresetId);
  }
  applyPreset(preset);
  sky.updateEnvironment(gr.renderer);
  cam.update(0, input, player.renderPos, { excludeCollider: player.collider });
  vehicles.render(1, 0);
  gr.renderer.compile(scene, camera);

  // ---------- Menu ----------
  const selPreset = $<HTMLSelectElement>('sel-preset');
  for (const id of PRESET_ORDER) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = PRESETS[id].label + (id === detected ? ' (dicadangkan)' : '');
    selPreset.appendChild(o);
  }
  selPreset.value = preset.id;
  selPreset.onchange = () => {
    settings.preset = selPreset.value as PresetId;
    saveSettings();
    applyPreset(PRESETS[settings.preset]);
  };
  const selCap = $<HTMLSelectElement>('sel-cap');
  selCap.value = String(settings.cap);
  const limiter = new FrameLimiter();
  limiter.cap = settings.cap;
  selCap.onchange = () => {
    settings.cap = Number(selCap.value);
    limiter.cap = settings.cap;
    saveSettings();
  };
  const chkDyn = $<HTMLInputElement>('chk-dynres');
  chkDyn.checked = settings.dynres;
  chkDyn.onchange = () => {
    settings.dynres = chkDyn.checked;
    dyn.enabled = settings.dynres;
    saveSettings();
  };
  const chkFps = $<HTMLInputElement>('chk-fps');
  chkFps.checked = settings.showFps;
  const fpsEl = $('fps');
  const setFps = (on: boolean) => {
    settings.showFps = on;
    chkFps.checked = on;
    fpsEl.classList.toggle('hidden', !on);
    saveSettings();
  };
  setFps(settings.showFps);
  chkFps.onchange = () => setFps(chkFps.checked);
  const rngSens = $<HTMLInputElement>('rng-sens');
  rngSens.value = String(settings.sens);
  rngSens.oninput = () => {
    settings.sens = Number(rngSens.value);
    cam.sensitivity = 0.0022 * settings.sens;
    saveSettings();
  };
  $('btn-reload').onclick = () => location.reload();

  $('gpu-info').textContent = `GPU dikesan: ${gr.gpuName}`;
  if (isIntegratedGpu(gr.gpuName)) {
    const tip = $('gpu-tip');
    tip.textContent =
      'Browser sedang guna grafik terbina. Jika laptop ada GPU NVIDIA: Tetapan Windows → Sistem → Paparan → Grafik → pilih browser anda → "Prestasi tinggi", kemudian tutup dan buka semula browser.';
    tip.classList.remove('hidden');
  }

  $('loading').classList.add('hidden');
  $('menu').classList.remove('hidden');

  // ---------- Main / jeda ----------
  let playing = false;
  const overlay = $('overlay');
  const hud = $('hud');
  const setPlaying = (on: boolean) => {
    playing = on;
    if (on) sfx.resume();
    sfx.setMuted(!on);
    overlay.classList.toggle('hidden', on);
    hud.classList.toggle('hidden', !on);
    $<HTMLButtonElement>('btn-play').textContent = 'SAMBUNG';
  };
  $('btn-play').onclick = () => {
    sfx.resume();
    input.lock();
    // Jika pointer lock tak dibenarkan, main dengan seret tetikus
    setTimeout(() => {
      if (!input.locked) {
        input.dragLook = true;
        setPlaying(true);
      }
    }, 400);
  };
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      input.dragLook = false;
      setPlaying(true);
    } else if (playing) setPlaying(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && playing && !input.locked) setPlaying(false);
  });
  window.addEventListener('resize', () => gr.resize(camera));

  // ---------- Gelung utama ----------
  const loop = new FixedLoop(60);
  const rafSamples: number[] = [];
  let refreshHz = 60;
  let lastRaf = performance.now();
  let last = performance.now();
  let time = 0;
  let frames = 0, fpsTimer = 0, fps = 0, frameMsAvg = 0;
  let hudTimer = 0;
  const healthBar = $('bar-health'), staminaBar = $('bar-stamina'), locEl = $('loc-name'), moneyEl = $('hud-money');
  const vehHud = $('veh-hud'), vehSpeed = $('veh-speed'), vehName = $('veh-name'), vehBar = $('bar-veh'), promptEl = $('prompt');
  const subEl = $('subtitle');
  let subTimer = 0;
  events.on('subtitle', (e) => {
    subEl.textContent = e.text;
    subEl.classList.remove('hidden');
    subTimer = (e.seconds ?? 3) * 1000;
  });
  $('hud-clock').textContent = SCENE_CLOCK;

  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (rafSamples.length < 150) {
      rafSamples.push(now - lastRaf);
      if (rafSamples.length === 150) refreshHz = estimateRefreshRate(rafSamples.slice(30));
    }
    lastRaf = now;
    if (!limiter.shouldRender(now)) return;

    const dtMs = Math.min(now - last, 250);
    last = now;
    const dt = dtMs / 1000;
    time += dt;

    if (input.wasPressed('F3')) setFps(!settings.showFps);

    if (playing) {
      const { steps, alpha } = loop.advance(dt);
      for (let i = 0; i < steps; i++) {
        if (vehicles.state === 'foot') player.fixedUpdate(loop.step, input, cam.yaw);
        vehicles.fixedUpdate(loop.step, input);
        physics.step();
        if (vehicles.state === 'foot') player.postPhysics();
        vehicles.postPhysics();
      }
      vehicles.update(dt, input, true);
      vehicles.render(alpha, dt);
      if (vehicles.state === 'foot') player.render(alpha, dt);
    } else {
      vehicles.update(dt, input, false);
      vehicles.render(1, dt);
      if (vehicles.state === 'foot') player.render(1, dt);
    }
    const vc = vehicles.cameraFor();
    if (vc) {
      cam.update(dt, input, vc.target, { excludeBody: vehicles.current!.body, distance: vc.distance, height: vc.height, followYaw: vc.yaw, speed: vc.speed });
    } else {
      cam.update(dt, input, player.renderPos, { excludeCollider: player.collider, sprinting: player.sprinting && player.speed > 5 });
    }
    input.endFrame();

    sky.follow(player.renderPos, preset.shadowRange);
    city.update(time);
    waterTime.value = time;

    gr.renderer.info.reset();
    gr.render(scene, camera);

    // FPS & resolusi dinamik
    frames++;
    fpsTimer += dtMs;
    frameMsAvg += (dtMs - frameMsAvg) * 0.05;
    if (fpsTimer >= 1000) {
      fps = Math.round((frames * 1000) / fpsTimer);
      frames = 0;
      fpsTimer = 0;
    }
    const targetHz = limiter.cap > 0 ? Math.min(limiter.cap, refreshHz) : refreshHz;
    // Frame > 100ms biasanya browser yang menghadkan tab (tersembunyi), bukan GPU lemah: abaikan
    if (dtMs < 100 && !document.hidden && dyn.update(dtMs, 1000 / targetHz)) gr.setScale(dyn.scale, camera);

    if (subTimer > 0) {
      subTimer -= dtMs;
      if (subTimer <= 0) subEl.classList.add('hidden');
    }
    hudTimer += dtMs;
    if (hudTimer > 80) {
      hudTimer = 0;
      const vh = vehicles.hud();
      vehHud.classList.toggle('hidden', !vh.driving);
      if (vh.driving) {
        vehSpeed.textContent = String(vh.kmh);
        vehName.textContent = vh.name + (vh.lights ? ' · lampu' : '');
        vehBar.style.width = `${vh.health}%`;
      }
      promptEl.classList.toggle('hidden', !vh.prompt);
      promptEl.textContent = vh.prompt;
      healthBar.style.width = `${player.health}%`;
      staminaBar.style.width = `${player.stamina}%`;
      locEl.textContent = zoneName(player.renderPos.x, player.renderPos.z);
      moneyEl.textContent = `RM ${player.money.toLocaleString('ms-MY')}`;
      if (settings.showFps) {
        const info = gr.renderer.info;
        fpsEl.textContent =
          `FPS ${fps}  (${frameMsAvg.toFixed(1)} ms)\n` +
          `Skrin ${refreshHz} Hz · Had ${limiter.cap || 'ikut skrin'}\n` +
          `Preset ${preset.label} · ${gr.resolution} · skala ${Math.round(dyn.scale * 100)}%${dyn.enabled ? '' : ' (tetap)'}\n` +
          `Draw call ${info.render.calls} · Segi tiga ${(info.render.triangles / 1000).toFixed(0)}k\n` +
          `GPU ${gr.gpuName.slice(0, 60)}`;
      }
    }
  };
  requestAnimationFrame(frame);

  // Untuk ujian & pengukuran prestasi
  (window as unknown as Record<string, unknown>).__dunia = {
    get fps() { return fps; },
    get refreshHz() { return refreshHz; },
    get preset() { return preset.id; },
    get resolution() { return gr.resolution; },
    get scale() { return dyn.scale; },
    get calls() { return gr.renderer.info.render.calls; },
    get triangles() { return gr.renderer.info.render.triangles; },
    get memory() { return gr.renderer.info.memory; },
    gpu: gr.gpuName,
    city: city.stats,
    player,
    vehicles,
    events,
    input,
    cam,
    scene,
    physics,
    sky,
    water,
    gr,
    applyPreset: (id: PresetId) => applyPreset(PRESETS[id]),
  };
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Ralat semasa memuatkan: ' + (err instanceof Error ? err.message : String(err));
});
