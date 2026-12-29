import { useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../types';
import { connectSheets, synchronize } from './sheetSync';
import { domain } from './sheetRecords';

export function useSheetSync(user: UserProfile | null) {
  const [link,setLink] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const session = useRef({ token:'', running:false });
  const enabled = user?.corporateDomain === domain && user.role === 'admin';

  function disconnect() {
    session.current = { token:'', running:false };
    setLink('');
    setConnected(false);
    setStatus('');
    setError('');
    setBusy(false);
  }

  async function run() {
    const current = session.current;
    if (!enabled || !user || current.running) return;
    current.running = true;
    setBusy(true);
    setError('');
    try {
      if (!current.token) current.token = await connectSheets(user);
      if (session.current !== current) return;
      const result = await synchronize(user, current.token, link);
      if (session.current === current) {
        setConnected(true);
        setStatus(new Date().toLocaleTimeString('pt-BR') + ' · ' + result);
      }
    } catch (err) {
      if (session.current === current) {
        current.token = '';
        setConnected(false);
        setStatus('');
        setError(err instanceof Error ? err.message : 'Falha na sincronização.');
      }
    } finally {
      current.running = false;
      if (session.current === current) setBusy(false);
    }
  }

  useEffect(() => {
    disconnect();
    return () => { session.current = {token:'', running:false}; };
  }, [user?.uid, enabled]);

  useEffect(() => {
    if (!enabled || !connected) return;
    const timer = window.setInterval(() => { if (session.current.token) void run(); }, 60000);
    return () => window.clearInterval(timer);
  }, [enabled, connected, user?.uid]);
  return { link,setLink,enabled, busy, status, error, connected, run, disconnect };
}

export type SheetSyncState = ReturnType<typeof useSheetSync>;
