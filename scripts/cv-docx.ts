/**
 * Builds the editable Word CV from db/content.db, with the same content as the
 * PDF. It uses real Word styles (title, headings, bullet lists), so recruitment
 * agencies can rebrand or edit it, and it reads well in applicant tracking systems.
 *
 *   public/Emmanouil_Koufadakis_CV.docx     (English)
 *   public/Emmanouil_Koufadakis_CV_EL.docx  (Greek)
 *
 * Usage: `npm run render:docx` (also part of `npm run render:assets`).
 * CV_PHONE and SITE_URL work as for the PDF and can live in .env; the phone
 * number only ever goes into the file, never into the website's HTML. With a
 * live SITE_URL, the QR code picture is drawn in your installed Google Chrome.
 */
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  Tab,
  TabStopType,
  TextRun,
  TextWrappingSide,
  TextWrappingType,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
} from 'docx';
import { chromium, type Browser } from 'playwright-core';
import { getContent, pathInLang, type Lang } from '../src/data/content.ts';
import { qrSvg, qrTarget } from '../src/data/cv-qr.ts';

const FONT = 'Calibri'; // ships with Word and Google Docs, and covers Greek
const ACCENT = '5B2FD6';
const INK = '15121C';
const TEXT = '2A2632';
const MUTED = '6B6676';
const RULE = 'D9D4E5';
const MARGIN = 1080; // 0.75 inch, in twentieths of a point
const CONTENT_WIDTH = 11906 - 2 * MARGIN; // A4 width minus the side margins: where dates line up on the right
const QR_PX = 80; // QR code width in the Word CV, in pixels at 96 dpi (about 21 mm)
const EMU_PER_TWIP = 635; // Word drawing positions are in EMUs: 914400 per inch
const EMU_PER_PX = 9525;

export type DocxOptions = {
  phone?: string;
  siteUrl?: string;
  /** Chrome, for drawing the QR code picture; one is started if needed and not given. */
  browser?: Browser;
};

/** The website address in this language, or nothing for local (localhost) renders, like the PDF. */
function siteFor(lang: Lang, siteUrl?: string) {
  const site = siteUrl ? new URL(pathInLang('/', lang), siteUrl) : undefined;
  return site && !['localhost', '127.0.0.1'].includes(site.hostname) ? site : undefined;
}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * The QR code with its caption underneath ("Scan for my portfolio"), as one PNG
 * picture laid out like the PDF's. Being one picture, the caption stays with the
 * code when someone edits the header, and Word, Google Docs and Pages all place
 * it the same way. Drawn in Chrome in Carlito, the Calibri look-alike the PDF uses.
 */
async function qrCardPng(browser: Browser, url: string, caption: string) {
  // Carlito's regular weight, with the font files inlined so the blank page can load them.
  const fontDir = new URL('../node_modules/@fontsource/carlito/', import.meta.url);
  const fontCss = readFileSync(new URL('400.css', fontDir), 'utf8').replace(
    /url\(\.\/files\/([\w-]+\.woff2)\) format\('woff2'\), url\([^)]+\) format\('woff'\)/g,
    (_, file: string) => `url(data:font/woff2;base64,${readFileSync(new URL(`files/${file}`, fontDir)).toString('base64')}) format('woff2')`,
  );
  // Sizes in CSS pixels at 96 dpi, as the picture will print: an 80 px wide code (about 21 mm)
  // and a 7 pt caption 1 mm below it, like the PDF. Drawn 8 times larger for a sharp print.
  const page = await browser.newPage({ deviceScaleFactor: 8 });
  try {
    await page.setContent(`<!doctype html>
      <meta charset="utf-8">
      <style>
        ${fontCss}
        html, body { margin: 0; background: #fff; }
        .card { width: ${QR_PX}px; text-align: center; font-family: Carlito, Calibri, sans-serif; }
        .card svg { display: block; width: ${QR_PX}px; height: ${QR_PX}px; }
        .card p { margin: 1mm 0 0; font-size: 7pt; line-height: 1.15; color: #6b6676; }
      </style>
      <div class="card">${await qrSvg(url)}<p>${escapeHtml(caption)}</p></div>`);
    await page.evaluate(() => document.fonts.ready);
    const png = await page.locator('.card').screenshot();
    // PNG size from its header: width and height at bytes 16 and 20.
    return { png, width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
  } finally {
    await page.close();
  }
}

/** The Word CV in one language, as file bytes. */
export async function buildCvDocx(lang: Lang, { phone, siteUrl, browser }: DocxOptions = {}) {
  const c = getContent(lang);
  const { profile, t } = c;

  // The website link, in this language; left out for local (localhost) renders, like the PDF.
  const site = siteFor(lang, siteUrl);

  const link = (text: string, url: string) =>
    new ExternalHyperlink({ link: url, children: [new TextRun({ text, color: ACCENT })] });
  const sep = () => new TextRun({ text: '   |   ', color: 'B5B0BF' });
  const joinWith = <T,>(items: T[], between: () => T) => items.flatMap((item, i) => (i ? [between(), item] : [item]));
  const heading = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] });
  const bullet = (children: (TextRun | ExternalHyperlink)[]) =>
    new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 50 }, children });

  const main = c.experience.filter((r) => r.onCv);
  const earlier = c.experience.filter((r) => !r.onCv);

  // QR code to the site for printed copies, with its caption: floats top right, with the header text wrapping beside it.
  const card = site ? await withBrowser(browser, (b) => qrCardPng(b, qrTarget(site, lang), t('ui.cv.qr_caption'))) : undefined;
  const qr = card
    ? new ImageRun({
        type: 'png',
        data: card.png,
        transformation: { width: QR_PX, height: Math.round((QR_PX * card.height) / card.width) },
        altText: { name: 'QR code', title: t('ui.cv.qr_alt'), description: t('ui.cv.qr_alt') },
        floating: {
          // An exact offset (rather than "align right") so simpler viewers place it correctly too.
          horizontalPosition: { relative: HorizontalPositionRelativeFrom.MARGIN, offset: CONTENT_WIDTH * EMU_PER_TWIP - QR_PX * EMU_PER_PX },
          verticalPosition: { relative: VerticalPositionRelativeFrom.MARGIN, align: VerticalPositionAlign.TOP },
          wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.LEFT },
          margins: { left: 228600 }, // 0.25 inch between the text and the code
        },
      })
    : undefined;

  const contactLine1 = [
    new TextRun({ text: profile.location, color: MUTED }),
    ...(phone ? [new TextRun({ text: phone, color: MUTED })] : []),
    link(profile.email, `mailto:${profile.email}`),
  ];
  const contactLine2 = [
    link(profile.linkedinLabel, profile.linkedin),
    ...(site ? [link(`${site.host}${lang === 'el' ? '/el' : ''}`, site.href)] : []),
  ];

  const children: Paragraph[] = [
    // ---- header ----
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [
        ...(qr ? [qr] : []),
        new TextRun(profile.name),
        new TextRun({ text: `, ${profile.credentials}`, bold: false, color: MUTED, size: 32 }),
      ],
    }),
    new Paragraph({
      spacing: { after: 80 },
      children: [new TextRun({ text: `${profile.headline} · ${t('ui.cv.headline_skills')}`, bold: true, color: ACCENT, size: 23 })],
    }),
    new Paragraph({ style: 'Contact', children: joinWith<TextRun | ExternalHyperlink>(contactLine1, sep) }),
    new Paragraph({ style: 'Contact', children: joinWith<TextRun | ExternalHyperlink>(contactLine2, sep) }),
    // The first questions agencies ask: right to work, notice, how contracts are done.
    new Paragraph({
      style: 'Contact',
      children: joinWith([profile.rightToWorkCv, profile.availability, profile.contractStatus].map((text) => new TextRun(text)), sep),
    }),
    // The accent rule under the header, on a short empty line of its own: like on the PDF it sits
    // clear of the text and runs under the QR code, in every viewer.
    new Paragraph({
      spacing: { before: 0, after: 160, line: 240 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 1 } },
      run: { size: 16 },
      children: [],
    }),

    // ---- profile and skills ----
    heading(t('ui.cv.profile')),
    new Paragraph({ children: [new TextRun(profile.cvSummary)] }),

    heading(t('ui.cv.skills')),
    ...c.skills.map(
      (g) =>
        new Paragraph({
          spacing: { after: 50 },
          children: [new TextRun({ text: `${g.name}: `, bold: true, color: INK }), new TextRun(g.items.join(', '))],
        }),
    ),

    // ---- experience ----
    heading(t('ui.cv.experience')),
    ...main.flatMap((r) => [
      // Title on the left, dates on the right: a plain right tab stop, which Word, Google Docs and Pages all honour.
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
        children: [
          new TextRun(r.title),
          new TextRun({ children: [new Tab(), c.formatPeriod(r)], bold: false, color: MUTED, size: 20 }),
        ],
      }),
      new Paragraph({ style: 'Company', children: [new TextRun(r.company)] }),
      ...r.highlights.map((h) => bullet([new TextRun(h)])),
    ]),

    heading(t('ui.cv.earlier')),
    ...earlier.map((r) =>
      bullet([
        new TextRun({ text: r.title, bold: true, color: INK }),
        new TextRun(`, ${r.company} `),
        new TextRun({ text: `(${c.formatPeriod(r)})`, color: MUTED }),
        new TextRun(`: ${r.highlights[0]}`),
      ]),
    ),

    // ---- education, certifications, languages ----
    heading(t('ui.synopsis.education')),
    ...c.education.flatMap((e) => [
      new Paragraph({
        spacing: { after: e.dissertation ? 0 : 80 },
        children: [
          new TextRun({ text: e.degree, bold: true, color: INK }),
          new TextRun(`${e.detail ? `, ${e.detail}` : ''}, ${e.school}, ${e.year}`),
        ],
      }),
      ...(e.dissertation
        ? [new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: `${t('ui.common.dissertation')} ${e.dissertation}`, italics: true, color: MUTED })] })]
        : []),
    ]),

    heading(t('ui.certs.eyebrow')),
    ...c.certifications.map(
      (cert) =>
        new Paragraph({
          spacing: { after: 50 },
          children: [
            cert.url
              ? new ExternalHyperlink({ link: cert.url, children: [new TextRun({ text: cert.name, bold: true, color: ACCENT })] })
              : new TextRun({ text: cert.name, bold: true, color: INK }),
            new TextRun(`, ${cert.issuer}, ${cert.date}`),
          ],
        }),
    ),

    heading(t('ui.cv.extras')),
    new Paragraph({
      spacing: { after: 50 },
      children: [
        new TextRun({ text: `${t('ui.cv.languages_label')} `, bold: true, color: INK }),
        new TextRun(c.languages.map((l) => `${l.name} (${l.level.toLowerCase()})`).join(', ')),
      ],
    }),
    ...c.volunteering.map(
      (v) =>
        new Paragraph({
          children: [new TextRun({ text: `${t('ui.cv.volunteering_label')} `, bold: true, color: INK }), new TextRun(`${v.detail} (${v.org})`)],
        }),
    ),
  ];

  const doc = new Document({
    creator: profile.name,
    title: t('ui.cv.page_title', { name: profile.name }),
    description: profile.headline,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: TEXT, language: { value: lang === 'el' ? 'el-GR' : 'en-GB' } },
          paragraph: { spacing: { after: 100, line: 276 } },
        },
        title: {
          run: { font: FONT, size: 48, bold: true, color: INK },
          paragraph: { spacing: { before: 0, after: 40 }, keepNext: true },
        },
        heading1: {
          run: { font: FONT, size: 24, bold: true, color: ACCENT },
          paragraph: {
            spacing: { before: 240, after: 100 },
            keepNext: true,
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: RULE, space: 2 } },
          },
        },
        heading2: {
          run: { font: FONT, size: 22, bold: true, color: INK },
          paragraph: { spacing: { before: 160, after: 0 }, keepNext: true },
        },
      },
      paragraphStyles: [
        {
          id: 'Company',
          name: 'Company',
          basedOn: 'Normal',
          next: 'Normal',
          run: { font: FONT, size: 20, bold: true, color: MUTED },
          paragraph: { spacing: { before: 0, after: 60 }, keepNext: true },
        },
        {
          id: 'Contact',
          name: 'Contact',
          basedOn: 'Normal',
          next: 'Normal',
          run: { font: FONT, size: 19, color: MUTED },
          paragraph: { spacing: { before: 0, after: 20 } },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 340, hanging: 220 } }, run: { color: ACCENT } },
            },
          ],
        },
      ],
    },
    sections: [{ properties: { page: { margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } }, children }],
  });

  return Packer.toBuffer(doc);
}

/** Runs `job` with the given Chrome, or with one started (and closed) just for it. */
async function withBrowser<T>(browser: Browser | undefined, job: (browser: Browser) => Promise<T>) {
  if (browser) return job(browser);
  const own = await chromium.launch({ channel: 'chrome' });
  try {
    return await job(own);
  } finally {
    await own.close();
  }
}

/** Writes both languages into `outDir` under the file names in the settings table. Returns the paths. */
export async function writeCvDocxFiles(outDir: string, options: DocxOptions = {}) {
  const write = async (browser?: Browser) => {
    const written: string[] = [];
    for (const lang of ['en', 'el'] as const) {
      const file = path.join(outDir, path.basename(getContent(lang).profile.cvDocx));
      await writeFile(file, await buildCvDocx(lang, { ...options, browser }));
      written.push(file);
    }
    return written;
  };
  // One Chrome for both QR pictures; none at all when there is no QR code (local renders).
  return options.browser || !siteFor('en', options.siteUrl) ? write(options.browser) : withBrowser(undefined, write);
}

// Run directly: `node scripts/cv-docx.ts` (npm run render:docx).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // no .env file: CV_PHONE and SITE_URL come from the shell, if at all
  }
  const files = await writeCvDocxFiles(path.join(process.cwd(), 'public'), { phone: process.env.CV_PHONE, siteUrl: process.env.SITE_URL });
  for (const f of files) console.log(`✓ ${path.relative(process.cwd(), f)}`);
}
