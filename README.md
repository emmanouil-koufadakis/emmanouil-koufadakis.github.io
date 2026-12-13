# Emmanouil Koufadakis · CV website

A personal CV site styled like a TV streaming app: a featured billboard, rails of cards you can browse with the arrow keys, case-study pages, a downloadable CV (PDF, plus an editable Word copy for recruitment agencies) and a contact form. It comes in English (at the root) and Greek (under `/el/`); the flags in the top bar switch between them. Built with [Astro](https://astro.build), Tailwind CSS v4 and a little vanilla TypeScript. Design notes live in [DESIGN.md](DESIGN.md).

## Run it

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # static site in dist/
npm run check      # type-check
```

## Update the content

All text on the site, the PDF CV and the social image lives in one SQLite database: **`db/content.db`**. The site reads it when it is built; nothing reads it in visitors' browsers.

Open it with any SQLite app, for example [DB Browser for SQLite](https://sqlitebrowser.org) (free) or TablePlus:

| What | Where in the database |
|---|---|
| Any wording on the site: headings, buttons, role highlights, case studies, diagrams | `texts` table: `key`, `en` (English), `el` (Greek), `notes` |
| Role dates, platforms, which roles appear on the PDF | `roles`, `role_clients` |
| Client tiles, skills, education, certifications, languages, volunteering | `clients`, `skill_groups`, `education`, `certifications`, `languages`, `volunteering` |
| Recommendations, posts, case-study settings, hero stats, impact chart | `recommendations`, `posts`, `case_studies`, `stats`, `impact` |
| Recruiter facts (About section and the CV header): right to work, notice period, how you take contracts | `texts`: `profile.right_to_work` (site), `profile.right_to_work_cv` (CV), `profile.availability`, `profile.contract_status` |
| Email, LinkedIn, booking link, CV file names (`cv_file` and `cv_docx`, plus `_el` versions for Greek) | `settings` |
| Your photo | Save it as `src/assets/headshot.jpg` (or .png/.webp/.avif). It appears as a round avatar next to your name in the top bar, in place of the "EK" monogram. |

Tips:

- Text keys are readable dotted paths, e.g. `role.roku-lead.title` or `ui.hero.browse`. Lists use numbered keys (`role.roku-lead.highlight.1`, `.2`…); to add an item, add the next number.
- `{count}`, `{name}`, `{email}` and similar placeholders are filled in by the site; keep them in both languages.
- Every text has a Greek version in `el`. If you add a text and leave `el` empty, the Greek site shows the English. In Greek case studies, links to other site pages start with `/el/` (e.g. `/el/work/roku-mvvm-framework/`).
- Case study bodies (`case.<slug>.body`) are Markdown. A line `{{impact-chart}}` places the impact chart.
- The table structure and what each column means are documented in `db/schema.sql`.
- While `npm run dev` is running, saving the database reloads the page with the new text. A missing key stops the build with its name, so typos are caught before publishing.

After changing content, regenerate the CVs and social images (English and Greek):

```bash
CV_PHONE="your phone number" SITE_URL="https://emmanouil-koufadakis.co.uk" npm run render:assets
```

This writes the PDF CVs and social images (`public/Emmanouil_Koufadakis_CV.pdf`, `public/og.png` and their `_EL` / `-el` Greek versions) using your installed Google Chrome, and the editable Word CVs (`public/Emmanouil_Koufadakis_CV.docx` and `_EL.docx`). To update only the Word files, run `npm run render:docx` with the same variables (it uses Chrome only to draw the QR code picture). The phone number goes into the CV files only, never into the website's HTML. With `SITE_URL` set to the live address, both CVs also carry a QR code (top right, captioned "Scan for my portfolio") that opens the site in the CV's language; scans show up in GoatCounter with the referrer `cv-qr`. Both variables are optional and can also live in `.env` (see `.env.example`).

## Contact form

The form uses [Web3Forms](https://web3forms.com) (free). Create an access key with your email address, then:

- locally: put `PUBLIC_WEB3FORMS_KEY=...` in `.env`
- on GitHub: add a repository **variable** (not secret) named `PUBLIC_WEB3FORMS_KEY`

Without a key, the form opens the visitor's email app with the message filled in.

## Deploy (GitHub Pages)

1. Create a public repository named `<username>.github.io` on your personal GitHub account.
2. In the repository: **Settings → Pages → Source: GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` builds and publishes the site.

### Custom domain

The site lives at **https://emmanouil-koufadakis.co.uk**; the old `https://emmanouil-koufadakis.github.io` address redirects there, so earlier links and CV QR codes keep working.

- **DNS (Cloudflare):** four `A` and four `AAAA` records for the bare domain pointing at GitHub Pages, and a `CNAME` for `www` pointing at `emmanouil-koufadakis.github.io`. They must stay **DNS only** (grey cloud), not proxied, or GitHub can't renew the HTTPS certificate.
- **GitHub:** the repository's **Settings → Pages** has the custom domain with **Enforce HTTPS** on, and your account's **Settings → Pages** lists the domain as verified (a `_github-pages-challenge-…` TXT record in Cloudflare), so no one else can use it on GitHub.
- **The address in the code:** `SITE_URL` in `deploy.yml`. If the domain ever changes, change it there and re-render the CVs (above) so their links and QR codes follow.

## Search engines

The site is in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters), both under your personal Google account.

- **Google:** a *Domain* property for `emmanouil-koufadakis.co.uk`, verified by the `google-site-verification=…` TXT record in Cloudflare (keep that record), with both sitemaps submitted. The old `https://emmanouil-koufadakis.github.io/` property is kept with a **Change of address** to the new domain, so Google carries its history over; leave `public/googlecc0a25c1cd73bb6f.html` in place, it verified that old property.
- **Bing:** the new domain was imported from Search Console, so it relies on Google's verification, and its sitemap is submitted there. The old `github.io` site is still listed; Bing follows the 301 redirects on its own.

Both tools re-read the sitemap on their own, so new pages are picked up without resubmitting. To hurry a new or changed page, use URL Inspection → Request indexing in Search Console, and URL Submission in Bing.

## Privacy

`sources/` (original CVs, applications, notes) is git-ignored and never published. The site shows email, LinkedIn and town only.
