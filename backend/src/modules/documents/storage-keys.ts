/** The verified copy lives next to the upload key; no upload link is ever signed for it. */
export const VERIFIED_SUFFIX = '.verified';

/**
 * Every object that can exist for a document: the key the upload link was signed for and the
 * verified copy. Clean-up deletes both, whichever the row currently points at.
 */
export function documentObjectKeys(storageKey: string): [string, string] {
  const base = storageKey.endsWith(VERIFIED_SUFFIX)
    ? storageKey.slice(0, -VERIFIED_SUFFIX.length)
    : storageKey;
  return [base, `${base}${VERIFIED_SUFFIX}`];
}
