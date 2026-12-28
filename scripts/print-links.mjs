import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

const LIVE_BASE = (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || 'https://dinecraft.onrender.com').replace(/\/+$/, '');
const PORT = Number(process.env.PORT ?? 3001);
const LOCAL_BASE = `http://127.0.0.1:${PORT}`;
const REQUEST_TIMEOUT_MS = 5000;

const args = new Set(process.argv.slice(2));
const onlyLive = args.has('--live') && !args.has('--local');
const onlyLocal = args.has('--local') && !args.has('--live');
const skipQr = args.has('--no-qr');

function getLanIp() {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries ?? []) {
      if (net && net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

const lanIp = getLanIp();
const LAN_BASE = lanIp ? `http://${lanIp}:${PORT}` : null;

function loadCustomLinks() {
  const customUrl = new URL('./custom-links.json', import.meta.url);
  if (!existsSync(customUrl)) return [];
  try {
    const parsed = JSON.parse(readFileSync(customUrl, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(entry => entry && typeof entry.label === 'string' && typeof entry.pathOrUrl === 'string' && entry.label.trim() && entry.pathOrUrl.trim())
      .map(entry => ({
        label: entry.label.trim(),
        pathOrUrl: entry.pathOrUrl.trim(),
        qr: Boolean(entry.qr)
      }));
  } catch {
    return [];
  }
}

function resolveLink(base, pathOrUrl) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${base}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

function printBlock(title, base, state, customLinks) {
  console.log(`\n=== ${title} ===`);
  console.log(`  Kitchen Console      : ${base}/kitchen                  (kitchen / kitchen123 · assistchef / kitchen123)`);
  console.log(`  Chef Order Display   : ${base}/kitchen/display          (or ${base}/chef)`);
  console.log(`  Cashier Console      : ${base}/cashier                  (cashier / cashier123 · waiter / cashier123)`);
  console.log(`  Admin Console        : ${base}/admin                    (admin / admin123)`);
  console.log(`    • Main Menu        : ${base}/admin/main-menu`);
  console.log(`    • Craft Menu       : ${base}/admin/craft-menu`);
  console.log(`    • Top Dishes/Pics  : ${base}/admin/top-dishes`);
  console.log(`    • Tables & QRs     : ${base}/admin/tables`);
  console.log(`    • Staff Accounts   : ${base}/admin/staff`);
  console.log(`  Administration       : ${base}/administration           (director / director123)`);
  console.log(`  Health Check         : ${base}/api/health`);

  if (state?.attendanceQr?.token) {
    const attUrl = `${base}/attendance/${encodeURIComponent(state.attendanceQr.token)}`;
    const shift = state.attendanceQr.shiftStartTime ? ` (Shift start: ${state.attendanceQr.shiftStartTime})` : '';
    console.log(`  Staff Attendance QR  : ${attUrl}${shift}`);
  } else {
    console.log(`  Staff Attendance QR  : (start server or check --live to load active attendance token)`);
  }

  if (state?.tables?.length) {
    console.log(`  Active Table QRs (${state.tables.length}):`);
    for (const table of state.tables) {
      const token = table.current_qr_token || table.qr_slug;
      console.log(`    • ${table.label} iPad (QR) : ${base}/ipad/${encodeURIComponent(table.qr_slug)}`);
      console.log(`      ${table.label} Guest QR  : ${base}/table/${encodeURIComponent(token)}`);
    }
  } else {
    console.log(`  Table 01 iPad (QR)   : ${base}/ipad/table-01`);
    console.log(`  Customer Menu        : ${base}/table/table-01`);
    if (!state) {
      console.log(`    (run npm run api or pass --live to auto-load all active table QRs)`);
    }
  }

  if (customLinks.length) {
    console.log(`  Custom Links (${customLinks.length}):`);
    for (const item of customLinks) {
      console.log(`    • ${item.label} : ${resolveLink(base, item.pathOrUrl)}`);
    }
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }
  return res.json();
}

async function staffLogin(baseUrl, username, passcode) {
  const data = await fetchJson(`${baseUrl}/api/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, passcode })
  });
  return data.token;
}

async function fetchLiveQrState(baseUrl) {
  let tables = null;
  let attendanceQr = null;
  let reachable = false;
  const notes = [];

  try {
    const adminToken = await staffLogin(baseUrl, 'admin', 'admin123');
    reachable = true;
    const overview = await fetchJson(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    tables = (overview.tables ?? []).filter(t => t.active !== false);
  } catch (err) {
    notes.push(`tables unavailable (${err?.message ?? 'offline'})`);
  }

  try {
    const directorToken = await staffLogin(baseUrl, 'director', 'director123');
    reachable = true;
    attendanceQr = await fetchJson(`${baseUrl}/api/administration/attendance-qr`, {
      headers: { Authorization: `Bearer ${directorToken}` }
    });
  } catch (err) {
    notes.push(`attendance QR unavailable (${err?.message ?? 'offline'})`);
  }

  if (!reachable) return null;
  return { tables, attendanceQr, notes };
}

async function printQrSection(title, apiBase, scanBase, state, customLinks) {
  console.log(`\n============================================================`);
  console.log(`  QR CODES — ${title}`);
  if (scanBase !== apiBase) {
    console.log(`  (QR links use Wi-Fi LAN address so phones can scan them)`);
  }
  console.log(`============================================================`);

  if (state.notes.length) {
    console.log(`  Note: ${state.notes.join(' · ')}`);
  }

  if (state.tables?.length) {
    for (const table of state.tables) {
      const token = table.current_qr_token || table.qr_slug;
      const ipadUrl = `${scanBase}/ipad/${encodeURIComponent(table.qr_slug)}`;
      const guestUrl = `${scanBase}/table/${encodeURIComponent(token)}`;
      console.log(`\n--- ${table.label} (${table.qr_slug}) ---`);
      console.log(`  iPad Display : ${ipadUrl}`);
      console.log(`  Guest QR URL : ${guestUrl}`);
      const qr = await QRCode.toString(guestUrl, { type: 'terminal', small: true });
      console.log(qr.trimEnd());
    }
  } else if (Array.isArray(state.tables)) {
    console.log('\n  No active tables found.');
  }

  if (state.attendanceQr?.token) {
    const attendanceUrl = `${scanBase}/attendance/${encodeURIComponent(state.attendanceQr.token)}`;
    const shiftInfo = state.attendanceQr.shiftStartTime ? ` · Shift start: ${state.attendanceQr.shiftStartTime}` : '';
    console.log(`\n--- Staff Attendance QR${shiftInfo} ---`);
    console.log(`  Scan URL     : ${attendanceUrl}`);
    const qr = await QRCode.toString(attendanceUrl, { type: 'terminal', small: true });
    console.log(qr.trimEnd());
  }

  for (const item of customLinks.filter(c => c.qr)) {
    const url = resolveLink(scanBase, item.pathOrUrl);
    console.log(`\n--- ${item.label} ---`);
    console.log(`  URL          : ${url}`);
    const qr = await QRCode.toString(url, { type: 'terminal', small: true });
    console.log(qr.trimEnd());
  }
}

async function main() {
  const customLinks = loadCustomLinks();
  const [liveState, localState] = await Promise.all([
    onlyLocal ? Promise.resolve(null) : fetchLiveQrState(LIVE_BASE),
    onlyLive ? Promise.resolve(null) : fetchLiveQrState(LOCAL_BASE)
  ]);

  console.log('\nDineCraft — All View, Table QR & Staff QR Links');
  if (!onlyLocal) printBlock('Live (Render)', LIVE_BASE, liveState, customLinks);
  if (!onlyLive) {
    printBlock('Local (npm run api)', LOCAL_BASE, localState, customLinks);
    if (LAN_BASE) printBlock('Local Wi-Fi / LAN (Phones & iPads)', LAN_BASE, localState, customLinks);
  }

  const targets = [];
  if (!onlyLocal) targets.push({ title: 'Live (Render)', apiBase: LIVE_BASE, scanBase: LIVE_BASE, state: liveState });
  if (!onlyLive) targets.push({ title: LAN_BASE ? 'Local / LAN Wi-Fi' : 'Local', apiBase: LOCAL_BASE, scanBase: LAN_BASE || LOCAL_BASE, state: localState });

  let anyReachable = false;
  for (const target of targets) {
    if (!target.state) {
      console.log(`\n[!] ${target.title} (${target.apiBase}) is not reachable — skipping QR codes.`);
      continue;
    }
    anyReachable = true;
    if (!skipQr) {
      await printQrSection(target.title, target.apiBase, target.scanBase, target.state, customLinks);
    }
  }

  if (!anyReachable) {
    console.log('\nStart the local server with `npm run api` or pass `--live` when online to load all live QR links & codes.');
  }

  console.log('\nTips: `--live` (Render only) · `--local` (local/LAN only) · `--no-qr` (links only).');
  console.log('Add extra links in scripts/custom-links.json as [{"label":"My Link","pathOrUrl":"/path","qr":true}].\n');
}

main().catch(err => {
  console.error('Failed to print links and QR codes:', err?.message ?? err);
  process.exitCode = 1;
});
