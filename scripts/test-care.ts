import { hurting, lengthOfNote, plainText, troubleIn, type Trouble } from "../lib/pond/care";
import { QUOTES } from "../lib/pond/quotes";
import { SUBJECTS } from "../lib/pond/subjects";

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
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
