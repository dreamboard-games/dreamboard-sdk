import { useEffect, useState } from "react";

/**
 * Whether the request with this id has stayed pending for `ms`. Most moves
 * settle within a frame or two, so showing that at once would only flash.
 */
export function usePendingFor(id: string | undefined, ms = 300) {
  const [elapsed, setElapsed] = useState<string>();
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => setElapsed(id), ms);
    return () => clearTimeout(timer);
  }, [id, ms]);
  return id !== undefined && elapsed === id;
}
