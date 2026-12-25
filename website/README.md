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
- `NEXT_PUBLIC_CONTACT_EMAIL` is the public inbox for support.
- `NEXT_PUBLIC_PLAY_URL` is optional. Set it to a published listing for an additional store link. The main button and QR code always target the signed APK.

These values appear in public pages. Keep credentials out of them. Use the same site origin and email in the [mobile configuration](../README.md#website).

```sh
npm run fetch-apk
npm run lint
npm run build
npm test
```

The fetch step uses the authenticated GitHub CLI to download the APK specified in [release.json](src/lib/release.json). In CI, pass a read-only `GH_TOKEN` to that step alone. The script verifies the SHA-256 digest and writes the APK to the ignored `public/downloads/` directory. The site checks the digest again at build time. Package that directory with your deployment to offer the APK without GitHub sign-in. The host must accept a 115 MB static file. Without the file, buttons link to GitHub and indicate that repository access is required.

For a new release, update the version, file name, decimal MB size, and SHA-256 in the manifest after publishing the asset. Start with a clean downloads directory so old versions are not deployed.

Tests read the rendered HTML from the production build. For standalone Node hosting, package the public and static assets with the generated server.

```sh
cp -r public .next/standalone/
cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js
```

Verify `/privacy/`, `/download/`, and `/sitemap.xml` on the deployed domain. Rebuild after changing public settings.

## Logo and splash artwork

The [shield SVG](src/app/icon.svg) is the shared source for the root README, site header, footer, and favicon. Run `npm run brand` from this directory after editing it. Commit the generated website icons and [mobile assets](../app/assets/) together. Android controls the adaptive icon mask and notification tint. Rebuild the native app to apply launcher and splash changes.
