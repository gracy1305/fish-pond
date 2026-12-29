# someone will find it

A kind little community space. On a good day you leave a fish. On a bad day a fish finds you.

The plan and current status are in [PLAN.md](PLAN.md). To put it online, follow [SETUP.md](SETUP.md).

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000. Without a database it uses its own koi and quotes.

## Where things are

- `app/`, `components/`: the Next.js page
- `lib/pond/`: the pond itself. `engine.ts` runs it, `water.ts` draws the water, `light.ts` draws the web of light and the ripples, `school.ts` lists the koi, `swim.ts` decides how they move, `koi.ts` draws them, `floating.ts` has the pads, lotuses and petals. `opening.ts` runs the opening question, `words.ts` draws it on the water, `shoal.ts` has the small koi the letters become, `post.ts` brings the letters, `sheet.ts` draws the paper, `letters.ts` chooses the next quote, `leave.ts` moves the koi and letter someone leaves, `leaving.ts` is the page's side of that, `kinds.ts` lists the ten koi to choose from, `way.ts` plans the curves, `welcome.ts` is the first few seconds, `pads.ts` lets people move the pads and lotuses, `page.ts` joins it to the page's real text and buttons
- Leaving a koi: `paint.ts` recolors markings, `subjects.ts` lists who a letter can be for, `care.ts` checks what is written (in the browser and again on the server), `own.ts` is the visitor's own koi
- About gracy: `about.ts` is the small sheet, with the page to ask on, `asked.ts` shows the answered questions, `topics.ts` lists their topics, `caring.ts` is the care message it shares with letters, and `lib/socials.ts` holds the linkedin link and the email address in two parts (an empty one is not shown)
- Read letters: `paper.ts` is the lined sheet, `reader.ts` shows one subject's letters and decides their order, `report.ts` is the small "report"
- Little things to do: `things.ts` lists them, `golden.ts` finds each golden word its own water, `gold.ts` draws all golden words and their dust on the water, and `play/` holds one file each. They are only downloaded when someone opens one. `play/stage.ts` says what the pond lends them, `play/sound.ts` makes every sound
- The shared pond: `supabase/setup.sql` is the whole database, `app/api/` and `lib/server/` are the only code that can reach it, `lib/pond/mail.ts` fetches and sends koi, `turns.ts` lets them take turns, `keep.ts` keeps koi and petals clear of words
- `npm run test:care`: checks which letters are turned away, which quotes suit a heavy day, and that nothing repeats too early
- `npm run test:pond`: tests the shared pond against a pretend database, including that a waiting letter reaches nobody, that an unanswered question reaches nobody, that heavy, okay and good never bring a letter for a subject, and that an older database updates safely (needs PostgreSQL and [PostgREST](https://postgrest.org), and `npx next build` first)
- `lib/pond/quotes.ts`: the quotes. Each has a number that koi already in the pond refer to, so never change or reuse one. A new quote also needs its number allowed in `supabase/setup.sql`
- `npm run test:swim`: watches the koi for hours of pond time and reports any that leave, bunch up, get stuck or circle (add `words` for the first screen with everything written on it, or `things` for the little things to do, measured in `scripts/first-screen.json`)
- `public/fonts/`: Instrument Serif, under the SIL Open Font License
- `art/`: full-size art, never served
- `public/pond/`: small web versions, made with `python3 scripts/make-web-art.py`
- `npm run preview`: packs the pond into `preview/dist` for a private preview link
