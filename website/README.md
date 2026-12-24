# Atomic Live Chat website

The Next.js site includes the landing page, features, comparison, Android setup, FAQ, and privacy policy. Run commands in `website/` with Node.js 22 or newer.

## Develop

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Development uses local defaults.

## Production

Copy [.env.example](.env.example) to `.env.production.local` or supply public build variables in your hosting environment.

- `NEXT_PUBLIC_SITE_URL` is the HTTPS origin used for canonical URLs and the sitemap.
- `NEXT_PUBLIC_CONTACT_EMAIL` is the public inbox for support and Android beta requests.
- `NEXT_PUBLIC_PLAY_URL` is optional. Set it to the published Google Play listing to enable store links and QR codes. Leave it empty during the invitation phase.

These values appear in public pages. Keep credentials out of them. Use the same site origin and email in the [mobile configuration](../README.md#website).

```sh
npm run lint
npm run build
npm test
```

Tests read the rendered HTML from the production build. For standalone Node hosting, package the public and static assets with the generated server.

```sh
cp -r public .next/standalone/
cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js
```

Verify `/privacy/`, `/download/`, and `/sitemap.xml` on the deployed domain. Rebuild after changing public settings.
