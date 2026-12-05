import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

import {
  ToastContext,
  type ToastItem,
  type ToastOptions,
} from '@/components/toast-context'
import { useI18n } from '@/i18n/i18n-context'
import { cn } from '@/lib/utils'

const DEFAULT_DURATION_MS = 3200
const MAX_VISIBLE_TOASTS = 3

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextIdRef = useRef(1)
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback(
    (options: ToastOptions) => {
      const id = nextIdRef.current++
      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), { ...options, id }])
      const timer = setTimeout(
        () => dismissToast(id),
        options.durationMs ?? (options.action ? DEFAULT_DURATION_MS * 2 : DEFAULT_DURATION_MS),
      )
      timersRef.current.set(id, timer)
    },
    [dismissToast],
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        data-slot="toast-viewport"
        className="pointer-events-none fixed right-4 bottom-4 z-60 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-md border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg',
              toast.variant === 'success' && 'border-emerald-500/30',
              toast.variant === 'error' && 'border-destructive/40',
            )}
          >
            <span className="min-w-0 flex-1 pt-0.5 leading-relaxed">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                onClick={() => {
                  toast.action?.onClick()
                  dismissToast(toast.id)
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label={t('toast.dismiss')}
              className="shrink-0 rounded p-0.5 text-muted-foreground opacity-60 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
              onClick={() => dismissToast(toast.id)}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
