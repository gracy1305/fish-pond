# Putting Fish Pond online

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
6. Click **Run**. If it warns you about the changes, click to run it anyway. The file only creates things; it never deletes a koi.
7. You should see **Success. No rows returned**.
8. In the menu on the left, click **Table Editor**. You should see three tables: `koi`, `pond` and `today`.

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

1. Open your new address. Answer **good**, wait for the letter, then click **leave a koi for someone** and send one.
2. In Supabase, open **Table Editor**, then `koi`. Your koi is there: which koi, which quote and when.
3. Open the site in a private window, or on another device, and answer **good**. The letter should say **left by a stranger**.

**If your koi is not in the table:**

1. In Vercel, open your project, then **Settings**, then **Environment Variables**. Check both names and paste both values again.
2. Open **Deployments**, click the **…** beside the newest one and choose **Redeploy**. New keys only work after this.

The site still works without the database. It quietly uses our own koi and quotes, so visitors never see an error.

---

## Looking after the pond

**Hide a koi.** Supabase, **Table Editor**, `koi`. Find its row and set `hidden` to `true`. It is not given to anyone else. To bring it back, set `hidden` to `false`.

**Pause new koi.** Supabase, **Table Editor**, `pond`. In the only row, set `new_koi_welcome` to `false`. Visitors can still find koi. Anyone who leaves one sees the usual goodbye, and their browser keeps it to try again on their next visit. Set it to `true` to start again.

**If nobody visits for about a week,** Supabase may put a free project to sleep. The pond carries on with our own koi. To wake it, open the project in Supabase and click **Resume project** (or **Restore**). Your koi are kept. Do it within 90 days to be safe.

**If a key is ever seen by someone else,** make a new secret key in Supabase under **API Keys**, put it in Vercel, choose **Redeploy**, then delete the old key.

**To take the site offline,** open the project in Vercel, then **Settings**, scroll to the bottom and choose **Delete Project**. Your koi stay in Supabase, and your code stays on GitHub.

---

## What is stored

- **For each koi:** which koi, which quote, when it was left, how many times it has been found, whether it is on its way to someone, and whether you have hidden it.
- **To keep to about 5 koi a day:** a scrambled code for the visitor's internet connection and a count. The code changes every day, and yesterday's is deleted the next time anyone uses the pond. The address itself is never stored in the database.
- **On the visitor's own device:** a cookie with today's count, and a short list of the koi they left and found, so they are never given their own.
- **Never:** names, typed text, answers to "How's today?" or location.

Like any web host, Vercel handles visitors' internet addresses in order to send them the page, and may keep them briefly in its own logs.
