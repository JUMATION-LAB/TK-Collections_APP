import { useEffect, useRef, useState } from 'react';

import { searchKampalaPlaces, type PlaceResult } from '@/lib/places';

export function usePlaceSearch() {
  const [query, setQueryState] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const requestId = useRef(0);

  const setQuery = (value: string) => {
    requestId.current += 1;
    setQueryState(value);
    setResults([]);
    setLoading(value.trim().length >= 3);
    setError(false);
  };
  const clear = () => {
    requestId.current += 1;
    setQueryState('');
    setResults([]);
    setLoading(false);
    setError(false);
  };
  const retry = () => {
    if (query.trim().length < 3) return;
    requestId.current += 1;
    setResults([]);
    setLoading(true);
    setError(false);
    setRetryCount((count) => count + 1);
  };

  useEffect(() => {
    const cleanQuery = query.trim();
    if (cleanQuery.length < 3) return;

    const currentRequest = requestId.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchKampalaPlaces(cleanQuery, controller.signal)
        .then((places) => { if (!controller.signal.aborted && requestId.current === currentRequest) setResults(places); })
        .catch(() => { if (!controller.signal.aborted && requestId.current === currentRequest) { setResults([]); setError(true); } })
        .finally(() => { if (!controller.signal.aborted && requestId.current === currentRequest) setLoading(false); });
    }, 250);

    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, retryCount]);

  return { query, setQuery, results, loading, error, clear, retry };
}
