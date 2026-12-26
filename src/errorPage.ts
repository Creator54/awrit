/**
 * Error page template for network/connection failures.
 * Rendered when a page fails to load (did-fail-load).
 */

interface ErrorPageOptions {
  errorCode: number;
  errorDescription: string;
  failedUrl: string;
  scheme?: 'light' | 'dark';
}

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char] ?? char,
  );

const scriptString = (value: string): string => JSON.stringify(value).replace(/</g, '\\u003c');

const ERROR_MESSAGES: Record<number, { title: string; message: string }> = {
  [-2]: {
    title: 'Network error',
    message: 'Check your internet connection, then retry.',
  },
  [-3]: {
    // ERR_ABORTED — intentionally navigated away, don't show error
    title: '',
    message: '',
  },
  [-6]: {
    title: 'File not found',
    message: 'Check the file path.',
  },
  [-7]: {
    title: 'Site took too long',
    message: 'Check your connection or try again later.',
  },
  [-21]: {
    title: 'Network changed',
    message: 'Try again with your current connection.',
  },
  [-100]: {
    title: 'Connection closed',
    message: 'Try again in a moment.',
  },
  [-101]: {
    title: 'Connection interrupted',
    message: 'Check your internet connection, then retry.',
  },
  [-102]: {
    title: 'Connection refused',
    message: 'Check the address and make sure the server is running.',
  },
  [-105]: {
    title: "Can't find this site",
    message: 'Check the address and your internet connection.',
  },
  [-106]: {
    title: 'No internet',
    message: 'Reconnect to the internet, then retry.',
  },
  [-109]: {
    title: 'Site unreachable',
    message: 'Check the address or try again later.',
  },
  [-118]: {
    title: 'Site took too long',
    message: 'Check your connection or try again later.',
  },
  [-130]: {
    title: 'Proxy unavailable',
    message: 'Check your proxy settings.',
  },
  [-137]: {
    title: "Can't find this site",
    message: 'Check the address and your internet connection.',
  },
  [-200]: {
    title: 'Certificate error',
    message: "The site's security certificate is not trusted. The certificate may have expired.",
  },
  [-201]: {
    title: 'Invalid certificate dates',
    message:
      'The security certificate has expired or is not yet valid. Check that your system clock is correct.',
  },
  [-202]: {
    title: 'Certificate not trusted',
    message: 'No trusted authority issued this certificate, as with a self-signed one.',
  },
  [-300]: {
    title: 'Invalid address',
    message: 'Check the address for typos.',
  },
  [-301]: {
    title: 'Unsupported address type',
    message: 'Use an http://, https://, or file:// address.',
  },
  [-324]: {
    title: 'Site sent no data',
    message: 'Try again later.',
  },
};

/**
 * Returns true if this error code should be silently ignored
 * (e.g., navigation aborts that are intentional).
 */
export function shouldIgnoreError(errorCode: number): boolean {
  // ERR_ABORTED (-3) is fired when navigation is intentionally cancelled
  // (e.g., by clicking a link before the page finishes loading)
  return errorCode === -3;
}

/**
 * Generates an HTML error page string for the given error.
 */
export function generateErrorPage({
  errorCode,
  errorDescription,
  failedUrl,
  scheme,
}: ErrorPageOptions): string {
  const info = ERROR_MESSAGES[errorCode] || {
    title: 'Page could not load',
    message: 'Try again in a moment.',
  };

  return recoveryPage(
    info.title,
    info.message,
    failedUrl,
    `${errorDescription} (${errorCode})`,
    scheme,
    errorIconForCode(errorCode),
  );
}

export function generateCrashPage(details: {
  reason: string;
  exitCode: number;
  failedUrl: string;
  scheme?: 'light' | 'dark';
}): string {
  return recoveryPage(
    'Page crashed',
    'Reload to continue.',
    details.failedUrl,
    `${details.reason} (exit ${details.exitCode})`,
    details.scheme,
    'crash',
  );
}

type RecoveryIcon = 'network' | 'file' | 'cert' | 'crash';

const RECOVERY_ICONS: Record<RecoveryIcon, string> = {
  network:
    '<path d="M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8a15 15 0 0 0-11.3-3.5M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2.1-1.6M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M2 2l20 20"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9.5 13l5 5m0-5-5 5"/>',
  cert: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4m0 4h.01"/>',
  crash: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-11 4 4 4m0-4-4 4"/>',
};

function errorIconForCode(errorCode: number): RecoveryIcon {
  if (errorCode === -6 || errorCode === -300 || errorCode === -301) return 'file';
  if (errorCode === -200 || errorCode === -201 || errorCode === -202) return 'cert';
  return 'network';
}

function recoveryPage(
  title: string,
  message: string,
  failedUrl: string,
  diagnostics: string,
  scheme: 'light' | 'dark' = 'dark',
  icon: RecoveryIcon = 'network',
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #0e0e0e; color: #eaeaea;
      font: 15px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    main { width: min(100%, 480px); padding: 24px 0; }
    .icon { width: 28px; height: 28px; color: #858585; margin-bottom: 16px; }
    h1 { font-size: 24px; line-height: 1.3; font-weight: 600; margin: 0 0 12px; }
    p { color: #858585; margin: 0 0 20px; }
    .url { overflow-wrap: anywhere; font-size: 13px; margin: 8px 0; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { font: inherit; font-size: 13px; min-height: 36px; padding: 6px 12px;
      display: inline-flex; align-items: center; gap: 6px;
      border: 1px solid #767676; border-radius: 8px; background: transparent;
      color: #eaeaea; cursor: pointer; }
    button svg { width: 15px; height: 15px; flex: none; }
    button:hover { background: #1e1e1e; }
    .primary { color: #0e0e0e; background: #eaeaea; border-color: #eaeaea; }
    .primary:hover { background: #cfcfcf; border-color: #cfcfcf; }
    button:focus-visible, summary:focus-visible { outline: 2px solid #9bc1ff; outline-offset: 2px; }
    details { margin-top: 28px; color: #858585; font-size: 13px; overflow-wrap: anywhere; }
    summary { cursor: pointer; width: fit-content; }
    code { display: block; margin-top: 12px; white-space: pre-wrap; }
    @media ${scheme === 'light' ? 'all' : 'not all'} {
      body { background: #f8f8f7; color: #141414; }
      .icon, p, details { color: #666666; }
      button { color: #141414; }
      button:hover { background: #ededec; }
      .primary { color: #fff; background: #141414; border-color: #141414; }
      .primary:hover { background: #333; border-color: #333; }
      button:focus-visible, summary:focus-visible { outline-color: #245fd1; }
    }
    @media (max-height: 200px) {
      body { padding: 8px 12px; }
      main { padding: 0; }
      .icon { display: none; }
      h1 { font-size: 18px; margin-bottom: 4px; }
      p { margin-bottom: 8px; }
      details { margin-top: 8px; }
    }
  </style>
</head>
<body>
  <main>
    <svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
      ${RECOVERY_ICONS[icon]}
    </svg>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <div class="actions">
      <button class="primary" id="awrit-retry"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>Retry</button>
      <button id="awrit-back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M19 12H5"/></svg>Back</button>
    </div>
    <details><summary>Details</summary>
      ${failedUrl.startsWith('data:') ? '' : `<p class="url">${escapeHtml(failedUrl)}</p>`}
      <code>${escapeHtml(diagnostics)}</code>
    </details>
  </main>
  <script>
    (function () {
      var url = ${scriptString(failedUrl)};
      function goBack() {
        if (window.awrit && window.awrit.goBack) window.awrit.goBack();
      }
      var back = document.getElementById('awrit-back');
      var retryButton = document.getElementById('awrit-retry');
      back.onclick = goBack;
      retryButton.onclick = function () {
        if (window.awrit && window.awrit.retry) window.awrit.retry();
        else location.href = url;
      };
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); goBack(); }
      });
      retryButton.focus();
    })();
  </script>
</body>
</html>`;
}
