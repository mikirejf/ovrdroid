import type { App } from '../../binary/graph.ts';
import { closureOf, declarationAround } from './module-closure.test-support.ts';
import { payloadFunction } from './payload.test-support.ts';

export function communications(app: App): string[] {
  return app.flatMap(({ text }) =>
    Array.from(text.matchAll(/`# Communication\n/gu), ({ index }) => {
      const name = declarationAround(text, index);
      return payloadFunction<[], string>([], `${closureOf(text, [name])};return ${name}`)();
    }),
  );
}
