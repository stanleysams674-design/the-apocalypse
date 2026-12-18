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
}

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  steeringWheel: THREE.Group;
  dashboardGroup: THREE.Group;
  windshieldMesh: THREE.Mesh;
  interiorCamAnchor: THREE.Vector3;
  driverSeat: THREE.Vector3;
  passengerSeats: THREE.Vector3[];
  headlights: THREE.SpotLight[];
  headlightGlows: THREE.Mesh[];
  sirenBar?: THREE.Mesh;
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
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.03,
    sheen: 0.45,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color('#9ca3af'),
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
  if (shared?.contactShadow) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({
        map: shared.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.54,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    root.add(shadow);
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
  };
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
  };
}

// Sculpted multi-spoke automotive wheel assembly (tire + recessed alloy rim + spokes + brake disc)
function createRealisticWheel(radius: number, width: number): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireMat = makeMat('#141619', 0.88, 0.06);
  const rimMat = makeMat('#9ca3af', 0.26, 0.86);
  const brakeMat = makeMat('#475569', 0.45, 0.78);

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheelGroup.add(tire);

  // Sidewall torus lip for rounded rubber shoulder
  [-width * 0.42, width * 0.42].forEach((ox) => {
    const wall = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.76, radius * 0.22, 8, 20),
      tireMat
    );
    wall.rotation.y = Math.PI / 2;
    wall.position.x = ox;
    wheelGroup.add(wall);
  });

  // Recessed alloy wheel barrel
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.92, 16),
    brakeMat
  );
  rim.rotation.z = Math.PI / 2;
  wheelGroup.add(rim);

  // 5-Spoke alloy wheel faces on both sides
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.02, radius * 0.96, radius * 0.14),
      rimMat
    );
    spoke.rotation.x = (i / 5) * Math.PI;
    wheelGroup.add(spoke);
  }

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width * 1.06, 10),
    rimMat
  );
  hub.rotation.z = Math.PI / 2;
  wheelGroup.add(hub);

  return wheelGroup;
}

// Sculpted contoured 3D drivable vehicles using beveled ExtrudeGeometry automotive profiles!
export function createVehicleModel(type: VehicleType, isSoftwareGl: boolean): VehicleRig {
  const root = new THREE.Group();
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
      profile: [number, number][]; // (z_from_center, y_above_ground)
      windshieldZ: number;
      windshieldY: number;
      windshieldAngle: number;
      roofY: number;
    }
  > = {
    sedan: {
      bodyColor: '#475569',
      accent: '#181c22',
      w: 1.92,
      l: 4.5,
      wheelR: 0.37,
      profile: [
        [-2.25, 0.36],
        [-2.2, 0.95],
        [-1.45, 1.02],
        [-0.95, 1.48],
        [0.48, 1.5],
        [1.15, 1.04],
        [2.12, 0.94],
        [2.25, 0.64],
        [2.22, 0.34],
      ],
      windshieldZ: 0.85,
      windshieldY: 1.28,
      windshieldAngle: -0.62,
      roofY: 1.5,
    },
    pickup: {
      bodyColor: '#6f2916',
      accent: '#1f2126',
      w: 2.12,
      l: 5.1,
      wheelR: 0.45,
      profile: [
        [-2.55, 0.46],
        [-2.52, 1.18],
        [-0.75, 1.18],
        [-0.65, 1.82],
        [0.62, 1.82],
        [1.22, 1.24],
        [2.4, 1.16],
        [2.55, 0.78],
        [2.5, 0.44],
      ],
      windshieldZ: 0.94,
      windshieldY: 1.54,
      windshieldAngle: -0.52,
      roofY: 1.82,
    },
    van: {
      bodyColor: '#b8b5ae',
      accent: '#272f3b',
      w: 2.14,
      l: 5.2,
      wheelR: 0.42,
      profile: [
        [-2.6, 0.42],
        [-2.55, 2.04],
        [1.18, 2.06],
        [1.76, 1.32],
        [2.52, 1.16],
        [2.6, 0.68],
        [2.56, 0.4],
      ],
      windshieldZ: 1.48,
      windshieldY: 1.68,
      windshieldAngle: -0.45,
      roofY: 2.06,
    },
    offroad: {
      bodyColor: '#364d21',
      accent: '#16181c',
      w: 2.18,
      l: 4.7,
      wheelR: 0.5,
      profile: [
        [-2.32, 0.54],
        [-2.25, 1.3],
        [-1.95, 1.92],
        [0.6, 1.94],
        [1.1, 1.32],
        [2.24, 1.24],
        [2.36, 0.85],
        [2.3, 0.52],
      ],
      windshieldZ: 0.86,
      windshieldY: 1.64,
      windshieldAngle: -0.42,
      roofY: 1.94,
    },
    emergency: {
      bodyColor: '#d8dee6',
      accent: '#991b1b',
      w: 2.24,
      l: 5.6,
      wheelR: 0.46,
      profile: [
        [-2.8, 0.46],
        [-2.78, 2.28],
        [0.82, 2.28],
        [0.92, 1.95],
        [1.56, 1.95],
        [2.02, 1.32],
        [2.72, 1.2],
        [2.8, 0.72],
        [2.75, 0.44],
      ],
      windshieldZ: 1.82,
      windshieldY: 1.64,
      windshieldAngle: -0.48,
      roofY: 2.28,
    },
  };

  const s = spec[type];

  // Weathered clearcoat automotive paint
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: s.bodyColor,
    roughness: 0.36,
    metalness: 0.42,
    clearcoat: 0.65,
    clearcoatRoughness: 0.32,
  });
  const trimMat = makeMat(s.accent, 0.58, 0.36);
  const darkChrome = makeMat('#475569', 0.24, 0.88);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0c1520',
    roughness: 0.08,
    metalness: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  // Extrude true contoured side-silhouette along X
  const shape = new THREE.Shape();
  s.profile.forEach(([pz, py], idx) => {
    if (idx === 0) shape.moveTo(pz, py);
    else shape.lineTo(pz, py);
  });
  shape.closePath();

  const extrudeDepth = s.w - 0.16;
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 4,
  });
  // Rotate so profile X (which holds Z length) maps to world +Z, and extrude depth maps across X
  bodyGeo.translate(0, 0, -extrudeDepth / 2);
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // Angled reflective windshield glass pane
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(s.w * 0.84, 0.72), glassMat);
  ws.position.set(0, s.windshieldY, s.windshieldZ + 0.02);
  ws.rotation.x = s.windshieldAngle;
  root.add(ws);

  // Side cabin window strips
  const sideWinL = type === 'van' ? 2.4 : type === 'pickup' ? 1.25 : 1.85;
  const sideWinZ = type === 'pickup' ? 0.05 : -0.1;
  [-s.w * 0.5 - 0.012, s.w * 0.5 + 0.012].forEach((wx) => {
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(sideWinL, 0.46), glassMat);
    sw.position.set(wx, s.roofY - 0.34, sideWinZ);
    sw.rotation.y = wx > 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(sw);
  });

  // Side wing mirrors
  [-s.w * 0.54, s.w * 0.54].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.12, 4, 8), trimMat);
    mirror.rotation.z = Math.PI / 2;
    mirror.position.set(mx, s.windshieldY - 0.14, s.windshieldZ + 0.12);
    root.add(mirror);
  });

  // Front radiator grille + heavy offroad/bumper bullbar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.62, 0.34, 0.12), trimMat);
  grille.position.set(0, s.wheelR + 0.34, s.l * 0.5 + 0.03);
  root.add(grille);

  const frontBumper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, s.w * 0.92, 6, 10),
    trimMat
  );
  frontBumper.rotation.z = Math.PI / 2;
  frontBumper.position.set(0, s.wheelR + 0.08, s.l * 0.5 + 0.08);
  root.add(frontBumper);

  const rearBumper = frontBumper.clone();
  rearBumper.position.set(0, s.wheelR + 0.08, -s.l * 0.5 - 0.06);
  root.add(rearBumper);

  // Dark wheel arch fender flares + steerable front wheel pivots
  const wheelCoords: [number, number, number, boolean][] = [
    [-s.w * 0.48, s.wheelR, s.l * 0.31, true],
    [s.w * 0.48, s.wheelR, s.l * 0.31, true],
    [-s.w * 0.48, s.wheelR, -s.l * 0.31, false],
    [s.w * 0.48, s.wheelR, -s.l * 0.31, false],
  ];

  for (const [wx, wy, wz, isFront] of wheelCoords) {
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(s.wheelR * 1.14, 0.055, 8, 16, Math.PI),
      trimMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(wx > 0 ? s.w * 0.5 : -s.w * 0.5, wy, wz);
    root.add(arch);

    const wheel = createRealisticWheel(s.wheelR, 0.32);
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

  // --- 3D INTERIOR COCKPIT DASHBOARD & ROTATING STEERING WHEEL (shown in Interior Camera Mode) ---
  const dashboardGroup = new THREE.Group();
  const dashMat = makeMat('#161a20', 0.72, 0.18);
  const clusterGlowMat = makeMat('#22d3ee', 0.2, 0.1, '#0ea5e9', 1.35);
  const wheelRimMat = makeMat('#111418', 0.55, 0.25);

  const dashY = s.windshieldY - 0.18;
  const dashZ = s.windshieldZ + 0.08;
  const driverX = 0.42; // Left-hand drive when vehicle faces +Z (+X is driver left when looking +Z!)

  // Sculpted upper dashboard cowl
  const dashBody = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.86, 0.24, 0.56), dashMat);
  dashBody.position.set(0, dashY - 0.08, dashZ);
  dashboardGroup.add(dashBody);

  // Instrument cluster visor + glowing digital speedometer dials
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), dashMat);
  binnacle.position.set(driverX, dashY + 0.06, dashZ - 0.04);
  dashboardGroup.add(binnacle);

  [-0.1, 0.1].forEach((gx) => {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), clusterGlowMat);
    dial.rotation.y = Math.PI;
    dial.position.set(driverX + gx, dashY + 0.06, dashZ - 0.162);
    dashboardGroup.add(dial);
  });

  // Center infotainment / tactical GPS bezel
  const navScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.14),
    makeMat('#0f172a', 0.2, 0.1, '#10b981', 0.65)
  );
  navScreen.rotation.y = Math.PI;
  navScreen.position.set(0, dashY + 0.03, dashZ - 0.285);
  dashboardGroup.add(navScreen);

  // Left & Right A-Pillars + Rearview Mirror framing the interior driver view
  [-s.w * 0.42, s.w * 0.42].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.72, 8), dashMat);
    pillar.position.set(px, dashY + 0.34, dashZ - 0.12);
    pillar.rotation.x = s.windshieldAngle * 0.85;
    dashboardGroup.add(pillar);
  });

  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.03), dashMat);
  mirror.position.set(0, s.roofY - 0.12, dashZ - 0.18);
  dashboardGroup.add(mirror);

  // Rotating 3D Tactical Steering Wheel assembly
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(driverX, dashY + 0.08, dashZ - 0.36);
  steeringWheel.rotation.x = 0.32;

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 8, 24), wheelRimMat);
  steeringWheel.add(rim);
  const topStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.044, 0.044),
    makeMat('#dc2626', 0.4, 0.1)
  );
  topStripe.position.set(0, 0.17, 0);
  steeringWheel.add(topStripe);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.045, 12), dashMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);

  // 3 spokes
  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.026, 0.02), darkChrome);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.02), darkChrome);
  spokeV.position.set(0, -0.08, 0);
  steeringWheel.add(spokeH, spokeV);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.3, 10), dashMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(driverX, dashY + 0.04, dashZ - 0.22);
  dashboardGroup.add(column);
  dashboardGroup.add(steeringWheel);

  dashboardGroup.visible = false; // Enabled automatically in Interior Camera mode!
  root.add(dashboardGroup);

  const interiorCamAnchor = new THREE.Vector3(driverX, dashY + 0.34, dashZ - 0.62);
  const driverSeat = new THREE.Vector3(
    driverX,
    type === 'pickup' ? 0.95 : s.roofY - 0.62,
    type === 'pickup' ? 0.05 : dashZ - 0.55
  );

  // Crew Passenger Seat Anchors (visible crew & multiplayer teammates riding shotgun / rear / truck bed)
  const passengerSeats: THREE.Vector3[] =
    type === 'pickup'
      ? [
          new THREE.Vector3(-0.42, 0.95, 0.05),
          new THREE.Vector3(0.45, 1.24, -1.35),
          new THREE.Vector3(-0.45, 1.24, -1.35),
          new THREE.Vector3(0, 1.24, -1.95),
        ]
      : [
          new THREE.Vector3(-0.42, s.roofY - 0.62, dashZ - 0.55),
          new THREE.Vector3(0.42, s.roofY - 0.62, dashZ - 1.35),
          new THREE.Vector3(-0.42, s.roofY - 0.62, dashZ - 1.35),
        ];

  // Type-specific authentic survival equipment
  if (type === 'pickup') {
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.84, 0.08, 1.72), trimMat);
    bedLiner.position.set(0, 1.22, -1.62);
    root.add(bedLiner);
    // Rollbar behind cab
    const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.042, 8, 16, Math.PI), darkChrome);
    rollBar.position.set(0, 1.2, -0.78);
    root.add(rollBar);
  }

  if (type === 'offroad') {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.78, 0.08, 2.0), trimMat);
    rack.position.set(0, s.roofY + 0.09, -0.45);
    root.add(rack);
    // Rear-mounted spare tire
    const spare = createRealisticWheel(s.wheelR * 0.9, 0.26);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.2, -s.l * 0.5 - 0.14);
    root.add(spare);
  }

  let sirenBar: THREE.Mesh | undefined;
  if (type === 'emergency') {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(s.w * 1.02, 0.24, s.l * 0.94), trimMat);
    stripe.position.set(0, 1.02, -0.04);
    root.add(stripe);

    sirenBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.1, 1.15, 6, 10),
      makeMat('#ef4444', 0.2, 0.2, '#ef4444', 1.6)
    );
    sirenBar.rotation.z = Math.PI / 2;
    sirenBar.position.set(0, s.roofY + 0.14, 0.6);
    root.add(sirenBar);
  }

  // Recessed dual Headlight lenses & Taillights
  const hlMat = makeMat('#fef3c7', 0.15, 0.2, '#fef08a', 1.0);
  const tlMat = makeMat('#dc2626', 0.15, 0.2, '#dc2626', 1.0);

  [-s.w * 0.36, s.w * 0.36].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12), hlMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(lx, s.wheelR + 0.38, s.l * 0.5 + 0.04);
    root.add(hl);
    headlightGlows.push(hl);

    const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.16, 4, 8), tlMat);
    tl.rotation.z = Math.PI / 2;
    tl.position.set(lx, s.wheelR + 0.42, -s.l * 0.5 - 0.03);
    root.add(tl);

    // Keep emissive headlight lens glow without spawning 10 expensive global SpotLights in daylight
  });

  return {
    root,
    wheels,
    frontWheelPivots,
    steeringWheel,
    dashboardGroup,
    windshieldMesh: ws,
    interiorCamAnchor,
    driverSeat,
    passengerSeats,
    headlights,
    headlightGlows,
    sirenBar,
  };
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

