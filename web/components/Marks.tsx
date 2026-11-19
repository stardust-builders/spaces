// Simple original marks (not official logos), referenced via <use href="#id"/>.
export function MarkDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <symbol id="claude" viewBox="0 0 24 24"><g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /></g></symbol>
        <symbol id="openai" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8"><ellipse cx="12" cy="12" rx="4" ry="9" /><ellipse cx="12" cy="12" rx="4" ry="9" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="4" ry="9" transform="rotate(120 12 12)" /></g></symbol>
        <symbol id="cube" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7z" /><path d="M3.5 7 12 11.5 20.5 7M12 11.5v10" /></g></symbol>
        <symbol id="grok" viewBox="0 0 24 24"><path d="M4 4l16 16M20 4 13.5 10.5M10.5 13.5 4 20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" /></symbol>
        <symbol id="claudecode" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="4" width="19" height="16" rx="3" /><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5" /></g></symbol>
        <symbol id="vscode" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" /></g></symbol>
        <symbol id="plug" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M9 3.5v4M15 3.5v4M6.5 7.5h11V11a5.5 5.5 0 0 1-11 0zM12 16.5v4" /></g></symbol>
        <symbol id="copy" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></g></symbol>
      </defs>
    </svg>
  );
}

export const M = ({ id, size = 16, color }: { id: string; size?: number; color?: string }) => (
  <svg width={size} height={size} style={color ? { color } : undefined} aria-hidden="true"><use href={`#${id}`} /></svg>
);
