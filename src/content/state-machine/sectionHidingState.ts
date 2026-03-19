import { getEnabledPresetSelectors, hasSectionHiding } from '../../shared/presets'
import type { SiteRule } from '../../shared/types'
import type { PageState } from './types'

const HIDE_STYLE_ID = 'prohibeo-hide-style'

function getUniqueSelectors(rule: SiteRule): string[] {
  return [...new Set([...getEnabledPresetSelectors(rule), ...rule.customSelectors])]
}

function ensureHideStyle(): HTMLStyleElement {
  const existingStyle = document.getElementById(HIDE_STYLE_ID)

  if (existingStyle instanceof HTMLStyleElement) {
    return existingStyle
  }

  const style = document.createElement('style')
  style.id = HIDE_STYLE_ID
  ;(document.head ?? document.documentElement).append(style)

  return style
}

export const sectionHiding: PageState = {
  enter(rule) {
    if (!rule || !hasSectionHiding(rule)) {
      return {
        cleanup() {
          document.getElementById(HIDE_STYLE_ID)?.remove()
        },
      }
    }

    const selectors = getUniqueSelectors(rule)

    if (selectors.length === 0) {
      return {
        cleanup() {
          document.getElementById(HIDE_STYLE_ID)?.remove()
        },
      }
    }

    const style = ensureHideStyle()
    style.textContent = selectors
      .map((selector) => `${selector} { display: none !important; }`)
      .join('\n')

    return {
      cleanup() {
        document.getElementById(HIDE_STYLE_ID)?.remove()
      },
    }
  },
}
