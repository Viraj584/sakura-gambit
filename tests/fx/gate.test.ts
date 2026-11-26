import { describe, expect, it, vi } from 'vitest';
import { gateParticles, gateScene, gateSfx, gateShapes } from '../../src/fx/gate';

describe('skip gates', () => {
  it('silence effects only while skipping and keep pass-through methods bound', async () => {
    let skipping = false;
    const g = () => skipping;
    const scene: any = { n: 0, camera_shake: vi.fn(), camera_focus: vi.fn(async () => {}), camera_reset: vi.fn(async () => {}),
      animateRigTo: vi.fn(async () => {}), moveRigInstant: vi.fn(), getRig: vi.fn(() => ({})), bump() { this.n++; } };
    const gs = gateScene(scene, g);
    gs.camera_shake(1, 1);
    expect(scene.camera_shake).toHaveBeenCalledTimes(1);
    skipping = true;
    gs.camera_shake(1, 1);
    await gs.camera_focus({} as any);
    await gs.animateRigTo('a1', 'a2');
    expect(scene.camera_shake).toHaveBeenCalledTimes(1);
    expect(scene.camera_focus).not.toHaveBeenCalled();
    expect(scene.animateRigTo).not.toHaveBeenCalled();
    expect(scene.moveRigInstant).toHaveBeenCalledWith('a1', 'a2'); // travel collapses to a re-key
    (gs as any).bump();
    expect(scene.n).toBe(1);

    const p: any = { emit: vi.fn(), clear: vi.fn() };
    const s: any = { play: vi.fn() };
    const sh: any = { slash: vi.fn(async () => {}), stakeRing: vi.fn(() => ({ fade: async () => {} })) };
    gateParticles(p, g).emit({} as any);
    gateSfx(s, g).play('clash');
    await (gateShapes(sh, g) as any).slash();
    const ring = (gateShapes(sh, g) as any).stakeRing();
    await ring.fade();
    gateParticles(p, g).clear();
    expect(p.emit).not.toHaveBeenCalled();
    expect(s.play).not.toHaveBeenCalled();
    expect(sh.slash).not.toHaveBeenCalled();
    expect(sh.stakeRing).not.toHaveBeenCalled();
    expect(p.clear).toHaveBeenCalled();
  });
});
