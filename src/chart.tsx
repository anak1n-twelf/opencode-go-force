import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { chartIndex, monotonePath, niceTicks } from "./report-model"

export interface ChartSeries {
  readonly key: string
  readonly name: string
  /** A CSS colour, normally a `var(--gu-series-n)`. */
  readonly color: string
  readonly values: readonly number[]
}

const PAD = { top: 10, right: 6, bottom: 26, left: 48 }

/**
 * Smooth area-line chart in plain SVG: monotone curves (no overshoot below zero), a soft gradient under the leading
 * series, a recessive three-step grid, and a crosshair with a tooltip on hover. Drawn at the box's real pixel width
 * so strokes stay crisp.
 */
export function AreaChart(props: {
  series: readonly ChartSeries[]
  labels: readonly string[]
  /** Labels for the x axis: first, middle, last. */
  axisLabels: readonly string[]
  format: (value: number) => string
  height?: number
  totalLabel: string
}) {
  let box: HTMLDivElement | undefined
  const [width, setWidth] = createSignal(600)
  const [boxHeight, setBoxHeight] = createSignal(0)
  // Without an explicit height the chart fills the box, which the stylesheet sizes from the report's width.
  const height = () => props.height ?? (boxHeight() || 240)
  onMount(() => {
    if (!box) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      setWidth(Math.max(120, entry.contentRect.width))
      setBoxHeight(entry.contentRect.height)
    })
    observer.observe(box)
    onCleanup(() => observer.disconnect())
  })
  const id = `gu-grad-${Math.random().toString(36).slice(2, 8)}`
  const count = () => props.labels.length
  const peak = createMemo(() => Math.max(0, ...props.series.flatMap((series) => series.values)))
  const scale = createMemo(() => niceTicks(peak(), 3))
  const plotW = () => width() - PAD.left - PAD.right
  const plotH = () => height() - PAD.top - PAD.bottom
  const x = (index: number) => PAD.left + (count() <= 1 ? plotW() / 2 : (index / (count() - 1)) * plotW())
  const y = (value: number) => PAD.top + plotH() - (value / scale().max) * plotH()
  const paths = createMemo(() =>
    props.series.map((series) => {
      const points = series.values.map((value, index) => [x(index), y(value)] as const)
      const line = monotonePath(points)
      const base = PAD.top + plotH()
      const area = points.length ? `${line}L${points[points.length - 1]![0]},${base}L${points[0]![0]},${base}Z` : ""
      return { series, line, area }
    }),
  )

  const [hover, setHover] = createSignal<number>()
  const onMove = (event: PointerEvent) => {
    // The hit rect already starts at PAD.left: measure the SVG, the space x() and the tooltip use.
    const rect = (event.currentTarget as SVGRectElement).ownerSVGElement!.getBoundingClientRect()
    setHover(chartIndex(event.clientX - rect.left, PAD.left, plotW(), count()))
  }
  const tipLeft = () => {
    const index = hover()
    if (index === undefined) return 0
    return Math.min(width() - 190, Math.max(0, x(index) + 12))
  }

  return (
    <div class="gu-chart" ref={box}>
      <svg width={width()} height={height()} viewBox={`0 0 ${width()} ${height()}`} role="img" aria-label={props.totalLabel}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color={props.series[0]?.color ?? "currentColor"} stop-opacity="0.22" />
            <stop offset="100%" stop-color={props.series[0]?.color ?? "currentColor"} stop-opacity="0" />
          </linearGradient>
        </defs>
        <For each={scale().ticks}>
          {(tick) => (
            <g>
              <line class="gu-grid" x1={PAD.left} x2={width() - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text class="gu-axis" x={PAD.left - 10} y={y(tick)} text-anchor="end" dominant-baseline="middle">
                {props.format(tick)}
              </text>
            </g>
          )}
        </For>
        <Show when={paths()[0]}>{(first) => <path d={first().area} fill={`url(#${id})`} />}</Show>
        {/* Smaller series drawn last so a thin line is never hidden under the leading one. */}
        <For each={[...paths()].reverse()}>
          {(item) => <path class="gu-line" d={item.line} stroke={item.series.color} />}
        </For>
        <For each={props.axisLabels}>
          {(label, index) => (
            <text
              class="gu-axis"
              x={index() === 0 ? PAD.left : index() === props.axisLabels.length - 1 ? width() - PAD.right : PAD.left + plotW() / 2}
              y={height() - 6}
              text-anchor={index() === 0 ? "start" : index() === props.axisLabels.length - 1 ? "end" : "middle"}
            >
              {label}
            </text>
          )}
        </For>
        <Show when={hover() !== undefined}>
          <line class="gu-crosshair" x1={x(hover()!)} x2={x(hover()!)} y1={PAD.top} y2={PAD.top + plotH()} />
          <For each={props.series}>
            {(series) => <circle class="gu-dot" cx={x(hover()!)} cy={y(series.values[hover()!] ?? 0)} r="4" fill={series.color} />}
          </For>
        </Show>
        <rect
          class="gu-hit"
          x={PAD.left}
          y={0}
          width={plotW()}
          height={height()}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(undefined)}
        />
      </svg>
      <Show when={hover() !== undefined}>
        <div class="gu-tooltip" style={{ left: `${tipLeft()}px` }} role="status">
          <strong>{props.labels[hover()!]}</strong>
          <For each={props.series}>
            {(series) => (
              <span>
                <i style={{ background: series.color }} />
                {series.name}
                <b>{props.format(series.values[hover()!] ?? 0)}</b>
              </span>
            )}
          </For>
          <Show when={props.series.length > 1}>
            <span class="gu-tooltip-total">
              {props.totalLabel}
              <b>{props.format(props.series.reduce((sum, series) => sum + (series.values[hover()!] ?? 0), 0))}</b>
            </span>
          </Show>
        </div>
      </Show>
    </div>
  )
}
