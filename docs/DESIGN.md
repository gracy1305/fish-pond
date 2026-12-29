# Design notes

## The idea

A quiet pond where strangers left kind words for each other. On a good day you left a koi with a letter. On a bad day a koi found you. It was meant to feel like standing beside real water: slow, a little different each time, and asking nothing.

## The look

The koi were seen from directly above, like photographs, with sheer fins and long tails. The water was clear turquoise by day and deep blue-green at night, following the visitor's clock. Sunlight fell as a thin moving web. The middle was kept the calmest and darkest part, because the question sat there. One typeface, Instrument Serif, carried every word. Pale gold always meant "you can tap this".

## The main decisions

- **Flat pictures that bend.** Each koi was one picture on a flexible strip, with a wave running from head to tail. It kept the look of a photograph without a heavy 3D model.
- **Words in the water.** The words were drawn into the pond so ripples could bend them, while the same words stayed on the page as real text.
- **One question first.** "How's today?" was the clear center, with only a few quiet words around it. Everything else came later.
- **A heavy day asked for nothing.** It brought a letter and a link to find help, and never asked for a koi in return.
- **Read before shown.** Written letters waited for a person to approve them. Automatic checks turned away links, contact details and slurs, but were never trusted alone.
- **Care before rules.** If someone seemed to be hurting, their words were not sent, and the page pointed them to findahelpline.com.
- **It worked without its database.** If that could not be reached, the pond's own koi and quotes filled in, so nobody met an error.
- **Koi were watched by a script.** Good movement was hard to judge by eye, so a test swam them for hours of pond time.

## Accessibility

Everything could be reached by keyboard and by touch, with tap areas at least 44 pixels high. Screen readers got real text, headings and buttons. With reduced motion, the pond was still and changes were soft fades. Without WebGL, a still picture took its place and every letter could still be read.

## Privacy

There were no accounts, names or trackers. Answers to "How's today?" stayed on the page. What was written in "let it go" was never saved or sent. Only the site's own server could reach the database, through a small set of functions, and never the visitor's browser.

## What was stored

- **For each koi:** its kind and color, who it was for, its quote or letter, when it was left, how often it was read, and whether it was waiting, shown, hidden or reported.
- **For each question:** the question, when it was asked, and its answer, topic and whether it was shown.
- **To keep to a daily limit:** a scrambled code for the visitor's connection, which changed every day, with three counts. Old codes were deleted the next time anyone used the pond.
- **On the visitor's own device:** the koi they left, what they had already read, whether sound was off, and two small cookies with the day's counts.

Nothing said who left a koi or asked a question. Like any web host, Vercel could keep visitors' addresses in its own logs for a short time.

## Left out on purpose

Accounts, likes, comments, public counts of visitors, replies, scores, timers, notifications and drawing. Each would have turned a quiet place into one to check, or to perform in.
