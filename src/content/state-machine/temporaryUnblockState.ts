import {
  formatCountdownDuration,
  getTemporaryUnblockRemainingMs,
} from '../../shared/schedule'
import type { ResolvedSiteRule } from '../../shared/types'
import type { PageState, PageStateContext } from './types'

const UNBLOCK_TIMER_ID = 'prohibeo-unblock-timer'

function createTimerElement(remainingMs: number): void {
  const timer = document.createElement('div')
  timer.id = UNBLOCK_TIMER_ID
  timer.textContent = `Unblocked for ${formatCountdownDuration(remainingMs)}`
  timer.style.setProperty('position', 'fixed', 'important')
  timer.style.setProperty('bottom', '24px', 'important')
  timer.style.setProperty('left', '50%', 'important')
  timer.style.setProperty('transform', 'translateX(-50%)', 'important')
  timer.style.setProperty('padding', '12px 16px', 'important')
  timer.style.setProperty('border', '1px solid #000000', 'important')
  timer.style.setProperty('background', '#ffffff', 'important')
  timer.style.setProperty('color', '#000000', 'important')
  timer.style.setProperty('font-family', 'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif', 'important')
  timer.style.setProperty('font-size', '14px', 'important')
  timer.style.setProperty('font-weight', '700', 'important')
  timer.style.setProperty('text-align', 'center', 'important')
  timer.style.setProperty('z-index', '2147483646', 'important')
  timer.style.setProperty('pointer-events', 'none', 'important')

  if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    timer.style.setProperty('background', '#131313', 'important')
    timer.style.setProperty('color', '#e6e6e6', 'important')
    timer.style.setProperty('border-color', '#525252', 'important')
  }

  document.documentElement.append(timer)
}

function startTickInterval(rule: ResolvedSiteRule, context: PageStateContext): number {
  return window.setInterval(() => {
    const timerDiv = document.getElementById(UNBLOCK_TIMER_ID)

    if (!timerDiv) {
      void context.refresh()
      return
    }

    const remainingMs = getTemporaryUnblockRemainingMs(rule, new Date())

    if (remainingMs === null || remainingMs <= 0) {
      void context.refresh()
      return
    }

    timerDiv.textContent = `Unblocked for ${formatCountdownDuration(remainingMs)}`
  }, 1000)
}

export const temporaryUnblock: PageState = {
  enter(rule, context, at = new Date()) {
    const remainingMs = rule ? getTemporaryUnblockRemainingMs(rule, at) : null

    if (!rule || remainingMs === null || remainingMs <= 0) {
      return {
        cleanup() {
          document.getElementById(UNBLOCK_TIMER_ID)?.remove()
        },
      }
    }

    createTimerElement(remainingMs)
    const intervalId = startTickInterval(rule, context)

    return {
      cleanup() {
        window.clearInterval(intervalId)
        document.getElementById(UNBLOCK_TIMER_ID)?.remove()
      },
    }
  },
}
