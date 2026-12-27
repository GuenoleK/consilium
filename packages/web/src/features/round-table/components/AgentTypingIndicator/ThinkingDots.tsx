/** Three dots in a wave, one line of text high. */
export function ThinkingDots({ leaving = false }: { leaving?: boolean }) {
  return <span className={`thinking-dots${leaving ? " thinking-dots--leaving" : ""}`} aria-hidden="true"><i /><i /><i /></span>;
}
