import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { secretKey } from "./database";

/** How many koi one browser may leave in a day. */
export const EACH = 5;
/** And one connection, because a family, a school or a phone network can share one. */
export const TOGETHER = 20;
/** The same for questions to gracy, counted on their own. */
export const ASKED = "fish-pond-asked";
/** How many letters one connection may report in a day, so nobody can empty the pond. */
export const REPORTS = 5;

const COOKIE = "fish-pond-today";
const today = () => new Date().toISOString().slice(0, 10);
const scramble = (text: string) => createHmac("sha256", `fish-pond ${secretKey()}`).update(text).digest("base64url");

/** So that one kind of note cannot stand in for the other. */
const markOf = (name: string, text: string) => scramble(name === COOKIE ? text : `${name} ${text}`);

/** A connection's code for today only. The address itself is never kept, and tomorrow the code is another one. */
export function codeFor(request: Request) {
  const from = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "nowhere";
  // One home has many addresses of the longer kind; the first half is the home.
  const home = from.includes(":") && !from.includes(".") ? from.split(":").slice(0, 4).join(":") : from;
  return scramble(`${today()} ${home}`);
}

/** How many koi this browser has left today, or questions it has asked, from its own signed note. */
export function leftToday(request: Request, name = COOKIE) {
  const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1] ?? "";
  const [day, count, mark = ""] = cookie.split(".");
  if (day !== today() || !/^\d{1,2}$/.test(count ?? "")) return 0;
  const [given, right] = [Buffer.from(mark), Buffer.from(markOf(name, `${day}.${count}`))];
  return given.length === right.length && timingSafeEqual(given, right) ? Number(count) : 0;
}

/** That note, for the browser to keep until tomorrow: the date, a number and a signature, nothing else. */
export function noteFor(request: Request, count: number, name = COOKIE) {
  const text = `${today()}.${count}`;
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  return `${name}=${text}.${markOf(name, text)}; Path=/api; Max-Age=86400; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}
