# VX-99 Nightstalker — 3D WebGL Aerial Pursuit & Gunship Combat

**Play Live:** https://tejapriyan.github.io/Night-Stalker/  
**Repository:** https://github.com/TejaPriyan/Night-Stalker

A solo, high-speed 3D WebGL aerial combat and pursuit browser game built with **React**, **Vite**, **Three.js**, and procedural **Web Audio synthesis**. Visit the interactive hangar website, customize one of **4 modified combat aircraft** and **6 procedural PBR liveries** live in 3D, and click **PLAY NOW** (or **AI AUTO-PLAY**) to launch directly into combat with zero downloads.

---

## Highlights & Features

- **Interactive Tactical Website & Live 3D Hangar**: Inspect and rotate all 4 playable modified aircraft and 6 stealth liveries in real time before deploying.
- **Pure Solo Combat (Zero Clutter)**: Fly solo through an expanded **1500m × 1500m** metropolis, ocean, mountain canyon, **volumetric cloud deck (112m–205m)**, **240m sky ceiling**, and glowing **Aerial Sky Boost Rings**.
- **4 Playable Modified 3D Aircraft**:

| Aircraft | Role | Primary Weapon | Specialty |
| --- | --- | --- | --- |
| **F-44 Razorwing** | VTOL Pursuit Fighter | Twin 25mm Vulcan Cannons | Fastest chase speed, swept-forward wings, ducted lift fans, 130 Nitro |
| **VX-99 Nightstalker** | Stealth Attack Gunship | M230-X 30mm Rotary | Balanced 5-blade stealth airframe, 56 Hydra rockets |
| **A-12 Titan Heavy** | Armored Assault Warship | 40mm Heavy Autocannon | Coaxial twin counter-rotating rotors, +45% Hull HP, 6-rocket salvos |
| **X-09 Phantom** | Experimental Railgun Striker | EM-90 Plasma Railgun | Delta-wing airframe, 390 m/s cyan plasma rail bolts |

- **5 Combat Modes**:
  1. **Sky Pursuit Chase** (*Flagship*): Chase fleeing SU-57 Phantom Ace Bandits weaving between skyscrapers and clouds before the escape countdown expires.
  2. **Wave Survival**: Escalating solo waves with Phantom Jets, Wasp Kamikaze Drones, KA-90 Vipers, SAM batteries, and Leviathan Boss waves.
  3. **Boss Assault**: Solo showdown against a multi-phase **Leviathan Sky Fortress** (Phase-2 overdrive shield & reinforcements below 50% HP).
  4. **Carrier Defense**: Scramble off the CVN-78 supercarrier deck and defend it from air raiders.
  5. **Free Roam Sky Arena**: Open skies to practice flight, test all 4 aircraft, and collapse skyscrapers.
- **Tactical Abilities, VFX & Procedural Audio**:
  - **AI Auto-Play Pilot Mode (`[T]`)**: Smart combat autopilot that chases fleeing jets with Nitro, dodges skyscrapers, leads shots, fires rockets/missiles, pops flares/Barrel Rolls against SAMs, blasts EMP against drone swarms, and collects Supply Orbs — toggleable live anytime or launched directly from the website!
  - **Rechargeable Tactical Energy Shield + Fair Hull HP**: Dual-layer protection with automatic shield recharge, post-hit i-frames, and Kill Siphon rewards (`+Shield/+Hull/+Nitro` on takedowns).
  - **Nitro Afterburner (`SHIFT`)** with Sonic Boom shockwave, FOV speed warp, 3D Speed Lines, and Wingtip Contrails.
  - **360° Barrel-Roll Evade Dash (`X`)** to dodge incoming homing missiles.
  - **360° EMP Shockwave Blast (`Z`)** to vaporize nearby missiles/drones and stun hostiles.
  - **Predictive Lead Aim Diamond**, **Off-Screen Directional Chase Arrow**, **Heading-Rotated Radar**, **Gun Heat gauge**, and **RWR missile-lock cockpit alarms**.
  - **100% Procedural Web Audio Engine** + 138 BPM combat synthwave soundtrack.
- **SEO, GEO & AEO Ready**: Full Open Graph / Twitter Cards, `VideoGame` + `WebApplication` + `FAQPage` + `HowTo` JSON-LD schemas, matching visible FAQ section, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, and `site.webmanifest`.

---

## Controls (Pursuit Arcade Preset)

| Input | Action |
| --- | --- |
| `W / S` or `↑ / ↓` | High-Speed Thrust / Airbrake Reverse |
| `A / D` or `← / →` | Bank & Strafe Left / Right |
| `E / Q` or `PgUp / Ctrl` | Climb High (up to 240m) / Dive |
| `SHIFT` | Nitro Afterburner Boost + Sonic Boom |
| `X` | 360° Barrel-Roll Evade Dash |
| `Z` | 360° EMP Shockwave Blast |
| `Mouse` | Aim 3D Reticle & Smooth Turning (`V` toggles pointer lock) |
| `Hold LMB` / `1` | Auto-Fire Primary Cannon / Railgun |
| `RMB` / `2` | Hydra 70 AoE Rocket Salvo |
| `SPACE` / `MMB` / `3` | High-G Homing Seeker Missile |
| `F` | Deploy IR Thermal Flare Decoys |
| `T` | Toggle AI Auto-Play Pilot Mode |
| `N` / `C` / `M` / `B` | FLIR Thermal / Camera View / Music / Weather |
| `ESC` / `P` | Pause Menu & Live Aircraft / Settings Switcher |

*(A **Classic Pilot** control preset is also available in the Hangar and Pause menu.)*

---

## Project Architecture

```text
├── .github/                  # CI workflow, issue templates, PR template
├── public/                   # SEO/GEO/AEO assets (robots.txt, sitemap.xml, llms.txt, favicon.svg, og-image.svg)
├── src/
│   ├── components/
│   │   ├── ErrorBoundary.jsx # Runtime & WebGL fault recovery boundary
│   │   ├── website/          # Navbar, HeroSection, MissionsSection, HangarSection, ArsenalSection, PilotRecordSection, FaqSection, Footer
│   │   └── game/             # GameView, CombatHUD, PauseModal, DebriefModal
│   ├── config/               # gameConfig.js, faqData.js
│   ├── engine/               # GameEngine, HelicopterBuilder (4 aircraft), WorldBuilder, EnemyFactory, Materials, ObjectPool, AudioEngine, WeatherSystem, HangarPreview
│   ├── styles/               # global.css, website.css, hud.css
│   └── utils/                # storage.js (localStorage career & settings)
├── tests/                    # Automated verification suite
├── index.html                # SEO + Open Graph + JSON-LD structured data
├── vercel.json               # Deployment & security headers config
└── vite.config.js            # Vite + React build config
```

---

## Local Development & Verification

### Prerequisites
- **Node.js** 20+ and **npm** 10+

### Quick Start
```bash
npm install
npm run dev
```
Open **http://127.0.0.1:5173/** in a WebGL-enabled browser.

### Scripts
```bash
npm run dev      # Start local Vite development server
npm test         # Run automated logic, config, build & SEO/GEO/AEO verification tests
npm run build    # Build optimized production bundle to dist/
npm run preview  # Preview production build locally
```

---

## Deployment

This project is a static Vite + React SPA ready for one-click deployment on **Vercel**, **Netlify**, **Cloudflare Pages**, or **GitHub Pages**:
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- Includes [vercel.json](vercel.json) with security headers, immutable asset caching, and proper `Content-Type` headers for `llms.txt` and `site.webmanifest`.

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).  
Licensed under the **MIT License** — see [LICENSE](LICENSE).
