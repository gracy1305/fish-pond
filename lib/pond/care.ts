/**
 * Reads a note before it goes, in the browser and again on the server. It never says what it found
 * beyond one kind sentence, and it keeps nothing.
 */
export const LONGEST = 200;
/** A question for gracy may be a little longer. */
export const LONGEST_QUESTION = 300;
const MOST_BREAKS = 8;

/** What is in the way of sending: someone's details, unkind words, or the writer may be hurting. */
export type Trouble = "details" | "unkind" | "hurting";

/** Plain text only: no invisible or control characters, single spaces, at most two line breaks in a row. */
export const plainText = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, (c) => (c === "\n" ? c : c === "\u200d" ? c : ""))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    // A letter has a few lines, not a hundred.
    .replace(/\n/g, (() => { let n = 0; return () => (n++ < MOST_BREAKS ? "\n" : " "); })())
    .trim();

/** Letters as people count them. */
export const lengthOfNote = (text: string) => [...text].length;

const LOOKS_LIKE: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i", "|": "i", "€": "e", а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i" };
const bare = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/[’‘`´]/g, "'")
    .toLowerCase();

const ENDINGS = "com|net|org|info|biz|io|gg|tv|app|dev|xyz|link|site|online|shop|club|live|chat|uk|ca|au|de|fr|es|nl|ru|br|jp|cn|eu|cc|edu|gov|ly|be";
const DETAILS = [
  // Links, also written out: "name dot com".
  /https?:|www\.|:\/\//,
  new RegExp(`[a-z0-9-]{2,}\\.(?:${ENDINGS})(?:\\/|\\b(?!'))`),
  /[a-z0-9-]{2,}\s?(?:\(dot\)|\[dot\]|\sdot\s)\s?(?:com|net|org|io|co|me|gg|ly|tv)\b/,
  /[a-z0-9-]+\.[a-z]{2,}\//,
  // Emails and handles.
  /[^\s@]+\s?(?:@|\(at\)|\[at\])\s?[^\s@]+\s?(?:\.|\sdot\s)\s?[a-z]{2,}/,
  /(?:^|[^a-z0-9])@[a-z0-9_.]{2,}|\b(?:me|us)\s+@\s?[a-z0-9_.]{2,}/,
  /\b(?:instagram|insta|snapchat|snap|tiktok|tik tok|twitter|telegram|whatsapp|discord|facebook|onlyfans|threads|bluesky|kik|signal)\b\s*(?:is|:|=|-|me|@|name|id|handle|user)/,
  /\b(?:ig|sc|fb|tg|dc)\s*[:=]\s*\S/,
  /\b(?:follow|add|dm|text|call|message|find|email|write)\s+me\s+(?:on|at|@)\b/,
  /\b[a-z0-9_.]{2,32}#\d{4}\b/,
];
/** Seven or more digits, however they are spaced, or written as words. */
const NUMBER = /(?:\+|\b)\d(?:[\s().·/-]{0,3}\d){6,}/;
const DIGITS = "zero|one|two|three|four|five|six|seven|eight|nine|oh";
const SPELLED = new RegExp(`(?:\\b(?:${DIGITS})\\b[\\s,.-]*){7,}`);

/** Scrambled, so nobody meets these words by reading the code. Whole words, and beginnings marked with a star. */
const UNKIND = "nffubyr* avttre avttref avttn* snttbg* snttl sntf xvxr xvxrf fcvp fcvpf puvax puvaxf puvaxl jrgonpx* tbbx tbbxf cnxv cnxvf ervgneq* ergneq ergneqf ergneqrq xnssve* genaal genaavrf qlxr qlxrf urror urrorf fubegrlr* pbba pbbaf jbt jbtf enturnq* gjnax* fyhg fyhgf juber juberf phag phagf ovgpu* phagl fcnmm* zbatbybvq* tlccb tlccbf genaal orngare* pevccyr* xvyylbhefrys xlf tbxvyylbhefrys znevpba* znevpn chgb* chgn chgnf ovpun* fnybcr* arteb arterffr* artre* fpujhpugry* uherafbua* phpx phpxf".split(" ");
const turned = (word: string) => word.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84 + 26) % 26) + 97));
let unkind: { whole: Set<string>; begins: string[] } | null = null;
const unkindWords = () => {
  if (unkind) return unkind;
  const words = UNKIND.map(turned);
  // "negro" is also only a color in Spanish and Portuguese, so it is left to whoever reads the letters.
  return (unkind = { whole: new Set(words.filter((w) => !w.endsWith("*") && w !== "negro")), begins: words.filter((w) => w.endsWith("*")).map((w) => w.slice(0, -1)) });
};
const isUnkind = (word: string) => {
  const { whole, begins } = unkindWords();
  const tries = [word, word.replace(/(.)\1+/g, "$1"), word.replace(/(.)\1{2,}/g, "$1$1")];
  return tries.some((w) => whole.has(w) || begins.some((b) => w.startsWith(b)));
};

/** Said about oneself. Someone else's hard day is what the letters are for. */
const HURTING = [
  /\b(?:kill|killing|hurt|hurting|harm|harming|cut|cutting|hang|shoot|drown|starve)\s*my\s*self\b/,
  /\bsuicid(?:e|al)\b/,
  /\bself[\s-]*harm/,
  /\b(?:i|i'?m|im|me|just|really|to|rather|wanna|want|wish)\b[^.!?\n]{0,28}\b(?:(?:to |wanna |gonna |could )(?:just )?die\b(?! for\b)|(?:was|were|be) dead\b|end (?:it all|it tonight|my life|things)|take my (?:own )?life|disappear forever|never wake up|not wake up|stop existing|not exist|not be (?:alive|here anymore))/,
  /\b(?:end|ending|take|taking) my (?:own )?life\b/,
  /\bdon'?t want to (?:live|be alive|be here any ?more|exist|wake up)/,
  /\b(?:do not|don'?t|dont|no longer) (?:want|wanna) (?:to )?(?:live|be alive|be here any ?more|exist|wake up)/,
  /\bno (?:reason|point) (?:to|in) (?:live|living|go on|going on|being alive)/,
  /\b(?:better|easier) (?:off )?without me\b/,
  /\bi (?:can'?t|cannot|cant) (?:go on|take (?:it|this) any ?more|do this any ?more)\b/,
  /\bkms\b|\bunalive\b/,
  /\bquiero morir(?:me)?\b|\bmatarme\b|\bsuicidar|\bno quiero vivir\b/,
  /\bveux mourir\b|\bme (?:tuer|suicider)\b|\bplus envie de vivre\b/,
  /\bwill sterben\b|\bmich umbringen\b|\bnicht mehr leben\b/,
  /\bquero morrer\b|\bme matar\b|\bvoglio morire\b|\buccidermi\b/,
];

/** Whether the writer themself may be in danger. */
export function hurting(text: string) {
  const plain = bare(text).replace(/\s+/g, " ");
  return HURTING.some((r) => r.test(plain));
}

/** What is in the way of this note, if anything. How someone is matters more than what they typed. */
export function troubleIn(text: string): Trouble | null {
  const plain = bare(text);
  if (hurting(plain)) return "hurting";
  const line = plain.replace(/\s+/g, " ");
  if (DETAILS.some((r) => r.test(line)) || NUMBER.test(line) || SPELLED.test(line)) return "details";
  const letters = [...plain].map((c) => LOOKS_LIKE[c] ?? c).join("");
  // Also "w o r d" and "w.o.r.d".
  const joined = letters.replace(/\b[a-z](?:[\s.*_-]+[a-z]\b){2,}/g, (w) => w.replace(/[^a-z]/g, ""));
  const words = [letters, joined, plain].flatMap((t) => t.split(/[^a-z]+/)).filter(Boolean);
  const tight = letters.split(/\s+/).map((w) => w.replace(/[^a-z]/g, ""));
  if ([...words, ...tight].some(isUnkind) || /\bkill\s+your\s*self\b|\bgo\s+die\b|\bf[uv*]?c?k+\s+(?:you|off|u)\b/.test(letters)) return "unkind";
  return null;
}
