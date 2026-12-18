# Scratch 3D Engine — Static Asset Conversion Website

100% client-side asset workbench for converting 3D models, textures, animations, and fonts into checksum-validated segmented `.txt` archives ready for `DeveloperProject.sb3` and `ShowcaseAdventure.sb3`.

## Opening Locally (`file://`) & GitHub Pages Hosting
- **Direct local use**: Open `converter/website/index.html` directly in any browser (`file://`). All UI scripts are bundled into classic non-module `js/converter.bundle.js` so buttons, file pickers (`Select File from Computer…`), drag-and-drop, samples, and the 3D canvas work without an HTTP server or CORS module errors.
- **GitHub Pages**: Serve `converter/website/` directly as a static GitHub Pages root (zero server uploads, zero runtime dependencies, zero user account required).
- **Rebuilding the bundle**: After editing any ES module under `converter/website/js/`, run `node converter/build_bundle.mjs` to regenerate `converter/website/js/converter.bundle.js`.

- **Scratch Import Cache (`ENGINE_IMPORT_CACHE`)**: Import converted `.txt` rows into the Stage list `ENGINE_IMPORT_CACHE`, then click the Green Flag (or **Absorb** in the Unity Asset Library). Validated payloads are absorbed non-destructively into `ENGINE_ASSET_ARCHIVE` / `ENGINE_TEXTURE_ARCHIVE` / `ENGINE_ANIMATION_ARCHIVE` / `ENGINE_FONT_ARCHIVE` without overwriting existing assets.

## Supported Formats
- **Models (`AST1` → `ENGINE_ASSET_ARCHIVE`)**: `.obj` (+ `.mtl`), `.stl` (binary & ASCII), `.ply` (ASCII & LE binary), `.gltf`, `.glb`, ASCII `.fbx` (with n-gon triangulation, vertex welding, normal/UV generation, LOD0/LOD1/LOD2 simplification, multi-mesh merge, and validation).
- **Textures (`TEX1` → `ENGINE_TEXTURE_ARCHIVE`)**: `.png`, `.jpg`, `.webp`, `.svg` resized to `16×16` / `32×32` / `64×64`.
- **Animations (`ANM1` → `ENGINE_ANIMATION_ARCHIVE`)**: GLTF/GLB keyframe & skeletal animation pruning + custom sample motion clips.
- **Fonts (`FONT1` → `ENGINE_FONT_ARCHIVE`)**: `.ttf` / `.otf` SFNT `cmap`/`glyf` extraction into compact `0..4 × 0..6` stroke descriptors.

## Node Verification
Run `node converter/cli_verify.mjs` to exercise all parsers, simplifiers, exporters, checksums, classic bundle compilation, and static UI checks.
