import base, { stack } from '@arx1/devkit/linting';
import { defineConfig } from 'oxlint';

export default defineConfig(
  stack(base, {
    rules: {
      // Bun maps writable even with { shared: false }, and on macOS a writable mapping
      // permanently invalidates a signed binary: it is SIGKILLed on every later launch.
      'no-restricted-properties': [
        'error',
        {
          object: 'Bun',
          property: 'mmap',
          message: 'Bun.mmap invalidates a signed binary. Read it with readFileSync instead.',
        },
      ],
    },
  }),
);
