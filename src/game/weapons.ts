import * as THREE from 'three';
import { WEAPON_COSMETICS } from './data';
import { WeaponCategory, WeaponCosmeticId } from './types';

export interface WeaponModelRig {
  root: THREE.Group;
  category: WeaponCategory;
  slideOrBolt: THREE.Object3D;
  magazine: THREE.Object3D;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  /** Default slide Z for recoil blowback */
  slideRestZ: number;
  /** Default magazine Y for reload drop/insert animation */
  magRestY: number;
  /** Default magazine Z */
  magRestZ: number;
}

// Procedural knurled grip / brushed gunmetal normal map (shared once)
let cachedMetalNormal: THREE.CanvasTexture | null = null;
function getGunmetalNormalMap(): THREE.CanvasTexture {
  if (cachedMetalNormal) return cachedMetalNormal;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const shade = 122 + Math.floor(Math.random() * 14);
    ctx.fillStyle = `rgb(${shade}, 128, 255)`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  cachedMetalNormal = tex;
  return tex;
}

function makeMuzzleFlash(): THREE.Group {
  const g = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#f97316',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#fffbeb',
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // White-hot barrel throat flash
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), coreMat);
  core.scale.set(1, 1, 2.5);
  core.position.z = 0.05;
  g.add(core);

  // Forward propellant shock cone
  const coneGeo = new THREE.ConeGeometry(0.058, 0.28, 7, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 0.14);
  const shockCone = new THREE.Mesh(coneGeo, flameOuterMat);
  g.add(shockCone);

  // Star-burst radial muzzle blast fins
  const finGeo = new THREE.ConeGeometry(0.052, 0.22, 5);
  finGeo.rotateX(Math.PI / 2);
  finGeo.translate(0, 0, 0.1);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, flashMat);
    fin.rotation.z = (i * Math.PI) / 4;
    fin.scale.set(0.36, 1.38, 1);
    g.add(fin);
  }

  g.visible = false;
  return g;
}

function addPicatinnyRail(
  parent: THREE.Object3D,
  length: number,
  y: number,
  zCenter: number,
  mat: THREE.Material
) {
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, length), mat);
  railBase.position.set(0, y, zCenter);
  parent.add(railBase);

  const teeth = Math.max(3, Math.floor(length / 0.022));
  const toothGeo = new THREE.BoxGeometry(0.028, 0.005, 0.01);
  for (let i = 0; i < teeth; i++) {
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0, y + 0.005, zCenter - length * 0.45 + (i / Math.max(1, teeth - 1)) * length * 0.9);
    parent.add(t);
  }
}

function buildReflexOptic(metalMat: THREE.Material, lensMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.072), metalMat);
  g.add(base);

  const hood = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 14, Math.PI * 1.45), metalMat);
  hood.rotation.z = -Math.PI * 0.22;
  hood.position.set(0, 0.024, 0);
  g.add(hood);

  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.015, 12), lensMat);
  glass.position.set(0, 0.024, 0.008);
  g.add(glass);

  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.0022, 6, 6),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  dot.position.set(0, 0.024, 0.005);
  g.add(dot);
  return g;
}

function buildMagnifiedScope(metalMat: THREE.Material, lensMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Scope rings
  [-0.048, 0.048].forEach((rz) => {
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.03, 0.016), metalMat);
    mount.position.set(0, 0.014, rz);
    g.add(mount);
  });

  // Tapered LatheGeometry optical tube
  const pts = [
    new THREE.Vector2(0.02, -0.115),
    new THREE.Vector2(0.02, -0.075),
    new THREE.Vector2(0.014, -0.058),
    new THREE.Vector2(0.014, 0.058),
    new THREE.Vector2(0.024, 0.088),
    new THREE.Vector2(0.024, 0.135),
  ];
  const tubeGeo = new THREE.LatheGeometry(pts, 16);
  tubeGeo.rotateX(Math.PI / 2);
  const tube = new THREE.Mesh(tubeGeo, metalMat);
  tube.position.set(0, 0.038, 0);
  g.add(tube);

  // Elevation & windage adjustment turrets
  const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 10), metalMat);
  turretTop.position.set(0, 0.056, 0);
  g.add(turretTop);

  const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 10), metalMat);
  turretSide.rotation.z = Math.PI / 2;
  turretSide.position.set(0.018, 0.038, 0);
  g.add(turretSide);

  // Objective & ocular blue-coated glass lenses
  const frontLens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 14), lensMat);
  frontLens.position.set(0, 0.038, 0.136);
  g.add(frontLens);

  const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.017, 14), lensMat);
  rearLens.rotation.y = Math.PI;
  rearLens.position.set(0, 0.038, -0.116);
  g.add(rearLens);

  return g;
}

function buildErgonomicGrip(mat: THREE.Material, scale = 1): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.044 * scale, 0);
  shape.lineTo(0.032 * scale, -0.105 * scale);
  shape.quadraticCurveTo(0.022 * scale, -0.125 * scale, -0.012 * scale, -0.12 * scale);
  shape.lineTo(-0.022 * scale, -0.105 * scale);
  shape.lineTo(-0.008 * scale, -0.012 * scale);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026 * scale,
    bevelEnabled: true,
    bevelThickness: 0.005 * scale,
    bevelSize: 0.004 * scale,
    bevelSegments: 2,
  });
  geo.translate(-0.015 * scale, 0, -0.013 * scale);
  geo.rotateY(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Builds a high-detail composite 8-14 part PBR 3D fictional weapon model
 * oriented with barrel pointing along +Z and grip near origin (0,0,0).
 */
export function createDetailedWeaponModel(
  category: WeaponCategory,
  cosmeticId: WeaponCosmeticId = 'matte_black',
  tier = 1
): WeaponModelRig {
  const root = new THREE.Group();
  const cos = WEAPON_COSMETICS.find((c) => c.id === cosmeticId) || WEAPON_COSMETICS[0];
  const normalMap = getGunmetalNormalMap();

  const primaryMetal = new THREE.MeshPhysicalMaterial({
    color: cos.primaryColor,
    metalness: cos.metalness,
    roughness: cos.roughness,
    clearcoat: cos.id === 'gold_carbon' || cos.id === 'crimson_ops' ? 0.5 : 0.15,
    clearcoatRoughness: 0.35,
    normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });

  const darkSteel = new THREE.MeshPhysicalMaterial({
    color: '#1b2026',
    metalness: 0.88,
    roughness: 0.28,
    normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
  });

  const polymerMat = new THREE.MeshStandardMaterial({
    color: cos.secondaryColor,
    metalness: 0.08,
    roughness: 0.8,
  });

  const accentMetal = new THREE.MeshStandardMaterial({
    color: cos.accentColor,
    metalness: 0.78,
    roughness: 0.26,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    color: '#4a2e1d',
    metalness: 0.05,
    roughness: 0.68,
  });

  const opticLensMat = new THREE.MeshPhysicalMaterial({
    color: '#0e3a5c',
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.75,
  });

  const tritiumMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });

  let slideOrBolt: THREE.Object3D = new THREE.Group();
  let magazine: THREE.Object3D = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();
  const muzzleFlash = makeMuzzleFlash();

  let slideRestZ = 0;
  let magRestY = -0.07;
  let magRestZ = 0.14;

  if (category === 'sidearm') {
    // --- K9-VEKTOR TACTICAL SIDEARM ---
    const grip = buildErgonomicGrip(polymerMat, 0.94);
    grip.position.set(0, 0.01, -0.005);
    root.add(grip);

    // Lower polymer frame + dust cover rail
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.21), polymerMat);
    frame.position.set(0, 0.022, 0.085);
    root.add(frame);

    // Trigger guard & trigger
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.028, 0.02),
      new THREE.Vector3(0, -0.034, 0.068),
      new THREE.Vector3(0, 0.01, 0.082),
    ]);
    root.add(new THREE.Mesh(new THREE.TubeGeometry(guardCurve, 8, 0.004, 6, false), polymerMat));
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), accentMetal);
    trigger.position.set(0, -0.006, 0.048);
    trigger.rotation.x = 0.28;
    root.add(trigger);

    // Animated chamfered metal slide
    const slideGroup = new THREE.Group();
    const slideShape = new THREE.Shape();
    slideShape.moveTo(-0.016, 0);
    slideShape.lineTo(0.016, 0);
    slideShape.lineTo(0.016, 0.024);
    slideShape.lineTo(0.01, 0.034);
    slideShape.lineTo(-0.01, 0.034);
    slideShape.lineTo(-0.016, 0.024);
    slideShape.closePath();
    const slideGeo = new THREE.ExtrudeGeometry(slideShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    const slideMesh = new THREE.Mesh(slideGeo, primaryMetal);
    slideMesh.position.set(0, 0.03, -0.022);
    slideMesh.castShadow = true;
    slideGroup.add(slideMesh);

    // Rear & front tritium iron sights
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.008), tritiumMat);
    frontSight.position.set(0, 0.068, 0.188);
    slideGroup.add(frontSight);
    [-0.008, 0.008].forEach((sx) => {
      const rs = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.008, 0.008), tritiumMat);
      rs.position.set(sx, 0.068, -0.012);
      slideGroup.add(rs);
    });

    // Tier 2+ micro reflex red-dot mounted on slide
    if (tier >= 2) {
      const microOptic = buildReflexOptic(darkSteel, opticLensMat);
      microOptic.scale.setScalar(0.68);
      microOptic.position.set(0, 0.066, 0.03);
      slideGroup.add(microOptic);
    }

    slideOrBolt = slideGroup;
    slideRestZ = 0;
    root.add(slideGroup);

    // Recessed precision barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.21, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.048, 0.108);
    root.add(barrel);

    // Tier 3 tactical suppressor
    let muzzleZ = 0.22;
    if (tier >= 3) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 14), darkSteel);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.048, 0.28);
      root.add(supp);
      muzzleZ = 0.36;
    }

    // Detachable magazine inside grip
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, tier >= 2 ? 0.13 : 0.105, 0.03),
      darkSteel
    );
    mag.rotation.x = -0.18;
    magRestY = -0.058;
    magRestZ = -0.004;
    mag.position.set(0, magRestY, magRestZ);
    magazine = mag;
    root.add(mag);

    muzzlePoint.position.set(0, 0.048, muzzleZ);
  } else if (category === 'smg') {
    // --- VX-9 SPECTER COMPACT SMG ---
    const grip = buildErgonomicGrip(polymerMat, 0.95);
    grip.position.set(0, 0.005, 0);
    root.add(grip);

    // Contoured angular PDW receiver
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.056, 0.34), primaryMetal);
    upper.position.set(0, 0.05, 0.12);
    upper.castShadow = true;
    root.add(upper);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.26), polymerMat);
    lower.position.set(0, 0.015, 0.09);
    root.add(lower);

    addPicatinnyRail(root, 0.28, 0.08, 0.13, darkSteel);

    // Collapsible dual-rod PDW shoulder stock
    [-0.016, 0.016].forEach((rx) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.18, 8), darkSteel);
      rod.rotation.x = Math.PI / 2;
      rod.position.set(rx, 0.042, -0.14);
      root.add(rod);
    });
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.022), polymerMat);
    butt.position.set(0, 0.025, -0.23);
    root.add(butt);

    // Angled foregrip
    const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.075, 10), polymerMat);
    foregrip.rotation.x = 0.25;
    foregrip.position.set(0, -0.024, 0.23);
    root.add(foregrip);

    // Charging handle / bolt
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.012, 0.036), accentMetal);
    slideRestZ = 0.19;
    bolt.position.set(0, 0.056, slideRestZ);
    slideOrBolt = bolt;
    root.add(bolt);

    // Barrel + compensator or Tier 3 suppressor
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, 0.34);
    root.add(barrel);

    let muzzleZ = 0.43;
    if (tier >= 3) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.17, 14), darkSteel);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.05, 0.46);
      root.add(supp);
      muzzleZ = 0.56;
    }

    // Reflex optic (standard on Tier 2+, iron ring on Tier 1)
    if (tier >= 2) {
      const optic = buildReflexOptic(darkSteel, opticLensMat);
      optic.position.set(0, 0.088, 0.09);
      root.add(optic);
    } else {
      const frontPost = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.003, 6, 12), darkSteel);
      frontPost.position.set(0, 0.098, 0.26);
      root.add(frontPost);
    }

    // High-capacity angled stick magazine
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, tier >= 2 ? 0.22 : 0.175, 0.036),
      darkSteel
    );
    mag.rotation.x = 0.18;
    magRestY = -0.095;
    magRestZ = 0.135;
    mag.position.set(0, magRestY, magRestZ);
    magazine = mag;
    root.add(mag);

    muzzlePoint.position.set(0, 0.05, muzzleZ);
  } else if (category === 'shotgun') {
    // --- M870-R BREACHER TACTICAL SHOTGUN ---
    const grip = buildErgonomicGrip(polymerMat, 1.0);
    grip.position.set(0, 0.005, 0);
    root.add(grip);

    // Heavy machined steel receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.26), primaryMetal);
    receiver.position.set(0, 0.048, 0.1);
    receiver.castShadow = true;
    root.add(receiver);

    // Ejection port accent
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.075), accentMetal);
    port.position.set(0, 0.054, 0.11);
    root.add(port);

    // Contoured shoulder stock with rubber recoil pad
    const stockShape = new THREE.Shape();
    stockShape.moveTo(0, 0.068);
    stockShape.lineTo(-0.29, 0.052);
    stockShape.lineTo(-0.3, -0.078);
    stockShape.lineTo(-0.04, 0.005);
    stockShape.closePath();
    const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    stockGeo.translate(0, 0, -0.018);
    stockGeo.rotateY(Math.PI / 2);
    const stock = new THREE.Mesh(stockGeo, cosmeticId === 'matte_black' ? woodMat : polymerMat);
    stock.position.set(0, 0, -0.025);
    root.add(stock);

    // Upper heavy-wall barrel + ventilated heat shield + underbarrel tubular magazine
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.56, 14), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.066, 0.49);
    barrel.castShadow = true;
    root.add(barrel);

    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.48, 12), primaryMetal);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, 0.032, 0.45);
    root.add(magTube);

    // Ribbed pump forend (animates back and forth on firing!)
    const pumpGroup = new THREE.Group();
    const pumpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.19, 12), polymerMat);
    pumpBody.rotation.x = Math.PI / 2;
    pumpGroup.add(pumpBody);
    for (let r = -3; r <= 3; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0245, 0.003, 6, 12), accentMetal);
      rib.position.z = r * 0.022;
      pumpGroup.add(rib);
    }
    slideRestZ = 0.4;
    pumpGroup.position.set(0, 0.032, slideRestZ);
    slideOrBolt = pumpGroup;
    root.add(pumpGroup);

    // Side-saddle tactical shell carrier (acts as animated magazine visual)
    const shellHolder = new THREE.Group();
    const shellMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.9, roughness: 0.25 });
    for (let s = 0; s < 5; s++) {
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.048, 8), shellMat);
      sh.position.set(-0.03, 0, s * 0.022 - 0.044);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 8), brassMat);
      cap.position.set(-0.03, -0.024, s * 0.022 - 0.044);
      shellHolder.add(sh, cap);
    }
    magRestY = 0.048;
    magRestZ = 0.1;
    shellHolder.position.set(0, magRestY, magRestZ);
    magazine = shellHolder;
    root.add(shellHolder);

    // Breacher toothed muzzle choke
    const choke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.05, 10), accentMetal);
    choke.rotation.x = Math.PI / 2;
    choke.position.set(0, 0.066, 0.78);
    root.add(choke);

    if (tier >= 2) {
      addPicatinnyRail(root, 0.16, 0.084, 0.1, darkSteel);
      const optic = buildReflexOptic(darkSteel, opticLensMat);
      optic.position.set(0, 0.092, 0.09);
      root.add(optic);
    }

    muzzlePoint.position.set(0, 0.066, 0.82);
  } else if (category === 'marksman') {
    // --- MK-14 HELIOS PRECISION MARKSMAN RIFLE ---
    const grip = buildErgonomicGrip(polymerMat, 1.02);
    grip.position.set(0, 0.004, 0);
    root.add(grip);

    // Long monolithic upper & lower receiver
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.056, 0.34), primaryMetal);
    upper.position.set(0, 0.052, 0.12);
    upper.castShadow = true;
    root.add(upper);

    // Precision adjustable sniper stock with cheek riser
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.072, 0.28), polymerMat);
    stock.position.set(0, 0.035, -0.18);
    root.add(stock);
    const cheekRiser = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.14), accentMetal);
    cheekRiser.position.set(0, 0.078, -0.16);
    root.add(cheekRiser);

    // Ventilated octagonal handguard
    const handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.36, 8), primaryMetal);
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.054, 0.44);
    handguard.castShadow = true;
    root.add(handguard);

    addPicatinnyRail(root, 0.56, 0.084, 0.28, darkSteel);

    // Magnified long-range sniper optic (always mounted on Marksman!)
    const scope = buildMagnifiedScope(darkSteel, opticLensMat);
    scope.position.set(0, 0.09, 0.12);
    root.add(scope);

    // Folded front bipod legs
    [-0.026, 0.026].forEach((bx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 8), darkSteel);
      leg.rotation.x = Math.PI / 2 - 0.14;
      leg.position.set(bx, 0.015, 0.5);
      root.add(leg);
    });

    // Long fluted match barrel + heavy rectangular muzzle brake (or suppressor on Tier 3)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.34, 14), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.056, 0.74);
    root.add(barrel);

    let muzzleZ = 0.94;
    if (tier >= 3) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 14), darkSteel);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.056, 0.96);
      root.add(supp);
      muzzleZ = 1.07;
    } else {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.065), accentMetal);
      brake.position.set(0, 0.056, 0.91);
      root.add(brake);
    }

    // Animated bolt handle
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.045, 8), accentMetal);
    bolt.rotation.z = Math.PI / 2;
    slideRestZ = 0.1;
    bolt.position.set(0.03, 0.056, slideRestZ);
    slideOrBolt = bolt;
    root.add(bolt);

    // 7.62 box magazine
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, tier >= 2 ? 0.15 : 0.115, 0.072),
      darkSteel
    );
    magRestY = -0.048;
    magRestZ = 0.155;
    mag.position.set(0, magRestY, magRestZ);
    magazine = mag;
    root.add(mag);

    muzzlePoint.position.set(0, 0.056, muzzleZ);
  } else if (category === 'melee') {
    // --- VANGUARD TACTICAL SURVIVAL MACHETE ---
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.16, 10), polymerMat);
    handle.position.set(0, -0.02, 0);
    root.add(handle);

    // Crossguard
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.085), accentMetal);
    guard.position.set(0, 0.065, 0.01);
    root.add(guard);

    // Sculpted beveled steel survival blade
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.018, 0);
    bladeShape.lineTo(0.024, 0);
    bladeShape.lineTo(0.036, 0.36);
    bladeShape.quadraticCurveTo(0.024, 0.48, -0.012, 0.54);
    bladeShape.lineTo(-0.02, 0.38);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0.07, -0.003);
    bladeGeo.rotateY(Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, primaryMetal);
    blade.castShadow = true;
    root.add(blade);

    // Rotate machete forward into natural grip orientation
    root.rotation.x = Math.PI / 2 - 0.18;
    muzzlePoint.position.set(0, 0.52, 0);
  } else {
    // --- M41-X VANGUARD TACTICAL ASSAULT RIFLE ---
    const grip = buildErgonomicGrip(polymerMat, 1.0);
    grip.position.set(0, 0.004, 0);
    root.add(grip);

    // Trigger guard
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.032, 0.018),
      new THREE.Vector3(0, -0.036, 0.072),
      new THREE.Vector3(0, 0.012, 0.088),
    ]);
    root.add(new THREE.Mesh(new THREE.TubeGeometry(guardCurve, 8, 0.0045, 6, false), polymerMat));

    // Upper & lower machined rifle receivers
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.052, 0.28), primaryMetal);
    upper.position.set(0, 0.052, 0.1);
    upper.castShadow = true;
    root.add(upper);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.034, 0.22), darkSteel);
    lower.position.set(0, 0.018, 0.095);
    root.add(lower);

    // Buffer tube + tactical collapsible carbine stock
    const buffer = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 12), darkSteel);
    buffer.rotation.x = Math.PI / 2;
    buffer.position.set(0, 0.054, -0.14);
    root.add(buffer);

    const stockBody = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.105, 0.14), polymerMat);
    stockBody.position.set(0, 0.028, -0.2);
    root.add(stockBody);

    // Quad-rail / M-LOK ventilated handguard shroud
    const handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.3, 8), primaryMetal);
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.054, 0.38);
    handguard.castShadow = true;
    root.add(handguard);

    addPicatinnyRail(root, 0.5, 0.08, 0.26, darkSteel);

    // Vertical tactical foregrip + side laser module
    const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.09, 10), polymerMat);
    foregrip.position.set(0, -0.012, 0.37);
    root.add(foregrip);

    const peq = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.07), polymerMat);
    peq.position.set(0.032, 0.056, 0.42);
    root.add(peq);
    const peqLens = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), tritiumMat);
    peqLens.position.set(0.032, 0.056, 0.456);
    root.add(peqLens);

    // Rifle barrel + flash hider (or suppressor on Tier 3)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.2, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.054, 0.61);
    root.add(barrel);

    let muzzleZ = 0.75;
    if (tier >= 3) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 14), darkSteel);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.054, 0.76);
      root.add(supp);
      muzzleZ = 0.87;
    } else {
      const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.014, 0.055, 8), accentMetal);
      flashHider.rotation.x = Math.PI / 2;
      flashHider.position.set(0, 0.054, 0.72);
      root.add(flashHider);
    }

    // Optics: Tier 1 holographic reflex, Tier 2+ tactical ACOG/reflex upgrade
    const optic = tier >= 2 ? buildReflexOptic(darkSteel, opticLensMat) : buildReflexOptic(primaryMetal, opticLensMat);
    optic.position.set(0, 0.088, 0.11);
    root.add(optic);

    // Animated bolt carrier
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.018, 0.068), accentMetal);
    slideRestZ = 0.12;
    bolt.position.set(0.002, 0.054, slideRestZ);
    slideOrBolt = bolt;
    root.add(bolt);

    // Curved 5.56 tactical magazine
    const magCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, 0),
      new THREE.Vector3(0, -0.065, 0.01),
      new THREE.Vector3(0, tier >= 2 ? -0.175 : -0.145, 0.036),
    ]);
    const magGeo = new THREE.TubeGeometry(magCurve, 8, 0.016, 6, false);
    magGeo.scale(0.72, 1, 1.45);
    const magMesh = new THREE.Mesh(magGeo, darkSteel);
    magRestY = 0.005;
    magRestZ = 0.145;
    magMesh.position.set(0, magRestY, magRestZ);
    magazine = magMesh;
    root.add(magMesh);

    muzzlePoint.position.set(0, 0.054, muzzleZ);
  }

  muzzlePoint.add(muzzleFlash);
  root.add(muzzlePoint);

  return {
    root,
    category,
    slideOrBolt,
    magazine,
    muzzlePoint,
    muzzleFlash,
    slideRestZ,
    magRestY,
    magRestZ,
  };
}

/**
 * Wraps a detailed weapon rig inside a First-Person Viewmodel with realistic
 * gloved forearms/hands positioned naturally in the lower-right camera frame.
 */
export function createFirstPersonViewmodel(
  category: WeaponCategory,
  cosmeticId: WeaponCosmeticId,
  tier: number,
  skinColor: string,
  sleeveColor: string
): {
  container: THREE.Group;
  weaponRig: WeaponModelRig;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
} {
  const container = new THREE.Group();
  const weaponRig = createDetailedWeaponModel(category, cosmeticId, tier);
  // Orient weapon to point away from camera (-Z in Three.js camera space)
  weaponRig.root.rotation.y = Math.PI;
  container.add(weaponRig.root);

  const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.85, metalness: 0.04 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.65, metalness: 0.12 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });

  const buildArm = (isRight: boolean) => {
    const g = new THREE.Group();
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.34, 12), sleeveMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, 0.21);
    g.add(forearm);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.05, 10), skinMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0, 0, 0.04);
    g.add(wrist);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.088), gloveMat);
    palm.position.set(0, 0, -0.01);
    g.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 4, 6), gloveMat);
    thumb.rotation.z = isRight ? 0.65 : -0.65;
    thumb.position.set(isRight ? -0.035 : 0.035, 0.02, -0.025);
    g.add(thumb);
    return g;
  };

  const rightHand = buildArm(true);
  rightHand.position.set(0.018, -0.052, 0.03);
  rightHand.rotation.set(0.18, -0.1, 0);
  container.add(rightHand);

  const leftHand = buildArm(false);
  if (category === 'sidearm') {
    leftHand.position.set(-0.024, -0.06, 0.025);
    leftHand.rotation.set(0.16, 0.24, 0);
  } else if (category === 'melee') {
    leftHand.visible = false;
  } else {
    const supportZ = category === 'shotgun' ? -0.38 : category === 'smg' ? -0.22 : -0.34;
    leftHand.position.set(-0.042, -0.032, supportZ);
    leftHand.rotation.set(0.14, 0.32, 0.2);
  }
  container.add(leftHand);

  return { container, weaponRig, leftHand, rightHand };
}
