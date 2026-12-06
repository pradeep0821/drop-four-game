/**
 * Word Hunt — UI & Game Controller
 * Exports mount(container, ctx) returning { destroy() }.
 */
/**
 * Mount the Word Hunt game inside `container`.
 * @param {HTMLElement} container
 * @param {object} [ctx]
 * @returns {{ destroy: () => void }}
 */
export declare function mount(container: HTMLElement, ctx?: object): {
    destroy: () => void;
};
