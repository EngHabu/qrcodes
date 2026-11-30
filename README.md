# QR Studio (`EngHabu/qrcodes`)

Static QR code generator web app designed for GitHub Pages (`https://enghabu.github.io/qrcodes/`).

## Features

- **100% Client-Side Default (Direct / Offline Mode):** All QR encoding, vector SVG rendering, high-resolution PNG export, and 3D Binary STL generation happen directly in the browser. Nothing leaves your device.
- **All Standard QR Code Types:**
  - URL / Link, Plain Text, vCard 3.0, Wi-Fi (WPA/WEP/nopass + hidden SSID), Email (`mailto:`), SMS (`SMSTO:`), Phone (`tel:`), Calendar Event (`VEVENT`), and Geo Location (`geo:`).
- **Visual Customization:**
  - 7 module/dot styles: `square`, `rounded`, `dots`, `classy`, `classy-rounded`, `extra-rounded`, `diamond`.
  - Independent finder pattern ("eye") frame and inner dot styles (`square`, `rounded`, `circle`, `leaf`) with optional custom eye colors.
  - Solid, linear gradient (with angle), and radial gradient foreground fills; solid or transparent background.
  - Center Logo (PNG/SVG/JPEG) or Emoji overlay with automatic Error Correction Level `H` (30%) upgrade and module excavation.
  - Scannable Circular QR Code mode that preserves the standard QR square and quiet zone while filling the outer circular crescents with matching decorative dots and an optional outer ring.
- **Exports (PNG, SVG, 3D-Printable STL):**
  - **PNG:** 512 / 1024 / 2048 / 4096 px with optional transparent background.
  - **SVG:** Clean self-contained vector SVG (gradients, embedded logos/emojis, circular frame).
  - **STL:** Watertight Binary STL generated in the browser with configurable physical size, base plate thickness, QR relief height, base shape (square, rounded, circle), raised border, keychain hole, inverted/recessed mode, filament color-swap Z-height callout, and interactive Three.js 3D orbit/zoom preview.
- **Optional "Host in Repo" Mode (GitHub Pages):**
  - Strictly opt-in with prominent public-repository warnings (never use for secrets, Wi-Fi passwords, or private contacts).
  - **Dynamic URL Redirects** (`public/r/<slug>/index.html` → `https://enghabu.github.io/qrcodes/r/<slug>/`) with strict `http://` / `https://` URL validation and XSS-safe escaping.
  - **Hosted Public Pages** (`public/p/<slug>/index.html` → `https://enghabu.github.io/qrcodes/p/<slug>/`) with zero-JS strict Content-Security-Policy and strictly escaped static HTML templates (Bio & Links, Public Note, Public vCard).
  - Supports both fine-grained GitHub PAT (`Contents: Read & Write`, `sessionStorage` by default with opt-in `localStorage` & Clear/Logout) and a zero-token fallback (download HTML or open prefilled GitHub "Create new file" URL).

## Architecture Note: Pure TypeScript vs. WASM

Pure TypeScript/JS is used throughout instead of WebAssembly:
- QR matrix generation (`qrcode`), neighbor-aware SVG path generation, Canvas PNG rasterization, and Binary STL mesh generation (`ArrayBuffer`/`DataView`) all complete in a few milliseconds natively in the browser with zero WASM toolchain overhead or binary bloat.
- The interactive 3D preview uses Three.js in a lazy-loaded chunk so the initial page load stays fast.

## Local Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npm test
npm run build
```

## GitHub Pages Deployment

`.github/workflows/pages.yml` automatically runs tests, builds the Vite app with `VITE_BASE_PATH=/qrcodes/`, and deploys `dist/` (including any hosted files under `public/r/` and `public/p/`) to GitHub Pages on pushes to `main`.
