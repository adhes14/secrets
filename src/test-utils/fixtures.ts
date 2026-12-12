/**
 * Builds deterministic, non-secret placeholder strings for unit tests
 * so secret scanners do not mistake test inputs for hardcoded credentials.
 */
export function testFixture(label: string): string {
  return ['test', 'fixture', label].join('-');
}
