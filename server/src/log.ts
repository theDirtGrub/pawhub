import { config } from './config.ts';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
const min = LEVELS[config.logLevel as keyof typeof LEVELS] ?? LEVELS.info;
const at = (lvl: keyof typeof LEVELS) => (...args: unknown[]) => {
  if (LEVELS[lvl] >= min) console[lvl === 'debug' ? 'log' : lvl](new Date().toISOString(), lvl, ...args);
};

export const log = { debug: at('debug'), info: at('info'), warn: at('warn'), error: at('error') };
