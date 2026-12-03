<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Pocket Pet Logo" />
  <h1>Pocket Pet</h1>
  <p><strong>Interactive companion pet plugin for Antigravity</strong></p>
  <p>Articulated 2D Live Chibi rig across 7 species, 5 special poses, body-part hit-zones, real-time agent lifecycle reactions, XP &amp; gear shop, Pomodoro eye-break timer, and a Windows floating desktop pet overlay.</p>
</div>

---

## Meet the 7 Pets

| <img src="assets/chibi/cat.png" width="82" alt="Ginger Cat" /> | <img src="assets/chibi/black_cat.png" width="82" alt="Black Cat" /> | <img src="assets/chibi/dog.png" width="82" alt="Shiba Inu" /> | <img src="assets/chibi/fox.png" width="82" alt="Arctic Fox" /> | <img src="assets/chibi/dragon.png" width="82" alt="Tiny Dragon" /> | <img src="assets/chibi/slime.png" width="82" alt="Jelly Slime" /> | <img src="assets/chibi/robot.png" width="82" alt="Bot Buddy" /> |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **🐱 Ginger Cat** | **🐈‍⬛ Black Cat** | **🐶 Shiba Inu** | **🦊 Arctic Fox** | **🐉 Tiny Dragon** | **🫧 Jelly Slime** | **🤖 Bot Buddy** |
| *Grilled Fish* | *Grilled Salmon* | *Crunchy Bone* | *Forest Berries* | *Flame Berry* | *Honey Drop* | *Energy Cell* |

---

## Features

- **🎀 Live Chibi (Articulated 2D Rig)** — Smooth 60 FPS hierarchical bone kinematics in `ui/rig-model.js` with independent pivots for:
  - Head & neck tilt with 2.5D pointer-tracking parallax
  - Left & right ears / horns / antenna / slime droplet micro-twitches
  - Glossy multi-layer anime eyes (blinking, mouse tracking, happy `^ ^`, laugh `> <`, star `★`, wink, and sleep)
  - Left & right shoulder-pivoted arms/paws (with toe beans when waving or dancing) and hip-pivoted legs
  - Two-segment wagging tails (`cat`, `fox`, `dragon`), flapping wings (`dragon`), and secondary-motion collar bells (`cat`, `dog`)
- **✨ 5 Special Poses & Body-Part Hit-Zones** — Trigger **Wave (`wave`)**, **Dance (`dance`)**, **Sit (`sit`)**, **Stretch (`stretch`)**, and **Spin (`spin`)** from the Play tab, chat tools, or floating pet right-click menu. Click directly on the pet's **head** (headpat), **belly/paws** (tickle), or **tail** (startled flick) for distinct reactions.
- **🎨 3 Switchable Art Styles & Companion Buddy** — Switch anytime between **🎀 Live Chibi** (`vector`), **🌸 Chibi HD** (`chibi`), and **👾 Pixel Art** (`pixel`), plus optionally add a 2nd companion buddy walking in the habitat.
- **🤖 Real-Time Agent Lifecycle Reactions** — Hooks in `hooks.json` (`SessionStart`, `PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`) automatically make your pet think, code on a glowing mini-laptop, read with a magnifying glass, or celebrate completed turns.
- **🪙 XP, Levels, Shop & Treats** — Earn XP and coins from caring for your pet, agent tool calls, and Pomodoro cycles. Unlock 7 hats (`crown`, `wizard`, `headphones`, `sunglasses`, `bow`, `scarf`, `halo`), 6 animated scenes (`desk`, `sakura`, `neon`, `starry`, `beach`, `castle`), and special treats.
- **🍅 Pomodoro & Eye-Break Timer** — Built-in presets (`25/5`, `20/2` eye-break, `50/10` deep work) and custom durations synced with a live countdown pill.
- **🪟 Windows Floating Desktop Pet** — Native transparent always-on-top WPF overlay (`desktop/floating-pet.ps1`) featuring the articulated Live Chibi rig, screen wandering, drag-and-drop, body-part click zones, right-click special poses menu, and live state sync with the Antigravity UI.
- **🌐 Bilingual UI** — Switchable **Thai (`th`)** and **English (`en`)** interface and reactions.

---

## Installation

### Prerequisites

- **Antigravity** (with plugin support)
- **Node.js** `>= 20`
- **Windows** (optional — required only for the WPF Floating Desktop Pet overlay)

### Setup

1. Clone this repository into your Antigravity plugins directory:

   **Windows (PowerShell):**
   ```powershell
   git clone https://github.com/poowanaisaithai/agy-pocket-pet.git "$env:USERPROFILE\.gemini\config\plugins\pocket-pet"
   Set-Location "$env:USERPROFILE\.gemini\config\plugins\pocket-pet"
   npm install
   npm run build
   ```

   **macOS / Linux:**
   ```bash
   git clone https://github.com/poowanaisaithai/agy-pocket-pet.git ~/.gemini/config/plugins/pocket-pet
   cd ~/.gemini/config/plugins/pocket-pet
   npm install
   npm run build
   ```

2. Restart or reload plugins in Antigravity so `mcp_config.json` and `hooks.json` are picked up.

---

## Usage

### In Antigravity Chat
Ask the agent using natural prompts (the `pocket-pet` skill and MCP tools handle it automatically):
- `"เปิดหน้าต่าง Pocket Pet"` / `"Open Pocket Pet"` (`open_pocket_pet`)
- `"ลูบหัวและให้อาหารน้องสัตว์เลี้ยง"` (`interact_with_pet`)
- `"ให้น้องเต้นดุ๊กดิ๊ก"` / `"Make my pet wave"` (`interact_with_pet` with `action: "dance"` / `"wave"`)
- `"เปิดโหมดสัตว์เลี้ยงลอยบนหน้าจอและเริ่ม Pomodoro 25 นาที"`

### Floating Desktop Pet Controls (Windows)
- **Click** head / belly / tail to pat, tickle, or poke
- **Double-click** to throw a bouncing ball
- **Drag** anywhere on screen to reposition
- **Right-click** for Care actions, Special Poses (`wave`, `dance`, `sit`, `stretch`, `spin`), Species, Art Style, Pomodoro, Walk toggle, and Scale (`75%`–`150%`)

---

## Development & Testing

Run from the plugin root directory:

```powershell
# Rebuild the self-contained MCP App UI bundle (dist/pet-app.html)
npm run build

# Run the full test suite (UI bundle, rig kinematics, state, hooks, MCP stdio, WPF launcher)
npm test

# Validate Windows WPF rendering across all 6 species and 5 special poses without opening a window
powershell -NoProfile -ExecutionPolicy Bypass -File desktop/floating-pet.ps1 -DryRun
```

---

## Project Structure

```text
pocket-pet/
├── assets/
│   ├── logo.svg                  # Plugin icon
│   └── chibi/*.png               # 6 transparent Chibi HD species sprites
├── desktop/
│   └── floating-pet.ps1          # Windows WPF always-on-top articulated desktop pet
├── scripts/
│   ├── build-ui.mjs              # Bundles ui/ into self-contained dist/pet-app.html
│   ├── pet-hook.mjs              # Agent lifecycle hook handler
│   └── process-chibi.ps1         # Chibi PNG background removal helper
├── server/
│   ├── index.mjs                 # MCP stdio server (open_pocket_pet, interact_with_pet, app tools)
│   └── floating-launcher.mjs     # Spawns/stops floating-pet.ps1 cleanly
├── shared/
│   ├── catalog.json              # Species palettes, pixel frames, hats, scenes, treats, i18n
│   ├── catalog.mjs               # Catalog loader & lookup helpers
│   └── state.mjs                 # Atomic state persistence, decay, rewards, actions, Pomodoro
├── skills/pocket-pet/
│   └── SKILL.md                  # Agent guidance skill
├── test/
│   └── smoke.test.mjs            # End-to-end & unit test suite
├── ui/
│   ├── rig-model.js              # Pure 2D hierarchical Live Chibi rig & pose kinematics
│   ├── renderer.js               # HTML5 Canvas habitat, scenes, particles, hit-zones
│   ├── app.js                    # MCP App client logic & WebAudio cute SFX
│   └── template.html             # UI layout & theme-aware styles
├── hooks.json                    # Antigravity lifecycle hooks registration
├── mcp_config.json               # MCP server configuration
├── package.json
└── plugin.json                   # Antigravity plugin manifest
```
