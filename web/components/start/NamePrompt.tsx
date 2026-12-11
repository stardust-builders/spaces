import { submitNamePrompt } from "./name-actions";

export function NamePrompt({ suggested, signup = false, next }: { suggested: string; signup?: boolean; next?: string }) {
  const title = <label htmlFor="ai-name">What should your AI call you?</label>;
  // The signup form stays valid in a tab that was opened before a deploy.
  return <form className="name-prompt" method={signup ? "post" : undefined} action={signup ? "/api/onboard/name" : submitNamePrompt.bind(null, false)}>
    {signup ? <h1>{title}</h1> : <h2>{title}</h2>}
    {signup && next ? <input type="hidden" name="next" value={next} /> : null}
    <input className="input" id="ai-name" name="name" defaultValue={suggested} maxLength={80} autoComplete="nickname" />
    <p className="name-prompt-hint">Optional. Your agents will use this name when they talk to you.</p>
    <div className="name-prompt-actions">
      <button className="btn btn-primary" type="submit">Continue</button>
      <button className="btn btn-ghost" type="submit" name="skip" value="1">Skip</button>
    </div>
  </form>;
}
