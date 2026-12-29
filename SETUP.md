# Putting “someone will find it” online

About 30 minutes, no coding. Do the parts in order.

**Nothing is online yet.** The site becomes public at the end of Part 3, when you press **Deploy**.

There are two keys to copy. You paste them on Vercel's website and nowhere else: not in a chat, an email, a file or on GitHub.

Button names on these sites change now and then. If one looks a little different, pick the closest match.

---

## Part 1. Supabase: where the koi are kept

### Create the project

1. Open [supabase.com](https://supabase.com) and click **Start your project**.
2. Sign in with GitHub.
3. If it asks for an organization, type any name, choose the **Free** plan and click **Create organization**.
4. Click **New project**.
5. For the name, type `fish-pond`.
6. Next to the database password, click **Generate a password**. Save it in your password manager. The site never uses it, but you may want it one day.
7. For the region, choose the one nearest to most of your visitors.
8. If you see **Enable Data API**, leave it on.
9. Click **Create new project** and wait a minute or two until it is ready.

### Run the one file

1. On GitHub, open your `fish-pond` repository. In the box that says `main`, choose the branch `claude/koi-pond-plan`.
2. Open the folder `supabase`, then the file `setup.sql`.
3. Click the **copy** button at the top right of the file (two small squares).
4. Go back to Supabase. In the menu on the left, click **SQL Editor**.
5. Click in the large empty box and paste.
6. Click **Run**. If it warns you about the changes, click to run it anyway. It never deletes a koi, a letter or a question.
7. You should see **Success. No rows returned**. Supabase may also mention that some tables have “RLS enabled” but no policy. That is on purpose: it means nobody can reach them from outside.
8. In the menu on the left, click **Table Editor**. You should see four tables: `koi`, `pond`, `questions` and `today`.

**Did you already run an older `setup.sql`?** Copy the whole new file, paste it and press **Run** in the same way. It adds what is new (now: a topic for each question) and keeps every koi, letter, question, answer and setting, including the ones you have hidden or not read yet. It does not matter which version you ran before, and you can run it as often as you like. Do this before you put the new version of the site online.

### Find the two keys

Leave this page open. You will copy both in Part 3.

| What | Where in Supabase | What it looks like |
|---|---|---|
| **Project URL** | Click **Connect** at the top of the page | `https://something.supabase.co` |
| **Secret key** | **Project Settings** (the gear), then **API Keys**, under **Secret keys** | starts with `sb_secret_` |

- Do not use the **publishable** key. The site does not need it.
- If you only see older keys, use the one named `service_role`.
- The secret key can use your pond, so treat it like a password.

---

## Part 2. GitHub: bring everything together

Vercel puts the branch called `main` online. At the moment `main` holds only a short note, and the whole pond is on `claude/koi-pond-plan`.

1. On GitHub, open your `fish-pond` repository.
2. Click **Pull requests**, then **New pull request**.
3. Leave **base** as `main`. For **compare**, choose `claude/koi-pond-plan`.
4. Click **Create pull request**, and once more on the next page.
5. Click **Merge pull request**, then **Confirm merge**.
6. Go back to the repository's first page. With `main` chosen, you should see folders such as `app` and `lib`.

---

## Part 3. Vercel: where the site lives

**The last step here makes the site public.** You can stop before it for as long as you like.

1. Open [vercel.com](https://vercel.com) and click **Sign Up**. Choose the free **Hobby** plan and **Continue with GitHub**.
2. Click **Add New…**, then **Project**.
3. Find `fish-pond` in the list and click **Import**. If it is missing, click **Adjust GitHub App Permissions** and allow it.
4. Leave every setting as it is. It should say **Next.js**.
5. Open **Environment Variables** and add these two. The names must match exactly.

   | Key (type this) | Value (paste this) |
   |---|---|
   | `SUPABASE_URL` | the **Project URL** from Supabase |
   | `SUPABASE_SECRET_KEY` | the **secret key** from Supabase |

6. Check there is no space before or after either value.
7. When you are ready for people to see it, click **Deploy**. It takes a minute or two, then gives you the address.

---

## Part 4. Check that it works

1. Open your new address. Click **leave a koi**. Choose a koi, then a color, then **anyone at all**. Write a few words and click **send it**.
2. In Supabase, open **Table Editor**, then `koi`. Your koi is in the only row: which koi, which color, your words in `note`, and when. Its `state` is `waiting`, so nobody else can see it yet.
3. Double-click `waiting`, choose `shown` and save. You have just approved your first letter.
4. Open the site in a private window, or on another device, and answer **good**. A koi brings your letter, and under it you see **left by a stranger**.
5. Back in your own window, click **find my koi**. Your koi comes to the middle, with **yours** under it.
6. Was it only a test? In the table, tick the box at the start of its row and choose **Delete**, so the pond opens without it.

**If your koi is not in the table:**

1. In Vercel, open your project, then **Settings**, then **Environment Variables**. Check both names and paste both values again.
2. Open **Deployments**, click the **…** beside the newest one and choose **Redeploy**. New keys only work after this.

The site still works without the database. It quietly uses our own koi and quotes, so visitors never see an error.

---

## Looking after the pond

### Read and approve letters

Every letter someone writes waits here until you have read it. Letters with our own quotes go out straight away.

Set this up once:

1. In Supabase, open **Table Editor**, then `koi`.
2. Click **Filter**. Choose `state`, then `=` (equals), then type `waiting`. Apply it.
3. Click **Sort**. Choose `left_at` and turn **ascending** off. Apply it. Now you see only waiting letters, newest first.
4. Bookmark this page in your browser. Next time, the bookmark brings you straight here.

For each letter, read the `note` column. Double-click a long one to see all of it.

| You want to | Do this |
|---|---|
| **Approve** it | Double-click its `state` and choose `shown`. It can reach people from now on. |
| **Hide** it | Set `state` to `hidden`. Nobody sees it, and you can change your mind later. |
| **Delete** it | Tick the box at the start of its row, then **Delete**. This cannot be undone. |

The `subject` column says who it is for. **Empty means “anyone at all”:** those are the letters that heavy, okay and good can bring. A letter with a subject is only read under that subject, in **read letters**.

The writer sees their own letter in its subject right away, marked “you left this one”. Nobody else does until you approve it.

If the list is empty, nothing is waiting. The pond is fine without you: until you approve letters, people get our quotes.

**What to look for.** The site already turns away links, emails, phone numbers, social handles, common slurs and letters that sound like the writer may be hurting. It works best in English, and nothing automatic catches everything. You are the real check: look for names, private details, unkind words in any language, and advice that could hurt someone.

### Read and answer questions

When someone uses **ask me anything**, their question waits in the table `questions`. Only you can see it there. Nothing tells you about a new one, so look now and then.

1. In Supabase, open **Table Editor**, then `questions`. To see the newest first, click **Sort**, choose `asked_at` and turn **ascending** off.
2. Read the `question` column. Double-click a long one to see all of it.
3. **Answer it.** Double-click `answer`, write your words and save.
4. **Choose a topic.** Double-click `topic` and pick one: `life`, `work`, `advice`, `kind words` or `anything`. If you leave it empty, visitors see it under “anything”.
5. **Show it.** Set `shown` to `true`. Within a minute or two, everyone can read it in **about gracy**, under **ask me anything**.

The answer you showed last comes first. The topics at the top of that page appear by themselves: only the ones that have an answer are there. You never need to touch `answered_at`; it fills itself.

| You want to | Do this |
|---|---|
| **Keep it private** | Leave `shown` as `false`. Nobody else sees the question or your answer. |
| **Correct an answer** | Change the `answer` text. It keeps its place. |
| **Take an answer back** | Set `shown` to `false` again. It is gone for new visitors within about two minutes. |
| **Delete a question** | Tick the box at the start of its row, then **Delete**. This cannot be undone. |

A question only appears when it has an answer **and** `shown` is `true`. Until there is one, the page says “nothing here yet. be the first to ask.”

There is no name or email with a question, so you can't write back to one person. Before you show one, check that it holds no private details: everyone will read it exactly as it was written. You can change the `question` text first.

If a question sounds like someone may be hurting, the page has already shown them where to find help and did not send it. Some will still get through.

### Your linkedin and email

Both are in `lib/socials.ts`. To change one, open the file on GitHub, click the pencil, and change the words between the quotes. The linkedin address must start with `https://`. The email is in two parts, before and after the @. One that is empty is not shown. Click **Commit changes**, and Vercel updates the site by itself.

The email address is never written out in the page. The visitor's browser puts it together when **about gracy** opens, which keeps simple address collectors away. Any person who visits can still see it, and a determined collector could too.

### Which letter comes first

Under each subject, letters by people come before book quotes. Those read least often come first, and among equals the newest. Nobody sees one twice until they have seen them all. The number beside a subject counts only the letters you have approved, so in the beginning there is no number at all, and the quotes are there to read. It appears with the first letter you approve.

### Reported letters

Under a letter written by a stranger there is a small “report”. A reported letter disappears from the pond at once and gets the state `reported`. To see them, change the filter from `waiting` to `reported`. Set the state to `shown` to put a letter back, or `hidden` to keep it away. One internet connection can report 5 letters a day, so nobody can empty the pond.

A letter that is already on somebody's screen, or on its way to them, may still be seen there once.

### Other things

**Hide any koi.** The same way: set its `state` to `hidden`, and to `shown` to bring it back.

**Pause new koi.** Supabase, **Table Editor**, `pond`. In the only row, set `new_koi_welcome` to `false`. Visitors can still find koi. Anyone who leaves one sees the usual goodbye, and their browser keeps it to try again on their next visit. Set it to `true` to start again.

**If nobody visits for about a week,** Supabase may put a free project to sleep. The pond carries on with our own koi. To wake it, open the project in Supabase and click **Resume project** (or **Restore**). Your koi are kept. Do it within 90 days to be safe.

**If a key is ever seen by someone else,** make a new secret key in Supabase under **API Keys**, put it in Vercel, choose **Redeploy**, then delete the old key.

**To take the site offline,** open the project in Vercel, then **Settings**, scroll to the bottom and choose **Delete Project**. Your koi stay in Supabase, and your code stays on GitHub.

---

## What is stored

- **For each koi:** which koi, its color, who it is for (a subject, such as “is tired”, or nothing for “anyone at all”), one of our quotes or the letter someone wrote, when it was left, how many times it has been read, whether it is on its way to someone, and its state (waiting, shown, hidden or reported). **Nothing about who left it.**
- **For each question to you:** the question, when it was asked, your answer and its topic, when you first showed it, and whether it is shown. **Nothing about who asked.**
- **To keep to about 5 koi, 5 questions and 5 reports a day:** a scrambled code for the visitor's internet connection and three counts. The code changes every day, and yesterday's is deleted the next time anyone uses the pond. The address itself is never stored in the database.
- **On the visitor's own device:** two cookies with today's counts (koi and questions), the koi they left with its letter (so it can greet them again), which letters and quotes they have read, any koi still waiting to be sent, and whether they muted the sound.
- **Never:** names, accounts, answers to “How's today?”, location, or who reported what.
- **Never, not even for a moment:** what someone types in “let it go”. It is not saved or sent anywhere. The check for danger happens on their own device.

People can type anything into a letter or a question, so a private detail could be in one until you delete it. The page asks them not to.

Like any web host, Vercel handles visitors' internet addresses in order to send them the page, and may keep them briefly in its own logs.
