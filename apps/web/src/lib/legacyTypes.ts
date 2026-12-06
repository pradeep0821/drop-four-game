export interface LegacyGameHandle {
  destroy?: () => void;
}

export interface LegacyGameModule {
  mount: (container: HTMLElement, ctx?: Record<string, unknown>) => LegacyGameHandle | void;
}

export interface LegacyGameMetaLike {
  id: string;
  title: string;
  load?: () => Promise<LegacyGameModule>;
}
