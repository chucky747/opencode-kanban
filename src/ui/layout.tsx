// Container-size layout for the side panel. The panel is measured with a ResizeObserver, never from
// the viewport: the same window can show a ~400px side panel or a ~790px one, and the header, tabs and
// toolbar have to stay reachable at both sizes. When measurement is unavailable the components still
// wrap naturally, so a missing observer degrades to the wide layout instead of clipping controls.
import { createContext, createSignal, onCleanup, onMount, useContext, type Accessor, type JSX } from "solid-js"
import { panelMode } from "./responsive"

export type PanelLayout = {
  width: Accessor<number>
  narrow: Accessor<boolean>
  tight: Accessor<boolean>
  stackToolbar: Accessor<boolean>
  stackBoard: Accessor<boolean>
}

const fallback: PanelLayout = {
  width: () => 0,
  narrow: () => false,
  tight: () => false,
  stackToolbar: () => false,
  stackBoard: () => false,
}
const Context = createContext<PanelLayout>(fallback)

export function usePanelLayout() {
  return useContext(Context)
}

export function PanelLayoutProvider(props: { children: JSX.Element }) {
  const [width, setWidth] = createSignal(0)
  let root: HTMLDivElement | undefined

  onMount(() => {
    const element = root
    if (!element) return
    const apply = (value?: number) => {
      const measured = value ?? (element.getBoundingClientRect().width || element.clientWidth)
      if (Number.isFinite(measured) && measured > 0) setWidth(measured)
    }
    apply()
    let observer: ResizeObserver | undefined
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => apply(entries[0]?.contentRect.width))
      observer.observe(element)
    }
    const onResize = () => apply()
    globalThis.addEventListener?.("resize", onResize)
    onCleanup(() => {
      observer?.disconnect()
      globalThis.removeEventListener?.("resize", onResize)
    })
  })

  const value: PanelLayout = {
    width,
    narrow: () => panelMode(width()).narrow,
    tight: () => panelMode(width()).tight,
    stackToolbar: () => panelMode(width()).stackToolbar,
    stackBoard: () => panelMode(width()).stackBoard,
  }
  return (
    <Context.Provider value={value}>
      <div
        ref={root}
        data-kb-panel
        style={{ display: "flex", "flex-direction": "column", height: "100%", "min-height": 0, "min-width": 0 }}
      >
        {props.children}
      </div>
    </Context.Provider>
  )
}
