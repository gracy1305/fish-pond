# Make your own pond

From a copy of the code to your own live site, on free plans. You don't need to be a programmer. Set aside an afternoon.

## 1. What you need

- Free accounts on [GitHub](https://github.com), [Supabase](https://supabase.com) and [Vercel](https://vercel.com). Vercel's free plan is for personal, non-commercial sites.
- [Git](https://git-scm.com) and [Node.js](https://nodejs.org) (20.9 or newer) on your computer.

## 2. Copy it and run it

On GitHub, open this repository and click **Fork**. Then, in a terminal, with your own GitHub name in place of `YOUR-NAME`:

```bash
git clone https://github.com/YOUR-NAME/fish-pond.git
```

```bash
cd fish-pond
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. There is no database yet, so the pond uses its own koi and quotes. The small Day/Night button only shows while you work on it.

## 3. Make it yours

**Before you go live, replace my name, email and LinkedIn.** Then search the whole project for `gracy` to find what is left. Notes in the code can stay, and so must `about-gracy`, a label the code uses.

| To change | Open |
|---|---|
| The site's name and description | `app/layout.tsx` |
| The welcome, and the words on the water | `components/Pond.tsx` |
| The "about" page, and the names on questions and answers | `lib/pond/about.ts` and `lib/pond/asked.ts` |
| LinkedIn and email (leave one empty, `""`, to hide it) | `lib/socials.ts` |
| Quotes | `lib/pond/quotes.ts` |
| Subjects ("is tired", "misses someone") | `lib/pond/subjects.ts` |
| Colors people can choose, and the names of the koi | `lib/pond/kinds.ts` |
| Which koi swim, how large and how fast | `lib/pond/school.ts` |
| The colors of the water | `lib/pond/water.ts` |
| Pictures of koi, plants and paper | `public/pond/` |
| The icons and the picture shown when you share a link | `app/icon.png`, `app/apple-icon.png`, `app/opengraph-image.jpg` and its `.alt.txt` |

- **Quotes, subjects and colors:** change the words freely, but keep each number and `id`. The database knows them. To add or remove one, change the matching list in `supabase/setup.sql` too.
- **Pictures:** these are not covered by the license (see the end), so use your own. Keep each file's name and size. A koi is seen from above on a see-through background, straight, with its head to the right. Each has three files: the koi, a `-small` one and a soft `-shadow`.

Save your changes to GitHub:

```bash
git add -A
```

```bash
git commit -m "Make it mine"
```

```bash
git push
```

## 4. Make the database

1. In Supabase, click **New project**. Choose a name, a password (**Generate a password**) and the region nearest your visitors. Wait until it is ready.
2. Open **SQL Editor**. Paste in everything from `supabase/setup.sql` and click **Run**. You should see "Success. No rows returned". Running it again later is safe.
3. Find two things for the next step: the **Project URL** (click **Connect**), and a **secret key** (**Project Settings**, **API Keys**). It starts with `sb_secret_`. You don't need the publishable key.

**The secret key opens your whole database. Never put it in the code, on GitHub, or in a message.** If it ever gets out, make a new one in Supabase, put that in Vercel, redeploy, and delete the old one.

## 5. Put it online

1. In Vercel, click **Add New…**, **Project**, and import your `fish-pond`.
2. Under **Environment Variables**, add `SUPABASE_URL` (the Project URL) and `SUPABASE_SECRET_KEY` (the secret key).
3. Click **Deploy**. In a minute or two you get your address. After that, every push to `main` updates the site.

Try it: leave a koi with a few words. It should appear in Supabase, **Table Editor**, `koi`. If it doesn't, check both variables for spaces, then **Redeploy**.

## 6. Look after it

Strangers will write to each other on your site, so read everything before you show it. Look for names, private details, unkind words and advice that could hurt someone. The site turns away links, phone numbers and common slurs, but it can't catch everything.

- **Letters** wait in the table `koi` with the `state` `waiting`. Set it to `shown` to approve one, or `hidden` to keep it away. A letter someone reports disappears at once and becomes `reported`.
- **Questions** wait in the table `questions`. Write your `answer`, choose a `topic`, then set `shown` to `true`. Until then nobody else sees the question. Set it back to `false` to hide it again.
- **Pause new koi:** in the table `pond`, set `new_koi_welcome` to `false`.
- **Keep the link to [findahelpline.com](https://findahelpline.com).** Some people come on a very bad day, and it helps them find someone to talk to.

Supabase may pause a free project that nobody has used for about a week. The pond carries on with its own koi until you click **Resume project**.

## License

The code is under the [MIT License](../LICENSE): use it, change it and share it. The license covers the code only. It does not cover the art in `art/` and `public/pond/` (or the icons and pictures made from it), my name, or my words. The font, Instrument Serif, keeps [its own license](../public/fonts/instrument-serif-LICENSE.txt).
