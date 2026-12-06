// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { selectThreeRenderer, ThreeReference, type RendererLike } from './refs/ThreeReference';
import { PhaserReference } from './refs/PhaserReference';

const mockDestroy = vi.fn();
vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Game: class MockPhaserGame {
      scale = { resize: vi.fn() };
      destroy = mockDestroy;
    },
  },
}));

describe('Stage 7 Reference Modules', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('selectThreeRenderer prefers WebGPU, falls back to WebGL2 on init failure, and returns none when unavailable', async () => {
    const canvas = document.createElement('canvas');
    const fakeRenderer: RendererLike = {
      domElement: canvas,
      setSize: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
    };

    const gpu = await selectThreeRenderer(canvas, {
      hasWebGpu: () => true,
      createWebGpuRenderer: async () => fakeRenderer,
    });
    expect(gpu.backend).toBe('webgpu');
    expect(gpu.renderer).toBe(fakeRenderer);

    const glFallback = await selectThreeRenderer(canvas, {
      hasWebGpu: () => true,
      createWebGpuRenderer: async () => {
        throw new Error('WebGPU init failed');
      },
      hasWebGl2: () => true,
      createWebGl2Renderer: async () => fakeRenderer,
    });
    expect(glFallback.backend).toBe('webgl2');

    const none = await selectThreeRenderer(canvas, {
      hasWebGpu: () => false,
      hasWebGl2: () => false,
    });
    expect(none.backend).toBe('none');
    expect(none.renderer).toBeNull();
  });

  it('ThreeReference renders accessible no-renderer fallback and is StrictMode-safe on unmount', async () => {
    const { unmount } = render(
      <StrictMode>
        <ThreeReference />
      </StrictMode>,
    );
    expect(await screen.findByRole('status')).toBeTruthy();
    unmount();
    expect(screen.queryByTestId('three-reference')).toBeNull();
  });

  it('PhaserReference mounts and calls game.destroy(true) idempotently on unmount', async () => {
    const { unmount } = render(
      <StrictMode>
        <PhaserReference />
      </StrictMode>,
    );
    expect(await screen.findByText('Status: ready')).toBeTruthy();
    unmount();
    expect(mockDestroy).toHaveBeenCalledWith(true);
  });
});
