import { hurting, lengthOfNote, plainText, troubleIn, type Trouble } from "../lib/pond/care";
import { QUOTES } from "../lib/pond/quotes";
import { CHEERFUL, GENERAL, SUBJECTS } from "../lib/pond/subjects";
import { nextQuote, quotesFor, showing } from "../lib/pond/letters";
import { Mail, type Gift, type Words } from "../lib/pond/mail";
import { inOrder } from "../lib/pond/reader";
import { addressIn, linkIn } from "../lib/pond/about";
import { ago } from "../lib/pond/asked";
import { EMAIL, LINKEDIN } from "../lib/socials";

const turned = (t: string) => t.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84 + 26) % 26) + 97));
let failed = 0;
const is = (what: string, ok: boolean, got?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: ${JSON.stringify(got)}`}`);
};
const all = (what: string, notes: string[], want: Trouble | null) => {
  const wrong = notes.filter((n) => troubleIn(n) !== want).map((n) => [n, troubleIn(n)]);
  is(`${what} (${notes.length})`, !wrong.length, wrong);
};

all("kind notes pass", [
  "you got through today. that counts.", "be kind to yourself. it gets better", "i was scared too. in a year you will laugh about it.",
  "Tomorrow is new. Rest now 💛", "you are not alone, i promise", "Sit with the 1 good thing. There were 3 for me today!", "It took me 10 years. it's ok.",
  "call your mum. she misses you", "text a friend, drink water, sleep", "trust me.it passes", "I lost my dad in 2019 and I still talk to him.", "to be loved is to be seen :)",
  "@ the end of the day you tried", "9/10 days are fine. this is the 1.", "you will find your people", "the stars don't text back but they're there", "the cake at my grandma's is to die for",
  "I hear you. I see you. I am glad you are here.", "everyone feels like this at 3 in the morning", "Todo va a salir bien, te lo prometo", "tu n'es pas seul", "你不是一个人", "أنت لست وحدك", "raccoons are cute. so are you", "Assassin's Creed got me through it",
  "it's normal to signal for help. i did.", "snap out of it is bad advice. take your time", ...QUOTES.map((q) => q.words),
], null);
all("links, emails, numbers and handles do not", [
  "read this https://example.com", "www.example.org has help", "go to example.com", "go to example . com/hi https://x", "example dot com", "example (dot) com", "me@example.com", "me (at) example dot com", "me at gmail dot com is example dot com",
  "@kindkoi", "find me @ kindkoi", "insta: kindkoi", "my instagram is kindkoi", "ig: kindkoi", "dm me on discord", "kindkoi#1234", "call 555 123 4567", "+44 7700 900123", "555-123-4567", "(555)1234567", "five five five one two three four", "bit.ly/abc", "youtu.be/abc", "add me on snap", "text me at five",
], "details");
all("slurs do not, however they are written", [turned("avttre"), `you ${turned("snttbg")}`, turned("snttbgf").toUpperCase(), turned("ergneq").split("").join(" "), turned("ergneq").replace("e", "3"), turned("xvxr").split("").join("."), `${turned("phag")}!!`, turned("avttre").replace("i", "1"), "f\u200bag".replace("ag", "ag") + "got", "go die", "kill yourself", "fuck you"], "unkind");
all("someone hurting is met gently, before anything else", [
  "i want to die", "I don't want to be here anymore", "i dont wanna live", "i'm going to kill myself", "thinking about suicide again", "everyone is better off without me", "i just want to end it all", "I wish i was dead", "no reason to live", "i keep hurting myself", "i cant go on", "quiero morir", "kms", "I want to end my life, call me 555 123 4567", "i want to not wake up",
], "hurting");
is("and that is also what the paper boat asks", hurting("I don’t want to live") && !hurting("my boss was horrible today and I cried"));
is("notes are plain text", plainText("  a\u0000b\u202e  c \r\n\r\n\r\n\r\nd\t e ") === "ab c\n\nd e", plainText("  a\u0000b\u202e  c \r\n\r\n\r\n\r\nd\t e "));
is("markup stays the letters it is", plainText("<b>hi</b>") === "<b>hi</b>");
is("a letter with an accent counts once", lengthOfNote(plainText("e\u0301💛")) === 2);
const used = SUBJECTS.flatMap((s) => s.quotes);
is("every quote has one subject", used.length === QUOTES.length && QUOTES.every((q) => used.includes(q.id)));
const says = (ids: number[]) => ids.map((id) => QUOTES.find((q) => q.id === id)!.words);
is("the general quotes are the eleven chosen", GENERAL.length === 11 && ["tomorrow is a new day", "so many things to like", "Sit still", "stars are not afraid", "storms", "light behind", "happy than dignified"].every((part) => says(GENERAL).filter((w) => w.toLowerCase().includes(part.toLowerCase())).length === 1), says(GENERAL));
is("heavy skips the two cheerful ones", says(CHEERFUL).some((w) => w.includes("so many things to like")) && says(CHEERFUL).some((w) => w.includes("happy than dignified")) && quotesFor(true).length === 9 && !quotesFor(true).some((q) => CHEERFUL.includes(q.id)));

// This device, as the page would find it.
const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const order: number[] = [];
for (let i = 0; i < 330; i++) {
  const q = nextQuote(quotesFor(false));
  showing(q);
  order.push(q.id);
}
const rounds = Array.from({ length: 30 }, (_, i) => new Set(order.slice(i * 11, i * 11 + 11)).size);
is("okay and good show all eleven before one comes again", rounds.every((n) => n === 11), rounds);
is("and never the same one twice running, nor one for a subject only", order.every((q, i) => q !== order[i - 1] && GENERAL.includes(q)));

const mail = new Mail(false, () => [1]);
const words = (quote: number | null, subject: string | null, note?: string) => (quote ? { quote: QUOTES.find((q) => q.id === quote)!, subject } : { note: note ?? "", subject }) as Words;
const gift = (id: string, w: ReturnType<typeof words>) => ({ id, koi: { art: "asagi", color: "natural" }, words: w }) as unknown as Gift;
mail.gifts.push(gift("a", words(null, "tired", "for the tired")), gift("b", words(3, null)), gift("c", words(1, null)), gift("d", words(null, null, "for anyone")));
is("a letter for a subject is never brought, nor a quote just read, nor a cheerful one when heavy", mail.next(true)?.id === "d" && mail.next(false)?.id === "b", [mail.next(true)?.id, mail.next(false)?.id]);
is("and when nothing suits, none is", mail.next(true, [mail.gifts[3]]) === null);

const from = [gift("n1", words(null, "missing", "new")), gift("n2", words(null, "missing", "old")), gift("n3", words(16, "missing"))];
const own = [{ key: null, words: words(null, "missing", "mine"), from: "you left this one", gift: null }];
const keys = () => inOrder("missing", own, from, mail).map((o) => o.key ?? "own");
is("their own first, then people's, then quotes, each once", keys().join() === "own,n1,n2,q16,q5,q15,q17", keys());
for (const k of ["n1", "q16", "q5"]) mail.reading(k);
is("what was read waits behind what was not", keys().join() === "own,n2,q15,q17,n1,q16,q5", keys());
for (const k of ["n2", "q15", "q17"]) mail.reading(k);
is("once all were read they begin again", keys().join() === "own,n1,n2,q16,q5,q15,q17" && !mail.hasRead("n1"), keys());
is("one's own is not shown again as somebody else's", inOrder("missing", [{ ...own[0], words: words(16, "missing") }], from, mail).filter((o) => o.words.quote?.id === 16).length === 1);
const link = (...links: string[]) => links.filter((l) => linkIn(l)).length;
is("a link that is empty, a bracket or not a web address is left out", link("", " ", "[LINK]", "LINK", "linkedin.com/x", "http://linkedin.com/x", "https://[LINK]", "https://linkedin.com/[name]", "javascript:alert(1)", "mailto:x@example.com") === 0);
is("and a real one is there", link("https://www.linkedin.com/in/some-name", " https://www.linkedin.com/in/some-name/ ") === 2);
is("an email address is put together from two real halves, or not at all", addressIn({ name: "someone", at: "example.com" }) === "someone@example.com" && [["", "example.com"], ["someone", ""], ["[EMAIL]", "example.com"], ["a?subject=b", "example.com"], ["a@b", "example.com"]].every(([name, at]) => addressIn({ name, at }) === ""));
is("the ones in the file are either real or empty", !LINKEDIN.trim() === !linkIn(LINKEDIN) && !(EMAIL.name + EMAIL.at).trim() === !addressIn(EMAIL));
const today = Date.parse("2027-03-15T18:00:00Z");
is("how long ago", ["2027-03-16", "2027-03-15", "2027-03-14", "2027-03-12", "2027-03-08", "2027-02-20", "2027-02-10", "2026-10-01", "2026-03-01", "2024-01-01"].map((d) => ago(d, today)).join() === "today,today,yesterday,3 days ago,a week ago,3 weeks ago,a month ago,5 months ago,a year ago,3 years ago", ["2027-03-08", "2027-02-20", "2027-02-10", "2026-10-01"].map((d) => ago(d, today)));
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
