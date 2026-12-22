import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CRATE_SPAWNS,
  DRONE_SPAWNS,
  WORLD,
  getDronePosition,
  getPilotById,
  type CameraViewMode,
  type FlightPhase,
  type KillFeedEntry,
  type MatchResultSummary,
  type MatchSummary,
  type NetPlayerState,
  type PilotId,
  type PilotLockInfo,
  type PowerUpType,
} from '../../shared/gameData';
import { FlightAudio } from './audio';
import {
  createAircraftModel,
  createDroneMesh,
  createEmpMineMesh,
  createEnvironmentWorld,
  createItemCrateMesh,
  createRocketMesh,
  type AircraftRig,
  type WorldRefs,
} from './models';
import {
  createShockRingTexture,
  createSmokePuffTexture,
  preloadAllPilotCockpitTextures,
} from './textures';

export interface ProjectedTarget {
  id: string;
  name: string;
  pilotId?: PilotId;
  x: number; // px
  y: number; // px
  dist: number;
  hp: number;
  maxHp: number;
  isLocked: boolean;
  isDrone: boolean;
  isCrate?: boolean;
  shieldActive: boolean;
}

export interface HudSnapshot {
  connected: boolean;
  onlineUsers: number;
  matches: MatchSummary[];
  pilotLocks: PilotLockInfo[];
  currentMatch: MatchSummary | null;
  matchResults: MatchResultSummary | null;
  isHost: boolean;
  playerId: string | null;
  phase: FlightPhase;
  cameraMode: CameraViewMode;
  rearThreatCount: number;
  altitude: number;
  inSpace: boolean;
  speedKmh: number;
  hp: number;
  maxHp: number;
  shieldRemaining: number;
  turboRemaining: number;
  boostEnergy: number;
  equippedItem: PowerUpType | null;
  aiming: boolean;
  pointerLocked: boolean;
  lockedTargetId: string | null;
  lockedTargetName: string | null;
  score: number;
  kills: number;
  deaths: number;
  onlineCount: number;
  leaderboard: Array<{
    id: string;
    name: string;
    pilotId: PilotId;
    score: number;
    kills: number;
    isSelf: boolean;
    eliminated?: boolean;
  }>;
  killFeed: KillFeedEntry[];
  projectedTargets: ProjectedTarget[];
  toast: { id: number; text: string; tone: 'info' | 'warn' | 'power' | 'hit' } | null;
  hitMarkerAlpha: number;
  damageFlashAlpha: number;
  firePulse: number;
  respawnTimer: number;
  killerInfo: { name: string; pilotId?: PilotId } | null;
  eliminated: boolean;
  spectatingTargetId: string | null;
  alivePlayers: Array<{
    id: string;
    name: string;
    pilotId: PilotId;
    hp: number;
    maxHp: number;
    kills: number;
    score: number;
  }>;
  muted: boolean;
  autoAssistActive: boolean;
}

interface RemotePlayerEntity {
  id: string;
  rig: AircraftRig;
  data: NetPlayerState;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
}

interface DroneEntity {
  id: string;
  name: string;
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  alive: boolean;
  targetPos: THREE.Vector3;
}

interface ProjectileEntity {
  id: string;
  ownerId: string;
  kind: 'laser' | 'homing_rocket' | 'triple_rocket' | 'emp_mine';
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  targetId?: string;
  ttl: number;
  isLocal: boolean;
  trailTimer: number;
}

interface ExplosionEntity {
  mesh: THREE.Mesh;
  age: number;
  duration: number;
  startScale: number;
  maxScale: number;
  startOpacity: number;
  vel?: THREE.Vector3;
  spin?: THREE.Vector3;
  isBillboard?: boolean;
  drag?: number;
}

// Pre-allocated math helpers for zero GC inside render loop
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');

const _skyDay = new THREE.Color(0x69aee8);
const _skyStrat = new THREE.Color(0x162b5c);
const _skySpace = new THREE.Color(0x040712);
const _skyMix = new THREE.Color();

export class OrbitalWingsEngine {
  private container: HTMLElement;
  private onHud: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private worldRefs: WorldRefs;
  private localRig: AircraftRig;
  private audio = new FlightAudio();
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  // Frame loop
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private lastHudPush = 0;
  private lastNetPush = 0;

  // Local player state
  private pilotId: PilotId = 'pilot1';
  private onlineUsers = 1;
  private matches: MatchSummary[] = [];
  private pilotLocks: PilotLockInfo[] = [];
  private currentMatch: MatchSummary | null = null;
  private matchResults: MatchResultSummary | null = null;
  private playerName = getPilotById('pilot1').callsign;
  private phase: FlightPhase = 'hangar';
  private cameraMode: CameraViewMode = 'chase';
  private rearThreatCount = 0;
  private ringCooldown = 0;
  private pos = new THREE.Vector3(0, 2.55, WORLD.RUNWAY_START_Z - 18);
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private speed = 0;
  private hp = WORLD.MAX_HP;
  private score = 0;
  private kills = 0;
  private deaths = 0;
  private equippedItem: PowerUpType | null = null;
  private shieldRemaining = 0;
  private turboRemaining = 0;
  private boostEnergy = 100;
  private inSpace = false;
  private fireCooldown = 0;
  private firePulse = 0;
  private cameraShake = 0;
  private barrelToggle = 0;
  private hitMarkerAlpha = 0;
  private damageFlashAlpha = 0;
  private respawnTimer = 0;
  private killerInfo: { name: string; pilotId?: PilotId } | null = null;
  private eliminated = false;
  private spectatingTargetId: string | null = null;
  private autoLaunchRemaining = 0;
  private bankVisual = 0;
  private yawVel = 0;
  private pitchVel = 0;
  private vertVelCur = 0;
  private cameraYaw = 0;
  private cameraPitch = 0.08;
  private cameraZoomTarget = 0;
  private cameraZoomCur = 0;
  private lastMouseSteerAt = 0;
  private hangarOrbitAngle = 0.25;
  private toastCounter = 0;
  private activeToast: HudSnapshot['toast'] = null;
  private toastExpiresAt = 0;

  // Input state
  private keys = new Set<string>();
  private mouseFiring = false;
  private mouseAiming = false;
  private touchFiring = false;
  private touchAiming = false;
  private touchBoost = false;
  private touchClimb = false;
  private touchDescend = false;
  private touchStickX = 0;
  private touchStickY = 0;
  private touchMode = false;
  private activePinchDist: number | null = null;
  private pointerLocked = false;
  private lockedTargetId: string | null = null;
  private lockedTargetName: string | null = null;
  private lockDuration = 0;

  // Network entities
  private ws: WebSocket | null = null;
  private wsConnected = false;
  private reconnectTimer: number | null = null;
  private myId: string | null = null;
  private remotePlayers = new Map<string, RemotePlayerEntity>();
  private drones = new Map<string, DroneEntity>();
  private crateStates = new Map<string, boolean>();
  private projectiles: ProjectileEntity[] = [];
  private explosions: ExplosionEntity[] = [];
  private killFeed: KillFeedEntry[] = [];
  private laserCoreGeo = new THREE.CylinderGeometry(0.14, 0.14, 13.5, 6);
  private laserGlowGeo = new THREE.CylinderGeometry(0.42, 0.28, 18.0, 8);
  private laserTailGeo = new THREE.ConeGeometry(0.36, 4.6, 6);
  private sparkGeo = new THREE.BoxGeometry(0.24, 0.24, 2.6);
  private shockRingGeo = new THREE.PlaneGeometry(2.6, 2.6);
  private smokeQuadGeo = new THREE.PlaneGeometry(2.1, 2.1);
  private explosionGeo = new THREE.SphereGeometry(1, 14, 12);
  private smokeTex = createSmokePuffTexture();
  private shockRingTex = createShockRingTexture();

  constructor(container: HTMLElement, onHud: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHud = onHud;
    this.laserCoreGeo.rotateX(Math.PI / 2);
    this.laserGlowGeo.rotateX(Math.PI / 2);
    this.laserTailGeo.rotateX(-Math.PI / 2);

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _skyDay.clone();
    this.fog = new THREE.FogExp2(0x8ec3ee, 0.0012);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.5, 2200);

    // Three-point warm/cool outdoor + orbital lighting
    this.hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x926b42, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.position.set(160, 220, 140);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 750;
    const d = 190;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    this.rimLight.position.set(-140, 120, -240);
    this.scene.add(this.rimLight);

    // Build airport + clouds + space world
    const env = createEnvironmentWorld(this.maxAnisotropy);
    this.worldRefs = env.refs;
    this.scene.add(env.root);

    // Populate Crash-style "?" item crates
    for (const def of CRATE_SPAWNS) {
      const crate = createItemCrateMesh(this.maxAnisotropy);
      crate.position.set(def.x, def.y, def.z);
      crate.userData.baseX = def.x;
      crate.userData.baseY = def.y;
      crate.userData.baseZ = def.z;
      crate.userData.phase = Math.random() * Math.PI * 2;
      this.scene.add(crate);
      this.worldRefs.crateMeshes.set(def.id, crate);
      this.crateStates.set(def.id, true);
    }

    // Preload all 5 pilots' cockpit front/back textures so hangar switches are instant with zero overlap
    preloadAllPilotCockpitTextures();

    // Local aircraft rig + flat ground shadow detached from plane pitch/bank
    this.localRig = createAircraftModel(this.pilotId, true);
    this.localRig.root.position.copy(this.pos);
    this.scene.add(this.localRig.root);
    this.scene.add(this.localRig.shadowMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.loop();
    this.pushHudSnapshot();
  }

  // ---- Public API for React UI ----

  public setPilot(pilotId: PilotId, name?: string): void {
    this.pilotId = pilotId;
    if (name && name.trim().length > 0) {
      this.playerName = name.trim().slice(0, 20);
    } else {
      this.playerName = getPilotById(pilotId).callsign;
    }
    this.localRig.setPilotAppearance(pilotId);
    if (this.phase === 'hangar') {
      this.hangarOrbitAngle = 0.16;
    }
    if (this.currentMatch && this.currentMatch.status === 'waiting') {
      this.send({ type: 'match:switch_pilot', pilotId: this.pilotId, name: this.playerName });
    }
    this.pushHudSnapshot();
  }

  public applyLobbyPayload(data: {
    onlineUsers?: number;
    matches?: MatchSummary[];
    pilotLocks?: PilotLockInfo[];
  }): void {
    if (typeof data.onlineUsers === 'number') this.onlineUsers = data.onlineUsers;
    if (Array.isArray(data.matches)) this.matches = data.matches;
    if (Array.isArray(data.pilotLocks)) this.pilotLocks = data.pilotLocks;
    this.pushHudSnapshot();
  }

  public setPlayerName(name: string): void {
    const clean = name.trim().slice(0, 20);
    this.playerName = clean.length > 0 ? clean : getPilotById(this.pilotId).callsign;
    if (this.currentMatch && this.currentMatch.status === 'waiting') {
      this.send({ type: 'match:switch_pilot', pilotId: this.pilotId, name: this.playerName });
    }
    this.pushHudSnapshot();
  }

  public connectLobby(pilotId: PilotId, playerName: string): void {
    this.pilotId = pilotId;
    this.playerName = playerName.trim().slice(0, 20) || getPilotById(pilotId).callsign;
    this.localRig.setPilotAppearance(pilotId);

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const configuredWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
    const isGitHubPages = /\.github\.io$/i.test(window.location.hostname);
    if (isGitHubPages && !configuredWs) {
      this.wsConnected = false;
      this.ensureOfflineDrones();
      this.pushHudSnapshot();
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = configuredWs || `${proto}//${window.location.host}/ws`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      this.wsConnected = false;
      this.pushHudSnapshot();
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.wsConnected = true;
      this.pushHudSnapshot();
    });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        this.handleServerMessage(msg);
      } catch {
        // ignore malformed packet
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws === ws) {
        this.wsConnected = false;
        this.currentMatch = null;
        this.eliminated = false;
        this.spectatingTargetId = null;
        this.clearRemotePlayers();
        if (this.phase !== 'hangar') {
          this.exitPointerLock();
          this.phase = 'hangar';
          this.resetToRunway();
        }
        this.pushHudSnapshot();
        if (!this.disposed && !(isGitHubPages && !configuredWs)) {
          this.reconnectTimer = window.setTimeout(() => {
            if (!this.disposed) {
              this.connectLobby(this.pilotId, this.playerName);
            }
          }, 2200);
        }
      }
    });
  }

  public startSoloMatch(pilotId: PilotId, playerName: string): void {
    this.audio.unlock();
    this.matchResults = null;
    this.pilotId = pilotId;
    this.playerName = playerName.trim().slice(0, 20) || getPilotById(pilotId).callsign;
    this.localRig.setPilotAppearance(pilotId);

    if (!this.wsConnected) {
      this.clearRemotePlayers();
      this.ensureOfflineDrones();
      this.resetToRunway();
      this.cameraMode = 'chase';
      this.phase = 'runway';
      this.showToast('وضع فردي غير متصل — انطلق إلى الفضاء!', 'info');
      this.pushHudSnapshot();
      return;
    }

    this.send({
      type: 'solo:start',
      pilotId: this.pilotId,
      name: this.playerName,
    });
  }

  public createMatch(pilotId: PilotId, playerName: string): void {
    this.audio.unlock();
    this.matchResults = null;
    this.pilotId = pilotId;
    this.playerName = playerName.trim().slice(0, 20) || getPilotById(pilotId).callsign;
    this.localRig.setPilotAppearance(pilotId);
    if (!this.wsConnected) {
      this.showToast('جاري الاتصال بالخادم، حاول بعد لحظة', 'warn');
      return;
    }
    this.send({
      type: 'match:create',
      pilotId: this.pilotId,
      name: this.playerName,
    });
  }

  public joinMatch(matchId: string, pilotId: PilotId, playerName: string): void {
    this.audio.unlock();
    this.matchResults = null;
    this.pilotId = pilotId;
    this.playerName = playerName.trim().slice(0, 20) || getPilotById(pilotId).callsign;
    this.localRig.setPilotAppearance(pilotId);
    if (!this.wsConnected) {
      this.showToast('جاري الاتصال بالخادم، حاول بعد لحظة', 'warn');
      return;
    }
    this.send({
      type: 'match:join',
      matchId,
      pilotId: this.pilotId,
      name: this.playerName,
    });
  }

  public startHostedMatch(): void {
    this.audio.unlock();
    this.send({ type: 'match:start' });
  }

  public leaveMatch(): void {
    this.exitPointerLock();
    if (this.wsConnected && this.currentMatch) {
      this.send({ type: 'match:leave' });
    }
    this.currentMatch = null;
    this.eliminated = false;
    this.spectatingTargetId = null;
    this.clearRemotePlayers();
    this.clearProjectiles();
    this.phase = 'hangar';
    this.cameraMode = 'chase';
    this.resetToRunway();
    this.pushHudSnapshot();
  }

  public endMatch(): void {
    this.exitPointerLock();
    if (this.wsConnected && this.currentMatch) {
      this.send({ type: 'match:end' });
    } else {
      this.currentMatch = null;
      this.eliminated = false;
      this.spectatingTargetId = null;
      this.clearRemotePlayers();
      this.clearProjectiles();
      this.phase = 'hangar';
      this.cameraMode = 'chase';
      this.resetToRunway();
      this.pushHudSnapshot();
    }
  }

  public dismissResults(): void {
    this.matchResults = null;
    this.pushHudSnapshot();
  }

  private clearRemotePlayers(): void {
    for (const rp of this.remotePlayers.values()) {
      this.scene.remove(rp.rig.root);
    }
    this.remotePlayers.clear();
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'front' : 'chase';
    this.showToast(
      this.cameraMode === 'front' ? 'الكاميرا الأمامية: وجه الطيار والملاحقين خلفك' : 'كاميرا المتابعة الخلفية',
      'info',
    );
    this.pushHudSnapshot();
  }

  public setCameraMode(mode: CameraViewMode): void {
    this.cameraMode = mode;
    this.pushHudSnapshot();
  }

  public levelOut(): void {
    this.pitch = 0;
    this.roll = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.vertVelCur = 0;
    this.bankVisual = 0;
    this.showToast('تم تعديل توازن الطائرة', 'info');
  }

  public triggerLaunchToSpace(): void {
    this.audio.unlock();
    if (this.phase === 'hangar') return;
    if (this.phase === 'runway') {
      this.phase = 'flight';
      this.autoLaunchRemaining = 3.8;
      this.speed = Math.max(this.speed, 95);
      this.pitch = 0.04;
      this.audio.playTakeoff();
      this.showToast('انطلاق! اتجه عبر الحلقات الذهبية إلى الفضاء', 'power');
    } else if (this.phase === 'flight' && !this.inSpace) {
      this.autoLaunchRemaining = 2.6;
      this.turboRemaining = Math.max(this.turboRemaining, 2.2);
      this.audio.playTakeoff();
    }
    this.pushHudSnapshot();
  }

  public returnToHangar(): void {
    this.exitPointerLock();
    this.phase = 'hangar';
    this.cameraMode = 'chase';
    this.resetToRunway();
    this.pushHudSnapshot();
  }

  public requestPointerLock(): void {
    if (this.phase === 'flight' || this.phase === 'runway') {
      this.audio.unlock();
      try {
        if (document.pointerLockElement !== this.renderer.domElement) {
          this.renderer.domElement.requestPointerLock?.();
        }
      } catch {
        // unsupported on some mobile browsers
      }
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  public toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted());
    this.pushHudSnapshot();
  }

  public sendCallout(text: string): void {
    this.send({ type: 'callout', text });
    this.showToast(`${this.playerName}: ${text}`, 'info');
  }

  // Mobile/Tablet controls API
  public setTouchMode(active: boolean): void {
    this.touchMode = active;
  }

  public setTouchStick(x: number, y: number): void {
    this.touchStickX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchStickY = THREE.MathUtils.clamp(y, -1, 1);
    if (this.phase === 'runway' && y < -0.25) {
      this.triggerLaunchToSpace();
    }
  }

  public applyPinchZoomDelta(delta: number): void {
    const canZoom =
      this.phase === 'hangar' ||
      this.phase === 'runway' ||
      this.phase === 'flight' ||
      (this.phase === 'destroyed' && this.eliminated);
    if (!canZoom) return;
    this.cameraZoomTarget = THREE.MathUtils.clamp(
      this.cameraZoomTarget + delta,
      -6.8,
      38,
    );
  }

  public applyTouchLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'flight') return;
    this.yaw -= dx * 0.0048;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, -1.05, 1.15);
    this.lastMouseSteerAt = performance.now();
  }

  public setTouchFire(active: boolean): void {
    this.audio.unlock();
    this.touchFiring = active;
  }

  public setTouchAim(active: boolean): void {
    this.touchAiming = active;
  }

  public setTouchBoost(active: boolean): void {
    this.audio.unlock();
    this.touchBoost = active;
    if (active && this.phase === 'runway') {
      this.triggerLaunchToSpace();
    }
  }

  public setTouchClimb(active: boolean): void {
    this.audio.unlock();
    this.touchClimb = active;
    if (active && this.phase === 'runway') {
      this.triggerLaunchToSpace();
    }
  }

  public setTouchDescend(active: boolean): void {
    this.audio.unlock();
    this.touchDescend = active;
  }

  public triggerItem(): void {
    this.audio.unlock();
    this.useEquippedItem();
  }

  public respawnNow(): void {
    if (this.phase !== 'destroyed') return;
    if (this.eliminated || this.currentMatch?.mode === 'multi') return;
    this.respawnIntoOrbit();
    this.send({ type: 'respawn_now' });
  }

  private getAliveRemotePlayers(): HudSnapshot['alivePlayers'] {
    const out: HudSnapshot['alivePlayers'] = [];
    if (this.currentMatch) {
      for (const mp of this.currentMatch.players) {
        if (mp.id === this.myId || mp.eliminated) continue;
        const rp = this.remotePlayers.get(mp.id);
        out.push({
          id: mp.id,
          name: rp?.data.name ?? mp.name,
          pilotId: rp?.data.pilotId ?? mp.pilotId,
          hp: rp ? Math.round(rp.data.hp) : WORLD.MAX_HP,
          maxHp: rp?.data.maxHp ?? WORLD.MAX_HP,
          kills: rp?.data.kills ?? mp.kills,
          score: rp?.data.score ?? mp.score,
        });
      }
      return out;
    }
    for (const rp of this.remotePlayers.values()) {
      if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
      out.push({
        id: rp.id,
        name: rp.data.name,
        pilotId: rp.data.pilotId,
        hp: Math.round(rp.data.hp),
        maxHp: rp.data.maxHp,
        kills: rp.data.kills,
        score: rp.data.score,
      });
    }
    return out;
  }

  private ensureValidSpectateTarget(): void {
    if (!this.eliminated) {
      this.spectatingTargetId = null;
      return;
    }
    const alive = this.getAliveRemotePlayers();
    if (alive.length === 0) {
      this.spectatingTargetId = null;
      return;
    }
    if (!this.spectatingTargetId || !alive.some((p) => p.id === this.spectatingTargetId)) {
      this.spectatingTargetId = alive[0].id;
    }
  }

  public setSpectateTarget(id: string): void {
    if (!this.eliminated) return;
    const alive = this.getAliveRemotePlayers();
    if (alive.some((p) => p.id === id)) {
      this.spectatingTargetId = id;
      this.pushHudSnapshot();
    }
  }

  public cycleSpectateTarget(dir: 1 | -1): void {
    if (!this.eliminated) return;
    const alive = this.getAliveRemotePlayers();
    if (alive.length === 0) {
      this.spectatingTargetId = null;
      this.pushHudSnapshot();
      return;
    }
    const idx = alive.findIndex((p) => p.id === this.spectatingTargetId);
    const nextIdx = idx < 0 ? 0 : (idx + dir + alive.length) % alive.length;
    this.spectatingTargetId = alive[nextIdx].id;
    this.pushHudSnapshot();
  }

  // ---- Internal lifecycle & events ----

  private resetToRunway(): void {
    this.pos.set(0, 2.55, WORLD.RUNWAY_START_Z - 18);
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.cameraYaw = 0;
    this.cameraPitch = 0.08;
    this.speed = 0;
    this.hp = WORLD.MAX_HP;
    this.boostEnergy = 100;
    this.equippedItem = null;
    this.inSpace = false;
    this.autoLaunchRemaining = 0;
    this.respawnTimer = 0;
    this.killerInfo = null;
    this.shieldRemaining = 0;
    this.turboRemaining = 0;
    this.mouseFiring = false;
    this.mouseAiming = false;
    this.touchFiring = false;
    this.touchAiming = false;
    this.touchBoost = false;
    this.touchClimb = false;
    this.touchDescend = false;
    this.touchStickX = 0;
    this.touchStickY = 0;
    this.lockedTargetId = null;
    this.lockedTargetName = null;
    this.localRig.root.visible = true;
    this.localRig.gearGroup.visible = true;
    this.localRig.root.position.copy(this.pos);
    this.localRig.root.rotation.set(0, 0, 0);
  }

  private respawnIntoOrbit(): void {
    const angle = Math.random() * Math.PI * 2;
    this.pos.set(Math.cos(angle) * 210, 345, Math.sin(angle) * 210);
    this.yaw = Math.atan2(this.pos.x, this.pos.z);
    this.pitch = 0;
    this.roll = 0;
    this.cameraYaw = this.yaw;
    this.speed = 92;
    this.hp = WORLD.MAX_HP;
    this.phase = 'flight';
    this.inSpace = true;
    this.respawnTimer = 0;
    this.killerInfo = null;
    this.localRig.root.visible = true;
    this.localRig.gearGroup.visible = false;
    this.shieldRemaining = 2.5; // brief spawn protection
    this.showToast('عدت إلى المعركة الفضائية!', 'info');
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (this.phase === 'runway' && (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'ShiftLeft' || e.code === 'Space')) {
        this.triggerLaunchToSpace();
      }
      if (this.phase === 'flight') {
        if (e.code === 'KeyE' || e.code === 'KeyX') {
          this.useEquippedItem();
        } else if (e.code === 'KeyV') {
          this.toggleCameraMode();
        } else if (e.code === 'KeyR') {
          this.levelOut();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.phase !== 'flight' && this.phase !== 'runway') return;
      if (e.target !== canvas) return;
      this.audio.unlock();
      if (e.button === 0) {
        if (!this.pointerLocked) {
          this.requestPointerLock();
        }
        this.mouseFiring = true;
        if (this.phase === 'runway') {
          this.triggerLaunchToSpace();
        }
      } else if (e.button === 2) {
        this.mouseAiming = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.mouseFiring = false;
      if (e.button === 2) this.mouseAiming = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.phase !== 'flight') return;
      if (!this.pointerLocked) return;
      const sens = this.mouseAiming ? 0.0017 : 0.0025;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.18, 1.18);
      this.lastMouseSteerAt = performance.now();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (this.phase === 'flight' || this.phase === 'runway') {
        e.preventDefault();
      }
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      if (!this.pointerLocked) {
        this.mouseFiring = false;
        this.mouseAiming = false;
      }
      this.pushHudSnapshot();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.target !== canvas) return;
      const canZoom =
        this.phase === 'hangar' ||
        this.phase === 'runway' ||
        this.phase === 'flight' ||
        (this.phase === 'destroyed' && this.eliminated);
      if (!canZoom) return;
      e.preventDefault();
      this.applyPinchZoomDelta(e.deltaY * 0.015);
    };

    const getTouchPinchDist = (touches: TouchList): number => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const canZoom =
          this.phase === 'hangar' ||
          this.phase === 'runway' ||
          this.phase === 'flight' ||
          (this.phase === 'destroyed' && this.eliminated);
        if (canZoom) {
          e.preventDefault();
        }
        this.activePinchDist = getTouchPinchDist(e.touches);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const canZoom =
          this.phase === 'hangar' ||
          this.phase === 'runway' ||
          this.phase === 'flight' ||
          (this.phase === 'destroyed' && this.eliminated);
        if (canZoom) {
          e.preventDefault();
        }
        const currDist = getTouchPinchDist(e.touches);
        if (this.activePinchDist !== null) {
          const delta = (this.activePinchDist - currDist) * 0.095;
          this.applyPinchZoomDelta(delta);
        }
        this.activePinchDist = currDist;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        this.activePinchDist = null;
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('webglcontextlost', onContextLost);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    this.cleanupListeners = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }

  private cleanupListeners: () => void = () => {};

  // ---- WebSocket Messages ----

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type ?? '');

    if (type === 'lobby:welcome') {
      this.myId = String(msg.id);
      if (typeof msg.onlineUsers === 'number') this.onlineUsers = msg.onlineUsers;
      if (Array.isArray(msg.matches)) this.matches = msg.matches as MatchSummary[];
      if (Array.isArray(msg.pilotLocks)) this.pilotLocks = msg.pilotLocks as PilotLockInfo[];
      this.pushHudSnapshot();
      return;
    }

    if (type === 'lobby:update') {
      if (typeof msg.onlineUsers === 'number') this.onlineUsers = msg.onlineUsers;
      if (Array.isArray(msg.matches)) this.matches = msg.matches as MatchSummary[];
      if (Array.isArray(msg.pilotLocks)) this.pilotLocks = msg.pilotLocks as PilotLockInfo[];
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:error') {
      this.showToast(String(msg.message ?? 'تعذر تنفيذ الطلب'), 'warn');
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:joined') {
      if (typeof msg.id === 'string') this.myId = msg.id;
      const match = (msg.match as MatchSummary | undefined) ?? null;
      this.currentMatch = match;
      this.matchResults = null;
      this.eliminated = false;
      this.spectatingTargetId = null;
      this.clearRemotePlayers();
      this.clearProjectiles();
      const players = (msg.players as NetPlayerState[]) ?? [];
      players.forEach((p) => {
        if (p.id !== this.myId) {
          this.upsertRemotePlayer(p);
        }
      });
      const crates = (msg.crates as Array<{ id: string; active: boolean }>) ?? [];
      crates.forEach((c) => this.setCrateActive(c.id, c.active));
      const drones = (msg.drones as Array<{ id: string; name: string; hp: number; maxHp: number; alive: boolean; pos: { x: number; y: number; z: number } }>) ?? [];
      drones.forEach((d) => this.upsertDrone(d));
      this.killFeed = (msg.killFeed as KillFeedEntry[]) ?? [];
      this.phase = 'hangar';
      this.localRig.root.visible = true;
      if (match?.mode === 'multi' && match.status === 'waiting') {
        this.showToast(
          match.hostId === this.myId
            ? 'تم فتح المباراة! بانتظار اللاعبين أو اضغط إطلاق المباراة'
            : `انضممت لمباراة ${match.hostName} — بانتظار البدء`,
          'power',
        );
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:state') {
      const match = (msg.match as MatchSummary | undefined) ?? null;
      if (match) {
        this.currentMatch = match;
        if (this.eliminated) {
          this.ensureValidSpectateTarget();
        }
      }
      if (typeof msg.newHostId === 'string' && typeof msg.newHostName === 'string') {
        if (msg.newHostId === this.myId) {
          this.showToast('أصبحت أنت منشئ المباراة الآن!', 'power');
        } else {
          this.showToast(`انتقلت قيادة المباراة إلى ${msg.newHostName}`, 'info');
        }
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:started') {
      const match = (msg.match as MatchSummary | undefined) ?? null;
      if (match) this.currentMatch = match;
      this.matchResults = null;
      this.eliminated = false;
      this.spectatingTargetId = null;
      this.score = 0;
      this.kills = 0;
      this.deaths = 0;
      this.equippedItem = null;
      this.killFeed = [];
      this.clearProjectiles();
      if (Array.isArray(msg.crates)) {
        (msg.crates as Array<{ id: string; active: boolean }>).forEach((c) =>
          this.setCrateActive(c.id, c.active),
        );
      }
      if (Array.isArray(msg.drones)) {
        (msg.drones as Array<{ id: string; name: string; hp: number; maxHp: number; alive: boolean; pos: { x: number; y: number; z: number } }>).forEach((d) =>
          this.upsertDrone(d),
        );
      }
      this.resetToRunway();
      this.cameraMode = 'chase';
      this.phase = 'runway';
      this.showToast('انطلقت المباراة! اضغط إقلاع أو W للصعود إلى الفضاء', 'power');
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:victory_countdown') {
      const winnerId = typeof msg.winnerId === 'string' ? msg.winnerId : null;
      const winnerName = typeof msg.winnerName === 'string' ? msg.winnerName : '';
      if (winnerId && winnerId === this.myId) {
        this.showToast('أنت آخر طيار صامد! فزت بالكأس!', 'power');
        this.audio.playPickup();
      } else if (winnerName) {
        this.showToast(`انتهت الجولة! الفائز: ${winnerName}`, 'power');
      } else {
        this.showToast('انتهت الجولة!', 'info');
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:ended') {
      const summary = (msg.summary as MatchResultSummary | undefined) ?? null;
      this.exitPointerLock();
      this.currentMatch = null;
      this.eliminated = false;
      this.spectatingTargetId = null;
      this.matchResults = summary;
      this.clearRemotePlayers();
      this.clearProjectiles();
      this.phase = 'hangar';
      this.cameraMode = 'chase';
      this.activeToast = null;
      this.resetToRunway();
      this.pushHudSnapshot();
      return;
    }

    if (type === 'match:left') {
      this.exitPointerLock();
      this.currentMatch = null;
      this.eliminated = false;
      this.spectatingTargetId = null;
      this.clearRemotePlayers();
      this.clearProjectiles();
      this.phase = 'hangar';
      this.cameraMode = 'chase';
      this.resetToRunway();
      this.pushHudSnapshot();
      return;
    }

    if (type === 'player:joined') {
      const p = msg.player as NetPlayerState;
      if (p && p.id !== this.myId) {
        this.upsertRemotePlayer(p);
        this.showToast(`انضم الطيار ${p.name}`, 'info');
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'player:left') {
      const id = String(msg.id);
      const rp = this.remotePlayers.get(id);
      if (rp) {
        this.scene.remove(rp.rig.root);
        this.remotePlayers.delete(id);
      }
      if (this.currentMatch) {
        this.currentMatch = {
          ...this.currentMatch,
          players: this.currentMatch.players.filter((p) => p.id !== id),
        };
      }
      if (this.eliminated && this.spectatingTargetId === id) {
        this.ensureValidSpectateTarget();
      }
      if (typeof msg.name === 'string' && msg.name) {
        this.showToast(`غادر الطيار ${msg.name}`, 'info');
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'snapshot') {
      const players = (msg.players as NetPlayerState[]) ?? [];
      const seen = new Set<string>();
      for (const p of players) {
        if (p.id === this.myId) {
          this.score = p.score;
          this.kills = p.kills;
          this.deaths = p.deaths;
          continue;
        }
        seen.add(p.id);
        this.upsertRemotePlayer(p);
      }
      for (const [id, rp] of this.remotePlayers) {
        if (!seen.has(id)) {
          this.scene.remove(rp.rig.root);
          this.remotePlayers.delete(id);
        }
      }
      const drones = (msg.drones as Array<{ id: string; name: string; hp: number; maxHp: number; alive: boolean; pos: { x: number; y: number; z: number } }>) ?? [];
      for (const d of drones) {
        this.upsertDrone(d);
      }
      return;
    }

    if (type === 'crate:update') {
      this.setCrateActive(String(msg.id), Boolean(msg.active));
      this.pushHudSnapshot();
      return;
    }

    if (type === 'item:granted') {
      if (typeof msg.crateId === 'string') {
        this.setCrateActive(msg.crateId, false);
        const mesh = this.worldRefs.crateMeshes.get(msg.crateId);
        if (mesh) this.spawnExplosion(mesh.position, 9.5, 0xfbbf24, false);
      }
      this.boostEnergy = Math.min(100, this.boostEnergy + 30);
      this.turboRemaining = Math.max(this.turboRemaining, 0.75);
      const item = msg.item as PowerUpType;
      this.equippedItem = item;
      this.audio.playPickup();
      const labels: Record<PowerUpType, string> = {
        homing_rocket: 'حصلت على صاروخ موجّه!',
        triple_rocket: 'حصلت على 3 صواريخ متفجرة!',
        shield: 'حصلت على درع الطاقة!',
        turbo: 'حصلت على نفاث فائق!',
        emp_mine: 'حصلت على لغم فضائي!',
        repair: 'حصلت على إصلاح سريع!',
      };
      this.showToast(labels[item] ?? 'تم التقاط صندوق طاقة!', 'power');
      this.pushHudSnapshot();
      return;
    }

    if (type === 'projectile:spawn') {
      const ownerId = String(msg.ownerId);
      if (ownerId === this.myId) return;
      const pos = msg.pos as { x: number; y: number; z: number };
      const dir = msg.dir as { x: number; y: number; z: number };
      const kind = String(msg.kind) as ProjectileEntity['kind'];
      const rp = this.remotePlayers.get(ownerId);
      if (rp && kind === 'laser') {
        rp.rig.triggerMuzzleFlash('both', 0xfb7185);
      } else if (rp && (kind === 'homing_rocket' || kind === 'triple_rocket')) {
        rp.rig.triggerMuzzleFlash('both', 0xfbbf24);
      }
      this.spawnProjectileVisual(
        String(msg.id),
        ownerId,
        kind,
        new THREE.Vector3(pos.x, pos.y, pos.z),
        new THREE.Vector3(dir.x, dir.y, dir.z).normalize(),
        typeof msg.targetId === 'string' ? msg.targetId : undefined,
        false,
      );
      return;
    }

    if (type === 'player:hit') {
      const victimId = String(msg.victimId);
      const weapon = String(msg.weapon ?? 'laser');
      const heavy = weapon !== 'laser';
      const impactColor = weapon === 'emp_mine' ? 0xa855f7 : weapon === 'laser' ? 0x38bdf8 : 0xf97316;
      if (victimId === this.myId) {
        this.hp = Number(msg.hp ?? this.hp);
        this.damageFlashAlpha = 0.9;
        this.cameraShake = Math.max(this.cameraShake, heavy ? 0.95 : 0.45);
        this.spawnExplosion(this.pos, heavy ? 14 : 6.2, impactColor, heavy);
        this.audio.playExplosion();
      } else {
        const rp = this.remotePlayers.get(victimId);
        if (rp && String(msg.shooterId) !== this.myId) {
          this.spawnExplosion(rp.rig.root.position, heavy ? 14 : 6.0, impactColor, heavy);
        }
        if (String(msg.shooterId) === this.myId) {
          this.hitMarkerAlpha = 1;
          this.audio.playHit();
        }
      }
      return;
    }

    if (type === 'player:shield_block') {
      if (String(msg.id) === this.myId) {
        this.showToast('الدرع صدّ الضربة!', 'info');
      } else if (String(msg.shooterId) === this.myId) {
        this.showToast('الخصم محمي بدرع الطاقة', 'warn');
      }
      return;
    }

    if (type === 'player:ko') {
      const entry = msg.killFeed as KillFeedEntry | undefined;
      if (entry) {
        this.killFeed.unshift(entry);
        if (this.killFeed.length > 6) this.killFeed.length = 6;
      }
      const victimId = String(msg.victimId);
      const isElimination = Boolean(msg.eliminated);
      if (victimId === this.myId) {
        this.spawnExplosion(this.pos, 22, 0xf97316, true);
        this.cameraShake = Math.max(this.cameraShake, 1.3);
        this.audio.playExplosion();
        this.phase = 'destroyed';
        this.localRig.root.visible = false;
        this.localRig.shadowMesh.visible = false;
        this.mouseFiring = false;
        this.mouseAiming = false;
        this.touchFiring = false;
        this.touchAiming = false;
        this.exitPointerLock();
        this.killerInfo = {
          name: String(msg.killerName ?? 'طيار'),
          pilotId: msg.killerPilotId as PilotId | undefined,
        };
        if (isElimination) {
          this.eliminated = true;
          this.respawnTimer = 0;
          this.ensureValidSpectateTarget();
          this.showToast('أُقصيت من الجولة! تشاهد الآن باقي الطيارين', 'warn');
        } else {
          this.eliminated = false;
          this.respawnTimer = WORLD.RESPAWN_MS / 1000;
        }
      } else {
        const rp = this.remotePlayers.get(victimId);
        if (rp) {
          this.spawnExplosion(rp.rig.root.position, 22, 0xf97316, true);
          if (isElimination) {
            rp.data.phase = 'destroyed';
            rp.rig.root.visible = false;
          }
        }
        if (this.eliminated && this.spectatingTargetId === victimId) {
          this.ensureValidSpectateTarget();
        }
        if (String(msg.killerId) === this.myId) {
          this.cameraShake = Math.max(this.cameraShake, 0.75);
          this.showToast('إسقاط رائع! +100 نقطة', 'power');
          this.audio.playExplosion();
        }
      }
      this.pushHudSnapshot();
      return;
    }

    if (type === 'drone:hit') {
      const drone = this.drones.get(String(msg.droneId));
      if (drone && String(msg.killerId) !== this.myId) {
        this.spawnExplosion(drone.mesh.position, 6.2, 0xf59e0b, false);
      }
      if (String(msg.killerId) === this.myId) {
        this.hitMarkerAlpha = 1;
        this.audio.playHit();
      }
      return;
    }

    if (type === 'drone:ko') {
      const drone = this.drones.get(String(msg.droneId));
      if (drone) {
        drone.alive = false;
        drone.mesh.visible = false;
        this.spawnExplosion(drone.mesh.position, 18, 0xf59e0b, true);
      }
      const entry = msg.killFeed as KillFeedEntry | undefined;
      if (entry) {
        this.killFeed.unshift(entry);
        if (this.killFeed.length > 6) this.killFeed.length = 6;
      }
      if (String(msg.killerId) === this.myId) {
        this.audio.playExplosion();
        this.showToast('تدمير هدف مداري! +50 نقطة', 'power');
      }
      return;
    }

    if (type === 'player:respawn') {
      if (String(msg.id) === this.myId && this.phase === 'destroyed' && !this.eliminated) {
        this.respawnIntoOrbit();
      }
      return;
    }

    if (type === 'callout') {
      const senderId = String(msg.id);
      if (senderId !== this.myId) {
        this.showToast(`${String(msg.name)}: ${String(msg.text)}`, 'info');
      }
    }
  }

  private upsertRemotePlayer(p: NetPlayerState): void {
    let rp = this.remotePlayers.get(p.id);
    if (!rp) {
      const rig = createAircraftModel(p.pilotId, false);
      rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      this.scene.add(rig.root);
      rp = {
        id: p.id,
        rig,
        data: p,
        targetPos: new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z),
        targetQuat: new THREE.Quaternion(p.quat.x, p.quat.y, p.quat.z, p.quat.w),
      };
      this.remotePlayers.set(p.id, rp);
    } else {
      if (rp.data.pilotId !== p.pilotId) {
        rp.rig.setPilotAppearance(p.pilotId);
      }
      rp.data = p;
      rp.targetPos.set(p.pos.x, p.pos.y, p.pos.z);
      rp.targetQuat.set(p.quat.x, p.quat.y, p.quat.z, p.quat.w);
    }
    rp.rig.root.visible = p.phase !== 'destroyed';
    rp.rig.shieldMesh.visible = p.shieldActive;
    rp.rig.gearGroup.visible = p.gearDown;
  }

  private upsertDrone(d: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    alive: boolean;
    pos: { x: number; y: number; z: number };
  }): void {
    let drone = this.drones.get(d.id);
    if (!drone) {
      const mesh = createDroneMesh();
      mesh.position.set(d.pos.x, d.pos.y, d.pos.z);
      this.scene.add(mesh);
      drone = {
        id: d.id,
        name: d.name,
        mesh,
        hp: d.hp,
        maxHp: d.maxHp,
        alive: d.alive,
        targetPos: new THREE.Vector3(d.pos.x, d.pos.y, d.pos.z),
      };
      this.drones.set(d.id, drone);
    } else {
      drone.hp = d.hp;
      drone.alive = d.alive;
      drone.targetPos.set(d.pos.x, d.pos.y, d.pos.z);
    }
    drone.mesh.visible = d.alive;
  }

  private setCrateActive(id: string, active: boolean): void {
    this.crateStates.set(id, active);
    const mesh = this.worldRefs.crateMeshes.get(id);
    if (mesh) {
      mesh.visible = active;
      mesh.traverse((child) => {
        child.visible = active;
      });
      if (active) {
        mesh.position.set(
          Number(mesh.userData.baseX ?? mesh.position.x),
          Number(mesh.userData.baseY ?? mesh.position.y),
          Number(mesh.userData.baseZ ?? mesh.position.z),
        );
        mesh.scale.set(1, 1, 1);
      }
    }
  }

  // ---- Combat & Items ----

  private getAimDirection(out: THREE.Vector3): THREE.Vector3 {
    if (this.cameraMode === 'front') {
      return out.set(0, 0, -1).applyQuaternion(this.localRig.root.quaternion).normalize();
    }
    this.camera.getWorldDirection(out);
    return out.normalize();
  }

  private fireCannon(): void {
    if (this.eliminated || this.phase !== 'flight') return;
    const aimDir = this.getAimDirection(_v1);
    const quat = this.localRig.root.quaternion;
    const aiming = this.mouseAiming || this.touchAiming || this.keys.has('KeyQ');

    // Converge wing-pod shots cleanly onto locked enemy, nearest in-cone distant target, or long forward point!
    const convergePoint = _v2.copy(this.pos).addScaledVector(aimDir, aiming ? 380 : 280);
    let assistedTargetId: string | null = this.lockedTargetId;
    if (!assistedTargetId) {
      let bestDot = aiming ? 0.945 : 0.968;
      const tryAssist = (id: string, targetPos: THREE.Vector3) => {
        const dist = targetPos.distanceTo(this.pos);
        if (dist < 18 || dist > 980) return;
        const toTarget = _v3.subVectors(targetPos, this.pos).normalize();
        const dot = aimDir.dot(toTarget);
        if (dot > bestDot) {
          bestDot = dot;
          assistedTargetId = id;
        }
      };
      for (const rp of this.remotePlayers.values()) {
        if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
        tryAssist(rp.id, rp.rig.root.position);
      }
      for (const dr of this.drones.values()) {
        if (!dr.alive) continue;
        tryAssist(dr.id, dr.mesh.position);
      }
    }
    if (assistedTargetId) {
      const rp = this.remotePlayers.get(assistedTargetId);
      if (rp && rp.data.phase !== 'destroyed') convergePoint.copy(rp.rig.root.position);
      const dr = this.drones.get(assistedTargetId);
      if (dr && dr.alive) convergePoint.copy(dr.mesh.position);
    }

    // Fire from actual wingtip cannon barrels with crisp alternating/twin salvo cadence
    this.barrelToggle = (this.barrelToggle + 1) % 3;
    const sides: Array<-1 | 1> = this.barrelToggle === 0 ? [-1, 1] : this.barrelToggle === 1 ? [-1] : [1];
    const sideLabel = sides.length === 2 ? 'both' : sides[0] < 0 ? 'left' : 'right';

    this.localRig.triggerMuzzleFlash(sideLabel, aiming ? 0xfde047 : 0x7dd3fc);

    sides.forEach((side) => {
      const muzzleLocal = _v3.set(side * 3.8, -0.58, -2.55).applyQuaternion(quat);
      const spawnPos = this.pos.clone().add(muzzleLocal);
      const shotDir = convergePoint.clone().sub(spawnPos).normalize();
      // Subtle fighter autocannon dispersion so bursts feel alive & authentic
      shotDir.x += (Math.random() - 0.5) * 0.006;
      shotDir.y += (Math.random() - 0.5) * 0.006;
      shotDir.z += (Math.random() - 0.5) * 0.006;
      shotDir.normalize();

      const id = `l_${Math.random().toString(36).slice(2, 9)}`;
      this.spawnProjectileVisual(id, this.myId ?? 'local', 'laser', spawnPos, shotDir, undefined, true);
      this.send({
        type: 'fire',
        kind: 'laser',
        pos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
        dir: { x: shotDir.x, y: shotDir.y, z: shotDir.z },
      });
    });

    this.audio.playLaser();
    this.firePulse = 1;
    this.cameraShake = Math.min(0.65, this.cameraShake + (sides.length === 2 ? 0.16 : 0.1));
    this.fireCooldown = aiming ? 0.105 : 0.145;
  }

  private useEquippedItem(): void {
    if (this.eliminated || !this.equippedItem || this.phase !== 'flight') return;
    const item = this.equippedItem;
    this.equippedItem = null;

    if (item === 'shield') {
      this.shieldRemaining = 8.0;
      this.showToast('تم تفعيل درع الطاقة (8 ثوانٍ)', 'power');
      this.audio.playPickup();
      return;
    }

    if (item === 'turbo') {
      this.turboRemaining = 4.6;
      this.boostEnergy = 100;
      this.showToast('نفاث فائق نشط!', 'power');
      this.audio.playTakeoff();
      return;
    }

    if (item === 'repair') {
      this.hp = Math.min(WORLD.MAX_HP, this.hp + 45);
      this.send({ type: 'repair' });
      this.showToast('تم إصلاح الطائرة (+45)', 'power');
      this.audio.playPickup();
      return;
    }

    const dir = this.getAimDirection(_v1);
    const spawnPos = this.pos.clone().addScaledVector(dir, 6);

    if (item === 'homing_rocket') {
      const targetId = this.lockedTargetId ?? this.findNearestEnemyId(850);
      const id = `hr_${Math.random().toString(36).slice(2, 9)}`;
      this.localRig.triggerMuzzleFlash('both', 0xfbbf24);
      this.cameraShake = Math.max(this.cameraShake, 0.42);
      this.firePulse = 1;
      this.spawnProjectileVisual(id, this.myId ?? 'local', 'homing_rocket', spawnPos, dir.clone(), targetId ?? undefined, true);
      this.send({
        type: 'fire',
        kind: 'homing_rocket',
        pos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
        dir: { x: dir.x, y: dir.y, z: dir.z },
        targetId: targetId ?? undefined,
      });
      this.audio.playRocket();
      this.showToast(targetId ? 'إطلاق صاروخ موجّه على الهدف!' : 'إطلاق صاروخ!', 'power');
      return;
    }

    if (item === 'triple_rocket') {
      this.localRig.triggerMuzzleFlash('both', 0xfb923c);
      this.cameraShake = Math.max(this.cameraShake, 0.55);
      this.firePulse = 1;
      const right = _right.set(1, 0, 0).applyQuaternion(this.localRig.root.quaternion);
      [-0.1, 0, 0.1].forEach((spread, idx) => {
        const d = dir.clone().addScaledVector(right, spread).normalize();
        const p = spawnPos.clone().addScaledVector(right, (idx - 1) * 2.2);
        const id = `tr_${Math.random().toString(36).slice(2, 9)}`;
        this.spawnProjectileVisual(id, this.myId ?? 'local', 'triple_rocket', p, d, undefined, true);
        this.send({
          type: 'fire',
          kind: 'triple_rocket',
          pos: { x: p.x, y: p.y, z: p.z },
          dir: { x: d.x, y: d.y, z: d.z },
        });
      });
      this.audio.playRocket();
      this.showToast('رشقة ثلاث صواريخ!', 'power');
      return;
    }

    if (item === 'emp_mine') {
      const minePos = this.pos.clone().addScaledVector(dir, -9);
      const id = `em_${Math.random().toString(36).slice(2, 9)}`;
      this.spawnProjectileVisual(id, this.myId ?? 'local', 'emp_mine', minePos, new THREE.Vector3(), undefined, true);
      this.send({
        type: 'fire',
        kind: 'emp_mine',
        pos: { x: minePos.x, y: minePos.y, z: minePos.z },
        dir: { x: 0, y: 0, z: 0 },
      });
      this.audio.playPickup();
      this.showToast('تم إسقاط لغم فضائي!', 'warn');
    }
  }

  private findNearestEnemyId(maxDist: number): string | null {
    let bestId: string | null = null;
    let bestDist = maxDist;
    for (const rp of this.remotePlayers.values()) {
      if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
      const d = rp.rig.root.position.distanceTo(this.pos);
      if (d < bestDist) {
        bestDist = d;
        bestId = rp.id;
      }
    }
    for (const dr of this.drones.values()) {
      if (!dr.alive) continue;
      const d = dr.mesh.position.distanceTo(this.pos);
      if (d < bestDist) {
        bestDist = d;
        bestId = dr.id;
      }
    }
    return bestId;
  }

  private spawnProjectileVisual(
    id: string,
    ownerId: string,
    kind: ProjectileEntity['kind'],
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    targetId: string | undefined,
    isLocal: boolean,
  ): void {
    let mesh: THREE.Object3D;
    let vel: THREE.Vector3;
    let ttl: number;

    if (kind === 'laser') {
      // High-impact dual-layer energy bolt: white-hot core + additive outer plasma halo + tracer tail!
      const bolt = new THREE.Group();
      const auraColor = isLocal ? 0x38bdf8 : 0xf43f5e;
      const core = new THREE.Mesh(
        this.laserCoreGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      const glow = new THREE.Mesh(
        this.laserGlowGeo,
        new THREE.MeshBasicMaterial({
          color: auraColor,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const tail = new THREE.Mesh(
        this.laserTailGeo,
        new THREE.MeshBasicMaterial({
          color: auraColor,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      tail.position.z = -8.4;
      bolt.add(core, glow, tail);
      mesh = bolt;
      vel = dir.clone().multiplyScalar(460);
      ttl = 2.8;
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().add(dir));
    } else if (kind === 'emp_mine') {
      mesh = createEmpMineMesh();
      vel = new THREE.Vector3(0, 0, 0);
      ttl = 22.0;
      mesh.position.copy(pos);
    } else {
      mesh = createRocketMesh(kind === 'homing_rocket' ? 0xef4444 : 0xf97316);
      vel = dir.clone().multiplyScalar(kind === 'homing_rocket' ? 265 : 290);
      ttl = 6.8;
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().add(dir));
    }

    this.scene.add(mesh);
    this.projectiles.push({ id, ownerId, kind, mesh, vel, targetId, ttl, isLocal, trailTimer: 0 });
  }

  private spawnSmokePuff(pos: THREE.Vector3, maxScale: number, colorHex: number, duration = 0.55): void {
    const mesh = new THREE.Mesh(
      this.smokeQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.smokeTex,
        color: colorHex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.copy(pos);
    mesh.rotation.z = Math.random() * Math.PI * 2;
    this.scene.add(mesh);
    this.explosions.push({
      mesh,
      age: 0,
      duration,
      startScale: 0.4,
      maxScale,
      startOpacity: 0.55,
      isBillboard: true,
    });
  }

  private spawnExplosion(pos: THREE.Vector3, maxScale: number, colorHex: number, isHeavy = false): void {
    // 1. Hot blinding white-gold flash core
    const core = new THREE.Mesh(
      this.explosionGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfefce8,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    core.position.copy(pos);
    this.scene.add(core);
    this.explosions.push({
      mesh: core,
      age: 0,
      duration: isHeavy ? 0.28 : 0.16,
      startScale: 0.5,
      maxScale: maxScale * 0.65,
      startOpacity: 1,
    });

    // 2. Fiery outer blast fireball
    const ball = new THREE.Mesh(
      this.explosionGeo,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ball.position.copy(pos);
    this.scene.add(ball);
    this.explosions.push({
      mesh: ball,
      age: 0,
      duration: isHeavy ? 0.52 : 0.3,
      startScale: 0.4,
      maxScale,
      startOpacity: 0.9,
    });

    // 3. Expanding glowing shockwave ring
    const ring = new THREE.Mesh(
      this.shockRingGeo,
      new THREE.MeshBasicMaterial({
        map: this.shockRingTex,
        color: isHeavy ? 0xfbbf24 : colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    ring.position.copy(pos);
    ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    this.scene.add(ring);
    this.explosions.push({
      mesh: ring,
      age: 0,
      duration: isHeavy ? 0.46 : 0.28,
      startScale: 0.6,
      maxScale: maxScale * 1.15,
      startOpacity: 0.95,
    });

    // 4. Radial flying spark streaks for crunchy impact feel
    const sparkCount = isHeavy ? 14 : 6;
    for (let i = 0; i < sparkCount; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const speed = (isHeavy ? 68 : 42) + Math.random() * (isHeavy ? 72 : 38);
      const spark = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfef08a : colorHex,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      spark.position.copy(pos);
      spark.lookAt(pos.clone().add(dir));
      this.scene.add(spark);
      this.explosions.push({
        mesh: spark,
        age: 0,
        duration: (isHeavy ? 0.52 : 0.28) + Math.random() * 0.16,
        startScale: isHeavy ? 1.25 : 0.65,
        maxScale: 0.2,
        startOpacity: 0.95,
        vel: dir.multiplyScalar(speed),
        drag: 3.0,
      });
    }

    if (isHeavy) {
      this.spawnSmokePuff(pos, maxScale * 0.72, 0x475569, 0.95);
    }
  }

  private showToast(text: string, tone: NonNullable<HudSnapshot['toast']>['tone']): void {
    this.toastCounter += 1;
    this.activeToast = { id: this.toastCounter, text, tone };
    this.toastExpiresAt = performance.now() + 2600;
  }

  // ---- Main Simulation & Render Loop ----

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    this.stepWorldAnimations(dt);
    this.stepLocalFlight(dt, now);
    this.stepRemoteEntities(dt);
    this.stepProjectilesAndExplosions(dt);
    this.updateAtmosphereAndCamera(dt, now);

    this.renderer.render(this.scene, this.camera);

    if (now - this.lastNetPush >= 50 && this.wsConnected && this.currentMatch?.status === 'active' && !this.eliminated) {
      this.lastNetPush = now;
      this.send({
        type: 'state',
        pos: { x: this.pos.x, y: this.pos.y, z: this.pos.z },
        quat: {
          x: this.localRig.root.quaternion.x,
          y: this.localRig.root.quaternion.y,
          z: this.localRig.root.quaternion.z,
          w: this.localRig.root.quaternion.w,
        },
        speed: this.speed,
        shieldActive: this.shieldRemaining > 0,
        turboActive: this.turboRemaining > 0,
        gearDown: this.pos.y < 14,
        phase: this.phase,
      });
    }

    if (now - this.lastHudPush >= 66) {
      this.lastHudPush = now;
      this.pushHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private stepWorldAnimations(dt: number): void {
    this.worldRefs.radarDish.rotation.y += dt * 1.4;
    this.worldRefs.earthMesh.rotation.y += dt * 0.01;
    this.worldRefs.cloudsGroup.rotation.y += dt * 0.005;

    // Gentle Sun pulse & clean Solar System planets orbiting smoothly around the Sun!
    this.worldRefs.sunGroup.rotation.y += dt * 0.08;
    for (const pl of this.worldRefs.planets) {
      const angle = pl.phase + this.elapsed * pl.orbitSpeed;
      pl.group.position.set(
        Math.cos(angle) * pl.orbitRadius,
        0,
        Math.sin(angle) * pl.orbitRadius,
      );
      pl.mesh.rotation.y += dt * pl.spinSpeed;
      if (pl.moon) {
        const ma = this.elapsed * 0.85;
        pl.moon.position.set(Math.cos(ma) * 23, 2, Math.sin(ma) * 23);
      }
    }

    this.worldRefs.launchRings.forEach((ring, i) => {
      ring.rotation.z = this.elapsed * (0.28 + i * 0.05);
    });

    // Spin local propeller smoothly!
    const propSpeed = this.phase === 'flight' ? 28 + this.speed * 0.14 : 9;
    this.localRig.propGroup.rotation.z += dt * propSpeed;
    (this.localRig.propBlurDisc.material as THREE.MeshBasicMaterial).opacity =
      this.phase === 'flight' ? 0.55 : 0.25;

    for (const [id, crate] of this.worldRefs.crateMeshes.entries()) {
      if (!this.crateStates.get(id) || !crate.visible) continue;
      crate.rotation.y += dt * 1.45;
      const distToPlane = crate.position.distanceTo(this.pos);
      const magnetRange = 60;
      if (this.phase === 'flight' && !this.eliminated && !this.equippedItem && distToPlane < magnetRange) {
        // Unified magnetic pull across desktop & mobile so mid-air catches feel smooth and fair!
        const pullRate = 1 - Math.exp(-8.0 * dt);
        crate.position.lerp(this.pos, pullRate);
        const pulse = 1.08 + Math.sin(this.elapsed * 14) * 0.1;
        crate.scale.setScalar(pulse);
      } else {
        const bx = Number(crate.userData.baseX ?? crate.position.x);
        const by = Number(crate.userData.baseY ?? crate.position.y) + Math.sin(this.elapsed * 2.2 + Number(crate.userData.phase)) * 1.5;
        const bz = Number(crate.userData.baseZ ?? crate.position.z);
        const restore = 1 - Math.exp(-3.0 * dt);
        crate.position.x = THREE.MathUtils.lerp(crate.position.x, bx, restore);
        crate.position.y = THREE.MathUtils.lerp(crate.position.y, by, restore);
        crate.position.z = THREE.MathUtils.lerp(crate.position.z, bz, restore);
        const pulse = 1 + Math.sin(this.elapsed * 3.4 + Number(crate.userData.phase)) * 0.08;
        crate.scale.setScalar(pulse);
      }
    }

    if (this.activeToast && performance.now() > this.toastExpiresAt) {
      this.activeToast = null;
    }
    this.ringCooldown = Math.max(0, this.ringCooldown - dt);
    this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - dt * 3.5);
    this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.4);
  }

  private stepLocalFlight(dt: number, now: number): void {
    if (this.phase === 'destroyed') {
      this.respawnTimer = this.eliminated ? 0 : Math.max(0, this.respawnTimer - dt);
      this.audio.updateEngine(0, false, false);
      return;
    }

    if (this.phase === 'hangar' || this.phase === 'runway') {
      this.speed = 0;
      this.yawVel = 0;
      this.pitchVel = 0;
      this.vertVelCur = 0;
      this.localRig.gearGroup.visible = true;
      this.localRig.shadowMesh.visible = true;
      this.localRig.shadowMesh.position.set(this.pos.x, 0.36, this.pos.z);
      this.localRig.shadowMesh.scale.set(1, 1, 1);
      this.localRig.root.position.copy(this.pos);
      this.localRig.root.rotation.set(0, 0, 0);
      this.localRig.pilotGroup.rotation.y = THREE.MathUtils.damp(this.localRig.pilotGroup.rotation.y, 0, 6, dt);
      this.localRig.flames.forEach((f) => {
        f.scale.set(0.7, 0.7, 0.35 + Math.sin(this.elapsed * 24) * 0.08);
      });
      this.audio.updateEngine(0.08, false, this.phase === 'runway');
      return;
    }

    // Active flight!
    this.shieldRemaining = Math.max(0, this.shieldRemaining - dt);
    this.turboRemaining = Math.max(0, this.turboRemaining - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    const pilot = getPilotById(this.pilotId);
    const speedBonus = 1 + (pilot.speedStat - 80) * 0.008;
    const agilityBonus = 1 + (pilot.agilityStat - 80) * 0.01;

    // Clean, intuitive dual controls:
    // • Arrow Left/Right OR A/D  -> smooth yaw turn + coordinated banking roll
    // • Arrow Up / Down          -> intuitive non-inverted climb/dive pitch!
    // • W / S                    -> throttle speed up / airbrake slow down
    // • Space (المسطرة)          -> level vertical climb (keeps wings/nose level)
    // • C                        -> level vertical descend (keeps wings/nose level)
    // • Shift                    -> turbo afterburner boost
    const fwd = this.keys.has('KeyW');
    const back = this.keys.has('KeyS');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const arrowUp = this.keys.has('ArrowUp');
    const arrowDown = this.keys.has('ArrowDown');
    const climbKey = this.keys.has('Space') || this.keys.has('PageUp') || this.touchClimb;
    const descendKey = this.keys.has('KeyC') || this.keys.has('PageDown') || this.touchDescend;
    const boostKey = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost;
    const firePressed = this.mouseFiring || this.touchFiring || this.keys.has('KeyF') || this.keys.has('KeyJ');
    const aimPressed = this.mouseAiming || this.touchAiming || this.keys.has('KeyQ');

    let turnInput = 0;
    if (left) turnInput += 1;
    if (right) turnInput -= 1;
    turnInput = THREE.MathUtils.clamp(turnInput - this.touchStickX, -1, 1);

    let pitchInput = this.touchStickY * -0.9;
    if (arrowUp) pitchInput += 1;
    if (arrowDown) pitchInput -= 1;
    pitchInput = THREE.MathUtils.clamp(pitchInput, -1, 1);

    let targetVertVel = 0;
    const vertSpeed = 108;
    if (climbKey) targetVertVel += vertSpeed;
    if (descendKey) targetVertVel -= vertSpeed;
    this.vertVelCur = THREE.MathUtils.damp(this.vertVelCur, targetVertVel, 8.0, dt);

    // Track previous position for swept crate pickup (prevents tunneling during high-speed boosts)
    const prevX = this.pos.x;
    const prevY = this.pos.y;
    const prevZ = this.pos.z;

    // Assisted runway-to-space ascent boost
    if (this.autoLaunchRemaining > 0) {
      this.autoLaunchRemaining -= dt;
      const targetAscentPitch = 0.54;
      this.pitch = THREE.MathUtils.damp(this.pitch, targetAscentPitch, 2.6, dt);
      this.speed = THREE.MathUtils.damp(this.speed, 180 * speedBonus, 2.8, dt);
      if (this.pos.y >= WORLD.SPACE_Y + 35) {
        this.autoLaunchRemaining = 0;
      }
    } else {
      // Unified fair steering physics across desktop & mobile cross-play
      const targetYawVel = turnInput * 2.15 * agilityBonus;
      this.yawVel = THREE.MathUtils.damp(this.yawVel, targetYawVel, 9.2, dt);
      this.yaw += this.yawVel * dt;

      if (Math.abs(pitchInput) > 0.01) {
        const targetPitchVel = pitchInput * 1.48 * agilityBonus;
        this.pitchVel = THREE.MathUtils.damp(this.pitchVel, targetPitchVel, 9.0, dt);
        this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -0.98, 0.98);
      } else {
        this.pitchVel = THREE.MathUtils.damp(this.pitchVel, 0, 10, dt);
        if (climbKey || descendKey) {
          // Keep nose & wings comfortably level while climbing/descending via Space / C
          this.pitch = THREE.MathUtils.damp(this.pitch, 0, 5.2, dt);
        } else if (this.touchMode || now - this.lastMouseSteerAt > 1400) {
          // Gentle horizon auto-level so flight stays effortless on phones & keyboard
          this.pitch = THREE.MathUtils.damp(this.pitch, 0, 1.5, dt);
        }
      }

      // Unified fast & fun throttle + turbo boost across desktop & mobile
      const wantsBoost = (boostKey && this.boostEnergy > 6) || this.turboRemaining > 0;
      if (wantsBoost && this.turboRemaining <= 0) {
        this.boostEnergy = Math.max(0, this.boostEnergy - dt * 22);
      } else {
        this.boostEnergy = Math.min(100, this.boostEnergy + dt * 26);
      }

      let targetSpeed = 110 * speedBonus;
      if (fwd) targetSpeed = 142 * speedBonus;
      if (back) targetSpeed = 48 * speedBonus;
      if (aimPressed) targetSpeed = Math.min(targetSpeed, 90);
      if (wantsBoost) targetSpeed = 220 * speedBonus;
      if (this.turboRemaining > 0) targetSpeed = 250 * speedBonus;

      this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, 3.8, dt);
    }

    // Coordinated banking angle + subtle live pilot head turn into the turn
    const targetBank = THREE.MathUtils.clamp(this.yawVel * 0.34, -0.62, 0.62);
    this.bankVisual = THREE.MathUtils.damp(this.bankVisual, targetBank, 7.2, dt);
    this.localRig.pilotGroup.rotation.y = THREE.MathUtils.damp(
      this.localRig.pilotGroup.rotation.y,
      THREE.MathUtils.clamp(this.yawVel * 0.14, -0.22, 0.22),
      6.5,
      dt,
    );

    // Apply orientation & smooth forward + level vertical motion
    _e1.set(this.pitch, this.yaw, this.bankVisual, 'YXZ');
    this.localRig.root.quaternion.setFromEuler(_e1);

    _forward.set(0, 0, -1).applyQuaternion(this.localRig.root.quaternion);
    this.pos.addScaledVector(_forward, this.speed * dt);
    if (Math.abs(this.vertVelCur) > 0.05) {
      this.pos.y += this.vertVelCur * dt;
    }

    // World soft bounds with shortest-angle turn back (ZERO 360° spinning bug!)
    const horizDist = Math.hypot(this.pos.x, this.pos.z);
    if (horizDist > WORLD.ARENA_RADIUS) {
      const pull = WORLD.ARENA_RADIUS / horizDist;
      this.pos.x *= pull;
      this.pos.z *= pull;
      const toCenterYaw = Math.atan2(this.pos.x, this.pos.z);
      const diff = Math.atan2(Math.sin(toCenterYaw - this.yaw), Math.cos(toCenterYaw - this.yaw));
      this.yaw += diff * (1 - Math.exp(-2.2 * dt));
    }
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, WORLD.MIN_Y, WORLD.MAX_Y);
    if (this.pos.y <= WORLD.MIN_Y + 0.5 && this.pitch < 0) {
      this.pitch = 0.08;
      this.pitchVel = 0;
    }

    this.localRig.root.position.copy(this.pos);
    this.localRig.gearGroup.visible = this.pos.y < 14;
    this.localRig.shadowMesh.visible = this.pos.y < 42;
    if (this.localRig.shadowMesh.visible) {
      this.localRig.shadowMesh.position.set(this.pos.x, 0.36, this.pos.z);
      const sc = Math.max(0.35, 1 - this.pos.y / 50);
      this.localRig.shadowMesh.scale.set(sc, sc, 1);
    }
    this.localRig.shieldMesh.visible = this.shieldRemaining > 0;
    if (this.shieldRemaining > 0) {
      this.localRig.shieldMesh.rotation.y += dt * 1.4;
    }

    // Afterburner flames
    const boostVisual = this.turboRemaining > 0 || boostKey || this.autoLaunchRemaining > 0;
    const flameLen = (0.65 + (this.speed / 150) * 1.1) * (boostVisual ? 1.85 : 1) + Math.sin(this.elapsed * 32) * 0.14;
    this.localRig.flames.forEach((f) => {
      f.scale.set(boostVisual ? 1.25 : 1, boostVisual ? 1.25 : 1, flameLen);
    });

    // Space entry notification!
    if (!this.inSpace && this.pos.y >= WORLD.SPACE_Y) {
      this.inSpace = true;
      this.audio.playSpaceEnter();
      this.showToast('دخلت المدار الفضائي! اجمع الصناديق وقاتل الخصوم', 'power');
    } else if (this.inSpace && this.pos.y < WORLD.SPACE_Y - 25) {
      this.inSpace = false;
      this.showToast('دخلت الغلاف الجوي نحو المطار', 'info');
    }

    // Engine sound
    this.audio.updateEngine(THREE.MathUtils.clamp(this.speed / 190, 0, 1), boostVisual, true);

    // Check Orbital Speed Boost Rings!
    if (this.ringCooldown <= 0 && this.inSpace) {
      for (const br of this.worldRefs.boostRings) {
        if (this.pos.distanceTo(br.mesh.position) < br.radius) {
          this.ringCooldown = 1.4;
          this.turboRemaining = Math.max(this.turboRemaining, 2.4);
          this.boostEnergy = 100;
          this.audio.playTakeoff();
          this.showToast('حلقة تسريع مدارية! سرعة فائقة!', 'power');
          break;
        }
      }
    }

    // Count enemies behind the plane so the pilot knows when to look back / switch to front camera!
    _forward.set(0, 0, -1).applyQuaternion(this.localRig.root.quaternion);
    let behindCount = 0;
    for (const rp of this.remotePlayers.values()) {
      if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
      _v2.subVectors(rp.rig.root.position, this.pos);
      const dist = _v2.length();
      if (dist < 220 && _v2.normalize().dot(_forward) < -0.3) {
        behindCount += 1;
      }
    }
    this.rearThreatCount = behindCount;

    // Check Crash-style "?" Crate pickups with swept segment test (fair unified radius across desktop & mobile!)
    if (!this.equippedItem) {
      const pickupRadius = 26;
      const pickupRadiusSq = pickupRadius * pickupRadius;
      const segDx = this.pos.x - prevX;
      const segDy = this.pos.y - prevY;
      const segDz = this.pos.z - prevZ;
      const segLenSq = segDx * segDx + segDy * segDy + segDz * segDz;

      for (const def of CRATE_SPAWNS) {
        if (!this.crateStates.get(def.id)) continue;
        const mesh = this.worldRefs.crateMeshes.get(def.id);
        if (!mesh) continue;

        const mx = mesh.position.x;
        const my = mesh.position.y;
        const mz = mesh.position.z;
        let tSeg = 0;
        if (segLenSq > 0.0001) {
          tSeg = THREE.MathUtils.clamp(
            ((mx - prevX) * segDx + (my - prevY) * segDy + (mz - prevZ) * segDz) / segLenSq,
            0,
            1,
          );
        }
        const cx = prevX + segDx * tSeg;
        const cy = prevY + segDy * tSeg;
        const cz = prevZ + segDz * tSeg;
        const distSq = (mx - cx) * (mx - cx) + (my - cy) * (my - cy) + (mz - cz) * (mz - cz);

        if (distSq <= pickupRadiusSq) {
          this.setCrateActive(def.id, false);
          if (this.wsConnected) {
            this.send({ type: 'pickup', crateId: def.id });
            this.pushHudSnapshot();
          } else {
            this.boostEnergy = Math.min(100, this.boostEnergy + 30);
            this.turboRemaining = Math.max(this.turboRemaining, 0.75);
            this.spawnExplosion(mesh.position, 9.5, 0xfbbf24, false);
            const pool: PowerUpType[] = ['homing_rocket', 'triple_rocket', 'shield', 'turbo', 'emp_mine', 'repair'];
            const item = pool[Math.floor(Math.random() * pool.length)];
            this.equippedItem = item;
            this.score += 10;
            this.audio.playPickup();
            this.showToast('تم التقاط صندوق طاقة!', 'power');
            this.pushHudSnapshot();
          }
          break;
        }
      }
    }

    // Lock-on targeting while aiming (Right-Click / Q / Touch Aim)
    this.updateLockOn(dt, aimPressed);

    // Firing
    if (firePressed && this.fireCooldown <= 0) {
      this.fireCannon();
    }

    // Auto-camera tracking behind jet using shortest-angle delta so it never snaps across ±π
    const keyboardTurnActive = Math.abs(turnInput) > 0.01 || Math.abs(pitchInput) > 0.01 || now - this.lastMouseSteerAt > 1200;
    const camLambda = keyboardTurnActive ? 6.4 : 12.5;
    const camDiff = Math.atan2(Math.sin(this.yaw - this.cameraYaw), Math.cos(this.yaw - this.cameraYaw));
    this.cameraYaw += camDiff * (1 - Math.exp(-camLambda * dt));
    const targetCamPitch = keyboardTurnActive ? this.pitch * 0.72 + 0.08 : this.pitch * 0.85 + 0.05;
    this.cameraPitch = THREE.MathUtils.damp(this.cameraPitch, targetCamPitch, keyboardTurnActive ? 5.2 : 10, dt);
  }

  private updateLockOn(dt: number, aimPressed: boolean): void {
    if (!aimPressed) {
      this.lockedTargetId = null;
      this.lockedTargetName = null;
      this.lockDuration = 0;
      return;
    }

    this.camera.getWorldDirection(_forward);
    let bestId: string | null = null;
    let bestName: string | null = null;
    let bestDot = 0.84; // unified fair lock-on cone across desktop & mobile

    const consider = (id: string, name: string, targetPos: THREE.Vector3) => {
      const dist = targetPos.distanceTo(this.pos);
      if (dist > 980 || dist < 12) return;
      _v2.subVectors(targetPos, this.camera.position).normalize();
      const dot = _forward.dot(_v2);
      if (dot > bestDot) {
        bestDot = dot;
        bestId = id;
        bestName = name;
      }
    };

    for (const rp of this.remotePlayers.values()) {
      if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
      consider(rp.id, rp.data.name, rp.rig.root.position);
    }
    for (const dr of this.drones.values()) {
      if (!dr.alive) continue;
      consider(dr.id, dr.name, dr.mesh.position);
    }

    if (bestId) {
      if (this.lockedTargetId !== bestId) {
        this.lockDuration = 0;
      }
      this.lockedTargetId = bestId;
      this.lockedTargetName = bestName;
      this.lockDuration += dt;
      this.audio.playLockBeep(this.lockDuration > 0.45);
    } else {
      this.lockedTargetId = null;
      this.lockedTargetName = null;
      this.lockDuration = 0;
    }
  }

  private stepRemoteEntities(dt: number): void {
    const smooth = 1 - Math.exp(-12 * dt);
    for (const rp of this.remotePlayers.values()) {
      rp.rig.root.position.lerp(rp.targetPos, smooth);
      rp.rig.root.quaternion.slerp(rp.targetQuat, smooth);
      rp.rig.propGroup.rotation.z += dt * (rp.data.speed > 20 ? 32 : 9);
      const flameLen = rp.data.turboActive ? 2.4 : rp.data.speed > 40 ? 1.3 : 0.45;
      rp.rig.flames.forEach((f) => f.scale.set(1, 1, flameLen));
      if (rp.rig.shieldMesh.visible) rp.rig.shieldMesh.rotation.y += dt * 1.6;
    }
    if (!this.wsConnected && this.drones.size > 0) {
      const timeSec = Date.now() * 0.001;
      for (const def of DRONE_SPAWNS) {
        const dr = this.drones.get(def.id);
        if (!dr) continue;
        const p = getDronePosition(def, timeSec);
        dr.targetPos.set(p.x, p.y, p.z);
      }
    }
    for (const dr of this.drones.values()) {
      dr.mesh.position.lerp(dr.targetPos, smooth);
      dr.mesh.rotation.y += dt * 1.8;
      dr.mesh.rotation.x += dt * 0.7;
    }
  }

  private ensureOfflineDrones(): void {
    const timeSec = Date.now() * 0.001;
    DRONE_SPAWNS.forEach((def, idx) => {
      if (this.drones.has(def.id)) return;
      this.upsertDrone({
        id: def.id,
        name: `هدف مداري ${idx + 1}`,
        hp: 60,
        maxHp: 60,
        alive: true,
        pos: getDronePosition(def, timeSec),
      });
    });
  }

  private decayMuzzleFlashes(rig: AircraftRig, dt: number): void {
    for (let i = 0; i < rig.muzzleFlashes.length; i++) {
      if (rig.muzzleFlashTimers[i] > 0) {
        rig.muzzleFlashTimers[i] -= dt;
        const t = Math.max(0, rig.muzzleFlashTimers[i] / 0.085);
        rig.muzzleFlashes[i].visible = t > 0;
        const s = 0.65 + t * 0.7;
        rig.muzzleFlashes[i].scale.set(s, s, s);
      } else if (rig.muzzleFlashes[i].visible) {
        rig.muzzleFlashes[i].visible = false;
      }
    }
    if (rig.muzzleLight && rig.muzzleLight.intensity > 0.01) {
      rig.muzzleLight.intensity = THREE.MathUtils.damp(rig.muzzleLight.intensity, 0, 26, dt);
    }
  }

  private stepProjectilesAndExplosions(dt: number): void {
    this.firePulse = Math.max(0, this.firePulse - dt * 8.5);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 14, dt);
    this.decayMuzzleFlashes(this.localRig, dt);
    for (const rp of this.remotePlayers.values()) {
      this.decayMuzzleFlashes(rp.rig, dt);
    }

    const pointToSegmentDistSq = (
      pt: THREE.Vector3,
      a: THREE.Vector3,
      b: THREE.Vector3,
    ): number => {
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const lenSq = abx * abx + aby * aby + abz * abz;
      if (lenSq < 1e-6) {
        return pt.distanceToSquared(a);
      }
      let t = ((pt.x - a.x) * abx + (pt.y - a.y) * aby + (pt.z - a.z) * abz) / lenSq;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = a.x + abx * t - pt.x;
      const cy = a.y + aby * t - pt.y;
      const cz = a.z + abz * t - pt.z;
      return cx * cx + cy * cy + cz * cz;
    };

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ttl -= dt;
      const prevPos = _v1.copy(p.mesh.position);

      if (p.kind === 'emp_mine') {
        p.mesh.rotation.y += dt * 2.5;
        p.mesh.rotation.z = Math.sin(this.elapsed * 4) * 0.25;
      } else {
        // Homing rocket steering
        if (p.kind === 'homing_rocket' && p.targetId) {
          let targetPos: THREE.Vector3 | null = null;
          const rp = this.remotePlayers.get(p.targetId);
          if (rp && rp.data.phase !== 'destroyed') targetPos = rp.rig.root.position;
          const dr = this.drones.get(p.targetId);
          if (dr && dr.alive) targetPos = dr.mesh.position;
          if (p.targetId === this.myId) targetPos = this.pos;

          if (targetPos) {
            _v2.subVectors(targetPos, p.mesh.position).normalize().multiplyScalar(p.vel.length());
            p.vel.lerp(_v2, Math.min(1, dt * 6.0));
          }
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        _v3.copy(p.mesh.position).add(p.vel);
        p.mesh.lookAt(_v3);

        // Live rocket exhaust smoke & fiery ember trail!
        if (p.kind === 'homing_rocket' || p.kind === 'triple_rocket') {
          p.trailTimer -= dt;
          if (p.trailTimer <= 0) {
            p.trailTimer = 0.032;
            const exhaustPos = p.mesh.position.clone().addScaledVector(p.vel, -0.015);
            this.spawnSmokePuff(
              exhaustPos,
              p.kind === 'homing_rocket' ? 2.6 : 2.1,
              Math.random() > 0.45 ? 0xfdba74 : 0xcbd5e1,
              0.46,
            );
          }
        }
      }

      // Local shooter checks swept segment hits against remote players & drones (zero tunneling at long range!)
      let hit = false;
      if (p.isLocal) {
        const hitRadius = p.kind === 'emp_mine' ? 26 : p.kind === 'laser' ? 16.5 : 20;
        const hitRadiusSq = hitRadius * hitRadius;
        const droneRadiusSq = (hitRadius + 3) * (hitRadius + 3);
        const dmg = p.kind === 'homing_rocket' ? 42 : p.kind === 'triple_rocket' ? 28 : p.kind === 'emp_mine' ? 48 : 14;
        const heavy = p.kind !== 'laser';

        for (const rp of this.remotePlayers.values()) {
          if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
          if (pointToSegmentDistSq(rp.rig.root.position, prevPos, p.mesh.position) <= hitRadiusSq) {
            this.send({ type: 'hit', victimId: rp.id, weapon: p.kind, damage: dmg });
            this.spawnExplosion(
              rp.rig.root.position,
              heavy ? 18 : 7.2,
              p.kind === 'emp_mine' ? 0xa855f7 : p.kind === 'laser' ? 0x38bdf8 : 0xf97316,
              heavy,
            );
            if (heavy) this.cameraShake = Math.max(this.cameraShake, 0.55);
            hit = true;
            break;
          }
        }

        if (!hit) {
          for (const dr of this.drones.values()) {
            if (!dr.alive) continue;
            if (pointToSegmentDistSq(dr.mesh.position, prevPos, p.mesh.position) <= droneRadiusSq) {
              if (this.wsConnected) {
                this.send({ type: 'hit', victimId: dr.id, weapon: p.kind, damage: dmg });
              } else {
                dr.hp = Math.max(0, dr.hp - dmg);
                this.hitMarkerAlpha = 1;
                if (dr.hp <= 0) {
                  dr.alive = false;
                  dr.mesh.visible = false;
                  this.score += 50;
                  this.kills += 1;
                  this.audio.playExplosion();
                  this.showToast('تدمير هدف مداري! +50 نقطة', 'power');
                  window.setTimeout(() => {
                    if (!this.disposed && !this.wsConnected) {
                      dr.alive = true;
                      dr.hp = dr.maxHp;
                      dr.mesh.visible = true;
                    }
                  }, 8000);
                } else {
                  this.audio.playHit();
                }
              }
              this.spawnExplosion(
                dr.mesh.position,
                heavy ? 16 : 6.8,
                p.kind === 'laser' ? 0x38bdf8 : 0xf59e0b,
                heavy,
              );
              if (heavy) this.cameraShake = Math.max(this.cameraShake, 0.5);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit || p.ttl <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const t = ex.age / ex.duration;
      if (t >= 1) {
        this.scene.remove(ex.mesh);
        (ex.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
        continue;
      }
      if (ex.vel) {
        ex.mesh.position.addScaledVector(ex.vel, dt);
        if (ex.drag) {
          ex.vel.multiplyScalar(Math.max(0, 1 - ex.drag * dt));
        }
      }
      if (ex.isBillboard) {
        ex.mesh.quaternion.copy(this.camera.quaternion);
      }
      const easeOut = 1 - Math.pow(1 - t, 2);
      const s = THREE.MathUtils.lerp(ex.startScale, ex.maxScale, easeOut);
      ex.mesh.scale.setScalar(Math.max(0.05, s));
      (ex.mesh.material as THREE.MeshBasicMaterial).opacity = ex.startOpacity * (1 - t);
    }
  }

  private updateAtmosphereAndCamera(dt: number, _now: number): void {
    const spectateTarget =
      this.phase === 'destroyed' && this.eliminated && this.spectatingTargetId
        ? this.remotePlayers.get(this.spectatingTargetId) ?? null
        : null;
    const altSource =
      spectateTarget && spectateTarget.data.phase !== 'destroyed'
        ? spectateTarget.rig.root.position.y
        : this.pos.y;

    // Seamless Earth Airport -> Stratosphere -> Deep Space sky & fog transition!
    const alt = altSource;
    const t1 = THREE.MathUtils.clamp(alt / WORLD.STRATOSPHERE_Y, 0, 1);
    const t2 = THREE.MathUtils.clamp((alt - WORLD.STRATOSPHERE_Y) / (WORLD.SPACE_Y - WORLD.STRATOSPHERE_Y), 0, 1);

    _skyMix.copy(_skyDay).lerp(_skyStrat, t1).lerp(_skySpace, t2);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_skyMix);
    }
    this.fog.color.copy(_skyMix);
    this.fog.density = THREE.MathUtils.lerp(0.0011, 0.00022, t2);

    const starMat = this.worldRefs.skyStars.material as THREE.PointsMaterial;
    starMat.opacity = THREE.MathUtils.clamp((alt - 75) / 145, 0, 1);

    const nebulaMat = this.worldRefs.nebulaDome.material as THREE.MeshBasicMaterial;
    nebulaMat.opacity = THREE.MathUtils.clamp((alt - 125) / 120, 0, 0.94);

    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.72, t2);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.7, 1.55, t2);

    // Smooth scroll-wheel zoom interpolation
    this.cameraZoomCur = THREE.MathUtils.damp(this.cameraZoomCur, this.cameraZoomTarget, 8.5, dt);
    const zoom = this.cameraZoomCur;

    // Camera choreography
    if (this.phase === 'hangar') {
      // Creative hero showcase framing: shift aircraft into open left-center space beside the vertical pilot list
      this.hangarOrbitAngle += dt * 0.28;
      const vw = this.renderer.domElement.clientWidth;
      const isSideRail = vw >= 520;
      const stageOffsetX = vw >= 1024 ? -2.35 : isSideRail ? -1.85 : 0;
      const dist = THREE.MathUtils.clamp((vw >= 1024 ? 10.6 : 11.4) + zoom, 6.2, 34);
      const swayX = Math.sin(this.hangarOrbitAngle) * (vw >= 1024 ? 3.8 : 2.6);
      const camY = THREE.MathUtils.clamp(2.65 + zoom * 0.16, 2.0, 8.5);
      _camDesired.set(
        this.pos.x + stageOffsetX + swayX,
        this.pos.y + camY,
        this.pos.z - dist,
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5.5 * dt));
      _camLook.set(this.pos.x + stageOffsetX, this.pos.y + (isSideRail ? 1.25 : 0.25), this.pos.z - 0.35);
      this.camera.lookAt(_camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'runway') {
      if (this.cameraMode === 'front') {
        const frontDist = THREE.MathUtils.clamp(12.2 + zoom * 0.9, 6.2, 42);
        const frontY = THREE.MathUtils.clamp(3.0 + zoom * 0.16, 2.1, 10.5);
        _camDesired.set(this.pos.x, this.pos.y + frontY, this.pos.z - frontDist);
        _camLook.set(this.pos.x, this.pos.y + 1.35, this.pos.z + 18);
      } else {
        const rearDist = THREE.MathUtils.clamp(16.5 + zoom, 9.2, 42);
        const rearY = THREE.MathUtils.clamp(5.6 + zoom * 0.24, 3.6, 12.5);
        _camDesired.set(this.pos.x, this.pos.y + rearY, this.pos.z + rearDist);
        _camLook.set(this.pos.x, this.pos.y + 8, this.pos.z - 120);
      }
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-6 * dt));
      this.camera.lookAt(_camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'destroyed') {
      if (spectateTarget && spectateTarget.data.phase !== 'destroyed') {
        const targetPos = spectateTarget.rig.root.position;
        _forward.set(0, 0, -1).applyQuaternion(spectateTarget.rig.root.quaternion);
        _up.set(0, 1, 0).applyQuaternion(spectateTarget.rig.root.quaternion);
        const distBack = THREE.MathUtils.clamp(19.5 + zoom, 9.5, 46);
        const heightUp = THREE.MathUtils.clamp(6.2 + zoom * 0.24, 3.2, 14);
        _camDesired
          .copy(targetPos)
          .addScaledVector(_forward, -distBack)
          .addScaledVector(_up, heightUp);
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-7.5 * dt));
        _camLook.copy(targetPos).addScaledVector(_forward, 30).addScaledVector(_up, 0.8);
        this.camera.lookAt(_camLook);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 60, 5, dt);
        this.camera.updateProjectionMatrix();
        return;
      }
      _camDesired.set(this.pos.x + 28, this.pos.y + 18, this.pos.z + 28);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-2.5 * dt));
      this.camera.lookAt(this.pos);
      return;
    }

    const aiming = this.mouseAiming || this.touchAiming || this.keys.has('KeyQ');
    _e1.set(this.cameraPitch, this.cameraYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_e1);
    _up.set(0, 1, 0).applyEuler(_e1);

    if (this.cameraMode === 'front') {
      // Crisp Front Pilot View showing the real pilot face & pursuers behind (extended scroll wheel zoom!)
      const frontDist = THREE.MathUtils.clamp(12.5 + zoom * 0.9, 6.2, 42);
      const frontUp = THREE.MathUtils.clamp(2.75 + zoom * 0.16, 1.9, 10.5);
      _camDesired
        .copy(this.pos)
        .addScaledVector(_forward, frontDist)
        .addScaledVector(_up, frontUp);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-10 * dt));
      _camLook.copy(this.pos).addScaledVector(_forward, -32).addScaledVector(_up, 1.35);
      this.camera.lookAt(_camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 7, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Standard active flight chase camera with scroll-wheel zoom, aiming zoom & FOV speed kick!
    const baseDist = aiming ? 12.2 : 16.8;
    const distBack = THREE.MathUtils.clamp(baseDist + zoom, 9.2, 42);
    const heightUp = THREE.MathUtils.clamp((aiming ? 3.8 : 5.2) + zoom * 0.22, 3.2, 12.5);

    _camDesired
      .copy(this.pos)
      .addScaledVector(_forward, -distBack)
      .addScaledVector(_up, heightUp);

    this.camera.position.lerp(_camDesired, 1 - Math.exp(-9.5 * dt));
    if (this.cameraShake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
    }
    _camLook.copy(this.pos).addScaledVector(_forward, aiming ? 95 : 58).addScaledVector(_up, 0.9);
    this.camera.lookAt(_camLook);

    const boostKick = this.turboRemaining > 0 ? 11 : Math.max(0, (this.speed - 95) * 0.08);
    const targetFov = aiming ? 44 : 60 + boostKick;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();
  }

  private computeProjectedTargets(): ProjectedTarget[] {
    if (this.phase !== 'flight') return [];
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    const out: ProjectedTarget[] = [];

    const projectOne = (
      id: string,
      name: string,
      worldPos: THREE.Vector3,
      hp: number,
      maxHp: number,
      isDrone: boolean,
      pilotId?: PilotId,
      shieldActive = false,
    ) => {
      _proj.copy(worldPos).project(this.camera);
      if (_proj.z < -1 || _proj.z > 1) return;
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) return;
      out.push({
        id,
        name,
        pilotId,
        x: sx,
        y: sy,
        dist: Math.round(worldPos.distanceTo(this.pos)),
        hp,
        maxHp,
        isLocked: id === this.lockedTargetId,
        isDrone,
        shieldActive,
      });
    };

    for (const rp of this.remotePlayers.values()) {
      if (rp.data.phase === 'destroyed' || rp.data.phase === 'hangar') continue;
      projectOne(rp.id, rp.data.name, rp.rig.root.position, rp.data.hp, rp.data.maxHp, false, rp.data.pilotId, rp.data.shieldActive);
    }
    for (const dr of this.drones.values()) {
      if (!dr.alive) continue;
      projectOne(dr.id, dr.name, dr.mesh.position, dr.hp, dr.maxHp, true);
    }

    // Highlight nearest 3 active sky crates when player has no item equipped (unified across desktop & mobile!)
    if (!this.equippedItem) {
      const nearbyCrates: Array<{ id: string; pos: THREE.Vector3; dist: number }> = [];
      const maxCrateDist = 300;
      for (const def of CRATE_SPAWNS) {
        if (!this.crateStates.get(def.id)) continue;
        const mesh = this.worldRefs.crateMeshes.get(def.id);
        if (!mesh || !mesh.visible) continue;
        const dist = mesh.position.distanceTo(this.pos);
        if (dist <= maxCrateDist && dist > 18) {
          nearbyCrates.push({ id: def.id, pos: mesh.position, dist });
        }
      }
      nearbyCrates.sort((a, b) => a.dist - b.dist);
      for (const c of nearbyCrates.slice(0, 3)) {
        _proj.copy(c.pos).project(this.camera);
        if (_proj.z < -1 || _proj.z > 1) continue;
        const sx = (_proj.x * 0.5 + 0.5) * w;
        const sy = (-_proj.y * 0.5 + 0.5) * h;
        if (sx < 16 || sx > w - 16 || sy < 48 || sy > h - 64) continue;
        out.push({
          id: `crate_${c.id}`,
          name: 'صندوق',
          x: sx,
          y: sy,
          dist: Math.round(c.dist),
          hp: 1,
          maxHp: 1,
          isLocked: false,
          isDrone: false,
          isCrate: true,
          shieldActive: false,
        });
      }
    }

    return out;
  }

  private pushHudSnapshot(): void {
    const lb: HudSnapshot['leaderboard'] = [
      {
        id: this.myId ?? 'local',
        name: this.playerName,
        pilotId: this.pilotId,
        score: this.score,
        kills: this.kills,
        isSelf: true,
        eliminated: this.eliminated,
      },
      ...Array.from(this.remotePlayers.values()).map((rp) => {
        const mp = this.currentMatch?.players.find((m) => m.id === rp.id);
        return {
          id: rp.id,
          name: rp.data.name,
          pilotId: rp.data.pilotId,
          score: rp.data.score,
          kills: rp.data.kills,
          isSelf: false,
          eliminated: Boolean(mp?.eliminated),
        };
      }),
    ].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.kills - a.kills;
    });

    const alivePlayers = this.getAliveRemotePlayers();
    const spectateRp =
      this.eliminated && this.spectatingTargetId
        ? this.remotePlayers.get(this.spectatingTargetId) ?? null
        : null;
    const hudAlt = spectateRp
      ? Math.max(0, Math.round(spectateRp.rig.root.position.y - 2))
      : Math.max(0, Math.round(this.pos.y - 2));
    const hudInSpace = spectateRp
      ? spectateRp.rig.root.position.y >= WORLD.SPACE_Y
      : this.inSpace;
    const hudSpeed = spectateRp
      ? Math.round(spectateRp.data.speed * 6.5)
      : Math.round(this.speed * 6.5);

    this.onHud({
      connected: this.wsConnected,
      onlineUsers: this.onlineUsers,
      matches: [...this.matches],
      pilotLocks: [...this.pilotLocks],
      currentMatch: this.currentMatch,
      matchResults: this.matchResults,
      isHost: Boolean(this.currentMatch && this.currentMatch.hostId === this.myId),
      playerId: this.myId,
      phase: this.phase,
      cameraMode: this.cameraMode,
      rearThreatCount: this.rearThreatCount,
      altitude: hudAlt,
      inSpace: hudInSpace,
      speedKmh: hudSpeed,
      hp: Math.round(this.hp),
      maxHp: WORLD.MAX_HP,
      shieldRemaining: Number(this.shieldRemaining.toFixed(1)),
      turboRemaining: Number(this.turboRemaining.toFixed(1)),
      boostEnergy: Math.round(this.boostEnergy),
      equippedItem: this.equippedItem,
      aiming: this.mouseAiming || this.touchAiming || this.keys.has('KeyQ'),
      pointerLocked: this.pointerLocked,
      lockedTargetId: this.lockedTargetId,
      lockedTargetName: this.lockedTargetName,
      score: this.score,
      kills: this.kills,
      deaths: this.deaths,
      onlineCount: 1 + this.remotePlayers.size,
      leaderboard: lb.slice(0, 6),
      killFeed: [...this.killFeed],
      projectedTargets: this.computeProjectedTargets(),
      toast: this.activeToast,
      hitMarkerAlpha: this.hitMarkerAlpha,
      damageFlashAlpha: this.damageFlashAlpha,
      firePulse: this.firePulse,
      respawnTimer: Math.ceil(this.respawnTimer),
      killerInfo: this.killerInfo,
      eliminated: this.eliminated,
      spectatingTargetId: this.spectatingTargetId,
      alivePlayers,
      muted: this.audio.isMuted(),
      autoAssistActive: this.autoLaunchRemaining > 0,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.exitPointerLock();
    this.cleanupListeners();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.audio.dispose();
    this.renderer.dispose();
  }
}
