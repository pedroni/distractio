import {
  formatCountdownDuration,
  getTemporaryUnblockRemainingMs,
} from '../../shared/schedule'
import type { ResolvedSiteRule } from '../../shared/types'
import type { PageState, PageStateContext } from './types'

const UNBLOCK_TIMER_ID = 'prohibeo-unblock-timer'
const TIMER_SHIFT_RESET_DELAY_MS = 1200

const TIMER_CSS = `
  :host {
    display: block;
  }
  *, *::before, *::after {
    box-sizing: border-box;
  }
  .timer {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    padding: 12px 16px;
    border: 1px solid #000000;
    background: transparent;
    color: #000000;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 14px;
    font-weight: 700;
    text-align: center;
    z-index: 2147483646;
    pointer-events: auto;
    transition: transform 140ms ease;
  }
  .timer[data-shifted='true'] {
    transform: translate(-50%, calc(-100% - 12px));
  }
  @media (prefers-color-scheme: dark) {
    .timer { color: #e6e6e6; border-color: #525252; }
  }
`

function applyTimerHostStyle(el: HTMLElement): void {
  el.style.setProperty('all', 'initial', 'important')
  el.style.setProperty('position', 'fixed', 'important')
  el.style.setProperty('bottom', '0', 'important')
  el.style.setProperty('left', '0', 'important')
  el.style.setProperty('width', '100%', 'important')
  el.style.setProperty('z-index', '2147483646', 'important')
  el.style.setProperty('display', 'block', 'important')
  el.style.setProperty('pointer-events', 'none', 'important')
}

function createTimerElement(remainingMs: number): void {
  const host = document.createElement('div')
  host.id = UNBLOCK_TIMER_ID
  applyTimerHostStyle(host)

  const shadow = host.attachShadow({ mode: 'open' })

  const style = document.createElement('style')
  style.textContent = TIMER_CSS

  const timer = document.createElement('div')
  timer.className = 'timer'
  timer.textContent = `Unblocked for ${formatCountdownDuration(remainingMs)}`

  let shiftResetTimeoutId: number | null = null

  const shiftTimerAway = () => {
    if (shiftResetTimeoutId !== null) {
      window.clearTimeout(shiftResetTimeoutId)
      shiftResetTimeoutId = null
    }

    timer.dataset.shifted = 'true'
  }

  const resetTimerPosition = () => {
    if (shiftResetTimeoutId !== null) {
      window.clearTimeout(shiftResetTimeoutId)
    }

    shiftResetTimeoutId = window.setTimeout(() => {
      delete timer.dataset.shifted
      shiftResetTimeoutId = null
    }, TIMER_SHIFT_RESET_DELAY_MS)
  }

  timer.addEventListener('pointerenter', shiftTimerAway)
  timer.addEventListener('pointerleave', resetTimerPosition)
  timer.addEventListener('pointercancel', resetTimerPosition)

  shadow.append(style, timer)
  document.documentElement.append(host)
}

function updateTimerText(remainingMs: number): void {
  const host = document.getElementById(UNBLOCK_TIMER_ID)
  if (!host?.shadowRoot) return

  const timer = host.shadowRoot.querySelector('.timer')
  if (timer) {
    timer.textContent = `Unblocked for ${formatCountdownDuration(remainingMs)}`
  }
}

function startTickInterval(rule: ResolvedSiteRule, context: PageStateContext): number {
  return window.setInterval(() => {
    const host = document.getElementById(UNBLOCK_TIMER_ID)

    if (!host) {
      void context.refresh()
      return
    }

    const remainingMs = getTemporaryUnblockRemainingMs(rule, new Date())

    if (remainingMs === null || remainingMs <= 0) {
      void context.refresh()
      return
    }

    updateTimerText(remainingMs)
  }, 1000)
}

export const temporaryUnblockState: PageState = {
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
