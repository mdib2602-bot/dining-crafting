import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { io } from 'socket.io-client';
import { formatDate, formatDateTime, matchesDateFilter, resolveItemImage, timing } from '../src/shared/format.ts';

const TEST_PORT = 3111;
const API_BASE = `http://127.0.0.1:${TEST_PORT}`;

let serverProc;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

async function login(username, passcode) {
  const res = await api('/api/staff/login', { method: 'POST', body: { username, passcode } });
  assert.equal(res.status, 200);
  return res.data.token;
}

function connectSocket() {
  return new Promise((resolve, reject) => {
    const s = io(API_BASE, { transports: ['websocket'] });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, data => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

before(async () => {
  serverProc = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATABASE_URL: 'pglite://memory',
      STAFF_KEY: 'acceptance-test-signing-key-12345',
      ENABLE_APPLE_PAY: 'true',
      APPLE_PAY_DEMO: 'true'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('API server failed to start in time')), 15000);
    serverProc.stdout.on('data', chunk => {
      if (chunk.toString().includes('listening')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    serverProc.stderr.on('data', chunk => {
      const msg = chunk.toString();
      if (msg.trim()) process.stderr.write(msg);
    });
    serverProc.on('exit', code => {
      clearTimeout(timeout);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
});

after(() => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
});

describe('DineCraft Approved QR & Dining Session Acceptance Tests', () => {
  test('AT-07: Role-restricted views, Socket.IO rooms, and customer view isolation', async () => {
    assert.equal((await api('/api/kitchen/orders')).status, 401);
    assert.equal((await api('/api/cashier/tables')).status, 401);
    assert.equal((await api('/api/admin/overview')).status, 401);
    assert.equal((await api('/api/administration/overview')).status, 401);

    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');
    const adminToken = await login('admin', 'admin123');
    const dirToken = await login('director', 'director123');

    assert.equal((await api('/api/kitchen/orders', { token: kitchenToken })).status, 200);
    assert.equal((await api('/api/cashier/tables', { token: kitchenToken })).status, 403);
    assert.equal((await api('/api/admin/overview', { token: kitchenToken })).status, 403);
    assert.equal((await api('/api/administration/overview', { token: kitchenToken })).status, 403);

    assert.equal((await api('/api/cashier/tables', { token: cashierToken })).status, 200);
    assert.equal((await api('/api/kitchen/orders', { token: cashierToken })).status, 403);
    assert.equal((await api('/api/admin/overview', { token: adminToken })).status, 200);
    assert.equal((await api('/api/administration/overview', { token: adminToken })).status, 403);
    assert.equal((await api('/api/administration/overview', { token: dirToken })).status, 200);
    assert.equal((await api('/api/admin/overview', { token: dirToken })).status, 403);

    const sock = await connectSocket();
    assert.equal((await emitAck(sock, 'subscribe:staff', { token: kitchenToken, role: 'cashier' })).ok, false);
    assert.equal((await emitAck(sock, 'subscribe:staff', { token: kitchenToken, role: 'kitchen' })).ok, true);
    sock.disconnect();

    const customerLayout = readFileSync('src/features/customer/CustomerLayout.tsx', 'utf8');
    const customerPage = readFileSync('src/features/customer/CustomerPage.tsx', 'utf8');
    assert.equal(/\/(kitchen|cashier|admin|administration)\b/.test(customerLayout + customerPage), false);
  });

  test('AT-04: Five menu categories, size-specific nutrition/prices, and Meal Builder ingredient add-ons', async () => {
    const menuRes = await api('/api/menu');
    assert.equal(menuRes.status, 200);
    const categories = new Set(menuRes.data.map(m => m.category));
    for (const c of ['Pizza', 'Sandwiches', 'Appetizers', 'Sides', 'Drinks']) {
      assert.ok(categories.has(c), `Missing category ${c}`);
    }

    const regularSandwich = menuRes.data.find(m => m.item_key === 'chicken-sandwich' && m.size === 'Regular');
    const largeSandwich = menuRes.data.find(m => m.item_key === 'chicken-sandwich' && m.size === 'Large');
    assert.ok(regularSandwich && largeSandwich);
    assert.notEqual(regularSandwich.price, largeSandwich.price);
    assert.notEqual(regularSandwich.calories, largeSandwich.calories);
    assert.notEqual(regularSandwich.protein_g, largeSandwich.protein_g);
    assert.notEqual(regularSandwich.fiber_g, largeSandwich.fiber_g);

    const addonsRes = await api('/api/addons');
    assert.equal(addonsRes.status, 200);
    assert.ok(addonsRes.data.length >= 2);
  });

  test('AT-01, AT-02 & AT-03: Immediate menu before session, waitlist seating without session, simultaneous first orders, retry idempotency, reconnect reload', async () => {
    const cashierToken = await login('cashier', 'cashier123');
    const kitchenToken = await login('kitchen', 'kitchen123');

    // Immediate menu access with NO active session
    const initial = await api('/api/table/table-02');
    assert.equal(initial.status, 200);
    assert.equal(initial.data.session, null);

    // Waitlist seating assigns party WITHOUT opening a session
    assert.equal((await api('/api/cashier/waitlist', { method: 'POST', token: cashierToken, body: { partyName: 'Nadia', partySize: 4 } })).status, 201);
    const wl = (await api('/api/cashier/waitlist', { token: cashierToken })).data;
    assert.equal((await api(`/api/cashier/waitlist/${wl[0].id}/seat`, { method: 'POST', token: cashierToken, body: { tableSlug: 'table-02' } })).status, 204);
    assert.equal((await api('/api/table/table-02')).data.session, null);

    // Rejected/invalid order leaves table without a session
    const badOrder = await api('/api/table/table-02/orders', {
      method: 'POST',
      body: { sessionId: null, requestId: randomUUID(), items: [{ id: 999999, quantity: 1 }] }
    });
    assert.equal(badOrder.status, 400);
    assert.equal((await api('/api/table/table-02')).data.session, null);

    const phone1 = await connectSocket();
    const phone2 = await connectSocket();
    const cashierSock = await connectSocket();
    const kitchenSock = await connectSocket();

    assert.equal((await emitAck(phone1, 'subscribe:table', 'table-02')).ok, true);
    assert.equal((await emitAck(phone2, 'subscribe:table', 'table-02')).ok, true);
    assert.equal((await emitAck(cashierSock, 'subscribe:staff', { token: cashierToken, role: 'cashier' })).ok, true);
    assert.equal((await emitAck(kitchenSock, 'subscribe:staff', { token: kitchenToken, role: 'kitchen' })).ok, true);

    const wP1 = waitForEvent(phone1, 'table:changed');
    const wP2 = waitForEvent(phone2, 'table:changed');
    const wCash = waitForEvent(cashierSock, 'cashier:changed');
    const wKit = waitForEvent(kitchenSock, 'kitchen:changed');

    // Simultaneous first orders from two phones create ONE session and ONE shared bill with BOTH orders once
    const req1 = randomUUID();
    const req2 = randomUUID();
    const addon = (await api('/api/addons')).data[0];

    const [r1, r2] = await Promise.all([
      api('/api/table/table-02/orders', {
        method: 'POST',
        body: { sessionId: null, requestId: req1, items: [{ id: 1, quantity: 1, addonIds: [addon.id] }] }
      }),
      api('/api/table/table-02/orders', {
        method: 'POST',
        body: { sessionId: null, requestId: req2, items: [{ id: 3, quantity: 2 }] }
      })
    ]);
    assert.equal(r1.status, 204);
    assert.equal(r2.status, 204);
    await Promise.all([wP1, wP2, wCash, wKit]);

    const menuPrices = new Map((await api('/api/menu')).data.map(m => [m.id, m.price]));
    const expectedConcurrentTotal = menuPrices.get(1) + addon.price + menuPrices.get(3) * 2;
    const afterConcurrent = (await api('/api/table/table-02')).data;
    assert.ok(afterConcurrent.session);
    assert.equal(afterConcurrent.orders.length, 2);
    assert.equal(afterConcurrent.totalMinor, expectedConcurrentTotal);

    // Retry of identical submission counts once
    assert.equal((await api('/api/table/table-02/orders', {
      method: 'POST',
      body: { sessionId: afterConcurrent.session, requestId: req1, items: [{ id: 1, quantity: 1, addonIds: [addon.id] }] }
    })).status, 204);
    const afterRetry = (await api('/api/table/table-02')).data;
    assert.equal(afterRetry.orders.length, 2);
    assert.equal(afterRetry.totalMinor, expectedConcurrentTotal);

    // Reconnecting phone reloads latest state
    phone2.disconnect();
    const phone2Reconnected = await connectSocket();
    assert.equal((await emitAck(phone2Reconnected, 'subscribe:table', 'table-02')).ok, true);
    const reloaded = (await api('/api/table/table-02')).data;
    assert.equal(reloaded.orders.length, 2);

    phone1.disconnect();
    phone2Reconnected.disconnect();
    cashierSock.disconnect();
    kitchenSock.disconnect();
  });

  test('AT-05: Batch estimation, failed stock deduction keeps waiting, and idempotent start retry', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');

    // First accepted order opens table-03 session automatically
    assert.equal((await api('/api/table/table-03/orders', {
      method: 'POST',
      body: { sessionId: null, requestId: randomUUID(), items: [{ id: 8, quantity: 21 }] }
    })).status, 204);
    const sessionId = (await api('/api/table/table-03')).data.session;

    assert.equal((await api('/api/table/table-03/orders', {
      method: 'POST',
      body: { sessionId, requestId: randomUUID(), items: [{ id: 1, quantity: 5 }] }
    })).status, 204);

    const kOrders = (await api('/api/kitchen/orders', { token: kitchenToken })).data;
    const hugeOrder = kOrders.find(o => o.qr_slug === 'table-03' && o.items[0].quantity === 21);
    const batchOrder = kOrders.find(o => o.qr_slug === 'table-03' && o.items[0].quantity === 5);

    assert.equal(hugeOrder.estimate_minutes, 132);
    assert.equal(batchOrder.estimate_minutes, 18);

    const failStart = await api(`/api/kitchen/orders/${hugeOrder.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } });
    assert.equal(failStart.status, 409);
    assert.match(failStart.data.error, /Insufficient stock/i);
    assert.equal((await api('/api/kitchen/orders', { token: kitchenToken })).data.find(o => o.id === hugeOrder.id).started_at, null);

    const beforeStock = batchOrder.items[0].stock;
    assert.equal((await api(`/api/kitchen/orders/${batchOrder.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
    const firstStart = (await api('/api/kitchen/orders', { token: kitchenToken })).data.find(o => o.id === batchOrder.id);
    assert.ok(firstStart.started_at);
    assert.equal(firstStart.items[0].stock, beforeStock - 5);

    assert.equal((await api(`/api/kitchen/orders/${batchOrder.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
    const retryStart = (await api('/api/kitchen/orders', { token: kitchenToken })).data.find(o => o.id === batchOrder.id);
    assert.equal(retryStart.started_at, firstStart.started_at);
    assert.equal(retryStart.items[0].stock, beforeStock - 5);
  });

  test('AT-06: Exact two-minute kitchen timing boundaries for a 12:10:00 deadline', () => {
    const startedAt = '2026-12-06T12:00:00.000Z';
    const estimateMinutes = 10;

    const tEarly = Date.parse('2026-12-06T12:07:59.000Z');
    const tBoundaryStart = Date.parse('2026-12-06T12:08:00.000Z');
    const tDeadline = Date.parse('2026-12-06T12:10:00.000Z');
    const tLate = Date.parse('2026-12-06T12:10:01.000Z');

    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: null }, tEarly).label, 'On track');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: null }, tBoundaryStart).label, 'Due soon');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: null }, tDeadline).label, 'Due soon');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: null }, tLate).label, 'Overdue');

    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: '2026-12-06T12:07:59.000Z' }, tEarly).label, 'Ready early');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: '2026-12-06T12:08:00.000Z' }, tBoundaryStart).label, 'Ready on time');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: '2026-12-06T12:10:00.000Z' }, tDeadline).label, 'Ready on time');
    assert.equal(timing({ estimate_minutes: estimateMinutes, started_at: startedAt, ready_at: '2026-12-06T12:10:01.000Z' }, tLate).label, 'Ready late');
  });

  test('AT-08, AT-09, AT-10 & AT-11: Checkout, Close Session + automatic QR replacement, idempotent closure retry, expired QR rejection, Order History & automatic P&L', async () => {
    const cashierToken = await login('cashier', 'cashier123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const dirToken = await login('director', 'director123');

    const oldQr = 'table-01';
    const ipadSock = await connectSocket();
    const oldPartySock = await connectSocket();
    assert.equal((await emitAck(ipadSock, 'subscribe:ipad', 'table-01')).ok, true);
    assert.equal((await emitAck(oldPartySock, 'subscribe:table', oldQr)).ok, true);

    const menuPrices = new Map((await api('/api/menu')).data.map(m => [m.id, m.price]));
    const item1Price = menuPrices.get(1);
    const item3Price = menuPrices.get(3);
    const part1 = Math.round(item1Price * 0.45);
    const part2 = item1Price - part1;

    // First order creates session
    assert.equal((await api(`/api/table/${oldQr}/orders`, {
      method: 'POST',
      body: { sessionId: null, requestId: randomUUID(), items: [{ id: 1, quantity: 1 }] }
    })).status, 204);
    const oldSessionId = (await api(`/api/table/${oldQr}`)).data.session;
    assert.ok(oldSessionId);

    // Guest CANNOT bring the bill while kitchen has NOT finished the order yet
    assert.equal((await api(`/api/table/${oldQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: oldSessionId, note: 'Too early' }
    })).status, 409);

    // Payment must be blocked while kitchen has NOT finished the meal yet
    assert.equal((await api(`/api/table/${oldQr}/apple-pay-demo`, {
      method: 'POST', body: { sessionId: oldSessionId }
    })).status, 409);
    assert.equal((await api('/api/cashier/tables/table-01/payments', {
      method: 'POST', token: cashierToken, body: { sessionId: oldSessionId, amountMinor: part1, method: 'cash' }
    })).status, 409);

    // Kitchen completes ticket
    const t1Order = (await api('/api/kitchen/orders', { token: kitchenToken })).data.find(o => o.qr_slug === 'table-01');
    assert.equal((await api(`/api/kitchen/orders/${t1Order.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
    assert.equal((await api(`/api/kitchen/orders/${t1Order.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);

    // Now that kitchen is done, guest CAN bring the bill
    assert.equal((await api(`/api/table/${oldQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: oldSessionId, note: 'Split payment' }
    })).status, 200);

    // Split payment -> confirms payment & locks orders
    assert.equal((await api('/api/cashier/tables/table-01/payments', {
      method: 'POST', token: cashierToken, body: { sessionId: oldSessionId, amountMinor: part1, method: 'cash' }
    })).status, 204);
    assert.equal((await api('/api/cashier/tables/table-01/payments', {
      method: 'POST', token: cashierToken, body: { sessionId: oldSessionId, amountMinor: part2, method: 'card' }
    })).status, 204);

    assert.equal((await api(`/api/table/${oldQr}/orders`, {
      method: 'POST',
      body: { sessionId: oldSessionId, requestId: randomUUID(), items: [{ id: 3, quantity: 1 }] }
    })).status, 409);

    // Cashier closes paid session -> expires old QR, pushes new QR to Table iPad
    const waitIpad = waitForEvent(ipadSock, 'ipad:changed');
    const waitOldExpired = waitForEvent(oldPartySock, 'qr:expired');
    const closeRes1 = await api('/api/cashier/tables/table-01/session', {
      method: 'POST', token: cashierToken, body: { action: 'close', sessionId: oldSessionId }
    });
    assert.equal(closeRes1.status, 200);
    const newQr = closeRes1.data.replacementQrToken;
    assert.ok(newQr && newQr !== oldQr);
    await Promise.all([waitIpad, waitOldExpired]);

    // Retrying Close Session keeps the exact same replacement QR
    const closeRes2 = await api('/api/cashier/tables/table-01/session', {
      method: 'POST', token: cashierToken, body: { action: 'close', sessionId: oldSessionId }
    });
    assert.equal(closeRes2.status, 200);
    assert.equal(closeRes2.data.replacementQrToken, newQr);

    // Table iPad displays new QR
    const ipadState = (await api('/api/ipad/table-01')).data;
    assert.equal(ipadState.currentQrToken, newQr);

    // Old expired QR prompts guests (410 Gone) without exposing the renewed token & rejects Socket.IO subscription
    const expiredGet = await api(`/api/table/${oldQr}`);
    assert.equal(expiredGet.status, 410);
    assert.equal(expiredGet.data.expired, true);
    assert.equal(expiredGet.data.replacementQrToken, undefined);
    assert.equal((await emitAck(oldPartySock, 'subscribe:table', oldQr)).ok, false);

    // Next party scans new QR -> menu opens immediately with NO session yet, 1st order creates fresh session
    const nextBrowse = await api(`/api/table/${newQr}`);
    assert.equal(nextBrowse.status, 200);
    assert.equal(nextBrowse.data.session, null);
    assert.equal(nextBrowse.data.totalMinor, 0);

    assert.equal((await api(`/api/table/${newQr}/orders`, {
      method: 'POST',
      body: { sessionId: null, requestId: randomUUID(), items: [{ id: 3, quantity: 1 }] }
    })).status, 204);
    const nextActive = (await api(`/api/table/${newQr}`)).data;
    assert.ok(nextActive.session && nextActive.session !== oldSessionId);
    assert.equal(nextActive.totalMinor, item3Price);

    // Delayed old-party order, bill-request, and payment cannot affect next party
    assert.equal((await api(`/api/table/${oldQr}/orders`, {
      method: 'POST', body: { sessionId: oldSessionId, requestId: randomUUID(), items: [{ id: 1, quantity: 1 }] }
    })).status, 410);
    assert.equal((await api(`/api/table/${newQr}/orders`, {
      method: 'POST', body: { sessionId: oldSessionId, requestId: randomUUID(), items: [{ id: 1, quantity: 1 }] }
    })).status, 409);
    assert.equal((await api(`/api/table/${oldQr}/bill-request`, {
      method: 'POST', body: { sessionId: oldSessionId }
    })).status, 410);
    assert.equal((await api('/api/cashier/tables/table-01/payments', {
      method: 'POST', token: cashierToken, body: { sessionId: oldSessionId, amountMinor: 500, method: 'cash' }
    })).status, 409);

    assert.equal((await api(`/api/table/${newQr}`)).data.totalMinor, item3Price);

    // Order History in Cashier & Administration + Automatic Profit & Loss
    const cashierHist = (await api('/api/cashier/history', { token: cashierToken })).data;
    assert.ok(cashierHist.some(h => h.sessionId === oldSessionId && h.paidMinor === item1Price));

    const adminOps = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.ok(adminOps.orderHistory.some(h => h.sessionId === oldSessionId && h.paidMinor === item1Price));
    assert.equal(adminOps.profitAndLoss.revenueMinor, item1Price);
    assert.ok(adminOps.profitAndLoss.cogsMinor > 0);
    assert.equal(
      adminOps.profitAndLoss.grossProfitMinor,
      adminOps.profitAndLoss.netRevenueMinor - adminOps.profitAndLoss.cogsMinor - adminOps.profitAndLoss.wasteCostMinor
    );

    ipadSock.disconnect();
    oldPartySock.disconnect();
  });

  test('AT-12: Confirmation page delete permission — phone can delete only its own unstarted order, never another phone order', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');
    const phone1Id = 'device-phone-1';
    const phone2Id = 'device-phone-2';

    const t2 = (await api('/api/table/table-02')).data;
    const sessionId = t2.session;
    const beforeTotal = t2.totalMinor;

    // Phone 1 places 1x Regular fries (7000), Phone 2 places 1x Regular Mint Lemonade (6500)
    assert.equal((await api('/api/table/table-02/orders', {
      method: 'POST',
      body: { sessionId, deviceId: phone1Id, requestId: randomUUID(), items: [{ id: 3, quantity: 1 }] }
    })).status, 204);
    assert.equal((await api('/api/table/table-02/orders', {
      method: 'POST',
      body: { sessionId, deviceId: phone2Id, requestId: randomUUID(), items: [{ id: 15, quantity: 1 }] }
    })).status, 204);

    const afterOrders = (await api('/api/table/table-02')).data;
    const p1Order = afterOrders.orders.find(o => o.device_id === phone1Id);
    const p2Order = afterOrders.orders.find(o => o.device_id === phone2Id);
    assert.ok(p1Order && p2Order);

    // Phone 2 cannot delete Phone 1's order -> 403 Forbidden
    const crossDelete = await api(`/api/table/table-02/orders/${p1Order.id}`, {
      method: 'DELETE',
      body: { sessionId, deviceId: phone2Id }
    });
    assert.equal(crossDelete.status, 403);

    // Phone 1 CAN delete its own unstarted order -> 204 No Content
    const ownDelete = await api(`/api/table/table-02/orders/${p1Order.id}`, {
      method: 'DELETE',
      body: { sessionId, deviceId: phone1Id }
    });
    assert.equal(ownDelete.status, 204);

    const menuPrices = new Map((await api('/api/menu')).data.map(m => [m.id, m.price]));
    const afterDelete = (await api('/api/table/table-02')).data;
    assert.equal(afterDelete.orders.some(o => o.id === p1Order.id), false);
    assert.equal(afterDelete.orders.some(o => o.id === p2Order.id), true);
    assert.equal(afterDelete.totalMinor, beforeTotal + menuPrices.get(15));

    // Once kitchen starts Phone 2's order, Phone 2 can no longer delete it -> 409
    assert.equal((await api(`/api/kitchen/orders/${p2Order.id}`, {
      method: 'POST', token: kitchenToken, body: { action: 'start' }
    })).status, 204);
    const startedDelete = await api(`/api/table/table-02/orders/${p2Order.id}`, {
      method: 'DELETE',
      body: { sessionId, deviceId: phone2Id }
    });
    assert.equal(startedDelete.status, 409);
  });

  test('AT-13: Admin staff JSON 201 fix and staff, table, and login brute-force restrictions', async () => {
    const adminToken = await login('admin', 'admin123');

    // Weak passcodes & reserved usernames rejected
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'Mahmoud Dib', username: 'mahmoud111', role: 'cashier', passcode: '12345' }
    })).status, 400);
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'Mahmoud Dib', username: 'mahmoud111', role: 'cashier', passcode: 'abcdef' }
    })).status, 400);
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'Mahmoud Dib', username: 'mahmoud111', role: 'cashier', passcode: 'mahmoud111' }
    })).status, 400);
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'System User', username: 'system', role: 'cashier', passcode: 'Valid123' }
    })).status, 400);

    // Valid creation returns 201 with valid JSON { ok: true }
    const created = await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'MAHMOUD DIB', username: 'mahmoud111', role: 'cashier', passcode: 'Cashier123' }
    });
    assert.equal(created.status, 201);
    assert.deepEqual(created.data, { ok: true });

    // Reject duplicate full name, duplicate username, or both (case-insensitive)
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'mahmoud dib', username: 'mahmoud222', role: 'cashier', passcode: 'Cashier123' }
    })).status, 409);
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'Other Person', username: 'mahmoud111', role: 'cashier', passcode: 'Cashier123' }
    })).status, 409);
    assert.equal((await api('/api/admin/staff', {
      method: 'POST', token: adminToken,
      body: { name: 'MAHMOUD DIB', username: 'mahmoud111', role: 'cashier', passcode: 'Cashier123' }
    })).status, 409);

    // New cashier can sign in cleanly, and cannot access /api/admin/overview
    const newCashierToken = await login('mahmoud111', 'Cashier123');
    assert.equal((await api('/api/cashier/tables', { token: newCashierToken })).status, 200);
    assert.equal((await api('/api/admin/overview', { token: newCashierToken })).status, 403);

    // Admin cannot disable or demote own active admin account
    const overview = (await api('/api/admin/overview', { token: adminToken })).data;
    const adminRow = overview.staff.find(s => s.username === 'admin');
    assert.equal((await api(`/api/admin/staff/${adminRow.id}`, {
      method: 'PATCH', token: adminToken, body: { role: 'admin', active: false }
    })).status, 409);
    assert.equal((await api(`/api/admin/staff/${adminRow.id}`, {
      method: 'PATCH', token: adminToken, body: { role: 'cashier', active: true }
    })).status, 409);

    // Cannot disable a table that currently has an open session (table-02)
    const table2 = overview.tables.find(t => t.qr_slug === 'table-02');
    assert.equal((await api(`/api/admin/tables/${table2.id}`, {
      method: 'PATCH', token: adminToken, body: { label: table2.label, active: false }
    })).status, 409);

    // Admin cannot delete own active admin account
    assert.equal((await api(`/api/admin/staff/${adminRow.id}`, {
      method: 'DELETE', token: adminToken
    })).status, 409);

    // Soft-delete mahmoud111: disappears from active staff, remains in archivedStaff DB records, blocks access immediately
    const mahmoudRow = overview.staff.find(s => s.username === 'mahmoud111');
    assert.equal((await api(`/api/admin/staff/${mahmoudRow.id}`, {
      method: 'DELETE', token: adminToken
    })).status, 204);
    const afterDeleteOverview = (await api('/api/admin/overview', { token: adminToken })).data;
    assert.equal(afterDeleteOverview.staff.some(s => s.username === 'mahmoud111'), false);
    const archivedRow = afterDeleteOverview.archivedStaff.find(s => s.username === 'mahmoud111');
    assert.ok(archivedRow && archivedRow.deleted_at);
    assert.equal((await api('/api/cashier/tables', { token: newCashierToken })).status, 401);
    assert.equal((await api('/api/staff/login', {
      method: 'POST', body: { username: 'mahmoud111', passcode: 'Cashier123' }
    })).status, 401);

    // Restore soft-deleted account brings it back cleanly
    assert.equal((await api(`/api/admin/staff/${mahmoudRow.id}/restore`, {
      method: 'POST', token: adminToken
    })).status, 204);
    await login('mahmoud111', 'Cashier123');

    // Brute-force login restriction: 5 failures -> 6th attempt returns 429
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await api('/api/staff/login', {
        method: 'POST', body: { username: 'mahmoud111', passcode: `Wrong${i}9` }
      })).status, 401);
    }
    const throttled = await api('/api/staff/login', {
      method: 'POST', body: { username: 'mahmoud111', passcode: 'Cashier123' }
    });
    assert.equal(throttled.status, 429);
  });

  test('AT-14: Admin Pictures, Customer Top Dishes, and Craft Section CRUD sync live', async () => {
    const adminToken = await login('admin', 'admin123');

    // Add a new Craft Base & a new Craft Protein
    const craftBaseRes = await api('/api/admin/menu', {
      method: 'POST', token: adminToken,
      body: {
        category: 'Sandwiches',
        mealRole: 'main',
        craftBase: 'burger',
        name: 'Truffle Brioche Craft Burger',
        description: 'Custom brioche bun ready for proteins',
        size: 'Regular',
        price: 21000,
        calories: 630,
        proteinG: 34,
        fiberG: 3,
        minutes: 9,
        capacity: 5,
        stock: 25,
        imageUrl: '/dish-brisket.jpg',
        pinToTopDishes: true
      }
    });
    assert.equal(craftBaseRes.status, 201);
    const afterPinCfg = (await api('/api/customer-config')).data;
    assert.equal(afterPinCfg.topDishKeys[0], 'truffle-brioche-craft-burger');

    const addonRes = await api('/api/admin/addons', {
      method: 'POST', token: adminToken,
      body: {
        name: 'Grilled Halloumi Strip',
        section: 'protein',
        price: 4200,
        calories: 140,
        proteinG: 14,
        fiberG: 0,
        minutes: 3,
        craftBases: ['burger', 'pizza']
      }
    });
    assert.equal(addonRes.status, 201);

    const addonsList = (await api('/api/addons')).data;
    const newAddon = addonsList.find(a => a.name === 'Grilled Halloumi Strip');
    assert.ok(newAddon && newAddon.section === 'protein' && newAddon.minutes === 3);
    assert.deepEqual(newAddon.craft_bases, ['burger', 'pizza']);

    // Move Craft addon up & Craft base up cleanly
    assert.equal((await api(`/api/admin/addons/${newAddon.id}/move`, {
      method: 'POST', token: adminToken, body: { direction: 'up' }
    })).status, 204);

    // Update Craft addon
    assert.equal((await api(`/api/admin/addons/${newAddon.id}`, {
      method: 'PATCH', token: adminToken,
      body: { name: 'Grilled Halloumi Strip', section: 'protein', price: 4500, calories: 145, proteinG: 15, fiberG: 0, minutes: 4, craftBases: ['burger'], active: true }
    })).status, 204);
    assert.deepEqual((await api('/api/addons')).data.find(a => a.id === newAddon.id).craft_bases, ['burger']);

    // Craft bases isolated across all 6 styles, Main Menu has craft_base === null
    const allMenu = (await api('/api/menu')).data;
    const craftStyles = new Set(allMenu.filter(m => m.craft_base).map(m => m.craft_base));
    for (const style of ['wrap-sandwich', 'burger', 'shawarma', 'noodles-pasta', 'pizza', 'plate']) {
      assert.ok(craftStyles.has(style), `Missing isolated Craft style ${style}`);
    }
    const craftedBurger = allMenu.find(m => m.item_key === 'truffle-brioche-craft-burger');
    assert.ok(craftedBurger && craftedBurger.craft_base === 'burger');
    assert.equal((await api(`/api/admin/menu/${craftedBurger.id}/move`, {
      method: 'POST', token: adminToken, body: { direction: 'up' }
    })).status, 204);

    // Soft-delete addon & restore verifies DB persistence and immediate public removal
    assert.equal((await api(`/api/admin/addons/${newAddon.id}`, { method: 'DELETE', token: adminToken })).status, 204);
    assert.equal((await api('/api/addons')).data.some(a => a.id === newAddon.id), false);
    const overviewAfterDel = (await api('/api/admin/overview', { token: adminToken })).data;
    assert.ok(overviewAfterDel.archivedAddons.some(a => a.id === newAddon.id));
    assert.equal((await api(`/api/admin/addons/${newAddon.id}/restore`, { method: 'POST', token: adminToken })).status, 204);
    assert.equal((await api('/api/addons')).data.some(a => a.id === newAddon.id), true);

    // Place crafted order on table-03 and confirm Kitchen receives durationMinutes, addon duration (+4), exact grams & craftBase
    const kitchenToken = await login('kitchen', 'kitchen123');
    const t3 = (await api('/api/table/table-03')).data;
    assert.equal((await api('/api/table/table-03/orders', {
      method: 'POST',
      body: {
        sessionId: t3.session,
        requestId: randomUUID(),
        items: [{ id: craftedBurger.id, quantity: 1, addonSelections: [{ id: newAddon.id, grams: 150 }] }]
      }
    })).status, 204);

    const kitchenTickets = (await api('/api/kitchen/orders', { token: kitchenToken })).data;
    const craftTicket = kitchenTickets.find(o => o.items.some(i => i.name === 'Truffle Brioche Craft Burger'));
    assert.ok(craftTicket);
    assert.equal(craftTicket.estimate_minutes, 9 + 4);
    assert.equal(craftTicket.items[0].durationMinutes, 9);
    assert.equal(craftTicket.items[0].craftBase, 'burger');
    assert.match(craftTicket.items[0].addonsSummary, /Grilled Halloumi Strip \(150g\)/);

    // Change Customer Dashboard Top Dishes (unlimited choices, e.g. 10 dishes)
    const desiredTop = [
      'pepperoni-pizza',
      'brisket-melt',
      'margherita-pizza',
      'chicken-sandwich',
      'crispy-fries',
      'halloumi-bites',
      'garlic-focaccia',
      'herb-salad',
      'mint-lemonade',
      'peach-iced-tea'
    ];
    const topRes = await api('/api/admin/top-dishes', {
      method: 'PUT', token: adminToken,
      body: { itemKeys: desiredTop }
    });
    assert.equal(topRes.status, 200);
    assert.deepEqual(topRes.data.topDishKeys, desiredTop);

    // Update Pictures (hero + category + dish)
    const imgRes = await api('/api/admin/images', {
      method: 'PUT', token: adminToken,
      body: {
        hero: '/dish-pepperoni.jpg',
        categories: { Pizza: '/dish-pepperoni.jpg' },
        items: { 'pepperoni-pizza': '/dish-focaccia.jpg' }
      }
    });
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.data.images.hero, '/dish-pepperoni.jpg');
    assert.equal(imgRes.data.images.items['pepperoni-pizza'], '/dish-focaccia.jpg');

    // Public customer config reflects Top Dishes & Pictures
    const cfg = (await api('/api/customer-config')).data;
    assert.deepEqual(cfg.topDishKeys, desiredTop);
    assert.equal(cfg.images.hero, '/dish-pepperoni.jpg');
    assert.equal(cfg.images.items['pepperoni-pizza'], '/dish-focaccia.jpg');

    // Sync Top Ordered selects the top 10 active main-menu dishes by sold quantity cleanly
    const syncedRes = await api('/api/admin/top-dishes/sync-ordered', { method: 'POST', token: adminToken });
    assert.equal(syncedRes.status, 200);
    assert.equal(syncedRes.data.topDishKeys.length, 10);

    // Edit menu variant (name, description, price, photo) & clear custom photo override cleanly
    const menuListAfter = (await api('/api/menu')).data;
    const pepVariant = menuListAfter.find(v => v.item_key === 'pepperoni-pizza');
    assert.ok(pepVariant);
    const editPepRes = await api(`/api/admin/menu/${pepVariant.id}`, {
      method: 'PATCH', token: adminToken,
      body: {
        category: pepVariant.category,
        mealRole: pepVariant.meal_role,
        name: 'Herb Pepperoni Royale',
        description: 'Updated wood-fired pepperoni description',
        size: pepVariant.size,
        price: 71500,
        calories: pepVariant.calories,
        proteinG: pepVariant.protein_g,
        fiberG: pepVariant.fiber_g,
        minutes: pepVariant.minutes,
        capacity: pepVariant.capacity,
        active: true,
        imageUrl: '/dish-brisket.jpg'
      }
    });
    assert.equal(editPepRes.status, 204);
    const cfgAfterEdit = (await api('/api/customer-config')).data;
    assert.equal(cfgAfterEdit.images.items['pepperoni-pizza'], '/dish-brisket.jpg');
    const clearImgRes = await api(`/api/admin/menu/${pepVariant.id}`, {
      method: 'PATCH', token: adminToken,
      body: {
        category: pepVariant.category,
        mealRole: pepVariant.meal_role,
        name: 'Herb Pepperoni Royale',
        description: 'Updated wood-fired pepperoni description',
        size: pepVariant.size,
        price: 71500,
        calories: pepVariant.calories,
        proteinG: pepVariant.protein_g,
        fiberG: pepVariant.fiber_g,
        minutes: pepVariant.minutes,
        capacity: pepVariant.capacity,
        active: true,
        imageUrl: ''
      }
    });
    assert.equal(clearImgRes.status, 204);
    const cfgAfterClear = (await api('/api/customer-config')).data;
    assert.notEqual(cfgAfterClear.images.items['pepperoni-pizza'], '/dish-brisket.jpg');

    // Edit craft ingredient (name, section, price, craftBases)
    const editAddonRes = await api(`/api/admin/addons/${newAddon.id}`, {
      method: 'PATCH', token: adminToken,
      body: {
        name: 'Charred Halloumi Strips',
        section: 'cheese',
        price: 4950,
        calories: 155,
        proteinG: 15,
        fiberG: 0,
        minutes: 2,
        craftBases: ['burger', 'pizza', 'plate'],
        active: true
      }
    });
    assert.equal(editAddonRes.status, 204);
    const updatedAddon = (await api('/api/addons')).data.find(a => a.id === newAddon.id);
    assert.equal(updatedAddon.name, 'Charred Halloumi Strips');
    assert.equal(updatedAddon.section, 'cheese');
    assert.equal(updatedAddon.price, 4950);
    assert.deepEqual(updatedAddon.craft_bases, ['burger', 'pizza', 'plate']);

    // Updating a Category cover photo (without sending items) preserves individual dish photos and never bleeds into dishes
    const drinkBeforeCfg = (await api('/api/customer-config')).data;
    const drinkCoverRes = await api('/api/admin/images', {
      method: 'PUT', token: adminToken,
      body: {
        categories: { ...drinkBeforeCfg.images.categories, Drinks: '/dish-focaccia.jpg' }
      }
    });
    assert.equal(drinkCoverRes.status, 200);
    const drinkAfterCfg = (await api('/api/customer-config')).data;
    assert.equal(drinkAfterCfg.images.categories.Drinks, '/dish-focaccia.jpg');
    assert.equal(drinkAfterCfg.images.items['pepperoni-pizza'], drinkBeforeCfg.images.items['pepperoni-pizza']);
    assert.equal(
      resolveItemImage(drinkAfterCfg.images, { id: 999999, category: 'Drinks', item_key: 'coca-cola-classic' }),
      '/section-drinks.jpg'
    );
    assert.equal(
      resolveItemImage(drinkAfterCfg.images, { id: 999999, category: 'Drinks', item_key: 'unmapped-new-drink' }),
      drinkAfterCfg.images.defaultItem
    );
  });

  test('AT-15: Dynamic Main Menu categories, Craft styles, and Ingredient sections CRUD + soft-archive', async () => {
    const adminToken = await login('admin', 'admin123');

    // Add new Main Menu category, Craft style, and Ingredient section
    const catRes = await api('/api/admin/categories', {
      method: 'POST', token: adminToken,
      body: { kind: 'menu_category', label: 'Desserts', blurb: 'Sweet finishes', defaultRole: 'extra' }
    });
    assert.equal(catRes.status, 201);
    const dessertsCat = catRes.data;

    const styleRes = await api('/api/admin/categories', {
      method: 'POST', token: adminToken,
      body: { kind: 'craft_base', label: 'Taco Shells', defaultCategory: 'Sandwiches' }
    });
    assert.equal(styleRes.status, 201);
    const tacoStyle = styleRes.data;

    const secRes = await api('/api/admin/categories', {
      method: 'POST', token: adminToken,
      body: { kind: 'addon_section', label: 'Salsas' }
    });
    assert.equal(secRes.status, 201);
    const salsaSec = secRes.data;

    // Customer config exposes all three live immediately (even before items are added) with Cache-Control: no-store
    const cfgRawRes = await fetch(`${API_BASE}/api/customer-config`);
    assert.equal(cfgRawRes.status, 200);
    assert.equal(cfgRawRes.headers.get('cache-control'), 'no-store');
    const cfg1 = await cfgRawRes.json();
    assert.ok(cfg1.categories.some(c => c.key === 'Desserts'));
    assert.ok(cfg1.craftStyles.some(s => s.key === tacoStyle.key));
    assert.ok(cfg1.addonSections.some(s => s.key === salsaSec.key));

    // Customer hub views must never hide newly added empty styles or categories
    const mealBuilderSrc = readFileSync(new URL('../src/features/customer/MealBuilder.tsx', import.meta.url), 'utf8');
    const menuViewSrc = readFileSync(new URL('../src/features/customer/MenuView.tsx', import.meta.url), 'utf8');
    assert.ok(!mealBuilderSrc.includes('if (!list.length) return null;'));
    assert.ok(!menuViewSrc.includes('if (!list.length) return null;'));

    // Create dish in new Desserts category (verifies DB CHECK drop) + Craft base & addon in new style/section
    assert.equal((await api('/api/admin/menu', {
      method: 'POST', token: adminToken,
      body: {
        category: 'Desserts', mealRole: 'extra', name: 'Pistachio Baklava',
        description: 'Crisp filo with roasted pistachio', size: 'Regular',
        price: 14500, calories: 410, proteinG: 8, fiberG: 3, minutes: 3, capacity: 6, stock: 20
      }
    })).status, 201);

    assert.equal((await api('/api/admin/menu', {
      method: 'POST', token: adminToken,
      body: {
        category: 'Sandwiches', mealRole: 'main', craftBase: tacoStyle.key, name: 'Warm Corn Tacos',
        description: 'Three warm corn shells', size: 'Regular',
        price: 16000, calories: 380, proteinG: 10, fiberG: 5, minutes: 6, capacity: 5, stock: 25
      }
    })).status, 201);

    assert.equal((await api('/api/admin/addons', {
      method: 'POST', token: adminToken,
      body: {
        name: 'Roasted Tomatillo Salsa', section: salsaSec.key, price: 2000,
        calories: 30, proteinG: 1, fiberG: 2, minutes: 0, craftBases: [tacoStyle.key]
      }
    })).status, 201);

    // Deleting category/style/section while active items exist returns 409
    assert.equal((await api(`/api/admin/categories/${dessertsCat.id}`, { method: 'DELETE', token: adminToken })).status, 409);
    assert.equal((await api(`/api/admin/categories/${tacoStyle.id}`, { method: 'DELETE', token: adminToken })).status, 409);
    assert.equal((await api(`/api/admin/categories/${salsaSec.id}`, { method: 'DELETE', token: adminToken })).status, 409);

    // Move category up works cleanly
    assert.equal((await api(`/api/admin/categories/${dessertsCat.id}/move`, {
      method: 'POST', token: adminToken, body: { direction: 'up' }
    })).status, 204);

    // Delete active items using Desserts / Taco Shells / Salsas, then soft-delete categories & verify restore
    const menuNow = (await api('/api/menu')).data;
    const baklava = menuNow.find(m => m.name === 'Pistachio Baklava');
    const tacos = menuNow.find(m => m.name === 'Warm Corn Tacos');
    const salsa = (await api('/api/addons')).data.find(a => a.name === 'Roasted Tomatillo Salsa');
    assert.equal((await api(`/api/admin/menu/${baklava.id}`, { method: 'DELETE', token: adminToken })).status, 204);
    assert.equal((await api(`/api/admin/menu/${tacos.id}`, { method: 'DELETE', token: adminToken })).status, 204);
    assert.equal((await api(`/api/admin/addons/${salsa.id}`, { method: 'DELETE', token: adminToken })).status, 204);

    assert.equal((await api(`/api/admin/categories/${dessertsCat.id}`, { method: 'DELETE', token: adminToken })).status, 204);
    assert.equal((await api(`/api/admin/categories/${tacoStyle.id}`, { method: 'DELETE', token: adminToken })).status, 204);
    assert.equal((await api(`/api/admin/categories/${salsaSec.id}`, { method: 'DELETE', token: adminToken })).status, 204);

    const cfgAfterDel = (await api('/api/customer-config')).data;
    assert.equal(cfgAfterDel.categories.some(c => c.id === dessertsCat.id), false);

    const ovAfterDel = (await api('/api/admin/overview', { token: adminToken })).data;
    assert.ok(ovAfterDel.archivedCategories.some(c => c.id === dessertsCat.id));

    assert.equal((await api(`/api/admin/categories/${dessertsCat.id}/restore`, { method: 'POST', token: adminToken })).status, 204);
    const cfgAfterRestore = (await api('/api/customer-config')).data;
    assert.ok(cfgAfterRestore.categories.some(c => c.id === dessertsCat.id));
  });

  test('AT-16: Administration raw supplies & product types, plus Kitchen and Admin Out-of-Stock control', async () => {
    const dirToken = await login('director', 'director123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const adminToken = await login('admin', 'admin123');

    // Administration Inventory lists only raw supplies (Chicken Breast 30 kg, Vegetables, Fruits), never menu variants
    const ops1 = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.ok(ops1.inventory.length >= 10);
    assert.ok(ops1.inventory.every(i => i.variant_id === null));
    const chicken = ops1.inventory.find(i => i.name === 'Chicken Breast');
    assert.ok(chicken && chicken.storage_quantity > 0 && chicken.storage_quantity <= 30 && chicken.unit === 'kg' && chicken.product_type === 'Proteins & Meat');
    assert.ok(ops1.inventory.some(i => i.product_type === 'Vegetables'));
    assert.ok(ops1.inventory.some(i => i.product_type === 'Fruits'));

    // Administration can add a Product Type and register a new raw supply inside it
    const typeRes = await api('/api/administration/product-types', {
      method: 'POST', token: dirToken, body: { label: 'Seafood' }
    });
    assert.equal(typeRes.status, 201);
    const seafoodType = typeRes.data;

    const addSupply = await api('/api/administration/inventory', {
      method: 'POST', token: dirToken,
      body: { name: 'Fresh Salmon Fillet', productType: seafoodType.key, unit: 'kg', storageQuantity: 12, reorderLevel: 4 }
    });
    assert.equal(addSupply.status, 201);

    const ops2 = (await api('/api/administration/overview', { token: dirToken })).data;
    const salmon = ops2.inventory.find(i => i.name === 'Fresh Salmon Fillet');
    assert.ok(salmon && salmon.storage_quantity === 12 && salmon.product_type === 'Seafood');

    // Cannot delete product type while active supply exists -> 409; rename & move work cleanly
    assert.equal((await api(`/api/administration/product-types/${seafoodType.id}`, { method: 'DELETE', token: dirToken })).status, 409);
    assert.equal((await api(`/api/administration/product-types/${seafoodType.id}/move`, {
      method: 'POST', token: dirToken, body: { direction: 'up' }
    })).status, 204);
    assert.equal((await api(`/api/administration/product-types/${seafoodType.id}`, {
      method: 'PATCH', token: dirToken, body: { label: 'Fresh Seafood' }
    })).status, 204);
    assert.equal((await api('/api/administration/overview', { token: dirToken })).data.inventory.find(i => i.id === salmon.id).product_type, 'Fresh Seafood');

    // Kitchen and Admin can mark plates/meals & Craft ingredients Out of Stock and Back in Stock
    const availRes = await api('/api/staff/availability', { token: kitchenToken });
    assert.equal(availRes.status, 200);
    const targetVariant = availRes.data.variants.find(v => v.item_key === 'herb-salad');
    assert.ok(targetVariant);

    assert.equal((await api(`/api/staff/availability/variant/${targetVariant.id}`, {
      method: 'PATCH', token: kitchenToken, body: { inStock: false }
    })).status, 204);
    assert.equal((await api('/api/menu')).data.find(m => m.id === targetVariant.id).stock, 0);

    // Admin restores it back in stock
    assert.equal((await api(`/api/staff/availability/variant/${targetVariant.id}`, {
      method: 'PATCH', token: adminToken, body: { inStock: true, stock: 18 }
    })).status, 204);
    assert.equal((await api('/api/menu')).data.find(m => m.id === targetVariant.id).stock, 18);

    // Kitchen toggles a Craft ingredient Out of Stock & back Available
    const targetAddon = availRes.data.addons[0];
    assert.ok(targetAddon);
    assert.equal((await api(`/api/staff/availability/addon/${targetAddon.id}`, {
      method: 'PATCH', token: kitchenToken, body: { active: false }
    })).status, 204);
    assert.equal((await api('/api/addons')).data.some(a => a.id === targetAddon.id), false);

    assert.equal((await api(`/api/staff/availability/addon/${targetAddon.id}`, {
      method: 'PATCH', token: kitchenToken, body: { active: true }
    })).status, 204);
    assert.equal((await api('/api/addons')).data.some(a => a.id === targetAddon.id), true);
  });

  test('AT-17: Detailed itemized session bill endpoint for Administration and Cashier', async () => {
    const dirToken = await login('director', 'director123');
    const cashierToken = await login('cashier', 'cashier123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const adminToken = await login('admin', 'admin123');

    const hist = await api('/api/cashier/history', { token: cashierToken });
    assert.equal(hist.status, 200);
    assert.ok(Array.isArray(hist.data) && hist.data.length > 0);
    const closed = hist.data[0];

    // Administration and Cashier can fetch full itemized session bill details
    const dirBill = await api(`/api/staff/sessions/${closed.sessionId}`, { token: dirToken });
    assert.equal(dirBill.status, 200);
    assert.equal(dirBill.data.sessionId, closed.sessionId);
    assert.equal(dirBill.data.tableLabel, closed.tableLabel);
    assert.equal(dirBill.data.totalMinor, closed.totalMinor);
    assert.equal(dirBill.data.paidMinor, closed.paidMinor);
    assert.ok(Array.isArray(dirBill.data.orders) && dirBill.data.orders.length > 0);
    assert.ok(Array.isArray(dirBill.data.orders[0].items) && dirBill.data.orders[0].items.length > 0);
    assert.ok(typeof dirBill.data.orders[0].items[0].name === 'string');
    assert.ok(typeof dirBill.data.orders[0].items[0].lineTotalMinor === 'number');
    assert.ok(Array.isArray(dirBill.data.payments) && dirBill.data.payments.length > 0);
    assert.ok(typeof dirBill.data.payments[0].method === 'string');

    const cashierBill = await api(`/api/staff/sessions/${closed.sessionId}`, { token: cashierToken });
    assert.equal(cashierBill.status, 200);
    assert.equal(cashierBill.data.orders.length, dirBill.data.orders.length);

    // Kitchen, Admin, invalid ID, and missing session are rejected cleanly
    assert.equal((await api(`/api/staff/sessions/${closed.sessionId}`, { token: kitchenToken })).status, 403);
    assert.equal((await api(`/api/staff/sessions/${closed.sessionId}`, { token: adminToken })).status, 403);
    assert.equal((await api('/api/staff/sessions/abc', { token: dirToken })).status, 400);
    assert.equal((await api('/api/staff/sessions/999999', { token: dirToken })).status, 404);
  });

  test('AT-18: Kitchen takes raw supplies from storage and informs Administration', async () => {
    const dirToken = await login('director', 'director123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');

    // Administration adds Fresh Tomatoes (25 kg) in Vegetables
    assert.equal((await api('/api/administration/inventory', {
      method: 'POST',
      token: dirToken,
      body: { name: 'Fresh Tomatoes', productType: 'Vegetables', unit: 'kg', storageQuantity: 25, reorderLevel: 5 }
    })).status, 201);

    // Kitchen lists raw supplies & sees Fresh Tomatoes
    const kSuppliesRes = await api('/api/kitchen/supplies', { token: kitchenToken });
    assert.equal(kSuppliesRes.status, 200);
    const tomatoes = kSuppliesRes.data.supplies.find(s => s.name === 'Fresh Tomatoes');
    assert.ok(tomatoes && tomatoes.storage_quantity === 25 && tomatoes.unit === 'kg');

    // Non-kitchen role cannot report kitchen take
    assert.equal((await api('/api/kitchen/supplies', { token: cashierToken })).status, 403);
    assert.equal((await api(`/api/kitchen/supplies/${tomatoes.id}/take`, {
      method: 'POST', token: cashierToken, body: { quantity: 5 }
    })).status, 403);

    // Over-taking beyond storage fails cleanly with 409
    assert.equal((await api(`/api/kitchen/supplies/${tomatoes.id}/take`, {
      method: 'POST', token: kitchenToken, body: { quantity: 100 }
    })).status, 409);

    // Kitchen reports taking 5 kg of Fresh Tomatoes
    const takeRes = await api(`/api/kitchen/supplies/${tomatoes.id}/take`, {
      method: 'POST',
      token: kitchenToken,
      body: { quantity: 5, reason: 'Morning salad prep' }
    });
    assert.equal(takeRes.status, 201);
    assert.equal(takeRes.data.remainingQuantity, 20);

    // Administration immediately sees reduced storage (20 kg) + unacknowledged kitchen alert + audit movement
    const adminOps = (await api('/api/administration/overview', { token: dirToken })).data;
    const updatedTomatoes = adminOps.inventory.find(i => i.id === tomatoes.id);
    assert.ok(updatedTomatoes && updatedTomatoes.storage_quantity === 20);
    const alert = adminOps.kitchenAlerts.find(a => a.item_name === 'Fresh Tomatoes' && a.quantity_taken === 5);
    assert.ok(alert && alert.remaining_quantity === 20 && alert.reason === 'Morning salad prep');
    assert.ok(adminOps.movements.some(m => m.id === alert.id && m.storage_delta === -5 && m.performed_by === 'kitchen'));

    // Administration acknowledges the alert -> clears from kitchenAlerts
    assert.equal((await api('/api/administration/kitchen-alerts/acknowledge', {
      method: 'POST', token: dirToken, body: { movementId: alert.id }
    })).status, 204);
    const afterAck = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.equal(afterAck.kitchenAlerts.some(a => a.id === alert.id), false);
  });

  test('AT-19: Online payment closes session without cashier permission and renews QR directly', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');

    const startIpad = (await api('/api/ipad/table-02')).data;
    const oldQr = startIpad.currentQrToken;

    const ipadSock = await connectSocket();
    const guestSock = await connectSocket();
    assert.equal((await emitAck(ipadSock, 'subscribe:ipad', 'table-02')).ok, true);
    assert.equal((await emitAck(guestSock, 'subscribe:table', oldQr)).ok, true);

    // Guest places order on Table 02 -> creates session
    assert.equal((await api(`/api/table/${oldQr}/orders`, {
      method: 'POST',
      body: { sessionId: null, requestId: randomUUID(), items: [{ id: 1, quantity: 1 }] }
    })).status, 204);
    const activeSessionId = (await api(`/api/table/${oldQr}`)).data.session;
    assert.ok(activeSessionId);

    // Kitchen finishes all pending orders on Table 02
    const t2Orders = (await api('/api/kitchen/orders', { token: kitchenToken })).data.filter(o => o.qr_slug === 'table-02' && !o.ready_at);
    assert.ok(t2Orders.length > 0);
    for (const o of t2Orders) {
      if (!o.started_at) {
        assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      }
      assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }

    // Customer pays online directly -> closes session WITHOUT cashier click and renews QR immediately
    const waitIpad = waitForEvent(ipadSock, 'ipad:changed');
    const waitExpired = waitForEvent(guestSock, 'qr:expired');
    const payRes = await api(`/api/table/${oldQr}/apple-pay-demo`, {
      method: 'POST',
      body: { sessionId: activeSessionId }
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.closed, true);
    assert.equal(payRes.data.replacementQrToken, undefined);

    const [, expiredPayload] = await Promise.all([waitIpad, waitExpired]);
    assert.equal(expiredPayload, undefined);

    // Table tablet (/ipad/table-02) immediately updated to renewedQr for new customers to scan
    const renewedIpad = (await api('/api/ipad/table-02')).data;
    const renewedQr = renewedIpad.currentQrToken;
    assert.ok(renewedQr && renewedQr !== oldQr);

    // Old QR returns 410 without exposing renewedQr, so only the restaurant tablet shows the new QR
    const oldCheck = await api(`/api/table/${oldQr}`);
    assert.equal(oldCheck.status, 410);
    assert.equal(oldCheck.data.expired, true);
    assert.equal(oldCheck.data.replacementQrToken, undefined);

    // Closed session appears in Cashier history immediately without manual cashier close
    const hist = (await api('/api/cashier/history', { token: cashierToken })).data;
    assert.ok(hist.some(h => h.sessionId === activeSessionId));

    // Renewed QR starts fresh ready for next guest with no session
    const nextGuest = (await api(`/api/table/${renewedQr}`)).data;
    assert.equal(nextGuest.session, null);
    assert.equal(nextGuest.totalMinor, 0);

    ipadSock.disconnect();
    guestSock.disconnect();
  });

  test('AT-20: Catalog cache serves HITs and invalidates immediately on stock or menu changes', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');

    // Prime caches (prior tests may have already hit them, so second read must always be HIT)
    await api('/api/menu');
    const menuHit = await api('/api/menu');
    assert.equal(menuHit.status, 200);
    assert.equal(menuHit.headers.get('x-cache'), 'HIT');

    await api('/api/addons');
    const addonsHit = await api('/api/addons');
    assert.equal(addonsHit.status, 200);
    assert.equal(addonsHit.headers.get('x-cache'), 'HIT');

    await api('/api/customer-config');
    const cfgHit = await api('/api/customer-config');
    assert.equal(cfgHit.status, 200);
    assert.equal(cfgHit.headers.get('x-cache'), 'HIT');

    // Mutate variant stock from Kitchen -> immediately invalidates cache (next fetch is MISS with new stock)
    const sample = menuHit.data.find(m => m.stock > 0);
    assert.ok(sample);
    const prevStock = sample.stock;
    assert.equal((await api(`/api/staff/availability/variant/${sample.id}`, {
      method: 'PATCH', token: kitchenToken, body: { inStock: false }
    })).status, 204);

    const afterOut = await api('/api/menu');
    assert.equal(afterOut.headers.get('x-cache'), 'MISS');
    assert.equal(afterOut.data.find(m => m.id === sample.id).stock, 0);

    // Subsequent fetch hits cache again cleanly
    assert.equal((await api('/api/menu')).headers.get('x-cache'), 'HIT');

    // Restore stock back
    assert.equal((await api(`/api/staff/availability/variant/${sample.id}`, {
      method: 'PATCH', token: kitchenToken, body: { inStock: true, stock: prevStock }
    })).status, 204);
    assert.equal((await api('/api/menu')).headers.get('x-cache'), 'MISS');
    assert.equal((await api('/api/menu')).data.find(m => m.id === sample.id).stock, prevStock);
  });

  test('AT-21: Recipes auto-deduct raw supplies when the kitchen starts an order, never blocking on shortfall', async () => {
    const dirToken = await login('director', 'director123');
    const adminToken = await login('admin', 'admin123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');

    // Administration registers two raw supplies (decimal quantities are supported)
    for (const body of [
      { name: 'Recipe Test Chicken', productType: 'Proteins & Meat', unit: 'kg', storageQuantity: 10, reorderLevel: 2 },
      { name: 'Recipe Test Spice', productType: 'Dry Goods & Breads', unit: 'kg', storageQuantity: 0.1, reorderLevel: 0 }
    ]) {
      assert.equal((await api('/api/administration/inventory', { method: 'POST', token: dirToken, body })).status, 201);
    }
    const overview1 = await api('/api/recipes', { token: dirToken });
    assert.equal(overview1.status, 200);
    const chicken = overview1.data.supplies.find(s => s.name === 'Recipe Test Chicken');
    const spice = overview1.data.supplies.find(s => s.name === 'Recipe Test Spice');
    assert.ok(chicken && spice);
    assert.equal(chicken.storage_quantity, 10);
    assert.equal(spice.storage_quantity, 0.1);

    // Only Administration may read or edit recipes
    assert.equal((await api('/api/recipes', { token: adminToken })).status, 403);
    assert.equal((await api('/api/recipes', { token: kitchenToken })).status, 403);
    assert.equal((await api('/api/recipes', { token: cashierToken })).status, 403);
    assert.equal((await api('/api/recipes')).status, 401);

    const dish = (await api('/api/menu')).data.find(m => m.stock >= 6 && !m.craft_base);
    const protein = (await api('/api/addons')).data.find(a => a.section === 'protein');
    assert.ok(dish && protein);

    const putRecipe = (kind, id, lines, token = dirToken) =>
      api(`/api/recipes/${kind}/${id}`, { method: 'PUT', token, body: { lines } });

    // Validation: zero quantity, duplicate supply, unknown supply, unknown dish, wrong role
    assert.equal((await putRecipe('variant', dish.id, [{ inventoryItemId: chicken.id, quantity: 0 }])).status, 400);
    assert.equal((await putRecipe('variant', dish.id, [
      { inventoryItemId: chicken.id, quantity: 0.1 },
      { inventoryItemId: chicken.id, quantity: 0.2 }
    ])).status, 400);
    assert.equal((await putRecipe('variant', dish.id, [{ inventoryItemId: '999999', quantity: 0.1 }])).status, 404);
    assert.equal((await putRecipe('variant', 999999, [])).status, 404);
    assert.equal((await putRecipe('variant', dish.id, [{ inventoryItemId: chicken.id, quantity: 0.1 }], adminToken)).status, 403);
    assert.equal((await putRecipe('variant', dish.id, [{ inventoryItemId: chicken.id, quantity: 0.1 }], kitchenToken)).status, 403);

    // Dish uses 0.15 kg per portion; a protein ingredient serving (100 g) uses 0.1 kg
    assert.equal((await putRecipe('variant', dish.id, [{ inventoryItemId: chicken.id, quantity: 0.15 }])).status, 204);
    assert.equal((await putRecipe('addon', protein.id, [{ inventoryItemId: chicken.id, quantity: 0.1 }])).status, 204);
    const overview2 = (await api('/api/recipes', { token: dirToken })).data;
    assert.equal(overview2.lines.filter(l => l.variantId === dish.id).length, 1);
    assert.equal(overview2.lines.find(l => l.addonId === protein.id).quantity, 0.1);

    const slug = 'table-02';
    async function placeOrder(items, deviceId = 'recipe-test-device') {
      const qr = (await api(`/api/ipad/${slug}`)).data.currentQrToken;
      const state = (await api(`/api/table/${qr}`)).data;
      const before = new Set((await api('/api/kitchen/orders', { token: kitchenToken })).data.map(o => String(o.id)));
      const res = await api(`/api/table/${qr}/orders`, {
        method: 'POST',
        body: { sessionId: state.session, requestId: randomUUID(), deviceId, items }
      });
      assert.equal(res.status, 204);
      const created = (await api('/api/kitchen/orders', { token: kitchenToken })).data
        .find(o => o.qr_slug === slug && !before.has(String(o.id)));
      assert.ok(created);
      const session = (await api(`/api/table/${qr}`)).data.session;
      return { qr, orderId: String(created.id), session, deviceId };
    }
    const startOrder = orderId =>
      api(`/api/kitchen/orders/${orderId}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } });
    const storageOf = async supplyId =>
      (await api('/api/recipes', { token: dirToken })).data.supplies.find(s => s.id === supplyId).storage_quantity;

    // A guest deleting an unstarted order that carries ingredient selections still works (cascade) and deducts nothing
    const doomed = await placeOrder([{ id: dish.id, quantity: 1, addonSelections: [{ id: protein.id, grams: 100 }] }]);
    assert.equal((await api(`/api/table/${doomed.qr}/orders/${doomed.orderId}`, {
      method: 'DELETE', body: { sessionId: doomed.session, deviceId: doomed.deviceId }
    })).status, 204);
    assert.equal(await storageOf(chicken.id), 10);

    // 2 dishes (0.15 kg each) + 200 g protein on each (2 servings x 0.1 kg x 2 dishes) = 0.7 kg
    const first = await placeOrder([{ id: dish.id, quantity: 2, addonSelections: [{ id: protein.id, grams: 200 }] }]);
    assert.equal(await storageOf(chicken.id), 10, 'nothing is deducted before the kitchen starts');
    assert.equal((await startOrder(first.orderId)).status, 204);
    assert.equal(await storageOf(chicken.id), 9.3);

    const ops = (await api('/api/administration/overview', { token: dirToken })).data;
    const usage = ops.movements.find(m =>
      m.item_name === 'Recipe Test Chicken' && m.movement_type === 'order_deduction'
    );
    assert.ok(usage);
    assert.equal(usage.storage_delta, -0.7);
    assert.equal(usage.performed_by, 'kitchen');
    assert.ok(usage.reason.includes(`Order #${first.orderId}`));
    assert.equal(ops.inventory.find(i => i.id === chicken.id).storage_quantity, 9.3);

    // Retrying "start" never deducts twice
    assert.equal((await startOrder(first.orderId)).status, 204);
    assert.equal(await storageOf(chicken.id), 9.3);

    // Shortfall: spice needs 0.2 kg per portion but only 0.1 kg is left -> kitchen is NOT blocked, shortfall is recorded
    assert.equal((await putRecipe('variant', dish.id, [
      { inventoryItemId: chicken.id, quantity: 0.15 },
      { inventoryItemId: spice.id, quantity: 0.2 }
    ])).status, 204);
    const second = await placeOrder([{ id: dish.id, quantity: 1 }]);
    assert.equal((await startOrder(second.orderId)).status, 204);
    assert.equal(await storageOf(chicken.id), 9.15);
    assert.equal(await storageOf(spice.id), 0);
    const ops2 = (await api('/api/administration/overview', { token: dirToken })).data;
    const shortage = ops2.movements.find(m =>
      m.item_name === 'Recipe Test Spice' && m.movement_type === 'order_deduction'
    );
    assert.ok(shortage);
    assert.equal(shortage.storage_delta, -0.1);
    assert.ok(shortage.reason.includes('short by 0.1 kg'));

    // Clearing a recipe stops deductions for that dish
    assert.equal((await putRecipe('variant', dish.id, [])).status, 204);
    assert.equal((await api('/api/recipes', { token: dirToken })).data.lines.some(l => l.variantId === dish.id), false);
    const third = await placeOrder([{ id: dish.id, quantity: 1 }]);
    assert.equal((await startOrder(third.orderId)).status, 204);
    assert.equal(await storageOf(chicken.id), 9.15);
  });

  test('AT-22: Administration editable Tax, Service Charge, Cover Fee, Tax-Free mode, and per-session exemptions', async () => {
    const dirToken = await login('director', 'director123');
    const cashierToken = await login('cashier', 'cashier123');
    const adminToken = await login('admin', 'admin123');
    const kitchenToken = await login('kitchen', 'kitchen123');

    // Record closed session history before changing tax so we verify closed bills never mutate retroactively
    const beforeHist = (await api('/api/cashier/history', { token: cashierToken })).data;
    assert.ok(beforeHist.length > 0);
    const closedSnap = beforeHist[0];

    // Role enforcement on global billing settings
    assert.equal((await api('/api/administration/billing-settings', {
      method: 'PUT', token: adminToken, body: { taxMode: 'exclusive', taxRatePct: 10 }
    })).status, 403);
    assert.equal((await api('/api/administration/billing-settings', {
      method: 'PUT', token: cashierToken, body: { taxMode: 'exclusive', taxRatePct: 10 }
    })).status, 403);

    // Administration sets +10% KDV (exclusive), +5% Service charge, +20.00 TRY cover fee (2000 minor)
    const setRes = await api('/api/administration/billing-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        taxMode: 'exclusive',
        taxLabel: 'KDV',
        taxRatePct: 10,
        serviceLabel: 'Service charge',
        serviceChargePct: 5,
        coverFeeMinor: 2000
      }
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.data.billingSettings.taxMode, 'exclusive');
    assert.equal(setRes.data.billingSettings.taxRatePct, 10);

    // Closed historical session total remains unchanged
    const afterHist = (await api('/api/cashier/history', { token: cashierToken })).data;
    assert.equal(afterHist.find(h => h.sessionId === closedSnap.sessionId).totalMinor, closedSnap.totalMinor);

    // Open an order on Table 03
    const t3Qr = (await api('/api/ipad/table-03')).data.currentQrToken;
    const t3Before = (await api(`/api/table/${t3Qr}`)).data;
    const menuItem = (await api('/api/menu')).data.find(m => m.stock >= 5 && m.price > 0);
    assert.ok(menuItem);
    assert.equal((await api(`/api/table/${t3Qr}/orders`, {
      method: 'POST',
      body: { sessionId: t3Before.session, requestId: randomUUID(), items: [{ id: menuItem.id, quantity: 2 }] }
    })).status, 204);

    const t3State = (await api(`/api/table/${t3Qr}`)).data;
    const sub = t3State.billing.subtotalMinor;
    const expectedTax = Math.round(sub * 0.10);
    const expectedSvc = Math.round(sub * 0.05);
    assert.equal(t3State.billing.taxMode, 'exclusive');
    assert.equal(t3State.billing.taxMinor, expectedTax);
    assert.equal(t3State.billing.serviceMinor, expectedSvc);
    assert.equal(t3State.billing.coverFeeMinor, 2000);
    assert.equal(t3State.totalMinor, sub + expectedTax + expectedSvc + 2000);

    // Cashier & detailed bill endpoint see the exact same tax + fee breakdown
    const cashierT3 = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-03');
    assert.equal(cashierT3.totalMinor, t3State.totalMinor);
    assert.equal(cashierT3.billing.taxMinor, expectedTax);

    const billDetails = (await api(`/api/staff/sessions/${t3State.session}`, { token: dirToken })).data;
    assert.equal(billDetails.totalMinor, t3State.totalMinor);
    assert.equal(billDetails.billing.taxMinor, expectedTax);

    // Switch global tax to INCLUSIVE (10% KDV included in menu prices, 0% service, 0 cover) -> open non-overridden session updates
    assert.equal((await api('/api/administration/billing-settings', {
      method: 'PUT',
      token: dirToken,
      body: { taxMode: 'inclusive', taxLabel: 'KDV', taxRatePct: 10, serviceChargePct: 0, coverFeeMinor: 0 }
    })).status, 200);
    const t3Incl = (await api(`/api/table/${t3Qr}`)).data;
    assert.equal(t3Incl.totalMinor, sub);
    assert.equal(t3Incl.billing.taxMinor, Math.round(sub - sub / 1.1));

    // Per-session Tax-Free + 10.00 TRY discount override (allowed for administration & cashier, blocked for kitchen)
    assert.equal((await api(`/api/staff/sessions/${t3State.session}/billing`, {
      method: 'PATCH', token: kitchenToken, body: { taxMode: 'tax_free' }
    })).status, 403);
    assert.equal((await api(`/api/staff/sessions/${t3State.session}/billing`, {
      method: 'PATCH', token: cashierToken, body: { taxMode: 'tax_free', discountMinor: 1000 }
    })).status, 204);

    const t3Exempt = (await api(`/api/table/${t3Qr}`)).data;
    assert.equal(t3Exempt.billing.taxMode, 'tax_free');
    assert.equal(t3Exempt.billing.taxMinor, 0);
    assert.equal(t3Exempt.billing.discountMinor, 1000);
    assert.equal(t3Exempt.billing.billingOverride, true);
    assert.equal(t3Exempt.totalMinor, Math.max(0, sub - 1000));

    // Switch restaurant globally back to Tax-Free (0%)
    const freeRes = await api('/api/administration/billing-settings', {
      method: 'PUT',
      token: dirToken,
      body: { taxMode: 'tax_free', taxLabel: 'KDV', taxRatePct: 0, serviceChargePct: 0, coverFeeMinor: 0 }
    });
    assert.equal(freeRes.status, 200);
    assert.equal(freeRes.data.billingSettings.taxMode, 'tax_free');
  });

  test('AT-23: Date & time formatting and date-range filtering helpers', () => {
    assert.equal(formatDateTime(null), '—');
    assert.equal(formatDateTime('not-a-date'), '—');
    const formattedDt = formatDateTime('2026-04-14T13:18:00.000Z');
    assert.match(formattedDt, /2026/);
    assert.match(formattedDt, /\d{1,2}:\d{2}/);

    const dateOnly = formatDate('2026-04-14');
    const dateIsoMidnight = formatDate('2026-04-14T00:00:00.000Z');
    assert.equal(dateOnly, dateIsoMidnight);
    assert.match(dateOnly, /14/);
    assert.match(dateOnly, /2026/);
    assert.equal(formatDate(null), '—');
    assert.equal(formatDate('invalid'), '—');

    const nowMs = new Date(2026, 3, 14, 15, 0, 0).getTime();
    const todayIso = new Date(2026, 3, 14, 9, 30, 0).toISOString();
    const sixDaysAgoIso = new Date(2026, 3, 8, 0, 15, 0).toISOString();
    const tenDaysAgoIso = new Date(2026, 3, 4, 12, 0, 0).toISOString();
    const fortyDaysAgoIso = new Date(2026, 2, 5, 12, 0, 0).toISOString();

    assert.equal(matchesDateFilter(null, 'all', '', '', nowMs), true);
    assert.equal(matchesDateFilter(null, 'today', '', '', nowMs), false);
    assert.equal(matchesDateFilter(todayIso, 'today', '', '', nowMs), true);
    assert.equal(matchesDateFilter(sixDaysAgoIso, 'today', '', '', nowMs), false);
    assert.equal(matchesDateFilter(sixDaysAgoIso, '7d', '', '', nowMs), true);
    assert.equal(matchesDateFilter(tenDaysAgoIso, '7d', '', '', nowMs), false);
    assert.equal(matchesDateFilter(tenDaysAgoIso, '30d', '', '', nowMs), true);
    assert.equal(matchesDateFilter(fortyDaysAgoIso, '30d', '', '', nowMs), false);

    assert.equal(matchesDateFilter('2026-04-10T18:00:00.000Z', 'custom', '2026-04-09', '2026-04-11', nowMs), true);
    assert.equal(matchesDateFilter('2026-04-08T12:00:00.000Z', 'custom', '2026-04-09', '2026-04-11', nowMs), false);
    assert.equal(matchesDateFilter('2026-04-12T12:00:00.000Z', 'custom', '2026-04-09', '2026-04-11', nowMs), false);
    assert.equal(matchesDateFilter('2026-04-14', 'custom', '2026-04-14', '2026-04-14', nowMs), true);
  });

  test('AT-24: Administration consumption report includes last_ordered_at, chronological log, and date/time range filtering', async () => {
    const dirToken = await login('director', 'director123');

    const overviewRes = await api('/api/administration/overview', { token: dirToken });
    assert.equal(overviewRes.status, 200);
    assert.ok(Array.isArray(overviewRes.data.consumption));
    assert.ok(Array.isArray(overviewRes.data.consumptionLog));
    assert.ok(overviewRes.data.consumptionLog.length > 0);

    const orderedRow = overviewRes.data.consumption.find(r => r.portions_ordered > 0);
    assert.ok(orderedRow, 'expected at least one ordered dish in consumption');
    assert.ok(orderedRow.last_ordered_at, 'expected last_ordered_at on ordered dish');

    const firstLog = overviewRes.data.consumptionLog[0];
    assert.ok(firstLog.placed_at);
    assert.ok(firstLog.order_id);
    assert.ok(firstLog.table_label);
    assert.ok(firstLog.item_name);
    assert.equal(typeof firstLog.line_total_minor, 'number');

    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString();
    const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
    const todayRes = await api(
      `/api/administration/consumption?from=${encodeURIComponent(startToday)}&to=${encodeURIComponent(endToday)}`,
      { token: dirToken }
    );
    assert.equal(todayRes.status, 200);
    assert.ok(todayRes.data.summary.totalOrders > 0);
    assert.ok(todayRes.data.consumptionLog.length > 0);

    const emptyRes = await api(
      '/api/administration/consumption?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z',
      { token: dirToken }
    );
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.data.summary.totalOrders, 0);
    assert.equal(emptyRes.data.summary.billedMinor, 0);
    assert.equal(emptyRes.data.summary.collectedMinor, 0);
    assert.equal(emptyRes.data.consumptionLog.length, 0);
    assert.ok(emptyRes.data.consumption.every(r => r.portions_ordered === 0 && r.last_ordered_at === null));

    const badRes = await api('/api/administration/consumption?from=not-a-date', { token: dirToken });
    assert.equal(badRes.status, 400);
  });

  test('AT-25: Bill request requires kitchen done, 3-device shared consensus, and individual bill option', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');
    const adminToken = await login('admin', 'admin123');

    // Create a clean Table 04 for isolated multi-device testing
    assert.equal((await api('/api/admin/tables', {
      method: 'POST', token: adminToken, body: { label: 'Table 04', qrSlug: 'table-04' }
    })).status, 201);
    const qr4 = (await api('/api/ipad/table-04')).data.currentQrToken;
    const menu = (await api('/api/menu')).data;
    const drink = menu.find(m => m.category === 'Drinks' && m.stock >= 5);
    assert.ok(drink);

    // Three devices place orders on Table 04
    const d1 = 'dev-consensus-1';
    const d2 = 'dev-consensus-2';
    const d3 = 'dev-consensus-3';
    for (const dev of [d1, d2, d3]) {
      const state = (await api(`/api/table/${qr4}`)).data;
      assert.equal((await api(`/api/table/${qr4}/orders`, {
        method: 'POST',
        body: { sessionId: state.session, deviceId: dev, requestId: randomUUID(), items: [{ id: drink.id, quantity: 1 }] }
      })).status, 204);
    }
    const sesId = (await api(`/api/table/${qr4}`)).data.session;

    // Shared & individual bill requests must be BLOCKED before kitchen completes orders
    assert.equal((await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d1, scope: 'shared' }
    })).status, 409);
    assert.equal((await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d1, scope: 'individual' }
    })).status, 409);

    // Kitchen finishes Device 1's order only -> Device 1 CAN request individual bill, but shared bill is STILL blocked
    const t4Orders = (await api('/api/kitchen/orders', { token: kitchenToken })).data.filter(o => o.qr_slug === 'table-04');
    assert.equal(t4Orders.length, 3);
    const firstOrder = t4Orders[0];
    assert.equal((await api(`/api/kitchen/orders/${firstOrder.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
    assert.equal((await api(`/api/kitchen/orders/${firstOrder.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);

    // Shared bill still blocked (2 unready orders)
    assert.equal((await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d1, scope: 'shared' }
    })).status, 409);

    // Individual bill for whichever device owns firstOrder succeeds
    const afterFirst = (await api(`/api/table/${qr4}`)).data;
    const ownerDev = afterFirst.orders.find(o => o.id === firstOrder.id).device_id;
    const indRes = await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: ownerDev, scope: 'individual', note: 'My drink only' }
    });
    assert.equal(indRes.status, 200);
    assert.equal(indRes.data.individualTotalMinor, drink.price);

    // Cashier sees the individual request immediately
    const cT4 = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-04');
    assert.equal(cT4.billApproval.individualRequests.length, 1);
    assert.equal(cT4.billApproval.individualRequests[0].amountMinor, drink.price);

    // Kitchen finishes remaining 2 orders
    for (const o of t4Orders.slice(1)) {
      assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }

    // Device 1 approves -> NOT yet sent to cashier (1/3)
    const a1 = await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d1, scope: 'shared' }
    });
    assert.equal(a1.status, 200);
    assert.equal(a1.data.consensusReached, false);
    assert.equal(a1.data.billRequestedAt, null);

    // Device 2 approves -> STILL NOT sent (2/3)
    const a2 = await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d2, scope: 'shared' }
    });
    assert.equal(a2.status, 200);
    assert.equal(a2.data.consensusReached, false);
    assert.equal(a2.data.billRequestedAt, null);

    // Device 3 approves -> 3/3 consensus reached, billRequestedAt set!
    const a3 = await api(`/api/table/${qr4}/bill-request`, {
      method: 'POST', body: { sessionId: sesId, deviceId: d3, scope: 'shared' }
    });
    assert.equal(a3.status, 200);
    assert.equal(a3.data.consensusReached, true);
    assert.ok(a3.data.billRequestedAt);
  });

  test('AT-26: Date-driven P&L endpoint respects date windows and tracks KDV/tax', async () => {
    const dirToken = await login('director', 'director123');
    const allRes = await api('/api/administration/pnl', { token: dirToken });
    assert.equal(allRes.status, 200);
    assert.ok(allRes.data.profitAndLoss.revenueMinor > 0);

    const emptyRes = await api('/api/administration/pnl?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z', {
      token: dirToken
    });
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.data.profitAndLoss.revenueMinor, 0);
    assert.equal(emptyRes.data.profitAndLoss.cogsMinor, 0);
    assert.equal(emptyRes.data.profitAndLoss.grossProfitMinor, 0);
    assert.equal(emptyRes.data.orderHistory.length, 0);

    const badRes = await api('/api/administration/pnl?from=not-a-date', { token: dirToken });
    assert.equal(badRes.status, 400);
  });

  test('AT-27: Staff Attendance QR lifecycle + 10x10 Istanbul catalog, soft drinks, and recipes', async () => {
    const dirToken = await login('director', 'director123');

    // 1. Attendance QR check-in / check-out / rotation
    const qr1 = (await api('/api/administration/attendance-qr', { token: dirToken })).data;
    assert.ok(qr1.token && qr1.shiftStartTime);
    assert.equal((await api(`/api/attendance-qr/${qr1.token}`)).status, 200);

    const scanIn = await api(`/api/attendance-qr/${qr1.token}/scan`, {
      method: 'POST', body: { username: 'cashier', passcode: 'cashier123', notes: 'Morning arrival' }
    });
    assert.equal(scanIn.status, 200 || 201 ? scanIn.status : 0);
    assert.ok(scanIn.status === 200 || scanIn.status === 201);

    const scanOut = await api(`/api/attendance-qr/${qr1.token}/scan`, {
      method: 'POST', body: { username: 'cashier', passcode: 'cashier123' }
    });
    assert.ok(scanOut.status === 200 || scanOut.status === 201);
    assert.notEqual(scanOut.data.action, scanIn.data.action);

    const qr2 = (await api('/api/administration/attendance-qr/rotate', { method: 'POST', token: dirToken })).data;
    assert.notEqual(qr2.token, qr1.token);
    assert.equal((await api(`/api/attendance-qr/${qr1.token}`)).status, 410);
    assert.equal((await api(`/api/attendance-qr/${qr2.token}`)).status, 200);

    // 2. Verify 10 Main Menu categories (>= 5 dishes each), 10 Craft styles (>= 5 bases each), soft drinks, and recipe lines
    const catCfg = (await api('/api/customer-config')).data;
    assert.ok(catCfg.categories.length >= 10, `expected >= 10 menu categories, got ${catCfg.categories.length}`);
    assert.ok(catCfg.craftStyles.length >= 10, `expected >= 10 craft styles, got ${catCfg.craftStyles.length}`);

    const menu = (await api('/api/menu')).data;
    const softDrinkNames = ['Coca-Cola Classic', 'Coca-Cola Zero Sugar', 'Sprite Lemon-Lime', 'Fanta Orange', 'Uludag Premium Gazoz'];
    for (const drinkName of softDrinkNames) {
      assert.ok(menu.some(m => m.name === drinkName && m.category === 'Drinks'), `missing soft drink ${drinkName}`);
    }
    for (const cat of catCfg.categories.filter(c => c.key !== 'Desserts')) {
      const uniqueDishes = new Set(menu.filter(m => !m.craft_base && m.category === cat.key).map(m => m.item_key));
      assert.ok(uniqueDishes.size >= 5, `category ${cat.key} should have >= 5 plates, got ${uniqueDishes.size}`);
    }
    for (const st of catCfg.craftStyles.filter(c => c.key !== 'taco-shells')) {
      const uniqueBases = new Set(menu.filter(m => m.craft_base === st.key).map(m => m.item_key));
      assert.ok(uniqueBases.size >= 5, `craft style ${st.key} should have >= 5 bases, got ${uniqueBases.size}`);
    }

    const recipes = (await api('/api/recipes', { token: dirToken })).data;
    assert.ok(recipes.lines.length >= 100, `expected seeded recipe lines >= 100, got ${recipes.lines.length}`);
  });

  test('AT-28: Real waste cost, 1-tap individual bill settlement, refund audit trail, and Z-report', async () => {
    const dirToken = await login('director', 'director123');
    const cashierToken = await login('cashier', 'cashier123');

    // 1. Verify raw supplies have seeded unit_cost_minor > 0 and waste records real wasteCostMinor > 0
    const overviewBefore = (await api('/api/administration/overview', { token: dirToken })).data;
    const costedItem = overviewBefore.inventory.find(i => (i.unit_cost_minor ?? 0) > 0 && i.storage_quantity >= 2);
    assert.ok(costedItem, 'expected a seeded raw supply with unit_cost_minor > 0 and storage_quantity >= 2');

    const wasteRes = await api(`/api/administration/inventory/${costedItem.id}/movement`, {
      method: 'POST',
      token: dirToken,
      body: { type: 'waste', quantity: 1, reason: 'Spoiled batch' }
    });
    assert.equal(wasteRes.status, 204);

    const pnlAfterWaste = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(
      pnlAfterWaste.profitAndLoss.wasteCostMinor >= costedItem.unit_cost_minor,
      `expected wasteCostMinor >= ${costedItem.unit_cost_minor}, got ${pnlAfterWaste.profitAndLoss.wasteCostMinor}`
    );

    // 2. Reuse Table 04 from AT-25: settle the individual request via 1-tap payment with individualDeviceId
    const tablesBefore = (await api('/api/cashier/tables', { token: cashierToken })).data;
    const t4 = tablesBefore.find(t => t.qrSlug === 'table-04');
    assert.ok(t4 && t4.session, 'expected Table 04 active session from AT-25');
    const indReq = t4.billApproval?.individualRequests?.[0];
    assert.ok(indReq, 'expected individual bill request on Table 04 from AT-25');
    assert.ok(indReq.amountMinor > 0);

    const payRes = await api('/api/cashier/tables/table-04/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        sessionId: t4.session,
        amountMinor: indReq.amountMinor,
        method: 'card',
        note: 'Individual 1-tap test',
        individualDeviceId: indReq.deviceId
      }
    });
    assert.equal(payRes.status, 204);

    const t4AfterPay = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-04');
    const settledInd = t4AfterPay.billApproval.individualRequests.find(r => r.deviceId === indReq.deviceId);
    assert.ok(settledInd?.settledAt, 'expected settledAt to be set on individual bill request');

    const targetPayment = t4AfterPay.payments.find(p => p.note === 'Individual 1-tap test' || p.amountMinor === indReq.amountMinor);
    assert.ok(targetPayment, 'expected recorded payment on Table 04');
    const paidBeforeRefund = t4AfterPay.paidMinor;

    // 3. Refund the payment and verify audit trail across session bill, P&L, overview, and Z-report
    const refundRes = await api(`/api/staff/payments/${targetPayment.id}/refund`, {
      method: 'POST',
      token: cashierToken,
      body: { reason: 'Guest changed mind' }
    });
    assert.equal(refundRes.status, 200);

    const sessionBill = (await api(`/api/staff/sessions/${t4.session}`, { token: dirToken })).data;
    const refundedPayRow = sessionBill.payments.find(p => p.id === targetPayment.id);
    assert.ok(refundedPayRow, 'expected refunded payment in session bill details');
    assert.equal(refundedPayRow.status, 'refunded');
    assert.equal(refundedPayRow.refundedBy, 'cashier');
    assert.equal(refundedPayRow.refundReason, 'Guest changed mind');
    assert.equal(sessionBill.paidMinor, paidBeforeRefund - targetPayment.amountMinor);

    const pnlAfterRefund = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnlAfterRefund.profitAndLoss.refundedMinor >= targetPayment.amountMinor);
    assert.ok(pnlAfterRefund.profitAndLoss.refundCount >= 1);
    const pnlAuditEntry = pnlAfterRefund.refunds.find(r => r.id === targetPayment.id);
    assert.ok(pnlAuditEntry, 'expected refund entry in /api/administration/pnl refunds[]');
    assert.equal(pnlAuditEntry.refundReason, 'Guest changed mind');
    assert.equal(pnlAuditEntry.refundedBy, 'cashier');

    const overviewAfterRefund = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.ok(overviewAfterRefund.profitAndLoss.refundedMinor >= targetPayment.amountMinor);
    assert.ok(overviewAfterRefund.profitAndLoss.refundCount >= 1);
    assert.ok(overviewAfterRefund.refunds.some(r => r.id === targetPayment.id && r.refundReason === 'Guest changed mind'));

    const zReport = (await api('/api/cashier/z-report', { token: cashierToken })).data;
    assert.ok(zReport.totalRefundedMinor >= targetPayment.amountMinor);
    assert.ok(zReport.refundCount >= 1);
  });

  test('AT-29: Customer kitchen notes flow to Kitchen & session bill; Call Waiter flows to Cashier and resolves', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');
    const dirToken = await login('director', 'director123');

    const qr4 = (await api('/api/ipad/table-04')).data.currentQrToken;
    const t4State = (await api(`/api/table/${qr4}`)).data;
    const menuItem = (await api('/api/menu')).data.find(m => !m.craft_base && m.stock >= 3);
    assert.ok(menuItem);

    const noteText = 'Nut allergy - no sesame';
    const orderRes = await api(`/api/table/${qr4}/orders`, {
      method: 'POST',
      body: {
        sessionId: t4State.session,
        deviceId: 'dev-note-test',
        requestId: randomUUID(),
        kitchenNote: noteText,
        items: [{ id: menuItem.id, quantity: 1 }]
      }
    });
    assert.equal(orderRes.status, 204);

    const kitchenOrders = (await api('/api/kitchen/orders', { token: kitchenToken })).data;
    assert.ok(
      kitchenOrders.some(o => o.qr_slug === 'table-04' && o.kitchen_note === noteText),
      'expected kitchen order to carry kitchen_note'
    );

    const sessionBill = (await api(`/api/staff/sessions/${t4State.session}`, { token: dirToken })).data;
    assert.ok(
      sessionBill.orders.some(o => o.kitchenNote === noteText),
      'expected session bill order to carry kitchenNote'
    );

    // Call Waiter request
    const srRes = await api(`/api/table/${qr4}/service-request`, {
      method: 'POST',
      body: { kind: 'Water', note: 'Still water please' }
    });
    assert.equal(srRes.status, 201);
    const srId = srRes.data.id;
    assert.ok(srId);

    const cT4 = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-04');
    assert.ok(
      cT4.serviceRequests?.some(r => r.id === srId && r.kind === 'Water' && r.note === 'Still water please'),
      'expected open service request on cashier table view'
    );

    const resolveRes = await api(`/api/cashier/service-requests/${srId}/resolve`, {
      method: 'POST',
      token: cashierToken
    });
    assert.equal(resolveRes.status, 204);

    const cT4After = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-04');
    assert.ok(
      !cT4After.serviceRequests?.some(r => r.id === srId),
      'expected resolved service request to disappear from open requests'
    );
  });

  test('AT-30: Admin bulk price adjustment updates category prices and invalidates catalog cache', async () => {
    const adminToken = await login('admin', 'admin123');

    // Warm catalog cache
    await api('/api/menu');
    const cachedRes = await api('/api/menu');
    assert.equal(cachedRes.status, 200);
    assert.equal(cachedRes.headers.get('x-cache'), 'HIT');

    const beforeSides = cachedRes.data.filter(m => !m.craft_base && m.category === 'Sides');
    assert.ok(beforeSides.length > 0, 'expected main-menu Sides items');
    const beforePrices = new Map(beforeSides.map(m => [m.id, m.price]));

    const bulkRes = await api('/api/admin/menu/bulk-price', {
      method: 'POST',
      token: adminToken,
      body: { scope: 'main', category: 'Sides', mode: 'percent', value: 10 }
    });
    assert.equal(bulkRes.status, 200);
    assert.ok(bulkRes.data.updatedCount >= beforeSides.length);

    const afterRes = await api('/api/menu');
    assert.equal(afterRes.status, 200);
    assert.equal(afterRes.headers.get('x-cache'), 'MISS');

    const afterSides = afterRes.data.filter(m => !m.craft_base && m.category === 'Sides');
    for (const item of afterSides) {
      const expected = Math.max(0, Math.round(beforePrices.get(item.id) * 1.1));
      assert.equal(item.price, expected, `expected ${item.name} (${item.size}) price ${expected}, got ${item.price}`);
    }
  });

  test('AT-31: Security headers, gzip compression, instant token revocation, and self-passcode change', async () => {
    const adminToken = await login('admin', 'admin123');

    // 1. Security headers + gzip response check
    const health = await fetch(`${API_BASE}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.ok(typeof healthJson.commit === 'string' && healthJson.commit.length >= 7, 'health must expose commit');
    assert.ok(typeof healthJson.branch === 'string' && healthJson.branch.length > 0, 'health must expose branch');
    assert.ok(typeof healthJson.startedAt === 'string' && !Number.isNaN(Date.parse(healthJson.startedAt)), 'health must expose startedAt');

    const gzipMenu = await fetch(`${API_BASE}/api/menu`, {
      headers: { 'Accept-Encoding': 'gzip' }
    });
    assert.equal(gzipMenu.status, 200);
    assert.equal(gzipMenu.headers.get('content-encoding'), 'gzip');
    const menuData = await gzipMenu.json();
    assert.ok(Array.isArray(menuData) && menuData.length > 0);

    // 2. Create staff account, log in, revoke active JWT -> immediate 401
    const createRes = await api('/api/admin/staff', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Revoke Tester', username: 'revoketest', role: 'kitchen', passcode: 'RevokePass1!' }
    });
    assert.equal(createRes.status, 201);
    const overview = (await api('/api/admin/overview', { token: adminToken })).data;
    const acc = overview.staff.find(s => s.username === 'revoketest');
    assert.ok(acc);

    const tok1 = await login('revoketest', 'RevokePass1!');
    assert.equal((await api('/api/staff/me', { token: tok1 })).status, 200);

    const dirToken = await login('director', 'director123');
    assert.equal((await api(`/api/administration/staff/${acc.id}/revoke`, { method: 'POST', token: adminToken })).status, 403);
    assert.equal((await api(`/api/admin/staff/${acc.id}/revoke`, { method: 'POST', token: adminToken })).status, 404);
    assert.equal((await api(`/api/administration/staff/${acc.id}/revoke`, { method: 'POST', token: dirToken })).status, 204);
    assert.equal((await api('/api/staff/me', { token: tok1 })).status, 401);

    // 3. Re-login and change own passcode -> old token revoked, returned new token works
    const tok2 = await login('revoketest', 'RevokePass1!');
    const changeRes = await api('/api/staff/change-passcode', {
      method: 'POST',
      token: tok2,
      body: { currentPasscode: 'RevokePass1!', newPasscode: 'NewPass2026!' }
    });
    assert.equal(changeRes.status, 200);
    assert.ok(changeRes.data.token);
    assert.equal((await api('/api/staff/me', { token: tok2 })).status, 401);
    assert.equal((await api('/api/staff/me', { token: changeRes.data.token })).status, 200);
  });

  test('AT-32: Dietary tags, Turkish localization fields, and Course Hold & Fire', async () => {
    const adminToken = await login('admin', 'admin123');
    const kitchenToken = await login('kitchen', 'kitchen123');

    const menuBefore = (await api('/api/menu')).data;
    assert.ok(
      menuBefore.some(m => Array.isArray(m.dietary_tags) && m.dietary_tags.length > 0),
      'expected seeded dietary_tags on menu items'
    );

    const target = menuBefore.find(m => !m.craft_base && m.stock >= 5);
    assert.ok(target);
    assert.equal((await api(`/api/admin/menu/${target.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        category: target.category,
        mealRole: target.meal_role,
        name: target.name,
        description: target.description,
        size: target.size,
        price: target.price,
        calories: target.calories,
        proteinG: target.protein_g,
        fiberG: target.fiber_g,
        minutes: target.minutes,
        capacity: target.capacity,
        active: true,
        dietaryTags: ['vegetarian', 'spicy'],
        nameTr: 'Özel Test Yemeği',
        descriptionTr: 'Türkçe açıklama'
      }
    })).status, 204);

    const menuAfter = (await api('/api/menu')).data;
    const updated = menuAfter.find(m => m.id === target.id);
    assert.deepEqual(updated.dietary_tags, ['vegetarian', 'spicy']);
    assert.equal(updated.name_tr, 'Özel Test Yemeği');
    assert.equal(updated.description_tr, 'Türkçe açıklama');

    // Place a held Main course order and fire it
    const qr4 = (await api('/api/ipad/table-04')).data.currentQrToken;
    const t4 = (await api(`/api/table/${qr4}`)).data;
    assert.equal((await api(`/api/table/${qr4}/orders`, {
      method: 'POST',
      body: {
        sessionId: t4.session,
        deviceId: 'dev-course-test',
        requestId: randomUUID(),
        course: 'main',
        holdCourse: true,
        items: [{ id: target.id, quantity: 1 }]
      }
    })).status, 204);

    const heldOrder = (await api('/api/kitchen/orders', { token: kitchenToken })).data
      .find(o => o.qr_slug === 'table-04' && o.held_until_fired === true);
    assert.ok(heldOrder, 'expected held main-course order in kitchen queue');
    assert.equal(heldOrder.course, 'main');

    assert.equal((await api(`/api/staff/orders/${heldOrder.id}/fire`, {
      method: 'POST',
      token: kitchenToken
    })).status, 204);

    const firedOrder = (await api('/api/kitchen/orders', { token: kitchenToken })).data
      .find(o => o.id === heldOrder.id);
    assert.equal(firedOrder.held_until_fired, false);
    assert.ok(firedOrder.fired_at);
  });

  test('AT-33: Staff Void/Comp excludes item from bill and surfaces in P&L analytics (voids, peak hours, dish margins)', async () => {
    const cashierToken = await login('cashier', 'cashier123');
    const dirToken = await login('director', 'director123');

    const cT4 = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-04');
    assert.ok(cT4 && cT4.session);
    const activeItem = cT4.items.find(i => !i.voidedAt && i.id);
    assert.ok(activeItem, 'expected an unvoided order item on Table 04');
    const totalBefore = cT4.totalMinor;

    const voidRes = await api(`/api/staff/order-items/${activeItem.id}/void`, {
      method: 'POST',
      token: cashierToken,
      body: { type: 'comp', reason: 'VIP complimentary' }
    });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.data.voidType, 'comp');

    const billAfter = (await api(`/api/staff/sessions/${cT4.session}`, { token: dirToken })).data;
    assert.ok(billAfter.totalMinor < totalBefore, 'expected comped item to reduce session total');
    const compedLine = billAfter.orders.flatMap(o => o.items).find(i => i.id === activeItem.id);
    assert.equal(compedLine.voidType, 'comp');
    assert.equal(compedLine.voidReason, 'VIP complimentary');

    const pnl = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnl.profitAndLoss.compedMinor >= activeItem.unitPriceMinor * activeItem.quantity);
    assert.ok(pnl.profitAndLoss.voidCount >= 1);
    assert.ok(pnl.voids.some(v => v.id === activeItem.id && v.voidReason === 'VIP complimentary'));
    assert.ok(Array.isArray(pnl.peakHours) && pnl.peakHours.length > 0);
    assert.ok(Array.isArray(pnl.dishMargins) && pnl.dishMargins.length > 0);
  });

  test('AT-34: Cashier assisted ordering, table transfer, bill merge, and tip tracking in Z-report & P&L', async () => {
    const adminToken = await login('admin', 'admin123');
    const cashierToken = await login('cashier', 'cashier123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const dirToken = await login('director', 'director123');

    for (const [label, slug] of [['Table T1', 'table-t1'], ['Table T2', 'table-t2'], ['Table T3', 'table-t3']]) {
      assert.equal((await api('/api/admin/tables', {
        method: 'POST', token: adminToken, body: { label, qrSlug: slug }
      })).status, 201);
    }

    const drink = (await api('/api/menu')).data.find(m => m.category === 'Drinks' && m.stock >= 10);
    assert.ok(drink);

    // 1. Assisted order on empty Table T1
    const assist1 = await api('/api/cashier/tables/table-t1/orders', {
      method: 'POST',
      token: cashierToken,
      body: { items: [{ id: drink.id, quantity: 1 }], kitchenNote: 'No ice' }
    });
    assert.equal(assist1.status, 201);
    assert.ok(assist1.data.sessionId);

    // 2. Transfer Table T1 -> empty Table T2
    const xferRes = await api('/api/cashier/tables/table-t1/transfer', {
      method: 'POST',
      token: cashierToken,
      body: { targetSlug: 'table-t2' }
    });
    assert.equal(xferRes.status, 200);
    const tablesAfterXfer = (await api('/api/cashier/tables', { token: cashierToken })).data;
    assert.equal(tablesAfterXfer.find(t => t.qrSlug === 'table-t1').session, null);
    assert.equal(tablesAfterXfer.find(t => t.qrSlug === 'table-t2').session, assist1.data.sessionId);

    // 3. Assisted order on Table T3, then merge Table T3 -> Table T2
    const assist3 = await api('/api/cashier/tables/table-t3/orders', {
      method: 'POST',
      token: cashierToken,
      body: { items: [{ id: drink.id, quantity: 1 }] }
    });
    assert.equal(assist3.status, 201);

    const mergeRes = await api('/api/cashier/tables/table-t3/merge', {
      method: 'POST',
      token: cashierToken,
      body: { targetSlug: 'table-t2' }
    });
    assert.equal(mergeRes.status, 200);
    assert.equal(mergeRes.data.targetSessionId, assist1.data.sessionId);
    const tablesAfterMerge = (await api('/api/cashier/tables', { token: cashierToken })).data;
    assert.equal(tablesAfterMerge.find(t => t.qrSlug === 'table-t3').session, null);
    const mergedT2 = tablesAfterMerge.find(t => t.qrSlug === 'table-t2');
    assert.equal(mergedT2.totalOrders, 2);

    // 4. Finish kitchen orders on Table T2 and record payment with 50 TRY tip
    const t2Orders = (await api('/api/kitchen/orders', { token: kitchenToken })).data.filter(o => o.qr_slug === 'table-t2');
    for (const o of t2Orders) {
      assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      assert.equal((await api(`/api/kitchen/orders/${o.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }
    const freshT2 = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'table-t2');
    assert.equal((await api('/api/cashier/tables/table-t2/payments', {
      method: 'POST',
      token: cashierToken,
      body: { sessionId: freshT2.session, amountMinor: freshT2.balanceMinor, tipMinor: 5000, method: 'card' }
    })).status, 204);

    const zReport = (await api('/api/cashier/z-report', { token: cashierToken })).data;
    assert.ok(zReport.totalTipMinor >= 5000, `expected totalTipMinor >= 5000, got ${zReport.totalTipMinor}`);

    const pnl = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnl.profitAndLoss.tipsMinor >= 5000, `expected tipsMinor >= 5000, got ${pnl.profitAndLoss.tipsMinor}`);
  });

  test('AT-35: Kitchen food waste (dish & raw supply) alerts Administration, updates P&L waste loss, and acknowledges cleanly', async () => {
    const kitchenToken = await login('kitchen', 'kitchen123');
    const dirToken = await login('director', 'director123');

    const overviewBefore = (await api('/api/administration/overview', { token: dirToken })).data;
    const rawSupply = overviewBefore.inventory.find(i => (i.unit_cost_minor ?? 0) > 0 && i.storage_quantity >= 3);
    assert.ok(rawSupply, 'expected raw supply with unit_cost_minor > 0 and stock >= 3');
    const wasteBeforeMinor = overviewBefore.profitAndLoss.wasteCostMinor;

    // 1. Kitchen reports raw supply waste (deducts from storage)
    const supWaste = await api('/api/kitchen/waste', {
      method: 'POST',
      token: kitchenToken,
      body: {
        sourceType: 'supply',
        itemId: rawSupply.id,
        quantity: 1,
        wasteCategory: 'spoiled',
        reason: 'Bruised batch',
        deductFromStorage: true
      }
    });
    assert.equal(supWaste.status, 201);
    assert.equal(supWaste.data.costMinor, rawSupply.unit_cost_minor);

    // 2. Kitchen reports cooked dish waste
    const dish = (await api('/api/menu')).data.find(m => !m.craft_base && m.stock >= 5 && m.price > 0);
    assert.ok(dish);
    const dishWaste = await api('/api/kitchen/waste', {
      method: 'POST',
      token: kitchenToken,
      body: {
        sourceType: 'dish',
        itemId: dish.id,
        quantity: 1,
        wasteCategory: 'dropped',
        reason: 'Dropped at pass',
        deductKitchenStock: true,
        deductRecipeSupplies: false
      }
    });
    assert.equal(dishWaste.status, 201);
    assert.ok(dishWaste.data.costMinor > 0, 'expected cooked dish waste costMinor > 0');

    // 3. Kitchen sees both reports in /api/kitchen/waste
    const kLog = (await api('/api/kitchen/waste', { token: kitchenToken })).data;
    assert.ok(kLog.some(w => w.id === supWaste.data.id && w.sourceType === 'supply' && !w.acknowledgedAt));
    assert.ok(kLog.some(w => w.id === dishWaste.data.id && w.sourceType === 'dish' && !w.acknowledgedAt));

    // 4. Administration sees both unacknowledged waste alerts + updated wasteCostMinor & wasteByCategory
    const overviewAfter = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.ok(overviewAfter.wasteAlerts.some(w => w.id === supWaste.data.id));
    assert.ok(overviewAfter.wasteAlerts.some(w => w.id === dishWaste.data.id));
    assert.ok(
      overviewAfter.profitAndLoss.wasteCostMinor >= wasteBeforeMinor + supWaste.data.costMinor + dishWaste.data.costMinor,
      'expected P&L wasteCostMinor to increase by both waste entries'
    );
    assert.ok(overviewAfter.wasteByCategory.some(c => c.category === 'spoiled' && c.costMinor > 0));
    assert.ok(overviewAfter.wasteByCategory.some(c => c.category === 'dropped' && c.costMinor > 0));

    // 5. Storage stock of raw supply decreased by 1
    const updatedSup = overviewAfter.inventory.find(i => i.id === rawSupply.id);
    assert.equal(updatedSup.storage_quantity, rawSupply.storage_quantity - 1);

    // 6. Administration acknowledges waste alerts only
    assert.equal((await api('/api/administration/kitchen-alerts/acknowledge', {
      method: 'POST',
      token: dirToken,
      body: { alertType: 'waste' }
    })).status, 204);

    const overviewAck = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.equal(overviewAck.wasteAlerts.length, 0);
    const kLogAfter = (await api('/api/kitchen/waste', { token: kitchenToken })).data;
    assert.ok(kLogAfter.find(w => w.id === dishWaste.data.id)?.acknowledgedAt);
  });

  test('AT-36: Project-wide EN/TR translation dictionary, culinary helpers, and seeded Turkish dish names/descriptions', async () => {
    const { translateTextToTr } = await import('../src/shared/trDictionary.ts');
    const { localizeAddonName, localizeCategoryBlurb, localizeCategoryLabel, localizeSize, translateDishDescTr, translateDishNameTr } = await import('../src/shared/culinaryTr.ts');

    // 1. Seeded Turkish dish names & descriptions exist in GET /api/menu
    const menu = (await api('/api/menu')).data;
    assert.ok(
      menu.some(m => typeof m.name_tr === 'string' && m.name_tr.trim().length > 0 && m.name_tr !== m.name),
      'expected seeded Turkish name_tr values on menu catalog'
    );
    assert.ok(
      menu.some(m => typeof m.description_tr === 'string' && m.description_tr.trim().length > 0 && m.description_tr !== m.description),
      'expected seeded Turkish description_tr values on menu catalog'
    );

    // 1b. Synchronous Customer culinary localizers work for dishes, sizes, categories, blurbs, and add-ons
    assert.equal(translateDishNameTr('Wood-fired Margherita'), 'Odun Ateşinde Margherita');
    assert.equal(translateDishNameTr('Black Truffle & Burrata Pizza'), 'Siyah Trüflü & Burrata Pizza');
    assert.equal(localizeCategoryLabel('Sandwiches', 'tr'), 'Sandviçler');
    assert.equal(localizeCategoryLabel('Grills & Plates', 'tr'), 'Izgara & Tabaklar');
    assert.equal(localizeCategoryBlurb('Wood-fired sourdough pizzas', 'tr'), 'Odun ateşinde ekşi mayalı pizzalar');
    assert.equal(localizeSize('Medium', 'tr'), 'Orta');
    assert.equal(localizeSize('Large', 'tr'), 'Büyük');
    assert.equal(localizeAddonName('Grilled Chicken Breast', 'tr'), 'Izgara Tavuk Göğsü');

    // 2. Exact phrase translations across all 5 views
    assert.equal(translateTextToTr('Craft Your Meal'), 'Kendi Tabağını Oluştur');
    assert.equal(translateTextToTr('Kitchen queue'), 'Mutfak kuyruğu');
    assert.equal(translateTextToTr('Food Waste'), 'Gıda İsrafı');
    assert.equal(translateTextToTr('Close Session'), 'Oturumu Kapat');
    assert.equal(translateTextToTr('Main Menu'), 'Ana Menü');
    assert.equal(translateTextToTr('Operations & Administration'), 'Operasyon ve Yönetim');
    assert.equal(translateTextToTr('Sign out'), 'Çıkış yap');
    assert.equal(translateTextToTr('Clock In / Clock Out'), 'Giriş Yap / Çıkış Yap');

    // 3. Dynamic regex pattern translations
    assert.equal(translateTextToTr('Order #12'), 'Sipariş #12');
    assert.equal(translateTextToTr('Session #7'), 'Oturum #7');
    assert.equal(translateTextToTr('Table 04'), 'Masa 04');
    assert.equal(translateTextToTr('Orders Queue (3)'), 'Sipariş Kuyruğu (3)');
    assert.equal(translateTextToTr('Showing 5 of 12 sessions'), '12 kayıttan 5 tanesi gösteriliyor');

    // 4. Preservation guards (brand, prices, SKUs)
    assert.equal(translateTextToTr('DineCraft'), 'DineCraft');
    assert.equal(translateTextToTr('TRY 250.00'), 'TRY 250.00');
    assert.equal(translateTextToTr('RAW-CHK-01'), 'RAW-CHK-01');

    // 5. UI-02 regression: Margherita Turkish descriptions contain no leaked English terms
    const margheritas = menu.filter(m => m.item_key === 'margherita-pizza');
    assert.ok(margheritas.length >= 2, 'expected margherita-pizza variants');
    for (const m of margheritas) {
      assert.ok(m.description_tr && /fesleğen/i.test(m.description_tr), `expected clean Turkish description_tr for margherita ${m.size}: ${m.description_tr}`);
      assert.ok(!/\b(tomato|sweet basil|fresh|buffalo|sourdough|crust|and)\b/i.test(m.description_tr), `unexpected leaked English in margherita description_tr: ${m.description_tr}`);
    }
    const localMargheritaDesc = translateDishDescTr('San Marzano tomato, fresh buffalo mozzarella, and sweet basil.');
    assert.ok(/domates/i.test(localMargheritaDesc) && /fesleğen/i.test(localMargheritaDesc));
    assert.ok(!/\b(tomato|sweet basil|fresh|buffalo|and)\b/i.test(localMargheritaDesc));

    // 6. UI-03 & UI-04 regression: correct a/an article and clean Turkish staff sign-in headings/eyebrows
    assert.equal(translateTextToTr('Sign in with an admin account'), 'Bir yönetici hesabı ile giriş yapın');
    assert.equal(translateTextToTr('Sign in with an administration account'), 'Bir yönetim hesabı ile giriş yapın');
    assert.equal(translateTextToTr('Main Menu Admin'), 'Ana Menü Yönetimi');
    assert.equal(translateTextToTr('Craft Menu Admin'), 'Özel Tabak Yönetimi');
    assert.equal(translateTextToTr('DINECRAFT ADMIN'), 'DINECRAFT YÖNETİCİ');
    const staffLayoutSrc = await (await import('node:fs/promises')).readFile(new URL('../src/features/staff/StaffLayout.tsx', import.meta.url), 'utf8');
    assert.ok(!staffLayoutSrc.includes('Sign in with a {requiredRole}'), 'StaffLayout must use dynamic a/an article');
    assert.ok(!staffLayoutSrc.includes('Sign in with {roleArticle} {requiredRole} account'), 'StaffLayout sign-in heading must not split JSX text nodes');
    assert.ok(!staffLayoutSrc.includes('DINECRAFT {requiredRole.toUpperCase()}'), 'StaffLayout eyebrow must not split JSX text nodes');

    // 7. UI-05 regression: toggling EN -> TR -> EN -> TR -> EN never reverts React-localized headings to Turkish
    const { applyTrToTextNode, restoreEnTextNode } = await import('../src/shared/trBridgeState.ts');
    const headingNode = { nodeValue: 'Sign in with an admin account' };
    // User switches to TR: React updates heading first, then LanguageBridge runs
    headingNode.nodeValue = 'Bir yönetici hesabı ile giriş yapın';
    applyTrToTextNode(headingNode, translateTextToTr);
    assert.equal(headingNode.nodeValue, 'Bir yönetici hesabı ile giriş yapın');
    // User switches back to EN: React updates heading first, then LanguageBridge restores only bridge-written nodes
    headingNode.nodeValue = 'Sign in with an admin account';
    restoreEnTextNode(headingNode);
    assert.equal(headingNode.nodeValue, 'Sign in with an admin account');
    // Second full toggle cycle
    headingNode.nodeValue = 'Bir yönetici hesabı ile giriş yapın';
    applyTrToTextNode(headingNode, translateTextToTr);
    headingNode.nodeValue = 'Sign in with an admin account';
    restoreEnTextNode(headingNode);
    assert.equal(headingNode.nodeValue, 'Sign in with an admin account');

    // Bridge-translated text node still translates to TR and restores cleanly to EN
    const bridgeNode = { nodeValue: 'Unlock console' };
    applyTrToTextNode(bridgeNode, translateTextToTr);
    assert.equal(bridgeNode.nodeValue, 'Konsolu aç');
    restoreEnTextNode(bridgeNode);
    assert.equal(bridgeNode.nodeValue, 'Unlock console');
  });

  test('AT-37: Sectioned staff salaries, QR-timed hourly pay, editable bonuses, operating expenses, and flexible P&L', async () => {
    const dirToken = await login('director', 'director123');

    // 1. Payroll returns all 3 sections: kitchen, service, management
    const initialPnl = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(initialPnl.payroll, 'expected payroll object in /api/administration/pnl');
    const sectionKeys = initialPnl.payroll.sections.map(s => s.key);
    assert.deepEqual(sectionKeys, ['kitchen', 'service', 'management']);

    const kitchenSec = initialPnl.payroll.sections.find(s => s.key === 'kitchen');
    const assistChef = kitchenSec.members.find(m => m.username === 'assistchef');
    assert.ok(assistChef, 'expected seeded assistchef in kitchen section');
    assert.equal(assistChef.payType, 'hourly');

    // 2. Edit hourly rate & bonus for assistchef
    const compRes = await api(`/api/administration/staff/${assistChef.id}/compensation`, {
      method: 'PATCH',
      token: dirToken,
      body: {
        department: 'kitchen',
        jobTitle: 'Assistant Chef',
        payType: 'hourly',
        hourlyRateMinor: 40000, // TRY 400/hr
        bonusMinor: 150000      // TRY 1,500 bonus
      }
    });
    assert.equal(compRes.status, 200);
    assert.equal(compRes.data.hourly_rate_minor, 40000);
    assert.equal(compRes.data.bonus_minor, 150000);

    // Reload /api/administration/pnl and confirm saved compensation persists
    const reloadedComp = (await api('/api/administration/pnl', { token: dirToken })).data
      .payroll.sections.find(s => s.key === 'kitchen').members.find(m => m.username === 'assistchef');
    assert.equal(reloadedComp.hourlyRateMinor, 40000);
    assert.equal(reloadedComp.bonusMinor, 150000);

    // 3. Clock in & check live QR open shift wage toggle (includeOpenShifts)
    const attQr = (await api('/api/administration/attendance-qr', { token: dirToken })).data;
    const scanIn = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'assistchef', passcode: 'kitchen123', notes: 'AT-37 shift' }
    });
    assert.ok(scanIn.status === 200 || scanIn.status === 201);

    const openOff = (await api('/api/administration/pnl', { token: dirToken })).data;
    const acOff = openOff.payroll.sections.find(s => s.key === 'kitchen').members.find(m => m.username === 'assistchef');
    assert.equal(acOff.isClockedIn, true);
    assert.equal(acOff.bonusAppliedMinor, 150000);
    assert.equal(openOff.pnlSettings.includeOpenShifts, false);

    // Enable includeOpenShifts and verify persisted flag & live shift tracking
    const openToggleOn = await api('/api/administration/pnl-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        deductKdv: true,
        includeWaste: true,
        includePayroll: true,
        includeOperatingExpenses: true,
        prorateMonthly: true,
        includeOpenShifts: true
      }
    });
    assert.equal(openToggleOn.status, 200);
    const openOn = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.equal(openOn.pnlSettings.includeOpenShifts, true);
    const acOn = openOn.payroll.sections.find(s => s.key === 'kitchen').members.find(m => m.username === 'assistchef');
    assert.equal(acOn.isClockedIn, true);
    assert.ok(typeof acOn.liveOpenWageMinor === 'number' && acOn.liveOpenWageMinor >= 0);

    // Restore includeOpenShifts to false and clock out cleanly
    await api('/api/administration/pnl-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        deductKdv: true,
        includeWaste: true,
        includePayroll: true,
        includeOperatingExpenses: true,
        prorateMonthly: true,
        includeOpenShifts: false
      }
    });
    const scanOut = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'assistchef', passcode: 'kitchen123' }
    });
    assert.equal(scanOut.status, 200);
    assert.equal(scanOut.data.action, 'clock_out');

    // 4. Operating Expenses CRUD (create, edit, exclude, re-include, delete) + net P&L impact
    const addExp = await api('/api/administration/expenses', {
      method: 'POST',
      token: dirToken,
      body: {
        name: 'AT-37 Linen & Cleaning',
        category: 'cleaning',
        amountMinor: 500000, // TRY 5,000
        recurrence: 'monthly',
        includeInPnl: true
      }
    });
    assert.equal(addExp.status, 201);
    const expId = addExp.data.id;

    const pnlWithExp = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnlWithExp.operatingExpenses.some(e => e.id === expId && e.appliedMinor === 500000));

    // Edit expense amount & category
    const editExp = await api(`/api/administration/expenses/${expId}`, {
      method: 'PATCH',
      token: dirToken,
      body: { category: 'maintenance', amountMinor: 750000 }
    });
    assert.equal(editExp.status, 200);
    const pnlEditedExp = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnlEditedExp.operatingExpenses.some(e => e.id === expId && e.category === 'maintenance' && e.appliedMinor === 750000));
    assert.equal(pnlEditedExp.profitAndLoss.netProfitMinor, pnlWithExp.profitAndLoss.netProfitMinor - 250000);

    // Exclude from P&L
    const toggleOffExp = await api(`/api/administration/expenses/${expId}`, {
      method: 'PATCH',
      token: dirToken,
      body: { includeInPnl: false }
    });
    assert.equal(toggleOffExp.status, 200);
    const pnlWithoutThisExp = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.equal(
      pnlWithoutThisExp.profitAndLoss.operatingExpensesMinor,
      pnlEditedExp.profitAndLoss.operatingExpensesMinor - 750000
    );

    // Re-include in P&L
    const toggleOnExp = await api(`/api/administration/expenses/${expId}`, {
      method: 'PATCH',
      token: dirToken,
      body: { includeInPnl: true }
    });
    assert.equal(toggleOnExp.status, 200);
    const pnlReincluded = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.equal(
      pnlReincluded.profitAndLoss.operatingExpensesMinor,
      pnlEditedExp.profitAndLoss.operatingExpensesMinor
    );

    const delExp = await api(`/api/administration/expenses/${expId}`, {
      method: 'DELETE',
      token: dirToken
    });
    assert.equal(delExp.status, 204);

    // 5. Flexible P&L settings toggle (exclude payroll & operating expenses -> persisted in both /pnl and /overview)
    const setOff = await api('/api/administration/pnl-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        deductKdv: true,
        includeWaste: true,
        includePayroll: false,
        includeOperatingExpenses: false,
        prorateMonthly: true,
        includeOpenShifts: false
      }
    });
    assert.equal(setOff.status, 200);
    const pnlMinimal = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.equal(pnlMinimal.profitAndLoss.appliedPayrollMinor, 0);
    assert.equal(pnlMinimal.profitAndLoss.appliedOperatingExpensesMinor, 0);
    assert.equal(pnlMinimal.profitAndLoss.netProfitMinor, pnlMinimal.profitAndLoss.grossProfitMinor);
    const ovMinimal = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.equal(ovMinimal.pnlSettings.includePayroll, false);
    assert.equal(ovMinimal.pnlSettings.includeOperatingExpenses, false);

    // Restore default P&L settings
    await api('/api/administration/pnl-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        deductKdv: true,
        includeWaste: true,
        includePayroll: true,
        includeOperatingExpenses: true,
        prorateMonthly: true,
        includeOpenShifts: false
      }
    });
    const pnlFull = (await api('/api/administration/pnl', { token: dirToken })).data;
    assert.ok(pnlFull.profitAndLoss.appliedPayrollMinor > 0);
    assert.ok(pnlFull.profitAndLoss.netProfitMinor < pnlFull.profitAndLoss.grossProfitMinor);

    // 6. Compensation editing is restricted to Administration only (removed from Admin)
    const adminToken = await login('admin', 'admin123');
    const adminBlockedOld = await api(`/api/admin/staff/${assistChef.id}/compensation`, {
      method: 'PATCH',
      token: adminToken,
      body: { hourlyRateMinor: 42000 }
    });
    assert.equal(adminBlockedOld.status, 404);
    const adminBlockedNew = await api(`/api/administration/staff/${assistChef.id}/compensation`, {
      method: 'PATCH',
      token: adminToken,
      body: { hourlyRateMinor: 42000 }
    });
    assert.equal(adminBlockedNew.status, 403);
    const dirEditPay = await api(`/api/administration/staff/${assistChef.id}/compensation`, {
      method: 'PATCH',
      token: dirToken,
      body: {
        department: 'kitchen',
        jobTitle: 'Assistant Chef',
        payType: 'hourly',
        hourlyRateMinor: 42000,
        bonusMinor: 160000
      }
    });
    assert.equal(dirEditPay.status, 200);
    assert.equal(dirEditPay.data.hourly_rate_minor, 42000);
    assert.equal(dirEditPay.data.bonus_minor, 160000);

    // 7. Disabling a clocked-in employee auto-closes their open shift and blocks QR + manual clock-in
    const clockInBeforeDisable = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'assistchef', passcode: 'kitchen123', notes: 'Before disable' }
    });
    assert.ok(clockInBeforeDisable.status === 200 || clockInBeforeDisable.status === 201);

    const disableRes = await api(`/api/admin/staff/${assistChef.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { role: 'kitchen', active: false }
    });
    assert.equal(disableRes.status, 204);

    // Verify open shift was auto-closed
    const afterDisablePnl = (await api('/api/administration/pnl', { token: dirToken })).data;
    const acDisabled = afterDisablePnl.payroll.sections.find(s => s.key === 'kitchen').members.find(m => m.username === 'assistchef');
    assert.equal(acDisabled.isClockedIn, false, 'disabled employee open shift must be auto-closed');

    // QR clock-in blocked with 403
    const blockedQr = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'assistchef', passcode: 'kitchen123' }
    });
    assert.equal(blockedQr.status, 403);

    // Manual clock-in blocked with 403
    const blockedManual = await api('/api/administration/attendance', {
      method: 'POST',
      token: dirToken,
      body: { staffId: assistChef.id, status: 'present', notes: 'Should fail' }
    });
    assert.equal(blockedManual.status, 403);

    // Re-enable restores clock-in capability
    const enableRes = await api(`/api/admin/staff/${assistChef.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { role: 'kitchen', active: true }
    });
    assert.equal(enableRes.status, 204);

    // 8. Soft-deleting a clocked-in employee also auto-closes open shift and blocks QR clock-in
    const tempCreate = await api('/api/admin/staff', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Temp Shift', username: 'tempshift1', role: 'cashier', passcode: 'shift123' }
    });
    assert.equal(tempCreate.status, 201);
    const tempRow = (await api('/api/admin/overview', { token: adminToken })).data.staff.find(s => s.username === 'tempshift1');
    const tempIn = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'tempshift1', passcode: 'shift123' }
    });
    assert.ok(tempIn.status === 200 || tempIn.status === 201);
    const tempDel = await api(`/api/admin/staff/${tempRow.id}`, { method: 'DELETE', token: adminToken });
    assert.equal(tempDel.status, 204);
    const tempBlocked = await api(`/api/attendance-qr/${attQr.token}/scan`, {
      method: 'POST',
      body: { username: 'tempshift1', passcode: 'shift123' }
    });
    assert.equal(tempBlocked.status, 403);
  });

  test('AT-38: Project-wide duplicate prevention across menu, add-ons, tables, supplies, expenses, waitlist, and attendance', async () => {
    const adminToken = await login('admin', 'admin123');
    const dirToken = await login('director', 'director123');
    const cashierToken = await login('cashier', 'cashier123');

    // 1. Duplicate menu item + size (case-insensitive)
    const dupMenu = await api('/api/admin/menu', {
      method: 'POST',
      token: adminToken,
      body: {
        category: 'Pizza',
        name: '  wood-fired   margherita  ',
        size: 'medium',
        description: 'Duplicate test',
        price: 56000,
        calories: 680,
        proteinG: 28,
        fiberG: 5,
        minutes: 9,
        capacity: 2,
        stock: 10,
        mealRole: 'main'
      }
    });
    assert.equal(dupMenu.status, 409);

    // 2. Duplicate craft add-on (case-insensitive)
    const dupAddon = await api('/api/admin/addons', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'extra   buffalo mozzarella',
        section: 'cheese',
        price: 3500,
        calories: 110,
        proteinG: 7,
        fiberG: 0,
        minutes: 0
      }
    });
    assert.equal(dupAddon.status, 409);

    // 3. Duplicate table label (case-insensitive) with new slug
    const dupTable = await api('/api/admin/tables', {
      method: 'POST',
      token: adminToken,
      body: { label: '  table   01 ', qrSlug: 'table-dup-99' }
    });
    assert.equal(dupTable.status, 409);

    // 4. Duplicate raw supply name (case-insensitive)
    const dupSupply = await api('/api/administration/inventory', {
      method: 'POST',
      token: dirToken,
      body: {
        name: 'cold-pressed   olive oil',
        productType: 'Oils & Sauces',
        unit: 'liters',
        storageQuantity: 10,
        reorderLevel: 2
      }
    });
    assert.equal(dupSupply.status, 409);

    // 5. Duplicate operating expense (case-insensitive name + category + monthly)
    const dupExp = await api('/api/administration/expenses', {
      method: 'POST',
      token: dirToken,
      body: {
        name: '  restaurant   rent ',
        category: 'rent',
        amountMinor: 8500000,
        recurrence: 'monthly'
      }
    });
    assert.equal(dupExp.status, 409);

    // 6. Duplicate waiting waitlist party (case-insensitive)
    const wl1 = await api('/api/cashier/waitlist', {
      method: 'POST',
      token: cashierToken,
      body: { partyName: 'Dup Party AT38', partySize: 2 }
    });
    assert.equal(wl1.status, 201);
    const wl2 = await api('/api/cashier/waitlist', {
      method: 'POST',
      token: cashierToken,
      body: { partyName: '  dup party   at38 ', partySize: 3 }
    });
    assert.equal(wl2.status, 409);

    // 7. Duplicate simultaneous open shift via manual attendance
    const staffList = (await api('/api/administration/overview', { token: dirToken })).data.staff;
    const targetStaff = staffList.find(s => s.username === 'waiter') ?? staffList[0];
    const att1 = await api('/api/administration/attendance', {
      method: 'POST',
      token: dirToken,
      body: { staffId: targetStaff.id, status: 'present', notes: 'AT-38 shift 1' }
    });
    // Staff may already have an open shift from kitchen.sql seed; either 201 (newly opened) or 409 (already open)
    assert.ok(att1.status === 201 || att1.status === 409);
    const att2 = await api('/api/administration/attendance', {
      method: 'POST',
      token: dirToken,
      body: { staffId: targetStaff.id, status: 'present', notes: 'AT-38 duplicate shift' }
    });
    assert.equal(att2.status, 409);
  });

  test('AT-39: Admin & Administration edits propagate live across Customer, Kitchen, Cashier, iPad, and Administration views', async () => {
    const adminToken = await login('admin', 'admin123');
    const dirToken = await login('director', 'director123');
    const kitchenToken = await login('kitchen', 'kitchen123');
    const cashierToken = await login('cashier', 'cashier123');

    const adminOv = (await api('/api/admin/overview', { token: adminToken })).data;
    const origDish = adminOv.menu.find(m => !m.craft_base && m.active);
    assert.ok(origDish, 'Expected an active main menu dish');
    const origTable = adminOv.tables.find(t => t.active);
    assert.ok(origTable, 'Expected an active dining table');

    const customerSock = await connectSocket();
    const ipadSock = await connectSocket();
    const kitchenSock = await connectSocket();
    const cashierSock = await connectSocket();
    const administSock = await connectSocket();

    try {
      await emitAck(customerSock, 'subscribe:table', origTable.current_qr_token);
      await emitAck(ipadSock, 'subscribe:ipad', origTable.qr_slug);
      assert.equal((await emitAck(kitchenSock, 'subscribe:staff', { token: kitchenToken, role: 'kitchen' })).ok, true);
      assert.equal((await emitAck(cashierSock, 'subscribe:staff', { token: cashierToken, role: 'cashier' })).ok, true);
      assert.equal((await emitAck(administSock, 'subscribe:staff', { token: dirToken, role: 'administration' })).ok, true);

      // 1. Admin edits a dish -> Customer, Kitchen, Cashier, and Administration all notified + updated
      const editedDishName = `${origDish.name} AT39`;
      const editedDishPrice = origDish.price + 2500;
      const dishEvents = Promise.all([
        waitForEvent(customerSock, 'menu:changed'),
        waitForEvent(kitchenSock, 'kitchen:changed'),
        waitForEvent(cashierSock, 'cashier:changed'),
        waitForEvent(administSock, 'administration:changed')
      ]);
      const patchDish = await api(`/api/admin/menu/${origDish.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          category: origDish.category,
          mealRole: origDish.meal_role,
          name: editedDishName,
          description: origDish.description,
          size: origDish.size,
          price: editedDishPrice,
          calories: origDish.calories,
          proteinG: origDish.protein_g,
          fiberG: origDish.fiber_g,
          minutes: origDish.minutes,
          capacity: origDish.capacity,
          active: origDish.active
        }
      });
      assert.equal(patchDish.status, 204);
      await dishEvents;

      const custMenu = (await api('/api/menu')).data;
      const custDish = custMenu.find(m => m.id === origDish.id);
      assert.equal(custDish?.name, editedDishName);
      assert.equal(custDish?.price, editedDishPrice);

      const kitAvail = (await api('/api/staff/availability', { token: kitchenToken })).data;
      assert.equal(kitAvail.variants.find(v => v.id === origDish.id)?.name, editedDishName);

      const recAfterDish = (await api('/api/recipes', { token: dirToken })).data;
      const recDish = recAfterDish.dishes.find(d => d.id === origDish.id);
      assert.equal(recDish?.name, editedDishName);
      assert.equal(recDish?.price, editedDishPrice);

      // Restore dish
      const restoreDish = await api(`/api/admin/menu/${origDish.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          category: origDish.category,
          mealRole: origDish.meal_role,
          name: origDish.name,
          description: origDish.description,
          size: origDish.size,
          price: origDish.price,
          calories: origDish.calories,
          proteinG: origDish.protein_g,
          fiberG: origDish.fiber_g,
          minutes: origDish.minutes,
          capacity: origDish.capacity,
          active: origDish.active
        }
      });
      assert.equal(restoreDish.status, 204);

      // 2. Admin renames a table -> iPad, Customer, Cashier, and Administration all notified + updated
      const editedTableLabel = `${origTable.label} AT39`;
      const tableEvents = Promise.all([
        waitForEvent(ipadSock, 'ipad:changed'),
        waitForEvent(customerSock, 'table:changed'),
        waitForEvent(cashierSock, 'cashier:changed'),
        waitForEvent(administSock, 'administration:changed')
      ]);
      const patchTable = await api(`/api/admin/tables/${origTable.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { label: editedTableLabel, active: origTable.active }
      });
      assert.equal(patchTable.status, 204);
      await tableEvents;

      assert.equal((await api(`/api/ipad/${origTable.qr_slug}`)).data.label, editedTableLabel);
      assert.equal((await api(`/api/table/${origTable.current_qr_token}`)).data.label, editedTableLabel);
      const cashTables = (await api('/api/cashier/tables', { token: cashierToken })).data;
      assert.equal(cashTables.find(t => t.qrSlug === origTable.qr_slug)?.label, editedTableLabel);

      // Restore table label
      const restoreTable = await api(`/api/admin/tables/${origTable.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { label: origTable.label, active: origTable.active }
      });
      assert.equal(restoreTable.status, 204);

      // 3. Administration edits Product Type & Raw Supply -> Kitchen & Recipes notified + updated
      const ptAdd = await api('/api/administration/product-types', {
        method: 'POST',
        token: dirToken,
        body: { label: 'AT39 Spices' }
      });
      assert.equal(ptAdd.status, 201);
      const ptId = ptAdd.data.id;

      const supAdd = await api('/api/administration/inventory', {
        method: 'POST',
        token: dirToken,
        body: {
          name: 'AT39 Sumac',
          productType: 'AT39 Spices',
          unit: 'oz',
          storageQuantity: 25,
          reorderLevel: 5,
          unitCostMinor: 1200
        }
      });
      assert.equal(supAdd.status, 201);
      const createdSup = (await api('/api/administration/overview', { token: dirToken })).data.inventory.find(
        s => s.name === 'AT39 Sumac'
      );
      assert.ok(createdSup, 'Created supply not found');

      const ptKitchenEvt = waitForEvent(kitchenSock, 'kitchen:changed');
      const ptPatch = await api(`/api/administration/product-types/${ptId}`, {
        method: 'PATCH',
        token: dirToken,
        body: { label: 'AT39 Fine Spices', blurb: '', defaultRole: 'main', defaultCategory: 'AT39 Fine Spices', active: true }
      });
      assert.equal(ptPatch.status, 204);
      await ptKitchenEvt;

      const supKitchenEvt = waitForEvent(kitchenSock, 'kitchen:changed');
      const supPatch = await api(`/api/administration/inventory/${createdSup.id}`, {
        method: 'PATCH',
        token: dirToken,
        body: {
          name: 'AT39 Organic Sumac',
          productType: 'AT39 Fine Spices',
          unit: 'oz',
          reorderLevel: 8,
          unitCostMinor: 1750
        }
      });
      assert.equal(supPatch.status, 204);
      await supKitchenEvt;

      const kitSup = (await api('/api/kitchen/supplies', { token: kitchenToken })).data.supplies.find(
        s => String(s.id) === String(createdSup.id)
      );
      assert.equal(kitSup?.name, 'AT39 Organic Sumac');
      assert.equal(kitSup?.product_type, 'AT39 Fine Spices');
      assert.equal(kitSup?.unit, 'oz');

      const recAfterSup = (await api('/api/recipes', { token: dirToken })).data.supplies.find(
        s => String(s.id) === String(createdSup.id)
      );
      assert.equal(recAfterSup?.name, 'AT39 Organic Sumac');
      assert.equal(recAfterSup?.product_type, 'AT39 Fine Spices');
      assert.equal(recAfterSup?.unit_cost_minor, 1750);

      // Clean up temporary supply & product type
      assert.equal((await api(`/api/administration/inventory/${createdSup.id}`, { method: 'DELETE', token: dirToken })).status, 204);
      assert.equal((await api(`/api/administration/product-types/${ptId}`, { method: 'DELETE', token: dirToken })).status, 204);
    } finally {
      customerSock.disconnect();
      ipadSock.disconnect();
      kitchenSock.disconnect();
      cashierSock.disconnect();
      administSock.disconnect();
    }
  });
});
