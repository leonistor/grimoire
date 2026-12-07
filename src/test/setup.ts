import "@testing-library/jest-dom";

// Node 26 exposes an experimental global `localStorage` that resolves to
// undefined unless the process runs with --localstorage-file. Vitest's jsdom
// environment only copies window keys that Node does not define, so the real
// jsdom storage never replaces it. Bind the global back to the jsdom window.
const jsdomWindow = (globalThis as { jsdom?: { window?: Window } }).jsdom?.window;
if (jsdomWindow?.localStorage) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: jsdomWindow.localStorage,
  });
}

// jsdom lacks ResizeObserver; cmdk's CommandList uses it to size its scroll area.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

// jsdom lacks scrollIntoView; cmdk scrolls to the selected item on open.
if (typeof Element.prototype.scrollIntoView === "undefined") {
  Element.prototype.scrollIntoView = () => {};
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
