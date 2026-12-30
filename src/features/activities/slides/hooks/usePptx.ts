import { useEffect, useState } from 'react';
import { errorText, loadBytes } from '../lib/files';
import type { Deck, ParsedDeck } from '../lib/model';
import { parsePptx } from '../lib/pptx';

export interface PptxFile {
  deck: Deck;
  bytes: Uint8Array;
}

/** Downloads and parses the deck's file. */
export function usePptx(fileUrl: string | undefined): { file: PptxFile | null; error: string | null } {
  const [result, setResult] = useState<{ file: PptxFile | null; error: string | null }>({ file: null, error: null });

  useEffect(() => {
    if (!fileUrl) return undefined;
    let live = true;
    let parsed: ParsedDeck | null = null;
    setResult({ file: null, error: null });
    void (async () => {
      try {
        const bytes = await loadBytes(fileUrl);
        parsed = await parsePptx(bytes);
        if (live) setResult({ file: { deck: parsed.deck, bytes }, error: null });
        else parsed.dispose();
      } catch (err) {
        if (live) setResult({ file: null, error: errorText(err) });
      }
    })();
    return () => {
      live = false;
      parsed?.dispose();
    };
  }, [fileUrl]);

  return result;
}
