import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { filterCommandPaletteItems } from '@/lib/command-palette'
import { useI18n } from '@/i18n/i18n-context'
import { cn } from '@/lib/utils'

export type CommandPaletteGroup = 'actions' | 'tabs' | 'recent'

export interface CommandPaletteItem {
  id: string
  group: CommandPaletteGroup
  label: string
  hint?: string
  icon?: ReactNode
  shortcut?: string
  run: () => void
}


interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: CommandPaletteItem[]
}

export function CommandPalette({ open, onOpenChange, items }: CommandPaletteProps) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => filterCommandPaletteItems(items, query), [items, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
    }
  }, [open])

  useEffect(() => {
    setActiveIndex((prev) => Math.min(prev, Math.max(filtered.length - 1, 0)))
  }, [filtered.length])

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const active = list.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, filtered.length])

  const runItem = useCallback(
    (item: CommandPaletteItem | undefined) => {
      if (!item) return
      onOpenChange(false)
      item.run()
    },
    [onOpenChange],
  )

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((prev) => (prev + 1) % Math.max(filtered.length, 1))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex(
          (prev) => (prev - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1),
        )
      } else if (event.key === 'Enter') {
        event.preventDefault()
        runItem(filtered[activeIndex])
      }
    },
    [activeIndex, filtered, runItem],
  )

  const groups: { key: CommandPaletteGroup; label: string }[] = [
    { key: 'actions', label: t('palette.groupActions') },
    { key: 'tabs', label: t('palette.groupTabs') },
    { key: 'recent', label: t('palette.groupRecent') },
  ]

  let flatIndex = -1

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[18%] max-w-lg translate-y-0 gap-0 overflow-hidden p-0"
        onKeyDown={handleKeyDown}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t('palette.title')}</DialogTitle>
          <DialogDescription>{t('palette.placeholder')}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-label={t('palette.placeholder')}
            aria-activedescendant={
              filtered[activeIndex]
                ? `command-palette-option-${filtered[activeIndex].id}`
                : undefined
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            placeholder={t('palette.placeholder')}
            className="h-6 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="shrink-0 rounded border border-border/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
            esc
          </kbd>
        </div>
        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          className="max-h-80 overflow-y-auto p-1.5"
        >
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              {t('palette.empty')}
            </p>
          ) : (
            groups.map((group) => {
              const groupItems = filtered.filter((item) => item.group === group.key)
              if (groupItems.length === 0) return null
              return (
                <div key={group.key} className="mb-1 last:mb-0">
                  <p className="px-2 pt-1.5 pb-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </p>
                  {groupItems.map((item) => {
                    flatIndex += 1
                    const index = flatIndex
                    const active = index === activeIndex
                    return (
                      <button
                        key={item.id}
                        id={`command-palette-option-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-active={active}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                          active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                        )}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => runItem(item)}
                      >
                        {item.icon ? (
                          <span className="shrink-0 text-muted-foreground">{item.icon}</span>
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.hint ? (
                          <span className="max-w-[45%] shrink-0 truncate text-[10px] text-muted-foreground">
                            {item.hint}
                          </span>
                        ) : null}
                        {item.shortcut ? (
                          <kbd className="shrink-0 rounded border border-border/60 px-1 py-0.5 text-[10px] text-muted-foreground">
                            {item.shortcut}
                          </kbd>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
