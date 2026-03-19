import type { PageState } from './types'

export const idle: PageState = {
  enter() {
    return {
      cleanup() {},
    }
  },
}
