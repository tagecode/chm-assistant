import type { CommandPaletteItem } from '@/components/command-palette'

/** 纯函数：按标签/提示做大小写不敏感过滤，空查询返回全部并保持分组顺序。 */
export function filterCommandPaletteItems(
  items: CommandPaletteItem[],
  query: string,
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter((item) => {
    const haystack = `${item.label} ${item.hint ?? ''}`.toLowerCase()
    return haystack.includes(q)
  })
}
