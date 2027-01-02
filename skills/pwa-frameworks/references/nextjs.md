# Next.js

The manifest is built in. The service worker is not.

## Manifest

Create `app/manifest.ts` that returns the manifest object. Next.js serves it at `/manifest.webmanifest` and links it on every page. Set the theme color in the `viewport` export of the root layout.

## Which worker

| Need | Use |
|---|---|
| Install, push, an offline page, visited pages | `public/sw.js` from the `pwa-service-worker` template |
| Precached routes and assets, larger offline apps | Serwist |

Start with the template. Change `HASHED` only if you use another asset folder: `/_next/static/` is already in it.

Register it from a client component in the root layout, with the file from `pwa-updates` inside `useEffect`.

Add the header in `next.config`:

```js
async headers() {
  return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Content-Type', value: 'text/javascript; charset=utf-8' }] }];
}
```

## Serwist

Turbopack is the default bundler since Next.js 16. Pick the package that matches the build:

- `@serwist/turbopack` for Turbopack
- `@serwist/next` for `next build --webpack`

Copy the setup from Serwist's current documentation. Option names changed between major versions. `next-pwa` hooks into webpack and is not maintained. When you find it, say so and offer the change. The new worker must then answer at the old worker's address.

## Common mistakes

- **Client navigations are not page navigations.** Next.js fetches React Server Component payloads for the same address with an `RSC` header. Never store them under the page's address, or the browser shows raw data after a reload. The template is safe because it stores only requests with `mode: 'navigate'`.
- **Middleware that redirects** also catches `/sw.js`, `/manifest.webmanifest` and `/icons/`. Exclude them in the matcher.
- **Pages with user data** need `Cache-Control: private, no-store`. The template then does not save them. Put their addresses into `PRIVATE` as well. A start page that reads cookies stays off the `PUBLIC` list.
- **Static export** works the same way. Put the worker in `public/`.

Guide: [Next.js PWA](https://www.pwa.live/learn/nextjs-pwa/)
