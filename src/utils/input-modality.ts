const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

export function trackInputModality(): void {
  const root = document.documentElement
  window.addEventListener('pointerdown', () => root.setAttribute('data-pointer', ''), true)
  window.addEventListener('keydown', (event) => {
    if (!MODIFIERS.has(event.key) && !event.metaKey && !event.ctrlKey)
      root.removeAttribute('data-pointer')
  }, true)
}
