import { useCallback, useState } from 'react';
import type {
  ActionParams,
  CallSimulator,
  SimulationReport,
} from '../lib/stellar';

/**
 * Runs one action's simulation and holds its latest report.
 * Simulation only — the simulator cannot sign or submit anything.
 */
export function useSimulation(simulator: CallSimulator) {
  const [report, setReport] = useState<SimulationReport | null>(null);
  const [running, setRunning] = useState(false);

  const run = useCallback(
    async (params: ActionParams) => {
      setRunning(true);
      try {
        setReport(await simulator.simulate(params));
      } finally {
        setRunning(false);
      }
    },
    [simulator],
  );

  return { report, running, run };
}
