import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';

export type AnimationClipName = 'idle' | 'walk' | 'run' | 'attack' | 'death';

export interface LoadedGlbAsset {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AnimationClipName, THREE.AnimationAction>>;
  currentAction: AnimationClipName | null;
  play: (name: AnimationClipName, fadeSeconds?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Production GLTF/GLB external 3D studio asset loader & AnimationMixer controller.
 * Enables dropping sculpted, rigged AAA .glb models (Blender, Mixamo, Unreal MetaHuman exports)
 * into /public/models/ or loading them dynamically at runtime with automatic ground-alignment,
 * shadow calibration, and skeletal animation cross-fading.
 */
export class StudioAssetPipeline {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<GLTF>>();

  private matchClipName(clipName: string): AnimationClipName | null {
    const n = clipName.toLowerCase();
    if (n.includes('idle') || n.includes('breath') || n.includes('stand')) return 'idle';
    if (n.includes('run') || n.includes('sprint') || n.includes('chase')) return 'run';
    if (n.includes('walk') || n.includes('move') || n.includes('lurch')) return 'walk';
    if (n.includes('attack') || n.includes('bite') || n.includes('punch') || n.includes('shoot')) {
      return 'attack';
    }
    if (n.includes('death') || n.includes('die') || n.includes('fall')) return 'death';
    return null;
  }

  private normalizeGltf(gltf: GLTF, targetHeight: number): LoadedGlbAsset {
    const root = new THREE.Group();
    const model = gltf.scene.clone(true);

    // Calibrate shadows & PBR environment reflections across all sub-meshes
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = Math.min(1.2, m.envMapIntensity || 0.85);
            m.needsUpdate = true;
          }
        });
      }
    });

    // Auto-scale to target human/vehicle height and snap bottom bounding box to y = 0
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = size.y > 0.01 ? targetHeight / size.y : 1;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    root.add(model);

    let mixer: THREE.AnimationMixer | null = null;
    const actions: Partial<Record<AnimationClipName, THREE.AnimationAction>> = {};
    let currentAction: AnimationClipName | null = null;

    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        const mapped = this.matchClipName(clip.name);
        if (mapped && !actions[mapped]) {
          actions[mapped] = mixer.clipAction(clip);
        }
      }
      if (!actions.idle) {
        actions.idle = mixer.clipAction(gltf.animations[0]);
      }
      actions.idle.play();
      currentAction = 'idle';
    }

    const asset: LoadedGlbAsset = {
      root,
      mixer,
      actions,
      currentAction,
      play: (name, fadeSeconds = 0.22) => {
        const next = actions[name] || actions.idle;
        if (!next || asset.currentAction === name) return;
        const prev = asset.currentAction ? actions[asset.currentAction] : undefined;
        next.reset().fadeIn(fadeSeconds).play();
        if (prev && prev !== next) {
          prev.fadeOut(fadeSeconds);
        }
        asset.currentAction = name;
      },
      update: (dt: number) => {
        if (mixer) mixer.update(dt);
      },
      dispose: () => {
        if (mixer) mixer.stopAllAction();
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m?.dispose());
          }
        });
      },
    };

    return asset;
  }

  public async loadFromUrl(url: string, targetHeight = 1.78): Promise<LoadedGlbAsset> {
    let promise = this.cache.get(url);
    if (!promise) {
      promise = this.loader.loadAsync(url);
      this.cache.set(url, promise);
    }
    const gltf = await promise;
    return this.normalizeGltf(gltf, targetHeight);
  }

  public async loadFromLocalFile(file: File, targetHeight = 1.78): Promise<LoadedGlbAsset> {
    const objectUrl = URL.createObjectURL(file);
    try {
      const gltf = await this.loader.loadAsync(objectUrl);
      return this.normalizeGltf(gltf, targetHeight);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export const studioAssetPipeline = new StudioAssetPipeline();
