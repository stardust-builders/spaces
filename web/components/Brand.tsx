// The Spaces ring mark and the app logos used across the design (direction 2a mockup).

/** The ring mark. 24 = landing (with the small sage dot), 22 = join/start, 20 = sidebar. */
export function SpacesMark({ size = 24 }: { size?: 12 | 16 | 20 | 22 | 24 }) {
  return <span className={`spaces-mark spaces-mark-${size}`} aria-hidden="true"><i />{size === 24 && <b />}</span>;
}

const INITIALS = {
  claude: "C", chatgpt: "G", cursor: "Cu", grok: "X", "grok-bot": "X", gemini: "Ge", "claude-code": "C",
} as const;
export type BrandApp = keyof typeof INITIALS;
export const isBrandApp = (app: string): app is BrandApp => Object.hasOwn(INITIALS, app);

/** Decorative app initials. The surrounding label provides the app name. */
export function BrandLogo({ app, size = 14, white = false }: { app: BrandApp; size?: number; white?: boolean }) {
  return <span className="brand-logo" aria-hidden="true" style={{
    display: "inline-grid", placeItems: "center", width: size, height: size,
    fontSize: size * 0.6, fontWeight: 700, lineHeight: 1, border: "1px solid currentColor",
    borderRadius: 4, color: white ? "white" : undefined,
  }}>{INITIALS[app]}</span>;
}

/** The two overlapping squares at the end of the dark pill. */
export function CopyGlyph({ size = 16 }: { size?: 15 | 16 }) {
  return <span className={`copy-glyph copy-glyph-${size}`} aria-hidden="true"><i /><i /></span>;
}

/** Claude, Grok and ChatGPT stacked, as on the dark pill. */
export function PillStack({ size = 28 }: { size?: 26 | 28 | 30 }) {
  const logo = size === 30 ? [16, 14, 15] : size === 28 ? [15, 13, 14] : [14, 12, 13];
  return <span className={`pill-stack pill-stack-${size}`} aria-hidden="true">
    <span className="p1"><BrandLogo app="claude" size={logo[0]} /></span>
    <span className="p2"><BrandLogo app="grok" size={logo[1]} white /></span>
    <span className="p3"><BrandLogo app="chatgpt" size={logo[2]} white /></span>
  </span>;
}
