import { findMatchingRule } from '../shared/domains'
import { usesSectionHidingOnly } from '../shared/presets'
import {
  clearExpiredTemporaryOverrides,
  getNextRuleTransition,
  getTemporaryUnblockRemainingMs,
  isSiteRuleBlockingNow,
} from '../shared/schedule'
import {
  getExtensionData,
  saveExtensionData,
  watchExtensionData,
} from '../shared/storage'
import type { ExtensionData, NamedSchedule, ResolvedSiteRule, SiteRule } from '../shared/types'

import { idle } from './state-machine/idleState'
import { blocked } from './state-machine/blockedState'
import { sectionHiding } from './state-machine/sectionHidingState'
import { temporaryUnblock } from './state-machine/temporaryUnblockState'
import type { ActivePageState, PageState, PageStateName } from './state-machine/types'

const PAGE_STATE_ATTRIBUTE = 'data-prohibeo-page-state'
const TRANSITION_REFRESH_BUFFER_MS = 250

const STATES: Record<PageStateName, PageState> = {
  idle,
  blocked,
  sectionHiding,
  temporaryUnblock,
}

let activeState: ActivePageState | null = null
let scheduledRefreshId: number | null = null

function setPageState(state: 'booting' | 'blocked' | 'ready'): void {
  document.documentElement.setAttribute(PAGE_STATE_ATTRIBUTE, state)
}

function clearScheduledRefresh(): void {
  if (scheduledRefreshId === null) {
    return
  }

  window.clearTimeout(scheduledRefreshId)
  scheduledRefreshId = null
}

function scheduleRefreshAt(nextRefreshAt: Date | null): void {
  clearScheduledRefresh()

  if (nextRefreshAt === null) {
    return
  }

  const delayMs = Math.max(0, nextRefreshAt.getTime() - Date.now()) + TRANSITION_REFRESH_BUFFER_MS

  scheduledRefreshId = window.setTimeout(() => {
    scheduledRefreshId = null
    void refreshRules()
  }, delayMs)
}

function siteRulesChanged(left: SiteRule[], right: SiteRule[]): boolean {
  return JSON.stringify(left) !== JSON.stringify(right)
}

function resolveRule(
  siteRules: SiteRule[],
  schedules: NamedSchedule[],
  hostname: string,
): ResolvedSiteRule | null {
  return findMatchingRule(siteRules, schedules, hostname) ?? null
}

function determineState(rule: ResolvedSiteRule | null, at: Date): PageStateName {
  if (!rule) {
    return 'idle'
  }

  const temporaryUnblockRemainingMs = getTemporaryUnblockRemainingMs(rule, at)

  if (
    rule.blockingMode === 'scheduled' &&
    temporaryUnblockRemainingMs !== null &&
    temporaryUnblockRemainingMs > 0
  ) {
    return 'temporaryUnblock'
  }

  const blockingNow = isSiteRuleBlockingNow(rule, at)

  if (blockingNow && !usesSectionHidingOnly(rule.domain)) {
    return 'blocked'
  }

  if (blockingNow) {
    return 'sectionHiding'
  }

  return 'idle'
}

function enterState(name: PageStateName, rule: ResolvedSiteRule | null, at: Date): void {
  activeState?.cleanup()

  const context = { refresh: () => refreshRules() }
  activeState = STATES[name].enter(rule, context, at)

  setPageState(name === 'blocked' ? 'blocked' : 'ready')

  const nextRefreshAt = rule ? getNextRuleTransition(rule, at) : null
  scheduleRefreshAt(nextRefreshAt)
}

function determineAndEnterState(
  siteRules: SiteRule[],
  schedules: NamedSchedule[],
  at: Date,
): void {
  const rule = resolveRule(siteRules, schedules, window.location.hostname)
  const stateName = determineState(rule, at)
  enterState(stateName, rule, at)
}

async function syncExtensionData(extensionData: ExtensionData, at = new Date()): Promise<void> {
  const normalizedSiteRules = clearExpiredTemporaryOverrides(extensionData.siteRules, at)

  if (siteRulesChanged(extensionData.siteRules, normalizedSiteRules)) {
    await saveExtensionData({
      ...extensionData,
      siteRules: normalizedSiteRules,
    })
  }

  determineAndEnterState(normalizedSiteRules, extensionData.schedules, at)
}

async function refreshRules(): Promise<void> {
  try {
    await syncExtensionData(await getExtensionData(), new Date())
  } catch (error) {
    console.error('Prohibeo failed to load rules.', error)
    activeState?.cleanup()
    activeState = null
    clearScheduledRefresh()
    setPageState('ready')
  }
}

export function initController(): void {
  void refreshRules()

  document.addEventListener('DOMContentLoaded', () => {
    void refreshRules()
  })

  window.addEventListener('load', () => {
    void refreshRules()
  })

  watchExtensionData((extensionData) => {
    void syncExtensionData(extensionData, new Date()).catch((error) => {
      console.error('Prohibeo failed to sync updated rules.', error)
      activeState?.cleanup()
      activeState = null
      clearScheduledRefresh()
      setPageState('ready')
    })
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void refreshRules()
    }
  })
}
