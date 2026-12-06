import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../stores/appStore';

export type ThreeBackend = 'webgpu' | 'webgl2' | 'none';

export interface RendererLike {
  domElement: HTMLCanvasElement;
  setPixelRatio?: (ratio: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  render: (scene: unknown, camera: unknown) => void;
  dispose: () => void;
  init?: () => Promise<void>;
}

export interface RendererFactories {
  hasWebGpu?: () => boolean;
  hasWebGl2?: () => boolean;
  createWebGpuRenderer?: (canvas: HTMLCanvasElement) => Promise<RendererLike>;
  createWebGl2Renderer?: (canvas: HTMLCanvasElement) => Promise<RendererLike>;
}

export async function selectThreeRenderer(
  canvas: HTMLCanvasElement,
  factories: RendererFactories = {},
): Promise<{ backend: ThreeBackend; renderer: RendererLike | null }> {
  const hasWebGpu = factories.hasWebGpu ?? (() => typeof navigator !== 'undefined' && 'gpu' in navigator);
  const hasWebGl2 =
    factories.hasWebGl2 ??
    (() => {
      try {
        return Boolean(canvas.getContext('webgl2'));
      } catch {
        return false;
      }
    });

  if (hasWebGpu()) {
    try {
      const renderer = factories.createWebGpuRenderer
        ? await factories.createWebGpuRenderer(canvas)
        : await (async () => {
            const mod = await import('three/webgpu');
            const r = new mod.WebGPURenderer({ canvas, antialias: true });
            await r.init();
            return r as unknown as RendererLike;
          })();
      return { backend: 'webgpu', renderer };
    } catch {
      // Fall through to WebGL2
    }
  }

  if (hasWebGl2()) {
    try {
      const renderer = factories.createWebGl2Renderer
        ? await factories.createWebGl2Renderer(canvas)
        : await (async () => {
            const three = await import('three');
            return new three.WebGLRenderer({ canvas, antialias: true }) as unknown as RendererLike;
          })();
      return { backend: 'webgl2', renderer };
    } catch {
      // Fall through to none
    }
  }

  return { backend: 'none', renderer: null };
}

export function ThreeReference() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const [backend, setBackend] = useState<ThreeBackend | 'loading'>('loading');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId: number | null = null;
    let observer: ResizeObserver | null = null;
    let renderer: RendererLike | null = null;
    let geometry: { dispose: () => void } | null = null;
    let material: { dispose: () => void } | null = null;

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      observer?.disconnect();
      observer = null;
      geometry?.dispose();
      geometry = null;
      material?.dispose();
      material = null;
      renderer?.dispose();
      renderer = null;
      canvas.remove();
    };

    void (async () => {
      const selected = await selectThreeRenderer(canvas);
      if (disposed) {
        selected.renderer?.dispose();
        return;
      }
      setBackend(selected.backend);
      if (!selected.renderer) return;

      renderer = selected.renderer;
      const three = await import('three');
      if (disposed) {
        renderer.dispose();
        return;
      }

      const scene = new three.Scene();
      const camera = new three.PerspectiveCamera(60, 1, 0.1, 100);
      camera.position.z = 3;

      const boxGeo = new three.BoxGeometry(1, 1, 1);
      const boxMat = new three.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
      geometry = boxGeo;
      material = boxMat;
      const mesh = new three.Mesh(boxGeo, boxMat);
      scene.add(mesh);

      const updateSize = () => {
        const w = Math.max(1, container.clientWidth || 320);
        const h = Math.max(1, container.clientHeight || 240);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer?.setPixelRatio?.(Math.min(window.devicePixelRatio || 1, 2));
        renderer?.setSize(w, h, false);
      };

      updateSize();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(updateSize);
        observer.observe(container);
      }

      const tick = () => {
        if (disposed) return;
        if (!reducedMotion) {
          mesh.rotation.y += 0.01;
          mesh.rotation.x += 0.005;
        }
        renderer?.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    })();

    return cleanup;
  }, [reducedMotion]);

  return (
    <section className="card stack" data-testid="three-reference">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          Three.js Reference Module
        </h2>
        <span className="pill" data-testid="three-backend-pill">
          Backend: {backend}
        </span>
      </div>
      {backend === 'none' ? (
        <p className="muted" role="status">
          Neither WebGPU nor WebGL2 is available in this browser environment.
        </p>
      ) : null}
      <div
        ref={containerRef}
        data-testid="three-canvas-container"
        style={{ width: '100%', height: '280px', position: 'relative' }}
      />
    </section>
  );
}
