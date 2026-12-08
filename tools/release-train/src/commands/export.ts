import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { exportPath } from '../core/gates.js';
import { resolveSha } from '../git.js';
import { runSf, SfError } from '../sf/runSf.js';
import { ORG, recordStep, required } from './shared.js';

/** An API name. Nothing else may reach the query or the file name. */
const API_NAME = /^[A-Za-z]\w*$/;

/**
 * `export --target <alias> --object <name> --field <name>`: saves `Id` and the field of every record
 * before the field is deleted. The file holds record data, so git ignores it.
 */
export function runExport(args: string[], deps: Deps): void {
  const { values } = parseArgs({
    args,
    options: { target: { type: 'string' }, object: { type: 'string' }, field: { type: 'string' } },
  });
  const target = required(values.target, '--target', ORG);
  const object = required(values.object, '--object', API_NAME);
  const field = required(values.field, '--field', API_NAME);
  const exportedField = `${object}.${field}`;
  const file = join(deps.root, exportPath(exportedField));
  // `sf` does not create the folder of the output file.
  deps.files.write(join(deps.root, 'releases', 'exports', '.gitkeep'), '');

  const command = [
    'data', 'export', 'bulk',
    '--query', `SELECT Id, ${field} FROM ${object}`,
    '--output-file', file,
    '--result-format', 'csv',
    '--line-ending', 'LF',
    '--target-org', target,
    '--wait', '30',
  ];
  const entry = recordStep(
    deps,
    {
      step: 'export',
      target,
      sha: resolveSha(deps, 'HEAD'),
      fromSha: null,
      testLevel: null,
      changedCount: 0,
      deletedCount: 0,
      deletedFields: [],
      deletedObjects: [],
      exportedField,
    },
    () => {
      const result = runSf(deps.exec, command, deps.root) as { totalSize?: number } | undefined;
      if (!deps.files.exists(file)) throw new SfError(`the export wrote no file: ${exportPath(exportedField)}`);
      return { jobId: null, message: `${result?.totalSize ?? 0} records to ${exportPath(exportedField)}` };
    },
  );
  deps.log(`Exported ${entry.message} from ${target}`);
}
