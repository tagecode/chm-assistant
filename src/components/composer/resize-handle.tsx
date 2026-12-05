import { useRef } from 'react'

import { cn } from '@/lib/utils'

type ResizeHandleProps = {
  orientation: 'vertical' | 'horizontal'
  value: number
  min: number
  max: number
  defaultValue: number
  onChange: (value: number) => void
  /** 右侧面板（拖动方向与增长方向相反）时为 true。 */
  invert?: boolean
  /** 像素位移到内部单位的换算系数（百分比布局用），延迟求值避免渲染期读 ref。 */
  scale?: number | (() => number)
  label: string
}

/** 可拖拽 / 可键盘调整的分隔条：双击或回车恢复默认尺寸。 */
export function ResizeHandle({
  orientation,
  value,
  min,
  max,
  defaultValue,
  onChange,
  invert = false,
  scale = 1,
  label,
}: ResizeHandleProps) {
  const start = useRef<{ pos: number; value: number } | null>(null)
  const clamp = (next: number) => Math.min(max, Math.max(min, next))
  const step = 16

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onDoubleClick={() => onChange(defaultValue)}
      onPointerDown={(event) => {
        start.current = {
          pos: orientation === 'vertical' ? event.clientX : event.clientY,
          value,
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        event.preventDefault()
      }}
      onPointerMove={(event) => {
        if (!start.current) return
        const delta =
          (orientation === 'vertical' ? event.clientX : event.clientY) - start.current.pos
        const factor = typeof scale === 'function' ? scale() : scale
        onChange(clamp(start.current.value + (invert ? -delta : delta) * factor))
      }}
      onPointerUp={() => {
        start.current = null
      }}
      onPointerCancel={() => {
        start.current = null
      }}
      onKeyDown={(event) => {
        const back = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp'
        const forward = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown'
        if (event.key === back) {
          event.preventDefault()
          onChange(clamp(value + (invert ? step : -step)))
        } else if (event.key === forward) {
          event.preventDefault()
          onChange(clamp(value + (invert ? -step : step)))
        } else if (event.key === 'Enter') {
          event.preventDefault()
          onChange(defaultValue)
        }
      }}
      className={cn(
        'shrink-0 bg-border/50 transition-colors hover:bg-primary/50 focus-visible:bg-primary/70 focus-visible:outline-none',
        orientation === 'vertical' ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize',
      )}
    />
  )
}
