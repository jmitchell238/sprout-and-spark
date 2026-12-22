import type Phaser from 'phaser';
import { loadGameData } from '../data/load';
import { shareLines } from '../save/playLog';
import type { SaveHooks } from '../save/saveStore';
import { createFrameStats } from './frames';
import { createRateLimiter, log, logError, logWarn, logger } from './log';
import { browserShareEnv, buildLogText, deviceShortName, logFileName, shareTextFile, type ShareResult } from './logShare';
import { playLog } from './recorder';

/**
 * The browser side of the two logs: launch facts, errors, page hide and show, scene visits and their frame times, save
 * writes, and what the play log needs (touches, visibility, which screen is up). Raw taps are never logged.
 * Everything is wrapped so it can never throw, and nothing is awaited by the game.
 */
const TICK_MS = 5000;
/** The screens where time counts as playing (not the title or the grown-up screens). */
const PLAY_SCENES = new Set(['Board', 'Fight', 'Book', 'Map', 'Shop', 'Settings']);

/** An error that repeats every frame must not push everything else out of the log. */
const errorLimit = createRateLimiter(2, 0);

const frames = createFrameStats();
let lastFrame = 0;
let scene: string | null = null;
let saves = 0;

function safe(run: () => void): void {
  try {
    run();
  } catch {
    // diagnostics never throw
  }
}

export const saveHooks: SaveHooks = {
  selected(id, data) {
    playLog.saveLoaded(id, data);
    playLog.setPlayer(id);
  },
  written(id, data) {
    saves += 1;
    playLog.saveWritten(id, data);
    if (document.visibilityState === 'hidden') void playLog.flush();
  },
  failed(error) {
    if (errorLimit(performance.now())) logError('save', 'write failed', { error: String(error) });
  },
};

export function saveFellBack(error: unknown): void {
  logWarn('save', 'IndexedDB not usable, saving to localStorage', { error: String(error) });
}

/** Device facts only (nothing about the player). */
export function deviceFacts(): Record<string, string> {
  const info: Record<string, string> = { version: __APP_VERSION__ };
  safe(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    info.device = deviceShortName(nav.userAgent, nav.maxTouchPoints);
    info.browser = /Version\/[\d.]+|(?:Chrome|CriOS|Firefox)\/[\d.]+/.exec(nav.userAgent)?.[0] ?? 'unknown';
    info.screen = `${screen.width}x${screen.height} at ${window.devicePixelRatio}x`;
    info.viewport = `${window.innerWidth}x${window.innerHeight}`;
    info.standalone = String(nav.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches);
  });
  return info;
}

/** Write the frame summary of the current visit (and start counting again). */
function summarise(): void {
  const summary = frames.take();
  if (summary && scene) {
    log('frames', scene, { ...summary, saves });
    saves = 0;
  }
}

function enter(key: string): void {
  if (scene === key) return;
  summarise();
  scene = key;
  log('scene', key);
  playLog.setCounting(PLAY_SCENES.has(key));
}

function leave(key: string): void {
  if (scene !== key) return;
  summarise();
  scene = null;
  playLog.setCounting(false);
}

export function startDiagnostics(): void {
  safe(() => {
    void logger.start().then((launch) => log('start', `launch ${launch}`, deviceFacts()));
    void playLog.load();
  });

  safe(() => {
    window.addEventListener('error', (event) => {
      if (errorLimit(performance.now())) logError('error', event.message || 'error event', { line: event.lineno, col: event.colno, stack: event.error?.stack });
    });
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason as { message?: string; stack?: string } | undefined;
      if (errorLimit(performance.now())) logError('error', 'unhandled rejection', { reason: reason?.message ?? String(event.reason), stack: reason?.stack });
    });
  });

  safe(() => {
    let inside = false;
    for (const name of ['error', 'warn'] as const) {
      const original = console[name].bind(console);
      console[name] = (...args: unknown[]): void => {
        original(...args);
        if (inside) return;
        inside = true;
        safe(() => {
          if (!errorLimit(performance.now())) return;
          const text = args.map((arg) => (typeof arg === 'string' ? arg : arg instanceof Error ? (arg.stack ?? arg.message) : JSON.stringify(arg))).join(' ');
          if (name === 'error') logError('console', text);
          else logWarn('console', text);
        });
        inside = false;
      };
    }
  });

  safe(() => {
    const flush = (): void => {
      void logger.flush();
      void playLog.flush();
    };
    const onVisibility = (): void => {
      const hidden = document.visibilityState === 'hidden';
      log('page', hidden ? 'hidden' : 'shown');
      // The visit so far is written now: an iPad often closes a hidden game without another word.
      if (hidden) summarise();
      lastFrame = 0;
      playLog.setVisible(!hidden);
      if (hidden) flush();
    };
    playLog.setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', (event) => {
      log('page', 'pagehide', { persisted: event.persisted });
      summarise();
      flush();
    });
    window.addEventListener('pageshow', (event) => log('page', 'pageshow', { persisted: event.persisted }));
    window.addEventListener('pointerdown', () => safe(() => playLog.touch()), { capture: true, passive: true });
    setInterval(() => safe(() => playLog.tick()), TICK_MS);
  });
}

/** Scene visits, frame times and a lost graphics context. */
export function watchGame(game: Phaser.Game): void {
  safe(() => {
    game.events.once('ready', () => {
      safe(() => {
        for (const each of game.scene.scenes) {
          const key = each.sys.settings.key;
          for (const name of ['start', 'resume', 'wake']) each.sys.events.on(name, () => safe(() => enter(key)));
          for (const name of ['pause', 'sleep', 'shutdown']) each.sys.events.on(name, () => safe(() => leave(key)));
        }
        game.canvas.addEventListener('webglcontextlost', () => logError('gl', 'webglcontextlost'));
        game.canvas.addEventListener('webglcontextrestored', () => log('gl', 'webglcontextrestored'));
      });
    });
    game.events.on('step', () => {
      const t = performance.now();
      if (lastFrame !== 0) frames.add(t - lastFrame);
      lastFrame = t;
    });
  });
}

/** Both logs as one text file, handed to the share sheet (or downloaded). Call straight from a tap. */
export function shareLog(): Promise<ShareResult> {
  const now = new Date();
  const info = deviceFacts();
  const text = buildLogText({ ...info, launch: String(logger.launch()), created: now.toISOString() }, shareLines(playLog.data(), loadGameData()), logger.lines());
  return shareTextFile(browserShareEnv(), {
    fileName: logFileName(__APP_VERSION__, now),
    subject: `Sprout & Spark log ${__APP_VERSION__} ${info.device ?? ''}`,
    content: text,
  });
}

export async function clearLogs(): Promise<void> {
  await Promise.all([logger.clear(), playLog.clear()]);
}
