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
- `lib/pond/`: the pond itself. `engine.ts` runs it, `water.ts` draws the water, `light.ts` draws the web of light and the ripples, `school.ts` lists the koi, `swim.ts` decides how they move, `koi.ts` draws them, `floating.ts` has the pads, lotuses and petals. `opening.ts` runs the opening question, `words.ts` draws it on the water, `shoal.ts` has the small koi the letters become, `post.ts` brings the letters, `sheet.ts` draws the paper, `letters.ts` chooses the next quote, `leave.ts` moves the koi and letter someone leaves, `leaving.ts` is the page's side of that, `kinds.ts` lists the ten koi to choose from, `way.ts` plans the curves, `page.ts` joins it to the page's real text and buttons
- Leaving a koi: `paint.ts` recolors markings, `subjects.ts` lists who a letter can be for, `care.ts` checks what is written (in the browser and again on the server), `own.ts` is the visitor's own koi
- The paper in the corner: `corner.ts` and `paper.ts`
- Little things to do: `things.ts` lists them, `afloat.ts` floats a few in the pond, and `play/` holds one file each. They are only downloaded when someone opens one. `play/stage.ts` says what the pond lends them, `play/sound.ts` makes every sound
- The shared pond: `supabase/setup.sql` is the whole database, `app/api/` and `lib/server/` are the only code that can reach it, `lib/pond/mail.ts` fetches and sends koi, `turns.ts` lets them take turns, `keep.ts` keeps koi and petals clear of words
- `npm run test:care`: checks which letters are turned away, and which are not
- `npm run test:pond`: tests the shared pond against a pretend database, including that a waiting letter reaches nobody and that an older database updates safely (needs PostgreSQL and [PostgREST](https://postgrest.org), and `npx next build` first)
- `lib/pond/quotes.ts`: the quotes. Each has a number that koi already in the pond refer to, so never change or reuse one. A new quote also needs its number allowed in `supabase/setup.sql`
- `npm run test:swim`: watches the koi for hours of pond time and reports any that leave, bunch up, get stuck or circle (add `links` for a pond with words along the bottom)
- `public/fonts/`: Instrument Serif, under the SIL Open Font License
- `art/`: full-size art, never served
- `public/pond/`: small web versions, made with `python3 scripts/make-web-art.py`
- `npm run preview`: packs the pond into `preview/dist` for a private preview link
