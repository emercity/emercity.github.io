<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo-on-navy.svg" />
  <img src="public/logo.svg" alt="Emercity Schools" width="380" />
</picture>

**Does every student's emergency plan still work today?**

Some students need a certain adult, route or piece of equipment to get out of school safely. When that adult is out sick or a stairwell closes, the plan on file is broken and still looks fine. Emercity Schools is our proposal to check every plan against the school day, every morning, and find who can step in.

This repo is the website, and the working demo inside it.

> The school and everyone in it are made up. No professional has reviewed the rules. Don't use this for a real emergency.

## What's here

| Folder | What it is |
|---|---|
| `src/rules/` | The rules. One function per rule ID, each with a plain reason. Anything unknown counts as a gap |
| `src/school/` | The made-up school: rooms, schedules, students, staff |
| `src/model/` | The 3D school and how people walk through it |
| `src/site/` | The page, and the story that the model acts out |
| `brand/` | A square version of the logo, for profile pictures |
| `tests/` | Checks on the rules, the drill, the story, the colors and the published numbers |
| `experiment/` | Our first try at reading plans with a small open model |

## The experiment

We gave a small open-weight model 20 made-up plans it hadn't been tuned on. It missed 6 of 70 needs, and a keyword search missed 44. Both made up 9.

The rules we set beforehand are in [`PROTOCOL.md`](experiment/PROTOCOL.md). The full results, with what the model got wrong and why not to read too much into it, are in [`RESULTS.md`](experiment/RESULTS.md).

## Run it

You need Node.js 24.

```bash
npm install
npm run dev
```

`npm test` runs the tests. `npm run build` writes the finished site to `dist/`.

## Who made this

Pranav Venkateswaran, Siddarth Sankar, Akshay Chapuri and Siva Annand, juniors at Thomas Jefferson High School for Science and Technology. We also made Emercity, a household emergency app that won the 2026 Congressional App Challenge in Virginia's 10th District.

## License

All rights reserved. The Overpass typeface in `public/fonts` is under the SIL Open Font License.
