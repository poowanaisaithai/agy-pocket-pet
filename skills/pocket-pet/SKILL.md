---
name: pocket-pet
description: Open or interact with the user's Pocket Pet companion (Pixel Art or Vector 2D across 6 species), run care actions, manage Pomodoro eye-break timers, or launch the Windows floating desktop pet mode.
---

# Pocket Pet Companion

Use the `pocket-pet_pet` MCP tools when the user asks to open, view, feed, pat, play with, customize, or float their Pocket Pet, or start a Pomodoro / eye-break timer with their pet.

## Guidelines

1. **Opening the Pet UI**: Call `open_pocket_pet` when the user wants to see or open the Pocket Pet panel (`aux_pane` / full-page view).
2. **Direct Actions from Chat**: Call `interact_with_pet` when the user asks to:
   - Care for the pet (`action`: `pat`, `feed`, `ball`, `nap`, `wake`, `toggle_sleep`)
   - Switch species (`cat`, `dog`, `fox`, `dragon`, `slime`, `robot`) or companion buddy (`companionSpecies`)
   - Switch art style (`artStyle`: `pixel` or `vector`) or scene (`desk`, `sakura`, `neon`, `starry`, `beach`, `castle`)
   - Control the Pomodoro / eye-break timer (`pomodoroAction`: `start`, `pause`, `resume`, `reset`, `skip`, `configure` with `workMinutes` / `breakMinutes`)
   - Launch or close the Windows floating desktop pet overlay (`floatingAction`: `start` or `stop`)
3. Keep chat replies brief and playful in the user's language, since the interactive UI card renders directly in Antigravity.
