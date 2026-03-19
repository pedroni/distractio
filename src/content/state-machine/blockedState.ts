import {
  formatCountdownDuration,
  formatScheduleSummary,
  getActiveSchedules,
  getTemporaryBlockRemainingMs,
} from '../../shared/schedule'
import type { ResolvedSiteRule } from '../../shared/types'
import type { PageState } from './types'

const OVERLAY_ID = 'prohibeo-block-overlay'
const SCROLL_LOCK_ID = 'prohibeo-scroll-lock'

const SHADOW_CSS = `
  :host {
    display: block;
  }
  *, *::before, *::after {
    box-sizing: border-box;
  }
  .shell {
    width: 100%;
    height: 100%;
    min-height: 100vh;
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: #ffffff;
    color: #000000;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
    color-scheme: light dark;
    position: relative;
  }
  .card {
    width: min(480px, 100%);
    border: 1px solid #000000;
    padding: 24px;
  }
  .brand {
    margin: 0 0 12px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  h1 {
    margin: 0 0 12px;
    font-size: 32px;
    line-height: 1.1;
    font-weight: bold;
  }
  p {
    margin: 0 0 12px;
    font-size: 16px;
    line-height: 1.5;
  }
  .countdown {
    font-weight: 700;
  }
  @media (prefers-color-scheme: dark) {
    .shell { background: #131313; color: #e6e6e6; }
    .card { border-color: #525252; }
  }
`

function getBlockStatusText(rule: ResolvedSiteRule, at: Date): string {
  const temporaryBlockRemainingMs =
    rule.blockingMode === 'temporary' ? getTemporaryBlockRemainingMs(rule, at) : null

  if (temporaryBlockRemainingMs !== null) {
    return temporaryBlockRemainingMs > 0
      ? `Temporary block - ${formatCountdownDuration(temporaryBlockRemainingMs)} remaining.`
      : 'Temporary block ended.'
  }

  if (rule.blockingMode === 'always') {
    return 'This website is always blocked.'
  }

  const active = getActiveSchedules(rule, at)

  if (active.length === 1) {
    return `${active[0].name} — ${formatScheduleSummary(active[0])}`
  }

  if (active.length > 1) {
    return active.map((schedule) => schedule.name).join(', ')
  }

  return 'This website is blocked.'
}

function applyOverlayHostStyle(overlay: HTMLElement): void {
  overlay.style.setProperty('all', 'initial', 'important')
  overlay.style.setProperty('position', 'fixed', 'important')
  overlay.style.setProperty('inset', '0', 'important')
  overlay.style.setProperty('z-index', '2147483647', 'important')
  overlay.style.setProperty('display', 'block', 'important')
  overlay.style.setProperty('visibility', 'visible', 'important')
  overlay.style.setProperty('opacity', '1', 'important')
  overlay.style.setProperty('pointer-events', 'auto', 'important')
}

export const blocked: PageState = {
  enter(rule, _context, at = new Date()) {
    const statusText = rule ? getBlockStatusText(rule, at) : 'This website is blocked.'
    const temporaryBlockRemainingMs =
      rule?.blockingMode === 'temporary' ? getTemporaryBlockRemainingMs(rule, at) : null
    const domain = rule?.domain ?? 'unknown'
    const mountTarget = document.documentElement

    const existing = document.getElementById(OVERLAY_ID)

    if (existing?.shadowRoot) {
      if (existing.parentElement !== mountTarget) {
        mountTarget.append(existing)
      }

      applyOverlayHostStyle(existing)

      const heading = existing.shadowRoot.querySelector('h1')
      const status = existing.shadowRoot.querySelector('.status')
      const countdown = existing.shadowRoot.querySelector('.countdown')

      if (heading) {
        heading.textContent = `${domain} is blocked`
      }

      if (status) {
        status.textContent = statusText
      }

      if (countdown) {
        countdown.textContent =
          temporaryBlockRemainingMs !== null && temporaryBlockRemainingMs > 0
            ? `${formatCountdownDuration(temporaryBlockRemainingMs)} left`
            : ''
      }
    } else {
      const scrollLock = document.createElement('style')
      scrollLock.id = SCROLL_LOCK_ID
      scrollLock.textContent = 'html, body { overflow: hidden !important; }'
      document.documentElement.append(scrollLock)

      const overlayEl = document.createElement('div')
      overlayEl.id = OVERLAY_ID
      applyOverlayHostStyle(overlayEl)

      const shadow = overlayEl.attachShadow({ mode: 'open' })

      const shadowStyle = document.createElement('style')
      shadowStyle.textContent = SHADOW_CSS

      const shell = document.createElement('div')
      shell.className = 'shell'

      const card = document.createElement('section')
      card.className = 'card'

      const brand = document.createElement('p')
      brand.className = 'brand'
      brand.textContent = 'prohibeo'

      const heading = document.createElement('h1')
      heading.textContent = `${domain} is blocked`

      const status = document.createElement('p')
      status.className = 'status'
      status.textContent = statusText

      const countdown = document.createElement('p')
      countdown.className = 'countdown'
      countdown.textContent =
        temporaryBlockRemainingMs !== null && temporaryBlockRemainingMs > 0
          ? `${formatCountdownDuration(temporaryBlockRemainingMs)} left`
          : ''

      card.append(brand, heading, status, countdown)
      shell.append(card)
      shadow.append(shadowStyle, shell)
      mountTarget.append(overlayEl)
    }

    return {
      cleanup() {
        document.getElementById(OVERLAY_ID)?.remove()
        document.getElementById(SCROLL_LOCK_ID)?.remove()
      },
    }
  },
}
