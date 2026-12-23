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
import { GameClock, crowdDensity, type TimeMode } from './world/clock';
import { WeatherSim, type WeatherKind } from './world/weather';
import { Rain } from './world/rain';
import { LampLights } from './world/lamplights';
import { NpcSystem } from './npc/system';
import { Minimap, type Blip } from './ui/minimap';
import { ROLE_BY_ID, lookFor, sanitizeChoice, type CharacterChoice } from './characters/roles';
import { PowerSystem } from './powers/powers';
import { MissionRunner } from './missions/runner';
import { CharSelect } from './ui/charselect';
import { Speech } from './npc/speech';
import { setCharStyle, type CharStyle } from './characters/humanoid';
import { CrimeDirector } from './crime/director';

// ---------- Tetapan tersimpan ----------
interface Settings { preset?: PresetId; cap: number; dynres: boolean; showFps: boolean; sens: number; time: TimeMode; weather: WeatherKind | 'auto'; character?: CharacterChoice; style?: CharStyle }
const KEY = 'duniabebas.settings.v1';
function loadSettings(): Settings {
  const def: Settings = { cap: 0, dynres: true, showFps: false, sens: 1, time: 'kitaran', weather: 'auto' };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return def;
  }
}
const settings = loadSettings();
// gaya watak mesti ditetapkan sebelum sebarang watak/orang ramai dibina
setCharStyle(settings.style === 'licin' ? 'licin' : 'blok');
const saveSettings = () => localStorage.setItem(KEY, JSON.stringify(settings));

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const LAMP_LIGHTS: Record<PresetId, number> = { rendah: 0, sederhana: 4, tinggi: 6, ultra: 8 };
const RAIN_DROPS: Record<PresetId, number> = { rendah: 1500, sederhana: 3000, tinggi: 5000, ultra: 7000 };

async function boot(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('game');
  const gr = new GameRenderer(canvas);
  const detected = classifyGpu(gr.gpuName);
  let preset: Preset = PRESETS[settings.preset ?? detected];
  const loadedPresetId = preset.id;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, preset.cameraFar);

  const sky = new SkySystem(scene, preset);
  const clock = new GameClock(17.5);
  clock.setMode(settings.time);
  if (settings.time !== 'kitaran') clock.hour = ({ pagi: 8.5, tengahari: 13, senja: 18.9, malam: 22.5 } as const)[settings.time];
  const weather = new WeatherSim(Date.now() % 100000);
  if (settings.weather !== 'auto') weather.setForced(settings.weather);
  sky.update(clock.hour, weather.params, 0, 0);

  const physics = await Physics.create();
  const city = buildCity(physics, preset);
  scene.add(city.group);
  const water = createWater(preset.waterSegments, sky.sunDir, sky.horizonColor, sky.zenithColor);
  scene.add(water);
  const waterTime = (water.material as THREE.ShaderMaterial).uniforms.uTime;

  let choice = sanitizeChoice(settings.character);
  const player = new Player(physics, city.spawn, lookFor(choice));
  scene.add(player.model);
  const cam = new ThirdPersonCamera(camera, physics);
  cam.sensitivity = 0.0022 * settings.sens;
  const input = new Input(canvas);
  const sfx = new Sfx();
  const events = new EventBus();
  const vehicles = new VehicleSystem(physics, scene, preset, player, sfx, events);
  player.onRescued = () => events.emit('subtitle', { text: 'Anda dibawa ke pantai (berenang belum ada).', seconds: 3 });
  const npcs = new NpcSystem(physics, scene, preset, city.seats, city.props, events);
  npcs.vehicles = vehicles.vehicles;
  vehicles.pedProbe = (o, d, m) => npcs.probe(o, d, m);
  vehicles.onHorn = (v) => npcs.honk(v);
  npcs.density = crowdDensity(clock.hour);
  npcs.rain = weather.params.rain;
  npcs.populate(player.renderPos);
  const powers = new PowerSystem(scene, physics, player, vehicles, npcs, sfx, sky, camera);
  const missions = new MissionRunner(scene, player, vehicles, powers, sfx, events);
  const charsel = new CharSelect();
  const crime = new CrimeDirector(physics, scene, player, vehicles, npcs, sfx, events, camera, city.landmarks, preset.id);
  const speech = new Speech(npcs);
  {
    const prevUse = powers.onUse;
    powers.onUse = (id, x, z) => { prevUse?.(id, x, z); speech.powerSeen(x, z); };
  }
  let chatPrompt = '';
  /** Guna watak: rupa, kuasa, tugas & kenderaan sendiri. */
  const applyCharacter = (c: CharacterChoice, announce: boolean) => {
    choice = c;
    const role = ROLE_BY_ID[c.role];
    player.setLook(lookFor(c));
    crime.lookReset();
    powers.setPower(role.power ?? null);
    missions.setMission(role.mission);
    if (role.vehicle && vehicles.state === 'foot') vehicles.spawnOwned(role.vehicle);
    $('char-label').textContent = `Watak: ${role.name}`;
    settings.character = c;
    saveSettings();
    if (announce) events.emit('subtitle', { text: `Anda kini ${role.name}.` + (role.vehicle ? ' Kenderaan anda diletak berhampiran.' : '') + ' Tekan J untuk tugas.', seconds: 5 });
  };
  applyCharacter(choice, false);
  const lampLights = new LampLights(scene, city.lamps, LAMP_LIGHTS[preset.id]);
  const rain = new Rain(RAIN_DROPS[preset.id]);
  scene.add(rain.mesh);
  sky.onThunder = (delay, strength) => sfx.thunder(delay, strength);
  const minimap = new Minimap($<HTMLCanvasElement>('minimap'), $<HTMLCanvasElement>('bigmap-canvas'), $('bigmap'));
  const waterU = (water.material as THREE.ShaderMaterial).uniforms;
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
  camera.updateMatrixWorld();
  npcs.update(0, player.renderPos, true, camera);
  npcs.render(camera.position);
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
  $('btn-char').onclick = () => charsel.open(choice, (c) => applyCharacter(c, true));
  const selStyle = $<HTMLSelectElement>('sel-style');
  selStyle.value = settings.style === 'licin' ? 'licin' : 'blok';
  selStyle.onchange = () => {
    settings.style = selStyle.value as CharStyle;
    saveSettings();
    location.reload(); // semua watak & orang ramai dibina semula
  };
  const selTime = $<HTMLSelectElement>('sel-time');
  selTime.value = settings.time;
  selTime.onchange = () => {
    settings.time = selTime.value as TimeMode;
    clock.setMode(settings.time);
    saveSettings();
  };
  const selWeather = $<HTMLSelectElement>('sel-weather');
  selWeather.value = settings.weather;
  selWeather.onchange = () => {
    settings.weather = selWeather.value as WeatherKind | 'auto';
    weather.setForced(settings.weather === 'auto' ? null : settings.weather);
    saveSettings();
  };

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
  const powerHud = $('power-hud'), crosshair = $('crosshair'), missionHud = $('mission-hud'), missionIdle = $('mission-idle');
  let subTimer = 0;
  events.on('subtitle', (e) => {
    subEl.textContent = e.text;
    subEl.classList.remove('hidden');
    subTimer = (e.seconds ?? 3) * 1000;
  });
  const clockEl = $('hud-clock'), weatherEl = $('hud-weather');
  const wantedEl = $('wanted'), wantedNote = $('wanted-note'), arrestWrap = $('arrest-wrap'), arrestBar = $('bar-arrest');
  const heistHud = $('heist-hud'), heistText = $('heist-text'), heistProgWrap = $('heist-prog-wrap'), heistProg = $('heist-prog');
  const toolSmoke = $('tool-smoke'), toolMask = $('tool-mask'), toolSurrender = $('tool-surrender');
  let ambTimer = 0, mapTimer = 0, blipTimer = 0;
  let blips: Blip[] = [];
  const focus = new THREE.Vector3();

  let simulating = false;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (simulating) return;
    tick(now);
  };
  const tick = (now: number) => {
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
    if (playing && input.wasPressed('KeyM')) minimap.toggle();

    // ---- jam & cuaca (berjalan hanya semasa bermain) ----
    if (playing) {
      const before = clock.hour;
      clock.update(dt);
      const gh = (clock.hour - before + 24) % 24;
      weather.update(dt, gh < 12 ? gh : 0, clock.hour);
    }
    sky.update(clock.hour, weather.params, dt, time);
    gr.renderer.toneMappingExposure = sky.exposure;
    sky.maybeUpdateEnvironment(gr.renderer);
    city.setAmbient(sky.night, weather.wetness, weather.params.dark);
    waterU.uSunColor.value.copy(sky.lightColor).multiplyScalar(1 - sky.night * 0.7);

    if (playing) {
      const { steps, alpha } = loop.advance(dt);
      for (let i = 0; i < steps; i++) {
        const ctl = crime.frozen ? null : input;
        if (vehicles.state === 'foot') player.fixedUpdate(loop.step, ctl, cam.yaw);
        powers.fixedUpdate(loop.step);
        vehicles.fixedUpdate(loop.step, ctl);
        physics.step();
        if (vehicles.state === 'foot') player.postPhysics();
        vehicles.postPhysics();
      }
      vehicles.update(dt, input, !crime.frozen);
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
      const fast = (player.sprinting && player.speed > 5) || (player.flying && player.speed > 15) || (player.speedMul > 2 && player.speed > 8);
      cam.update(dt, input, player.renderPos, { excludeCollider: player.collider, sprinting: fast });
    }
    // ---- kuasa & tugas (sebelum input.endFrame supaya tekanan kekunci dibaca) ----
    powers.update(dt, playing ? input : null, vehicles.state === 'foot');
    missions.update(dt, playing ? input : null, playing, camera.position);
    const crimePrompt = crime.update(dt, playing ? input : null, playing, sky.night);
    chatPrompt = speech.update(dt, camera, player.renderPos, { hour: clock.hour, weather: weather.kind, role: ROLE_BY_ID[choice.role] },
      playing ? input : null, playing && vehicles.state === 'foot' && !missions.wantsE(player.renderPos) && !crime.wantsE() && !crime.frozen);
    if (playing && input.wasPressed('KeyK')) {
      const role = ROLE_BY_ID[choice.role];
      if (!role.vehicle) events.emit('subtitle', { text: 'Watak ini tiada kenderaan sendiri.', seconds: 2 });
      else if (vehicles.state !== 'foot') events.emit('subtitle', { text: 'Keluar dari kenderaan dahulu.', seconds: 2 });
      else {
        vehicles.spawnOwned(role.vehicle);
        events.emit('subtitle', { text: role.vehicle === 'botPantai' ? 'Bot peronda menunggu di jeti.' : 'Kenderaan anda diletak berhampiran (lihat peta mini).', seconds: 3 });
      }
    }
    if (powers.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(powers.shake * 0.35));
    input.endFrame();

    // ---- orang ramai ----
    const cur = vehicles.current;
    focus.copy(cur && vehicles.state === 'driving' ? cur.currPos : player.renderPos);
    camera.updateMatrixWorld();
    npcs.playerVehicle = cur;
    npcs.rain = weather.params.rain;
    npcs.density = crowdDensity(clock.hour) * (1 - weather.params.rain * 0.4);
    if (playing) npcs.update(dt, focus, vehicles.state === 'foot', camera);
    npcs.render(camera.position);
    lampLights.update(dt, camera.position, sky.night);
    rain.update(camera.position, time % 600, weather.params.rain, weather.params.wind, (1 - sky.night * 0.75) * (1 - weather.params.dark * 0.4));

    sky.follow(focus, preset.shadowRange, camera.position);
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
    // ---- peta mini ----
    mapTimer += dtMs;
    blipTimer -= dtMs;
    if (blipTimer <= 0) {
      blipTimer = 250;
      blips = [];
      for (const v of vehicles.vehicles) {
        if (v === cur) continue;
        const role = vehicles.roles.get(v);
        if (role === 'boat') blips.push({ x: v.currPos.x, z: v.currPos.z, color: '#4cc9f0', size: 3.5 });
        else if (role === 'parked' && v.currPos.distanceTo(focus) < 120) blips.push({ x: v.currPos.x, z: v.currPos.z, color: '#ffd166', size: 2.6 });
        else if (role === 'owned') blips.push({ x: v.currPos.x, z: v.currPos.z, color: '#7dff9b', size: 4 });
      }
      blips.push(...crime.blips(time));
      const mb = missions.blip();
      if (mb) blips.push({ x: mb.x, z: mb.z, color: '#ff4fd8', size: 6 });
    }
    if (playing && mapTimer > 33) {
      mapTimer = 0;
      const facing = cur && vehicles.state === 'driving' ? cur.cameraYaw() : player.facing;
      minimap.draw(focus.x, focus.z, cam.yaw, facing, cur && vehicles.state === 'driving' ? Math.abs(cur.speed) : 0, blips);
    }
    // ---- bunyi suasana ----
    ambTimer += dtMs;
    if (playing && ambTimer > 100) {
      const adt = ambTimer / 1000;
      ambTimer = 0;
      const shore = THREE.MathUtils.clamp(1 - Math.abs(focus.z - 150) / 75, 0, 1);
      const urban = THREE.MathUtils.clamp((130 - focus.z) / 60, 0, 1);
      const w = weather.params;
      const day = 1 - sky.night;
      sfx.setAmbience({
        city: urban * (0.45 + 0.55 * day) * (vehicles.state === 'driving' ? 0.6 : 1),
        waves: shore,
        birds: day * (1 - w.rain) * (1 - w.storm) * (0.35 + 0.65 * (1 - urban)) * (clock.hour > 6.5 && clock.hour < 19 ? 1 : 0),
        crickets: sky.night * (1 - w.rain * 0.8),
        rain: w.rain,
        crowd: Math.min(1, npcs.nearby(focus, 18) / 14),
        wind: w.wind * (0.3 + shore * 0.7),
      }, adt);
    }

    hudTimer += dtMs;
    if (hudTimer > 80) {
      clockEl.textContent = clock.label;
      weatherEl.textContent = weather.label;
      hudTimer = 0;
      const vh = vehicles.hud();
      vehHud.classList.toggle('hidden', !vh.driving);
      if (vh.driving) {
        vehSpeed.textContent = String(vh.kmh);
        vehName.textContent = vh.name + (vh.lights ? ' · lampu' : '');
        vehBar.style.width = `${vh.health}%`;
      }
      const pr = crime.frozen ? '' : vh.prompt || crimePrompt || chatPrompt;
      promptEl.classList.toggle('hidden', !pr);
      promptEl.textContent = pr;
      healthBar.style.width = `${player.health}%`;
      staminaBar.style.width = `${player.stamina}%`;
      locEl.textContent = zoneName(player.renderPos.x, player.renderPos.z);
      moneyEl.textContent = `RM ${player.money.toLocaleString('ms-MY')}`;
      const ph = powers.hud();
      powerHud.classList.toggle('hidden', !ph.visible);
      if (ph.visible) {
        $('power-label').textContent = ph.name;
        $('power-state').textContent = ph.active ? 'AKTIF' : ph.cooldown > 0 ? 'bertenang' : 'sedia';
        $('power-name').classList.toggle('on', ph.active);
        $('bar-energy').style.width = `${ph.energy}%`;
        $('bar-cool').style.width = `${(1 - ph.cooldown) * 100}%`;
        $('power-hint').textContent = ph.hint;
      }
      const ch = crime.hud();
      wantedEl.className = 'w' + ch.level + (ch.searching && ch.level > 0 ? ' cari' : '');
      wantedNote.textContent = ch.level === 0 ? '' : ch.seen ? 'POLIS NAMPAK ANDA' : `Polis mencari... ${Math.round(ch.searchProgress * 100)}%`;
      wantedNote.classList.toggle('nampak', ch.seen);
      arrestWrap.classList.toggle('hidden', ch.arrest <= 0.02);
      arrestBar.style.width = `${Math.min(100, ch.arrest * 100)}%`;
      const hs = ch.heist;
      const showHeist = hs.state === 'rompak' || hs.state === 'lari';
      heistHud.classList.toggle('hidden', !showHeist);
      if (showHeist) {
        heistText.textContent = hs.state === 'rompak' ? `Mengisi beg... ${Math.round(hs.progress * 100)}% (jangan jauh dari pintu)` : `Beg wang RM ${hs.bag.toLocaleString('ms-MY')} — hilangkan diri daripada polis`;
        heistProgWrap.classList.toggle('hidden', hs.state !== 'rompak');
        heistProg.style.width = `${hs.progress * 100}%`;
      }
      toolSmoke.textContent = String(ch.smoke);
      toolMask.classList.toggle('on', ch.masked);
      toolSurrender.classList.toggle('off', ch.level === 0);
      const pw = powers.power;
      crosshair.classList.toggle('hidden', !(vehicles.state === 'foot' && (pw === 'petir' || pw === 'telekinesis')));
      const mh = missions.hud(focus);
      missionHud.classList.toggle('hidden', !mh.title);
      missionIdle.classList.toggle('hidden', !mh.idle);
      missionIdle.textContent = mh.idle;
      if (mh.title) {
        $('mission-name').textContent = mh.title;
        $('mission-timer').textContent = mh.timer;
        $('mission-text').textContent = mh.text;
        $('mission-dist').textContent = mh.dist;
        $('mission-prog-wrap').classList.toggle('hidden', mh.progress <= 0);
        $('mission-prog').style.width = `${mh.progress * 100}%`;
      }
      if (settings.showFps) {
        const info = gr.renderer.info;
        fpsEl.textContent =
          `FPS ${fps}  (${frameMsAvg.toFixed(1)} ms)\n` +
          `Skrin ${refreshHz} Hz · Had ${limiter.cap || 'ikut skrin'}\n` +
          `Preset ${preset.label} · ${gr.resolution} · skala ${Math.round(dyn.scale * 100)}%${dyn.enabled ? '' : ' (tetap)'}\n` +
          `Draw call ${info.render.calls} · Segi tiga ${(info.render.triangles / 1000).toFixed(0)}k\n` +
          `NPC ${npcs.stats.active} aktif · ${npcs.stats.near}+${npcs.stats.far} dilukis · Lampu ${lampLights.count}\n` +
          `Jam ${clock.label} · ${weather.label} · basah ${Math.round(weather.wetness * 100)}%\n` +
          `Polis ${crime.police.activeCount} kereta · ${crime.police.officersOut} anggota · tahap ${crime.wanted.level}\n` +
          `Watak ${ROLE_BY_ID[choice.role].name}${powers.power ? ` · tenaga ${Math.round(powers.meter.energy)}` : ''}\n` +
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
    npcs,
    clock,
    weather,
    minimap,
    cityObj: city,
    lampLights,
    rain,
    clockSet: (h: number) => { clock.hour = h; },
    cam,
    scene,
    physics,
    sky,
    water,
    gr,
    applyPreset: (id: PresetId) => applyPreset(PRESETS[id]),
    powers,
    speech,
    missions,
    crime,
    charsel,
    applyCharacter: (c: CharacterChoice) => applyCharacter(sanitizeChoice(c), true),
    get choice() { return choice; },
    /** Ujian: jalankan permainan secara serentak selama `seconds` (langkah tetap), tanpa menunggu paparan. */
    simulate(seconds: number, stepMs = 1000 / 60, each?: (t: number) => boolean | void) {
      simulating = true;
      let t = performance.now();
      last = t;
      for (let e = 0; e < seconds * 1000; e += stepMs) {
        t += stepMs;
        if (each?.(e / 1000) === true) break;
        tick(t);
      }
      simulating = false;
      last = performance.now();
    },
  };
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Ralat semasa memuatkan: ' + (err instanceof Error ? err.message : String(err));
});
