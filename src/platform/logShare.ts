import { log, logWarn } from './log';

/** Turn the log into one text file and hand it to the share sheet (ported from Leafguard). No network use. */
const pad = (n: number): string => String(n).padStart(2, '0');

/** 'iPad', 'iPhone', 'Android', 'Windows', 'Mac' or 'Linux' (a short name for a subject line). */
export function deviceShortName(userAgent: string, touchPoints = 0): string {
  if (/iPad/i.test(userAgent)) return 'iPad';
  if (/iPhone|iPod/i.test(userAgent)) return 'iPhone';
  if (/Android/i.test(userAgent)) return 'Android';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return touchPoints > 1 ? 'iPad' : 'Mac'; // iPadOS reports itself as a Mac
  if (/Windows/i.test(userAgent)) return 'Windows';
  if (/Linux|X11/i.test(userAgent)) return 'Linux';
  return 'device';
}

/** '2026-12-22-1403' in the device's local time. */
export function fileStamp(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function logFileName(version: string, date: Date): string {
  return `sprout-and-spark-log-${version}-${fileStamp(date)}.txt`;
}

/** The text file: a short header, the play log, then the event lines. Nothing else goes in. */
export function buildLogText(header: Record<string, string>, play: readonly string[], events: readonly string[]): string {
  const top = Object.entries(header).map(([key, value]) => `${key}: ${value}`);
  return `${['Sprout & Spark log', ...top, '== PLAY LOG ==', ...play, `== EVENTS (${events.length}) ==`, ...events].join('\n')}\n`;
}

export interface FileToShare {
  fileName: string;
  /** The words of the message. */
  subject: string;
  content: string;
}

/** The browser's sharing abilities. Tests pass fakes. */
export interface ShareEnv {
  makeFile?: (content: string, fileName: string) => unknown;
  canShare?: (data: { files: unknown[] }) => boolean;
  share?: (data: { title: string; text: string; files: unknown[] }) => Promise<void>;
  download?: (content: string, fileName: string) => void;
  copy?: (text: string) => Promise<void>;
}

export type ShareResult = 'shared' | 'downloaded' | 'copied' | 'cancelled' | 'failed';

/**
 * Hand the file to the share sheet. Without file sharing, download it; without that, copy the text. Closing the share
 * sheet is not a failure. `share` is called before anything is awaited, so it still counts as part of the tap.
 */
export async function shareTextFile(env: ShareEnv, file: FileToShare): Promise<ShareResult> {
  try {
    if (env.share && env.makeFile) {
      const data = { title: 'Sprout & Spark log', text: file.subject, files: [env.makeFile(file.content, file.fileName)] };
      if (!env.canShare || env.canShare({ files: data.files })) {
        try {
          await env.share(data);
          log('share', 'shared', { bytes: file.content.length });
          return 'shared';
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
          logWarn('share', 'share failed, trying a download', { error: String(error) });
        }
      }
    }
    if (env.download) {
      env.download(file.content, file.fileName);
      log('share', 'downloaded', { bytes: file.content.length });
      return 'downloaded';
    }
    if (env.copy) {
      await env.copy(file.content);
      log('share', 'copied', { bytes: file.content.length });
      return 'copied';
    }
  } catch (error) {
    logWarn('share', 'could not share', { error: String(error) });
  }
  return 'failed';
}

/** The real browser's share abilities. */
export function browserShareEnv(): ShareEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const env: ShareEnv = {};
  if (typeof File !== 'undefined') env.makeFile = (content, fileName) => new File([content], fileName, { type: 'text/plain' });
  if (nav && typeof nav.share === 'function') {
    env.share = (data) => nav.share(data as ShareData);
    if (typeof nav.canShare === 'function') env.canShare = (data) => nav.canShare(data as ShareData);
  }
  if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    env.download = (content, fileName) => {
      const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
  }
  if (nav?.clipboard?.writeText) env.copy = (text) => nav.clipboard.writeText(text);
  return env;
}

export function resultText(result: ShareResult): string {
  switch (result) {
    case 'shared':
      return 'Shared.';
    case 'downloaded':
      return 'Saved as a file.';
    case 'copied':
      return 'Copied.';
    case 'cancelled':
      return 'Cancelled.';
    default:
      return 'Could not share.';
  }
}
