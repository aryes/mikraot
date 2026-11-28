import { readFileSync } from 'node:fs';

/**
 * A value from the Worker's local `.dev.vars`, which the tests' server reads too: the test keys,
 * random on each CI run (ci.yml) and on each computer, so none is written in the code.
 */
export function devVar(name: string): string {
  const line = readFileSync('.dev.vars', 'utf8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(`${name}=`));
  if (line === undefined) throw new Error(`${name} is not in .dev.vars`);
  // Quotes, which .dev.vars allows around a value, aren't part of it.
  return line.slice(name.length + 1).replace(/^(['"])(.*)\1$/, '$2');
}
