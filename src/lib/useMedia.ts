import { useSyncExternalStore } from 'react';

/** True while the media query matches. False where matchMedia is missing (tests, old engines). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      // Safari < 14 only has addListener.
      if (mql.addEventListener) mql.addEventListener('change', notify);
      else mql.addListener(notify);
      return () => (mql.removeEventListener ? mql.removeEventListener('change', notify) : mql.removeListener(notify));
    },
    () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches),
    () => false,
  );
}

/** The phone layout kicks in at and below this width. */
export const MOBILE_QUERY = '(max-width: 760px)';
