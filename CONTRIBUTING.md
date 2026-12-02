# Contributing to VX-99 Nightstalker

Thank you for contributing! Follow these steps to keep the codebase clean and playable:

## Local Setup
1. Fork the repository and clone your fork.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the local dev server:
   ```bash
   npm run dev
   ```

## Coding Standards
- Keep Three.js rendering, physics, audio, and world-building isolated inside `src/engine/`.
- Always dispose newly created geometries, materials, textures, event listeners, and timers on cleanup.
- Keep React UI components modular under `src/components/website/` and `src/components/game/`.
- Update `src/config/faqData.js` and `index.html` `FAQPage` JSON-LD together whenever changing gameplay FAQ answers.

## Before Opening a Pull Request
Run both verification commands locally and ensure they pass with zero errors:
```bash
npm test
npm run build
```
