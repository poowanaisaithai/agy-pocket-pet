import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import {
  applyDecay,
  mutateState,
  performPetAction,
  performPomodoroAction,
  performShopAction,
  readState,
  resolveDataDir,
  updateSettings,
  writeStateAtomic,
} from '../shared/state.mjs';
import { getSpecies } from '../shared/catalog.mjs';
import { getFloatingStatus, startFloatingPet, stopFloatingPet } from './floating-launcher.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = dirname(__dirname);
const UI_RESOURCE_URI = 'ui://pocket-pet/app.html';
const DEFAULT_HTML_PATH = join(PLUGIN_ROOT, 'dist', 'pet-app.html');

function parseCliDataDir(argv) {
  for (const arg of argv) {
    if (arg.startsWith('--data-dir=')) {
      return arg.slice('--data-dir='.length);
    }
  }
  return '';
}

const DATA_DIR = resolveDataDir(parseCliDataDir(process.argv.slice(2)));

function loadAppHtml() {
  const overridePath = process.env.POCKET_PET_APP_HTML;
  const target = overridePath && overridePath.trim() ? overridePath.trim() : DEFAULT_HTML_PATH;
  return readFileSync(target, 'utf8');
}

function buildResult(state, summaryText, floatingOverride = null) {
  const floating = floatingOverride || getFloatingStatus(DATA_DIR);
  const sp = getSpecies(state.pet.species);
  const text =
    summaryText ||
    `${sp.emoji} ${state.pet.name} (Lv.${state.pet.level}, ${state.pet.coins} coins) — ${state.pet.moodMessage || state.pet.mood}`;
  return {
    content: [{ type: 'text', text }],
    structuredContent: {
      state,
      floating,
    },
  };
}

function getFreshState() {
  const st = readState(DATA_DIR);
  const prevUpdated = st.updatedAt;
  const prevAlert = st.pomodoro?.lastAlertAt;
  applyDecay(st);
  if (st.pomodoro?.lastAlertAt !== prevAlert || st.updatedAt !== prevUpdated) {
    writeStateAtomic(DATA_DIR, st);
  }
  return st;
}

const server = new McpServer({
  name: 'pocket-pet',
  version: '1.0.0',
});

registerAppResource(
  server,
  'Pocket Pet UI',
  UI_RESOURCE_URI,
  {
    description: 'Interactive Pocket Pet habitat, shop, Pomodoro timer, and floating desktop launcher.',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: UI_RESOURCE_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: loadAppHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  })
);

registerAppTool(
  server,
  'open_pocket_pet',
  {
    title: 'Pocket Pet',
    description:
      'Open the Pocket Pet interactive companion UI (side panel, full-page view, or inline) with live stats, Live Chibi / Chibi HD / Pixel art styles, 7 articulated species, special poses, shop, Pomodoro eye-break timer, and Windows floating desktop pet launcher.',
    inputSchema: {
      tab: z.enum(['play', 'shop', 'pomodoro', 'settings']).optional().describe('Optional preferred view section'),
    },
    _meta: {
      ui: {
        resourceUri: UI_RESOURCE_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Pocket Pet' },
          { type: 'global', title: 'Pocket Pet' },
        ],
      },
    },
  },
  async () => {
    const st = getFreshState();
    return buildResult(st);
  }
);

registerAppTool(
  server,
  'interact_with_pet',
  {
    title: 'Interact with Pocket Pet',
    description:
      'Interact with the user Pocket Pet from chat: pat, feed, throw ball, nap/wake, perform special poses (wave, dance, sit, stretch, spin), switch species (cat, black_cat, dog, fox, dragon, slime, robot), switch artStyle (vector Live Chibi / chibi / pixel), control Pomodoro eye-break timer, or start/stop the Windows floating desktop pet overlay.',
    inputSchema: {
      action: z.enum(['status', 'pat', 'feed', 'ball', 'nap', 'wake', 'toggle_sleep', 'wave', 'dance', 'sit', 'stretch', 'spin']).optional(),
      species: z.enum(['cat', 'black_cat', 'dog', 'fox', 'dragon', 'slime', 'robot']).optional(),
      companionSpecies: z.enum(['none', 'cat', 'black_cat', 'dog', 'fox', 'dragon', 'slime', 'robot']).optional(),
      artStyle: z.enum(['chibi', 'pixel', 'vector']).optional(),
      scene: z.enum(['desk', 'sakura', 'neon', 'starry', 'beach', 'castle']).optional(),
      name: z.string().max(24).optional(),
      pomodoroAction: z.enum(['start', 'pause', 'resume', 'reset', 'skip', 'configure']).optional(),
      workMinutes: z.number().int().min(1).max(120).optional(),
      breakMinutes: z.number().int().min(1).max(60).optional(),
      floatingAction: z.enum(['start', 'stop', 'status']).optional(),
    },
    _meta: {
      ui: {
        resourceUri: UI_RESOURCE_URI,
      },
    },
  },
  async (args = {}) => {
    let floating = null;
    try {
      const st = mutateState(DATA_DIR, (cur, now) => {
        if (args.name || args.species || args.companionSpecies || args.artStyle || args.scene) {
          updateSettings(
            cur,
            {
              name: args.name,
              species: args.species,
              companionSpecies: args.companionSpecies,
              artStyle: args.artStyle,
              scene: args.scene,
            },
            now
          );
        }
        if (args.action && args.action !== 'status') {
          performPetAction(cur, args.action, null, now);
        } else {
          applyDecay(cur, now);
        }
        if (args.pomodoroAction) {
          performPomodoroAction(
            cur,
            {
              action: args.pomodoroAction,
              workMinutes: args.workMinutes,
              breakMinutes: args.breakMinutes,
            },
            now
          );
        }
        return cur;
      });

      if (args.floatingAction === 'start') {
        floating = await startFloatingPet(PLUGIN_ROOT, DATA_DIR);
      } else if (args.floatingAction === 'stop') {
        floating = await stopFloatingPet(DATA_DIR);
      }
      return buildResult(st, null, floating);
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: String(err?.message || err) }],
      };
    }
  }
);

// App-only tools called directly by the MCP App UI
registerAppTool(
  server,
  'pet_get_state',
  {
    title: 'Get Pet State',
    description: 'Read live Pocket Pet state and floating process status.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => buildResult(getFreshState())
);

registerAppTool(
  server,
  'pet_action',
  {
    title: 'Pet Care Action',
    description: 'Perform pat, feed, ball, sleep toggle, use treat, or special poses.',
    inputSchema: {
      action: z.enum(['pat', 'feed', 'ball', 'nap', 'wake', 'toggle_sleep', 'use_treat', 'wave', 'dance', 'sit', 'stretch', 'spin']),
      treatId: z.string().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ action, treatId }) => {
    try {
      const st = mutateState(DATA_DIR, (cur, now) => performPetAction(cur, action, treatId, now));
      return buildResult(st);
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: String(err?.message || err) }] };
    }
  }
);

registerAppTool(
  server,
  'pet_update_settings',
  {
    title: 'Update Pet Settings',
    description: 'Update name, species, companion, artStyle, language, sound, hook reactivity, or floating options.',
    inputSchema: {
      name: z.string().max(24).optional(),
      species: z.enum(['cat', 'black_cat', 'dog', 'fox', 'dragon', 'slime', 'robot']).optional(),
      companionSpecies: z.enum(['none', 'cat', 'black_cat', 'dog', 'fox', 'dragon', 'slime', 'robot']).optional(),
      artStyle: z.enum(['chibi', 'pixel', 'vector']).optional(),
      scene: z.string().optional(),
      language: z.enum(['th', 'en']).optional(),
      soundEnabled: z.boolean().optional(),
      reactToAgent: z.boolean().optional(),
      floatingScale: z.number().min(0.75).max(1.5).optional(),
      floatingWalk: z.boolean().optional(),
      floatingShowPomodoro: z.boolean().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (patch) => {
    const st = mutateState(DATA_DIR, (cur, now) => updateSettings(cur, patch, now));
    return buildResult(st);
  }
);

registerAppTool(
  server,
  'pet_shop_action',
  {
    title: 'Pet Shop Action',
    description: 'Buy or equip hats, scenes, and treats.',
    inputSchema: {
      kind: z.enum(['hat', 'scene', 'treat']),
      itemId: z.string(),
      action: z.enum(['buy_or_equip', 'unequip']).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ kind, itemId, action }) => {
    try {
      const st = mutateState(DATA_DIR, (cur, now) => performShopAction(cur, { kind, itemId, action }, now));
      return buildResult(st);
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: String(err?.message || err) }] };
    }
  }
);

registerAppTool(
  server,
  'pet_pomodoro_action',
  {
    title: 'Pet Pomodoro Action',
    description: 'Control Pomodoro / Eye-break timer.',
    inputSchema: {
      action: z.enum(['start', 'pause', 'resume', 'reset', 'skip', 'configure']),
      workMinutes: z.number().int().min(1).max(120).optional(),
      breakMinutes: z.number().int().min(1).max(60).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ action, workMinutes, breakMinutes }) => {
    const st = mutateState(DATA_DIR, (cur, now) =>
      performPomodoroAction(cur, { action, workMinutes, breakMinutes }, now)
    );
    return buildResult(st);
  }
);

registerAppTool(
  server,
  'pet_toggle_floating',
  {
    title: 'Toggle Floating Desktop Pet',
    description: 'Start or stop the native Windows floating desktop pet overlay.',
    inputSchema: {
      action: z.enum(['start', 'stop', 'toggle']).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ action = 'toggle' } = {}) => {
    const current = getFloatingStatus(DATA_DIR);
    let floating;
    if (action === 'start' || (action === 'toggle' && !current.running)) {
      floating = await startFloatingPet(PLUGIN_ROOT, DATA_DIR);
    } else {
      floating = await stopFloatingPet(DATA_DIR);
    }
    if (floating?.error) {
      return {
        isError: true,
        content: [{ type: 'text', text: floating.error }],
        structuredContent: {
          state: getFreshState(),
          floating,
        },
      };
    }
    return buildResult(getFreshState(), null, floating);
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
