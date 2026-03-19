import type { ResolvedSiteRule } from '../../shared/types'

export type PageStateName = 'idle' | 'blocked' | 'sectionHiding' | 'temporaryUnblock'

export interface PageStateContext {
  refresh: () => Promise<void>
}

export interface ActivePageState {
  cleanup(): void
}

export interface PageState {
  enter(
    rule: ResolvedSiteRule | null,
    context: PageStateContext,
    at?: Date,
  ): ActivePageState
}
