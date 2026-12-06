# 3D Performance Standards & Multi-Device Budgets

**Status:** Approved Engineering Standard (Conditional on Benchmark Validation) — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md)  
**Companion Docs:** [`3D_TECHNOLOGY_EVALUATION.md`](./3D_TECHNOLOGY_EVALUATION.md), [`3D_ASSET_PIPELINE.md`](./3D_ASSET_PIPELINE.md)

---

## 1. Device Tier Matrix & Hard Budgets

Every 3D title must detect device capability at startup (backend WebGPU vs. WebGL2, GPU renderer string, `devicePixelRatio`, frame-time probe) and lock into one of four quality tiers:

| Metric | Desktop High | Desktop Mid | Mobile Mid *(mid iOS/Android)* | Low-End WebGL2 |
| :--- | :--- | :--- | :--- | :--- |
| **Target FPS** | **60 FPS** (`<= 16.6ms` avg, P95 `<= 18.0ms`) | **60 FPS** (`<= 16.6ms` avg, P95 `<= 20.0ms`) | **45 FPS target / 30 FPS floor** (`<= 22.2ms` avg, `<= 33.3ms` floor) | **30 FPS** (`<= 33.3ms` hard floor) |
| **Draw Calls** | `≤ 150` | `≤ 100` | `≤ 50` | `≤ 30` |
| **Visible Triangles** | `≤ 1,000,000` | `≤ 400,000` | `≤ 100,000` | `≤ 40,000` |
| **Texture VRAM Cap** | `≤ 500 MB` | `≤ 250–300 MB` | `≤ 150–200 MB` | `≤ 64–100 MB` |
| **Max DPR** | `2.0` | `1.5` | `1.0` | `1.0` (or DRS `< 1.0`) |
| **Max Texture Res** | `2048 × 2048` | `1024–2048` | `512–1024` | `512 × 512` |
| **Shadow Maps** | `2048×2048` (or 3-split CSM) | `1024×1024` (single / 2-split) | `512×512` (or baked-only) | **Disabled** (baked AO/blob) |
| **Dynamic Lights** | `≤ 3` | `≤ 2` | `1` + baked/IBL | `0–1` (baked/unlit) |

---

## 2. Mandatory Runtime Optimization Techniques

1. **GPU Instancing & Mesh Batching:** Collapse repeated arena props, tokens, foliage, and hazards into `THREE.InstancedMesh` or `THREE.BatchedMesh` so hundreds of objects render in **1 draw call**. Share materials and texture atlases aggressively.
2. **Dynamic Resolution Scaling (DRS):** Render the 3D scene to an offscreen render target scaled between `0.5×` and `1.0×` while keeping the React HUD sharp at native CSS resolution. Step resolution down automatically when rolling average frame time exceeds budget (`> 16.6ms` for 60 FPS / `> 33.3ms` for 30 FPS) and recover gradually when headroom returns.
3. **Frustum & Distance Culling:** Keep bounding spheres/AABBs updated and cull off-screen/distant chunks before draw submission. Use discrete `LOD0 / LOD1 / LOD2` `.glb` meshes for hero arenas and props.
4. **KTX2 / BasisU GPU Compression:** All 3D textures must use KTX2 (ETC1S for albedo, UASTC for normal/ORM) so textures remain compressed in GPU VRAM (BC7 / ASTC / ETC2) instead of expanding to raw 32-bit RGBA.
5. **Shadow Pass Discipline:** Real-time shadows roughly double draw calls. Only hero actors and primary ground planes cast/receive shadows; static props use baked AO or contact decals on Mobile-Mid and Low-End tiers.
6. **Zero-Leak Lifecycle & Disposal:** JavaScript GC does **not** release GPU buffers. Every 3D game's `destroy()` hook must traverse the scene and call `.dispose()` on every `BufferGeometry`, `Material`, `Texture`, `RenderTarget`, and `WebGPURenderer` / `AnimationMixer` resource, plus handle `webglcontextlost` / `device.lost`.

---

## 3. Physics & Renderer Benchmarking Requirements

- **Rapier Deterministic vs. Standard Benchmark:** Before finalizing physics defaults for Wave 1B, benchmark `@dimforge/rapier3d-deterministic-compat` against `@dimforge/rapier3d-compat` using **identical simulation inputs** on both Desktop and Mobile Mid devices (recording step time `ms`, WASM bundle KB, and heap delta).
- **Independent WebGL2 Verification:** Because Three.js `WebGPURenderer` is experimental, every performance benchmark must be captured on **both** WebGPU (automatic) and explicitly forced WebGL2 fallback paths independently.
- **10-Cycle Baseline-Relative Disposal Check:** Automated mount/unmount test over 10 cycles verifying **baseline-relative** GPU resource measurements (`renderer.info.memory.geometries` and `textures` return to pre-mount baseline within `<= +1` internal cache entry, zero unbounded growth).
