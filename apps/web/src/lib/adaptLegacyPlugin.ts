import type { LegacyGameHandle, LegacyGameMetaLike } from './legacyTypes';

export interface AdaptedLegacyInstance {
  destroy: () => void;
}

export function isLegacyBridgeEnabled(search = ''): boolean {
  if (import.meta.env?.VITE_ENABLE_LEGACY_BRIDGE === 'false') {
    return false;
  }
  if (search) {
    const params = new URLSearchParams(search);
    if (params.get('legacyFallback') === '1') {
      return false;
    }
  }
  return true;
}

export function getLegacyFallbackUrl(gameId: string): string {
  const base = import.meta.env?.VITE_LEGACY_FALLBACK_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}#/${encodeURIComponent(gameId)}`;
}

/**
 * Wraps a legacy imperative `mount(container, ctx) -> { destroy() }` module
 * with deterministic head `<style>` tracking, AbortController, and safe teardown
 * so unmounting leaves zero orphan DOM nodes or `<style>` tags.
 */
export async function adaptLegacyPlugin(
  game: LegacyGameMetaLike,
  container: HTMLElement,
  ctx: Record<string, unknown>,
  signal: AbortSignal,
): Promise<AdaptedLegacyInstance> {
  if (!game.load) {
    throw new Error(`Game "${game.id}" does not define a legacy loader.`);
  }

  const headStylesBefore = new Set(Array.from(document.head.querySelectorAll('style')));
  const addedStyles = new Set<HTMLStyleElement>();

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node instanceof HTMLStyleElement && !headStylesBefore.has(node)) {
            addedStyles.add(node);
          }
        }
      }
    });
    observer.observe(document.head, { childList: true });
  }

  const mod = await game.load();
  if (signal.aborted) {
    observer?.disconnect();
    for (const styleEl of addedStyles) styleEl.remove();
    return { destroy: () => {} };
  }

  container.innerHTML = '';
  let handle: LegacyGameHandle | void;
  try {
    handle = mod.mount(container, { ...ctx, signal });
  } catch (err) {
    observer?.disconnect();
    for (const styleEl of addedStyles) styleEl.remove();
    container.innerHTML = '';
    throw err;
  }

  // Capture any synchronous <style> tags appended before MutationObserver flush
  for (const el of document.head.querySelectorAll('style')) {
    if (!headStylesBefore.has(el)) {
      addedStyles.add(el);
    }
  }

  let destroyed = false;
  return {
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      try {
        handle?.destroy?.();
      } catch (err) {
        console.warn(`[adaptLegacyPlugin:${game.id}] destroy error:`, err);
      } finally {
        observer?.disconnect();
        for (const styleEl of addedStyles) {
          styleEl.remove();
        }
        // Final sweep for any <style> tag added during this plugin's lifecycle
        for (const el of document.head.querySelectorAll('style')) {
          if (!headStylesBefore.has(el)) {
            el.remove();
          }
        }
        container.innerHTML = '';
      }
    },
  };
}
