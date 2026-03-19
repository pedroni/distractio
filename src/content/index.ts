import { initController } from './controller'

const CONTENT_SCRIPT_MARKER_ATTRIBUTE = 'data-prohibeo-content-script-loaded'

function markContentScriptLoaded(): boolean {
  const root = document.documentElement

  if (!root) {
    return true
  }

  if (root.hasAttribute(CONTENT_SCRIPT_MARKER_ATTRIBUTE)) {
    return false
  }

  root.setAttribute(CONTENT_SCRIPT_MARKER_ATTRIBUTE, 'true')
  return true
}

if (markContentScriptLoaded()) {
  document.documentElement.setAttribute('data-prohibeo-page-state', 'booting')
  initController()
}
