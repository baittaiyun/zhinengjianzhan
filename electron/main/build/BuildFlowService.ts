import { getSessionPhase, setSessionPhase, type BuildPhase } from '../agent/buildSession'

export type { BuildPhase }

export const BuildFlowService = {
  getPhase(): BuildPhase {
    return getSessionPhase()
  },
  setPhase(next: BuildPhase): BuildPhase {
    return setSessionPhase(next)
  }
}
