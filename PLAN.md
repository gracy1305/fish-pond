# someone will find it: plan

A calm, full-screen koi pond on the web, and a kind little community space.
On a good day you leave a fish. On a bad day a fish finds you.

**Status, 23 December 2026:** the pond, the opening question, letters, leaving a koi and the shared pond are built and approved. New, and waiting for approval: colors, subjects and written letters, the visitor's own koi, reading letters by subject, six little things to do, and approving and reporting letters. The first screen was rearranged the same day. **29 December 2026**, waiting for approval: the welcome, a smaller first screen, quieter endings, lily pads that can be moved, softer golden words, about gracy with linkedin and email, and a place to read answered questions by topic. Nothing is online yet; [SETUP.md](SETUP.md) says how. Not tried yet: real phones, a real Supabase project and real screen readers.

**The master prompt of 23 December replaces parts of this plan.** Where the two differ, this list is right:

- **Name:** the site is called "someone will find it".
- **Leaving a koi:** choose a koi (arrows, or a row of ten small ones), one of six muted colors or natural, who it is for ("anyone at all", or one of eight subjects), and write a letter of up to 200 characters or use one of our quotes.
- **Written letters** wait until they are approved. Links, emails, phone numbers, handles and slurs are turned away kindly. If the writer may be hurting, the page shows findahelpline.com and does not send it.
- **The welcome:** empty water, then "hi, i'm gracy". The koi and pads come in, the Kohaku passes the words and they dissolve into its wake, and "How's today?" surfaces. About 7 seconds, 2 for someone who has been before; a tap skips it; simple fades with reduced motion.
- **The first screen:** "How's today?" with heavy, okay and good, and four golden words: leave a koi, read letters, little things to do, about gracy. "find my koi" joins them if they left one. Gold always means "you can tap this". It is pale and quiet, with a little dust only when touched.
- **After an answer** all of those dissolve. Heavy keeps "another one", "if it's more than a bad day" and "back to the pond"; okay and good keep "another one", "leave a koi for someone" and "back to the pond". The question only comes back when they ask for it.
- **Lily pads and lotuses** can be dragged. They stay where they are left for the visit, and drift off anything written.
- **About gracy:** a small sheet with a few words, "ask me anything", and "linkedin", "email me" and "copy address" from `lib/socials.ts`. The address is put together in the browser when the sheet opens.
- **Ask me anything:** answered questions as paper notes over the water, newest answers first, more while scrolling, with a row of the topics that have answers (life, work, advice, kind words, anything; gracy chooses). "ask me something" opens a blank sheet (300 characters, no name). Only questions with an answer that gracy has marked as shown appear. No likes, counts or comments.
- **Read letters** opens a lined sheet with letters by subject and the number of approved ones. A subject opens straight away: the visitor's own letter first, then other people's (least read, then newest), then the book quotes. Nothing comes again until all have been read.
- **Heavy, okay and good** only bring letters for "anyone at all" and eleven general quotes, and never show a subject. Heavy skips the two cheerful ones.
- **Their own koi** swims freely with the others. "yours" shows for about 4 seconds after "find my koi", and tapping it then opens its letter.
- **Little things to do:** let it go, feed the koi, breathe, rain, lanterns, untangle the lilies. Tapping "little things to do" dissolves the first screen and all six float out as golden words, with "back to the pond". No scores, no timers, no winning. Sound is made in code and only starts when one is opened.
- **Art:** six more images (12 credits): the lined sheet, the folded paper, the paper boat, the food bowl, the skipping stone and the lantern. The folded paper and the stone are no longer used.

## 1. What the visitor sees

The page opens on the pond, koi already swimming, with one question: **"How's today?"**

| Answer | What happens |
|---|---|
| **Heavy** | The water dims a little and slows. One koi swims up with a lotus bud, it opens, and a letter unfolds. Nothing is asked of the visitor. About 10 seconds from choosing to readable. Later, two quiet links: "another one" and "if it's more than a bad day" (findahelpline.com). |
| **Okay** | The pond carries on. A few koi have a small bud beside them. Tap one to open its letter, tap anywhere to close it. After reading: "another one" and "leave a koi for someone". |
| **Good** | The light warms and a few petals drift in. The Kohaku brings a half-open lotus with a letter. About 8 seconds from choosing to readable. After reading: "another one" and "leave a koi for someone". |

**Leave a koi for someone.** Only on okay and good days, never on a heavy one, so nothing is asked of them.

1. **Choose a koi.** The letter folds away and the middle clears. One koi swims in place, large, with its name below. Swipe, arrow keys or two quiet arrows bring the next of the ten. "this one".
2. **Choose a letter.** A sheet floats up beside the koi. Swipe or arrows change the quote. "send this one".
3. **Let it go.** The letter folds, a petal seals it, a lotus closes around it, and the koi carries the bud once round and away under the lily pads. "someone will find it."

"never mind" is always there. No typing, names, numbers or accounts. The koi stays in the pond for the rest of the visit; the latest two stay if someone leaves more. This browser keeps which koi and which quote, nothing else, and sends it nowhere yet.

**Not in version one:** drawing, free typing, accounts, comments, likes, visitor counts.

**Words:** the letters hold 25 short quotes, eleven of them for any mood and all of them sorted by subject, in `lib/pond/quotes.ts`. They are used word for word with their credits, and none repeats until all have been shown. This browser remembers which ones it has shown, never an answer. The Emerson line is confirmed: a letter to his daughter Ellen, April 8, 1854.

## 2. Look

- Photo-real koi seen from directly above, with sheer fins.
- Clear water. Turquoise-teal like a sunlit pool by day, deep blue-green at night. Only the plants are truly green.
- Sunlight falls from the top left as a thin web, pale by day and soft gold at night.
- The eye meets the water first, then the koi, and the stones last. The middle is the calmest and darkest part, because the question goes there.
- The hero is a white and orange Kohaku, for the balance of bright and calm.
- Quiet, premium, spacious: a lot of open water and very little text.
- No sparkles, glow, script fonts or clutter.
- The mood images are for feeling only. They are never copied, uploaded to Higgsfield, added to this repository or shown on the site.

## 3. Art and exact cost

Higgsfield, **Nano Banana Pro** (`nano_banana_pro`), 2k, PNG, one result per image. It replaces `gpt_image_2_6`, which the Higgsfield free trial does not cover.
Prices are live Higgsfield quotes from 22 December 2026. Both shapes used here (1:1 and 16:9) cost the same. I will quote again just before generating.

| # | Image | Shape | Final file | Credits |
|---|---|---|---|---|
| 1 | Koi: Kohaku (hero), warm ivory white with 3 large, irregular, soft-edged orange patches, the first on the head | 16:9 | cutout | 2 |
| 2 | Koi: Showa, black with white and the Kohaku's warm orange-red | 16:9 | cutout | 2 |
| 3 | Koi: Sanke, white with the Kohaku's warm orange-red and small black marks | 16:9 | cutout | 2 |
| 4 | Koi: Bekko, white with black marks | 16:9 | cutout | 2 |
| 5 | Koi: Ogon, soft, muted gold | 16:9 | cutout | 2 |
| 6 | Koi: Asagi, blue-grey net pattern with edges in the Kohaku's warm orange-red | 16:9 | cutout | 2 |
| 7 | Lily pad A, large | 1:1 | cutout | 2 |
| 8 | Lily pad B, medium | 1:1 | cutout | 2 |
| 9 | Lily pad C, small | 1:1 | cutout | 2 |
| 10 | Lotus A, open | 1:1 | cutout | 2 |
| 11 | Lotus B, half open | 1:1 | cutout | 2 |
| 12 | Petal A | 1:1 | cutout | 2 |
| 13 | Petal B | 1:1 | cutout | 2 |
| 14 | Petal C | 1:1 | cutout | 2 |
| 15 | Petal D | 1:1 | cutout | 2 |
| 16 | Pebble floor | 16:9 | **full picture** | 2 |
| | **Total, 16 images** | | | **32** |

The balance started at 160 credits. The first Kohaku (2) was not kept. The approved Kohaku (2) and the other five koi (10) brought the balance to 146. Redoing the Showa and Ogon (4) brought it to 142. The ten pond pieces (20) brought it to 122. Redoing the half-open lotus (2) brought it to 120. Eight more plants (16), five lily pads and three lotuses, leave **104**. The letters needed three more (6): a tall sheet, a wide sheet and a small folded letter, which leaves **98**. The spiky pink lotus (`lotus-rosette`) is kept in `art/` but not used on the site. Four more koi (8), Tancho, Platinum, Hi Utsuri and Shusui, leave **90**.

- **Redos cost 2 credits each**, and I ask before every one.
- **The pebble floor needs no cutout.** It fills the whole screen.

**Our cutout method.** Nano Banana Pro cannot make a transparent background, so:

1. Generate on one plain, flat colour, with no shadow, ripples or texture. The Kohaku uses deep teal.
2. Work out how see-through each fin pixel is from how much of the flat colour shows through it, instead of tracing an outline.
3. Keep the body solid, and remove leftover background colour from its edges.
4. Check every cutout on night teal and on day jade, with a soft shadow on jade, before it is approved.

**Choose the flat colour per image.** All six koi use the same deep teal, with each body outline traced by hand so dark and blue-grey skin stays solid. Green is too close to teal, so the lily pads use flat purple. The lotuses and petals use the same teal as the koi.

**One shared colour:** Showa, Sanke and Asagi use the same warm orange-red as the approved Kohaku, never a separate red.

**Every koi must look like** a real photograph: natural and matte, with long, flowing, sheer butterfly fins and an even, two-lobed tail. Not glossy, not over-sharp, no glow.

**Every koi image must have:** a view from directly above, a straight body with the head pointing right, fins open, the whole fish in frame, even soft light, and no water, shadow or text in the generated image. The code adds the bend, shadow and water, so a fish that is already curved will not swim properly.

One set of art covers night and day. The water shader changes the colour.

## 4. How it is built

- **Next.js** with TypeScript. The question, notes and buttons are ordinary page text, so they load first and work with screen readers.
- **Three.js** for the WebGL pond, loaded after the first text appears.
- **Koi:** each image sits on a flexible strip, and a wave runs from head to tail. They gather gently toward the cursor and scatter when tapped. The ten images fill the pond at different sizes and speeds. Markings are never altered; a picture used twice is only mirrored.
- **On touch screens** there is no cursor, so koi gather toward a resting finger.
- **Letters:** the sheet is drawn on the water, so ripples bend it, but its words are ordinary page text for screen readers. Escape or a tap closes it.
- **Reduced motion:** a still pond with soft fades. No scattering, ripples or drifting camera. Every note can still be reached.
- **Without a mouse:** every koi and note can be reached by keyboard. If WebGL is unavailable, a still pond appears and everything still works.
- **Speed targets, mid-range phone:** question visible within 2.5 seconds, steady 30 frames per second or better, under 1.5 MB on first load. Slower phones get simpler ripples first, never fewer koi.
- **Privacy:** answers to "How's today?" are never stored or tracked.

## 5. Build steps

Each step is one small commit. I stop at every **CHECK** for your OK.

**A. Art**
1. Generate the Kohaku only (2 credits). Confirm it downloads into the project.
   **CHECK: is this the right fish?** Approved 22 December 2026.
2. Generate the other five koi to match it (10 credits). **CHECK**
3. Generate the lily pads, lotuses, petals and floor (20 credits). **CHECK**
4. Make small web versions. Keep the originals in the repository, out of the site's download.

**B. The pond**

5. Set up an empty Next.js site that runs and builds.
6. Water: pebble floor, gentle movement, and night and day colours.
7. One Kohaku that bends as it swims. **CHECK, with movement to watch: does it feel alive and calm?**
8. All ten kinds of koi (six at first), with gathering and scattering. Now 7 on phones, 10 on laptops and 12 on large monitors, about 20% smaller, with a few young ones. Only one Showa and one Ogon at a time. **CHECK, with movement to watch** Approved 22 December 2026.
9. Lily pads, lotuses, petals and soft shadows. By day, tone the lotuses down so the koi stay the brightest thing in the pond.
10. Test on phone sizes, then tune speed, reduced motion and the no-WebGL version. **CHECK, with movement to watch**

"Movement to watch" means a short screen recording or a private preview link, never only still pictures.

**C. The three answers**

11. The opening question, in Instrument Serif. "How's" is ivory; "today?" is italic in the colours of the Kohaku; the apostrophe is a lotus petal. **Approved 22 December 2026**
    - The Kohaku is already near the middle. The words surface as it swims past, and its orange washes into "today?". Readable by 4 seconds, choices by 5, sooner for returning visitors. The browser remembers only that they have been here.
    - Koi swim around the words. A tap hurries the arrival.
    - When someone answers, the ripple turns ten letters into ten small versions of our real koi: three Kohaku, two Sanke, two Tancho, a Showa, a Bekko and an Ogon. They scatter all round, each its own way, under the lily pads or into deep water. The petal floats away.
    - If nobody answers for about 20 seconds, the question sinks, with no koi. The small question at the bottom brings it back. After an answer it returns about a minute after the last letter is put away.
12. Okay: a few koi with a bud beside them, each with a letter. **Approved 23 December 2026**
13. Heavy: dim, slow, one koi arrives with a letter and stays, plus the support link. **Approved 23 December 2026**
14. Good: warm light, the Kohaku brings a letter. **Approved 23 December 2026.** Then: leave a koi for someone, **approved 23 December 2026**
15. Check keyboard, screen reader and contrast. **CHECK**

**D. Sharing, last**

16. Shared database (Supabase, free plan). It stores only which koi, which note and when. No names and no typed text. **Built and tested with a pretend database, waiting for approval**
17. Released koi reach other visitors, with a limit of 5 a day for each visitor (and 20 for each internet connection, so homes and schools can share one). **Built, waiting for approval**
    - In every mood, the koi that arrives is one a person left, with the quote they chose and "left by a stranger" under it. Those found least go first. Nobody gets their own.
    - The pond can hold unlimited released koi, but only the numbers in step 8 show at once.
    - They take turns: every minute or so, one slips away under the lily pads and another swims out.
    - A visitor's own koi always appears right away when they release it.
18. When too few koi have been left, or the database cannot be reached, our own koi and quotes fill in. Check that a heavy day always finds a note, even when nobody has released a koi yet. **Built, waiting for approval**
19. Put it online, following [SETUP.md](SETUP.md). **CHECK before it goes public**

The site is not online yet.

## 6. Decisions for you

None of these block step 1. My suggestion is used unless you say otherwise.

| Question | My suggestion | Needed by |
|---|---|---|
| What sets night or day? | Decided: the visitor's local time, day from 7:00 to 19:00. Heavy then dims it and good warms it. | Done |
| Which support resources, and for which countries? | Decided: findahelpline.com, an international directory. | Done |
| How many notes? | Decided: 25 quotes, 11 of them for heavy, okay and good. | Done |
| Which database and host? | Decided: Supabase and Vercel, both on their free plans. | Done |
