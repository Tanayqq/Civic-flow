// Never return provider messages, request details, or credentials to logs.
export function storageFailureCode(error: unknown): string {
  const allowed = new Set([
    'AccessDenied', 'InvalidAccessKeyId', 'SignatureDoesNotMatch',
    'NoSuchBucket', 'InvalidRegion', 'AuthorizationHeaderMalformed',
    'NotImplemented', 'InvalidRequest', 'InvalidArgument',
    'ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'TimeoutError',
  ]);
  if (!error || typeof error !== 'object') return 'STORAGE_ERROR';
  const candidate = error as { name?: unknown; code?: unknown };
  for (const value of [candidate.name, candidate.code]) {
    if (typeof value === 'string' && allowed.has(value)) return value;
  }
  return 'STORAGE_ERROR';
}
