export class ReviewError extends Error {
  constructor(
    message: string,
    readonly code: 'forbidden' | 'retry' | 'invalid' | 'expired' | 'changed' = 'invalid',
  ) {
    super(message)
  }
}
export function denied(): never {
  throw new ReviewError(
    'Access unavailable. Check your Atlassian and review permissions.',
    'forbidden',
  )
}
export function expired(): never {
  throw new ReviewError('Evidence expired. Collect a fresh snapshot.', 'expired')
}
