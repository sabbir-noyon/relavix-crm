import { useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from './api';
import { useSession } from './session';

type Failure = { message: string; conflict: boolean };

function failureMessage(error: unknown): Failure {
  if (error instanceof ApiError) {
    if (error.status === 400)
      return {
        message: 'Check the values you entered and try again.',
        conflict: false,
      };
    if (error.status === 403)
      return { message: 'Your role cannot make this change.', conflict: false };
    if (error.status === 404)
      return {
        message: 'This record or one of its selections is unavailable.',
        conflict: false,
      };
    if (error.status === 409)
      return {
        message:
          'The change conflicts with the current record. Refresh and try again.',
        conflict: true,
      };
  }
  return { message: 'Could not save this change. Try again.', conflict: false };
}

export function useSalesAction() {
  const { recheckSession } = useSession();
  const alive = useRef(false);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Failure | null>(null);
  const [notice, setNotice] = useState('');

  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  function reset() {
    setProblem(null);
    setNotice('');
  }

  async function run(
    operation: () => Promise<unknown>,
    message: string,
    succeeded: () => Promise<unknown>,
  ) {
    if (!alive.current || locked.current) return;
    locked.current = true;
    setBusy(true);
    reset();
    try {
      await operation();
      if (!alive.current) return;
      setNotice(message);
      await succeeded();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status))
        void recheckSession();
      setProblem(failureMessage(error));
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return { busy, notice, problem, reset, run };
}
