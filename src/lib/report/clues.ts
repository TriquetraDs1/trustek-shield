/**
 * The words in a message that do the scammer's work, quoted back with what each is for.
 * Runs in the browser on what the reader just pasted, so the quotes never leave the page
 * and shared reports don't have them.
 */
export interface Clue {
  quote: string;
  why: string;
  /** Where it stands in the message. */
  from: number;
  to: number;
}

const CLUES: Array<{ why: string; pattern: RegExp }> = [
  { why: "Uses a powerful name, so you don't question it.", pattern: /\b(pm |prime minister )?narendra modi\b|\b(government|govt\.?) of india\b|\b(rbi|cbi|police|customs|income tax|trai|supreme court|cyber ?(cell|crime))\b( (officer|department))?|प्रधानमंत्री[^\s]*( [^\s]+)?|भारत सरकार|पुलिस|सीबीआई/i },
  { why: "Promises money or a gift for nothing.", pattern: /\b(cash (benefit|prize|gift|reward)|free (gift|recharge|laptop|iphone)|cashback|lottery|bonus|refund|reward points?)\b( of)?( ?(₹|rs\.?|inr) ?[\d,]+)?|\byou('ve| have)? won\b[^.\n]{0,30}|\bearn (₹|rs\.?|inr)? ?[\d,]+[^.\n]{0,20}|इनाम|मुफ्त|कैशबैक|लॉटरी/i },
  { why: "Threatens a loss, so you act out of fear.", pattern: /\b(will|shall) be (blocked|suspended|closed|disconnected|deactivated|arrested|cancell?ed|returned)\b|\b(digital arrest|legal action|arrest warrant)\b|\b(block|band|suspend) ho ja\w+|(बंद|ब्लॉक) (हो|कर)[^\s]*|गिरफ्तार/i },
  { why: "Rushes you, so you don't stop to check.", pattern: /\b(immediately|instantly|urgent(ly)?|right now|at once|last (day|chance)|limited time|expires? (today|soon)|within \d+ (hours?|minutes?|days?)|today only|tonight|turant|jaldi)\b|तुरंत|आज ही|जल्दी/i },
  { why: "Pretends other people already got it.", pattern: /\b(i|we|my \w+) (have |has )?(already |also |just )?(claimed|received|got|withdrawn)\b[^.\n]{0,30}|मुझे (भी )?मिल/i },
  { why: "Sends you to a link instead of an official app or office.", pattern: /\b(click|tap|open|visit|use)\b[^.\n]{0,20}\b(link|below|here)\b|link (par|pe) click|(लिंक|नीचे)[^.\n]{0,15}क्लिक/i },
  { why: "Asks for something no real company needs from you.", pattern: /\b(share|send|tell|give|enter|provide|confirm)\b[^.\n]{0,25}\b(otp|upi pin|pin|cvv|card number|password)\b|(ओटीपी|पिन)[^.\n]{0,15}(बता|भेज|डाल)/i },
  { why: "Wants money before you get anything.", pattern: /\b(pay|deposit|transfer|send)\b[^.\n]{0,25}((₹|rs\.?|inr) ?[\d,]+|\b(fees?|charges?|deposit|advance)\b)|\b(registration|processing|joining|security) (fees?|charges?|deposit)\b/i },
  { why: "Moves you to a private chat or number.", pattern: /\b(call|contact|message|msg|whats ?app|join)\b[^.\n]{0,20}(\+?\d[\d -]{8,}\d|\b(whats ?app|telegram)\b)/i },
  { why: "Makes you spread it to people who trust you.", pattern: /\b(share|forward|send)\b[^.\n]{0,40}\b(friends|groups|family|contacts)\b|(शेयर|फॉरवर्ड)[^.\n]{0,20}/i },
];

/** In the order they appear in the message. */
export function clues(message: string): Clue[] {
  // Addresses are left out, or a word inside one would be quoted. `shift` turns a place in the shorter text back into one in the message.
  const cuts: Array<{ at: number; shift: number }> = [];
  let shift = 0;
  const text = message.replace(/https?:\/\/\S+/g, (url, at: number) => {
    const place = at - shift;
    shift += url.length - 1;
    cuts.push({ at: place, shift });
    return " ";
  });
  const inMessage = (at: number) => at + (cuts.filter((cut) => cut.at < at).at(-1)?.shift ?? 0);
  return CLUES.flatMap(({ why, pattern }) => {
    const match = pattern.exec(text);
    if (!match) return [];
    const start = match.index + match[0].length - match[0].trimStart().length;
    const end = match.index + match[0].trimEnd().length;
    return [{ quote: match[0].replace(/\s+/g, " ").trim(), why, from: inMessage(start), to: inMessage(end) }];
  }).sort((a, b) => a.from - b.from);
}

/** The clues that can be marked in the message without one mark running into another. */
export const separateClues = (found: Clue[]) => found.reduce<Clue[]>((kept, clue) => (clue.from >= (kept.at(-1)?.to ?? 0) ? [...kept, clue] : kept), []);
