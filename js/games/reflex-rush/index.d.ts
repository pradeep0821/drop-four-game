/**
 * Reflex Rush — High-precision reaction speed game module.
 * Exports mount(container, ctx) returning { destroy() }.
 */
/**
 * Mounts Reflex Rush into `container`.
 * @param {HTMLElement} container
 * @param {object} [ctx={}]
 * @returns {{ destroy: () => void }}
 */
export declare function mount(container: HTMLElement, ctx?: object): {
    destroy: () => void;
};
