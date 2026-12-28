// The Spaces ring mark and the app logos used across the design (direction 2a mockup).

/** The ring mark. 24 = landing (with the small sage dot), 22 = join/start, 20 = sidebar. */
export function SpacesMark({ size = 24 }: { size?: 12 | 16 | 20 | 22 | 24 }) {
  return <span className={`spaces-mark spaces-mark-${size}`} aria-hidden="true"><i />{size === 24 && <b />}</span>;
}

const FILES = { claude: "claude", chatgpt: "chatgpt", codex: "codex", cursor: "cursor", grok: "grok", "grok-bot": "grok-bot", gemini: "gemini", muse: "muse", "claude-code": "claude" } as const;
export type BrandApp = keyof typeof FILES;
export const isBrandApp = (app: string): app is BrandApp => app in FILES;

/** An app's logo. `white` uses the light variant (ChatGPT, Cursor, Grok) for dark backgrounds. */
export function BrandLogo({ app, size = 14, white = false }: { app: BrandApp; size?: number; white?: boolean }) {
  const file = FILES[app] + (white && (app === "chatgpt" || app === "cursor" || app === "grok") ? "-white" : "");
  const extension = app === "codex" ? "png" : "svg";
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="brand-logo" src={`/logos/${file}.${extension}`} width={size} height={size} alt="" />;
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
