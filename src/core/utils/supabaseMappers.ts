import type { Database } from '../database.types';

export type DbTables = Database['public']['Tables'];

const stripUndefined = <T extends object>(payload: T): T => {
  const entries = Object.entries(payload as Record<string, unknown>).filter(
    ([, value]) => value !== undefined
  );
  return Object.fromEntries(entries) as T;
};

/**
 * Utility to ensure the payload strictly matches the Insert type of the given table.
 * Strips out `undefined` values which can sometimes cause issues with Supabase inserts.
 */
export function mapToInsert<T extends keyof DbTables>(
  payload: DbTables[T]['Insert']
): DbTables[T]['Insert'] {
  return stripUndefined(payload);
}

/**
 * Utility to ensure the payload strictly matches the Update type of the given table.
 */
export function mapToUpdate<T extends keyof DbTables>(
  payload: DbTables[T]['Update']
): DbTables[T]['Update'] {
  return stripUndefined(payload);
}
