import { highlightSegments } from '@/lib/highlight'

export function HighlightedText({
  text,
  query,
  className,
}: {
  text: string
  query: string
  className?: string
}) {
  const segments = highlightSegments(text, query)
  return (
    <span className={className}>
      {segments.map((segment, i) =>
        segment.hit ? (
          <mark
            key={i}
            className="rounded-sm bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-400/30"
          >
            {segment.text}
          </mark>
        ) : (
          <span key={i}>{segment.text}</span>
        ),
      )}
    </span>
  )
}
