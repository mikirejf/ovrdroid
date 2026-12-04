import config from '@arx1/devkit/dead-code';
import { defineConfig } from 'knip/config';

export default defineConfig({
  ...config,
  entry: [
    ...config.entry,
    'src/hooks/hook-execute.ts!',
    'src/hooks/hook-notify.ts!',
    'src/probe/probe.ts!',
  ],
});
