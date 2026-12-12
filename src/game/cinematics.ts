import * as THREE from 'three';
import { CHARACTERS } from './data';
import {
  ArticulatedHumanRig,
  createCharacterModel,
  createRustedWreckCarModel,
  equipWeaponOnRig,
  ModelSharedMaps,
} from './models';
import { CharacterCustomization, FacialExpression } from './types';

export interface CinematicSceneContext {
  propGroup: THREE.Group;
  cameoRigs: { id: string; rig: ArticulatedHumanRig; role: string }[];
  smokePuffs: THREE.Mesh[];
  flickerLight?: THREE.PointLight;
  accentLight?: THREE.PointLight;
  baseAccentIntensity: number;
}

export interface CinematicCameraShot {
  camPos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
}

function makeMat(
  color: string | number,
  roughness = 0.78,
  metalness = 0.12,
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

function spawnCameo(
  charId: string,
  customizations: Record<string, CharacterCustomization>,
  maps: ModelSharedMaps,
  pos: [number, number, number],
  rotY: number,
  withWeapon = true
): ArticulatedHumanRig {
  const def = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
  const custom = customizations[def.id] || { outfitIndex: 0, hairIndex: 0, accessoryIndex: 0 };
  const rig = createCharacterModel(def, custom, maps);
  if (withWeapon) {
    equipWeaponOnRig(rig, def.signatureWeapon || 'sidearm', 'matte_black', 1);
  } else {
    rig.weaponMount.visible = false;
  }
  rig.root.position.set(pos[0], pos[1], pos[2]);
  rig.root.rotation.y = rotY;
  return rig;
}

/**
 * Builds the character-specific 3D cinematic environment props and cameos around origin (0,0,0),
 * mounted onto showcaseStageGroup at (-55, 0, 65).
 */
export function buildCharacterCinematicSet(
  characterId: string,
  customizations: Record<string, CharacterCustomization>,
  maps: ModelSharedMaps
): CinematicSceneContext {
  const propGroup = new THREE.Group();
  const cameoRigs: { id: string; rig: ArticulatedHumanRig; role: string }[] = [];
  const smokePuffs: THREE.Mesh[] = [];
  let flickerLight: THREE.PointLight | undefined;
  let accentLight: THREE.PointLight | undefined;
  let baseAccentIntensity = 2.4;

  const concreteMat = makeMat('#30353c', 0.88, 0.08);
  const darkMetal = makeMat('#1f242c', 0.42, 0.78);
  const woodCrateMat = makeMat('#4c3d2d', 0.86, 0.05);
  const sandbagMat = makeMat('#5a5143', 0.94, 0.02);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: '#6b7280',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const addSmokeColumn = (x: number, z: number, count = 4) => {
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.48 + i * 0.18, 10, 8),
        smokeMat
      );
      puff.position.set(x + (i % 2 === 0 ? -0.15 : 0.15), 0.7 + i * 0.75, z);
      puff.userData.baseX = x;
      puff.userData.baseY = 0.7 + i * 0.75;
      puff.userData.phase = i * 1.4;
      propGroup.add(puff);
      smokePuffs.push(puff);
    }
  };

  switch (characterId) {
    case 'swisha': {
      // SWISHA – THE PROTECTOR: Ruined city street, rising smoke, Samantha watching from background cover
      const rubbleL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 1.4), concreteMat);
      rubbleL.position.set(-3.4, 1.4, -3.5);
      rubbleL.rotation.y = 0.22;
      const rubbleR = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, 1.6), concreteMat);
      rubbleR.position.set(3.5, 1.8, -3.9);
      rubbleR.rotation.y = -0.18;
      propGroup.add(rubbleL, rubbleR);

      addSmokeColumn(-2.6, -2.9, 4);
      addSmokeColumn(2.8, -3.2, 4);

      // Warm fire glow behind ruins
      accentLight = new THREE.PointLight('#ff6a2b', 3.4, 14, 1.5);
      accentLight.position.set(-2.5, 1.2, -2.6);
      baseAccentIntensity = 3.4;
      propGroup.add(accentLight);

      // Samantha appears in the background watching Swisha
      const samRig = spawnCameo('samantha', customizations, maps, [1.55, 0.0, -2.35], -0.45, true);
      propGroup.add(samRig.root);
      cameoRigs.push({ id: 'samantha', rig: samRig, role: 'watching_brother' });
      break;
    }

    case 'victor': {
      // VICTOR – THE RUNNER: Damaged vehicle + rooftop parapet edge overlooking city
      const wreck = createRustedWreckCarModel('#7c2d12');
      wreck.position.set(-2.9, 0, -2.5);
      wreck.rotation.y = 0.62;
      wreck.scale.setScalar(0.82);
      propGroup.add(wreck);

      const parapet = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.92, 0.42), concreteMat);
      parapet.position.set(0.4, 0.46, -2.85);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.08, 0.48), darkMetal);
      rail.position.set(0.4, 0.96, -2.85);
      propGroup.add(parapet, rail);

      accentLight = new THREE.PointLight('#f59e0b', 2.8, 13, 1.4);
      accentLight.position.set(2.4, 2.2, -2.2);
      baseAccentIntensity = 2.8;
      propGroup.add(accentLight);
      break;
    }

    case 'vincent': {
      // VINCENT – THE STRATEGIST: Abandoned research facility, glowing computer terminal & illuminated city map
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.3, 0.25), makeMat('#1f2937', 0.85, 0.2));
      backWall.position.set(0, 1.65, -2.8);
      propGroup.add(backWall);

      // Computer terminal console to left
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.88, 0.72), darkMetal);
      desk.position.set(-1.35, 0.44, -0.45);
      desk.rotation.y = 0.42;
      const monitor = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.48, 0.08),
        makeMat('#0f172a', 0.2, 0.6, '#14b8a6', 1.45)
      );
      monitor.position.set(-1.35, 1.15, -0.45);
      monitor.rotation.y = 0.42;
      propGroup.add(desk, monitor);

      // Illuminated tactical city map table to right
      const mapTable = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.84, 0.9), darkMetal);
      mapTable.position.set(1.38, 0.42, -0.35);
      mapTable.rotation.y = -0.32;
      const mapSurface = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, 0.76),
        makeMat('#0c4a6e', 0.3, 0.2, '#38bdf8', 1.1)
      );
      mapSurface.rotation.x = -Math.PI / 2;
      mapSurface.position.set(1.38, 0.85, -0.35);
      propGroup.add(mapTable, mapSurface);

      accentLight = new THREE.PointLight('#2dd4bf', 3.2, 12, 1.4);
      accentLight.position.set(-1.1, 1.5, -0.2);
      baseAccentIntensity = 3.2;
      propGroup.add(accentLight);
      break;
    }

    case 'maryjane': {
      // MARYJANE – THE ADVENTURER: Abandoned shopping district storefront, supply shelves & skyline
      const storefront = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.9, 0.3), makeMat('#3b2f35', 0.85, 0.1));
      storefront.position.set(-2.4, 1.45, -2.5);
      storefront.rotation.y = 0.34;
      const neonSign = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.32, 0.08),
        makeMat('#9f1239', 0.25, 0.3, '#fb7185', 1.5)
      );
      neonSign.position.set(-2.35, 2.45, -2.3);
      neonSign.rotation.y = 0.34;
      propGroup.add(storefront, neonSign);

      // Supply table with medkit & food boxes
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.78, 0.65), woodCrateMat);
      counter.position.set(1.45, 0.39, -0.45);
      counter.rotation.y = -0.38;
      const rationBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.28), makeMat('#b45309', 0.7, 0.1));
      rationBox.position.set(1.35, 0.9, -0.42);
      propGroup.add(counter, rationBox);

      accentLight = new THREE.PointLight('#fb923c', 2.8, 13, 1.4);
      accentLight.position.set(-1.8, 2.2, -1.5);
      baseAccentIntensity = 2.8;
      propGroup.add(accentLight);
      break;
    }

    case 'shiesty': {
      // SHIESTY – THE STREET SMART SURVIVOR: Dark abandoned neighbourhood, alley brick wall & flickering lamp
      const brickWall = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.2, 0.32), makeMat('#2b2120', 0.92, 0.05));
      brickWall.position.set(-2.5, 1.6, -2.2);
      brickWall.rotation.y = 0.45;
      const dumpster = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.05, 0.9), makeMat('#1f3a2e', 0.72, 0.35));
      dumpster.position.set(2.2, 0.52, -2.35);
      dumpster.rotation.y = -0.25;
      propGroup.add(brickWall, dumpster);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 8), darkMetal);
      pole.position.set(1.85, 1.8, -1.6);
      propGroup.add(pole);

      flickerLight = new THREE.PointLight('#fbbf24', 3.0, 11, 1.6);
      flickerLight.position.set(1.7, 3.35, -1.5);
      propGroup.add(flickerLight);
      break;
    }

    case 'patrice': {
      // PATRICE – THE DEFENDER: Damaged concrete & sandbag shelter barricade + survivor behind cover
      const barricadeL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.05, 0.55), concreteMat);
      barricadeL.position.set(-1.75, 0.52, -1.25);
      barricadeL.rotation.y = 0.22;
      const barricadeR = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.95, 0.55), concreteMat);
      barricadeR.position.set(1.85, 0.47, -1.35);
      barricadeR.rotation.y = -0.2;
      propGroup.add(barricadeL, barricadeR);

      // Stacked sandbags
      for (let i = 0; i < 6; i++) {
        const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.38, 6, 8), sandbagMat);
        bag.rotation.z = Math.PI / 2;
        bag.position.set(-1.35 + (i % 3) * 0.52, 0.16 + Math.floor(i / 3) * 0.24, -0.78);
        propGroup.add(bag);
      }

      // Survivor behind barricade whom Patrice protects
      const allyRig = spawnCameo('victor', customizations, maps, [1.45, 0.0, -2.15], -0.25, true);
      propGroup.add(allyRig.root);
      cameoRigs.push({ id: 'victor', rig: allyRig, role: 'crouched_ally' });

      accentLight = new THREE.PointLight('#f97316', 3.0, 13, 1.4);
      accentLight.position.set(0, 2.2, -2.2);
      baseAccentIntensity = 3.0;
      propGroup.add(accentLight);
      break;
    }

    case 'pranyx': {
      // PRANY X – THE PRECISION SPECIALIST: High-rise rooftop ledge, comms dish & wind haze
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.82, 0.48), concreteMat);
      ledge.position.set(0, 0.41, -2.6);
      const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.95), darkMetal);
      acUnit.position.set(-2.3, 0.42, -1.9);
      const dishPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.1, 8), darkMetal);
      dishPole.position.set(2.35, 1.05, -2.2);
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.4),
        makeMat('#64748b', 0.45, 0.6)
      );
      dish.position.set(2.35, 2.15, -2.2);
      dish.rotation.x = Math.PI * 0.68;
      propGroup.add(ledge, acUnit, dishPole, dish);

      accentLight = new THREE.PointLight('#38bdf8', 3.1, 13, 1.4);
      accentLight.position.set(-2.1, 2.5, -1.8);
      baseAccentIntensity = 3.1;
      propGroup.add(accentLight);
      break;
    }

    case 'mk': {
      // MK – THE UNPREDICTABLE ONE: Inside abandoned building, crate seat & crew preparing behind him
      const wall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.2, 0.28), makeMat('#2d2926', 0.9, 0.08));
      wall.position.set(0, 1.6, -2.9);
      const seatCrate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 0.65), woodCrateMat);
      seatCrate.position.set(0, 0.26, -0.35);
      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.11, 0.28, 10),
        makeMat('#fef3c7', 0.2, 0.1, '#f59e0b', 2.2)
      );
      lantern.position.set(0.95, 0.55, -0.2);
      const lanternCrate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.55), woodCrateMat);
      lanternCrate.position.set(0.95, 0.21, -0.2);
      propGroup.add(wall, seatCrate, lantern, lanternCrate);

      // Background teammates preparing to leave while MK cracks jokes
      const shiestyRig = spawnCameo('shiesty', customizations, maps, [-1.85, 0.0, -2.0], 0.4, true);
      const vincentRig = spawnCameo('vincent', customizations, maps, [1.95, 0.0, -2.1], -0.5, true);
      propGroup.add(shiestyRig.root, vincentRig.root);
      cameoRigs.push(
        { id: 'shiesty', rig: shiestyRig, role: 'packing_gear' },
        { id: 'vincent', rig: vincentRig, role: 'packing_gear' }
      );

      accentLight = new THREE.PointLight('#f59e0b', 2.9, 10, 1.5);
      accentLight.position.set(0.95, 0.9, -0.2);
      baseAccentIntensity = 2.9;
      propGroup.add(accentLight);
      break;
    }

    case 'lewis': {
      // LEWIS – THE BUSINESSMAN: Abandoned warehouse shelving, stacked supply barrels & crates
      const shelfL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.7, 2.4), darkMetal);
      shelfL.position.set(-2.25, 1.35, -1.6);
      const shelfR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.7, 2.4), darkMetal);
      shelfR.position.set(2.35, 1.35, -1.6);
      propGroup.add(shelfL, shelfR);

      for (let i = 0; i < 4; i++) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.54), woodCrateMat);
        box.position.set(-1.55 + (i % 2) * 3.1, 0.22 + Math.floor(i / 2) * 0.48, -0.75 - (i % 2) * 0.4);
        propGroup.add(box);
      }

      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.92, 14),
        makeMat('#1e3a5f', 0.55, 0.5)
      );
      barrel.position.set(1.55, 0.46, -0.25);
      propGroup.add(barrel);

      accentLight = new THREE.PointLight('#cbd5e1', 2.5, 12, 1.5);
      accentLight.position.set(0, 3.1, -1.2);
      baseAccentIntensity = 2.5;
      propGroup.add(accentLight);
      break;
    }

    case 'abigail': {
      // ABIGAIL – THE INDEPENDENT ONE: Deserted street + Swisha standing in the distance as she turns away
      const wreck = createRustedWreckCarModel('#3f1d28');
      wreck.position.set(-3.0, 0, -2.1);
      wreck.rotation.y = 0.35;
      wreck.scale.setScalar(0.84);
      propGroup.add(wreck);

      addSmokeColumn(2.6, -3.3, 3);

      // Swisha appears in the background distance — Abigail notices him and turns away
      const swishaRig = spawnCameo('swisha', customizations, maps, [1.85, 0.0, -3.15], -0.42, true);
      propGroup.add(swishaRig.root);
      cameoRigs.push({ id: 'swisha', rig: swishaRig, role: 'distant_swisha' });

      accentLight = new THREE.PointLight('#e11d48', 2.8, 12, 1.5);
      accentLight.position.set(2.2, 2.0, -2.5);
      baseAccentIntensity = 2.8;
      propGroup.add(accentLight);
      break;
    }

    case 'samantha': {
      // SAMANTHA – THE HEART OF THE GROUP: Warm shelter medical bay, injured survivor & Swisha in entrance
      const shelterWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.1, 0.25), makeMat('#292e2b', 0.9, 0.06));
      shelterWall.position.set(0, 1.55, -2.85);
      // Warm glowing doorway behind Samantha where Swisha checks in
      const doorFrame = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 2.35, 0.3),
        makeMat('#0f172a', 0.5, 0.2, '#f59e0b', 0.45)
      );
      doorFrame.position.set(1.55, 1.18, -2.8);
      propGroup.add(shelterWall, doorFrame);

      // Medical triage table with glowing white/red cross kit
      const medTable = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.78, 0.65), makeMat('#334155', 0.65, 0.3));
      medTable.position.set(-1.45, 0.39, -0.55);
      medTable.rotation.y = 0.28;
      const medCase = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.22, 0.3),
        makeMat('#f8fafc', 0.4, 0.1, '#ef4444', 0.2)
      );
      medCase.position.set(-1.42, 0.9, -0.52);
      propGroup.add(medTable, medCase);

      // Swisha appears at the entrance checking she is safe
      const swishaRig = spawnCameo('swisha', customizations, maps, [1.55, 0.0, -2.25], -0.42, true);
      propGroup.add(swishaRig.root);
      cameoRigs.push({ id: 'swisha', rig: swishaRig, role: 'checking_sister' });

      accentLight = new THREE.PointLight('#fbbf24', 3.4, 11, 1.4);
      accentLight.position.set(1.4, 2.2, -2.1);
      baseAccentIntensity = 3.4;
      propGroup.add(accentLight);
      break;
    }
  }

  return { propGroup, cameoRigs, smokePuffs, flickerLight, accentLight, baseAccentIntensity };
}

/**
 * Builds the live 3D Confirmation Group Cinematic: all 10 remaining survivors standing beside
 * the chosen character in a heroic curved semicircle.
 */
export function buildConfirmationSquadLineup(
  selectedCharId: string,
  customizations: Record<string, CharacterCustomization>,
  maps: ModelSharedMaps
): { group: THREE.Group; rigs: ArticulatedHumanRig[] } {
  const group = new THREE.Group();
  const rigs: ArticulatedHumanRig[] = [];
  const others = CHARACTERS.filter((c) => c.id !== selectedCharId);

  // Arrange 10 friends in two dramatic staggered rows framing the chosen hero at (0, 0.22, 0)
  const slots: [number, number, number][] = [
    [-1.45, -0.75, 0.22],
    [1.45, -0.75, -0.22],
    [-2.55, -1.55, 0.32],
    [2.55, -1.55, -0.32],
    [-0.95, -2.15, 0.12],
    [0.95, -2.15, -0.12],
    [-3.45, -2.5, 0.4],
    [3.45, -2.5, -0.4],
    [-2.05, -2.95, 0.22],
    [2.05, -2.95, -0.22],
  ];

  others.forEach((def, idx) => {
    const slot = slots[idx] || [0, -2.5, 0];
    const rig = spawnCameo(def.id, customizations, maps, [slot[0], 0.0, slot[1]], slot[2], true);
    group.add(rig.root);
    rigs.push(rig);
  });

  return { group, rigs };
}

/**
 * Applies facial expressions (eyebrow angle/lift) + real-time voice lip-sync (mouthOpen 0..1)
 */
export function applyFacialExpressionAndLipSync(
  rig: ArticulatedHumanRig,
  expression: FacialExpression,
  mouthOpen01: number,
  t: number
) {
  const m = Math.max(0, Math.min(1, mouthOpen01));

  // Real-time lip-sync mouth movement
  if (rig.mouthCavity) {
    rig.mouthCavity.visible = m > 0.04;
    if (rig.mouthCavity.visible) {
      rig.mouthCavity.scale.set(1.15 + m * 0.25, 0.14 + m * 0.92, 0.42);
      rig.mouthCavity.position.y = 0.144 - m * 0.005;
    }
  }
  if (rig.lowerLip) {
    rig.lowerLip.visible = m > 0.04;
    rig.lowerLip.position.y = 0.136 - m * 0.015;
  }

  // Expressive eyebrow posture matched to character personality & speaking emotion
  if (rig.leftBrow && rig.rightBrow) {
    let liftL = 0;
    let liftR = 0;
    let tiltL = 0;
    let tiltR = 0;

    switch (expression) {
      case 'determined':
      case 'fierce':
        liftL = -0.005;
        liftR = -0.005;
        tiltL = -0.22;
        tiltR = 0.22;
        break;
      case 'focused':
      case 'guarded':
        liftL = -0.004;
        liftR = -0.003;
        tiltL = -0.14;
        tiltR = 0.14;
        break;
      case 'tense':
        liftL = -0.003;
        liftR = 0.004;
        tiltL = -0.18;
        tiltR = 0.08;
        break;
      case 'amused':
        liftL = 0.007;
        liftR = 0.002;
        tiltL = 0.12;
        tiltR = -0.06;
        break;
      case 'hopeful':
      case 'warm':
      case 'energetic':
        liftL = 0.005;
        liftR = 0.005;
        tiltL = 0.1;
        tiltR = -0.1;
        break;
      case 'thoughtful':
        liftL = 0.003;
        liftR = -0.003;
        tiltL = 0.08;
        tiltR = 0.14;
        break;
    }

    // Subtle speaking emphasis lift on eyebrows
    const speakLift = m * 0.005 + Math.sin(t * 2.2) * 0.0012;
    rig.leftBrow.position.y = 0.244 + liftL + speakLift;
    rig.rightBrow.position.y = 0.244 + liftR + speakLift;
    rig.leftBrow.rotation.z = Math.PI / 2 + tiltL;
    rig.rightBrow.rotation.z = Math.PI / 2 + tiltR;
  }
}

/**
 * Computes AAA multi-beat 12-second cinematic camera choreography around the stage (-55, 0, 65).
 * Beat 1 (0..0.32): Establishing wide sweep showing the environment & cameo
 * Beat 2 (0.32..0.72): Intimate cinematic push-in / over-shoulder close-up as character delivers spoken line
 * Beat 3 (0.72..1.0): Heroic smooth pull-back into full-body inspection framing
 */
export function computeIntroCinematicCamera(
  characterId: string,
  progress01: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3
): number {
  const p = Math.max(0, Math.min(1, progress01));
  const stageX = -55;
  const stageZ = 65;

  // Smoothstep easing helper
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // Wide establishing start -> close-up speech beat -> heroic full-body settle
  const toClose = smooth(0.18, 0.42, p);
  const toHero = smooth(0.72, 0.98, p);

  // Subtle character-tailored orbital flavor
  const orbitSign =
    characterId === 'abigail' || characterId === 'vincent' || characterId === 'pranyx' ? -1 : 1;
  const startAngle = orbitSign * 0.58;
  const speakAngle = orbitSign * -0.14;
  const endAngle = 0.08;

  let angle = THREE.MathUtils.lerp(startAngle, speakAngle, toClose);
  angle = THREE.MathUtils.lerp(angle, endAngle, toHero);

  let dist = THREE.MathUtils.lerp(6.1, 2.35, toClose);
  dist = THREE.MathUtils.lerp(dist, 4.15, toHero);

  let camY = THREE.MathUtils.lerp(2.25, 1.62, toClose);
  camY = THREE.MathUtils.lerp(camY, 1.48, toHero);

  let lookY = THREE.MathUtils.lerp(1.25, 1.56, toClose);
  lookY = THREE.MathUtils.lerp(lookY, 1.08, toHero);

  // Offset slightly right during full-body settle so right-side dossier doesn't overlap character
  const settleOffsetX = toHero * 0.55;

  outPos.set(
    stageX + Math.sin(angle) * dist + settleOffsetX,
    camY,
    stageZ + Math.cos(angle) * dist
  );
  outLook.set(stageX + settleOffsetX * 0.85, lookY, stageZ);

  const fov = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(48, 36, toClose),
    44,
    toHero
  );
  return fov;
}
