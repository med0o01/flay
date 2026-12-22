import * as THREE from 'three';
import { WORLD, getPilotById, type PilotId } from '../../shared/gameData';
import {
  createContactShadowTexture,
  createCrateTexture,
  createEarthTexture,
  createMuzzleFlashTexture,
  createNebulaSkyTexture,
  createPlanetBandsTexture,
  createPlanetRingTexture,
  createPropBlurTexture,
  createRunwayTexture,
  createShieldHexTexture,
  createTerrainTexture,
  getPilotCockpitTexture,
} from './textures';

export interface AircraftRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  pilotGroup: THREE.Group;
  flames: THREE.Mesh[];
  muzzleFlashes: THREE.Group[];
  muzzleFlashTimers: number[];
  muzzleLight: THREE.PointLight | null;
  propGroup: THREE.Group;
  propBlurDisc: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  gearGroup: THREE.Group;
  shadowMesh: THREE.Mesh;
  pilotFacePlane: THREE.Mesh;
  triggerMuzzleFlash: (side?: 'left' | 'right' | 'both', colorHex?: number) => void;
  setPilotAppearance: (pilotId: PilotId) => void;
}

const sharedShieldTex = createShieldHexTexture();
const sharedShadowTex = createContactShadowTexture();
const sharedPropBlurTex = createPropBlurTexture();
const sharedMuzzleFlashTex = createMuzzleFlashTexture();

// Apply unaltered real front or back portrait texture onto a gently curved 3D bust shell
// so the pilot's natural face wraps cleanly in 3D with zero distortion or flat-sticker look!
function applyCockpitPortrait(
  mesh: THREE.Mesh,
  mat: THREE.MeshBasicMaterial,
  pilotId: PilotId,
  side: 'front' | 'back',
  baseH: number,
  arcAngle: number,
): void {
  const key = `${pilotId}:${side}`;
  mesh.userData.activePortraitKey = key;
  const setCurvedWidth = (aspect: number) => {
    // Match cylinder arc chord width naturally to the photo aspect ratio
    const naturalW = aspect * baseH;
    const baseChord = 2 * 0.62 * Math.sin(arcAngle / 2);
    const sx = naturalW / Math.max(0.2, baseChord);
    mesh.scale.set(sx, 1, 0.56);
  };
  const { tex, aspect } = getPilotCockpitTexture(pilotId, side, (maskedTex, readyAspect) => {
    if (mesh.userData.activePortraitKey !== key) return;
    mat.map = maskedTex;
    mat.needsUpdate = true;
    setCurvedWidth(readyAspect);
  });
  mat.map = tex;
  mat.needsUpdate = true;
  setCurvedWidth(aspect);
}

// Properly-wound extruded airfoil wing (zero negative scaling so normals always face outward!)
function buildWingGeometry(isRight: boolean): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (isRight) {
    shape.moveTo(0, -1.45);
    shape.lineTo(5.6, -0.35);
    shape.quadraticCurveTo(6.05, 0.1, 5.6, 0.65);
    shape.lineTo(0, 1.35);
  } else {
    shape.moveTo(0, 1.35);
    shape.lineTo(-5.6, 0.65);
    shape.quadraticCurveTo(-6.05, 0.1, -5.6, -0.35);
    shape.lineTo(0, -1.45);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function createAircraftModel(pilotId: PilotId, isLocal = false): AircraftRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const pilot = getPilotById(pilotId);

  // Sleek, mature aerospace metallic finishes (NOT childish cartoon paint!)
  const hullMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pilot.primaryColor),
    metalness: 0.68,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pilot.accentColor),
    metalness: 0.72,
    roughness: 0.24,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.8,
    roughness: 0.34,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    metalness: 0.92,
    roughness: 0.16,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(pilot.glowColor),
    transparent: true,
    opacity: 0.9,
  });

  // 1. Primary sculpted aerospace fuselage (properly-wound primitives — zero inside-out faces!)
  const mainBody = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.38, 4.4, 24),
    hullMat,
  );
  mainBody.rotation.x = Math.PI / 2;
  mainBody.scale.set(1.08, 1, 0.88);
  mainBody.position.set(0, -0.22, -0.25);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // Tapered tail cone section
  const tailCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 1.18, 3.6, 20),
    hullMat,
  );
  tailCone.rotation.x = Math.PI / 2;
  tailCone.scale.set(1.02, 1, 0.88);
  tailCone.position.set(0, -0.18, 3.65);
  tailCone.castShadow = true;
  bodyGroup.add(tailCone);

  // Sculpted forward engine cowling ring
  const cowlFront = new THREE.Mesh(
    new THREE.CylinderGeometry(1.38, 1.15, 1.35, 24),
    accentMat,
  );
  cowlFront.rotation.x = Math.PI / 2;
  cowlFront.scale.set(1.08, 1, 0.9);
  cowlFront.position.set(0, -0.22, -3.0);
  cowlFront.castShadow = true;
  bodyGroup.add(cowlFront);

  // Sleek circular nose intake ring + dark grille
  const intakeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.12, 12, 32),
    chromeMat,
  );
  intakeRing.position.set(0, -0.22, -3.66);
  bodyGroup.add(intakeRing);

  const intakePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 1.08, 0.15, 24),
    darkMetalMat,
  );
  intakePlate.rotation.x = Math.PI / 2;
  intakePlate.position.set(0, -0.22, -3.62);
  bodyGroup.add(intakePlate);

  // 2. Machined metallic nose spinner & carbon-fiber propeller blades
  const spinner = new THREE.Mesh(
    new THREE.ConeGeometry(0.56, 1.25, 22),
    chromeMat,
  );
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.set(0, -0.22, -4.32);
  spinner.castShadow = true;
  bodyGroup.add(spinner);

  const propGroup = new THREE.Group();
  propGroup.position.set(0, -0.22, -3.82);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.85, 0.06), darkMetalMat);
    blade.position.y = 1.02;
    arm.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.07), accentMat);
    tip.position.y = 1.88;
    arm.add(tip);
    propGroup.add(arm);
  }
  bodyGroup.add(propGroup);

  const propBlurDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(3.85, 3.85),
    new THREE.MeshBasicMaterial({
      map: sharedPropBlurTex,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  propBlurDisc.position.set(0, -0.22, -3.8);
  bodyGroup.add(propBlurDisc);

  // 3. Left & Right solid swept wings (separate clean geometries — zero inside-out normals!)
  const rightWing = new THREE.Mesh(buildWingGeometry(true), hullMat);
  rightWing.position.set(1.05, -0.22, -0.4);
  rightWing.castShadow = true;
  rightWing.receiveShadow = true;
  bodyGroup.add(rightWing);

  const leftWing = new THREE.Mesh(buildWingGeometry(false), hullMat);
  leftWing.position.set(-1.05, -0.22, -0.4);
  leftWing.castShadow = true;
  leftWing.receiveShadow = true;
  bodyGroup.add(leftWing);

  // Wing leading trim bands, gun pods with cannon barrels, additive muzzle flashes & nav strobes
  const muzzleFlashes: THREE.Group[] = [];
  const muzzleFlashTimers: number[] = [0, 0];
  const muzzleFlashMats: THREE.MeshBasicMaterial[] = [];
  const muzzleLight = isLocal ? new THREE.PointLight(0x7dd3fc, 0, 22, 1.8) : null;
  if (muzzleLight) {
    muzzleLight.position.set(0, -0.25, -2.5);
    bodyGroup.add(muzzleLight);
  }

  [-1, 1].forEach((side, idx) => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 1.95), accentMat);
    stripe.position.set(side * 4.55, -0.24, -0.25);
    bodyGroup.add(stripe);

    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.0, 12), darkMetalMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 3.8, -0.58, -0.6);
    bodyGroup.add(pod);

    // Machined forward cannon barrel extending out of the wing pod
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 1.25, 10), chromeMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * 3.8, -0.58, -1.9);
    bodyGroup.add(barrel);

    // Crossed additive starburst muzzle flash visible from BOTH chase and front cameras!
    const flashGroup = new THREE.Group();
    flashGroup.position.set(side * 3.8, -0.58, -2.62);
    flashGroup.visible = false;
    const fMat = new THREE.MeshBasicMaterial({
      map: sharedMuzzleFlashTex,
      color: isLocal ? 0xbae6fd : 0xfda4af,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    muzzleFlashMats.push(fMat);

    const frontQuad = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), fMat);
    flashGroup.add(frontQuad);
    const sideQuadH = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.35), fMat);
    sideQuadH.rotation.y = Math.PI / 2;
    sideQuadH.position.z = -0.6;
    flashGroup.add(sideQuadH);
    const sideQuadV = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.35), fMat);
    sideQuadV.rotation.y = Math.PI / 2;
    sideQuadV.rotation.x = Math.PI / 2;
    sideQuadV.position.z = -0.6;
    flashGroup.add(sideQuadV);

    bodyGroup.add(flashGroup);
    muzzleFlashes[idx] = flashGroup;

    const navLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xef4444 : 0x22c55e }),
    );
    navLight.position.set(side * 6.85, -0.24, -0.15);
    bodyGroup.add(navLight);
  });

  const triggerMuzzleFlash = (side: 'left' | 'right' | 'both' = 'both', colorHex?: number) => {
    const indices = side === 'left' ? [0] : side === 'right' ? [1] : [0, 1];
    indices.forEach((idx) => {
      const g = muzzleFlashes[idx];
      if (!g) return;
      g.visible = true;
      g.rotation.z = Math.random() * Math.PI * 2;
      const s = 0.85 + Math.random() * 0.55;
      g.scale.set(s, s, s);
      if (colorHex !== undefined) {
        muzzleFlashMats[idx].color.setHex(colorHex);
      }
      muzzleFlashMats[idx].opacity = 1;
      muzzleFlashTimers[idx] = 0.085;
    });
    if (muzzleLight) {
      if (colorHex !== undefined) muzzleLight.color.setHex(colorHex);
      muzzleLight.intensity = 9.5;
    }
  };

  // 4. Clean vertical tail fin & horizontal tailplane
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.85, 0);
  finShape.lineTo(2.15, 1.95);
  finShape.lineTo(1.25, 2.05);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  const fin = new THREE.Mesh(finGeo, accentMat);
  fin.rotation.y = Math.PI / 2;
  fin.position.set(-0.1, 0.15, 3.35);
  fin.castShadow = true;
  bodyGroup.add(fin);

  const rStab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 1.25), hullMat);
  rStab.position.set(1.55, 0.1, 4.1);
  rStab.castShadow = true;
  bodyGroup.add(rStab);
  const lStab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 1.25), hullMat);
  lStab.position.set(-1.55, 0.1, 4.1);
  lStab.castShadow = true;
  bodyGroup.add(lStab);

  // 5. **REALISTIC FIGHTER COCKPIT & PROPORTIONAL 3D PILOT BUST (REAL FRONT + REAL BACK!)**
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    metalness: 0.18,
    roughness: 0.78,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    metalness: 0.12,
    roughness: 0.85,
  });
  const hairCoreMat = new THREE.MeshStandardMaterial({
    color: 0x1e1917,
    metalness: 0.05,
    roughness: 0.92,
  });

  // Flush deep cockpit coaming & raised armored fairing wrapping snugly around the pilot's chest
  const cockpitWell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 1.08, 0.54, 24),
    hullMat,
  );
  cockpitWell.scale.set(0.92, 1, 1.24);
  cockpitWell.position.set(0, 0.64, -0.32);
  cockpitWell.castShadow = true;
  bodyGroup.add(cockpitWell);

  const cockpitTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.98, 0.11, 12, 32),
    leatherMat,
  );
  cockpitTrim.rotation.x = Math.PI / 2;
  cockpitTrim.position.set(0, 0.92, -0.32);
  cockpitTrim.scale.set(0.90, 1.22, 1);
  bodyGroup.add(cockpitTrim);

  // Dark cockpit interior recess floor
  const cockpitFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.80, 0.25, 20),
    darkMetalMat,
  );
  cockpitFloor.scale.set(0.84, 1, 1.14);
  cockpitFloor.position.set(0, 0.72, -0.32);
  bodyGroup.add(cockpitFloor);

  // Sleek aerodynamic rear turtledeck spine fairing merging smoothly from cockpit headrest into tail fin
  const spineFairing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.88, 3.1, 18),
    hullMat,
  );
  spineFairing.rotation.x = Math.PI / 2;
  spineFairing.scale.set(0.96, 1, 0.78);
  spineFairing.position.set(0, 0.82, 1.72);
  spineFairing.castShadow = true;
  bodyGroup.add(spineFairing);

  // Low-profile curved tinted fighter windscreen framing the front edge of the cockpit (never blocks face!)
  const windscreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.98, 0.44, 24, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  windscreen.position.set(0, 1.06, -0.78);
  bodyGroup.add(windscreen);

  // Sleek fighter canopy arch/roll-bar anchored cleanly behind the cockpit collar (never blocks face or back-of-head!)
  const rollBar = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.055, 10, 24, Math.PI),
    darkMetalMat,
  );
  rollBar.position.set(0, 0.92, 0.50);
  rollBar.scale.set(0.96, 0.80, 1);
  bodyGroup.add(rollBar);

  // Side cockpit canopy rails connecting windscreen to roll-bar
  [-0.86, 0.86].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.85), chromeMat);
    rail.position.set(rx, 0.95, -0.34);
    bodyGroup.add(rail);
  });

  // **3D SCULPTED PILOT TORSO, SHOULDERS & JACKET COLLAR SEATED DEEPLY INSIDE THE COCKPIT**
  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.72, 0.72, 20),
    suitMat,
  );
  torsoMesh.scale.set(1.22, 1, 0.70);
  torsoMesh.position.set(0, 1.00, -0.28);
  bodyGroup.add(torsoMesh);

  [-0.54, 0.54].forEach((sx) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.30, 14, 10), suitMat);
    shoulder.scale.set(1.18, 0.76, 0.95);
    shoulder.position.set(sx, 1.12, -0.28);
    bodyGroup.add(shoulder);

    // Subtle metallic flight harness straps gripping the shoulders
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.44), accentMat);
    strap.position.set(sx * 0.56, 1.14, -0.30);
    bodyGroup.add(strap);
  });

  // Padded dark turtleneck collar ring wrapping straight around the pilot's real neck (ZERO gap!)
  const collarRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.095, 10, 24),
    leatherMat,
  );
  collarRing.rotation.x = Math.PI / 2;
  collarRing.scale.set(1.15, 0.92, 1);
  collarRing.position.set(0, 1.25, -0.28);
  bodyGroup.add(collarRing);

  // Low contoured ejection seat headrest strictly behind the neck/collar
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.22), leatherMat);
  seatBack.position.set(0, 1.16, 0.36);
  bodyGroup.add(seatBack);

  // **DEEPLY SEATED, TRULY 3D CURVED PILOT HEAD (PHYSICALLY PART OF THE AIRCRAFT!)**
  const pilotGroup = new THREE.Group();
  pilotGroup.position.set(0, 1.72, -0.28);
  bodyGroup.add(pilotGroup);

  const headH = 1.38;
  const headArc = Math.PI * 0.62;

  // Solid 3D neck firmly anchored straight down inside the flight-suit collar & torso (ZERO floating gap!)
  const neckMat = new THREE.MeshStandardMaterial({
    color: 0xc29573,
    roughness: 0.80,
    metalness: 0.02,
  });
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.29, 0.58, 16),
    neckMat,
  );
  neckMesh.scale.set(0.96, 1, 0.52);
  neckMesh.position.set(0, -0.52, 0);
  pilotGroup.add(neckMesh);

  // Recessed hair-toned inner thickness core strictly inside curved shells (never pokes outside face/back edges!)
  const innerHeadCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.22, headH * 0.68, 12),
    hairCoreMat,
  );
  innerHeadCore.scale.set(0.85, 1, 0.28);
  innerHeadCore.position.set(0, 0.04, 0);
  pilotGroup.add(innerHeadCore);

  // REAL UNALTERED FRONT FACE mapped onto convex 3D half-cylinder (opaque alphaTest cutout = zero transparency sort overlap!)
  const pilotFaceMat = new THREE.MeshBasicMaterial({
    transparent: false,
    alphaTest: 0.18,
    depthWrite: true,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const frontGeo = new THREE.CylinderGeometry(
    0.62,
    0.58,
    headH,
    18,
    1,
    true,
    Math.PI - headArc / 2,
    headArc,
  );
  const pilotFacePlane = new THREE.Mesh(frontGeo, pilotFaceMat);
  pilotFacePlane.position.set(0, 0.02, 0.08);
  applyCockpitPortrait(pilotFacePlane, pilotFaceMat, pilotId, 'front', headH, headArc);
  pilotGroup.add(pilotFacePlane);

  // REAL UNALTERED 180° BACK OF HEAD mapped onto matching rear 3D half-cylinder (facing +Z!)
  const pilotBackMat = new THREE.MeshBasicMaterial({
    transparent: false,
    alphaTest: 0.18,
    depthWrite: true,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const backGeo = new THREE.CylinderGeometry(
    0.62,
    0.58,
    headH,
    18,
    1,
    true,
    -headArc / 2,
    headArc,
  );
  const pilotBackPlane = new THREE.Mesh(backGeo, pilotBackMat);
  pilotBackPlane.position.set(0, 0.02, -0.08);
  applyCockpitPortrait(pilotBackPlane, pilotBackMat, pilotId, 'back', headH, headArc);
  pilotGroup.add(pilotBackPlane);

  // 6. Twin Side Machined Jet Afterburners
  const flames: THREE.Mesh[] = [];
  [-1.08, 1.08].forEach((ox) => {
    const thruster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 1.45, 16),
      chromeMat,
    );
    thruster.rotation.x = Math.PI / 2;
    thruster.position.set(ox, -0.35, 2.3);
    bodyGroup.add(thruster);

    const flameGeo = new THREE.ConeGeometry(0.32, 2.6, 10);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 1.3);
    const flame = new THREE.Mesh(flameGeo, glowMat);
    flame.position.set(ox, -0.35, 3.05);
    flames.push(flame);
    bodyGroup.add(flame);
  });

  // 7. Retractable Landing Gear (sleek struts + dark matte tires)
  const gearGroup = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9, metalness: 0.05 });
  [-1.55, 1.55].forEach((gx) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.25, 8), chromeMat);
    strut.position.set(gx * 0.85, -1.05, -1.2);
    strut.rotation.z = gx < 0 ? 0.22 : -0.22;
    gearGroup.add(strut);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.28, 16), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(gx, -1.62, -1.2);
    wheel.castShadow = true;
    gearGroup.add(wheel);
  });
  bodyGroup.add(gearGroup);

  // 8. Energy Shield Bubble (visible when shield item active)
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(6.6, 24, 18),
    new THREE.MeshBasicMaterial({
      map: sharedShieldTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  shieldMesh.visible = false;
  bodyGroup.add(shieldMesh);

  // 9. Ground contact shadow plane (placed flat on ground by engine for local aircraft so it never tilts!)
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(11.8, 11.8),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.36;
  void isLocal;

  const setPilotAppearance = (newPilotId: PilotId) => {
    const p = getPilotById(newPilotId);
    hullMat.color.set(p.primaryColor);
    accentMat.color.set(p.accentColor);
    glowMat.color.set(p.glowColor);
    applyCockpitPortrait(pilotFacePlane, pilotFaceMat, newPilotId, 'front', headH, headArc);
    applyCockpitPortrait(pilotBackPlane, pilotBackMat, newPilotId, 'back', headH, headArc);
  };

  return {
    root,
    bodyGroup,
    pilotGroup,
    flames,
    muzzleFlashes,
    muzzleFlashTimers,
    muzzleLight,
    propGroup,
    propBlurDisc,
    shieldMesh,
    gearGroup,
    shadowMesh,
    pilotFacePlane,
    triggerMuzzleFlash,
    setPilotAppearance,
  };
}

export interface OrbitingPlanetRig {
  group: THREE.Group;
  mesh: THREE.Mesh;
  moon?: THREE.Mesh;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
  spinSpeed: number;
}

export interface WorldRefs {
  airportGroup: THREE.Group;
  radarDish: THREE.Object3D;
  launchRings: THREE.Mesh[];
  boostRings: Array<{ id: string; mesh: THREE.Mesh; radius: number }>;
  cloudsGroup: THREE.Group;
  spaceGroup: THREE.Group;
  sunGroup: THREE.Group;
  solarSystemGroup: THREE.Group;
  planets: OrbitingPlanetRig[];
  earthMesh: THREE.Mesh;
  skyStars: THREE.Points;
  nebulaDome: THREE.Mesh;
  crateMeshes: Map<string, THREE.Group>;
}

export function createEnvironmentWorld(maxAnisotropy: number): {
  root: THREE.Group;
  refs: WorldRefs;
} {
  const root = new THREE.Group();
  const airportGroup = new THREE.Group();
  root.add(airportGroup);

  // Desert ground terrain extending smoothly into horizon fog
  const terrainTex = createTerrainTexture(maxAnisotropy);
  const terrainGeo = new THREE.PlaneGeometry(2400, 2400, 32, 32);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const distFromCenter = Math.hypot(x * 0.85, z * 0.65);
    if (distFromCenter > 220) {
      const h =
        Math.sin(x * 0.008) * Math.cos(z * 0.008) * 32 +
        Math.min(115, (distFromCenter - 220) * 0.16);
      posAttr.setY(i, Math.max(0, h));
    }
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 0.94, metalness: 0.02 }),
  );
  terrain.receiveShadow = true;
  airportGroup.add(terrain);

  // Asphalt apron pad
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(220, 0.25, 360),
    new THREE.MeshStandardMaterial({ color: 0x262d3a, roughness: 0.82, metalness: 0.08 }),
  );
  apron.position.set(0, 0.06, -40);
  apron.receiveShadow = true;
  airportGroup.add(apron);

  // Main Runway
  const runwayTex = createRunwayTexture(maxAnisotropy);
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.RUNWAY_WIDTH, WORLD.RUNWAY_LENGTH),
    new THREE.MeshStandardMaterial({
      map: runwayTex,
      roughness: 0.72,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.22, -60);
  runway.receiveShadow = true;
  airportGroup.add(runway);

  // Runway edge beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const blueLightMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  for (let z = 145; z >= -265; z -= 26) {
    [-WORLD.RUNWAY_WIDTH / 2 - 1.5, WORLD.RUNWAY_WIDTH / 2 + 1.5].forEach((bx) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.9, 6),
        z < -180 ? blueLightMat : beaconMat,
      );
      pole.position.set(bx, 0.5, z);
      airportGroup.add(pole);
    });
  }

  // Airport Terminal & Tower
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.1 });
  const glassFacadeMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });

  const terminal = new THREE.Group();
  terminal.position.set(66, 0, -25);
  const termBase = new THREE.Mesh(new THREE.BoxGeometry(32, 14, 118), concreteMat);
  termBase.position.y = 7;
  termBase.castShadow = true;
  terminal.add(termBase);
  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(2.5, 9, 108), glassFacadeMat);
  termGlass.position.set(-15.6, 6.5, 0);
  terminal.add(termGlass);
  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(40, 2.2, 128), roofMat);
  termRoof.position.y = 14.5;
  termRoof.castShadow = true;
  terminal.add(termRoof);
  airportGroup.add(terminal);

  const tower = new THREE.Group();
  tower.position.set(68, 0, -116);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 34, 8), concreteMat);
  shaft.position.y = 17;
  shaft.castShadow = true;
  tower.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.4, 7.5, 8), glassFacadeMat);
  cab.position.y = 37;
  tower.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 7.6, 1.8, 8), roofMat);
  cabRoof.position.y = 41.2;
  tower.add(cabRoof);

  const radarDish = new THREE.Group();
  radarDish.position.y = 44.5;
  radarDish.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(8.4, 1.2, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 }),
    ),
  );
  tower.add(radarDish);
  airportGroup.add(tower);

  // 5 Pilot Hangars
  for (let i = 0; i < 5; i++) {
    const hangar = new THREE.Group();
    hangar.position.set(-64, 0, 58 - i * 44);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(28, 13, 30),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.45 }),
    );
    body.position.y = 6.5;
    body.castShadow = true;
    hangar.add(body);
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x0f172a : 0x1e293b }),
    );
    door.rotation.y = Math.PI / 2;
    door.position.set(14.1, 5.2, 0);
    hangar.add(door);
    airportGroup.add(hangar);
  }

  for (let i = 0; i < 3; i++) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 11, 14), concreteMat);
    tank.position.set(-60 + i * 16, 5.5, -185);
    tank.castShadow = true;
    airportGroup.add(tank);
  }

  // Only 4 clean golden launch guide rings leading from runway up into space!
  const launchRings: THREE.Mesh[] = [];
  [
    { pos: [0, 14, -120], rotX: 0.1, r: 18, color: 0x94a3b8 },
    { pos: [0, 52, -260], rotX: 0.45, r: 22, color: 0x38bdf8 },
    { pos: [0, 128, -320], rotX: 0.85, r: 25, color: 0xf59e0b },
    { pos: [0, 225, -260], rotX: 1.15, r: 28, color: 0x38bdf8 },
  ].forEach((def) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(def.r, 0.72, 10, 40),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.58 }),
    );
    ring.position.set(def.pos[0], def.pos[1], def.pos[2]);
    ring.rotation.x = def.rotX;
    launchRings.push(ring);
    root.add(ring);
  });

  // Soft minimal clouds separating Earth & Space
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
  });
  for (let i = 0; i < 24; i++) {
    const cluster = new THREE.Group();
    const angle = (i / 24) * Math.PI * 2 + 0.2;
    const dist = 140 + Math.random() * 480;
    cluster.position.set(Math.cos(angle) * dist, 118 + Math.random() * 52, Math.sin(angle) * dist);
    for (let j = 0; j < 3; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(16 + Math.random() * 10, 10, 8), cloudMat);
      puff.position.set((j - 1) * 18, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 10);
      puff.scale.set(1.45, 0.45, 1.1);
      cluster.add(puff);
    }
    cloudsGroup.add(cluster);
  }
  root.add(cloudsGroup);

  // **CLEAN, MAJESTIC, UNCLUTTERED SOLAR SYSTEM**
  const spaceGroup = new THREE.Group();
  root.add(spaceGroup);

  const nebulaMat = new THREE.MeshBasicMaterial({
    map: createNebulaSkyTexture(),
    side: THREE.BackSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const nebulaDome = new THREE.Mesh(new THREE.SphereGeometry(1480, 32, 24), nebulaMat);
  nebulaDome.position.set(0, 340, 0);
  root.add(nebulaDome);

  // Giant curved Earth far below the orbital arena
  const earthTex = createEarthTexture();
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(420, 48, 36),
    new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.8, metalness: 0.06 }),
  );
  earthMesh.position.set(0, -422, 0);
  spaceGroup.add(earthMesh);

  const atmoRim = new THREE.Mesh(
    new THREE.SphereGeometry(436, 36, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  atmoRim.position.copy(earthMesh.position);
  spaceGroup.add(atmoRim);

  // Central Solar System centered high in space at (0, 410, -240)
  const solarSystemGroup = new THREE.Group();
  solarSystemGroup.position.set(0, 415, -210);
  spaceGroup.add(solarSystemGroup);

  // **THE SUN** with warm radiant layered glow + real PointLight!
  const sunGroup = new THREE.Group();
  const sunCore = new THREE.Mesh(
    new THREE.SphereGeometry(46, 36, 28),
    new THREE.MeshBasicMaterial({ color: 0xfde68a }),
  );
  sunGroup.add(sunCore);
  const sunHalo1 = new THREE.Mesh(
    new THREE.SphereGeometry(56, 28, 22),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  sunGroup.add(sunHalo1);
  const sunHalo2 = new THREE.Mesh(
    new THREE.SphereGeometry(72, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.14, depthWrite: false }),
  );
  sunGroup.add(sunHalo2);
  const sunPoint = new THREE.PointLight(0xfff4d6, 3.8, 1600, 0.25);
  sunGroup.add(sunPoint);
  solarSystemGroup.add(sunGroup);

  // Subtle hairline orbit rings + 8 clean realistic planets orbiting the Sun!
  const planetDefs: Array<{
    radius: number;
    orbitRadius: number;
    speed: number;
    phase: number;
    spin: number;
    mat: THREE.Material;
    hasRing?: boolean;
    ringColor?: number;
    ringInner?: number;
    ringOuter?: number;
    hasMoon?: boolean;
  }> = [
    // Mercury
    {
      radius: 7,
      orbitRadius: 82,
      speed: 0.42,
      phase: 0.5,
      spin: 0.2,
      mat: new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.92 }),
    },
    // Venus
    {
      radius: 12,
      orbitRadius: 122,
      speed: 0.3,
      phase: 2.1,
      spin: 0.12,
      mat: new THREE.MeshStandardMaterial({
        map: createPlanetBandsTexture(['#eab308', '#fde68a', '#ca8a04', '#fef3c7']),
        roughness: 0.78,
      }),
    },
    // Earth + Moon
    {
      radius: 14,
      orbitRadius: 170,
      speed: 0.23,
      phase: 3.8,
      spin: 0.55,
      mat: new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.65 }),
      hasMoon: true,
    },
    // Mars
    {
      radius: 10.5,
      orbitRadius: 215,
      speed: 0.19,
      phase: 5.2,
      spin: 0.48,
      mat: new THREE.MeshStandardMaterial({
        map: createPlanetBandsTexture(['#b45309', '#dc2626', '#9a3412', '#d97706']),
        roughness: 0.88,
      }),
    },
    // Jupiter
    {
      radius: 30,
      orbitRadius: 295,
      speed: 0.12,
      phase: 1.0,
      spin: 0.8,
      mat: new THREE.MeshStandardMaterial({
        map: createPlanetBandsTexture(['#f5deb3', '#c28e5c', '#f3e5ab', '#a16207', '#e5c29f']),
        roughness: 0.72,
      }),
    },
    // Saturn with crisp concentric rings
    {
      radius: 24,
      orbitRadius: 390,
      speed: 0.085,
      phase: 4.3,
      spin: 0.68,
      mat: new THREE.MeshStandardMaterial({
        map: createPlanetBandsTexture(['#fef08a', '#d4a373', '#faedcd', '#b08968']),
        roughness: 0.74,
      }),
      hasRing: true,
      ringInner: 30,
      ringOuter: 52,
    },
    // Uranus
    {
      radius: 17,
      orbitRadius: 468,
      speed: 0.06,
      phase: 2.7,
      spin: 0.45,
      mat: new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.65 }),
      hasRing: true,
      ringColor: 0xbae6fd,
      ringInner: 22,
      ringOuter: 27,
    },
    // Neptune
    {
      radius: 16.5,
      orbitRadius: 538,
      speed: 0.045,
      phase: 5.9,
      spin: 0.42,
      mat: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.62 }),
    },
  ];

  const orbitLineMat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });

  const planets: OrbitingPlanetRig[] = [];
  const ringTex = createPlanetRingTexture();

  planetDefs.forEach((def) => {
    // Hairline orbit circle around the Sun
    const orbitRing = new THREE.Mesh(
      new THREE.RingGeometry(def.orbitRadius - 0.55, def.orbitRadius + 0.55, 96),
      orbitLineMat,
    );
    orbitRing.rotation.x = Math.PI / 2;
    solarSystemGroup.add(orbitRing);

    const g = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 32, 24), def.mat);
    g.add(mesh);

    if (def.hasRing) {
      const rGeo = new THREE.RingGeometry(def.ringInner ?? def.radius * 1.3, def.ringOuter ?? def.radius * 2.1, 64);
      const rMat = def.ringColor
        ? new THREE.MeshBasicMaterial({
            color: def.ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.45,
          })
        : new THREE.MeshBasicMaterial({
            map: ringTex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
          });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.x = Math.PI * 0.4;
      rMesh.rotation.y = 0.18;
      g.add(rMesh);
    }

    let moon: THREE.Mesh | undefined;
    if (def.hasMoon) {
      moon = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 }),
      );
      moon.position.set(def.radius + 9, 2, 0);
      g.add(moon);
    }

    g.position.set(Math.cos(def.phase) * def.orbitRadius, 0, Math.sin(def.phase) * def.orbitRadius);
    solarSystemGroup.add(g);

    planets.push({
      group: g,
      mesh,
      moon,
      orbitRadius: def.orbitRadius,
      orbitSpeed: def.speed,
      phase: def.phase,
      spinSpeed: def.spin,
    });
  });

  // Clean subtle pinpoint starfield
  const starCount = 1900;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 920 + Math.random() * 420;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.abs(Math.cos(phi)) * r * 0.95 + 110;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const skyStars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 2.1,
      transparent: true,
      opacity: 0,
      sizeAttenuation: true,
      depthWrite: false,
    }),
  );
  root.add(skyStars);

  return {
    root,
    refs: {
      airportGroup,
      radarDish,
      launchRings,
      boostRings: [],
      cloudsGroup,
      spaceGroup,
      sunGroup,
      solarSystemGroup,
      planets,
      earthMesh,
      skyStars,
      nebulaDome,
      crateMeshes: new Map<string, THREE.Group>(),
    },
  };
}

let cachedCrateTex: THREE.CanvasTexture | null = null;

export function createItemCrateMesh(maxAnisotropy: number): THREE.Group {
  if (!cachedCrateTex) {
    cachedCrateTex = createCrateTexture(maxAnisotropy);
  }
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(7.8, 7.8, 7.8),
    new THREE.MeshStandardMaterial({
      map: cachedCrateTex,
      roughness: 0.35,
      metalness: 0.18,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.42,
    }),
  );
  g.add(box);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(6.8, 0.38, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.72,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  g.add(halo);
  return g;
}

export function createDroneMesh(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.OctahedronGeometry(3.8, 1),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.26 }),
  );
  g.add(hull);
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(1.45, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  eye.position.z = 2.8;
  g.add(eye);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(5.2, 0.35, 8, 28),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.7 }),
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  return g;
}

export function createRocketMesh(color = 0xef4444): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.48, 3.6, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.2 }),
  );
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.44, 1.3, 10),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }),
  );
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -2.4;
  g.add(tip);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 2.2, 8),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.z = 2.8;
  g.add(flame);
  return g;
}

export function createEmpMineMesh(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.6, 0),
    new THREE.MeshStandardMaterial({
      color: 0x6d28d9,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.65,
      metalness: 0.65,
      roughness: 0.25,
    }),
  );
  g.add(core);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(4.4, 0.22, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.75 }),
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  return g;
}
