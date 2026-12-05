/**
 * QR code for the printed CV (PDF and Word): it opens the website in the CV's
 * language. The ?ref=cv-qr tag makes these visits show up in GoatCounter as
 * coming from the CV, so you can tell when someone scanned a printed copy.
 */
import QRCode from 'qrcode';
import { pathInLang, type Lang } from './content.ts';

const INK = '#15121c'; // the CV's text colour: dark enough for any phone camera
const PAPER = '#ffffff';

/** The address the QR code opens. */
export function qrTarget(siteUrl: string | URL, lang: Lang) {
  const url = new URL(pathInLang('/', lang), siteUrl);
  url.searchParams.set('ref', 'cv-qr');
  return url.href;
}

/** Vector QR code for the PDF and the Word CV's picture (no quiet zone: the page around it is white). */
export function qrSvg(text: string) {
  return QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: INK, light: PAPER } });
}
