# gracy's koi pond

![The pond](docs/pond.jpg)

An interactive koi pond where strangers leave letters for each other. Tell it how your day is going, and a koi brings you one.

**[Live site](https://gracys-koi-pond.vercel.app)** · [Design notes](docs/DESIGN.md) · [Code map](docs/CODE_MAP.md) · [Make your own](docs/MAKE_YOUR_OWN.md)

## Why I built this

I had goldfish back home. A few days before I started this, I visited a koi pond and felt completely relaxed. I wanted to see if a browser could feel like that.

That turned into two problems:

- **Movement:** how do you make flat pictures feel like living fish?
- **Trust:** how do you let strangers write to each other, anonymously, and keep it kind?

## What it does

- Answer "How's today?" with heavy, okay or good, and a koi brings you a letter
- Leave a koi with your own letter or a line from an old book
- Read letters by subject, or ask me a question
- Feed the koi, float a lantern, untangle the lilies and a few other small things

## Architecture

```mermaid
flowchart TD
    A["<b>Browser</b><br/>Three.js pond, with real text and buttons on top"]
    B["<b>Next.js API routes</b><br/>Content checks and daily limits"]
    C["<b>Supabase (Postgres)</b><br/>Letters and questions, kept private at first"]
    D["<b>Read and approved by hand</b>"]
    E["<b>Shown to visitors</b>"]
    A --> B --> C --> D --> E
```

The browser never talks to the database directly. If the database can't be reached, the pond falls back to its own koi and quotes.

## Key decisions

| Problem | What I chose |
|---|---|
| Koi should look real and still load fast | One picture per koi on a bending strip, with a wave from head to tail, instead of 3D models |
| Words should feel part of the water | Drawn in the scene so ripples bend them, with real text kept for screen readers and keyboards |
| Anonymous letters can be unkind | Automatic checks first, then nothing a visitor writes is shown until I approve it |
| Someone may be having a very bad day | A heavy day asks nothing of them, and always offers a link to findahelpline.com |
| Visitors shouldn't have to trust me with their data | No accounts or names, and what's typed in "let it go" never leaves the device |

## Testing

- **Movement:** a script runs the pond for hours of simulated time and reports koi that bunch up, get stuck or swim in circles.
- **Privacy:** database tests check that unapproved letters and unanswered questions never reach a visitor.
- **Content:** tests cover which letters are turned away and which quotes suit a heavy day.

## Tech stack

Next.js, TypeScript, Three.js, WebGL shaders, Supabase (Postgres) and Vercel.

The idea and design are mine, and I built it with Claude Code. The koi and plants were made with Nano Banana Pro on Higgsfield, then cut out and animated in code.

## Run it locally

```bash
git clone https://github.com/gracy1305/fish-pond.git
cd fish-pond
npm install
npm run dev
```

Open http://localhost:3000. It works without a database.

---

Made by Gracy Patel. The code is under the [MIT License](LICENSE), but the art isn't included.
