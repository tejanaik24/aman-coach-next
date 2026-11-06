// Remembers each coach page's last loaded data in memory, so going back to a page shows it instantly
// while fresh data still loads quietly behind (stale-while-revalidate). Lives until the app is closed.
// ponytail: memory only, no TTL - every page refetches on open anyway; add sessionStorage if cold opens matter.
const mem = new Map<string, unknown>()
export const cacheGet = <T,>(key: string) => mem.get(key) as T | undefined
export const cacheSet = (key: string, value: unknown) => { mem.set(key, value) }
