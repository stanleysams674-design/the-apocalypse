import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ACCESSORIES, HAIR_STYLES } from './data';
import {
  getOrCreateFaceRoughnessTexture,
  getOrCreateFaceTexture,
  getOrCreateSkinTexture,
} from './textures';
import {
  CharacterCustomization,
  CharacterDefinition,
  VehicleType,
  WeaponCategory,
  WeaponCosmeticId,
  ZombieArchetype,
} from './types';
import { createDetailedWeaponModel, WeaponModelRig } from './weapons';

export interface ArticulatedHumanRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  spineGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  weaponMount: THREE.Group;
  weaponRig?: WeaponModelRig;
  statusHalo?: THREE.Mesh;
  mouthCavity?: THREE.Mesh;
  lowerLip?: THREE.Mesh;
  leftBrow?: THREE.Mesh;
  rightBrow?: THREE.Mesh;
  shadowMeshes?: THREE.Mesh[];
  contactShadow?: THREE.Mesh;
  baseHeightScale: number;
}

export interface VehicleSeatSpec {
  /** Local position inside chassisGroup where the character's hips (pelvis/spine pivot) rest */
  hipPos: THREE.Vector3;
  /** Local yaw rotation inside chassisGroup (0 = facing forward +Z) */
  yaw: number;
  /** Interior ceiling underside Y directly above this seat */
  ceilingY: number;
  /** Cabin/bed floor Y directly beneath this seat */
  floorY: number;
  /** Natural backrest recline in radians (negative leans torso slightly back into seat) */
  recline: number;
  /** Target ergonomic seated scale before strict ceiling clearance clamp */
  seatScale: number;
  /** Role determines seated driving, passenger, open-bed seated, or MG gunner posture */
  role: 'driver' | 'passenger' | 'bed_passenger' | 'bed_gunner';
}

export interface VehicleRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  steeringWheel: THREE.Group;
  dashboardGroup: THREE.Group;
  windshieldMesh: THREE.Mesh;
  interiorCamAnchor: THREE.Vector3;
  driverSeat: THREE.Vector3;
  passengerSeats: THREE.Vector3[];
  /** Per-seat calibrated specs: index 0 = driver, indices 1..5 = passengers 0..4 */
  seatSpecs: VehicleSeatSpec[];
  headlights: THREE.SpotLight[];
  headlightGlows: THREE.Mesh[];
  sirenBar?: THREE.Mesh;
  hasMountedGun: boolean;
  turretGroup?: THREE.Group;
  turretBarrelGroup?: THREE.Group;
  turretMuzzle?: THREE.Object3D;
  turretFlash?: THREE.Mesh;
  gunnerAnchor?: THREE.Vector3;
}

export interface HelicopterRig {
  root: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  searchBeam: THREE.Mesh;
}

export interface ModelSharedMaps {
  contactShadow?: THREE.Texture;
  fabricNormal?: THREE.Texture;
  skinNormal?: THREE.Texture;
}

const SHARED_SOLE_MAT = new THREE.MeshStandardMaterial({ color: '#111316', roughness: 0.92, metalness: 0.05 });
const SHARED_MOUTH_MAT = new THREE.MeshStandardMaterial({ color: '#240d0e', roughness: 0.85, metalness: 0.02 });
const SHARED_STEEL_MAT = new THREE.MeshStandardMaterial({ color: '#7c8794', roughness: 0.28, metalness: 0.85 });

function makeMat(
  color: string | number,
  roughness = 0.72,
  metalness = 0.1,
  emissive?: string | number,
  emissiveIntensity = 0
) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: emissive !== undefined ? new THREE.Color(emissive) : undefined,
    emissiveIntensity,
  });
}

function makeClothMat(
  color: string | number,
  fabricNormal?: THREE.Texture,
  roughness = 0.86
) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.04,
    normalMap: fabricNormal || null,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });
}

function makeSkinMat(color: string, isZombie = false, skinNormal?: THREE.Texture) {
  const skinMap = getOrCreateSkinTexture(color, isZombie);
  if (isZombie) {
    // Lightweight PBR Standard material for hordes (drastically reduces fragment shader heat)
    return new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: skinMap,
      roughness: 0.84,
      metalness: 0.02,
      normalMap: skinNormal || null,
      normalScale: new THREE.Vector2(0.18, 0.18),
    });
  }
  const subsurfaceColor = new THREE.Color(color).lerp(new THREE.Color('#ee9172'), 0.48);
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: skinMap,
    roughness: 0.5,
    metalness: 0.0,
    ior: 1.4,
    specularIntensity: 0.5,
    specularColor: new THREE.Color('#ffede0'),
    sheen: 0.4,
    sheenRoughness: 0.58,
    sheenColor: subsurfaceColor,
    normalMap: skinNormal || null,
    normalScale: new THREE.Vector2(0.15, 0.15),
  });
}

// High-resolution sculpted human head geometry with brow ridge, orbital sockets, eyelids, nasal bridge/tip/wings, sculpted lips, cheekbones & realistic jaw
function createSculptedHeadGeometry(
  isZombie = false,
  faceShape: string = 'oval'
): THREE.BufferGeometry {
  // High-detail sculpting for humans; lightweight topology for large zombie hordes
  const geo = new THREE.SphereGeometry(0.125, isZombie ? 18 : 36, isZombie ? 14 : 30);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const normY = y / 0.125;
    const normZ = z / 0.125;

    // Realistic vertical cranial proportions
    y *= faceShape === 'youthful' ? 1.13 : faceShape === 'round' ? 1.12 : 1.19;

    // Front-to-back cranial depth (+X is front face before -PI/2 Y rotation)
    x *= x > 0 ? 1.03 : 1.09;

    // Side-to-side skull width per faceShape
    let widthScale = 0.88;
    if (faceShape === 'broad' || faceShape === 'round') widthScale = 0.98;
    else if (faceShape === 'round_square') widthScale = 0.95;
    else if (faceShape === 'square') widthScale = 0.93;
    else if (faceShape === 'diamond' || faceShape === 'heart') widthScale = 0.85;
    else if (faceShape === 'youthful') widthScale = 0.84;
    z *= widthScale;

    // Temple narrowing & parietal vault fullness
    if (normY > 0.16 && normY < 0.56 && x > 0.01) {
      const templeT = Math.sin(((normY - 0.16) / 0.4) * Math.PI);
      z *= 1 - templeT * 0.045;
    }

    // Supraorbital brow ridge with natural central glabella plane & orbital eye-socket recesses (+X face)
    if (x > 0.045 && normY > 0.15 && normY < 0.35) {
      const browBand = Math.exp(-Math.pow((normY - 0.225) / 0.075, 2));
      const lateralT = Math.max(0, 1 - Math.abs(normZ) / 0.72);
      const glabellaSoft = 1 - 0.22 * Math.exp(-Math.pow(z / 0.015, 2));
      x += (isZombie ? 0.012 : 0.0085) * browBand * lateralT * glabellaSoft;
    }
    if (x > 0.065 && normY > -0.04 && normY < 0.18) {
      const eyeSocketY = Math.exp(-Math.pow((normY - 0.082) / 0.064, 2));
      const eyeSocketZ = Math.exp(-Math.pow((Math.abs(z) - 0.036) / 0.022, 2));
      x -= (isZombie ? 0.012 : 0.0092) * eyeSocketY * eyeSocketZ;
      // Subtle upper-eyelid hood & lower-eyelid rim volume inside the orbital cavity
      if (!isZombie) {
        const lidRimY = Math.exp(-Math.pow((normY - 0.12) / 0.024, 2)) + 0.55 * Math.exp(-Math.pow((normY - 0.036) / 0.022, 2));
        x += 0.0028 * lidRimY * eyeSocketZ;
      }
    }

    // Organically extruded nasal bridge, tip, septum & alar nostril wings directly from facial vertices
    if (x > 0.05 && normY > -0.25 && normY < 0.18) {
      const bridgeProfile = Math.max(0, (0.18 - normY) / 0.34);
      const tipBell = Math.exp(-Math.pow((normY + 0.135) / 0.088, 2));
      const centerRidge = Math.exp(-Math.pow(z / 0.0135, 2));
      const alarFlare =
        Math.exp(-Math.pow((normY + 0.16) / 0.05, 2)) *
        Math.exp(-Math.pow((Math.abs(z) - 0.0145) / 0.0085, 2));
      const bridgeAmt = Math.min(1.0, bridgeProfile) * 0.0145 + tipBell * 0.013;
      x += bridgeAmt * centerRidge + alarFlare * 0.0075;
    }

    // Sculpted zygomatic cheekbones, upper/lower vermilion lip contour, philtrum dimple & mentolabial chin sulcus
    if (normY > -0.12 && normY < 0.14 && x > 0.015) {
      const cheekT = Math.exp(-Math.pow((normY - 0.015) / 0.088, 2));
      if (Math.abs(z) > 0.04 && x > 0.03) {
        x += (isZombie ? 0.011 : 0.0082) * cheekT;
        z *= 1 + (faceShape === 'diamond' || faceShape === 'heart' ? 0.048 : 0.028) * cheekT;
      }
    }
    if (x > 0.06 && normY > -0.58 && normY < -0.22) {
      const mouthMound = Math.exp(-Math.pow((normY + 0.39) / 0.11, 2)) * Math.exp(-Math.pow(z / 0.036, 2));
      x += 0.0062 * mouthMound;
      if (!isZombie) {
        // Distinct upper and lower lip volume with subtle parting groove & chin sulcus beneath lower lip
        const lipSpan = Math.exp(-Math.pow(z / 0.024, 2));
        const upperLip = Math.exp(-Math.pow((normY + 0.345) / 0.032, 2));
        const lowerLip = Math.exp(-Math.pow((normY + 0.425) / 0.036, 2));
        const lipPart = Math.exp(-Math.pow((normY + 0.388) / 0.016, 2));
        const chinSulcus = Math.exp(-Math.pow((normY + 0.51) / 0.04, 2)) * Math.exp(-Math.pow(z / 0.03, 2));
        x += (upperLip * 0.0046 + lowerLip * 0.0052 - lipPart * 0.0026) * lipSpan - chinSulcus * 0.0038;
      }
    }

    // Jaw, mandibular angle & chin shaping per character anatomy
    if (normY < 0.05) {
      const jawT = Math.min(1, (0.05 - normY) / 1.05);
      let jawTaper = 0.32;
      if (faceShape === 'square' || faceShape === 'broad') jawTaper = 0.17;
      else if (faceShape === 'round' || faceShape === 'round_square') jawTaper = 0.14;
      else if (faceShape === 'heart' || faceShape === 'diamond') jawTaper = 0.42;
      else if (faceShape === 'youthful') jawTaper = 0.36;

      z *= 1 - jawT * jawTaper;

      if ((faceShape === 'round' || faceShape === 'round_square') && normY > -0.62 && normY < -0.05) {
        z *= 1.055;
        if (x > 0) x += 0.004;
      }

      if (x > 0) {
        const chinCurve = Math.sin(jawT * Math.PI) * (faceShape === 'square' || faceShape === 'broad' ? 0.062 : 0.046);
        x *= 1 - jawT * 0.08 + chinCurve;
      } else {
        // Clean neck/occipital curve behind jaw
        x *= 1 - jawT * 0.34;
      }

      if (isZombie && normY > -0.58 && normY < -0.04 && Math.abs(z) > 0.038 && x > 0) {
        z *= 0.82;
      }
      if (isZombie && normY < -0.55 && x > 0) {
        y -= 0.007;
        x += 0.006;
      }
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// High-resolution anatomical torso with trapezius slope, defined pectorals, latissimus V-taper, spinal S-curve & natural gender contour
function createAnatomicalTorsoGeometry(
  build:
    | CharacterDefinition['build']
    | 'zombie_gaunt'
    | 'zombie_brute'
    | 'zombie_special'
    | 'zombie_bloater'
    | 'zombie_boss',
  gender: 'male' | 'female'
): THREE.BufferGeometry {
  const isFem = gender === 'female';
  let hipR = isFem ? 0.174 : 0.164;
  let waistR = isFem ? 0.124 : 0.15;
  let ribR = isFem ? 0.152 : 0.184;
  let chestR = isFem ? 0.175 : 0.214;
  let shoulderR = isFem ? 0.176 : 0.232;
  let depthRatio = 0.64;
  let bellyOut = 0;
  let femBust = isFem ? 0.029 : 0;

  if (build === 'heavy_muscular') {
    hipR = 0.19;
    waistR = 0.168;
    ribR = 0.228;
    chestR = 0.278;
    shoulderR = 0.308;
    depthRatio = 0.72;
  } else if (build === 'muscular') {
    hipR = 0.18;
    waistR = 0.16;
    ribR = 0.212;
    chestR = 0.258;
    shoulderR = 0.282;
    depthRatio = 0.69;
  } else if (build === 'lean') {
    hipR = 0.152;
    waistR = 0.136;
    ribR = 0.17;
    chestR = 0.196;
    shoulderR = 0.218;
    depthRatio = 0.6;
  } else if (build === 'average') {
    hipR = 0.164;
    waistR = 0.154;
    ribR = 0.184;
    chestR = 0.208;
    shoulderR = 0.226;
    depthRatio = 0.64;
  } else if (build === 'athletic') {
    hipR = 0.164;
    waistR = 0.146;
    ribR = 0.192;
    chestR = 0.224;
    shoulderR = 0.244;
    depthRatio = 0.64;
  } else if (build === 'overweight' || build === 'heavy') {
    hipR = 0.222;
    waistR = 0.24;
    ribR = 0.238;
    chestR = 0.24;
    shoulderR = 0.242;
    depthRatio = 0.81;
    bellyOut = 0.046;
  } else if (build === 'mature_overweight') {
    hipR = 0.214;
    waistR = 0.23;
    ribR = 0.235;
    chestR = 0.242;
    shoulderR = 0.25;
    depthRatio = 0.78;
    bellyOut = 0.035;
  } else if (build === 'curvy_female') {
    hipR = 0.186;
    waistR = 0.121;
    ribR = 0.15;
    chestR = 0.182;
    shoulderR = 0.174;
    depthRatio = 0.63;
    femBust = 0.035;
  } else if (build === 'athletic_female') {
    hipR = 0.17;
    waistR = 0.126;
    ribR = 0.158;
    chestR = 0.186;
    shoulderR = 0.192;
    depthRatio = 0.62;
    femBust = 0.026;
  } else if (build === 'slim_female' || build === 'slim') {
    hipR = 0.174;
    waistR = 0.119;
    ribR = 0.146;
    chestR = 0.174;
    shoulderR = 0.176;
    depthRatio = 0.61;
    femBust = 0.03;
  } else if (build === 'youthful_female') {
    hipR = 0.162;
    waistR = 0.115;
    ribR = 0.138;
    chestR = 0.158;
    shoulderR = 0.16;
    depthRatio = 0.6;
    femBust = 0.018;
  } else if (build === 'zombie_gaunt') {
    hipR = 0.14;
    waistR = 0.11;
    ribR = 0.148;
    chestR = 0.172;
    shoulderR = 0.188;
    depthRatio = 0.56;
    femBust = 0;
  } else if (build === 'zombie_brute') {
    hipR = 0.215;
    waistR = 0.194;
    ribR = 0.252;
    chestR = 0.295;
    shoulderR = 0.32;
    depthRatio = 0.76;
    femBust = 0;
  } else if (build === 'zombie_special') {
    hipR = 0.208;
    waistR = 0.224;
    ribR = 0.248;
    chestR = 0.275;
    shoulderR = 0.268;
    depthRatio = 0.84;
    bellyOut = 0.055;
    femBust = 0;
  } else if (build === 'zombie_bloater') {
    hipR = 0.285;
    waistR = 0.345;
    ribR = 0.338;
    chestR = 0.33;
    shoulderR = 0.295;
    depthRatio = 0.96;
    bellyOut = 0.145;
    femBust = 0;
  } else if (build === 'zombie_boss') {
    hipR = 0.236;
    waistR = 0.208;
    ribR = 0.28;
    chestR = 0.33;
    shoulderR = 0.355;
    depthRatio = 0.8;
    femBust = 0;
  }

  const pts = [
    new THREE.Vector2(0.008, -0.025),
    new THREE.Vector2(hipR * 0.94, 0.015),
    new THREE.Vector2(hipR, 0.075),
    new THREE.Vector2(waistR * 1.06, 0.15),
    new THREE.Vector2(waistR, 0.22),
    new THREE.Vector2(ribR, 0.32),
    new THREE.Vector2(chestR * 0.96, 0.41),
    new THREE.Vector2(chestR, 0.49),
    new THREE.Vector2(shoulderR, 0.565),
    new THREE.Vector2(shoulderR * 0.84, 0.605),
    new THREE.Vector2(isFem ? 0.088 : 0.106, 0.635),
    new THREE.Vector2(isFem ? 0.056 : 0.072, 0.66),
    new THREE.Vector2(0.006, 0.67),
  ];

  const isZombieBuild = typeof build === 'string' && build.startsWith('zombie_');
  const geo = new THREE.LatheGeometry(pts, isZombieBuild ? 16 : 26);
  geo.scale(1, 1, depthRatio);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    // True anatomical spine S-curve (pelvic tilt -> lumbar inward curve -> thoracic ribcage curve -> cervical transition)
    if (build !== 'zombie_special') {
      const spineS = Math.sin((y / 0.66) * Math.PI * 1.55 - 0.42) * 0.014;
      z += spineS;
    }

    // Natural glute curve at pelvis base (-Z) & sculpted lumbar curve + spinal furrow along back
    if (y > 0.0 && y < 0.14 && z < 0) {
      const gt = Math.sin(((y - 0.0) / 0.14) * Math.PI);
      const gluteAmp = femBust > 0 ? 0.028 : 0.016;
      z -= gluteAmp * gt;
    }
    if (y >= 0.15 && y < 0.34 && z < 0) {
      const lt = Math.sin(((y - 0.15) / 0.19) * Math.PI);
      z += 0.016 * lt;
    }
    // Posterior spinal valley, erector/latissimus sweep & realistic scapulae (shoulder blades)
    if (y > 0.18 && y < 0.57 && z < -0.02) {
      const spineGroove = Math.exp(-Math.pow(x / 0.028, 2)) * Math.sin(((y - 0.18) / 0.39) * Math.PI);
      const latSweep = Math.exp(-Math.pow((Math.abs(x) - 0.095) / 0.06, 2)) * Math.sin(((y - 0.24) / 0.33) * Math.PI);
      const scapula =
        Math.exp(-Math.pow((y - 0.49) / 0.065, 2)) *
        Math.exp(-Math.pow((Math.abs(x) - 0.088) / 0.048, 2));
      z += 0.0095 * spineGroove;
      z -= (build === 'heavy_muscular' || build === 'muscular' ? 0.019 : 0.01) * latSweep + 0.007 * scapula;
    }

    // Defined muscular pectoralis major shelves with central sternum groove on male athletic/muscular builds
    if (femBust === 0 && bellyOut === 0 && y > 0.35 && y < 0.55 && z > 0.015) {
      const pecVertical = Math.sin(((y - 0.35) / 0.2) * Math.PI);
      const pecPeak = Math.exp(-Math.pow((Math.abs(x) - 0.088) / 0.065, 2));
      const sternumDip = Math.exp(-Math.pow(x / 0.024, 2));
      const pecAmp = build === 'heavy_muscular' ? 0.03 : build === 'muscular' ? 0.025 : build === 'athletic' ? 0.017 : 0.011;
      z += pecAmp * pecVertical * pecPeak - 0.0065 * pecVertical * sternumDip;
    }

    // Subtle clavicle (collarbone) ridge & suprasternal notch at top of chest for lifelike human shoulder line
    if (!isZombieBuild && y > 0.54 && y < 0.615 && z > 0.01) {
      const clavY = Math.exp(-Math.pow((y - 0.578) / 0.018, 2));
      const clavRidge = Math.exp(-Math.pow((Math.abs(x) - 0.092) / 0.055, 2));
      const neckNotch = Math.exp(-Math.pow(x / 0.026, 2));
      z += 0.0065 * clavY * clavRidge - 0.005 * clavY * neckNotch;
    }

    // Subtle rectus abdominis / oblique athletic abdominal taper on lean/muscular/athletic builds
    if (bellyOut === 0 && y > 0.11 && y < 0.35 && z > 0.02) {
      const absV = Math.sin(((y - 0.11) / 0.24) * Math.PI);
      const absCenter = Math.exp(-Math.pow(x / 0.055, 2));
      z += (isFem ? 0.005 : 0.009) * absV * absCenter;
    }

    // Trapezius slope upward along upper back/neck base (y = 0.56 .. 0.65)
    if (y > 0.55 && z < 0.02) {
      const trapT = Math.min(1, (y - 0.55) / 0.1);
      z -= 0.011 * Math.sin(trapT * Math.PI);
    }

    // Slightly overweight rounded midsection on +Z front (MK, Lewis, Special Infected, Bloater)
    if (bellyOut > 0 && z > 0 && y > 0.04 && y < 0.42) {
      const t = Math.sin(((y - 0.04) / 0.38) * Math.PI);
      const frontFactor = Math.max(0, z / Math.max(0.05, Math.hypot(x, z)));
      z += bellyOut * t * frontFactor;
    }

    // Natural feminine anatomical chest & hip contour on +Z / -Z
    if (femBust > 0 && y > 0.34 && y < 0.54 && z > 0.015) {
      const bt = Math.sin(((y - 0.34) / 0.2) * Math.PI);
      const sideFactor = Math.max(0.22, 1 - Math.abs(Math.abs(x) - 0.062) * 5.0);
      z += femBust * bt * sideFactor;
    }
    if (femBust > 0 && y > 0.01 && y < 0.19 && z < -0.01) {
      const ht = Math.sin(((y - 0.01) / 0.18) * Math.PI);
      z -= 0.016 * ht;
    }

    // Asymmetric hunched hump on Special Infected
    if (build === 'zombie_special' && y > 0.36 && z < 0) {
      z -= 0.048 * Math.sin(((y - 0.36) / 0.28) * Math.PI);
      x += 0.025;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

// Tailored anatomical pelvis/hip girdle that flows seamlessly from torso waist into both thigh sockets (zero sphere bulge)
function createAnatomicalPelvisGeometry(hipX: number, isFem: boolean, isOverweight: boolean): THREE.BufferGeometry {
  const waistW = hipX * (isFem ? 1.24 : 1.38);
  const hipW = hipX * (isFem ? 1.66 : 1.56);
  const pts = [
    new THREE.Vector2(0.01, -0.105),
    new THREE.Vector2(hipW * 0.72, -0.075),
    new THREE.Vector2(hipW * 0.96, -0.02),
    new THREE.Vector2(hipW, 0.03),
    new THREE.Vector2(waistW, 0.082),
    new THREE.Vector2(0.01, 0.095),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  const zScale = isOverweight ? 0.8 : isFem ? 0.65 : 0.63;
  geo.scale(1.04, 1.0, zScale);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Natural gluteal fullness behind (-Z) & smooth central pelvic saddle underside
    if (z < 0 && y > -0.065 && y < 0.055) {
      const gt = Math.cos(((y + 0.005) / 0.06) * Math.PI * 0.5);
      z -= (isFem ? 0.022 : 0.014) * Math.max(0, gt);
    }
    if (y < -0.04 && Math.abs(x) < hipX * 0.48) {
      y *= 0.82;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Continuous anatomical limb with overlapping hemispherical joint sockets (eliminates visible knee/elbow/shoulder/hip gaps!)
function createAnatomicalLimbGeometry(
  topR: number,
  midR: number,
  botR: number,
  length: number,
  contour: 'thigh' | 'calf' | 'bicep' | 'forearm' | 'neck' = 'bicep',
  segments = 20
): THREE.BufferGeometry {
  let pts: THREE.Vector2[];

  if (contour === 'neck') {
    pts = [
      new THREE.Vector2(0.005, -0.02),
      new THREE.Vector2(botR * 1.15, 0.0),
      new THREE.Vector2(botR * 0.95, length * 0.22),
      new THREE.Vector2(midR, length * 0.55),
      new THREE.Vector2(topR, length * 0.88),
      new THREE.Vector2(topR * 0.85, length + 0.02),
      new THREE.Vector2(0.005, length + 0.03),
    ];
  } else {
    // Extend smoothly past proximal (y = length) & distal (y = 0) pivots with rounded hemispherical caps
    const topCap = topR * (contour === 'bicep' ? 0.92 : contour === 'thigh' ? 0.72 : 0.78);
    const botCap = botR * (contour === 'thigh' || contour === 'bicep' ? 0.85 : 0.45);
    pts = [
      new THREE.Vector2(0.004, -botCap),
      new THREE.Vector2(botR * 0.76, -botCap * 0.55),
      new THREE.Vector2(botR, 0.0),
      new THREE.Vector2(botR * 1.03, length * 0.14),
      new THREE.Vector2(midR, length * 0.48),
      new THREE.Vector2(topR * (contour === 'bicep' ? 1.14 : 1.02), length * 0.82),
      new THREE.Vector2(topR * (contour === 'bicep' ? 1.08 : 0.98), length),
      new THREE.Vector2(topR * 0.78, length + topCap * 0.58),
      new THREE.Vector2(0.004, length + topCap),
    ];
  }

  const geo = new THREE.LatheGeometry(pts, segments);
  geo.translate(0, -length, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / length));

    if (contour === 'thigh') {
      // Sculpted vastus lateralis outer sweep + rectus femoris anterior quad + subtle patella kneecap contour
      x *= 0.96;
      z *= 1.08;
      if (z > 0) {
        z += Math.sin(t * Math.PI) * topR * 0.16;
        const patella = Math.exp(-Math.pow((t - 0.94) / 0.08, 2));
        z += patella * botR * 0.12;
      }
      if (z < 0) z -= Math.sin(t * Math.PI * 0.85) * topR * 0.08;
    } else if (contour === 'calf') {
      // Defined gastrocnemius twin-head muscle curve high on posterior shin tapering into Achilles tendon
      const gastro = Math.sin(Math.max(0, Math.min(1, (t - 0.08) / 0.54)) * Math.PI);
      if (z < 0) z -= gastro * topR * 0.44;
      x *= 0.94;
      z *= 1.06;
    } else if (contour === 'bicep') {
      // Sculpted deltoid teardrop cap curving seamlessly down into bicep peak (+Z) and tricep sweep (-Z)
      const deltMask = Math.exp(-Math.pow(t / 0.22, 2));
      x *= 0.95 + deltMask * 0.15;
      z *= 1.06;
      if (z > 0) z += Math.sin(t * Math.PI) * topR * 0.16;
      if (z < 0) z -= Math.sin(Math.max(0, t - 0.15) * Math.PI) * topR * 0.11;
    } else if (contour === 'forearm') {
      // Muscular upper brachioradialis taper into oval anatomical wrist
      const brachio = Math.exp(-Math.pow((t - 0.24) / 0.2, 2));
      const wristFlat = 1 - t * 0.3;
      z *= wristFlat * (1 + brachio * 0.08);
      x *= 1 + brachio * 0.1 + (1 - t) * 0.05;
    } else if (contour === 'neck') {
      // Subtle sternocleidomastoid taper & forward cervical angle
      z *= 0.94;
      z += (1 - t) * 0.008;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

const mergedHandGeoCache = new Map<string, THREE.BufferGeometry>();
function getMergedHandGeometry(scale: number, side: -1 | 1): THREE.BufferGeometry {
  const key = `${scale.toFixed(2)}_${side}`;
  const cached = mergedHandGeoCache.get(key);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];

  // Tapered beveled anatomical metacarpal palm (trapezoid silhouette — wider knuckles, slim wrist)
  const palmShape = new THREE.Shape();
  const pw = 0.024 * scale;
  const kw = 0.029 * scale;
  const ph = 0.058 * scale;
  palmShape.moveTo(-pw * 0.85, 0);
  palmShape.lineTo(pw * 0.85, 0);
  palmShape.quadraticCurveTo(kw, -ph * 0.45, kw * 0.92, -ph);
  palmShape.lineTo(-kw * 0.92, -ph);
  palmShape.quadraticCurveTo(-kw, -ph * 0.45, -pw * 0.85, 0);

  const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
    depth: 0.015 * scale,
    bevelEnabled: true,
    bevelThickness: 0.004 * scale,
    bevelSize: 0.003 * scale,
    bevelSegments: 2,
  });
  palmGeo.translate(0, 0, -0.0075 * scale);
  parts.push(palmGeo.toNonIndexed());

  // 4 Distinct articulated curved fingers (Index, Middle, Ring, Pinky)
  const fingerSpecs = [
    { x: -side * 0.021, len: 0.036, r: 0.0064, curl: 0.28 },
    { x: -side * 0.007, len: 0.041, r: 0.0067, curl: 0.32 },
    { x: side * 0.007, len: 0.038, r: 0.0063, curl: 0.36 },
    { x: side * 0.02, len: 0.029, r: 0.0056, curl: 0.4 },
  ];
  for (const f of fingerSpecs) {
    const prox = new THREE.CapsuleGeometry(f.r * scale, f.len * 0.55 * scale, 4, 6);
    prox.rotateX(f.curl);
    prox.translate(f.x * scale, (-0.058 - f.len * 0.26) * scale, 0.005 * scale);
    parts.push(prox.toNonIndexed());

    const dist = new THREE.CapsuleGeometry(f.r * 0.85 * scale, f.len * 0.45 * scale, 4, 6);
    dist.rotateX(f.curl + 0.45);
    dist.translate(f.x * scale, (-0.058 - f.len * 0.72) * scale, (0.011 + f.len * 0.14) * scale);
    parts.push(dist.toNonIndexed());
  }

  // Opposable thumb on medial/anterior side
  const thumb = new THREE.CapsuleGeometry(0.0085 * scale, 0.031 * scale, 4, 6);
  thumb.rotateZ(-side * 0.48);
  thumb.rotateX(0.42);
  thumb.translate(-side * 0.028 * scale, -0.032 * scale, 0.015 * scale);
  parts.push(thumb.toNonIndexed());

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  mergedHandGeoCache.set(key, merged);
  return merged;
}

function createSculptedHandGroup(
  scale: number,
  side: -1 | 1,
  mat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const handMesh = new THREE.Mesh(getMergedHandGeometry(scale, side), mat);
  handMesh.castShadow = true;
  g.add(handMesh);
  g.position.set(0, -0.255, 0.004);
  return g;
}

interface SharedBootGeos {
  cuff: THREE.BufferGeometry;
  upper: THREE.BufferGeometry;
  sole: THREE.BufferGeometry;
}

const bootGeoCache = new Map<string, SharedBootGeos>();
function getBootSharedGeos(scale: number): SharedBootGeos {
  const key = scale.toFixed(2);
  const cached = bootGeoCache.get(key);
  if (cached) return cached;
  const set: SharedBootGeos = {
    cuff: new THREE.CylinderGeometry(0.049 * scale, 0.055 * scale, 0.12, 12),
    upper: new THREE.CapsuleGeometry(0.046 * scale, 0.13 * scale, 6, 12),
    sole: new THREE.CapsuleGeometry(0.05 * scale, 0.145 * scale, 6, 12),
  };
  bootGeoCache.set(key, set);
  return set;
}

// Contoured lace-up survival boot (rounded toe cap, heel, sole — zero rectangular boxes)
function createContouredBoot(bootMat: THREE.Material, soleMat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const geos = getBootSharedGeos(scale);

  const cuff = new THREE.Mesh(geos.cuff, bootMat);
  cuff.position.set(0, -0.02, -0.01);
  cuff.castShadow = true;
  g.add(cuff);

  const upper = new THREE.Mesh(geos.upper, bootMat);
  upper.rotation.x = Math.PI / 2;
  upper.scale.set(1.04, 1.0, 0.8);
  upper.position.set(0, -0.075, 0.045 * scale);
  upper.castShadow = true;
  g.add(upper);

  const sole = new THREE.Mesh(geos.sole, soleMat);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.08, 1.02, 0.38);
  sole.position.set(0, -0.108, 0.048 * scale);
  g.add(sole);

  return g;
}

interface HumanSharedGeoSet {
  head: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  calf: THREE.BufferGeometry;
  bicep: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
}

const humanGeoCache = new Map<string, HumanSharedGeoSet>();
function getHumanSharedGeos(
  build: CharacterDefinition['build'],
  gender: 'male' | 'female',
  faceShape: string,
  hipX: number,
  legScale: number,
  armScale: number,
  neckScale: number,
  isOverweight: boolean
): HumanSharedGeoSet {
  const key = `v2_${build}_${gender}_${faceShape}_${hipX.toFixed(3)}_${legScale.toFixed(2)}_${armScale.toFixed(2)}`;
  const cached = humanGeoCache.get(key);
  if (cached) return cached;

  const isFem = gender === 'female';
  const set: HumanSharedGeoSet = {
    head: createSculptedHeadGeometry(false, faceShape),
    neck: createAnatomicalLimbGeometry(0.048 * neckScale, 0.052 * neckScale, 0.066 * neckScale, 0.125, 'neck'),
    torso: createAnatomicalTorsoGeometry(build, gender),
    pelvis: createAnatomicalPelvisGeometry(hipX, isFem, isOverweight),
    thigh: createAnatomicalLimbGeometry(0.088 * legScale, 0.075 * legScale, 0.053 * legScale, 0.41, 'thigh'),
    calf: createAnatomicalLimbGeometry(0.053 * legScale, 0.062 * legScale, 0.041 * legScale, 0.38, 'calf'),
    bicep: createAnatomicalLimbGeometry(0.058 * armScale, 0.056 * armScale, 0.043 * armScale, 0.29, 'bicep'),
    forearm: createAnatomicalLimbGeometry(0.044 * armScale, 0.043 * armScale, 0.029 * armScale, 0.26, 'forearm'),
  };
  humanGeoCache.set(key, set);
  return set;
}

// Sculpted tactical backpack with bedroll & pouches (beveled ExtrudeGeometry)
function createTacticalBackpack(packColor: string, accentMat: THREE.Material, fabricNormal?: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const packMat = makeClothMat(packColor, fabricNormal, 0.9);
  const darkMat = makeClothMat('#1f2328', fabricNormal, 0.92);
  const metalMat = makeMat('#64748b', 0.3, 0.8);

  const shape = new THREE.Shape();
  const w = 0.145;
  const h = 0.21;
  shape.moveTo(-w + 0.04, -h);
  shape.lineTo(w - 0.04, -h);
  shape.quadraticCurveTo(w, -h, w, -h + 0.05);
  shape.lineTo(w * 0.94, h - 0.06);
  shape.quadraticCurveTo(w * 0.9, h, w * 0.55, h);
  shape.lineTo(-w * 0.55, h);
  shape.quadraticCurveTo(-w * 0.9, h, -w * 0.94, h - 0.06);
  shape.lineTo(-w, -h + 0.05);
  shape.quadraticCurveTo(-w, -h, -w + 0.04, -h);

  const packGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  packGeo.center();
  const mainBody = new THREE.Mesh(packGeo, packMat);
  mainBody.castShadow = true;
  g.add(mainBody);

  const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.13, 6, 10), darkMat);
  pouch.rotation.z = Math.PI / 2;
  pouch.scale.set(1, 1, 0.65);
  pouch.position.set(0, -0.09, -0.098);
  g.add(pouch);

  const upperPocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.055), packMat);
  upperPocket.position.set(0, 0.06, -0.088);
  upperPocket.castShadow = true;
  g.add(upperPocket);

  for (let row = 0; row < 3; row++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.014, 0.014), darkMat);
    strip.position.set(0, -0.02 + row * 0.042, -0.116);
    g.add(strip);
  }

  const sidePouch = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.13, 10), darkMat);
  sidePouch.position.set(0.155, -0.04, -0.01);
  g.add(sidePouch);

  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.27, 12), accentMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.21, -0.02);
  g.add(bedroll);

  [-0.08, 0.08].forEach((sx) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.36, 0.018), darkMat);
    strap.position.set(sx, 0.01, -0.095);
    g.add(strap);
    const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 8), metalMat);
    buckle.rotation.x = Math.PI / 2;
    buckle.position.set(sx, 0.05, -0.105);
    g.add(buckle);
  });

  const carabiner = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 12), metalMat);
  carabiner.position.set(-0.11, 0.13, -0.11);
  g.add(carabiner);

  return g;
}

// Helper to attach/swap realistic composite 3D weapons onto any character rig
export function equipWeaponOnRig(
  rig: ArticulatedHumanRig,
  category: WeaponCategory,
  cosmeticId: WeaponCosmeticId = 'matte_black',
  tier = 1
): WeaponModelRig {
  while (rig.weaponMount.children.length > 0) {
    rig.weaponMount.remove(rig.weaponMount.children[0]);
  }
  const weaponRig = createDetailedWeaponModel(category, cosmeticId, tier);
  rig.weaponMount.add(weaponRig.root);
  rig.weaponRig = weaponRig;
  return weaponRig;
}

// Cached single-draw-call merged hairstyles (cuts 12-16 draw calls per character down to 1!)
const mergedHairGeoCache = new Map<string, THREE.BufferGeometry>();

function getMergedHairGeometry(hairStyle: string, charId?: string): THREE.BufferGeometry {
  const key = `${hairStyle}_${charId === 'samantha' ? 'sam' : 'std'}`;
  const cached = mergedHairGeoCache.get(key);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];
  const pushGeo = (
    g: THREE.BufferGeometry,
    px = 0,
    py = 0,
    pz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (sx !== 1 || sy !== 1 || sz !== 1) ng.scale(sx, sy, sz);
    if (rx !== 0) ng.rotateX(rx);
    if (ry !== 0) ng.rotateY(ry);
    if (rz !== 0) ng.rotateZ(rz);
    if (px !== 0 || py !== 0 || pz !== 0) ng.translate(px, py, pz);
    parts.push(ng);
    if (ng !== g) g.dispose();
  };

  pushGeo(
    new THREE.SphereGeometry(0.138, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
    0,
    0.21,
    -0.015,
    0.94,
    1.18,
    1.08
  );
  pushGeo(
    new THREE.SphereGeometry(0.12, 18, 12, Math.PI * 0.25, Math.PI * 1.5, 0, Math.PI * 0.42),
    0,
    0.28,
    -0.025,
    0.95,
    0.62,
    0.98
  );

  const addStrand = (points: THREE.Vector3[], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(points);
    pushGeo(new THREE.TubeGeometry(curve, 10, radius, 7, false));
  };

  if (hairStyle === 'short_fade') {
    pushGeo(new THREE.SphereGeometry(0.122, 16, 12), 0, 0.32, -0.005, 0.94, 0.48, 1.07);
    for (let i = -3; i <= 3; i++) {
      pushGeo(new THREE.CapsuleGeometry(0.008, 0.04, 3, 6), i * 0.026, 0.28, 0.092, 1, 1, 1, 0.35);
    }
  } else if (hairStyle === 'buzz') {
    pushGeo(new THREE.SphereGeometry(0.128, 18, 14), 0, 0.21, -0.01, 0.95, 1.02, 1.04);
  } else if (hairStyle === 'afro') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pushGeo(
        new THREE.SphereGeometry(0.082, 12, 10),
        Math.cos(a) * 0.084,
        0.29 + (i % 3) * 0.03,
        Math.sin(a) * 0.084 - 0.015
      );
    }
    pushGeo(new THREE.SphereGeometry(0.142, 14, 12), 0, 0.34, -0.015);
  } else if (hairStyle === 'locs' || hairStyle === 'braids') {
    const count = hairStyle === 'braids' ? 14 : 10;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = Math.PI * 0.7 + t * Math.PI * 1.6;
      const rx = Math.cos(angle) * 0.118;
      const rz = Math.sin(angle) * 0.128;
      const len = hairStyle === 'braids' ? 0.36 : 0.28;
      addStrand(
        [
          new THREE.Vector3(rx * 0.78, 0.28, rz * 0.78 - 0.01),
          new THREE.Vector3(rx * 1.12, 0.18, rz * 1.12 - 0.025),
          new THREE.Vector3(rx * 1.18, 0.18 - len * 0.5, rz * 1.15 - 0.04),
          new THREE.Vector3(rx * 1.08, 0.18 - len, rz * 1.04 - 0.05),
        ],
        hairStyle === 'braids' ? 0.014 : 0.02
      );
    }
  } else if (hairStyle === 'ponytail') {
    for (let i = -2; i <= 2; i++) {
      const ox = i * 0.014;
      addStrand(
        [
          new THREE.Vector3(ox, 0.25, -0.13),
          new THREE.Vector3(ox * 1.4, 0.17, -0.22),
          new THREE.Vector3(ox * 1.2, 0.03, -0.25),
          new THREE.Vector3(ox * 0.8, -0.12, -0.21),
        ],
        0.022
      );
    }
  } else if (hairStyle === 'bun') {
    pushGeo(new THREE.SphereGeometry(0.078, 14, 12), 0, 0.325, -0.11, 1.08, 0.88, 0.94);
    if (charId === 'samantha') {
      [-1, 1].forEach((side) => {
        addStrand(
          [
            new THREE.Vector3(side * 0.088, 0.27, 0.06),
            new THREE.Vector3(side * 0.108, 0.18, 0.082),
            new THREE.Vector3(side * 0.092, 0.09, 0.072),
          ],
          0.011
        );
      });
    }
  } else if (hairStyle === 'wavy' || hairStyle === 'bob') {
    const count = 12;
    const drop = hairStyle === 'wavy' ? 0.31 : 0.16;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = Math.PI * 0.62 + t * Math.PI * 1.76;
      const sx = Math.cos(angle) * 0.124;
      const sz = Math.sin(angle) * 0.134;
      addStrand(
        [
          new THREE.Vector3(sx * 0.84, 0.27, sz * 0.84 - 0.01),
          new THREE.Vector3(sx * 1.15, 0.15, sz * 1.1 - 0.02),
          new THREE.Vector3(sx * 1.24, 0.13 - drop * 0.5, sz * 1.15 - 0.03),
          new THREE.Vector3(sx * 1.08, 0.13 - drop, sz * 1.04 - 0.015),
        ],
        0.025
      );
    }
  } else if (hairStyle === 'spiky') {
    for (let i = 0; i < 9; i++) {
      const ox = (i - 4) * 0.025;
      addStrand(
        [
          new THREE.Vector3(ox, 0.29, 0.03 - Math.abs(ox) * 0.38),
          new THREE.Vector3(ox * 1.18, 0.37, 0.042),
          new THREE.Vector3(ox * 1.32, 0.41 - Math.abs(ox) * 0.22, 0.058),
        ],
        0.018
      );
    }
  } else {
    for (let i = -3; i <= 3; i++) {
      addStrand(
        [
          new THREE.Vector3(i * 0.032, 0.29, 0.09),
          new THREE.Vector3(i * 0.038, 0.335, 0.012),
          new THREE.Vector3(i * 0.034, 0.29, -0.12),
        ],
        0.026
      );
    }
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  mergedHairGeoCache.set(key, merged);
  return merged;
}

// Organic curved hair strands / sculpted hairstyles merged into a single fast draw call
function addSculptedHair(
  headGroup: THREE.Group,
  hairStyle: string,
  hairMat: THREE.Material,
  charId?: string
) {
  const hairMesh = new THREE.Mesh(getMergedHairGeometry(hairStyle, charId), hairMat);
  hairMesh.castShadow = true;
  headGroup.add(hairMesh);

  if (hairStyle === 'ponytail') {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.007, 6, 14), makeMat('#06b6d4', 0.45, 0.2));
    tie.position.set(0, 0.24, -0.145);
    headGroup.add(tie);
  }
  if (charId === 'lewis' && hairStyle !== 'buzz' && hairStyle !== 'afro') {
    const silverMat = makeMat('#9ca3af', 0.72, 0.12);
    [-0.108, 0.108].forEach((tx) => {
      const temple = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), silverMat);
      temple.scale.set(0.42, 1.4, 1.25);
      temple.position.set(tx, 0.255, 0.01);
      headGroup.add(temple);
    });
  }
}

// Sculpted anatomical 3D survivor character model grounded at y = 0 (accurate per-character anatomy, gender, face & clothing)
export function createCharacterModel(
  charDef: CharacterDefinition,
  custom: CharacterCustomization,
  shared?: ModelSharedMaps
): ArticulatedHumanRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const outfit =
    charDef.outfitPresets[custom.outfitIndex % charDef.outfitPresets.length] ||
    charDef.outfitPresets[0];
  const hairStyle =
    HAIR_STYLES[custom.hairIndex % HAIR_STYLES.length]?.id || charDef.defaultHair;
  const accessory =
    ACCESSORIES[custom.accessoryIndex % ACCESSORIES.length]?.id ||
    charDef.defaultAccessory;
  const ap = charDef.appearanceProfile || {
    faceShape: 'oval' as const,
    facialHair: 'none' as const,
    signatureOutfitDetail: 'leader_jacket' as const,
  };

  const b = charDef.build;
  const isHeavyMuscular = b === 'heavy_muscular';
  const isMuscular = b === 'muscular' || isHeavyMuscular;
  const isOverweight = b === 'overweight' || b === 'mature_overweight' || b === 'heavy';
  const isLean = b === 'lean';
  const isFem = charDef.gender === 'female';
  const isYouthFem = b === 'youthful_female';

  const shoulderX = isHeavyMuscular
    ? 0.292
    : b === 'muscular'
      ? 0.268
      : isOverweight
        ? 0.248
        : b === 'athletic_female'
          ? 0.192
          : isYouthFem
            ? 0.165
            : isFem
              ? 0.18
              : isLean
                ? 0.212
                : 0.228;

  const hipX = isHeavyMuscular
    ? 0.122
    : isOverweight
      ? 0.136
      : b === 'muscular'
        ? 0.115
        : b === 'curvy_female'
          ? 0.112
          : isYouthFem
            ? 0.092
            : isFem
              ? 0.104
              : 0.108;

  const armScale = isHeavyMuscular
    ? 1.42
    : b === 'muscular'
      ? 1.28
      : isOverweight
        ? 1.2
        : b === 'athletic_female'
          ? 0.92
          : isYouthFem
            ? 0.78
            : isFem
              ? 0.84
              : isLean
                ? 0.91
                : 1.02;

  const legScale = isHeavyMuscular
    ? 1.28
    : b === 'muscular'
      ? 1.2
      : isOverweight
        ? 1.24
        : b === 'curvy_female'
          ? 0.98
          : isYouthFem
            ? 0.84
            : isFem
              ? 0.91
              : isLean
                ? 0.95
                : 1.03;

  const skinMat = makeSkinMat(charDef.skinColor, false, shared?.skinNormal);
  const torsoMat = makeClothMat(outfit.torso, shared?.fabricNormal, 0.84);
  const accentMat = makeClothMat(outfit.accent, shared?.fabricNormal, 0.62);
  const pantsMat = makeClothMat(outfit.pants, shared?.fabricNormal, 0.88);
  const bootMat = makeMat(outfit.boots, 0.42, 0.16);
  const soleMat = SHARED_SOLE_MAT;
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: charDef.hairColor,
    roughness: 0.72,
    metalness: 0.04,
    sheen: 0.48,
    sheenRoughness: 0.46,
    sheenColor: new THREE.Color(charDef.hairColor).lerp(new THREE.Color('#fff1e0'), 0.28),
  });
  const leatherMat = makeMat('#241c17', 0.52, 0.14);
  const metalMat = SHARED_STEEL_MAT;
  const whiteClothMat = makeClothMat('#e5e7eb', shared?.fabricNormal, 0.82);
  const neckScale = isHeavyMuscular ? 1.24 : isOverweight || b === 'muscular' ? 1.14 : isFem ? 0.84 : 1.0;
  const hGeos = getHumanSharedGeos(
    charDef.build,
    charDef.gender,
    ap.faceShape || 'oval',
    hipX,
    legScale,
    armScale,
    neckScale,
    isOverweight
  );

  const faceTex = getOrCreateFaceTexture({
    characterId: charDef.id,
    skinColor: charDef.skinColor,
    gender: charDef.gender,
    hairColor: charDef.hairColor,
    isZombie: false,
    facialHair: ap.facialHair,
    ageLines: ap.ageLines,
    faceShape: ap.faceShape,
  });
  const faceSubsurface = new THREE.Color(charDef.skinColor).lerp(new THREE.Color('#ee9172'), 0.48);
  const headFaceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughnessMap: getOrCreateFaceRoughnessTexture(),
    roughness: 1.0,
    metalness: 0.0,
    ior: 1.4,
    specularIntensity: 0.52,
    specularColor: new THREE.Color('#ffede0'),
    sheen: 0.42,
    sheenRoughness: 0.56,
    sheenColor: faceSubsurface,
    normalMap: shared?.skinNormal || null,
    normalScale: new THREE.Vector2(0.14, 0.14),
  });

  // Ground contact shadow
  let contactShadow: THREE.Mesh | undefined;
  if (shared?.contactShadow) {
    contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({
        map: shared.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.54,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02;
    root.add(contactShadow);
  }

  // --- SEAMLESS ANATOMICAL PELVIS + LEGS (no ball-joint knee spheres) ---
  const pelvisBridge = new THREE.Mesh(hGeos.pelvis, pantsMat);
  pelvisBridge.position.set(0, 0.875, isOverweight ? 0.01 : 0);
  pelvisBridge.castShadow = true;
  bodyGroup.add(pelvisBridge);

  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * (hipX * 0.94), 0.895, 0);

    const thigh = new THREE.Mesh(hGeos.thigh, pantsMat);
    thigh.castShadow = true;
    legPivot.add(thigh);

    // Tactical thigh holster strap on right leg (not on Lewis's business suit slacks)
    if (side === 1 && ap.signatureOutfitDetail !== 'business_suit') {
      const holsterStrap = new THREE.Mesh(
        new THREE.TorusGeometry(0.073 * legScale, 0.009, 6, 18),
        leatherMat
      );
      holsterStrap.rotation.x = Math.PI / 2;
      holsterStrap.position.y = -0.18;
      legPivot.add(holsterStrap);
    }

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.41, 0);
    legPivot.add(kneePivot);

    if (
      ap.signatureOutfitDetail === 'leader_jacket' ||
      ap.signatureOutfitDetail === 'defender_vest' ||
      ap.signatureOutfitDetail === 'marksman_coat'
    ) {
      const kneePad = new THREE.Mesh(
        new THREE.SphereGeometry(0.048 * legScale, 12, 8, 0, Math.PI, 0, Math.PI),
        leatherMat
      );
      kneePad.scale.set(0.95, 1.1, 0.55);
      kneePad.position.set(0, -0.01, 0.032 * legScale);
      kneePivot.add(kneePad);
    }

    const calf = new THREE.Mesh(
      hGeos.calf,
      charDef.id === 'maryjane' && custom.outfitIndex === 0 ? skinMat : pantsMat
    );
    calf.castShadow = true;
    kneePivot.add(calf);

    const boot = createContouredBoot(bootMat, soleMat, legScale);
    boot.position.set(0, -0.38, 0);
    kneePivot.add(boot);

    return { legPivot, kneePivot };
  };

  const leftL = buildLeg(-1);
  const rightL = buildLeg(1);
  bodyGroup.add(leftL.legPivot, rightL.legPivot);

  // --- SPINE / UPPER BODY GROUP ---
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.88, 0);
  bodyGroup.add(spineGroup);

  const torsoMesh = new THREE.Mesh(hGeos.torso, torsoMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spineGroup.add(torsoMesh);

  // Belt & metallic buckle contoured around character waist
  const beltRadius = isOverweight ? 0.228 : isMuscular ? 0.184 : isYouthFem ? 0.132 : isFem ? 0.145 : 0.17;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(beltRadius, 0.024, 8, 20), leatherMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.04, isOverweight ? 0.86 : 0.72, 1);
  belt.position.set(0, 0.075, isOverweight ? 0.015 : 0);
  spineGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10), metalMat);
  buckle.rotation.x = Math.PI / 2;
  buckle.position.set(0, 0.075, isOverweight ? 0.215 : isFem ? 0.118 : 0.138);
  spineGroup.add(buckle);

  // --- CHARACTER-SPECIFIC BESPOKE CLOTHING DETAILS (11 UNIQUE SILHOUETTES!) ---
  const frontChestZ = isOverweight ? 0.195 : isHeavyMuscular ? 0.198 : isMuscular ? 0.178 : isFem ? 0.132 : 0.148;

  if (ap.signatureOutfitDetail === 'business_suit') {
    // LEWIS: Former businessman — open suit lapels, crisp white dress shirt & loosened crimson silk tie!
    const shirtFront = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.045, 0.34, 8), whiteClothMat);
    shirtFront.scale.set(1.05, 1, 0.35);
    shirtFront.position.set(0, 0.44, frontChestZ - 0.01);
    spineGroup.add(shirtFront);

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.29, 0.016), accentMat);
    tie.position.set(0, 0.41, frontChestZ + 0.012);
    tie.rotation.z = 0.04; // Slightly loosened post-outbreak tie
    spineGroup.add(tie);

    [-0.072, 0.072].forEach((lx) => {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.26, 0.024), torsoMat);
      lapel.position.set(lx, 0.45, frontChestZ);
      lapel.rotation.z = lx < 0 ? 0.24 : -0.24;
      spineGroup.add(lapel);
    });
  } else if (ap.signatureOutfitDetail === 'defender_vest') {
    // PATRICE: Heavy tactical armored plate carrier with thick chest pouches
    const vestMat = makeClothMat('#202622', shared?.fabricNormal, 0.78);
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.07), vestMat);
    chestPlate.position.set(0, 0.41, frontChestZ - 0.005);
    chestPlate.castShadow = true;
    spineGroup.add(chestPlate);
    for (let p = -1; p <= 1; p++) {
      const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.1, 0.045), accentMat);
      magPouch.position.set(p * 0.088, 0.31, frontChestZ + 0.036);
      spineGroup.add(magPouch);
    }
  } else if (ap.signatureOutfitDetail === 'leader_jacket') {
    // SWISHA: Command jacket reinforced shoulder pads + tactical radio clipped on left chest
    [-shoulderX * 0.72, shoulderX * 0.72].forEach((sx) => {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.14), accentMat);
      pad.position.set(sx, 0.6, 0);
      pad.rotation.z = sx < 0 ? 0.22 : -0.22;
      spineGroup.add(pad);
    });
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.082, 0.028), makeMat('#111827', 0.4, 0.6));
    radio.position.set(-0.11, 0.49, frontChestZ + 0.01);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 6), metalMat);
    ant.position.set(-0.125, 0.56, frontChestZ + 0.01);
    spineGroup.add(radio, ant);
  } else if (ap.signatureOutfitDetail === 'runner_track') {
    // VICTOR: Sleek diagonal athletic stripes across courier windbreaker
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.016), accentMat);
    stripe.position.set(0, 0.45, frontChestZ + 0.005);
    stripe.rotation.z = -0.18;
    spineGroup.add(stripe);
  } else if (ap.signatureOutfitDetail === 'strategist_parka') {
    // VINCENT: Lab-tech parka high collar + glowing teal telemetry chest badge
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.034, 0.014),
      makeMat('#14b8a6', 0.3, 0.5, '#14b8a6', 0.6)
    );
    badge.position.set(0.09, 0.47, frontChestZ + 0.005);
    spineGroup.add(badge);
  } else if (ap.signatureOutfitDetail === 'street_hoodie') {
    // SHIESTY: Folded hoodie cowl + subtle street metallic chain + iconic white crown emblem on back
    const hoodCowl = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.042, 8, 18), torsoMat);
    hoodCowl.rotation.x = Math.PI / 2 + 0.32;
    hoodCowl.position.set(0, 0.61, -0.045);
    spineGroup.add(hoodCowl);

    const chain = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.008, 6, 18),
      makeMat('#d4af37', 0.25, 0.92)
    );
    chain.rotation.x = Math.PI / 2 + 0.48;
    chain.position.set(0, 0.555, 0.055);
    spineGroup.add(chain);
  } else if (ap.signatureOutfitDetail === 'flannel_casual') {
    // MK: Open unbuttoned flannel overshirt revealing light tee underneath
    const underTee = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.11, 0.44, 10), accentMat);
    underTee.scale.set(0.95, 1, 0.38);
    underTee.position.set(0, 0.32, frontChestZ + 0.006);
    spineGroup.add(underTee);
  } else if (ap.signatureOutfitDetail === 'trench_collar' || ap.signatureOutfitDetail === 'marksman_coat') {
    // ABIGAIL / PRANY X: Dramatic tailored coat flaps & upturned collar
    const coatSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(hipRForCoat(b), hipRForCoat(b) * 1.18, 0.28, 14, 1, true, Math.PI * 0.22, Math.PI * 1.56),
      torsoMat
    );
    coatSkirt.scale.set(1, 1, 0.72);
    coatSkirt.position.set(0, -0.06, -0.01);
    spineGroup.add(coatSkirt);
  } else if (ap.signatureOutfitDetail === 'medic_hoodie') {
    // SAMANTHA: Youthful medic hoodie with crisp crimson medical cross badge on chest
    const patchBg = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.064, 0.012), whiteClothMat);
    patchBg.position.set(-0.075, 0.46, frontChestZ + 0.008);
    const crossMat = makeMat('#dc2626', 0.5, 0.05);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.044, 0.015), crossMat);
    crossV.position.set(-0.075, 0.46, frontChestZ + 0.01);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.014, 0.015), crossMat);
    crossH.position.set(-0.075, 0.46, frontChestZ + 0.01);
    spineGroup.add(patchBg, crossV, crossH);
  }

  // Jacket collar / rolled neckline
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(isFem ? 0.082 : 0.098, ap.signatureOutfitDetail === 'trench_collar' ? 0.036 : 0.026, 8, 18),
    accentMat
  );
  collar.rotation.x = Math.PI / 2 + 0.14;
  collar.position.set(0, 0.61, -0.01);
  spineGroup.add(collar);

  // Cross-chest strap (omitted on Lewis's suit & MK's flannel for outfit authenticity)
  if (
    ap.signatureOutfitDetail !== 'business_suit' &&
    ap.signatureOutfitDetail !== 'flannel_casual'
  ) {
    const harnessCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-shoulderX * 0.62, 0.58, 0.06),
      new THREE.Vector3(-0.02, 0.34, frontChestZ + 0.018),
      new THREE.Vector3(hipX * 1.2, 0.09, 0.08),
    ]);
    const harness = new THREE.Mesh(new THREE.TubeGeometry(harnessCurve, 10, 0.014, 6, false), leatherMat);
    spineGroup.add(harness);
  }

  // Sculpted survival backpack (customized scale & color per survivor)
  const packColor =
    charDef.id === 'swisha'
      ? '#4a4736'
      : charDef.id === 'samantha'
        ? '#115e59'
        : charDef.id === 'lewis'
          ? '#2c2520'
          : '#262b31';
  const backpack = createTacticalBackpack(packColor, accentMat, shared?.fabricNormal);
  backpack.position.set(0, 0.35, -(isOverweight ? 0.235 : isHeavyMuscular ? 0.22 : isFem ? 0.155 : 0.185));
  backpack.scale.setScalar(isYouthFem ? 0.76 : isFem ? 0.84 : isMuscular ? 1.08 : 0.96);
  spineGroup.add(backpack);

  // Shiesty's iconic white crown emblem on back of hoodie
  if (charDef.id === 'shiesty') {
    const crownMat = makeMat('#e2e8f0', 0.55, 0.1);
    const crownZ = -0.28;
    const cBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.13, 4, 8), crownMat);
    cBar.rotation.z = Math.PI / 2;
    cBar.position.set(0, 0.32, crownZ);
    const spL = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.075, 5), crownMat);
    spL.position.set(-0.055, 0.37, crownZ);
    const spM = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.095, 5), crownMat);
    spM.position.set(0, 0.38, crownZ);
    const spR = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.075, 5), crownMat);
    spR.position.set(0.055, 0.37, crownZ);
    spineGroup.add(cBar, spL, spM, spR);
  }

  // --- SEAMLESS ANATOMICAL ARMS & 5-FINGER HANDS (no ball-joint shoulder/elbow spheres) ---
  const isSleeveless =
    (charDef.id === 'patrice' || charDef.id === 'abigail') && custom.outfitIndex === 0;
  const fullSleeves =
    ap.signatureOutfitDetail === 'business_suit' ||
    ap.signatureOutfitDetail === 'medic_hoodie' ||
    ap.signatureOutfitDetail === 'street_hoodie' ||
    ap.signatureOutfitDetail === 'strategist_parka';

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * (shoulderX - 0.014), 0.558, 0);

    const upperMat = isSleeveless ? skinMat : torsoMat;
    const bicep = new THREE.Mesh(hGeos.bicep, upperMat);
    bicep.castShadow = true;
    armPivot.add(bicep);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.29, 0);
    armPivot.add(elbowPivot);

    const forearm = new THREE.Mesh(hGeos.forearm, fullSleeves ? torsoMat : skinMat);
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const useBareHand = ap.signatureOutfitDetail === 'business_suit' || isYouthFem;
    const hand = createSculptedHandGroup(
      armScale,
      side,
      useBareHand ? skinMat : leatherMat
    );
    elbowPivot.add(hand);

    return { armPivot, elbowPivot };
  };

  const leftA = buildArm(-1);
  const rightA = buildArm(1);
  spineGroup.add(leftA.armPivot, rightA.armPivot);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.28, 0.05);
  weaponMount.rotation.set(Math.PI * 0.44, 0, 0);
  rightA.elbowPivot.add(weaponMount);
  const initialWeaponRig = createDetailedWeaponModel(charDef.signatureWeapon || 'assault', 'matte_black', 1);
  weaponMount.add(initialWeaponRig.root);

  // --- ANATOMICAL NECK, SCULPTED HEAD, INTEGRATED NOSE/BROW/EYES, EARS & HAIR ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.632, 0.01);
  spineGroup.add(headGroup);

  const neck = new THREE.Mesh(hGeos.neck, skinMat);
  neck.position.y = 0.115;
  headGroup.add(neck);

  const headMesh = new THREE.Mesh(hGeos.head, headFaceMat);
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.position.set(0, 0.205, 0.008);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Articulated 3D lip-sync mouth (hidden while resting so natural painted/sculpted lips render cleanly)
  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), SHARED_MOUTH_MAT);
  mouthCavity.scale.set(1.2, 0.08, 0.4);
  mouthCavity.position.set(0, 0.144, 0.116);
  mouthCavity.visible = false;
  headGroup.add(mouthCavity);

  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0048, 0.02, 4, 8), skinMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, 0.136, 0.121);
  lowerLip.visible = false;
  headGroup.add(lowerLip);

  // Sculpted human ear pinnae (curved outer helix + soft lobe nestled naturally against skull sides)
  [-1, 1].forEach((side) => {
    const earGroup = new THREE.Group();
    const earShell = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), skinMat);
    earShell.scale.set(0.3, 1.2, 0.72);
    const earHelix = new THREE.Mesh(
      new THREE.TorusGeometry(0.013, 0.0038, 6, 12, Math.PI * 1.35),
      skinMat
    );
    earHelix.rotation.y = Math.PI / 2;
    earHelix.rotation.z = -0.35;
    earHelix.position.set(side * 0.003, 0.003, -0.002);
    earGroup.add(earShell, earHelix);
    earGroup.position.set(side * 0.103, 0.201, -0.008);
    earGroup.rotation.y = side * 0.28;
    earGroup.rotation.z = side * -0.08;
    headGroup.add(earGroup);
  });

  addSculptedHair(headGroup, hairStyle, hairMat, charDef.id);

  // Intelligent precision glasses for Vincent (built into identity when not wearing shades/visor)
  if (ap.glasses && accessory !== 'sunglasses' && accessory !== 'visor') {
    const wireMat = makeMat('#94a3b8', 0.24, 0.86);
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.26,
    });
    [-0.036, 0.036].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0028, 6, 16), wireMat);
      rim.position.set(gx, 0.214, 0.125);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), lensMat);
      lens.position.set(gx, 0.214, 0.125);
      headGroup.add(rim, lens);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0035, 0.004), wireMat);
    bridge.position.set(0, 0.216, 0.127);
    headGroup.add(bridge);
  }

  // Accessories
  if (accessory === 'sunglasses' || accessory === 'visor') {
    const lensMat =
      accessory === 'visor'
        ? makeMat('#0ea5e9', 0.1, 0.78, '#0284c7', 0.6)
        : makeMat('#090b0f', 0.08, 0.88);
    const frameCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.105, 0.215, 0.02),
      new THREE.Vector3(-0.085, 0.215, 0.115),
      new THREE.Vector3(0, 0.218, 0.132),
      new THREE.Vector3(0.085, 0.215, 0.115),
      new THREE.Vector3(0.105, 0.215, 0.02),
    ]);
    const frame = new THREE.Mesh(new THREE.TubeGeometry(frameCurve, 14, 0.016, 8, false), lensMat);
    headGroup.add(frame);
  } else if (accessory === 'headband') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.015, 8, 22), accentMat);
    band.rotation.x = Math.PI / 2 - 0.12;
    band.scale.set(0.95, 1.08, 1);
    band.position.set(0, 0.265, 0.005);
    headGroup.add(band);
  } else if (accessory === 'cap') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.136, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      accentMat
    );
    dome.scale.set(0.96, 1.02, 1.06);
    dome.position.set(0, 0.235, -0.005);
    headGroup.add(dome);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.125, 0.012, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      accentMat
    );
    brim.position.set(0, 0.245, 0.095);
    brim.rotation.x = 0.08;
    headGroup.add(brim);
  } else if (accessory === 'scarf') {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.032, 10, 20), accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.055, 0.005);
    headGroup.add(scarf);
  }

  const statusHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.44, 24),
    new THREE.MeshBasicMaterial({
      color: '#22c55e',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  statusHalo.rotation.x = -Math.PI / 2;
  statusHalo.position.y = 0.035;
  root.add(statusHalo);

  bodyGroup.scale.setScalar(charDef.heightScale);

  return {
    root,
    bodyGroup,
    spineGroup,
    headGroup,
    leftArm: leftA.armPivot,
    rightArm: rightA.armPivot,
    leftElbow: leftA.elbowPivot,
    rightElbow: rightA.elbowPivot,
    leftLeg: leftL.legPivot,
    rightLeg: rightL.legPivot,
    leftKnee: leftL.kneePivot,
    rightKnee: rightL.kneePivot,
    weaponMount,
    weaponRig: initialWeaponRig,
    statusHalo,
    mouthCavity,
    lowerLip,
    contactShadow,
    baseHeightScale: charDef.heightScale,
  };
}

/**
 * Computes the exact seated ergonomic scale for a character in a specific vehicle seat,
 * guaranteeing that even the tallest character builds and tallest hairstyles (e.g. afro/spiky)
 * remain strictly below the vehicle's interior ceiling while preserving natural proportions.
 */
export function computeSeatedScaleForSeat(
  baseHeightScale: number,
  seat: VehicleSeatSpec
): number {
  if (seat.role === 'bed_gunner') {
    return THREE.MathUtils.clamp(baseHeightScale * 0.92, 0.82, 0.98);
  }
  // Subtle natural height variation across characters (~±4%) centered on seat.seatScale
  const relativeHeight = THREE.MathUtils.clamp(baseHeightScale / 1.0, 0.91, 1.11);
  const desiredScale = seat.seatScale * (0.94 + (relativeHeight - 0.91) * 0.45);
  if (seat.role === 'bed_passenger') {
    return THREE.MathUtils.clamp(desiredScale, 0.78, 0.92);
  }
  // Strict roof-clearance invariant:
  // In bodyGroup local space, hip pivot = 0.88 and tallest hair top (afro) = 1.994 => 1.114 above hip.
  const availHeadroom = Math.max(0.55, seat.ceilingY - seat.hipPos.y - 0.05);
  const cosRecline = Math.cos(seat.recline);
  const maxSafeScale = availHeadroom / (1.114 * cosRecline);
  return THREE.MathUtils.clamp(Math.min(desiredScale, maxSafeScale), 0.62, 0.94);
}

/**
 * Positions, scales, and animates any ArticulatedHumanRig cleanly inside a vehicle seat
 * (attached directly to vehicle.rig.chassisGroup so suspension pitch/roll stay locked).
 */
export function applyVehicleSeatPose(
  rig: ArticulatedHumanRig,
  seat: VehicleSeatSpec,
  steeringAngle: number,
  timeSec: number,
  turretLocalYaw = 0
): void {
  const effectiveScale = computeSeatedScaleForSeat(rig.baseHeightScale, seat);
  const breathe = Math.sin(timeSec * 2.4) * 0.006;

  if (rig.contactShadow) rig.contactShadow.visible = false;

  if (seat.role === 'bed_gunner') {
    // Open truck-bed gunner standing crouched behind the .50-cal MG spade grips
    rig.root.position.set(seat.hipPos.x, seat.floorY, seat.hipPos.z);
    rig.root.rotation.set(0, turretLocalYaw, 0);
    rig.bodyGroup.scale.setScalar(effectiveScale);
    rig.bodyGroup.position.set(0, -0.08 + breathe, 0);
    rig.weaponMount.visible = false;

    rig.leftLeg.rotation.set(-0.26, 0, -0.07);
    rig.rightLeg.rotation.set(0.18, 0, 0.07);
    rig.leftKnee.rotation.set(0.38, 0, 0);
    rig.rightKnee.rotation.set(0.32, 0, 0);
    rig.spineGroup.rotation.set(0.16, 0, 0);
    rig.headGroup.rotation.set(-0.1, 0, 0);
    rig.leftArm.rotation.set(-1.12, 0, 0.14);
    rig.rightArm.rotation.set(-1.12, 0, -0.14);
    rig.leftElbow.rotation.set(-0.56, 0, 0);
    rig.rightElbow.rotation.set(-0.56, 0, 0);
    return;
  }

  // Seated hip placement: align hip pivot (0.88 * effectiveScale) cleanly onto seat.hipPos!
  rig.root.position.set(seat.hipPos.x, seat.hipPos.y, seat.hipPos.z);
  rig.root.rotation.set(0, seat.yaw, 0);
  rig.bodyGroup.scale.setScalar(effectiveScale);
  rig.bodyGroup.position.set(0, -0.88 * effectiveScale + breathe, 0);
  rig.weaponMount.visible = false;

  // Adaptive analytical knee bend from exact vertical legroom between seat hip and floorpan so
  // boots ALWAYS rest naturally inside the footwell and never protrude beneath the car floor!
  const legroom = Math.max(0.18, seat.hipPos.y - seat.floorY);
  const isLowCockpit = legroom < 0.34;
  const hipBend = isLowCockpit ? -1.52 : -1.46;
  const maxBootDrop = Math.max(0.15, legroom - 0.02);
  const cosCalf = THREE.MathUtils.clamp(
    (maxBootDrop / Math.max(0.5, effectiveScale) - 0.41 * Math.cos(hipBend)) / 0.48,
    0.25,
    0.96
  );
  const calfWorldPitch = -Math.acos(cosCalf);
  const kneeBend = THREE.MathUtils.clamp(calfWorldPitch - hipBend, 0.35, 1.42);

  rig.leftLeg.rotation.set(hipBend, 0, -0.05);
  rig.rightLeg.rotation.set(hipBend, 0, 0.05);
  rig.leftKnee.rotation.set(kneeBend, 0, 0);
  rig.rightKnee.rotation.set(kneeBend, 0, 0);

  // Natural backrest recline + counter-pitched head looking cleanly forward through the windshield
  const bodyRollReact = THREE.MathUtils.clamp(-steeringAngle * 0.045, -0.06, 0.06);
  rig.spineGroup.rotation.set(seat.recline, 0, bodyRollReact);
  rig.headGroup.rotation.set(
    -seat.recline * 0.72,
    seat.role === 'driver' ? -steeringAngle * 0.22 : -steeringAngle * 0.12,
    -bodyRollReact * 0.5
  );

  if (seat.role === 'driver') {
    // Both arms reaching naturally forward to grip the steering wheel rim & turning with steeringAngle
    const steerArmDelta = THREE.MathUtils.clamp(steeringAngle, -1, 1) * 0.16;
    rig.leftArm.rotation.set(-0.98 - steerArmDelta, 0, 0.14);
    rig.rightArm.rotation.set(-0.98 + steerArmDelta, 0, -0.14);
    rig.leftElbow.rotation.set(-0.62, 0, 0);
    rig.rightElbow.rotation.set(-0.62, 0, 0);
  } else if (seat.role === 'bed_passenger') {
    // Open truck-bed passenger holding securely onto knees / bed rail
    rig.leftArm.rotation.set(-0.62, 0, 0.16);
    rig.rightArm.rotation.set(-0.62, 0, -0.16);
    rig.leftElbow.rotation.set(-0.88, 0, 0);
    rig.rightElbow.rotation.set(-0.88, 0, 0);
  } else {
    // Enclosed cabin passenger: relaxed seated posture with forearms resting naturally on lap
    rig.leftArm.rotation.set(-0.56, 0, 0.12);
    rig.rightArm.rotation.set(-0.58, 0, -0.12);
    rig.leftElbow.rotation.set(-0.96, 0, 0);
    rig.rightElbow.rotation.set(-0.92, 0, 0);
  }
}

/**
 * Restores a character rig cleanly back to standing world-space scale and neutral joints on vehicle exit.
 */
export function resetStandingCharacterRig(rig: ArticulatedHumanRig): void {
  rig.bodyGroup.scale.setScalar(rig.baseHeightScale);
  rig.bodyGroup.position.set(0, 0, 0);
  rig.root.rotation.x = 0;
  rig.root.rotation.z = 0;
  rig.weaponMount.visible = true;
  if (rig.contactShadow) rig.contactShadow.visible = true;
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.rightLeg.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  rig.spineGroup.rotation.set(0, 0, 0);
  rig.headGroup.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0, 0, 0);
  rig.rightArm.rotation.set(0, 0, 0);
  rig.leftElbow.rotation.set(0, 0, 0);
  rig.rightElbow.rotation.set(0, 0, 0);
}

function hipRForCoat(build: CharacterDefinition['build']): number {
  return build === 'athletic_female' ? 0.18 : 0.175;
}

// =========================================================================
// PERFORMANCE-CACHED SHARED GEOMETRIES FOR LARGE ZOMBIE HORDES (80+ ACTIVE)
// =========================================================================
interface ZombieSharedGeoSet {
  head: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  calf: THREE.BufferGeometry;
  bicep: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
}

const zombieGeoCache = new Map<string, ZombieSharedGeoSet>();

function getZombieSharedGeos(
  torsoBuild:
    | 'zombie_gaunt'
    | 'zombie_brute'
    | 'zombie_special'
    | 'zombie_bloater'
    | 'zombie_boss'
    | 'athletic',
  limbScale: number,
  hipX: number
): ZombieSharedGeoSet {
  const key = `v2_${torsoBuild}_${limbScale.toFixed(2)}_${hipX.toFixed(3)}`;
  const cached = zombieGeoCache.get(key);
  if (cached) return cached;

  const set: ZombieSharedGeoSet = {
    head: createSculptedHeadGeometry(
      true,
      torsoBuild === 'zombie_boss' || torsoBuild === 'zombie_brute' || torsoBuild === 'zombie_bloater'
        ? 'broad'
        : 'angular'
    ),
    neck: createAnatomicalLimbGeometry(0.05 * limbScale, 0.054 * limbScale, 0.064 * limbScale, 0.11, 'neck', 10),
    torso: createAnatomicalTorsoGeometry(torsoBuild, 'male'),
    pelvis: createAnatomicalPelvisGeometry(hipX, false, torsoBuild === 'zombie_bloater'),
    thigh: createAnatomicalLimbGeometry(0.082 * limbScale, 0.068 * limbScale, 0.052 * limbScale, 0.4, 'thigh', 12),
    calf: createAnatomicalLimbGeometry(0.052 * limbScale, 0.056 * limbScale, 0.04 * limbScale, 0.37, 'calf', 12),
    bicep: createAnatomicalLimbGeometry(0.054 * limbScale, 0.05 * limbScale, 0.04 * limbScale, 0.28, 'bicep', 10),
    forearm: createAnatomicalLimbGeometry(0.042 * limbScale, 0.039 * limbScale, 0.028 * limbScale, 0.27, 'forearm', 10),
  };
  zombieGeoCache.set(key, set);
  return set;
}

// Pooled lightweight materials for zombies so 40+ horde zombies never spawn duplicate heavy Physical shaders
interface ZombieMaterialPack {
  skin: THREE.MeshStandardMaterial;
  headFace: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  armour: THREE.MeshStandardMaterial;
  rag: THREE.MeshStandardMaterial;
  grime: THREE.MeshStandardMaterial;
  eyeGlow: THREE.MeshStandardMaterial;
  mattedHair: THREE.MeshStandardMaterial;
}
const zombieMatPackCache = new Map<string, ZombieMaterialPack>();
const SHARED_ZOMBIE_BOOT_MAT = new THREE.MeshStandardMaterial({ color: '#1a1816', roughness: 0.86, metalness: 0.06 });
const SHARED_ZOMBIE_RAG_MAT = new THREE.MeshStandardMaterial({ color: '#262422', roughness: 0.96, metalness: 0.02 });
const SHARED_ZOMBIE_GRIME_MAT = new THREE.MeshStandardMaterial({ color: '#3a1b1b', roughness: 0.92, metalness: 0.04 });
const SHARED_ZOMBIE_HAIR_MAT = new THREE.MeshStandardMaterial({ color: '#1f1d1a', roughness: 0.94, metalness: 0.02 });

function getPooledZombieMaterials(
  archetype: ZombieArchetype,
  skinColor: string,
  clothColor: string,
  pantsColor: string,
  eyeColor: string,
  shared?: ModelSharedMaps
): ZombieMaterialPack {
  const key = `${archetype}_${clothColor}_${pantsColor}`;
  const cached = zombieMatPackCache.get(key);
  if (cached) return cached;

  const zFaceTex = getOrCreateFaceTexture({
    skinColor,
    gender: 'male',
    hairColor: '#23201e',
    isZombie: true,
    eyeColor,
    zombieTier: archetype,
  });

  const pack: ZombieMaterialPack = {
    skin: makeSkinMat(skinColor, true, shared?.skinNormal) as THREE.MeshStandardMaterial,
    headFace: new THREE.MeshStandardMaterial({
      map: zFaceTex,
      roughness: 0.84,
      metalness: 0.02,
      normalMap: shared?.skinNormal || null,
      normalScale: new THREE.Vector2(0.22, 0.22),
    }),
    cloth: new THREE.MeshStandardMaterial({
      color: clothColor,
      roughness: 0.92,
      metalness: 0.03,
      normalMap: shared?.fabricNormal || null,
      normalScale: new THREE.Vector2(0.35, 0.35),
    }),
    pants: new THREE.MeshStandardMaterial({
      color: pantsColor,
      roughness: 0.92,
      metalness: 0.03,
    }),
    boot: SHARED_ZOMBIE_BOOT_MAT,
    armour: makeMat(archetype === 'boss' ? '#20242c' : '#2b3542', 0.4, 0.72),
    rag: SHARED_ZOMBIE_RAG_MAT,
    grime: SHARED_ZOMBIE_GRIME_MAT,
    eyeGlow: makeMat(eyeColor, 0.18, 0.1, eyeColor, archetype === 'boss' ? 1.8 : 1.25),
    mattedHair: SHARED_ZOMBIE_HAIR_MAT,
  };
  zombieMatPackCache.set(key, pack);
  return pack;
}

const ZOMBIE_CIVILIAN_OUTFITS = [
  { cloth: '#3b413d', pants: '#272a2f' },
  { cloth: '#4a3a34', pants: '#252830' },
  { cloth: '#313c47', pants: '#1f2329' },
  { cloth: '#4c4938', pants: '#2c2925' },
  { cloth: '#453139', pants: '#23262c' },
];

// Realistic Frightening Articulated Zombie Models (Normal, Fast, Large Brute, Armoured SWAT, Heavy Special Infected, Towering Boss)
export function createZombieModel(
  archetype: ZombieArchetype,
  shared?: ModelSharedMaps
): ArticulatedHumanRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const civVariant = ZOMBIE_CIVILIAN_OUTFITS[Math.floor(Math.random() * ZOMBIE_CIVILIAN_OUTFITS.length)];

  const cfg: Record<
    ZombieArchetype,
    {
      scale: number;
      skin: string;
      cloth: string;
      pants: string;
      eye: string;
      build:
        | 'zombie_gaunt'
        | 'zombie_brute'
        | 'zombie_special'
        | 'zombie_bloater'
        | 'zombie_boss'
        | 'athletic';
      armour: boolean;
      glow: boolean;
      hunch: number;
      rebarSpikes?: boolean;
    }
  > = {
    normal: {
      scale: 0.98 + Math.random() * 0.1,
      skin: '#687161',
      cloth: civVariant.cloth,
      pants: civVariant.pants,
      eye: '#e0a928',
      build: 'zombie_gaunt',
      armour: false,
      glow: false,
      hunch: 0.22,
    },
    fast: {
      scale: 0.96 + Math.random() * 0.07,
      skin: '#5a6559',
      cloth: '#522926',
      pants: '#222429',
      eye: '#f97316',
      build: 'zombie_gaunt',
      armour: false,
      glow: false,
      hunch: 0.4,
    },
    strong: {
      // Large, powerful brute zombie
      scale: 1.32,
      skin: '#515e4d',
      cloth: '#2c322b',
      pants: '#1c2024',
      eye: '#ef4444',
      build: 'zombie_brute',
      armour: false,
      glow: false,
      hunch: 0.26,
    },
    armoured: {
      // Heavy SWAT / Riot Infected
      scale: 1.18,
      skin: '#505b52',
      cloth: '#1d2734',
      pants: '#151b24',
      eye: '#f59e0b',
      build: 'athletic',
      armour: true,
      glow: false,
      hunch: 0.17,
    },
    special: {
      // Heavily built mutagenic special infected
      scale: 1.24,
      skin: '#3d5156',
      cloth: '#253139',
      pants: '#141922',
      eye: '#14b8a6',
      build: 'zombie_special',
      armour: false,
      glow: true,
      hunch: 0.31,
    },
    bloater: {
      // Bigger, fatter, grotesque heavy infected with swollen torso & toxic pustules
      scale: 1.36,
      skin: '#5a6852',
      cloth: '#333a2c',
      pants: '#1f231e',
      eye: '#eab308',
      build: 'zombie_bloater',
      armour: false,
      glow: true,
      hunch: 0.34,
    },
    boss: {
      // Rare, towering, extremely dangerous Apex Boss Zombie
      scale: 1.82,
      skin: '#434f3f',
      cloth: '#16161a',
      pants: '#111216',
      eye: '#dc2626',
      build: 'zombie_boss',
      armour: true,
      glow: true,
      hunch: 0.28,
      rebarSpikes: true,
    },
  };

  const c = cfg[archetype];
  const isBrute =
    c.build === 'zombie_brute' ||
    c.build === 'zombie_boss' ||
    c.build === 'zombie_special' ||
    c.build === 'zombie_bloater';
  const limbScale =
    c.build === 'zombie_boss'
      ? 1.38
      : c.build === 'zombie_bloater'
        ? 1.34
        : c.build === 'zombie_brute'
          ? 1.28
          : c.build === 'zombie_special'
            ? 1.2
            : c.build === 'athletic'
              ? 1.08
              : 0.88;
  const shoulderX =
    c.build === 'zombie_boss'
      ? 0.32
      : c.build === 'zombie_bloater'
        ? 0.285
        : c.build === 'zombie_brute'
          ? 0.29
          : c.build === 'zombie_special'
            ? 0.26
            : c.build === 'athletic'
              ? 0.228
              : 0.195;
  const hipX = c.build === 'zombie_bloater' ? 0.165 : isBrute ? 0.13 : 0.1;

  const geos = getZombieSharedGeos(c.build, limbScale, hipX);

  const zMats = getPooledZombieMaterials(archetype, c.skin, c.cloth, c.pants, c.eye, shared);
  const skinMat = zMats.skin;
  const clothMat = zMats.cloth;
  const pantsMat = zMats.pants;
  const bootMat = zMats.boot;
  const armourMat = zMats.armour;
  const headFaceMat = zMats.headFace;

  if (shared?.contactShadow) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22 * c.scale, 1.22 * c.scale),
      new THREE.MeshBasicMaterial({
        map: shared.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    root.add(shadow);
  }

  // Seamless anatomical pelvis & articulated zombie legs
  const pelvisBridge = new THREE.Mesh(geos.pelvis, pantsMat);
  pelvisBridge.position.set(0, 0.855, 0);
  bodyGroup.add(pelvisBridge);

  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * (hipX * 0.94), 0.875, 0);

    const thigh = new THREE.Mesh(geos.thigh, pantsMat);
    thigh.castShadow = true;
    legPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.4, 0);
    legPivot.add(kneePivot);

    const calfMat = side === -1 && !c.armour ? skinMat : pantsMat;
    const calf = new THREE.Mesh(geos.calf, calfMat);
    calf.castShadow = true;
    kneePivot.add(calf);

    const boot = createContouredBoot(bootMat, bootMat, limbScale * 0.96);
    boot.position.set(0, -0.37, 0);
    kneePivot.add(boot);

    return { legPivot, kneePivot };
  };

  const leftL = buildLeg(-1);
  const rightL = buildLeg(1);
  bodyGroup.add(leftL.legPivot, rightL.legPivot);

  // Hunched anatomical spine & torso
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.86, 0);
  spineGroup.rotation.x = c.hunch;
  bodyGroup.add(spineGroup);

  const torso = new THREE.Mesh(geos.torso, clothMat);
  torso.castShadow = true;
  spineGroup.add(torso);

  // Tattered hanging fabric strips & weathered clothing wear (pooled materials)
  const ragMat = zMats.rag;
  for (let r = -1; r <= 1; r++) {
    const rag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.012), ragMat);
    rag.position.set(r * 0.095, 0.04, isBrute ? 0.15 : 0.105);
    rag.rotation.z = r * 0.18;
    rag.rotation.x = -0.15;
    spineGroup.add(rag);
  }

  // Weathered dark stain patches (kept non-graphic)
  const grimeMat = zMats.grime;
  const chestStain = new THREE.Mesh(new THREE.SphereGeometry(0.095 * limbScale, 8, 6), grimeMat);
  chestStain.scale.set(1.1, 1.3, 0.3);
  chestStain.position.set(0.02, 0.42, isBrute ? 0.185 : 0.115);
  spineGroup.add(chestStain);

  // Riot/tactical armour plates for Armoured SWAT & Towering Boss zombies
  if (c.armour) {
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isBrute ? 0.31 : 0.225,
        isBrute ? 0.24 : 0.185,
        0.4,
        12
      ),
      armourMat
    );
    vest.scale.set(1.04, 1, 0.78);
    vest.position.set(0, 0.39, 0.01);
    vest.castShadow = true;
    spineGroup.add(vest);

    [-shoulderX, shoulderX].forEach((sx) => {
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.102 * limbScale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
        armourMat
      );
      pauldron.position.set(sx, 0.56, 0);
      spineGroup.add(pauldron);
    });
  }

  // Jagged industrial scrap rebar shoulder struts for rare Boss Zombie silhouette
  if (c.rebarSpikes) {
    const steelMat = makeMat('#525b66', 0.42, 0.85);
    [-1, 1].forEach((side) => {
      const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.028, 0.36, 6), steelMat);
      spike.position.set(side * (shoulderX + 0.04), 0.68, -0.02);
      spike.rotation.z = -side * 0.42;
      spineGroup.add(spike);
    });
  }

  // Mutagenic bioluminescent growths on Special Infected, Bloater & Boss
  if (c.glow) {
    const glowMat = makeMat(c.eye, 0.22, 0.15, c.eye, archetype === 'boss' ? 1.85 : 1.45);
    const spots: [number, number, number, number][] =
      archetype === 'bloater'
        ? [
            [0.04, 0.22, 0.32, 0.068],
            [-0.14, 0.3, 0.24, 0.056],
            [0.16, 0.35, 0.21, 0.052],
            [-0.08, 0.44, 0.25, 0.048],
            [0.07, 0.42, -0.22, 0.058],
          ]
        : [
            [0, 0.44, isBrute ? 0.22 : 0.155, 0.055],
            [-0.1, 0.37, isBrute ? 0.19 : 0.13, 0.038],
            [0.11, 0.51, isBrute ? 0.18 : 0.125, 0.036],
            [0.04, 0.48, isBrute ? -0.19 : -0.14, 0.052],
          ];
    for (const [gx, gy, gz, gr] of spots) {
      const node = new THREE.Mesh(new THREE.SphereGeometry(gr * limbScale, 8, 6), glowMat);
      node.position.set(gx, gy, gz);
      spineGroup.add(node);
    }
  }

  // Seamless outstretched zombie arms + 5-finger hands
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * (shoulderX - 0.012), 0.54, 0.02);

    const upperMat = side === 1 && !c.armour ? skinMat : clothMat;
    const bicep = new THREE.Mesh(geos.bicep, upperMat);
    bicep.castShadow = true;
    armPivot.add(bicep);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.28, 0);
    elbowPivot.rotation.x = archetype === 'fast' ? -0.68 : -0.45;
    armPivot.add(elbowPivot);

    const forearm = new THREE.Mesh(geos.forearm, skinMat);
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const hand = createSculptedHandGroup(limbScale, side, skinMat);
    hand.position.set(0, -0.265, 0.006);
    elbowPivot.add(hand);

    armPivot.rotation.x = archetype === 'fast' ? -1.24 : -1.02;
    return { armPivot, elbowPivot };
  };

  const leftA = buildArm(-1);
  const rightA = buildArm(1);
  spineGroup.add(leftA.armPivot, rightA.armPivot);

  // Sculpted decaying head with painted frightening undead face
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.61, 0.03);
  headGroup.rotation.x = -c.hunch * 0.65;
  spineGroup.add(headGroup);

  const neck = new THREE.Mesh(geos.neck, skinMat);
  neck.position.y = 0.1;
  headGroup.add(neck);

  const headMesh = new THREE.Mesh(geos.head, headFaceMat);
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.position.set(0, 0.195, 0.01);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Snarling open undead jaw & jagged teeth for heavy/terrifying zombies (Bloater, Boss, Strong, Special)
  if (archetype === 'bloater' || archetype === 'boss' || archetype === 'strong' || archetype === 'special') {
    const jawCavity = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 8, 6),
      makeMat('#180909', 0.9, 0.05)
    );
    jawCavity.scale.set(1.15, 0.85, 0.72);
    jawCavity.position.set(0, 0.132, 0.106);
    headGroup.add(jawCavity);

    const jawRidge = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.024, 0.044, 5, 8),
      skinMat
    );
    jawRidge.rotation.z = Math.PI / 2;
    jawRidge.position.set(0, 0.108, 0.095);
    headGroup.add(jawRidge);

    const toothMat = makeMat('#d6ceb8', 0.5, 0.08);
    for (let t = -2; t <= 2; t++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.014, 5), toothMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(t * 0.01, 0.142, 0.123);
      headGroup.add(tooth);
    }
  }

  // Glowing undead pupils
  const eyeGlowMat = zMats.eyeGlow;
  [-0.038, 0.038].forEach((ex) => {
    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(archetype === 'boss' ? 0.011 : 0.0085, 6, 6),
      eyeGlowMat
    );
    pupil.position.set(ex, 0.212, 0.122);
    headGroup.add(pupil);
  });

  if (c.armour) {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.148, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      armourMat
    );
    helmet.scale.set(0.96, 1.08, 1.08);
    helmet.position.set(0, 0.215, 0.002);
    headGroup.add(helmet);
    if (archetype === 'armoured') {
      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.132, 0.132, 0.068, 12, 1, true, -0.75, 1.5),
        makeMat('#0f172a', 0.15, 0.8)
      );
      visor.position.set(0, 0.21, 0.02);
      headGroup.add(visor);
    }
  } else {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
      zMats.mattedHair
    );
    cap.scale.set(0.92, 1.12, 1.04);
    cap.position.set(0, 0.21, -0.015);
    headGroup.add(cap);
  }

  const weaponMount = new THREE.Group();
  rightA.elbowPivot.add(weaponMount);

  bodyGroup.scale.setScalar(c.scale);

  const shadowMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.castShadow) {
      shadowMeshes.push(m);
    }
  });

  return {
    root,
    bodyGroup,
    spineGroup,
    headGroup,
    leftArm: leftA.armPivot,
    rightArm: rightA.armPivot,
    leftElbow: leftA.elbowPivot,
    rightElbow: rightA.elbowPivot,
    leftLeg: leftL.legPivot,
    rightLeg: rightL.legPivot,
    leftKnee: leftL.kneePivot,
    rightKnee: rightL.kneePivot,
    weaponMount,
    shadowMeshes,
    baseHeightScale: c.scale,
  };
}

// Sculpted multi-spoke automotive wheel assembly (tire + rounded sidewall + recessed alloy rim + 5-spoke face + brake disc & caliper)
function createRealisticWheel(radius: number, width: number, sportCaliper = false): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireMat = makeMat('#121417', 0.9, 0.05);
  const rimMat = makeMat('#cbd5e1', 0.22, 0.9);
  const darkRimMat = makeMat('#334155', 0.38, 0.8);
  const caliperMat = makeMat(sportCaliper ? '#dc2626' : '#64748b', 0.35, 0.65);

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width * 0.86, 22), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheelGroup.add(tire);

  // Rounded rubber tire shoulders on both sides
  [-width * 0.38, width * 0.38].forEach((ox) => {
    const wall = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.77, radius * 0.22, 8, 22),
      tireMat
    );
    wall.rotation.y = Math.PI / 2;
    wall.position.x = ox;
    wheelGroup.add(wall);
  });

  // Inner brake rotor & recessed alloy rim lip
  const rimBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.84, 18),
    darkRimMat
  );
  rimBarrel.rotation.z = Math.PI / 2;
  wheelGroup.add(rimBarrel);

  // Outer alloy lip ring
  [-width * 0.43, width * 0.43].forEach((ox) => {
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.58, radius * 0.045, 6, 18),
      rimMat
    );
    lip.rotation.y = Math.PI / 2;
    lip.position.x = ox;
    wheelGroup.add(lip);
  });

  // 5-Spoke alloy wheel faces
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.94, radius * 1.04, radius * 0.13),
      rimMat
    );
    spoke.rotation.x = (i / 5) * Math.PI;
    wheelGroup.add(spoke);
  }

  // Brake caliper tucked inside rim
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.5, radius * 0.34, radius * 0.24),
    caliperMat
  );
  caliper.position.set(0, radius * 0.25, radius * 0.28);
  wheelGroup.add(caliper);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 0.99, 12),
    darkRimMat
  );
  hub.rotation.z = Math.PI / 2;
  wheelGroup.add(hub);

  return wheelGroup;
}

// Helper: builds a smoothly rounded 2D THREE.Shape from control points so car panels flow organically instead of looking blocky
function buildRoundedCarShape(pts: [number, number][], cornerRadius = 0.14): THREE.Shape {
  const shape = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y) || 0.001;

    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len2 = Math.hypot(v2x, v2y) || 0.001;

    const r = Math.min(cornerRadius, len1 * 0.36, len2 * 0.36);
    const p1x = curr[0] + (v1x / len1) * r;
    const p1y = curr[1] + (v1y / len1) * r;
    const p2x = curr[0] + (v2x / len2) * r;
    const p2y = curr[1] + (v2y / len2) * r;

    if (i === 0) {
      shape.moveTo(p1x, p1y);
    } else {
      shape.lineTo(p1x, p1y);
    }
    shape.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  shape.closePath();
  return shape;
}

// Sculpted real-life 3D vehicles (two-tier lower fender shell + tapered cabin greenhouse + recessed wheel wells + mounted .50-cal MG on open trucks)
export function createVehicleModel(type: VehicleType, _isSoftwareGl: boolean): VehicleRig {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const headlights: THREE.SpotLight[] = [];
  const headlightGlows: THREE.Mesh[] = [];

  const spec: Record<
    VehicleType,
    {
      bodyColor: string;
      accent: string;
      w: number;
      l: number;
      wheelR: number;
      tireW: number;
      cabinWidthRatio: number; // Tapered upper cabin width vs lower body (real automotive tumblehome!)
      beltY: number;
      lowerProfile: [number, number][]; // (z, y) lower body shell with sculpted hood & fenders
      cabinProfile: [number, number][]; // (z, y) narrower upper greenhouse cabin
      windshieldZ: number;
      windshieldY: number;
      windshieldAngle: number;
      rearGlassZ: number;
      rearGlassY: number;
      rearGlassAngle: number;
      sideWinL: number;
      sideWinZ: number;
      roofY: number;
      hoodStartZ: number;
      hoodEndZ: number;
      hoodY: number;
      metalness: number;
      clearcoat: number;
    }
  > = {
    raptor: {
      bodyColor: '#1d4ed8', // Ford Performance Velocity Blue
      accent: '#14171c',
      w: 2.34,
      l: 5.58,
      wheelR: 0.54,
      tireW: 0.42,
      cabinWidthRatio: 0.84,
      beltY: 1.42,
      lowerProfile: [
        [-2.74, 0.6],
        [-2.78, 1.32],
        [-2.62, 1.4],
        [-0.9, 1.42],
        [1.18, 1.44],
        [2.48, 1.34],
        [2.78, 1.06],
        [2.76, 0.64],
        [2.44, 0.54],
      ],
      cabinProfile: [
        [-0.92, 1.32],
        [-0.84, 2.04],
        [-0.68, 2.1],
        [0.64, 2.1],
        [0.84, 2.02],
        [1.36, 1.34],
      ],
      windshieldZ: 1.1,
      windshieldY: 1.74,
      windshieldAngle: -0.56,
      rearGlassZ: -0.88,
      rearGlassY: 1.74,
      rearGlassAngle: 0.14,
      sideWinL: 1.48,
      sideWinZ: 0.04,
      roofY: 2.1,
      hoodStartZ: 1.32,
      hoodEndZ: 2.52,
      hoodY: 1.43,
      metalness: 0.56,
      clearcoat: 0.88,
    },
    suv: {
      bodyColor: '#1e2631', // Obsidian Metallic Range SUV
      accent: '#d4d8df',
      w: 2.22,
      l: 5.18,
      wheelR: 0.48,
      tireW: 0.36,
      cabinWidthRatio: 0.82,
      beltY: 1.32,
      lowerProfile: [
        [-2.52, 0.52],
        [-2.58, 1.24],
        [-2.4, 1.34],
        [1.24, 1.36],
        [2.38, 1.22],
        [2.58, 0.88],
        [2.54, 0.52],
        [2.26, 0.46],
      ],
      cabinProfile: [
        [-2.42, 1.24],
        [-2.14, 1.94],
        [-1.92, 2.0],
        [0.64, 2.0],
        [0.88, 1.94],
        [1.42, 1.26],
      ],
      windshieldZ: 1.14,
      windshieldY: 1.64,
      windshieldAngle: -0.62,
      rearGlassZ: -2.28,
      rearGlassY: 1.62,
      rearGlassAngle: 0.36,
      sideWinL: 2.66,
      sideWinZ: -0.52,
      roofY: 2.0,
      hoodStartZ: 1.34,
      hoodEndZ: 2.42,
      hoodY: 1.31,
      metalness: 0.66,
      clearcoat: 0.96,
    },
    muscle: {
      bodyColor: '#b91c1c', // Crimson GT Fastback Interceptor
      accent: '#111317',
      w: 2.12,
      l: 4.88,
      wheelR: 0.4,
      tireW: 0.35,
      cabinWidthRatio: 0.77,
      beltY: 0.98,
      lowerProfile: [
        [-2.38, 0.36],
        [-2.44, 0.94],
        [-2.18, 1.04],
        [-1.12, 1.04],
        [1.06, 1.0],
        [2.26, 0.88],
        [2.44, 0.64],
        [2.4, 0.34],
        [2.16, 0.3],
      ],
      cabinProfile: [
        [-1.72, 0.96],
        [-0.96, 1.4],
        [-0.64, 1.44],
        [0.36, 1.44],
        [0.6, 1.38],
        [1.22, 0.94],
      ],
      windshieldZ: 0.9,
      windshieldY: 1.2,
      windshieldAngle: -0.82,
      rearGlassZ: -1.34,
      rearGlassY: 1.2,
      rearGlassAngle: 0.88,
      sideWinL: 1.64,
      sideWinZ: -0.18,
      roofY: 1.44,
      hoodStartZ: 1.14,
      hoodEndZ: 2.3,
      hoodY: 0.96,
      metalness: 0.65,
      clearcoat: 1.0,
    },
    police: {
      bodyColor: '#11161e', // Black & White Interceptor Cruiser
      accent: '#f1f5f9',
      w: 2.02,
      l: 4.9,
      wheelR: 0.4,
      tireW: 0.32,
      cabinWidthRatio: 0.79,
      beltY: 1.04,
      lowerProfile: [
        [-2.4, 0.38],
        [-2.44, 0.96],
        [-2.16, 1.04],
        [-1.36, 1.06],
        [1.14, 1.06],
        [2.26, 0.94],
        [2.44, 0.68],
        [2.4, 0.36],
        [2.16, 0.32],
      ],
      cabinProfile: [
        [-1.56, 0.98],
        [-1.02, 1.5],
        [-0.78, 1.56],
        [0.48, 1.56],
        [0.72, 1.5],
        [1.28, 0.98],
      ],
      windshieldZ: 0.98,
      windshieldY: 1.28,
      windshieldAngle: -0.72,
      rearGlassZ: -1.28,
      rearGlassY: 1.28,
      rearGlassAngle: 0.68,
      sideWinL: 1.88,
      sideWinZ: -0.14,
      roofY: 1.56,
      hoodStartZ: 1.22,
      hoodEndZ: 2.3,
      hoodY: 1.02,
      metalness: 0.54,
      clearcoat: 0.92,
    },
    sedan: {
      bodyColor: '#64748b', // Metallic Silver-Slate Executive Sedan
      accent: '#181c22',
      w: 1.98,
      l: 4.68,
      wheelR: 0.38,
      tireW: 0.3,
      cabinWidthRatio: 0.79,
      beltY: 1.0,
      lowerProfile: [
        [-2.28, 0.38],
        [-2.34, 0.94],
        [-2.08, 1.02],
        [-1.28, 1.04],
        [1.08, 1.02],
        [2.16, 0.9],
        [2.34, 0.64],
        [2.28, 0.36],
        [2.05, 0.32],
      ],
      cabinProfile: [
        [-1.5, 0.96],
        [-0.98, 1.46],
        [-0.74, 1.52],
        [0.46, 1.52],
        [0.68, 1.46],
        [1.24, 0.96],
      ],
      windshieldZ: 0.94,
      windshieldY: 1.26,
      windshieldAngle: -0.74,
      rearGlassZ: -1.24,
      rearGlassY: 1.26,
      rearGlassAngle: 0.7,
      sideWinL: 1.82,
      sideWinZ: -0.14,
      roofY: 1.52,
      hoodStartZ: 1.18,
      hoodEndZ: 2.2,
      hoodY: 0.98,
      metalness: 0.6,
      clearcoat: 0.88,
    },
    pickup: {
      bodyColor: '#9a3412', // Burnt Copper Crew-Cab Tactical Pickup
      accent: '#1f2126',
      w: 2.18,
      l: 5.26,
      wheelR: 0.46,
      tireW: 0.36,
      cabinWidthRatio: 0.84,
      beltY: 1.24,
      lowerProfile: [
        [-2.58, 0.48],
        [-2.62, 1.18],
        [-2.48, 1.24],
        [-0.76, 1.24],
        [1.12, 1.26],
        [2.38, 1.16],
        [2.62, 0.88],
        [2.58, 0.48],
        [2.32, 0.42],
      ],
      cabinProfile: [
        [-0.78, 1.18],
        [-0.7, 1.82],
        [-0.56, 1.88],
        [0.58, 1.88],
        [0.76, 1.82],
        [1.28, 1.2],
      ],
      windshieldZ: 1.0,
      windshieldY: 1.55,
      windshieldAngle: -0.58,
      rearGlassZ: -0.74,
      rearGlassY: 1.56,
      rearGlassAngle: 0.14,
      sideWinL: 1.38,
      sideWinZ: 0.05,
      roofY: 1.88,
      hoodStartZ: 1.22,
      hoodEndZ: 2.42,
      hoodY: 1.23,
      metalness: 0.5,
      clearcoat: 0.78,
    },
    van: {
      bodyColor: '#cbd5e1', // Clean Logistics Cargo Van
      accent: '#1e293b',
      w: 2.18,
      l: 5.34,
      wheelR: 0.43,
      tireW: 0.33,
      cabinWidthRatio: 0.88,
      beltY: 1.28,
      lowerProfile: [
        [-2.62, 0.44],
        [-2.66, 1.26],
        [1.68, 1.3],
        [2.48, 1.16],
        [2.66, 0.78],
        [2.62, 0.42],
        [2.38, 0.38],
      ],
      cabinProfile: [
        [-2.6, 1.2],
        [-2.52, 2.04],
        [-2.32, 2.1],
        [1.12, 2.1],
        [1.36, 2.02],
        [1.82, 1.24],
      ],
      windshieldZ: 1.58,
      windshieldY: 1.66,
      windshieldAngle: -0.52,
      rearGlassZ: -2.58,
      rearGlassY: 1.66,
      rearGlassAngle: 0.08,
      sideWinL: 2.45,
      sideWinZ: 0.1,
      roofY: 2.1,
      hoodStartZ: 1.75,
      hoodEndZ: 2.52,
      hoodY: 1.24,
      metalness: 0.38,
      clearcoat: 0.64,
    },
    offroad: {
      bodyColor: '#3f5a2a', // Military Olive Defender 4x4
      accent: '#16181c',
      w: 2.22,
      l: 4.86,
      wheelR: 0.51,
      tireW: 0.38,
      cabinWidthRatio: 0.85,
      beltY: 1.32,
      lowerProfile: [
        [-2.36, 0.56],
        [-2.42, 1.28],
        [1.08, 1.34],
        [2.26, 1.26],
        [2.42, 0.92],
        [2.38, 0.54],
        [2.12, 0.48],
      ],
      cabinProfile: [
        [-2.3, 1.26],
        [-2.04, 1.94],
        [-1.84, 2.0],
        [0.58, 2.0],
        [0.78, 1.94],
        [1.18, 1.28],
      ],
      windshieldZ: 0.96,
      windshieldY: 1.66,
      windshieldAngle: -0.44,
      rearGlassZ: -2.18,
      rearGlassY: 1.64,
      rearGlassAngle: 0.22,
      sideWinL: 2.48,
      sideWinZ: -0.58,
      roofY: 2.0,
      hoodStartZ: 1.16,
      hoodEndZ: 2.28,
      hoodY: 1.32,
      metalness: 0.36,
      clearcoat: 0.58,
    },
    emergency: {
      bodyColor: '#eef2f6', // St. Mercy Paramedic Ambulance
      accent: '#b91c1c',
      w: 2.28,
      l: 5.74,
      wheelR: 0.46,
      tireW: 0.35,
      cabinWidthRatio: 0.92,
      beltY: 1.3,
      lowerProfile: [
        [-2.82, 0.48],
        [-2.86, 1.32],
        [1.92, 1.32],
        [2.72, 1.18],
        [2.86, 0.8],
        [2.8, 0.46],
        [2.54, 0.42],
      ],
      cabinProfile: [
        [-2.82, 1.26],
        [-2.8, 2.26],
        [-2.62, 2.34],
        [0.84, 2.34],
        [0.98, 1.98],
        [1.56, 1.98],
        [2.08, 1.28],
      ],
      windshieldZ: 1.84,
      windshieldY: 1.66,
      windshieldAngle: -0.52,
      rearGlassZ: -2.84,
      rearGlassY: 1.76,
      rearGlassAngle: 0.04,
      sideWinL: 1.2,
      sideWinZ: 1.25,
      roofY: 2.34,
      hoodStartZ: 2.02,
      hoodEndZ: 2.74,
      hoodY: 1.26,
      metalness: 0.34,
      clearcoat: 0.8,
    },
  };

  const s = spec[type];
  const isTruck = type === 'pickup' || type === 'raptor';
  const cabinW = s.w * s.cabinWidthRatio;

  // Automotive metallic clearcoat paint
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: s.bodyColor,
    roughness: 0.24,
    metalness: s.metalness,
    clearcoat: s.clearcoat,
    clearcoatRoughness: 0.14,
  });
  const trimMat = makeMat(s.accent, 0.5, 0.38);
  const matteBlackMat = makeMat('#13161b', 0.72, 0.24);
  const wheelWellMat = makeMat('#090b0e', 0.94, 0.06);
  const chromeMat = makeMat('#d8e0e8', 0.14, 0.95);
  const darkChrome = makeMat('#475569', 0.24, 0.88);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1b3044',
    roughness: 0.08,
    metalness: 0.22,
    clearcoat: 0.94,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const interiorDarkMat = makeMat('#12161c', 0.9, 0.08);
  const headlinerMat = makeMat('#1c2129', 0.92, 0.05);
  const seatLeatherMat = makeMat('#1f242d', 0.78, 0.12);

  // Ground contact shadow plane beneath vehicle
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(s.w * 1.2, s.l * 1.1),
    new THREE.MeshBasicMaterial({
      color: '#06080a',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.045;
  root.add(shadowPlane);

  // TIER 1: Sculpted Lower Body Shell (curved beltline, sloped hood, wide fender stance)
  const lowerShape = buildRoundedCarShape(s.lowerProfile, 0.18);
  const lowerDepth = s.w - 0.2;
  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: lowerDepth,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.075,
    bevelSegments: 4,
    curveSegments: 8,
  });
  lowerGeo.translate(0, 0, -lowerDepth / 2);
  lowerGeo.rotateY(-Math.PI / 2);
  lowerGeo.computeVertexNormals();
  const lowerBodyMesh = new THREE.Mesh(lowerGeo, bodyMat);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  chassisGroup.add(lowerBodyMesh);

  // TIER 2: Hollow Framed Upper Cabin Greenhouse (preserves exact silhouette while letting seated
  // characters remain naturally visible through clear-tinted automotive glass with ZERO solid-block occlusion!)
  const addFramePillar = (
    x: number,
    y1: number,
    z1: number,
    y2: number,
    z2: number,
    thickX: number,
    thickZ: number,
    mat: THREE.Material
  ) => {
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dy, dz);
    if (len < 0.02) return;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(thickX, len, thickZ), mat);
    pillar.position.set(x, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    pillar.rotation.x = Math.atan2(dz, dy);
    pillar.castShadow = true;
    chassisGroup.add(pillar);
  };

  // Extract front/rear greenhouse endpoints from s.cabinProfile so roof & pillars match original silhouette
  const firstPt = s.cabinProfile[0];
  const lastPt = s.cabinProfile[s.cabinProfile.length - 1];
  const cabRoofY = type === 'emergency' ? 1.98 : s.roofY;
  const roofPts = s.cabinProfile.filter((pt) => Math.abs(pt[1] - cabRoofY) < 0.1);
  const rearRoofZ =
    type === 'emergency'
      ? 0.9
      : roofPts.length > 0
        ? Math.min(...roofPts.map((p) => p[0]))
        : -0.7;
  const frontRoofZ =
    type === 'emergency'
      ? 1.56
      : roofPts.length > 0
        ? Math.max(...roofPts.map((p) => p[0]))
        : 0.52;

  const pillarX = cabinW * 0.47;
  const roofThick = 0.075;
  const frontCabRoofLen = Math.max(0.58, frontRoofZ - rearRoofZ);
  const frontCabRoofCenterZ = (frontRoofZ + rearRoofZ) * 0.5;

  // Sculpted painted roof panel + dark interior headliner underside
  const roofShell = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.96, roofThick, frontCabRoofLen),
    bodyMat
  );
  roofShell.position.set(0, cabRoofY - roofThick * 0.35, frontCabRoofCenterZ);
  roofShell.castShadow = true;
  roofShell.receiveShadow = true;
  chassisGroup.add(roofShell);

  const headliner = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.9, 0.024, frontCabRoofLen * 0.96),
    headlinerMat
  );
  headliner.position.set(0, cabRoofY - roofThick * 0.72, frontCabRoofCenterZ);
  chassisGroup.add(headliner);

  // Left & right A-pillars, rear/C-pillars, roof cant rails, and interior trim pillars
  [-1, 1].forEach((side) => {
    const px = side * pillarX;
    // Sloped A-pillar framing windshield
    addFramePillar(px, s.beltY - 0.05, lastPt[0] - 0.04, cabRoofY - 0.03, frontRoofZ, 0.085, 0.095, bodyMat);
    // Upper side roof cant rail
    const cantRail = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, frontCabRoofLen + 0.04), bodyMat);
    cantRail.position.set(px, cabRoofY - 0.04, frontCabRoofCenterZ);
    chassisGroup.add(cantRail);

    if (type !== 'emergency') {
      // Rear C-pillar / D-pillar framing rear glass
      addFramePillar(
        px,
        s.beltY - 0.05,
        firstPt[0] + 0.04,
        s.roofY - 0.03,
        rearRoofZ,
        0.09,
        isTruck ? 0.14 : 0.16,
        bodyMat
      );
      // Intermediate C-pillar for long SUV / Offroad / Van greenhouses
      if (type === 'suv' || type === 'offroad' || type === 'van') {
        const midRearZ = THREE.MathUtils.lerp(rearRoofZ, frontRoofZ, 0.32);
        addFramePillar(px, s.beltY - 0.04, midRearZ, s.roofY - 0.04, midRearZ, 0.075, 0.12, matteBlackMat);
      }
    } else {
      // Ambulance front cab rear B-pillar joining into tall paramedic box
      addFramePillar(px, s.beltY - 0.04, 0.9, cabRoofY - 0.02, 0.9, 0.09, 0.12, bodyMat);
    }
  });

  // Front windshield top header & rear window header crossbars
  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.96, 0.065, 0.095), bodyMat);
  frontHeader.position.set(0, cabRoofY - 0.03, frontRoofZ);
  chassisGroup.add(frontHeader);

  if (type !== 'emergency') {
    const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.96, 0.07, 0.11), bodyMat);
    rearHeader.position.set(0, s.roofY - 0.03, rearRoofZ);
    chassisGroup.add(rearHeader);
  }

  // Open pickup / Raptor rear cab solid lower bulkhead + corner bolsters behind front cab seats
  if (isTruck) {
    const cabBackBulkhead = new THREE.Mesh(
      new THREE.BoxGeometry(cabinW * 0.94, 0.22, 0.09),
      bodyMat
    );
    cabBackBulkhead.position.set(0, s.beltY + 0.07, firstPt[0] + 0.06);
    chassisGroup.add(cabBackBulkhead);
  }

  // Ambulance tall rear paramedic box (framed with see-through medical bay side & rear windows!)
  if (type === 'emergency') {
    const boxBackZ = -2.8;
    const boxFrontZ = 0.88;
    const boxLen = boxFrontZ - boxBackZ;
    const boxCenterZ = (boxBackZ + boxFrontZ) * 0.5;
    const boxRoofY = s.roofY; // 2.34

    // Tall ambulance roof deck
    const ambRoof = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.98, 0.085, boxLen), bodyMat);
    ambRoof.position.set(0, boxRoofY - 0.04, boxCenterZ);
    ambRoof.castShadow = true;
    ambRoof.receiveShadow = true;
    chassisGroup.add(ambRoof);

    // Front step header above cab roof (1.94..2.34)
    const ambStep = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.98, 0.42, 0.12), bodyMat);
    ambStep.position.set(0, 2.14, boxFrontZ - 0.02);
    ambStep.castShadow = true;
    chassisGroup.add(ambStep);

    // Solid side upper bands, lower sills & structural corner posts framing side medical windows
    [-1, 1].forEach((side) => {
      const sx = side * (cabinW * 0.48);
      const upperBand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.22, boxLen), bodyMat);
      upperBand.position.set(sx, boxRoofY - 0.14, boxCenterZ);
      const lowerSill = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.28, boxLen), bodyMat);
      lowerSill.position.set(sx, s.beltY + 0.12, boxCenterZ);
      const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.06, 0.72), bodyMat);
      frontPost.position.set(sx, 1.8, 0.52);
      const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.06, 0.88), bodyMat);
      rearPost.position.set(sx, 1.8, -2.36);
      // Tinted side medical bay glass window so seated rear passengers are visible
      const bayGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.08, 0.62), glassMat);
      bayGlass.position.set(side * (cabinW * 0.5 + 0.008), 1.86, -0.88);
      bayGlass.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      bayGlass.renderOrder = 5;
      chassisGroup.add(upperBand, lowerSill, frontPost, rearPost, bayGlass);
    });

    // Rear ambulance doors framing rear glass
    [-cabinW * 0.36, cabinW * 0.36].forEach((rx) => {
      const rearCorner = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.26, 1.06, 0.09), bodyMat);
      rearCorner.position.set(rx, 1.8, boxBackZ + 0.02);
      chassisGroup.add(rearCorner);
    });
    const rearAmbTop = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.96, 0.24, 0.09), bodyMat);
    rearAmbTop.position.set(0, boxRoofY - 0.15, boxBackZ + 0.02);
    const rearAmbBot = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.96, 0.24, 0.09), bodyMat);
    rearAmbBot.position.set(0, s.beltY + 0.11, boxBackZ + 0.02);
    chassisGroup.add(rearAmbTop, rearAmbBot);
  }

  // Cargo Van solid rear quarter panels behind side passenger glass
  if (type === 'van') {
    [-1, 1].forEach((side) => {
      const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.84, 1.32), bodyMat);
      rearPanel.position.set(side * (cabinW * 0.48), 1.66, -1.86);
      rearPanel.castShadow = true;
      chassisGroup.add(rearPanel);
    });
  }

  // Dark recessed cabin interior tub & floorpan so looking in shows authentic interior depth
  const cabinFloorY =
    type === 'muscle'
      ? 0.36
      : type === 'sedan'
        ? 0.38
        : type === 'police'
          ? 0.4
          : type === 'van'
            ? 0.52
            : type === 'pickup'
              ? 0.54
              : type === 'suv' || type === 'emergency'
                ? 0.56
                : type === 'offroad'
                  ? 0.6
                  : 0.64;
  const cabinIntBackZ = isTruck ? firstPt[0] + 0.14 : Math.max(firstPt[0] + 0.24, -2.25);
  const cabinIntFrontZ = lastPt[0] - 0.1;
  const cabinIntLen = Math.max(1.1, cabinIntFrontZ - cabinIntBackZ);
  const cabinIntFloor = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.88, 0.06, cabinIntLen),
    interiorDarkMat
  );
  cabinIntFloor.position.set(0, cabinFloorY, (cabinIntFrontZ + cabinIntBackZ) * 0.5);
  chassisGroup.add(cabinIntFloor);

  // Sculpted Hood Power-Dome & Front Fender Shoulder Bulges
  const hoodLen = Math.max(0.7, s.hoodEndZ - s.hoodStartZ);
  const hoodCenterZ = (s.hoodStartZ + s.hoodEndZ) * 0.5;
  const hoodDome = new THREE.Mesh(
    new THREE.BoxGeometry(s.w * 0.5, 0.085, hoodLen * 0.86),
    bodyMat
  );
  hoodDome.position.set(0, s.hoodY + 0.02, hoodCenterZ);
  hoodDome.rotation.x = 0.055;
  chassisGroup.add(hoodDome);

  // Contoured rocker side skirts + sculpted door crease strips
  [-1, 1].forEach((side) => {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.16, s.l * 0.5),
      matteBlackMat
    );
    skirt.position.set(side * (s.w * 0.48), s.wheelR - 0.04, 0);
    chassisGroup.add(skirt);

    // Subtle sculpted side character crease along lower doors
    const crease = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.045, s.l * 0.56),
      trimMat
    );
    crease.position.set(side * (s.w * 0.5 + 0.01), s.beltY - 0.24, isTruck ? 0.05 : -0.08);
    chassisGroup.add(crease);
  });

  // Underbody skid chassis tray & realistic rear diffuser + exhaust tailpipes
  const underTray = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.82, 0.14, s.l * 0.86), wheelWellMat);
  underTray.position.set(0, s.wheelR - 0.05, 0);
  chassisGroup.add(underTray);

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.86, 0.18, 0.24), matteBlackMat);
  rearDiffuser.position.set(0, s.wheelR - 0.02, -s.l * 0.5 + 0.04);
  chassisGroup.add(rearDiffuser);

  const exhaustOffsets =
    type === 'muscle'
      ? [-s.w * 0.36, -s.w * 0.26, s.w * 0.26, s.w * 0.36]
      : type === 'raptor' || type === 'suv' || type === 'police'
        ? [-s.w * 0.34, s.w * 0.34]
        : [s.w * 0.32];
  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.34, 10), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, s.wheelR - 0.04, -s.l * 0.5 - 0.03);
    chassisGroup.add(pipe);
  }

  // Front & Rear flush semi-transparent tinted windshields fitted cleanly to the tapered cabin width!
  const wsHeight = type === 'muscle' ? 0.66 : 0.72;
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(cabinW * 0.9, wsHeight), glassMat);
  ws.position.set(0, s.windshieldY, s.windshieldZ + 0.02);
  ws.rotation.x = s.windshieldAngle;
  ws.renderOrder = 5;
  chassisGroup.add(ws);

  const rearWs = new THREE.Mesh(new THREE.PlaneGeometry(cabinW * 0.86, 0.6), glassMat);
  rearWs.position.set(0, s.rearGlassY, s.rearGlassZ - 0.02);
  rearWs.rotation.y = Math.PI;
  rearWs.rotation.x = -s.rearGlassAngle;
  rearWs.renderOrder = 5;
  chassisGroup.add(rearWs);

  // Side cabin windows + sleek pillars + sculpted wing mirrors on stalks + flush door handles
  const sideWinH = type === 'muscle' ? 0.38 : type === 'emergency' ? 0.54 : 0.48;
  const sideWinY =
    type === 'emergency'
      ? cabRoofY - sideWinH * 0.62
      : s.roofY - sideWinH * 0.66;
  const effectiveSideWinL = type === 'emergency' ? 0.94 : s.sideWinL;
  const effectiveSideWinZ = type === 'emergency' ? 1.38 : s.sideWinZ;
  [-1, 1].forEach((side) => {
    const wx = side * (cabinW * 0.5 + 0.008);
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(effectiveSideWinL, sideWinH), glassMat);
    sw.position.set(wx, sideWinY, effectiveSideWinZ);
    sw.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    sw.renderOrder = 5;
    chassisGroup.add(sw);

    // Glossy black B-pillar divider (skip in single-row ambulance front cab window)
    if (type !== 'emergency') {
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.045, sideWinH + 0.06, 0.13), matteBlackMat);
      bPillar.position.set(wx, sideWinY, s.sideWinZ + 0.06);
      chassisGroup.add(bPillar);
    }

    // Sculpted front & rear door handles on lower body shoulder
    const handleZs = isTruck ? [0.22, -0.44] : [0.3, -0.56];
    handleZs.forEach((hz) => {
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.048, 0.042, 0.18),
        type === 'suv' || type === 'sedan' ? chromeMat : matteBlackMat
      );
      handle.position.set(side * (s.w * 0.5 + 0.01), s.beltY - 0.14, hz);
      chassisGroup.add(handle);
    });

    // Running board steps on trucks & SUVs
    if (isTruck || type === 'suv' || type === 'offroad') {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, s.l * 0.42), matteBlackMat);
      step.position.set(side * (s.w * 0.53), s.wheelR - 0.04, isTruck ? 0.06 : -0.05);
      chassisGroup.add(step);
    }

    // Aerodynamic wing mirrors with mounting stalks
    const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.06), matteBlackMat);
    mirrorStalk.position.set(side * (cabinW * 0.5 + 0.08), s.beltY + 0.06, s.windshieldZ - 0.04);
    const mirrorCap = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.062, 0.12, 5, 10),
      type === 'suv' || type === 'muscle' || type === 'sedan' ? bodyMat : matteBlackMat
    );
    mirrorCap.rotation.z = Math.PI / 2;
    mirrorCap.position.set(side * (s.w * 0.53), s.beltY + 0.09, s.windshieldZ - 0.04);
    chassisGroup.add(mirrorStalk, mirrorCap);
  });

  // Sculpted Front Fascia: Recessed Radiator Grille + Chrome/Black Horizontal Slats + Lower Air Dam
  const grilleW = s.w * (type === 'raptor' || type === 'suv' ? 0.66 : 0.56);
  const grilleH = type === 'raptor' || type === 'suv' ? 0.38 : 0.28;
  const grilleY = s.wheelR + (type === 'raptor' ? 0.46 : type === 'muscle' ? 0.24 : 0.34);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(grilleW, grilleH, 0.14), matteBlackMat);
  grille.position.set(0, grilleY, s.l * 0.5 - 0.01);
  chassisGroup.add(grille);

  for (let slat = -1; slat <= 1; slat++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(grilleW * 0.92, 0.032, 0.16),
      type === 'suv' || type === 'sedan' ? chromeMat : darkChrome
    );
    bar.position.set(0, grilleY + slat * 0.085, s.l * 0.5 + 0.01);
    chassisGroup.add(bar);
  }

  // Front emblem badge in center of grille
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), chromeMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0, grilleY, s.l * 0.5 + 0.08);
  chassisGroup.add(badge);

  // Lower front air-intake chin splitter
  const lowerDam = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.72, 0.14, 0.16), matteBlackMat);
  lowerDam.position.set(0, s.wheelR + 0.02, s.l * 0.5 + 0.03);
  chassisGroup.add(lowerDam);

  // Rear license plate + recessed surround
  const plateMat = makeMat('#f8fafc', 0.4, 0.1);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.04), plateMat);
  rearPlate.position.set(0, s.wheelR + 0.28, -s.l * 0.5 - 0.01);
  chassisGroup.add(rearPlate);

  // Rounded contoured front & rear bumpers
  const frontBumper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, s.w * 0.88, 6, 12),
    type === 'suv' || type === 'sedan' || type === 'muscle' ? bodyMat : matteBlackMat
  );
  frontBumper.rotation.z = Math.PI / 2;
  frontBumper.position.set(0, s.wheelR + 0.06, s.l * 0.5 + 0.05);
  chassisGroup.add(frontBumper);

  const rearBumper = frontBumper.clone();
  rearBumper.position.set(0, s.wheelR + 0.08, -s.l * 0.5 - 0.03);
  chassisGroup.add(rearBumper);

  // Recessed Dark Wheel Wells + Sculpted Fender Flares + Steerable Multi-Spoke Alloy Wheels
  const wheelCoords: [number, number, number, boolean][] = [
    [-s.w * 0.47, s.wheelR, s.l * 0.31, true],
    [s.w * 0.47, s.wheelR, s.l * 0.31, true],
    [-s.w * 0.47, s.wheelR, -s.l * 0.31, false],
    [s.w * 0.47, s.wheelR, -s.l * 0.31, false],
  ];

  const isSport = type === 'muscle' || type === 'raptor' || type === 'police' || type === 'suv';
  for (const [wx, wy, wz, isFront] of wheelCoords) {
    // Dark recessed wheel well drum inside body so wheels sit cleanly in wheel arches
    const well = new THREE.Mesh(
      new THREE.CylinderGeometry(s.wheelR * 1.12, s.wheelR * 1.12, s.tireW * 1.15, 16),
      wheelWellMat
    );
    well.rotation.z = Math.PI / 2;
    well.position.set(wx > 0 ? s.w * 0.36 : -s.w * 0.36, wy + 0.03, wz);
    chassisGroup.add(well);

    // Sculpted wheel-arch fender flare lip
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(
        s.wheelR * 1.14,
        type === 'raptor' || type === 'offroad' ? 0.095 : 0.06,
        8,
        18,
        Math.PI
      ),
      type === 'raptor' || type === 'offroad' || type === 'pickup' ? matteBlackMat : bodyMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(wx > 0 ? s.w * 0.5 : -s.w * 0.5, wy, wz);
    chassisGroup.add(arch);

    const wheel = createRealisticWheel(s.wheelR, s.tireW, isSport);
    if (isFront) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      steerPivot.add(wheel);
      root.add(steerPivot);
      frontWheelPivots.push(steerPivot);
    } else {
      wheel.position.set(wx, wy, wz);
      root.add(wheel);
    }
    wheels.push(wheel);
  }

  // --- CALIBRATED PER-VEHICLE-TYPE SEAT SPECS (6 SEATS: INDEX 0 = DRIVER, 1..5 = PASSENGERS) ---
  const bedFloorY = type === 'raptor' ? 1.44 : 1.26;
  const turretZ = type === 'raptor' ? -1.48 : -1.38;

  const makeSeat = (
    x: number,
    hipY: number,
    z: number,
    ceilingY: number,
    floorY: number,
    recline: number,
    seatScale: number,
    role: VehicleSeatSpec['role'],
    yaw = 0
  ): VehicleSeatSpec => ({
    hipPos: new THREE.Vector3(x, hipY, z),
    yaw,
    ceilingY,
    floorY,
    recline,
    seatScale,
    role,
  });

  const seatSpecs: VehicleSeatSpec[] = (() => {
    switch (type) {
      case 'muscle':
        return [
          makeSeat(0.38, 0.64, 0.14, 1.38, cabinFloorY, -0.22, 0.68, 'driver'),
          makeSeat(-0.38, 0.64, 0.14, 1.38, cabinFloorY, -0.22, 0.68, 'passenger'),
          makeSeat(0.34, 0.62, -0.44, 1.35, cabinFloorY, -0.2, 0.66, 'passenger'),
          makeSeat(0.0, 0.62, -0.48, 1.35, cabinFloorY, -0.2, 0.66, 'passenger'),
          makeSeat(-0.34, 0.62, -0.44, 1.35, cabinFloorY, -0.2, 0.66, 'passenger'),
          makeSeat(0.0, 0.61, -0.62, 1.32, cabinFloorY, -0.2, 0.64, 'passenger'),
        ];
      case 'sedan':
        return [
          makeSeat(0.38, 0.69, 0.18, 1.46, cabinFloorY, -0.18, 0.71, 'driver'),
          makeSeat(-0.38, 0.69, 0.18, 1.46, cabinFloorY, -0.18, 0.71, 'passenger'),
          makeSeat(0.35, 0.68, -0.48, 1.44, cabinFloorY, -0.16, 0.7, 'passenger'),
          makeSeat(0.0, 0.68, -0.52, 1.44, cabinFloorY, -0.16, 0.7, 'passenger'),
          makeSeat(-0.35, 0.68, -0.48, 1.44, cabinFloorY, -0.16, 0.7, 'passenger'),
          makeSeat(0.0, 0.67, -0.74, 1.42, cabinFloorY, -0.16, 0.68, 'passenger'),
        ];
      case 'police':
        return [
          makeSeat(0.38, 0.72, 0.22, 1.5, cabinFloorY, -0.16, 0.72, 'driver'),
          makeSeat(-0.38, 0.72, 0.22, 1.5, cabinFloorY, -0.16, 0.72, 'passenger'),
          makeSeat(0.35, 0.71, -0.46, 1.48, cabinFloorY, -0.15, 0.71, 'passenger'),
          makeSeat(0.0, 0.71, -0.5, 1.48, cabinFloorY, -0.15, 0.71, 'passenger'),
          makeSeat(-0.35, 0.71, -0.46, 1.48, cabinFloorY, -0.15, 0.71, 'passenger'),
          makeSeat(0.0, 0.7, -0.72, 1.46, cabinFloorY, -0.15, 0.69, 'passenger'),
        ];
      case 'pickup':
        return [
          makeSeat(0.42, 0.88, 0.12, 1.82, cabinFloorY, -0.12, 0.82, 'driver'),
          makeSeat(-0.42, 0.88, 0.12, 1.82, cabinFloorY, -0.12, 0.82, 'passenger'),
          makeSeat(0.0, bedFloorY, turretZ - 0.56, 4.0, bedFloorY, 0.0, 0.9, 'bed_gunner'),
          makeSeat(0.56, bedFloorY + 0.28, -1.72, 4.0, bedFloorY, -0.1, 0.84, 'bed_passenger', -Math.PI * 0.45),
          makeSeat(-0.56, bedFloorY + 0.28, -1.72, 4.0, bedFloorY, -0.1, 0.84, 'bed_passenger', Math.PI * 0.45),
          makeSeat(0.0, bedFloorY + 0.28, -2.24, 4.0, bedFloorY, -0.1, 0.84, 'bed_passenger', 0),
        ];
      case 'raptor':
        return [
          makeSeat(0.46, 1.04, 0.16, 2.04, cabinFloorY, -0.12, 0.87, 'driver'),
          makeSeat(-0.46, 1.04, 0.16, 2.04, cabinFloorY, -0.12, 0.87, 'passenger'),
          makeSeat(0.0, bedFloorY, turretZ - 0.56, 4.0, bedFloorY, 0.0, 0.92, 'bed_gunner'),
          makeSeat(0.6, bedFloorY + 0.28, -1.8, 4.0, bedFloorY, -0.1, 0.86, 'bed_passenger', -Math.PI * 0.45),
          makeSeat(-0.6, bedFloorY + 0.28, -1.8, 4.0, bedFloorY, -0.1, 0.86, 'bed_passenger', Math.PI * 0.45),
          makeSeat(0.0, bedFloorY + 0.28, -2.32, 4.0, bedFloorY, -0.1, 0.86, 'bed_passenger', 0),
        ];
      case 'suv':
        return [
          makeSeat(0.44, 0.96, 0.34, 1.94, cabinFloorY, -0.12, 0.85, 'driver'),
          makeSeat(-0.44, 0.96, 0.34, 1.94, cabinFloorY, -0.12, 0.85, 'passenger'),
          makeSeat(0.42, 0.96, -0.46, 1.94, cabinFloorY, -0.12, 0.85, 'passenger'),
          makeSeat(0.0, 0.96, -0.5, 1.94, cabinFloorY, -0.12, 0.85, 'passenger'),
          makeSeat(-0.42, 0.96, -0.46, 1.94, cabinFloorY, -0.12, 0.85, 'passenger'),
          makeSeat(0.0, 0.96, -1.24, 1.92, cabinFloorY, -0.12, 0.84, 'passenger'),
        ];
      case 'offroad':
        return [
          makeSeat(0.45, 0.97, 0.22, 1.94, cabinFloorY, -0.11, 0.85, 'driver'),
          makeSeat(-0.45, 0.97, 0.22, 1.94, cabinFloorY, -0.11, 0.85, 'passenger'),
          makeSeat(0.42, 0.97, -0.52, 1.94, cabinFloorY, -0.11, 0.85, 'passenger'),
          makeSeat(0.0, 0.97, -0.56, 1.94, cabinFloorY, -0.11, 0.85, 'passenger'),
          makeSeat(-0.42, 0.97, -0.52, 1.94, cabinFloorY, -0.11, 0.85, 'passenger'),
          makeSeat(0.0, 0.97, -1.26, 1.92, cabinFloorY, -0.11, 0.84, 'passenger'),
        ];
      case 'van':
        return [
          makeSeat(0.46, 1.0, 0.8, 2.04, cabinFloorY, -0.1, 0.88, 'driver'),
          makeSeat(-0.46, 1.0, 0.8, 2.04, cabinFloorY, -0.1, 0.88, 'passenger'),
          makeSeat(0.44, 1.0, -0.06, 2.04, cabinFloorY, -0.1, 0.88, 'passenger'),
          makeSeat(0.0, 1.0, -0.1, 2.04, cabinFloorY, -0.1, 0.88, 'passenger'),
          makeSeat(-0.44, 1.0, -0.06, 2.04, cabinFloorY, -0.1, 0.88, 'passenger'),
          makeSeat(0.0, 1.0, -0.92, 2.04, cabinFloorY, -0.1, 0.88, 'passenger'),
        ];
      case 'emergency':
        return [
          makeSeat(0.48, 0.94, 1.18, 1.92, cabinFloorY, -0.1, 0.84, 'driver'),
          makeSeat(-0.48, 0.94, 1.18, 1.92, cabinFloorY, -0.1, 0.84, 'passenger'),
          makeSeat(0.52, 1.06, -0.35, 2.26, 0.62, -0.08, 0.9, 'passenger', -Math.PI * 0.35),
          makeSeat(-0.52, 1.06, -0.35, 2.26, 0.62, -0.08, 0.9, 'passenger', Math.PI * 0.35),
          makeSeat(0.52, 1.06, -1.25, 2.26, 0.62, -0.08, 0.9, 'passenger', -Math.PI * 0.35),
          makeSeat(-0.52, 1.06, -1.25, 2.26, 0.62, -0.08, 0.9, 'passenger', Math.PI * 0.35),
        ];
    }
  })();

  // --- 3D INTERIOR AUTOMOTIVE SEATS (VISIBLE THROUGH CLEAR-TINTED GLASS) ---
  const interiorSeatsGroup = new THREE.Group();
  const seatBolsterMat = makeMat('#272d38', 0.72, 0.14);
  for (let i = 0; i < seatSpecs.length; i++) {
    const sp = seatSpecs[i];
    if (sp.role === 'bed_gunner') continue;
    // Skip duplicate center-bench seat geometry in tight 3-across rear rows
    if (sp.role === 'passenger' && i === 5 && (type === 'muscle' || type === 'sedan' || type === 'police')) {
      continue;
    }
    const seatGroup = new THREE.Group();
    seatGroup.position.copy(sp.hipPos);
    seatGroup.rotation.y = sp.yaw;

    if (sp.role === 'bed_passenger') {
      const benchPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.38), seatLeatherMat);
      benchPad.position.set(0, -0.08, 0.04);
      const benchBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.34), matteBlackMat);
      benchBase.position.set(0, -0.19, 0.04);
      seatGroup.add(benchPad, benchBase);
    } else {
      const sw = i < 2 ? 0.44 : 0.38;
      const backH = Math.min(0.54, (sp.ceilingY - sp.hipPos.y) * 0.56);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.1, 0.42), seatLeatherMat);
      cushion.position.set(0, -0.07, 0.1);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(sw, backH, 0.09), seatBolsterMat);
      backrest.position.set(0, backH * 0.46, -0.13);
      backrest.rotation.x = sp.recline;
      seatGroup.add(cushion, backrest);

      // Headrest on front bucket seats positioned cleanly below headliner
      if (i < 2) {
        const hrY = Math.min(backH + 0.09, sp.ceilingY - sp.hipPos.y - 0.14);
        if (hrY > backH - 0.02) {
          const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.08), seatLeatherMat);
          headrest.position.set(0, hrY, -0.16);
          seatGroup.add(headrest);
        }
      }
    }
    interiorSeatsGroup.add(seatGroup);
  }
  chassisGroup.add(interiorSeatsGroup);

  // --- 3D INTERIOR COCKPIT DASHBOARD & ROTATING STEERING WHEEL ---
  const dashboardGroup = new THREE.Group();
  const dashMat = makeMat('#161a20', 0.72, 0.18);
  const clusterGlowMat = makeMat('#22d3ee', 0.2, 0.1, '#0ea5e9', 1.35);
  const wheelRimMat = makeMat('#111418', 0.55, 0.25);

  const driverSpec = seatSpecs[0];
  const driverX = driverSpec.hipPos.x;
  const dashY = type === 'emergency' ? s.windshieldY - 0.30 : s.windshieldY - 0.22;
  const dashZ = s.windshieldZ + 0.02;

  const dashBody = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.9, 0.24, 0.54), dashMat);
  dashBody.position.set(0, dashY - 0.08, dashZ);
  dashboardGroup.add(dashBody);

  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), dashMat);
  binnacle.position.set(driverX, dashY + 0.06, dashZ - 0.04);
  dashboardGroup.add(binnacle);

  [-0.1, 0.1].forEach((gx) => {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), clusterGlowMat);
    dial.rotation.y = Math.PI;
    dial.position.set(driverX + gx, dashY + 0.06, dashZ - 0.162);
    dashboardGroup.add(dial);
  });

  const navScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.14),
    makeMat('#0f172a', 0.2, 0.1, '#10b981', 0.65)
  );
  navScreen.rotation.y = Math.PI;
  navScreen.position.set(0, dashY + 0.03, dashZ - 0.275);
  dashboardGroup.add(navScreen);

  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.03), dashMat);
  mirror.position.set(0, cabRoofY - 0.12, dashZ - 0.16);
  dashboardGroup.add(mirror);

  const wheelPosY = driverSpec.hipPos.y + 0.43 * driverSpec.seatScale;
  const wheelPosZ = driverSpec.hipPos.z + 0.44 * driverSpec.seatScale;

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(driverX, wheelPosY, wheelPosZ);
  steeringWheel.rotation.x = 0.34;

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 24), wheelRimMat);
  steeringWheel.add(rim);
  const topStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.042, 0.042),
    makeMat('#dc2626', 0.4, 0.1)
  );
  topStripe.position.set(0, 0.16, 0);
  steeringWheel.add(topStripe);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.042, 12), dashMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);

  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.026, 0.02), darkChrome);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.02), darkChrome);
  spokeV.position.set(0, -0.075, 0);
  steeringWheel.add(spokeH, spokeV);

  const columnLen = Math.max(0.16, dashZ - wheelPosZ + 0.04);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, columnLen, 10), dashMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(driverX, wheelPosY - 0.02, wheelPosZ + columnLen * 0.5);
  dashboardGroup.add(column);
  dashboardGroup.add(steeringWheel);

  // Keep cockpit dashboard & wheel visible in exterior view so seated drivers visibly grip the wheel
  dashboardGroup.visible = true;
  chassisGroup.add(dashboardGroup);

  const interiorCamAnchor = new THREE.Vector3(
    driverSpec.hipPos.x,
    Math.min(
      driverSpec.ceilingY - 0.14,
      driverSpec.hipPos.y + (type === 'emergency' ? 0.87 : 0.82) * driverSpec.seatScale
    ),
    driverSpec.hipPos.z + (type === 'emergency' ? 0.14 : 0.08)
  );

  const driverSeat = driverSpec.hipPos.clone();

  // --- MOUNTED .50-CAL HEAVY MACHINE GUN ON OPEN TRUCKS (RAPTOR & PICKUP) ---
  let turretGroup: THREE.Group | undefined;
  let turretBarrelGroup: THREE.Group | undefined;
  let turretMuzzle: THREE.Object3D | undefined;
  let turretFlash: THREE.Mesh | undefined;
  let gunnerAnchor: THREE.Vector3 | undefined;

  if (isTruck) {
    const gunSteel = makeMat('#1f242b', 0.42, 0.82);
    const gunDark = makeMat('#111418', 0.56, 0.65);
    const oliveAmmo = makeMat('#3f4e2a', 0.72, 0.25);
    const brassMat = makeMat('#d4a017', 0.26, 0.88);

    // Recessed dark cargo bed liner + steel bed rails framing the open bed
    const bedLiner = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.82, 0.08, type === 'raptor' ? 1.78 : 1.66),
      matteBlackMat
    );
    bedLiner.position.set(0, bedFloorY - 0.02, type === 'raptor' ? -1.78 : -1.66);
    chassisGroup.add(bedLiner);

    // Heavy bolted pedestal mount & tripod struts anchored to truck bed
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.08, 12), gunDark);
    basePlate.position.set(0, bedFloorY + 0.04, turretZ);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.88, 10), gunSteel);
    pedestal.position.set(0, bedFloorY + 0.48, turretZ);
    chassisGroup.add(basePlate, pedestal);

    // Tripod stabilizer legs
    for (let legIdx = 0; legIdx < 3; legIdx++) {
      const ang = (legIdx / 3) * Math.PI * 2 + Math.PI / 6;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.66, 6), gunDark);
      strut.position.set(
        Math.cos(ang) * 0.24,
        bedFloorY + 0.28,
        turretZ + Math.sin(ang) * 0.24
      );
      strut.rotation.z = Math.cos(ang) * 0.58;
      strut.rotation.x = -Math.sin(ang) * 0.58;
      chassisGroup.add(strut);
    }

    // Rotating 360-degree Pintle Turret Head
    turretGroup = new THREE.Group();
    turretGroup.position.set(0, bedFloorY + 0.94, turretZ);

    const pintleYoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.22), gunDark);
    turretGroup.add(pintleYoke);

    // Pitching Gun Receiver + Barrel Assembly (points along +Z in turret local space)
    turretBarrelGroup = new THREE.Group();
    turretBarrelGroup.position.set(0, 0.14, 0);

    // Armored steel gun shield protecting gunner
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.045), gunSteel);
    shield.position.set(0, 0.08, 0.28);
    turretBarrelGroup.add(shield);

    // Heavy .50-cal M2 Receiver Body
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.68), gunSteel);
    receiver.position.set(0, 0.02, 0.02);
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.46), gunDark);
    topCover.position.set(0, 0.14, 0.04);
    turretBarrelGroup.add(receiver, topCover);

    // Left-mounted Olive Ammo Box + Brass Cartridge Feed Belt
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.3), oliveAmmo);
    ammoBox.position.set(-0.22, -0.02, 0.06);
    const ammoBelt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.14), brassMat);
    ammoBelt.position.set(-0.12, 0.07, 0.06);
    ammoBelt.rotation.z = 0.35;
    turretBarrelGroup.add(ammoBox, ammoBelt);

    // Perforated Barrel Cooling Shroud + Long Heavy Barrel + Conical Flash Hider
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.56, 10), gunDark);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.04, 0.6);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.05, 10), gunSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.88);
    const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.034, 0.16, 10), gunDark);
    flashHider.rotation.x = Math.PI / 2;
    flashHider.position.set(0, 0.04, 1.44);
    turretBarrelGroup.add(shroud, barrel, flashHider);

    // Rear Dual Spade Grips + Iron Ring Sight
    [-0.1, 0.1].forEach((gx) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), matteBlackMat);
      grip.position.set(gx, 0.01, -0.36);
      turretBarrelGroup!.add(grip);
    });
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.04), gunDark);
    backPlate.position.set(0, 0.01, -0.32);
    const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 6, 12), gunDark);
    sightRing.position.set(0, 0.21, -0.14);
    turretBarrelGroup.add(backPlate, sightRing);

    // Muzzle anchor + bright muzzle flash burst
    turretMuzzle = new THREE.Object3D();
    turretMuzzle.position.set(0, 0.04, 1.56);
    turretBarrelGroup.add(turretMuzzle);

    turretFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({
        color: '#fef08a',
        transparent: true,
        opacity: 0.95,
      })
    );
    turretFlash.scale.set(0.85, 0.85, 2.2);
    turretFlash.position.set(0, 0.04, 1.66);
    turretFlash.visible = false;
    turretBarrelGroup.add(turretFlash);

    turretGroup.add(turretBarrelGroup);
    chassisGroup.add(turretGroup);

    // Gunner stands in the open bed gripping the mounted MG spade handles
    gunnerAnchor = seatSpecs[2].hipPos.clone();
  }

  // 6-seat capacity across every vehicle (1 driver + 5 passenger seats)
  const passengerSeats: THREE.Vector3[] = seatSpecs.slice(1).map((sp) => sp.hipPos.clone());

  // --- REAL-LIFE VEHICLE-SPECIFIC EXTERIOR STYLING ---
  let sirenBar: THREE.Mesh | undefined;

  if (type === 'raptor') {
    // Iconic Ford F-150 Raptor triple amber marker LEDs + aluminum front bash skid plate
    const amberLedMat = makeMat('#f59e0b', 0.15, 0.1, '#f59e0b', 2.2);
    [-0.24, 0, 0.24].forEach((ax) => {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.08), amberLedMat);
      marker.position.set(ax, grilleY + 0.16, s.l * 0.5 + 0.08);
      chassisGroup.add(marker);
    });
    const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.64, 0.22, 0.44), chromeMat);
    skidPlate.position.set(0, s.wheelR - 0.08, s.l * 0.5 - 0.04);
    skidPlate.rotation.x = 0.44;
    chassisGroup.add(skidPlate);

    // Sculpted Raptor hood heat-extractor scoop
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.82), matteBlackMat);
    hoodVent.position.set(0, s.hoodY + 0.06, 1.92);
    chassisGroup.add(hoodVent);

    // Sport chase rack rollbar + roof off-road LED lightbar
    const chaseBar = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.052, 8, 18, Math.PI), matteBlackMat);
    chaseBar.position.set(0, 1.42, -0.92);
    chassisGroup.add(chaseBar);

    const roofLedBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.32, 0.1, 0.14),
      makeMat('#e0f2fe', 0.12, 0.2, '#bae6fd', 1.5)
    );
    roofLedBar.position.set(0, s.roofY + 0.1, 0.56);
    chassisGroup.add(roofLedBar);
  }

  if (type === 'suv') {
    // Full-size Luxury Tactical SUV panoramic tinted roof + brushed aluminum roof rails
    const panoRoof = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.78, 0.05, 2.35), glassMat);
    panoRoof.position.set(0, s.roofY + 0.03, -0.45);
    chassisGroup.add(panoRoof);

    [-cabinW * 0.42, cabinW * 0.42].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 2.48), chromeMat);
      rail.position.set(rx, s.roofY + 0.08, -0.5);
      chassisGroup.add(rail);
    });

    // Sleek full-width LED tail lightbar
    const tailBar = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * 0.82, 0.085, 0.07),
      makeMat('#dc2626', 0.15, 0.2, '#ef4444', 1.4)
    );
    tailBar.position.set(0, s.wheelR + 0.56, -s.l * 0.5 - 0.01);
    chassisGroup.add(tailBar);
  }

  if (type === 'muscle') {
    // Twin matte-black racing stripes, raised supercharger hood scoop, & rear performance wing
    [-0.22, 0.22].forEach((sx) => {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 1.28), matteBlackMat);
      hoodStripe.position.set(sx, s.hoodY + 0.055, 1.7);
      hoodStripe.rotation.x = 0.06;
      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 1.32), matteBlackMat);
      roofStripe.position.set(sx, s.roofY + 0.025, -0.18);
      chassisGroup.add(hoodStripe, roofStripe);
    });

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.13, 0.68), matteBlackMat);
    scoop.position.set(0, s.hoodY + 0.09, 1.66);
    chassisGroup.add(scoop);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.9, 0.065, 0.3), matteBlackMat);
    wing.position.set(0, 1.18, -s.l * 0.5 + 0.2);
    [-0.62, 0.62].forEach((px) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.18), matteBlackMat);
      strut.position.set(px, 1.06, -s.l * 0.5 + 0.2);
      chassisGroup.add(strut);
    });
    chassisGroup.add(wing);
  }

  if (type === 'police') {
    // Crisp white doors + roof panel + front steel push-bumper + red/blue LED lightbar
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      roughness: 0.24,
      metalness: 0.18,
      clearcoat: 0.88,
    });
    const whiteDoors = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.012, 0.54, 1.88), whiteMat);
    whiteDoors.position.set(0, 0.78, -0.14);
    const whiteRoof = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.05, 1.46), whiteMat);
    whiteRoof.position.set(0, s.roofY + 0.025, -0.18);
    chassisGroup.add(whiteDoors, whiteRoof);

    // Steel front push-bar
    [-0.36, 0.36].forEach((px) => {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.56, 0.16), matteBlackMat);
      upright.position.set(px, s.wheelR + 0.26, s.l * 0.5 + 0.14);
      chassisGroup.add(upright);
    });
    const pushCross = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.09, 0.12), matteBlackMat);
    pushCross.position.set(0, s.wheelR + 0.42, s.l * 0.5 + 0.16);
    chassisGroup.add(pushCross);

    // Red/Blue LED Roof Lightbar
    sirenBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.14, 0.25),
      makeMat('#2563eb', 0.15, 0.2, '#3b82f6', 1.8)
    );
    sirenBar.position.set(0, s.roofY + 0.12, -0.1);
    const redHalf = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.15, 0.26),
      makeMat('#dc2626', 0.15, 0.2, '#ef4444', 1.8)
    );
    redHalf.position.set(-0.28, s.roofY + 0.12, -0.1);
    chassisGroup.add(sirenBar, redHalf);
  }

  if (type === 'pickup') {
    const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.045, 8, 16, Math.PI), darkChrome);
    rollBar.position.set(0, 1.24, -0.8);
    chassisGroup.add(rollBar);
  }

  if (type === 'offroad') {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.09, 2.02), matteBlackMat);
    rack.position.set(0, s.roofY + 0.08, -0.45);
    chassisGroup.add(rack);
    const spare = createRealisticWheel(s.wheelR * 0.88, 0.28, false);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.24, -s.l * 0.5 - 0.14);
    chassisGroup.add(spare);
  }

  if (type === 'van') {
    const roofRack = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.84, 0.08, 3.1), darkChrome);
    roofRack.position.set(0, s.roofY + 0.08, -0.5);
    chassisGroup.add(roofRack);
  }

  if (type === 'emergency') {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.02, 0.24, s.l * 0.94), trimMat);
    stripe.position.set(0, 1.02, -0.04);
    chassisGroup.add(stripe);

    sirenBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.1, 1.12, 6, 10),
      makeMat('#ef4444', 0.2, 0.2, '#ef4444', 1.6)
    );
    sirenBar.rotation.z = Math.PI / 2;
    sirenBar.position.set(0, s.roofY + 0.12, 0.6);
    chassisGroup.add(sirenBar);
  }

  // Sculpted Recessed Multi-Lens LED Headlights + DRL Blades + Smoked Taillight Clusters
  const hlHousingMat = makeMat('#0d1015', 0.4, 0.65);
  const hlMat = makeMat('#fffbeb', 0.1, 0.15, '#fef08a', 1.45);
  const drlMat = makeMat('#ffffff', 0.1, 0.1, '#e0f2fe', 1.7);
  const tlMat = makeMat('#dc2626', 0.15, 0.2, '#ef4444', 1.35);

  [-s.w * 0.36, s.w * 0.36].forEach((lx) => {
    const hlY = grilleY + 0.04;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.19, 0.1), hlHousingMat);
    housing.position.set(lx, hlY, s.l * 0.5 - 0.01);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), hlMat);
    hl.position.set(lx, hlY, s.l * 0.5 + 0.02);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.06), drlMat);
    drl.position.set(lx, hlY - 0.075, s.l * 0.5 + 0.035);
    chassisGroup.add(housing, hl, drl);
    headlightGlows.push(hl);

    const tlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.09), hlHousingMat);
    tlHousing.position.set(lx, s.wheelR + (type === 'raptor' ? 0.52 : 0.42), -s.l * 0.5 + 0.01);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.07), tlMat);
    tl.position.set(lx, s.wheelR + (type === 'raptor' ? 0.52 : 0.42), -s.l * 0.5 - 0.02);
    chassisGroup.add(tlHousing, tl);
  });

  return {
    root,
    chassisGroup,
    wheels,
    frontWheelPivots,
    steeringWheel,
    dashboardGroup,
    windshieldMesh: ws,
    interiorCamAnchor,
    driverSeat,
    passengerSeats,
    seatSpecs,
    headlights,
    headlightGlows,
    sirenBar,
    hasMountedGun: isTruck,
    turretGroup,
    turretBarrelGroup,
    turretMuzzle,
    turretFlash,
    gunnerAnchor,
  };
}

// Detailed Real-Life Diesel-Electric Locomotive + Commuter Passenger Coaches for Train Stations
export function createTrainConsistModel(coachCount = 2, accentHex = '#d97706'): THREE.Group {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: '#334155',
    roughness: 0.42,
    metalness: 0.52,
    clearcoat: 0.4,
  });
  const stripeMat = makeMat(accentHex, 0.45, 0.28);
  const roofMat = makeMat('#475569', 0.72, 0.36);
  const darkSteelMat = makeMat('#161b22', 0.58, 0.72);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0d1b2a',
    roughness: 0.12,
    metalness: 0.75,
    clearcoat: 0.9,
  });
  const lampMat = makeMat('#fffbeb', 0.1, 0.1, '#fef08a', 2.2);

  // 1. Lead Diesel-Electric Locomotive (oriented along X axis, length ~15m)
  const loco = new THREE.Group();
  loco.position.set(0, 0, 0);

  const locoFrame = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.48, 3.15), darkSteelMat);
  locoFrame.position.y = 1.02;
  locoFrame.castShadow = true;
  locoFrame.receiveShadow = true;
  loco.add(locoFrame);

  // Sloped modern locomotive cab + long engine hood
  const locoBody = new THREE.Mesh(new THREE.BoxGeometry(14.2, 2.75, 3.05), hullMat);
  locoBody.position.set(-0.1, 2.55, 0);
  locoBody.castShadow = true;
  locoBody.receiveShadow = true;
  loco.add(locoBody);

  const locoStripe = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.45, 3.1), stripeMat);
  locoStripe.position.set(-0.1, 1.92, 0);
  loco.add(locoStripe);

  // Angled cab nose + twin glowing headlights + plow cowcatcher
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.65, 2.95), hullMat);
  nose.position.set(7.35, 2.02, 0);
  loco.add(nose);

  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 2.55), glassMat);
  cabGlass.position.set(7.05, 3.22, 0);
  cabGlass.rotation.z = 0.22;
  loco.add(cabGlass);

  const cowCatcher = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 2.9), darkSteelMat);
  cowCatcher.position.set(7.75, 0.65, 0);
  cowCatcher.rotation.z = -0.35;
  loco.add(cowCatcher);

  [-0.7, 0.7].forEach((lz) => {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10), lampMat);
    hl.rotation.z = Math.PI / 2;
    hl.position.set(8.08, 2.15, lz);
    loco.add(hl);
  });

  // Roof radiator fans & exhaust stacks
  [-3.8, -1.2, 1.6].forEach((rx) => {
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.28, 12), roofMat);
    fan.position.set(rx, 4.04, 0);
    loco.add(fan);
  });

  // Heavy dual-axle steel rail bogies + steel wheels
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.22, 12);
  wheelGeo.rotateX(Math.PI / 2);
  const addBogies = (parent: THREE.Group, bogieXs: number[]) => {
    for (const bx of bogieXs) {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.48, 2.35), darkSteelMat);
      bolster.position.set(bx, 0.64, 0);
      parent.add(bolster);
      for (const ox of [-1.1, 1.1]) {
        for (const wz of [-0.92, 0.92]) {
          const w = new THREE.Mesh(wheelGeo, darkSteelMat);
          w.position.set(bx + ox, 0.48, wz);
          parent.add(w);
        }
      }
    }
  };
  addBogies(loco, [-4.6, 4.4]);
  root.add(loco);

  // 2. Coupled Commuter Passenger Coaches behind locomotive
  const coachLen = 15.2;
  for (let c = 0; c < coachCount; c++) {
    const coach = new THREE.Group();
    const cx = -15.6 - c * (coachLen + 0.85);
    coach.position.set(cx, 0, 0);

    // Coupler gangway bellows
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 2.1), darkSteelMat);
    coupler.position.set(coachLen / 2 + 0.4, 2.3, 0);
    coach.add(coupler);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(coachLen, 0.42, 3.1), darkSteelMat);
    frame.position.y = 1.02;
    coach.add(frame);

    const body = new THREE.Mesh(new THREE.BoxGeometry(coachLen, 2.75, 3.02), hullMat);
    body.position.y = 2.55;
    body.castShadow = true;
    body.receiveShadow = true;
    coach.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(coachLen + 0.06, 0.36, 3.08), stripeMat);
    stripe.position.y = 1.85;
    coach.add(stripe);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(coachLen - 0.3, 0.28, 2.7), roofMat);
    roof.position.y = 4.02;
    coach.add(roof);

    // Panoramic passenger window strip along both sides
    [-1.53, 1.53].forEach((wz) => {
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(coachLen - 1.6, 0.96, 0.06), glassMat);
      winBand.position.set(0, 2.78, wz);
      coach.add(winBand);
    });

    addBogies(coach, [-4.8, 4.8]);
    root.add(coach);
  }

  return root;
}

export function createLootCrateModel(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const hullMat = makeMat('#2d3640', 0.65, 0.34);
  const trimMat = makeMat('#1a2028', 0.48, 0.58);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.56, 0.66), hullMat);
  base.position.y = 0.28;
  base.castShadow = true;
  g.add(base);

  // Molded reinforcement ribs & handles
  [-0.3, 0, 0.3].forEach((rx) => {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.7), trimMat);
    rib.position.set(rx, 0.29, 0);
    g.add(rib);
  });

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.7), trimMat);
  lid.position.y = 0.61;
  g.add(lid);

  const beacon = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.04, 0.24, 4, 8),
    makeMat(accentHex, 0.2, 0.2, accentHex, 1.4)
  );
  beacon.rotation.z = Math.PI / 2;
  beacon.position.set(0, 0.69, 0);
  g.add(beacon);

  return g;
}

// Sleek sculpted patrolling utility helicopter (curved fuselage + glass nose canopy + volumetric beam)
export function createHelicopterModel(): HelicopterRig {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: '#1b2026',
    roughness: 0.42,
    metalness: 0.68,
    clearcoat: 0.35,
  });
  const darkMat = makeMat('#0f1216', 0.55, 0.55);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0a141f',
    roughness: 0.08,
    metalness: 0.88,
    clearcoat: 1.0,
  });
  const navRedMat = makeMat('#ef4444', 0.2, 0.2, '#ef4444', 2.2);

  // Sleek sculpted fuselage using contoured side ExtrudeGeometry
  const hShape = new THREE.Shape();
  hShape.moveTo(-2.8, -0.45);
  hShape.lineTo(-2.4, 0.85);
  hShape.lineTo(1.2, 0.92);
  hShape.quadraticCurveTo(2.7, 0.72, 3.6, -0.18);
  hShape.quadraticCurveTo(3.7, -0.78, 2.4, -0.85);
  hShape.lineTo(-2.4, -0.82);
  hShape.closePath();

  const fuseGeo = new THREE.ExtrudeGeometry(hShape, {
    depth: 1.85,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.18,
    bevelSegments: 4,
  });
  fuseGeo.translate(0, 0, -0.925);
  fuseGeo.rotateY(-Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, hullMat);
  fuselage.castShadow = true;
  root.add(fuselage);

  // Curved glass cockpit canopy bubble
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    glassMat
  );
  canopy.scale.set(0.88, 0.78, 1.35);
  canopy.position.set(0, -0.1, 2.25);
  canopy.rotation.x = 0.28;
  root.add(canopy);

  // Twin turbine cowlings
  [-0.42, 0.42].forEach((tx) => {
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.6, 12), darkMat);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(tx, 1.12, -0.4);
    root.add(engine);
  });

  // Tapered tail boom & vertical stabilizer
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.52, 6.0, 12), hullMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 0.35, -5.2);
  root.add(boom);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.95, 1.1), hullMat);
  fin.position.set(0, 1.0, -7.8);
  fin.rotation.x = -0.25;
  root.add(fin);

  // Landing skids
  [-1.08, 1.08].forEach((sx) => {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 4.8, 8), darkMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, -1.42, 0.4);
    root.add(skid);

    [-1.0, 1.25].forEach((sz) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.85, 8), darkMat);
      strut.position.set(sx * 0.86, -1.0, sz);
      strut.rotation.z = sx > 0 ? 0.18 : -0.18;
      root.add(strut);
    });
  });

  // Main 4-blade rotor assembly
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.72, 0.1);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.6, 10), darkMat);
  mast.position.y = -0.22;
  mainRotor.add(mast);

  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 11.4), darkMat);
    blade.rotation.y = (i * Math.PI) / 2;
    mainRotor.add(blade);
  }
  root.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.24, 1.18, -7.95);
  for (let i = 0; i < 2; i++) {
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.0, 0.16), darkMat);
    tBlade.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(tBlade);
  }
  root.add(tailRotor);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), navRedMat);
  strobe.position.set(0, 2.02, -7.9);
  root.add(strobe);

  // Nose searchlight housing + volumetric beam cone
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 10),
    makeMat('#fffbeb', 0.1, 0.1, '#fef08a', 2.4)
  );
  lamp.position.set(0, -0.82, 3.65);
  root.add(lamp);

  const beamGeo = new THREE.ConeGeometry(7.2, 34, 22, 1, true);
  beamGeo.translate(0, -17, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fef3c7',
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const searchBeam = new THREE.Mesh(beamGeo, beamMat);
  searchBeam.position.set(0, -0.82, 3.65);
  searchBeam.rotation.x = -0.58;
  root.add(searchBeam);

  return { root, mainRotor, tailRotor, searchBeam };
}

// Weathered tilted "WELCOME TO THE APOCALYPSE" green highway sign (matching official icon)
export function createWelcomeSignModel(signTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const rustPoleMat = makeMat('#3a332e', 0.85, 0.45);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 10), rustPoleMat);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);

  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.05, 0.12), rustPoleMat);
  boardBack.position.set(0, 4.45, 0);
  boardBack.rotation.z = -0.14;
  boardBack.castShadow = true;
  g.add(boardBack);

  const faceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.65,
    metalness: 0.18,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.12, 1.98), faceMat);
  face.position.set(0, 4.45, 0.07);
  face.rotation.z = -0.14;
  g.add(face);

  const faceBack = face.clone();
  faceBack.position.z = -0.07;
  faceBack.rotation.y = Math.PI;
  faceBack.rotation.z = 0.14;
  g.add(faceBack);

  return g;
}

// Giant tattered crimson "SURVIVE TOGETHER" draped building banner (matching official icon)
export function createSurviveBannerModel(bannerTex: THREE.Texture): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    transparent: true,
    alphaTest: 0.1,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.04,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), mat);
}

// Multi-branch curved oak/maple trunk & organic layered canopy cluster geometries with subtle sunlit vertex-color AO
export function createRealisticTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Root-flared natural base transitioning smoothly into curved trunk
  const rootFlare = new THREE.CylinderGeometry(0.24, 0.44, 0.85, 7);
  rootFlare.translate(0, 0.42, 0);
  trunkParts.push(rootFlare);

  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.2, 0),
    new THREE.Vector3(0.09, 1.35, 0.05),
    new THREE.Vector3(-0.05, 2.75, -0.06),
    new THREE.Vector3(0.03, 4.0, 0.02),
  ]);
  trunkParts.push(new THREE.TubeGeometry(mainCurve, 8, 0.22, 7, false));

  const limbSpecs: [number, number, number][] = [
    [1.22, 4.35, 0.72],
    [-1.15, 4.5, 0.54],
    [0.18, 4.65, -1.25],
    [-0.65, 4.8, -0.82],
  ];
  for (const [lx, ly, lz] of limbSpecs) {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.45, 0),
      new THREE.Vector3(lx * 0.55, (2.45 + ly) * 0.52, lz * 0.55),
      new THREE.Vector3(lx, ly, lz),
    ]);
    trunkParts.push(new THREE.TubeGeometry(c, 5, 0.1, 6, false));
  }

  const mergeGeos = (geos: THREE.BufferGeometry[], bakeCanopyAO = false): THREE.BufferGeometry => {
    const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    let totalVerts = 0;
    for (const g of nonIndexed) totalVerts += g.attributes.position.count;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const colors = bakeCanopyAO ? new Float32Array(totalVerts * 3) : null;

    let vOff = 0;
    for (const g of nonIndexed) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i);
        const py = p.getY(i);
        const pz = p.getZ(i);
        positions[(vOff + i) * 3] = px;
        positions[(vOff + i) * 3 + 1] = py;
        positions[(vOff + i) * 3 + 2] = pz;
        if (n) {
          normals[(vOff + i) * 3] = n.getX(i);
          normals[(vOff + i) * 3 + 1] = n.getY(i);
          normals[(vOff + i) * 3 + 2] = n.getZ(i);
        }
        if (u) {
          uvs[(vOff + i) * 2] = u.getX(i);
          uvs[(vOff + i) * 2 + 1] = u.getY(i);
        }
        if (colors) {
          // Sunlit crown top vs cool interior shade (natural volumetric leaf depth!)
          const hFactor = THREE.MathUtils.clamp((py - 3.3) / 3.0, 0, 1);
          const radial = Math.min(1, Math.hypot(px, pz) / 2.2);
          const ao = 0.56 + hFactor * 0.38 + radial * 0.16;
          colors[(vOff + i) * 3] = Math.min(1.15, ao * (0.92 + hFactor * 0.18));
          colors[(vOff + i) * 3 + 1] = Math.min(1.18, ao * (1.02 + hFactor * 0.1));
          colors[(vOff + i) * 3 + 2] = Math.min(1.05, ao * (0.86 + (1 - hFactor) * 0.1));
        }
      }
      vOff += p.count;
      g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    if (colors) {
      merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    return merged;
  };

  // Layered organic deciduous foliage crown clusters positioned at branch tips
  const foliageParts: THREE.BufferGeometry[] = [];
  const clusters: [number, number, number, number, number][] = [
    [0, 5.15, 0, 1.68, 1.15],
    [1.25, 4.45, 0.74, 1.32, 0.98],
    [-1.18, 4.6, 0.56, 1.36, 0.98],
    [0.2, 4.78, -1.28, 1.35, 0.96],
    [-0.65, 5.05, -0.78, 1.24, 0.92],
    [0.72, 5.45, -0.45, 1.15, 0.88],
    [-0.3, 5.85, 0.22, 1.12, 0.84],
  ];
  for (const [cx, cy, cz, rx, ry] of clusters) {
    const cGeo = new THREE.IcosahedronGeometry(rx, 1);
    const pos = cGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const jitter = 0.82 + Math.abs(Math.sin(vx * 4.3 + vz * 3.7 + cy)) * 0.3;
      pos.setXYZ(i, vx * jitter + cx, vy * (ry / rx) * jitter + cy, vz * jitter + cz);
    }
    cGeo.computeVertexNormals();
    foliageParts.push(cGeo);
  }

  return {
    trunkGeo: mergeGeos(trunkParts, false),
    foliageGeo: mergeGeos(foliageParts, true),
  };
}

// Tall evergreen pine / conifer geometries for lush natural woodland perimeters (single instanced draw pair)
export function createPineTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.34, 6.2, 7);
  trunkGeo.translate(0, 3.1, 0);

  const tiers: [number, number, number][] = [
    [2.4, 2.35, 2.45],
    [3.8, 1.98, 2.2],
    [5.1, 1.58, 1.95],
    [6.3, 1.16, 1.75],
    [7.4, 0.72, 1.45],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const [cy, rad, h] of tiers) {
    const cone = new THREE.ConeGeometry(rad, h, 8, 1);
    const pos = cone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const droop = vy < 0 ? Math.sin(Math.atan2(vz, vx) * 4) * 0.14 : 0;
      pos.setXYZ(i, vx * (1 + droop * 0.35), vy + cy + droop, vz * (1 + droop * 0.35));
    }
    cone.computeVertexNormals();
    parts.push(cone.toNonIndexed());
  }
  const foliageGeo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return { trunkGeo, foliageGeo };
}

// Multi-lobe organic leafy shrub/bush geometry for natural roadside & park undergrowth
export function createNaturalBushGeometry(): THREE.BufferGeometry {
  const lobes: [number, number, number, number][] = [
    [0, 0.42, 0, 0.62],
    [0.44, 0.34, 0.24, 0.46],
    [-0.42, 0.36, -0.2, 0.48],
    [0.12, 0.35, -0.42, 0.44],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const [lx, ly, lz, lr] of lobes) {
    const g = new THREE.IcosahedronGeometry(lr, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const j = 0.85 + Math.abs(Math.sin(vx * 6 + vz * 5 + ly)) * 0.24;
      pos.setXYZ(i, vx * j + lx, Math.max(0.02, vy * 0.78 * j + ly), vz * j + lz);
    }
    g.computeVertexNormals();
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// Grounded weathered natural granite boulder geometry (flat seated underside, faceted organic edges)
export function createNaturalRockGeometry(): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(1.0, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = 0.78 + 0.3 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.9 - x * 1.7);
    x *= 1.15 * n;
    z *= 0.96 * n;
    y = y < -0.15 ? -0.12 : y * 0.72 * n;
    pos.setXYZ(i, x, y + 0.12, z);
  }
  g.computeVertexNormals();
  return g;
}

// Ultra-light crossed wild grass tuft geometry (18 triangles per tuft -> 350+ tufts in 1 GPU draw call!)
export function createWildGrassGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.PlaneGeometry(0.46, 0.56, 1, 2);
    const pos = blade.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 0.28; // pivot at ground y = 0
      const taper = 1 - (y / 0.56) * 0.75;
      const bend = (y / 0.56) * (y / 0.56) * 0.14;
      pos.setXYZ(i, x * taper, y, bend);
    }
    blade.rotateY((b / 3) * Math.PI);
    blade.computeVertexNormals();
    parts.push(blade.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// Detailed Abandoned Weathered City Transit Bus (matching visual reference left flank)
export function createAbandonedBusModel(): THREE.Group {
  const root = new THREE.Group();
  const hullMat = makeMat('#3a4a54', 0.82, 0.24);
  const stripeMat = makeMat('#9e7432', 0.84, 0.18);
  const rustMat = makeMat('#4c2c1f', 0.92, 0.28);
  const darkMat = makeMat('#16191d', 0.88, 0.25);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1b2630',
    roughness: 0.22,
    metalness: 0.2,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.68,
  });

  // Main chassis & lower skirt
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.12, 10.6), hullMat);
  lower.position.set(0, 1.05, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  root.add(lower);

  // Faded municipal ochre side stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.69, 0.28, 10.52), stripeMat);
  stripe.position.set(0, 1.38, 0);
  root.add(stripe);

  // Rusted lower rocker patches
  const rustBand = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.34, 10.4), rustMat);
  rustBand.position.set(0, 0.66, 0);
  root.add(rustBand);

  // Recessed interior cabin dark core
  const interior = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.24, 10.1), darkMat);
  interior.position.set(0, 2.22, 0);
  root.add(interior);

  // Window pillars along both sides (some windows broken out for apocalyptic grit)
  for (let i = -4; i <= 4; i++) {
    const zPos = i * 1.24;
    [-1.29, 1.29].forEach((xPos) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.22, 0.18), hullMat);
      pillar.position.set(xPos, 2.22, zPos);
      pillar.castShadow = true;
      root.add(pillar);
    });
    // Intact dusty glass on alternating bays
    if (i < 4 && (i + 5) % 3 !== 0) {
      [-1.28, 1.28].forEach((xPos) => {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.08, 1.06), glassMat);
        pane.position.set(xPos, 2.22, zPos + 0.62);
        root.add(pane);
      });
    }
  }

  // Roof deck & twin weathered AC units
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.26, 10.68), rustMat);
  roof.position.set(0, 2.94, 0);
  roof.castShadow = true;
  root.add(roof);

  [-2.2, 2.1].forEach((zPos) => {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 1.85), darkMat);
    ac.position.set(0, 3.22, zPos);
    ac.castShadow = true;
    root.add(ac);
  });

  // Heavy bumpers & front destination headboard
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.32, 0.28), darkMat);
  frontBumper.position.set(0, 0.56, 5.38);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.32, 0.28), darkMat);
  rearBumper.position.set(0, 0.56, -5.38);
  const destBox = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 0.14), darkMat);
  destBox.position.set(0, 2.74, 5.31);
  root.add(frontBumper, rearBumper, destBox);

  // 4 weathered bus tires
  const tireGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.34, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = makeMat('#585e64', 0.6, 0.55);
  const wheelCoords: [number, number][] = [
    [-1.26, 3.2],
    [1.26, 3.2],
    [-1.26, -3.1],
    [1.26, -3.1],
  ];
  for (const [wx, wz] of wheelCoords) {
    const tire = new THREE.Mesh(tireGeo, darkMat);
    tire.position.set(wx, 0.54, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.54, wz);
    root.add(tire, rim);
  }

  // Slight collapsed-suspension tilt for authentic abandoned look
  root.rotation.z = 0.035;
  return root;
}

// Detailed Rusted Abandoned Wrecked Sedan (matching visual reference right flank)
export function createRustedWreckCarModel(bodyColor = '#6b2722'): THREE.Group {
  const root = new THREE.Group();
  const bodyMat = makeMat(bodyColor, 0.85, 0.32);
  const rustMat = makeMat('#42251c', 0.94, 0.22);
  const darkMat = makeMat('#181b1f', 0.9, 0.25);

  // Sculpted lower body
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.64, 4.35), bodyMat);
  lower.position.set(0, 0.62, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  root.add(lower);

  // Dented slightly-ajar rusted hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 1.38), rustMat);
  hood.position.set(0, 0.99, 1.36);
  hood.rotation.x = -0.09;
  hood.castShadow = true;
  root.add(hood);

  // Roof cabin frame
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.58, 2.02), bodyMat);
  cabin.position.set(0, 1.2, -0.22);
  cabin.castShadow = true;
  root.add(cabin);

  // Hollowed dark window openings
  const winVoid = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.44, 1.72), darkMat);
  winVoid.position.set(0, 1.2, -0.22);
  root.add(winVoid);

  // Flat tires
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12);
  tireGeo.rotateZ(Math.PI / 2);
  [
    [-0.92, 1.34],
    [0.92, 1.34],
    [-0.92, -1.32],
    [0.92, -1.32],
  ].forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(tireGeo, darkMat);
    tire.position.set(wx, 0.32, wz);
    root.add(tire);
  });

  root.rotation.z = -0.04;
  return root;
}

// Architectural "+ HOSPITAL" Facade Signboard (matching reference St. Mercy Hospital)
export function createHospitalSignModel(signTexture: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 2.6, 0.32),
    new THREE.MeshStandardMaterial({
      map: signTexture,
      roughness: 0.72,
      metalness: 0.14,
    })
  );
  board.castShadow = true;
  g.add(board);
  return g;
}

// Organic Creeping Vine / Ivy Overgrowth Cluster for ruined hospital & building ledges
export function createVineClusterModel(): THREE.Group {
  const g = new THREE.Group();
  const vineMat = new THREE.MeshStandardMaterial({
    color: '#2f4524',
    roughness: 0.88,
    metalness: 0.02,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#3f5a2d',
    roughness: 0.86,
    metalness: 0.02,
  });

  for (let i = 0; i < 7; i++) {
    const rx = (i - 3) * 0.65;
    const drop = 1.6 + (i % 3) * 1.15;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx, 0, 0),
      new THREE.Vector3(rx + 0.18, -drop * 0.35, 0.12),
      new THREE.Vector3(rx - 0.14, -drop * 0.72, 0.08),
      new THREE.Vector3(rx + 0.08, -drop, 0.04),
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.045, 5, false), vineMat);
    g.add(stem);

    for (let k = 0; k < 4; k++) {
      const t = 0.2 + k * 0.24;
      const pt = curve.getPoint(t);
      const tuft = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24 + (k % 2) * 0.1, 0), leafMat);
      tuft.scale.set(1.2, 0.75, 0.65);
      tuft.position.copy(pt);
      g.add(tuft);
    }
  }
  return g;
}

export interface SupplyAirdropRig {
  root: THREE.Group;
  crateGroup: THREE.Group;
  canopyGroup: THREE.Group;
  flareBeam: THREE.Mesh;
  flareLight: THREE.PointLight | null;
}

/** Military Emergency Tactical Air-Drop Crate + Parachute Canopy + Emerald Signal Flare */
export function createSupplyAirdropModel(allowPointLight = true): SupplyAirdropRig {
  const root = new THREE.Group();
  const crateGroup = new THREE.Group();
  root.add(crateGroup);

  const oliveMat = makeMat('#3b4a33', 0.68, 0.25);
  const frameMat = makeMat('#1f262e', 0.42, 0.72);
  const accentMat = makeMat('#f59e0b', 0.45, 0.2);
  const nylonMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  // Heavy-duty military drop crate
  const crateBody = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.68, 0.78), oliveMat);
  crateBody.position.y = 0.36;
  crateBody.castShadow = true;
  crateBody.receiveShadow = true;
  crateGroup.add(crateBody);

  // Reinforced steel lid & corner rails
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.1, 0.84), frameMat);
  lid.position.y = 0.72;
  lid.castShadow = true;
  crateGroup.add(lid);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.09, 0.8), accentMat);
  stripe.position.y = 0.48;
  crateGroup.add(stripe);

  [-0.36, 0.36].forEach((lx) => {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.82), SHARED_STEEL_MAT);
    latch.position.set(lx, 0.62, 0);
    crateGroup.add(latch);
  });

  // Signal Flare Canister on top + Vertical Emerald Beacon Beam
  const flareBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 0.22, 10),
    makeMat('#10b981', 0.25, 0.2, '#34d399', 1.6)
  );
  flareBody.position.set(0.32, 0.84, 0.2);
  crateGroup.add(flareBody);

  const flareBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.28, 28, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  flareBeam.position.set(0.32, 14.8, 0.2);
  crateGroup.add(flareBeam);

  let flareLight: THREE.PointLight | null = null;
  if (allowPointLight) {
    flareLight = new THREE.PointLight(0x34d399, 5.5, 16, 1.5);
    flareLight.position.set(0.32, 1.4, 0.2);
    crateGroup.add(flareLight);
  }

  // Parachute Canopy & Suspension Lines
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 0.76, 0);
  crateGroup.add(canopyGroup);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.44),
    nylonMat
  );
  dome.position.y = 2.85;
  canopyGroup.add(dome);

  const cordMat = makeMat('#475569', 0.7, 0.3);
  [
    [-0.48, -0.35, -1.3, -0.95],
    [0.48, -0.35, 1.3, -0.95],
    [-0.48, 0.35, -1.3, 0.95],
    [0.48, 0.35, 1.3, 0.95],
  ].forEach(([x0, z0, x1, z1]) => {
    const start = new THREE.Vector3(x0, 0, z0);
    const end = new THREE.Vector3(x1, 3.15, z1);
    const len = start.distanceTo(end);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 5), cordMat);
    cord.position.copy(start).lerp(end, 0.5);
    cord.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      end.clone().sub(start).normalize()
    );
    canopyGroup.add(cord);
  });

  return { root, crateGroup, canopyGroup, flareBeam, flareLight };
}

