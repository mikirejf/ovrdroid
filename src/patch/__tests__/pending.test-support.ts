import { setImmediate } from 'node:timers/promises';

export async function isPending(work: Promise<unknown>): Promise<boolean> {
  const finished = (async () => {
    await work;
    return false;
  })();
  return await Promise.race([finished, setImmediate(true)]);
}
