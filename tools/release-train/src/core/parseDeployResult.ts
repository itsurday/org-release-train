/** The parts of a deployment result that the release train uses. */
export interface DeployOutcome {
  success: boolean;
  status: string;
  jobId: string | null;
  componentErrors: string[];
  testFailures: string[];
}

interface DeployJson {
  id?: string;
  status?: string;
  success?: boolean;
  details?: {
    componentFailures?: { componentType?: string; fullName?: string; lineNumber?: number; problem?: string }[];
    runTestResult?: {
      failures?: { name?: string; methodName?: string; message?: string }[];
      codeCoverageWarnings?: { name?: string | null; message?: string }[];
    };
  };
}

/** Reads the `result` of `sf project deploy validate|quick|report --json`. */
export function parseDeployResult(result: unknown): DeployOutcome {
  const json = (result ?? {}) as DeployJson;
  const success = json.success === true;
  const tests = json.details?.runTestResult;
  return {
    success,
    status: json.status ?? 'Unknown',
    jobId: json.id ?? null,
    componentErrors: (json.details?.componentFailures ?? []).map((f) => {
      const line = f.lineNumber ? ` line ${f.lineNumber}` : '';
      return `${f.componentType} ${f.fullName}${line}: ${f.problem}`;
    }),
    testFailures: [
      ...(tests?.failures ?? []).map((f) => `${f.name}.${f.methodName}: ${f.message}`),
      // A coverage warning stops a deployment, but is only noise on a successful one.
      ...(success ? [] : (tests?.codeCoverageWarnings ?? [])).map((w) => `${w.name ?? 'coverage'}: ${w.message}`),
    ],
  };
}
