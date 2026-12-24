/** Overhead as an app of its own, on a home screen, a dock or a desktop. Once it is one, it also works without a connection. */
import { apple, icon } from './dom.ts';
import { closeShare, menu } from './overlays.ts';
import { SITE } from './pages.ts';

/** Chrome, Edge and the like say when the site can be installed, and ask for us. */
interface Offer extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let offer: Offer | null = null;
const installed = () =>
    matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  agent = navigator.userAgent,
  mac = !apple() && /Mac.*Version\/(\d+).*Safari\//.exec(agent); // the others that say Safari have no Version

/** Can this browser do it, one way or another? */
export const installable = () => !installed() && (!!offer || apple() || (!!mac && +mac[1] >= 17));

/** Keep the site's files for when there is no connection, starting with those already here. */
async function keep(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(SITE + 'sw.js');
    const w = await navigator.serviceWorker.ready;
    w.active?.postMessage([SITE, location.href.split('#')[0], ...performance.getEntriesByType('resource').map((r) => r.name)]);
  } catch {
    /* it only works online, then */
  }
}
export function install(): void {
  if (offer) {
    closeShare();
    void offer.prompt();
    return;
  }
  // Safari has no way to ask, so say where its own button is
  const steps = mac
    ? ['In the menu bar, open <b>File</b>', 'Choose <b>Add to Dock</b>']
    : [
        ...(/Safari\//.test(agent) ? [] : ['Open this page in Safari']),
        `Tap ${icon('share')} <b>Share</b>. If you don’t see it, tap <b>•••</b> first`,
        'Choose <b>Add to Home Screen</b>',
      ];
  menu(
    'n-install',
    'Install Overhead',
    `<h2>Install Overhead</h2><ol>${steps.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>`,
  );
}
/** `changed` runs when the answer to installable() may have changed. */
export function initInstall(changed: () => void): void {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as Offer;
    changed();
  });
  addEventListener('appinstalled', () => {
    offer = null;
    changed();
    void keep();
  });
  if (installed()) setTimeout(keep, 6000); // once the first view is in
}
