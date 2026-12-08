import { runExport } from './commands/export.js';
import { runImpact } from './commands/impact.js';
import { runPlan } from './commands/plan.js';
import { runPromote } from './commands/promote.js';
import { runRecover } from './commands/recover.js';
import { runReport } from './commands/report.js';
import { runSeedGen } from './commands/seedGen.js';
import { runSmoke } from './commands/smoke.js';
import { runValidate } from './commands/validate.js';
import { createDeps } from './context.js';
import { SfError } from './sf/runSf.js';

const commands: Record<string, (args: string[]) => void> = {
  plan: (args) => runPlan(args, createDeps()),
  validate: (args) => runValidate(args, createDeps()),
  promote: (args) => runPromote(args, createDeps()),
  smoke: (args) => runSmoke(args, createDeps()),
  recover: (args) => runRecover(args, createDeps()),
  impact: (args) => runImpact(args, createDeps()),
  report: (args) => runReport(args, createDeps()),
  export: (args) => runExport(args, createDeps()),
  'seed-gen': (args) => runSeedGen(args),
};

const [name = '', ...args] = process.argv.slice(2);
const command = Object.hasOwn(commands, name) ? commands[name] : undefined;

if (!command) {
  console.error(`Usage: npm run train -- <${Object.keys(commands).join('|')}> [options]`);
  process.exitCode = 2;
} else {
  try {
    command(args);
  } catch (error) {
    if (error instanceof SfError) console.error(error.describe());
    else console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
