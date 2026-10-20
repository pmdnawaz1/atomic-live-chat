# Website

Marketing site and privacy policy for Personal Smart AI. Next.js (App Router,
static export), Tailwind CSS v4, shadcn/ui.

No cookies, analytics or third-party requests. Fonts are self-hosted at build
time, and the whole site is plain static files.

## Develop

```sh
npm install
npm run dev        # http://localhost:3000
```

## Build

```sh
cp .env.example .env.production.local   # then fill in your domain + email
npm run build                           # outputs ./out
```

The build fails if `NEXT_PUBLIC_SITE_URL` or `NEXT_PUBLIC_CONTACT_EMAIL` is
missing. Without them, canonical links and the sitemap would point at the wrong
place.

## Test

```sh
npm test        # copy regression + route/content assertions (node --test)
npm run lint    # eslint (Next.js config)
```

Both run in CI alongside the production build.

## Deploy (Cloudflare Pages, free)

1. Create a Pages project, connect the repo, set the root directory to `website`.
2. Build command `npm run build`, output directory `out`.
3. Add the three `NEXT_PUBLIC_*` variables in the project settings.
4. Add your domain under Custom domains.

`public/_headers` sets the content type of the social preview image (it has no
file extension) plus a few security headers. Cloudflare Pages and Netlify read
it. On GitHub Pages it's ignored, and some social sites may then skip the
preview image.

## After it's live

- Submit `https://your-domain.com/sitemap.xml` in Google Search Console and Bing
  Webmaster Tools.
- Check structured data with Google's Rich Results Test (FAQ + app).
- Put `https://your-domain.com/privacy/` in the Play Console listing, and in
  `app/src/config.ts` for the in-app link.

## Where things live

| What | File |
|---|---|
| Product name, URLs, description | `src/lib/site.ts` |
| FAQ (page + structured data) | `src/lib/faq.ts` |
| Home page | `src/app/page.tsx` (final CTA shows `WaitlistForm` until a Play URL exists) |
| Privacy policy | `src/app/privacy/page.tsx` (bump `privacyUpdated` in `site.ts` when it changes) |
| Blog | `src/app/blog/` (index + `[slug]`), metadata in `src/lib/posts.ts`, bodies in `src/lib/post-content.tsx` |
| Changelog | `src/app/changelog/page.tsx`, entries in `src/lib/changelog.ts` (newest first) |
| Waitlist form | `src/components/waitlist-form.tsx` (validated mailto-compose, no backend yet) |
| SEO routes | `src/app/{sitemap,robots,manifest}.ts`, `opengraph-image.tsx` |
| Tests | `tests/*.test.mjs` (`npm test`): copy regression + route/content assertions |

Keep the privacy policy in step with the app. If the app starts sending
anything new off the phone, the policy has to say so first.
