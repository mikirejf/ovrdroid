import { MS_PER_SECOND } from '../cli.ts';

export interface Sample {
  pid: number;
  atMs: number;
  cpuMs: number;
  rssKib: number;
}

export function parseCpuTime(field: string): number | undefined {
  const pattern =
    /^(?:(?<days>\d+)-)?(?:(?<hours>\d+):)?(?<minutes>\d+):(?<seconds>\d+)(?:\.(?<fraction>\d+))?$/u;
  const groups = pattern.exec(field.trim())?.groups;
  if (groups === undefined) {
    return undefined;
  }
  const { days = '0', hours = '0', minutes = '0', seconds = '0', fraction = '0' } = groups;
  const whole = ((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds);
  return whole * MS_PER_SECOND + Number(`0.${fraction}`) * MS_PER_SECOND;
}

export function parsePs(text: string, atMs: number): Sample[] {
  const samples: Sample[] = [];

  for (const line of text.split('\n')) {
    const [pid = '', utime = '', stime = '', rss = ''] = line.trim().split(/\s+/u);
    const cpuUser = parseCpuTime(utime);
    const cpuSystem = parseCpuTime(stime);
    const rssKib = Number(rss);
    if (cpuUser === undefined || cpuSystem === undefined || !Number.isInteger(Number(pid))) {
      continue;
    }
    samples.push({ pid: Number(pid), atMs, cpuMs: cpuUser + cpuSystem, rssKib });
  }

  return samples;
}
