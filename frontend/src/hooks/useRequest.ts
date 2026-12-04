import { useEffect, useState } from "react";

type State<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

export function useRequest<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{ load: typeof load; state: State<T> }>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, state: { status: "ready", data } });
      },
      () => {
        if (!controller.signal.aborted) setResult({ load, state: { status: "error" } });
      },
    );
    return () => controller.abort();
  }, [load]);
  return result?.load === load ? result.state : { status: "loading" } as const;
}
