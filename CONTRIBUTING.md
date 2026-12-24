# Contributing

## Set up

You need Node 22 or newer.

```sh
npm install
npm run dev
```

This is enough for the playground, the editor and the packages, if you have a built `demo/public/engine.wasm`.

To change the engine, you also need Blood 0.0.19, and Clang and `wasm-ld` for the browser build. On a Mac, `brew install llvm lld` has both.

```sh
npm run build:engine
```

## Check your change

| Command | What it runs |
|---|---|
| `npm test` | everything that needs only Node, with the examples and the guide |
| `npm run test:engine` | the engine's own tests, and the example pages against the stored pictures |
| `npm run schema` | writes the JSON Schema files again after a change in `packages/schema` |

Add a small test when you change how something is calculated, placed or read.

## Put the site online

The site is a folder of plain files. Vercel cannot build the engine, so build on your machine and send the result:

```sh
npm run build:engine
npx vercel build --prod
npx vercel deploy --prebuilt --prod
```

The first time, `npx vercel login` and `npx vercel link` connect this folder to a Vercel project. Do not connect the Git repository there: a build on Vercel has no `engine.wasm`.

## Pull requests

- One subject line per commit: `feat(editor): Add selection`.
- Describe what a person sees differently. Add a picture when a page or the UI looks different.
- The rules in [AGENTS.md](AGENTS.md) are for people too.

## Publish to npm

The package `bloodmark` is the folder `npm/`. Raise the `version` in `npm/package.json`, then:

```sh
npm run build:engine
npm test
cd npm && npm publish
```

`npm publish` puts the engine and the code of `packages/core` into the package first. npm can hold a new version until you approve it with your second factor on npmjs.com, or with `npm stage approve`. `npm view bloodmark version` shows what is public.
