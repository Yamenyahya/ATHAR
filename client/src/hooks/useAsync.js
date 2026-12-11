import { useCallback, useEffect, useRef, useState } from 'react';

/* Fired by the assistant after it joins, cancels or saves something, so open pages can show the new data. */
export const DATA_CHANGED_EVENT = 'athar:changed';

/* Runs an async function and tracks loading / ready / error. Call reload() to run it again. */
export default function useAsync(fn, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    fnRef.current()
      .then((data) => { if (!cancelled) setState({ status: 'ready', data, error: null }); })
      .catch((error) => { if (!cancelled) setState({ status: 'error', data: null, error }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  /* Quiet refresh when the assistant changed data: keep showing the current content while the new data loads. */
  useEffect(() => {
    let active = true;
    const refresh = () => {
      fnRef.current().then((data) => { if (active) setState({ status: 'ready', data, error: null }); }).catch(() => {});
    };
    window.addEventListener(DATA_CHANGED_EVENT, refresh);
    return () => { active = false; window.removeEventListener(DATA_CHANGED_EVENT, refresh); };
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
