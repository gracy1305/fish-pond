# Fish Pond

A calm koi pond. On a good day you leave a fish. On a bad day a fish finds you.

The plan and current status are in [PLAN.md](PLAN.md).

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000.

## Where things are

- `app/`, `components/`: the Next.js page
- `lib/pond/`: the pond itself (`engine.ts` runs it, `water.ts` draws the water, `koi.ts` swims and bends the fish)
- `art/`: full-size art, never served
- `public/pond/`: small web versions, made with `python3 scripts/make-web-art.py`
- `npm run preview`: packs the pond into `preview/dist` for a private preview link
