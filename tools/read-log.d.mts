export interface LogSummary {
  launches: { n: number; time: string; errors: number; warnings: number }[];
  issues: { launch: number | undefined; level: string; cat: string; msg: string; time: string }[];
  slow: { launch: number | undefined; time: string; scene: string; seconds: number; fps: number; worstMs: number; over50: number }[];
  players: Record<
    string,
    { total: number; days: Record<string, number>; milestones: { id: string; at: number | null; how: string | null; date: string; label: string }[] }
  >;
}
export function summarize(text: string): LogSummary;
export function format(summary: LogSummary): string;
