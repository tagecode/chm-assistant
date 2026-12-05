import { Keyboard } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/zh-Hans'

const ROWS: Array<{ keys: (mod: string) => string; label: MessageKey }> = [
  { keys: (mod) => `${mod} K`, label: 'shortcuts.openPalette' },
  { keys: (mod) => `${mod} S`, label: 'shortcuts.save' },
  { keys: (mod) => `${mod} ↵`, label: 'shortcuts.compile' },
  { keys: (mod) => `${mod} W`, label: 'shortcuts.closeTab' },
  { keys: (mod) => `${mod} ⇧ W`, label: 'shortcuts.closeWindow' },
  { keys: (mod) => `${mod} 1…9`, label: 'shortcuts.switchTab' },
  { keys: () => 'Ctrl ⇥', label: 'shortcuts.cycleTabs' },
  { keys: (mod) => `${mod} F`, label: 'shortcuts.find' },
  { keys: (mod) => `${mod} + / ${mod} -`, label: 'shortcuts.zoom' },
  { keys: (mod) => `${mod} 0`, label: 'shortcuts.zoomReset' },
  { keys: (mod) => `${mod} ,`, label: 'shortcuts.settings' },
  { keys: (mod) => `${mod} /`, label: 'shortcuts.help' },
]

function modifierLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl'
  return /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
}

export function ShortcutHelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  const mod = modifierLabel()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="size-4" aria-hidden />
            {t('shortcuts.title')}
          </DialogTitle>
          <DialogDescription>{t('shortcuts.hint')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {ROWS.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 rounded-md px-1 py-1 text-sm"
            >
              <dt className="text-muted-foreground">{t(row.label)}</dt>
              <dd className="shrink-0">
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  {row.keys(mod)}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
