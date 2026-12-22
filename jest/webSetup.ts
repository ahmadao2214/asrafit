// jsdom has no media queries and no scrolling; Tamagui reads the first on import.
window.matchMedia ??= (media) =>
  ({
    media,
    matches: false,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList

// As a browser does: move, then say so. Never smooth, so a test sees the end at once.
Element.prototype.scrollTo = function (this: Element, to?: ScrollToOptions | number, y?: number) {
  const top = typeof to === 'object' ? to.top : y
  if (top === undefined || top === this.scrollTop) return
  this.scrollTop = top
  this.dispatchEvent(new Event('scroll'))
}

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export {}
