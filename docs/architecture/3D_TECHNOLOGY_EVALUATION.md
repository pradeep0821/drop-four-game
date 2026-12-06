# 3D Technology Evaluation & Runtime Architecture

**Status:** Approved Preferred Architecture (Conditional — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md))  
**Verified Workspace Baseline:** `react@^19.3.1`, `three@^0.187.0`, `zustand@^5.1.0`, `vite@^8.4.1`, `typescript@^7.0.2`

---

## 1. Candidate Technologies Evaluated

We evaluated four primary web 3D runtimes against studio visual quality, React 19 shell isolation, WebGPU/WebGL2 readiness, physics, skeletal animation, multiplayer server parity, and mobile performance:

1. **Three.js (`0.187.x` research baseline — Imperative Core)** via `three/webgpu` + **TSL** (Three.js Shading Language) *(verify latest stable compatible release before implementation)*
2. **React Three Fiber (`@react-three/fiber@^9.x`)** + `@react-three/drei` v10 (React 19 reconciler)
3. **Babylon.js (`@babylonjs/core` `8.x` / `9.0`)** + Havok Physics V2 (`@babylonjs/havok`)
4. **PlayCanvas (`playcanvas@^2.x`)** Engine + `CameraFrame`

---

## 2. Side-by-Side Comparison Matrix

| Dimension | Three.js (`0.187.x` baseline, Imperative) | React Three Fiber (`v9.x`) | Babylon.js (`8.x` / `9.x`) | PlayCanvas (`2.x`) |
| :--- | :--- | :--- | :--- | :--- |
| **WebGPU + WebGL2** | `WebGPURenderer` *(still experimental)* with automatic `WebGLBackend` (WebGL2) fallback; TSL compiles to WGSL & GLSL | Supports async `gl` prop for `WebGPURenderer`, though ecosystem addons lag on WebGPU/TSL | Dual `WebGPUEngine` / `Engine` | Native dual WebGPU + WebGL2 via `pc.createGraphicsDevice()` (WebGL1 dropped in v2) |
| **PBR Materials** | `MeshStandardMaterial`, `MeshPhysicalMaterial`, TSL `NodeMaterial` | Same as Three.js; JSX `meshPhysicalNodeMaterial` via `extend(THREE)` | `PBRMaterial` / `PBRMetallicRoughness`, Node Material Editor (NME) | `StandardMaterial` (sRGB standardized in v2, clearcoat/sheen/iridescence) |
| **Real-Time Shadows** | PCF, VSM, CSM (`CSMShadowNode` in TSL), point/spot/dir | Same + `<AccumulativeShadows>` / `<ContactShadows>` via drei | `ShadowGenerator` (PCF, PCSS, ESM, Cascaded Shadow Maps) | PCF3/PCF5, VSM, omni/spot/dir, clustered shadows |
| **Lighting** | Punctual, IBL (`PMREMGenerator`), LightProbes, RectAreaLight | Same + declarative `<Environment>` / `<Lightformer>` | Punctual, IBL, Lightmaps, Clustered/Area lights | Punctual, IBL/Box-projected cubemaps, Lightmapper, Clustered lighting |
| **Post-Processing** | `RenderPipeline` + TSL `pass()` / `mrt()` | `@react-three/postprocessing` (WebGL2/GLSL; TSL `RenderPipeline` manual) | `DefaultRenderingPipeline` (Bloom, SSAO, TAA, DOF, Motion Blur) | `CameraFrame` (HDR, MSAA, ACES, Bloom, SSAO, TAA, Vignette) + `RenderPass` |
| **Physics** | External: **Rapier3D** (`0.21.0` WASM: standard `-compat` or deterministic `-deterministic-compat`) | `@react-three/rapier` or imperative Rapier in `useFrame` | Built-in **Physics V2** (`HavokPlugin`, shared `PhysicsShape` + `PhysicsBody`) | External Rapier3D / Ammo.js / Cannon-es; no built-in Havok equivalent |
| **Character Controllers** | Rapier `KinematicCharacterController` (autostep, snap, slopes, impulses) | Rapier `KinematicCharacterController` (or drei/ecctrl) | Built-in `PhysicsCharacterController` | Custom or Rapier `KinematicCharacterController` |
| **Skeletal Animation** | `AnimationMixer`, `AnimationAction`, crossfade, morph targets | Same + `useAnimations` (drei); mutates refs directly | `AnimationGroup`, skeletal retargeting, blending | `AnimComponent` with built-in **Anim State Graph** (blend trees, transitions) |
| **glTF / GLB Loading** | `GLTFLoader` + DRACO / KTX2 / Meshopt; broad extension coverage | `useGLTF` / `useLoader` (Suspense-native in v9) | `SceneLoader` / `ImportMeshAsync`; full Khronos PBR extensions | `app.assets.loadFromUrl` / GLB container; Draco/Basis/KTX2 |
| **Multiplayer Integration** | Clean headless/shared-logic split; Rapier WASM on client & Node.js server | Good only if game state is externalized out of React renders | Strong (`NullEngine` for headless Node.js server validation + Havok) | Good; ECS decouples network sync scripts from rendering |
| **Mobile Performance** | Lean core, tree-shakeable; manual LOD, `InstancedMesh`, `BatchedMesh` | Risk of React re-render / GC spikes if per-frame mutations hit JSX | Heavier base bundle; strong `ThinInstance`, LOD, occlusion queries | Best-in-class mobile footprint; WebGPU transient/memoryless attachments |
| **Memory Management** | **Manual** (`dispose()` on geometry, material, texture, RT) | Automatic on unmount, but external loaders/textures still require explicit disposal | Explicit `dispose()` + `AssetContainer.dispose()` | Explicit `asset.unload()` / `resource.destroy()` |
| **React 19 Shell Isolation** | **100% isolated** — imperative engine mounts to `<canvas>` ref; React renders HUD only | **Coupled** — 3D scene shares React Fiber reconciler & StrictMode lifecycle | **100% isolated** — Engine mounts to `<canvas>` ref | **100% isolated** — `AppBase` mounts to `<canvas>` ref |

---

## 3. Approved Preferred Architecture (`@arcade/engine-3d`)

**Imperative Three.js (`0.187.x` baseline; verify latest stable compatible release before implementation) + `WebGPURenderer` + TSL + WebGL2 fallback + Rapier3D (`0.21.0`) inside an independent `@arcade/engine-3d` package.**

### Core Architectural Principles
1. **100% React 19 Shell Isolation:** Keeping the 60 Hz simulation loop, entity transforms, and Rapier fixed-timestep physics completely outside React's reconciler prevents GC spikes, StrictMode double-init bugs, and HUD re-render coupling. React 19 (`apps/web`) subscribes only to throttled UI state slices via Zustand 5.
2. **Clear Renderer Abstraction (Experimental `WebGPURenderer` Safeguard):** Because Three.js `WebGPURenderer` is still documented as **experimental**, `@arcade/engine-3d` must wrap renderer initialization, material creation, and post-processing behind an internal abstraction—never assuming every WebGPU feature automatically behaves identically on WebGL2.
3. **Targeted Rapier3D Usage (No Forced Determinism):**
   - Use `@dimforge/rapier3d-deterministic-compat` (`0.21.0`) **as a candidate only for titles that benefit from deterministic multiplayer/replay simulations** (e.g., Wave 1B *3D Car Football* or rollback combat).
   - Use standard `@dimforge/rapier3d-compat` (or lightweight local kinematics) for titles that do not require cross-device determinism (e.g., Wave 1A *3D Drop Four* cosmetic disc bounce).

---

## 4. Mandatory Pre-Finalization Validation Requirements

Before finalizing `@arcade/engine-3d` for production multiplayer:
1. **Renderer Fallback Independence:** Test the **complete asset, TSL material, lighting, shadow, and post-processing (`RenderPipeline`) suite** using **both automatic fallback and explicitly forced WebGL2**, verifying **functional and visual parity** (rather than pixel-identical rendering) against WebGPU.
2. **Rapier Build Benchmarking:** Benchmark `@dimforge/rapier3d-deterministic-compat` vs. standard `@dimforge/rapier3d-compat` using **identical simulation inputs** and document CPU step time, WASM bundle size, and memory differences.
3. **Cross-Platform Simulation Determinism:** Validate complete cross-platform simulation determinism across distinct CPU/OS targets by enforcing:
   - Fixed simulation timesteps (`dt = 1/60s` accumulator).
   - Controlled, seeded PRNG (no `Math.random()` inside physics/rules).
   - Deterministic object creation and event/collision iteration ordering.
4. **Ban Raw GLSL:** Do **not** use `ShaderMaterial`, `RawShaderMaterial`, or `onBeforeCompile`—author custom shaders strictly in **TSL (`three/tsl`)** and verify parity on both WebGPU and WebGL2.
5. **Context-Loss & Disposal:** Handle `webglcontextlost` / `webglcontextrestored` (and WebGPU `device.lost`) at the `@arcade/engine-3d` boundary and dispose all GPU resources explicitly on `destroy()`.
