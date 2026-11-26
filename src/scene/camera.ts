import * as THREE from 'three';
import type { Color } from '../contracts';

export interface CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  focus(target: THREE.Vector3, opts?: { distance?: number; duration?: number }): Promise<void>;
  reset(opts?: { duration?: number }): Promise<void>;
  shake(intensity: number, duration: number): void;
  setPerspective(side: Color, animate?: boolean): Promise<void>;
  setAspect(width: number, height: number): void;
  setReducedMotion(on: boolean): void;
  update(dt: number, t: number): void;
  dispose(): void;
}

interface SphericalPose {
  azimuth: number;   // 0 = +Z (White/Dawn), Math.PI = -Z (Black/Dusk)
  elevation: number; // radians above horizon
  distance: number;
  target: THREE.Vector3;
}

interface CameraTween {
  from: SphericalPose;
  to: SphericalPose;
  elapsed: number;
  duration: number;
  resolve: () => void;
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function createCameraRig(reducedMotionInitial: boolean): CameraRig {
  const camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 220);

  let side: Color = 'w';
  let reducedMotion = reducedMotionInitial;
  let aspectScale = 1.0;

  const DEFAULT_ELEVATION = 0.78; // ~44.7 deg
  const BASE_DISTANCE = 13.4;

  const current: SphericalPose = {
    azimuth: 0,
    elevation: DEFAULT_ELEVATION,
    distance: BASE_DISTANCE,
    target: new THREE.Vector3(0, 0.25, 0),
  };

  let tween: CameraTween | null = null;
  let shakeIntensity = 0;
  let shakeDuration = 0;
  let shakeElapsed = 0;
  let focused = false;

  const tempPos = new THREE.Vector3();
  const tempLook = new THREE.Vector3();

  function defaultPoseFor(s: Color): SphericalPose {
    return {
      azimuth: s === 'w' ? 0 : Math.PI,
      elevation: DEFAULT_ELEVATION,
      distance: BASE_DISTANCE * aspectScale,
      target: new THREE.Vector3(0, 0.25, 0),
    };
  }

  function applyPose(pose: SphericalPose, t: number): void {
    const horiz = Math.cos(pose.elevation) * pose.distance;
    const y = Math.sin(pose.elevation) * pose.distance;
    tempPos.set(
      pose.target.x + Math.sin(pose.azimuth) * horiz,
      pose.target.y + y,
      pose.target.z + Math.cos(pose.azimuth) * horiz,
    );
    tempLook.copy(pose.target);

    if (shakeElapsed < shakeDuration && shakeIntensity > 0 && !reducedMotion) {
      const k = 1 - shakeElapsed / shakeDuration;
      const damp = k * k * shakeIntensity;
      const ox = Math.sin(t * 53.7) * damp;
      const oy = Math.cos(t * 67.3) * damp * 0.85;
      const oz = Math.sin(t * 41.1 + 1.3) * damp;
      tempPos.x += ox;
      tempPos.y += oy;
      tempPos.z += oz;
      tempLook.x += ox * 0.45;
      tempLook.y += oy * 0.45;
    }

    camera.position.copy(tempPos);
    camera.lookAt(tempLook);
  }

  function finishTween(): void {
    if (tween) {
      const r = tween.resolve;
      tween = null;
      r();
    }
  }

  function transitionTo(dest: SphericalPose, duration: number): Promise<void> {
    finishTween();
    if (duration <= 0.001 || reducedMotion) {
      current.azimuth = dest.azimuth;
      current.elevation = dest.elevation;
      current.distance = dest.distance;
      current.target.copy(dest.target);
      applyPose(current, 0);
      return Promise.resolve();
    }

    const from: SphericalPose = {
      azimuth: current.azimuth,
      elevation: current.elevation,
      distance: current.distance,
      target: current.target.clone(),
    };

    return new Promise<void>((resolve) => {
      tween = {
        from,
        to: {
          azimuth: dest.azimuth,
          elevation: dest.elevation,
          distance: dest.distance,
          target: dest.target.clone(),
        },
        elapsed: 0,
        duration,
        resolve,
      };
    });
  }

  function focus(target: THREE.Vector3, opts?: { distance?: number; duration?: number }): Promise<void> {
    focused = true;
    const dist = (opts?.distance ?? 6.5) * Math.max(1, aspectScale * 0.9);
    const dur = opts?.duration ?? 0.5;
    const baseAz = side === 'w' ? 0 : Math.PI;
    const dest: SphericalPose = {
      azimuth: baseAz + (target.x >= 0 ? -0.16 : 0.16),
      elevation: 0.56,
      distance: dist,
      target: new THREE.Vector3(target.x, target.y + 0.52, target.z),
    };
    return transitionTo(dest, dur);
  }

  function reset(opts?: { duration?: number }): Promise<void> {
    focused = false;
    const dur = opts?.duration ?? 0.5;
    return transitionTo(defaultPoseFor(side), dur);
  }

  function setPerspective(nextSide: Color, animate = true): Promise<void> {
    side = nextSide;
    focused = false;
    const dur = animate ? 0.85 : 0;
    return transitionTo(defaultPoseFor(side), dur);
  }

  function shake(intensity: number, duration: number): void {
    if (reducedMotion || intensity <= 0 || duration <= 0) return;
    shakeIntensity = Math.max(shakeIntensity, intensity);
    shakeDuration = Math.max(shakeDuration - shakeElapsed, duration);
    shakeElapsed = 0;
  }

  function setAspect(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    aspectScale = aspect < 1.15 ? Math.min(1.62, 1.15 / Math.max(0.62, aspect)) : 1.0;
    if (!focused && !tween) {
      current.distance = BASE_DISTANCE * aspectScale;
      applyPose(current, 0);
    } else if (!focused && tween) {
      tween.to.distance = BASE_DISTANCE * aspectScale;
    }
  }

  function setReducedMotion(on: boolean): void {
    reducedMotion = on;
    if (on) {
      shakeIntensity = 0;
      shakeDuration = 0;
      if (tween) {
        current.azimuth = tween.to.azimuth;
        current.elevation = tween.to.elevation;
        current.distance = tween.to.distance;
        current.target.copy(tween.to.target);
        applyPose(current, 0);
        finishTween();
      }
    }
  }

  function update(dt: number, t: number): void {
    if (shakeElapsed < shakeDuration) {
      shakeElapsed += dt;
      if (shakeElapsed >= shakeDuration) {
        shakeIntensity = 0;
        shakeDuration = 0;
      }
    }

    if (tween) {
      tween.elapsed += dt;
      const raw = Math.min(1, tween.elapsed / tween.duration);
      const k = easeInOutCubic(raw);
      const dAz = shortestAngleDelta(tween.from.azimuth, tween.to.azimuth);
      current.azimuth = tween.from.azimuth + dAz * k;
      current.elevation = tween.from.elevation + (tween.to.elevation - tween.from.elevation) * k;
      current.distance = tween.from.distance + (tween.to.distance - tween.from.distance) * k;
      current.target.lerpVectors(tween.from.target, tween.to.target, k);
      if (raw >= 1) {
        finishTween();
      }
    }

    applyPose(current, t);
  }

  function dispose(): void {
    finishTween();
  }

  applyPose(current, 0);

  return {
    camera,
    focus,
    reset,
    shake,
    setPerspective,
    setAspect,
    setReducedMotion,
    update,
    dispose,
  };
}
