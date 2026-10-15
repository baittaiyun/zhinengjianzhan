import {
  getDevMode as readDevMode,
  getSessionPhase,
  setDevMode as writeDevMode,
  setSessionPhase,
  type BuildPhase,
  type DevMode
} from '../agent/buildSession'

export type { BuildPhase, DevMode }

export const BuildFlowService = {
  getPhase(): BuildPhase {
    return getSessionPhase()
  },
  setPhase(next: BuildPhase): BuildPhase {
    return setSessionPhase(next)
  },
  getDevMode(): DevMode {
    return readDevMode()
  },
  setDevMode(next: DevMode): DevMode {
    return writeDevMode(next)
  }
}
