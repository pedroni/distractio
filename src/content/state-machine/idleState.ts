import type { PageState } from './types'

export const idleState: PageState = {
  enter() {
    return {
      cleanup() {},
    }
  },
}
