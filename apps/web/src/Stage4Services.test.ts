// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { createArcadeAudioBridge, disposeArcadeAudio } from './lib/arcadeAudio';
import { useAppStore } from './stores/appStore';

describe('Stage 4 Shared Audio, Storage v2 & GDPR Integration', () => {
  beforeEach(async () => {
    await disposeArcadeAudio();
    useAppStore.getState().deleteAllUserData();
    useAppStore.getState().setMuted(false);
  });

  it('arcadeAudio respects muted flag and disposes cleanly', async () => {
    const audio = createArcadeAudioBridge();
    useAppStore.getState().setMuted(true);
    expect(() => audio.drop()).not.toThrow();
    expect(() => audio.win()).not.toThrow();
    await expect(disposeArcadeAudio()).resolves.toBeUndefined();
  });

  it('appStore supports addFriend without id, leaderboard isSelf/isMe, and GDPR export/delete', () => {
    useAppStore.getState().setProfileName('Tester');
    useAppStore.getState().awardXp(150);
    useAppStore.getState().addFriend({ name: 'Rival', xp: 200 });

    const lb = useAppStore.getState().getLeaderboard();
    const selfRow = lb.find((r) => r.name === 'Tester');
    const friendRow = lb.find((r) => r.name === 'Rival');
    expect(selfRow?.isSelf).toBe(true);
    expect(selfRow?.isMe).toBe(true);
    expect(friendRow?.isSelf).toBe(false);
    expect(friendRow?.isMe).toBe(false);

    const exported = JSON.parse(useAppStore.getState().exportUserData());
    expect(exported.version).toBe(2);
    expect(exported.store.profile.name).toBe('Tester');

    useAppStore.getState().deleteAllUserData();
    expect(useAppStore.getState().profile.xp).toBe(0);
    expect(useAppStore.getState().friends).toHaveLength(0);
  });
});
