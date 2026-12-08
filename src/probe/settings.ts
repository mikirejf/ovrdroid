import { FACTORY_SETTINGS } from '../paths.ts';
import type { Fields } from './fields.ts';
import { fieldsOf } from './fields.ts';

export async function settingsFields(): Promise<Fields> {
  try {
    return fieldsOf(await Bun.file(FACTORY_SETTINGS).json());
  } catch {
    return new Map();
  }
}
