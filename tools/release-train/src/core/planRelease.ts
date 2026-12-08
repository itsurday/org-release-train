import { join } from 'node:path';
import type { Deps } from '../context.js';
import { fileAt, resolveSha } from '../git.js';
import { runSf } from '../sf/runSf.js';
import { chooseTestLevel, type TestChoice, type TestMap } from './chooseTestLevel.js';

/** One entry of a package manifest. */
export interface Component {
  type: string;
  name: string;
}

/** What a release from one commit to another contains. */
export interface ReleasePlan {
  fromSha: string;
  sha: string;
  /** `.release/<sha>`: a small project that holds only the delta. */
  outputDir: string;
  changed: Component[];
  deleted: Component[];
  /** Changed Apex classes and triggers, which decide the tests to run. */
  apexClasses: string[];
  tests: TestChoice;
}

/** Reads the members of a `package.xml` or `destructiveChanges.xml` that the delta plugin wrote. */
export function parseManifest(xml: string): Component[] {
  return [...xml.matchAll(/<types>([\s\S]*?)<\/types>/g)].flatMap(([, block = '']) => {
    const type = /<name>([^<]+)<\/name>/.exec(block)?.[1] ?? '';
    return [...block.matchAll(/<members>([^<]+)<\/members>/g)].map(([, name = '']) => ({ type, name }));
  });
}

/**
 * Builds the delta between two refs with sfdx-git-delta into `.release/<to-sha>`. Everything in that
 * folder comes from the `to` commit, so edits that are not committed are never deployed.
 */
export function planRelease(deps: Deps, from: string, to: string): ReleasePlan {
  const { root, files, exec } = deps;
  const fromSha = resolveSha(deps, from);
  const sha = resolveSha(deps, to);
  const outputDir = join(root, '.release', sha);
  files.resetDir(outputDir);
  runSf(
    exec,
    ['sgd', 'source', 'delta', '--from', fromSha, '--to', sha, '--output-dir', outputDir,
      '--generate-delta', '--source-dir', 'force-app'],
    root,
  );

  const project = fileAt(deps, sha, 'sfdx-project.json');
  if (project === undefined) throw new Error(`sfdx-project.json is missing in ${sha}`);
  files.write(join(outputDir, 'sfdx-project.json'), project);
  // A delta that only deletes has no source folder, and sf refuses a project without it.
  files.write(join(outputDir, 'force-app', '.gitkeep'), '');
  const ignore = fileAt(deps, sha, '.forceignore');
  if (ignore !== undefined) files.write(join(outputDir, '.forceignore'), ignore);

  const manifest = (folder: string, name: string): Component[] => {
    const xml = files.read(join(outputDir, folder, name));
    if (xml === undefined) throw new Error(`the delta plugin did not write ${folder}/${name}`);
    return parseManifest(xml);
  };
  const changed = manifest('package', 'package.xml');
  const deleted = manifest('destructiveChanges', 'destructiveChanges.xml');
  const apexClasses = changed.filter((c) => c.type === 'ApexClass' || c.type === 'ApexTrigger').map((c) => c.name);
  const testMap = JSON.parse(fileAt(deps, sha, 'config/test-map.json') ?? '{}') as TestMap;

  return { fromSha, sha, outputDir, changed, deleted, apexClasses, tests: chooseTestLevel(apexClasses, testMap) };
}
