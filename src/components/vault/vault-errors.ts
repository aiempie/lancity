/** A failed server action of the note vault, with the error key of the `errors` group. */
export class VaultActionError extends Error {
  constructor(readonly key: string) {
    super(key)
  }
}
