import { useEffect, useState } from 'react';
import { loadDirectory } from '../lib/directory';
import type { StationDirectory } from '../types';

export function useDirectory(): { directory: StationDirectory | null; failed: boolean; retry: () => void } {
  const [directory, setDirectory] = useState<StationDirectory | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadDirectory().then(
      (loaded) => { if (!cancelled) setDirectory(loaded); },
      () => { if (!cancelled) setFailed(true); }
    );
    return () => { cancelled = true; };
  }, [attempt]);

  return { directory, failed, retry: () => setAttempt((n) => n + 1) };
}
