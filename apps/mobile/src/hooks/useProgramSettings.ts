import { useEffect, useState } from 'react';
import type { ProgramSettings } from '../../../../packages/shared/contracts/admin-data';
import { requestApi } from '../api/client';

export function useProgramSettings() {
  const [program, setProgram] = useState<ProgramSettings>();
  useEffect(() => {
    const controller = new AbortController();
    void requestApi<ProgramSettings>('/api/loyalty/settings', controller.signal).then(data => {
      if (!controller.signal.aborted) setProgram(data);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  return program;
}
