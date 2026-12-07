// What the server prints when it issues a pairing code: the code, and a QR code
// the phone's camera can scan. The QR opens <PUBLIC_URL>/pair#code=… in the
// phone's browser, and that page hands the address and code to the app.
// The code sits after "#", so it never reaches any server log.
import QRCode from 'qrcode';
import { config } from './config.ts';

export const pairLink = (code: string) => (config.publicUrl ? `${config.publicUrl}/pair#code=${code}` : null);

export async function pairingBanner(code: string, expiresAt: Date): Promise<string> {
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;
  const link = pairLink(code);
  const lines = [
    '',
    '==================================================',
    '  PawHub pairing code:  ' + pretty,
    `  valid until ${expiresAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} (15 minutes), works once`,
    '==================================================',
  ];
  if (link) {
    const qr = await QRCode.toString(link, { type: 'terminal', small: true, errorCorrectionLevel: 'L' });
    lines.push(
      '  Scan this with your phone camera, tap the link,',
      '  then tap "open in pawhub":',
      '',
      qr,
      `  or in the app: settings -> home server -> address ${config.publicUrl}`,
    );
  } else {
    lines.push(
      '  In the app: settings -> home server, enter this',
      "  server's address (http://<this-computer's-ip>:8787) and the code.",
      '  Tip: set PUBLIC_URL in .env to get a QR code here instead.',
    );
  }
  lines.push('  Need another code later?  ./setup.sh pair', '    (or: docker compose exec pawhub pawhub-cli pair)', '');
  return lines.join('\n');
}

/** The page the QR code opens on the phone. Static: the code is read from the URL fragment by the page itself. */
export const PAIR_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>pawhub pairing</title>
<style>
 body{background:#000;color:#d6ded6;font:16px/1.5 monospace;margin:0;padding:24px;}
 h1{color:#4af626;font-size:20px;margin:0 0 16px}
 .code{font-size:28px;letter-spacing:3px;color:#4af626;border:1px solid #1e2b1e;padding:12px;margin:12px 0;text-align:center}
 a.btn{display:block;border:1px solid #4af626;color:#4af626;text-decoration:none;padding:14px;margin:12px 0;text-align:center}
 .muted{color:#6e7f6e;font-size:13px}
</style></head><body>
<h1># pair with pawhub</h1>
<div class="muted">// server</div><div id="url"></div>
<div class="muted" style="margin-top:12px">// pairing code</div><div class="code" id="code">--------</div>
<a class="btn" id="open">[ open in pawhub ]</a>

<p class="muted">// nothing happens? open the app, go to settings, pick "home server", and type the address and code shown above.</p>
<p class="muted">// <a id="open-dev" style="color:#6e7f6e">developer build</a></p>
<script>
 var code = (new URLSearchParams(location.hash.slice(1)).get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
 var url = location.origin;
 document.getElementById('url').textContent = url;
 if (code) document.getElementById('code').textContent = code.slice(0, 4) + '-' + code.slice(4);
 var q = 'pair?url=' + encodeURIComponent(url) + '&code=' + encodeURIComponent(code);
 document.getElementById('open').href = 'pawhub-beta://' + q;
 document.getElementById('open-dev').href = 'pawhub-dev://' + q; // development builds only
</script>
</body></html>`;
