# 3D Asset Pipeline & Optimization Standards

**Status:** Approved Pipeline Specification (Validated via Wave 1A) — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md)  
**Standards Referenced:** Khronos glTF 2.0 Specification, `gltf-transform`, `glTF-Validator`, `KTX2` / Basis Universal

---

## 1. Core Asset Contract (Khronos glTF 2.0)

1. **Delivery Format:** Ship single-file **`.glb`** binaries (never loose `.gltf` + `.bin` + raw PNGs) to minimize HTTP round-trips and ensure atomic caching.
2. **Coordinate System & Scale:** Right-handed, **+Y up, +Z forward**, **1 unit = 1 meter**. Keep node hierarchies shallow to reduce CPU matrix traversal cost.
3. **PBR Metallic-Roughness:** All materials must conform to glTF 2.0 PBR Metallic-Roughness (`Principled BSDF` in Blender). Pack **Occlusion (R) / Roughness (G) / Metallic (B)** into a single **ORM** texture to cut GPU sampler lookups and VRAM by 3×.
4. **Transparency Policy:** Use `OPAQUE` or `MASK` (alpha cutoff) wherever possible. Reserve `BLEND` strictly for thin glass/VFX because alpha-blended meshes require back-to-front sorting and cause mobile fill-rate stalls.

---

## 2. Blender → `.glb` Authoring Workflow

1. **Modeling & Retopology:** Sculpt high-poly detail as needed, then retopologize to clean, deformation-friendly quad topology. Convert all curves, metaballs, and text to meshes before export.
2. **UV Unwrapping:** Unwrap cleanly into `[0, 1]` space with consistent texel density and zero unintended overlap (except intentional mirrored/tiled trims).
3. **PBR Texture Baking:** Blender procedural shader nodes do **not** export to glTF. Bake high-poly/procedural detail via Cycles (*Selected to Active*) into 2D maps:
   - **Base Color / Emissive:** `sRGB` color space.
   - **Normal / ORM (AO, Roughness, Metallic):** `Non-Color` linear space.
4. **Rigging & Skinning:** Use Blender's **Armature** modifier. **Always apply transforms (`Ctrl+A` → Apply Scale)** so every mesh and armature rests at `(1, 1, 1)` scale before skinning and export.
5. **Animation & Retargeting:** Retarget library/mocap clips cleanly onto the target skeleton, clean keyframes, organize into **NLA Tracks** or **Active Actions**, and enable **Always Sample Animations** on export so IK/constraints bake cleanly into per-frame keyframes.

---

## 3. Compression, Texture Transcoding & Validation

Every `.glb` entering `apps/web/public/assets/` or per-game asset bundles must pass through **`@gltf-transform/cli`** and **`gltf-validator`**:

```bash
# 1. Inspect raw export for poly/texture/node anomalies
npx gltf-transform inspect raw-model.glb

# 2. Deduplicate, prune unused data, compress geometry (Meshopt) & textures (KTX2)
npx gltf-transform optimize raw-model.glb optimized-model.glb \
  --compress meshopt \
  --texture-compress ktx2

# 3. Validate against Khronos glTF 2.0 specification (must exit 0 with 0 errors)
npx gltf-validator optimized-model.glb
```

### Compression & Texture Policy
| Layer | Standard | Rationale |
| :--- | :--- | :--- |
| **Geometry / Animation** | **`EXT_meshopt_compression`** (default) | Compresses vertices, morph targets, and animation keyframes at the `bufferView` level with ultra-fast WASM decoding and minimal memory spikes |
| **Static High-Ratio Meshes** | **`KHR_draco_mesh_compression`** (optional) | Use only for large static environment props where wire size outweighs WASM decode CPU cost |
| **GPU Textures** | **`KHR_texture_basisu` (KTX2 / Basis Universal)** | Raw PNG/JPEG expands to `W × H × 4` bytes in VRAM (one 4K RGBA texture = 67 MB). KTX2 stays GPU-compressed and transcodes to native **BC7** (desktop) or **ASTC / ETC2** (mobile): use **ETC1S** for Base Color and **UASTC** for Normal / ORM maps |
| **LODs** | Discrete `.glb` LODs (`LOD0`, `LOD1`, `LOD2`) | Generate simplified meshes via `gltf-transform optimize --simplify-ratio 0.5` / `0.2` where camera distance varies significantly |

---

## 4. Pipeline Validation Gate (Wave 1A) & Provenance

- **Wave 1A Validation:** The full Blender → `.glb` → `gltf-transform` → KTX2 → `@arcade/engine-3d` loading & rendering pipeline must be validated end-to-end on **both WebGPU and WebGL2** during **Wave 1A (`3D Drop Four`)** before scaling asset production to Wave 1B or Wave 2.
- **Asset Manifest Requirement:** Maintain a versioned `assets-manifest.json` per game recording every `.glb`, HDRI, audio stem, and font with Source/Author, License (`Original Studio`, `CC0`, or commercial license ID), polycount, texture dimensions, compressed `.glb` byte size, and `gltf-validator` pass timestamp.
- **Zero Unverified Rips:** Third-party assets without explicit commercial/CC0 provenance are strictly forbidden.
- **Lazy Per-Game Loading:** Games load their `.glb` and KTX2 bundles dynamically on route entry via `@arcade/engine-3d`; the initial platform shell bundle stays free of game-specific 3D assets.
