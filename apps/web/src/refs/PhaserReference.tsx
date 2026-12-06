import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../stores/appStore';

export interface PhaserGameLike {
  scale?: { resize: (w: number, h: number) => void };
  destroy: (removeCanvas: boolean, noReturn?: boolean) => void;
}

export function PhaserReference() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let game: PhaserGameLike | null = null;
    let observer: ResizeObserver | null = null;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      observer = null;
      game?.destroy(true);
      game = null;
    };

    void (async () => {
      try {
        const Phaser = (await import('phaser')).default;
        if (disposed) return;

        const w = Math.max(1, container.clientWidth || 320);
        const h = Math.max(1, container.clientHeight || 240);

        const created = new Phaser.Game({
          type: Phaser.AUTO,
          parent: container,
          width: w,
          height: h,
          backgroundColor: '#0f172a',
          scene: {
            create(this: { add: { rectangle: (x: number, y: number, w: number, h: number, c: number) => { angle: number } }; events: { on: (e: string, fn: () => void) => void } }) {
              const rect = this.add.rectangle(w / 2, h / 2, 64, 64, 0x38bdf8);
              if (!reducedMotion) {
                this.events.on('update', () => {
                  rect.angle += 1;
                });
              }
            },
          },
        });

        if (disposed) {
          created.destroy(true);
          return;
        }
        game = created as unknown as PhaserGameLike;
        setStatus('ready');

        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            const nw = Math.max(1, container.clientWidth || 320);
            const nh = Math.max(1, container.clientHeight || 240);
            game?.scale?.resize(nw, nh);
          });
          observer.observe(container);
        }
      } catch {
        if (!disposed) setStatus('error');
      }
    })();

    return cleanup;
  }, [reducedMotion]);

  return (
    <section className="card stack" data-testid="phaser-reference">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          Phaser 3.90 Reference Module
        </h2>
        <span className="pill" data-testid="phaser-status-pill">
          Status: {status}
        </span>
      </div>
      <div
        ref={containerRef}
        data-testid="phaser-canvas-container"
        style={{ width: '100%', height: '280px', position: 'relative' }}
      />
    </section>
  );
}
