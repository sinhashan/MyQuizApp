import type { SocialUser } from './types';

let cachedSearch: { username: string; results: SocialUser[] } | null = null;

export function cacheSocialSearch(username: string, results: SocialUser[]): void {
  cachedSearch = { username, results };
}

export function consumeSocialSearch(username: string): SocialUser[] | null {
  if (!cachedSearch || cachedSearch.username !== username) return null;
  const { results } = cachedSearch;
  cachedSearch = null;
  return results;
}
