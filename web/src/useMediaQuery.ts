import { useEffect, useState } from 'react';

/** Sem matchMedia (por exemplo, no JSDOM), mantém o fallback desktop. */
export function useMediaQuery(query: string, fallback = false) {
  const read = () => typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback;
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
