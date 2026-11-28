import { useCallback, useEffect, useState } from 'react';
import {
  DISCONNECTED_STATE,
  getWalletService,
  type WalletState,
} from '../lib/stellar/wallet';

/**
 * React binding for WalletService.
 * Probes Freighter on mount (no popup): restores an already-authorised
 * account or reports disconnected / unavailable.
 */
export function useWallet() {
  const [state, setState] = useState<WalletState>({ ...DISCONNECTED_STATE });
  const [probing, setProbing] = useState(true);

  const refresh = useCallback(async () => {
    setProbing(true);
    try {
      setState(await getWalletService().probe());
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connect = useCallback(async () => {
    setState((s) => ({ ...s, status: 'connecting', error: null }));
    setState(await getWalletService().connect());
  }, []);

  const disconnect = useCallback(() => {
    setState(getWalletService().disconnect());
  }, []);

  return { state, probing, connect, disconnect, refresh };
}
