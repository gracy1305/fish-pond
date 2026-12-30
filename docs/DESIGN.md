# Design notes

## The idea

An interactive koi pond where strangers leave letters for each other. On a good day you leave a koi with a letter. On a bad day a koi finds you. It is meant to feel like standing beside real water: slow, a little different each time, and asking nothing.

## The look

The koi are seen from directly above, like photographs, with sheer fins and long tails. The water is clear turquoise by day and deep blue-green at night, following the visitor's clock. Sunlight falls as a thin moving web. The middle is kept the calmest and darkest part, because the question sits there. One typeface, Instrument Serif, carries every word. Pale gold always means "you can tap this".

## The main decisions

- **Flat pictures that bend.** Each koi is one picture on a flexible strip, with a wave running from head to tail. It keeps the look of a photograph without a heavy 3D model.
- **Words in the water.** The words are drawn into the pond so ripples can bend them, while the same words stay on the page as real text.
- **One question first.** "How's today?" is the clear center, with only a few quiet words around it. Everything else comes later.
- **A heavy day asks for nothing.** It brings a letter and a link to find help, and never asks for a koi in return.
- **Read before shown.** Written letters wait for a person to approve them. Automatic checks turn away links, contact details and slurs, but are never trusted alone.
- **Care before rules.** If someone seems to be hurting, their words are not sent, and the page points them to findahelpline.com.
- **It works without its database.** If that can't be reached, the pond's own koi and quotes fill in, so nobody meets an error.
- **Koi are watched by a script.** Good movement is hard to judge by eye, so a test swims them for hours of pond time.

## Accessibility

Everything can be reached by keyboard and by touch, with tap areas at least 44 pixels high. Screen readers get real text, headings and buttons. With reduced motion, the pond is still and changes are soft fades. Without WebGL, a still picture takes its place and every letter can still be read.

## Privacy

There are no accounts, names or trackers. Answers to "How's today?" stay on the page. What is written in "let it go" is never saved or sent. Only the site's own server can reach the database, through a small set of functions, and never the visitor's browser.

## What is stored

- **For each koi:** its kind and color, who it is for, its quote or letter, when it was left, how often it has been read, and whether it is waiting, shown, hidden or reported.
- **For each question:** the question, when it was asked, and its answer, topic and whether it is shown.
- **To keep to a daily limit:** a scrambled code for the visitor's connection, which changes every day, with three counts. Old codes are deleted the next time anyone uses the pond.
- **On the visitor's own device:** the koi they left, what they have already read, whether sound is off, and two small cookies with the day's counts.

Nothing says who left a koi or asked a question. Like any web host, Vercel may keep visitors' addresses in its own logs for a short time.

## Left out on purpose

Accounts, likes, comments, public counts of visitors, replies, scores, timers, notifications and drawing. Each would turn a quiet place into one to check, or to perform in.
