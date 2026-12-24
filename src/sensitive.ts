import type { Db } from "./db.js";
import type { Principal } from "./core.js";

/** A card number: 13–19 digits (spaces or dashes allowed) that pass the Luhn check. */
function hasCardNumber(text: string): boolean {
  for (const m of text.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)) {
    const digits = m[0].replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i]);
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

const SECRET = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:sk-[A-Za-z0-9_-]{20,}|sk_(?:live|test)_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|xox[aboprs]-[\w-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{35}|spc_\w{16,})/,
  /\beyJ[\w-]{3,}\.[\w-]{2,}\.[\w-]{8,}/,
  /\bAuthorization\s*:\s*Bearer\s+[\w.+/~=-]{8,}/i,
  /\bBearer\s+(?=[A-Za-z]*[0-9_.+/~=-])[\w.+/~=-]{8,}/i,
  /\b\d{12}\b/,
  /\b(?:AWS\s+)?account(?:\s+(?:id|number))?\s*[:=#]?\s*\d{4}[ -]\d{4}[ -]\d{4}\b/i,
  /(?<![a-z0-9])(?:password|passcode|passwd|pin(?: code)?)\s*["']?\s*(?:is\b|:|=)\s*\S+/i,
  /(?:סיסמה|סיסמא)\s*(?:היא|:|=)\s*\S+/,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /(?<![\w-])[a-f\d]{32,}(?![\w-])/i,
];

// Check the ISO 13616 checksum so ordinary alphanumeric references rarely match.
function hasIban(text: string): boolean {
  for (const match of text.matchAll(/\b[A-Z]{2}\d{2}(?:[A-Z0-9]{11,30}|(?: [A-Z0-9]{4}){2,7}(?: [A-Z0-9]{1,4})?)\b/gi)) {
    const groups = match[0].toUpperCase().split(" ");
    // A final word can resemble another group. Check complete prefixes of a spaced IBAN.
    while (groups.length) {
      const value = groups.join("");
      if (value.length >= 15 && value.length <= 34) {
        const digits = (value.slice(4) + value.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
        let remainder = 0;
        for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
        if (remainder === 1) return true;
      }
      groups.pop();
    }
  }
  return false;
}

function hasHighEntropyToken(text: string): boolean {
  return [...text.matchAll(/[A-Za-z0-9_+/=-]{24,}/g)].some(([token]) => {
    if (!/[a-z]/.test(token) || !/[A-Z]/.test(token) || !/[0-9]/.test(token)) return false;
    const counts = new Map<string, number>();
    for (const c of token) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.values()].reduce((entropy, n) => {
      const fraction = n / token.length;
      return entropy - fraction * Math.log2(fraction);
    }, 0) >= 4;
  });
}

const EMAIL = /[\p{L}\p{N}_.!#$%&'*+/=?^`{|}~-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
export const looksSecret = (text: string) =>
  SECRET.some((re) => re.test(text)) || hasCardNumber(text) || hasIban(text) || hasHighEntropyToken(text);

function* content(value: unknown): Generator<string> {
  if (typeof value === "string" || typeof value === "number") yield String(value);
  else if (Array.isArray(value)) {
    for (const item of value) yield* content(item);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      yield typeof item === "string" || typeof item === "number" ? `${key}=${item}` : key;
      yield* content(item);
    }
  }
}

/** Check user-supplied content before saving it. Only the authenticated space owner's email is allowed. */
export async function rejectSensitive(db: Db, p: Principal, values: unknown[]) {
  const emails = new Set<string>();
  for (const value of content(values)) {
    if (looksSecret(value)) return { error: "sensitive", message: "Remove passwords, private keys, tokens, card numbers, IBANs or other account numbers before saving." };
    for (const [email] of value.matchAll(EMAIL)) emails.add(email.toLowerCase());
  }
  if (emails.size) {
    const [owner] = await (db.control ?? db).query<{ email: string | null }>("select email from accounts where id=$1", [p.accountId]);
    if (emails.size !== 1 || !emails.has(owner?.email?.toLowerCase() ?? ""))
      return { error: "sensitive", message: "Remove other people's email addresses before saving." };
  }
}
