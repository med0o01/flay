export type PilotId = 'pilot1' | 'pilot2' | 'pilot3' | 'pilot4' | 'pilot5';

export type PowerUpType =
  | 'homing_rocket'
  | 'triple_rocket'
  | 'shield'
  | 'turbo'
  | 'emp_mine'
  | 'repair';

export type FlightPhase = 'hangar' | 'runway' | 'flight' | 'destroyed';

export type CameraViewMode = 'chase' | 'front' | 'orbit';

export type MatchMode = 'solo' | 'multi';

export type MatchStatus = 'waiting' | 'active' | 'ended';

export interface PilotLockInfo {
  pilotId: PilotId;
  playerId: string;
  name: string;
  matchId: string;
  mode: MatchMode;
}

export interface MatchPlayerSummary {
  id: string;
  name: string;
  pilotId: PilotId;
  isHost: boolean;
  score: number;
  kills: number;
  deaths: number;
  phase: FlightPhase;
  eliminated: boolean;
  survivedSeconds: number;
  cratesCollected: number;
  eliminatedByName?: string;
  eliminatedAt?: number | null;
}

export interface MatchSummary {
  id: string;
  hostId: string;
  hostName: string;
  mode: MatchMode;
  status: MatchStatus;
  players: MatchPlayerSummary[];
  maxPlayers: number;
  createdAt: number;
  startedAt: number | null;
  initialPlayerCount: number;
}

export interface MatchResultSummary {
  matchId: string;
  mode: MatchMode;
  endedReason: 'last_standing' | 'host_ended' | 'solo_ended' | 'empty';
  winnerId: string | null;
  winnerName: string | null;
  winnerPilotId: PilotId | null;
  durationSeconds: number;
  totalPlayers: number;
  totalEliminations: number;
  results: MatchPlayerSummary[];
  events: KillFeedEntry[];
}

export interface BoostRingDef {
  id: string;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  radius: number;
  color: number;
}

export const SPACE_BOOST_RINGS: BoostRingDef[] = [
  // Orbital thrill circuit rings around the station
  { id: 'br_1', x: 0, y: 315, z: -185, rotX: 0.08, rotY: 0, radius: 26, color: 0x38bdf8 },
  { id: 'br_2', x: 165, y: 345, z: -120, rotX: 0, rotY: -0.9, radius: 26, color: 0xf59e0b },
  { id: 'br_3', x: 225, y: 385, z: 65, rotX: 0.12, rotY: -1.65, radius: 26, color: 0xa855f7 },
  { id: 'br_4', x: 95, y: 425, z: 215, rotX: 0, rotY: -2.6, radius: 26, color: 0x22d3ee },
  { id: 'br_5', x: -135, y: 405, z: 185, rotX: -0.1, rotY: 2.35, radius: 26, color: 0xfbbf24 },
  { id: 'br_6', x: -215, y: 360, z: -15, rotX: 0.08, rotY: 1.5, radius: 26, color: 0x38bdf8 },
  { id: 'br_7', x: -130, y: 345, z: -160, rotX: 0, rotY: 0.72, radius: 26, color: 0xf43f5e },
];

export interface PilotProfile {
  id: PilotId;
  callsign: string;
  title: string;
  portraitUrl: string;
  backPortraitUrl: string;
  sheetUrl: string;
  primaryColor: string;
  accentColor: string;
  glowColor: string;
  wingStyle: 'delta' | 'swept' | 'forward' | 'twin' | 'interceptor';
  speedStat: number;
  agilityStat: number;
  armorStat: number;
}

export interface PowerUpMeta {
  id: PowerUpType;
  label: string;
  shortLabel: string;
  color: string;
  description: string;
}

export const PILOTS: PilotProfile[] = [
  {
    id: 'pilot1',
    callsign: 'صقر العاصفة',
    title: 'قائد الهجوم السريع',
    portraitUrl: './assets/pilots/pilot1_front.png?v=2',
    backPortraitUrl: './assets/pilots/pilot1_back.png?v=2',
    sheetUrl: './assets/aistudio/Designer__1__e14d3e26.png',
    primaryColor: '#1e293b', // Stealth slate charcoal
    accentColor: '#94a3b8', // Brushed titanium silver
    glowColor: '#38bdf8',
    wingStyle: 'delta',
    speedStat: 90,
    agilityStat: 84,
    armorStat: 82,
  },
  {
    id: 'pilot2',
    callsign: 'نيزك الشرق',
    title: 'خبير التصويب الدقيق',
    portraitUrl: './assets/pilots/pilot2_front.png',
    backPortraitUrl: './assets/pilots/pilot2_back.png',
    sheetUrl: './assets/aistudio/3D_Character_Turnaround_Sheet_8a5ae188.png',
    primaryColor: '#0f2942', // Deep midnight navy
    accentColor: '#64748b', // Satin steel blue-grey
    glowColor: '#7dd3fc',
    wingStyle: 'forward',
    speedStat: 86,
    agilityStat: 94,
    armorStat: 78,
  },
  {
    id: 'pilot3',
    callsign: 'فارس المدار',
    title: 'بطل الإقلاع الملكي',
    portraitUrl: './assets/pilots/pilot3_front.png',
    backPortraitUrl: './assets/pilots/pilot3_back.png',
    sheetUrl: './assets/aistudio/Middle_Eastern_Man_Thobe_Turnaround_Sheet_55fdf656.png',
    primaryColor: '#e2e8f0', // Aerospace pearl white
    accentColor: '#b48a3e', // Muted champagne gold
    glowColor: '#bae6fd',
    wingStyle: 'swept',
    speedStat: 88,
    agilityStat: 88,
    armorStat: 86,
  },
  {
    id: 'pilot4',
    callsign: 'رعد المجرة',
    title: 'مهندس الدروع الثقيلة',
    portraitUrl: './assets/pilots/pilot4_front.png',
    backPortraitUrl: './assets/pilots/pilot4_back.png',
    sheetUrl: './assets/aistudio/Photorealistic_Character_Turnaround_Sheet_08ca4207.png',
    primaryColor: '#27272a', // Matte gunmetal obsidian
    accentColor: '#52525b', // Tactical graphite
    glowColor: '#f59e0b',
    wingStyle: 'twin',
    speedStat: 78,
    agilityStat: 80,
    armorStat: 96,
  },
  {
    id: 'pilot5',
    callsign: 'نجم الفضاء',
    title: 'قناص المدارات العليا',
    portraitUrl: './assets/pilots/pilot5_front.png?v=2',
    backPortraitUrl: './assets/pilots/pilot5_back.png?v=2',
    sheetUrl: './assets/aistudio/Designer__2__2969e1e0.png',
    primaryColor: '#1e3a5f', // Steel airforce blue
    accentColor: '#cbd5e1', // Satin aluminum
    glowColor: '#93c5fd',
    wingStyle: 'interceptor',
    speedStat: 94,
    agilityStat: 86,
    armorStat: 80,
  },
];

export const POWER_UPS: Record<PowerUpType, PowerUpMeta> = {
  homing_rocket: {
    id: 'homing_rocket',
    label: 'صاروخ موجّه',
    shortLabel: 'صاروخ',
    color: '#ef4444',
    description: 'يتعقب أقرب خصم أو الهدف المقفول',
  },
  triple_rocket: {
    id: 'triple_rocket',
    label: 'ثلاث صواريخ',
    shortLabel: 'ثلاثي',
    color: '#f97316',
    description: 'رشقة سريعة من ثلاث قذائف متفجرة',
  },
  shield: {
    id: 'shield',
    label: 'درع الطاقة',
    shortLabel: 'درع',
    color: '#38bdf8',
    description: 'يمتص الضربات لمدة 8 ثوانٍ',
  },
  turbo: {
    id: 'turbo',
    label: 'نفاث فائق',
    shortLabel: 'تيربو',
    color: '#f59e0b',
    description: 'دفعة سرعة هائلة لاختراق المدار',
  },
  emp_mine: {
    id: 'emp_mine',
    label: 'لغم فضائي',
    shortLabel: 'لغم',
    color: '#a855f7',
    description: 'يطرح لغماً ينفجر أمام الملاحقين',
  },
  repair: {
    id: 'repair',
    label: 'إصلاح سريع',
    shortLabel: 'إصلاح',
    color: '#10b981',
    description: 'يستعيد 45 نقطة من درع الطائرة',
  },
};

export const WORLD = {
  RUNWAY_WIDTH: 38,
  RUNWAY_LENGTH: 420,
  RUNWAY_START_Z: 150,
  RUNWAY_END_Z: -270,
  STRATOSPHERE_Y: 115,
  SPACE_Y: 235,
  ARENA_CENTER_Y: 360,
  ARENA_RADIUS: 520,
  MAX_Y: 720,
  MIN_Y: 2,
  MAX_HP: 100,
  RESPAWN_MS: 3200,
  CRATE_RESPAWN_MS: 11000,
};

export interface CrateSpawnDef {
  id: string;
  x: number;
  y: number;
  z: number;
}

// Deterministic Crash-style crate placements along takeoff corridor and orbital space arena
export const CRATE_SPAWNS: CrateSpawnDef[] = [
  // Ascent corridor crates right above the airport runway
  { id: 'c_asc_1', x: 0, y: 42, z: -160 },
  { id: 'c_asc_2', x: -34, y: 88, z: -260 },
  { id: 'c_asc_3', x: 34, y: 120, z: -310 },
  { id: 'c_asc_4', x: 0, y: 175, z: -290 },
  // Lower orbital ring crates
  { id: 'c_orb_1', x: 0, y: 270, z: -120 },
  { id: 'c_orb_2', x: 115, y: 295, z: -70 },
  { id: 'c_orb_3', x: -115, y: 295, z: -70 },
  { id: 'c_orb_4', x: 140, y: 310, z: 75 },
  { id: 'c_orb_5', x: -140, y: 310, z: 75 },
  { id: 'c_orb_6', x: 0, y: 285, z: 165 },
  // Mid space arena (around orbital station & asteroids)
  { id: 'c_mid_1', x: 0, y: 360, z: 0 },
  { id: 'c_mid_2', x: 210, y: 355, z: 0 },
  { id: 'c_mid_3', x: -210, y: 355, z: 0 },
  { id: 'c_mid_4', x: 0, y: 375, z: -225 },
  { id: 'c_mid_5', x: 0, y: 375, z: 225 },
  { id: 'c_mid_6', x: 185, y: 410, z: -185 },
  { id: 'c_mid_7', x: -185, y: 410, z: -185 },
  { id: 'c_mid_8', x: 185, y: 410, z: 185 },
  { id: 'c_mid_9', x: -185, y: 410, z: 185 },
  // High orbital dogfight zone
  { id: 'c_hi_1', x: 95, y: 470, z: -60 },
  { id: 'c_hi_2', x: -95, y: 470, z: 60 },
  { id: 'c_hi_3', x: 0, y: 500, z: -135 },
  { id: 'c_hi_4', x: 265, y: 445, z: 120 },
  { id: 'c_hi_5', x: -265, y: 445, z: -120 },
];

export interface DroneSpawnDef {
  id: string;
  orbitRadius: number;
  orbitY: number;
  orbitSpeed: number;
  phase: number;
}

export const DRONE_SPAWNS: DroneSpawnDef[] = [
  { id: 'drone_1', orbitRadius: 155, orbitY: 330, orbitSpeed: 0.28, phase: 0 },
  { id: 'drone_2', orbitRadius: 215, orbitY: 385, orbitSpeed: -0.22, phase: 1.5 },
  { id: 'drone_3', orbitRadius: 120, orbitY: 425, orbitSpeed: 0.34, phase: 3.1 },
  { id: 'drone_4', orbitRadius: 260, orbitY: 345, orbitSpeed: 0.19, phase: 4.6 },
];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface NetPlayerState {
  id: string;
  name: string;
  pilotId: PilotId;
  isSpectator?: boolean;
  pos: Vec3;
  quat: Quat4;
  speed: number;
  hp: number;
  maxHp: number;
  score: number;
  kills: number;
  deaths: number;
  shieldActive: boolean;
  turboActive: boolean;
  phase: FlightPhase;
  gearDown: boolean;
  isDrone?: boolean;
}

export interface NetProjectile {
  id: string;
  ownerId: string;
  kind: 'laser' | 'homing_rocket' | 'triple_rocket' | 'emp_mine';
  pos: Vec3;
  vel: Vec3;
  targetId?: string;
  ttl: number;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerPilotId?: PilotId;
  victimName: string;
  victimPilotId?: PilotId;
  weapon: 'laser' | 'homing_rocket' | 'triple_rocket' | 'emp_mine';
  isDroneVictim?: boolean;
  ts: number;
}

export interface CrateState {
  id: string;
  active: boolean;
}

export function getPilotById(id: string): PilotProfile {
  return PILOTS.find((p) => p.id === id) ?? PILOTS[0];
}

export function getDronePosition(def: DroneSpawnDef, timeSec: number): Vec3 {
  const angle = def.phase + timeSec * def.orbitSpeed;
  return {
    x: Math.cos(angle) * def.orbitRadius,
    y: def.orbitY + Math.sin(timeSec * 0.9 + def.phase) * 24,
    z: Math.sin(angle) * def.orbitRadius,
  };
}
