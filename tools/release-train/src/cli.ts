import { runSeedGen } from './commands/seedGen.js';

const commands: Record<string, (args: string[]) => void> = {
  'seed-gen': runSeedGen,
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
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
