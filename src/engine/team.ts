export const teamKey = (s?: string) =>
  s?.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
export type Load = { pool: string; committed: number; limit?: number; conflict?: boolean }
