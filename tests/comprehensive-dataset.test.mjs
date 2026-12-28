import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { io } from 'socket.io-client';

const TEST_PORT = 3119;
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
  assert.equal(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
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

const qtyOf = s => Number(s?.storage_quantity ?? s?.storageQuantity ?? s?.quantity ?? 0);

const ctx = {
  tokens: {},
  categories: {},
  dishes: {},
  craftStyle: null,
  craftStep: null,
  craftBases: {},
  addons: {},
  tables: {},
  staff: {},
  productTypes: {},
  supplies: {},
  expectedCollectedRevenueMinor: 0,
  expectedTipsMinor: 0,
  expectedRefundedMinor: 0,
  expectedCompedMinor: 0,
  expectedWasteCostMinor: 0,
  expectedRecipeCogsMinor: 0,
  supplyUsage: {
    pistachio: 0,
    sumac: 0,
    pomegranate: 0,
    wagyu: 0
  },
  sessionIds: {},
  orderCounts: {}
};

before(async () => {
  serverProc = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      HOST: '127.0.0.1',
      DATABASE_URL: 'pglite://memory',
      STAFF_KEY: 'dataset-e2e-signing-key-2026-secure',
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
  if (serverProc && !serverProc.killed) serverProc.kill();
});

describe('DineCraft Comprehensive Full-Project Dataset E2E Suite', () => {
  test('Stage 1: Admin catalog, categories, craft builder, tables, staff dataset & role boundaries', async () => {
    const [adminToken, dirToken, kitchenToken, cashierToken] = await Promise.all([
      login('admin', 'admin123'),
      login('director', 'director123'),
      login('kitchen', 'kitchen123'),
      login('cashier', 'cashier123')
    ]);
    ctx.tokens = { admin: adminToken, director: dirToken, kitchen: kitchenToken, cashier: cashierToken };

    // 2 Main Menu Categories
    for (const cat of [
      { key: 'ottoman', kind: 'menu_category', label: 'Ottoman Specials', blurb: 'Heritage palace recipes', defaultRole: 'main' },
      { key: 'mocktails', kind: 'menu_category', label: 'Signature Mocktails', blurb: 'Zero-proof botanical drinks', defaultRole: 'drink' }
    ]) {
      const r = await api('/api/admin/categories', { method: 'POST', token: adminToken, body: cat });
      assert.equal(r.status, 201, `Create category ${cat.label}: ${JSON.stringify(r.data)}`);
      ctx.categories[cat.key] = r.data;
    }

    // 1 Craft Style & 1 Builder Step
    const cs = await api('/api/admin/categories', {
      method: 'POST',
      token: adminToken,
      body: { kind: 'craft_base', label: 'Istanbul Mezze Bowl', blurb: 'Build your Anatolian bowl', defaultRole: 'main', defaultCategory: 'Ottoman Specials' }
    });
    assert.equal(cs.status, 201, `Create craft style: ${JSON.stringify(cs.data)}`);
    ctx.craftStyle = cs.data;

    const st = await api('/api/admin/categories', {
      method: 'POST',
      token: adminToken,
      body: { kind: 'addon_section', label: 'Chef Sauces', blurb: 'House-made glazes & oils', defaultRole: 'side' }
    });
    assert.equal(st.status, 201, `Create builder step: ${JSON.stringify(st.data)}`);
    ctx.craftStep = st.data;

    // 4 Main Menu Dishes (EN + TR + dietary tags)
    const dishDefs = [
      {
        ref: 'wagyuKebab',
        category: 'Ottoman Specials',
        mealRole: 'main',
        name: 'Sultan Wagyu Kebab',
        description: 'Charcoal-grilled wagyu with Antep pistachio dust.',
        nameTr: 'Sultan Wagyu Kebabı',
        descriptionTr: 'Antep fıstıklı kömür ateşinde pişmiş wagyu kebap.',
        size: 'Regular',
        price: 120000,
        calories: 820,
        proteinG: 54,
        fiberG: 6,
        minutes: 8,
        capacity: 4,
        stock: 30,
        dietaryTags: ['halal', 'spicy']
      },
      {
        ref: 'hunkar',
        category: 'Ottoman Specials',
        mealRole: 'main',
        name: 'Palace Hunkar Begendi',
        description: 'Slow-braised lamb over smoked eggplant puree.',
        nameTr: 'Saray Usulü Hünkar Beğendi',
        descriptionTr: 'Közlenmiş patlıcan beğendi üzerinde ağır pişmiş kuzu.',
        size: 'Regular',
        price: 90000,
        calories: 740,
        proteinG: 46,
        fiberG: 8,
        minutes: 7,
        capacity: 4,
        stock: 30,
        dietaryTags: ['halal', 'contains_dairy']
      },
      {
        ref: 'baklava',
        category: 'Ottoman Specials',
        mealRole: 'side',
        name: 'Pistachio Baklava Millefeuille',
        description: 'Crisp filo layered with Antep pistachio cream.',
        nameTr: 'Antep Fıstıklı Baklava Milföy',
        descriptionTr: 'Çıtır yufka ve Antep fıstığı kreması katmanları.',
        size: 'Single',
        price: 40000,
        calories: 510,
        proteinG: 9,
        fiberG: 4,
        minutes: 3,
        capacity: 6,
        stock: 40,
        dietaryTags: ['vegetarian', 'contains_nuts', 'contains_dairy']
      },
      {
        ref: 'hibiscus',
        category: 'Signature Mocktails',
        mealRole: 'drink',
        name: 'Bosphorus Hibiscus Fizz',
        description: 'Cold-brewed hibiscus with pomegranate glaze.',
        nameTr: 'Boğaz Hibiskus Köpüklü',
        descriptionTr: 'Nar ekşili soğuk demlenmiş hibiskus içeceği.',
        size: 'Glass',
        price: 30000,
        calories: 140,
        proteinG: 0,
        fiberG: 1,
        minutes: 2,
        capacity: 8,
        stock: 50,
        dietaryTags: ['vegan', 'gluten_free']
      }
    ];

    for (const d of dishDefs) {
      const { ref, ...payload } = d;
      const r = await api('/api/admin/menu', { method: 'POST', token: adminToken, body: payload });
      assert.equal(r.status, 201, `Create dish ${d.name}: ${JSON.stringify(r.data)}`);
    }

    // Duplicate dish rejected with 409
    const dupDish = await api('/api/admin/menu', {
      method: 'POST',
      token: adminToken,
      body: {
        category: 'Ottoman Specials',
        mealRole: 'main',
        name: '  sultan wagyu kebab ',
        size: 'regular',
        price: 120000,
        calories: 820,
        proteinG: 54,
        fiberG: 6,
        minutes: 8,
        capacity: 4,
        stock: 10
      }
    });
    assert.equal(dupDish.status, 409, 'Duplicate dish should return 409');

    // 2 Craft Bases under new Craft Style
    for (const b of [
      {
        name: 'Smoked Sumac Rice Bowl',
        description: 'Warm basmati glazed with sumac butter.',
        size: 'Regular',
        price: 60000,
        calories: 560,
        proteinG: 18,
        fiberG: 7,
        minutes: 5,
        capacity: 5,
        stock: 30
      },
      {
        name: 'Warm Chickpea Herb Bowl',
        description: 'Roasted chickpeas with fresh Anatolian herbs.',
        size: 'Regular',
        price: 55000,
        calories: 490,
        proteinG: 20,
        fiberG: 12,
        minutes: 4,
        capacity: 5,
        stock: 30
      }
    ]) {
      const r = await api('/api/admin/menu', {
        method: 'POST',
        token: adminToken,
        body: {
          category: 'Ottoman Specials',
          mealRole: 'main',
          craftBase: ctx.craftStyle.key,
          ...b
        }
      });
      assert.equal(r.status, 201, `Create craft base ${b.name}: ${JSON.stringify(r.data)}`);
    }

    // 3 Craft Ingredients under new Builder Step linked to new Craft Style
    for (const a of [
      { name: 'Pomegranate Walnut Glaze', price: 10000, calories: 110, proteinG: 2, fiberG: 2, minutes: 1 },
      { name: 'Sumac Chili Drizzle', price: 8000, calories: 70, proteinG: 0, fiberG: 1, minutes: 0 },
      { name: 'Roasted Pistachio Crunch', price: 12000, calories: 140, proteinG: 4, fiberG: 3, minutes: 0 }
    ]) {
      const r = await api('/api/admin/addons', {
        method: 'POST',
        token: adminToken,
        body: {
          ...a,
          section: ctx.craftStep.key,
          craftBases: [ctx.craftStyle.key]
        }
      });
      assert.equal(r.status, 201, `Create addon ${a.name}: ${JSON.stringify(r.data)}`);
    }

    // Verify Customer endpoints immediately expose all new catalog items
    const [custMenu, custAddons, custCfg] = await Promise.all([
      api('/api/menu'),
      api('/api/addons'),
      api('/api/customer-config')
    ]);
    assert.equal(custMenu.status, 200);
    assert.equal(custAddons.status, 200);
    assert.equal(custCfg.status, 200);

    for (const d of dishDefs) {
      const found = custMenu.data.find(m => m.name === d.name);
      assert.ok(found, `Customer /api/menu missing ${d.name}`);
      assert.equal(found.name_tr, d.nameTr);
      ctx.dishes[d.ref] = found;
    }
    ctx.craftBases.sumacBowl = custMenu.data.find(m => m.name === 'Smoked Sumac Rice Bowl');
    ctx.craftBases.chickpeaBowl = custMenu.data.find(m => m.name === 'Warm Chickpea Herb Bowl');
    assert.ok(ctx.craftBases.sumacBowl && ctx.craftBases.chickpeaBowl);

    ctx.addons.pomGlaze = custAddons.data.find(a => a.name === 'Pomegranate Walnut Glaze');
    ctx.addons.sumacDrizzle = custAddons.data.find(a => a.name === 'Sumac Chili Drizzle');
    ctx.addons.pistachioCrunch = custAddons.data.find(a => a.name === 'Roasted Pistachio Crunch');
    assert.ok(ctx.addons.pomGlaze && ctx.addons.sumacDrizzle && ctx.addons.pistachioCrunch);

    assert.ok(custCfg.data.categories.some(c => c.label === 'Ottoman Specials'));
    assert.ok(custCfg.data.categories.some(c => c.label === 'Signature Mocktails'));
    assert.ok(custCfg.data.craftStyles.some(c => c.label === 'Istanbul Mezze Bowl'));
    assert.ok(custCfg.data.addonSections.some(c => c.label === 'Chef Sauces'));

    // 3 New Tables + Duplicate Check
    for (const t of [
      { key: 'terrace1', label: 'Terrace 01', qrSlug: 'terrace-01' },
      { key: 'terrace2', label: 'Terrace 02', qrSlug: 'terrace-02' },
      { key: 'vip', label: 'VIP Salon', qrSlug: 'vip-salon' }
    ]) {
      const r = await api('/api/admin/tables', { method: 'POST', token: adminToken, body: { label: t.label, qrSlug: t.qrSlug } });
      assert.equal(r.status, 201, `Create table ${t.qrSlug}: ${JSON.stringify(r.data)}`);
      const ipad = await api(`/api/ipad/${t.qrSlug}`);
      assert.equal(ipad.status, 200);
      assert.ok(ipad.data.currentQrToken);
      ctx.tables[t.key] = { ...t, qrToken: ipad.data.currentQrToken };
    }
    const dupTable = await api('/api/admin/tables', { method: 'POST', token: adminToken, body: { label: 'Terrace Dup', qrSlug: 'terrace-01' } });
    assert.equal(dupTable.status, 409, 'Duplicate table slug should return 409');

    const cashTables = (await api('/api/cashier/tables', { token: cashierToken })).data;
    assert.ok(cashTables.some(t => t.qrSlug === 'terrace-01'));
    assert.ok(cashTables.some(t => t.qrSlug === 'terrace-02'));
    assert.ok(cashTables.some(t => t.qrSlug === 'vip-salon'));

    // 3 New Staff Accounts across all 3 departments + Duplicate Check
    for (const s of [
      {
        name: 'Emre Yildiz',
        username: 'souschef2',
        role: 'kitchen',
        passcode: 'SousChef#2026',
        department: 'kitchen',
        jobTitle: 'Assistant Chef',
        payType: 'hourly',
        hourlyRateMinor: 40000,
        bonusMinor: 50000
      },
      {
        name: 'Zeynep Kaya',
        username: 'waiter2',
        role: 'cashier',
        passcode: 'Waiter#2026',
        department: 'service',
        jobTitle: 'Waiter',
        payType: 'hourly',
        hourlyRateMinor: 30000,
        bonusMinor: 30000
      },
      {
        name: 'Murat Demir',
        username: 'opslead',
        role: 'administration',
        passcode: 'OpsLead#2026',
        department: 'management',
        jobTitle: 'Operations Manager',
        payType: 'monthly',
        monthlySalaryMinor: 6000000,
        bonusMinor: 200000
      }
    ]) {
      const r = await api('/api/admin/staff', { method: 'POST', token: adminToken, body: s });
      assert.equal(r.status, 201, `Create staff ${s.username}: ${JSON.stringify(r.data)}`);
    }
    const dupStaff = await api('/api/admin/staff', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Other Person', username: 'souschef2', role: 'kitchen', passcode: 'Another#2026' }
    });
    assert.equal(dupStaff.status, 409, 'Duplicate staff username should return 409');

    const adminOv = (await api('/api/admin/overview', { token: adminToken })).data;
    for (const u of ['souschef2', 'waiter2', 'opslead']) {
      ctx.staff[u] = adminOv.staff.find(s => s.username === u);
      assert.ok(ctx.staff[u], `Staff ${u} missing from admin overview`);
    }

    // Verify Admin CANNOT edit salary or revoke sessions (Administration-only)
    const adminCompAttempt = await api(`/api/administration/staff/${ctx.staff.souschef2.id}/compensation`, {
      method: 'PATCH',
      token: adminToken,
      body: { department: 'kitchen', jobTitle: 'Sous Chef', payType: 'hourly', monthlySalaryMinor: 0, hourlyRateMinor: 99000, bonusMinor: 0 }
    });
    assert.equal(adminCompAttempt.status, 403);
    const adminRevokeAttempt = await api(`/api/administration/staff/${ctx.staff.opslead.id}/revoke`, {
      method: 'POST',
      token: adminToken
    });
    assert.equal(adminRevokeAttempt.status, 403);

    // Update Top Dishes (include new dish) & Category Cover photo (verify existing dish photo stays decoupled)
    const beforeCfg = (await api('/api/customer-config')).data;
    const cokeBefore = beforeCfg.images?.items?.['coca-cola-classic'];
    const topRes = await api('/api/admin/top-dishes', {
      method: 'PUT',
      token: adminToken,
      body: { itemKeys: [ctx.dishes.wagyuKebab.item_key, ...beforeCfg.topDishKeys.slice(0, 9)] }
    });
    assert.equal(topRes.status, 200);
    assert.ok(topRes.data.topDishKeys.includes(ctx.dishes.wagyuKebab.item_key));

    const imgRes = await api('/api/admin/images', {
      method: 'PUT',
      token: adminToken,
      body: { categories: { ...(beforeCfg.images?.categories ?? {}), Drinks: '/section-salads.jpg' } }
    });
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.data.images.categories.Drinks, '/section-salads.jpg');
    assert.equal(imgRes.data.images.items['coca-cola-classic'], cokeBefore, 'Category cover change must not overwrite individual dish photo');
  });

  test('Stage 2: Administration product types, raw supplies, recipes, tax/billing, expenses & payroll', async () => {
    const { director: dirToken, kitchen: kitchenToken } = ctx.tokens;

    // 2 Product Types
    for (const pt of [
      { ref: 'spices', label: 'Bosphorus Spices' },
      { ref: 'syrups', label: 'Craft Syrups' }
    ]) {
      const r = await api('/api/administration/product-types', { method: 'POST', token: dirToken, body: { label: pt.label } });
      assert.equal(r.status, 201, `Create product type ${pt.label}: ${JSON.stringify(r.data)}`);
      ctx.productTypes[pt.ref] = r.data;
    }

    // 4 Raw Supplies
    const supplyDefs = [
      { ref: 'pistachio', name: 'Antep Pistachio', productType: 'Bosphorus Spices', unit: 'g', storageQuantity: 2000, reorderLevel: 200, unitCostMinor: 150 },
      { ref: 'sumac', name: 'Sumac Blend', productType: 'Bosphorus Spices', unit: 'g', storageQuantity: 1000, reorderLevel: 100, unitCostMinor: 80 },
      { ref: 'pomegranate', name: 'Pomegranate Glaze', productType: 'Craft Syrups', unit: 'ml', storageQuantity: 1500, reorderLevel: 150, unitCostMinor: 60 },
      { ref: 'wagyu', name: 'Wagyu Striploin', productType: 'Proteins & Meat', unit: 'g', storageQuantity: 5000, reorderLevel: 500, unitCostMinor: 220 }
    ];
    for (const s of supplyDefs) {
      const { ref, ...payload } = s;
      const r = await api('/api/administration/inventory', { method: 'POST', token: dirToken, body: payload });
      assert.equal(r.status, 201, `Create supply ${s.name}: ${JSON.stringify(r.data)}`);
    }

    const mgmtOv = (await api('/api/administration/overview', { token: dirToken })).data;
    const kitSups = (await api('/api/kitchen/supplies', { token: kitchenToken })).data.supplies;
    const recInit = (await api('/api/recipes', { token: dirToken })).data;

    for (const s of supplyDefs) {
      const foundMgmt = mgmtOv.inventory.find(i => i.name === s.name);
      const foundKit = kitSups.find(i => i.name === s.name);
      const foundRec = recInit.supplies.find(i => i.name === s.name);
      assert.ok(foundMgmt && foundKit && foundRec, `Supply ${s.name} missing from Mgmt/Kitchen/Recipes`);
      ctx.supplies[s.ref] = { ...s, id: Number(foundMgmt.id) };
    }

    // Attach exact recipe lines to new Main Dishes, Craft Base & Craft Ingredient
    const setVarRecipe = async (variantId, lines) => {
      const r = await api(`/api/recipes/variant/${variantId}`, { method: 'PUT', token: dirToken, body: { lines } });
      assert.equal(r.status, 204, `Set variant recipe ${variantId}: ${JSON.stringify(r.data)}`);
    };
    const setAddonRecipe = async (addonId, lines) => {
      const r = await api(`/api/recipes/addon/${addonId}`, { method: 'PUT', token: dirToken, body: { lines } });
      assert.equal(r.status, 204, `Set addon recipe ${addonId}: ${JSON.stringify(r.data)}`);
    };

    // Sultan Wagyu Kebab: 200g Wagyu + 20g Pistachio = 200*220 + 20*150 = 47,000 minor
    await setVarRecipe(ctx.dishes.wagyuKebab.id, [
      { inventoryItemId: ctx.supplies.wagyu.id, quantity: 200 },
      { inventoryItemId: ctx.supplies.pistachio.id, quantity: 20 }
    ]);
    // Palace Hunkar Begendi: 15g Sumac = 1,200 minor
    await setVarRecipe(ctx.dishes.hunkar.id, [
      { inventoryItemId: ctx.supplies.sumac.id, quantity: 15 }
    ]);
    // Pistachio Baklava: 40g Pistachio = 6,000 minor
    await setVarRecipe(ctx.dishes.baklava.id, [
      { inventoryItemId: ctx.supplies.pistachio.id, quantity: 40 }
    ]);
    // Bosphorus Hibiscus Fizz: 30ml Pomegranate = 1,800 minor
    await setVarRecipe(ctx.dishes.hibiscus.id, [
      { inventoryItemId: ctx.supplies.pomegranate.id, quantity: 30 }
    ]);
    // Smoked Sumac Rice Bowl (Craft Base): 25g Sumac = 2,000 minor
    await setVarRecipe(ctx.craftBases.sumacBowl.id, [
      { inventoryItemId: ctx.supplies.sumac.id, quantity: 25 }
    ]);
    // Pomegranate Walnut Glaze (Craft Ingredient): 20ml Pomegranate = 1,200 minor
    await setAddonRecipe(ctx.addons.pomGlaze.id, [
      { inventoryItemId: ctx.supplies.pomegranate.id, quantity: 20 }
    ]);

    // Configure Restaurant Tax & Billing: exclusive 10% KDV + 10% Service + 50 TRY Cover Fee
    const billRes = await api('/api/administration/billing-settings', {
      method: 'PUT',
      token: dirToken,
      body: {
        taxMode: 'exclusive',
        taxLabel: 'KDV',
        taxRatePct: 10,
        serviceLabel: 'Service charge',
        serviceChargePct: 10,
        coverFeeMinor: 5000,
        applyToOpenSessions: true
      }
    });
    assert.equal(billRes.status, 200);
    assert.equal(billRes.data.billingSettings.taxMode, 'exclusive');
    assert.equal(billRes.data.billingSettings.taxRatePct, 10);

    // 2 Operating Expenses (one included, one excluded)
    const exp1 = await api('/api/administration/expenses', {
      method: 'POST',
      token: dirToken,
      body: { name: 'Live Music Trio', category: 'marketing', amountMinor: 1200000, recurrence: 'one_time', includeInPnl: true, notes: 'Friday gala' }
    });
    assert.equal(exp1.status, 201);
    const exp2 = await api('/api/administration/expenses', {
      method: 'POST',
      token: dirToken,
      body: { name: 'Optional Decor', category: 'other', amountMinor: 500000, recurrence: 'one_time', includeInPnl: false, notes: 'Excluded from P&L' }
    });
    assert.equal(exp2.status, 201);

    // Edit souschef2 compensation (hourly 450 TRY/hr, bonus 750 TRY)
    const compRes = await api(`/api/administration/staff/${ctx.staff.souschef2.id}/compensation`, {
      method: 'PATCH',
      token: dirToken,
      body: {
        department: 'kitchen',
        jobTitle: 'Senior Assistant Chef',
        payType: 'hourly',
        monthlySalaryMinor: 0,
        hourlyRateMinor: 45000,
        bonusMinor: 75000
      }
    });
    assert.equal(compRes.status, 200);

    const pnlAfterSetup = (await api('/api/administration/pnl', { token: dirToken })).data;
    const scMember = pnlAfterSetup.payroll.sections
      .find(s => s.key === 'kitchen')
      .members.find(m => m.username === 'souschef2');
    assert.equal(scMember.hourlyRateMinor, 45000);
    assert.equal(scMember.bonusMinor, 75000);
    assert.equal(scMember.jobTitle, 'Senior Assistant Chef');
  });

  test('Stage 3: Attendance QR portal clock-in/out, QR rotation & session revocation', async () => {
    const { director: dirToken } = ctx.tokens;

    const qrRes = await api('/api/administration/attendance-qr', { token: dirToken });
    assert.equal(qrRes.status, 200);
    const oldToken = qrRes.data.token;
    assert.equal((await api(`/api/attendance-qr/${oldToken}`)).status, 200);

    // Clock in souschef2 and waiter2 via Attendance QR
    const ci1 = await api(`/api/attendance-qr/${oldToken}/scan`, {
      method: 'POST',
      body: { username: 'souschef2', passcode: 'SousChef#2026', notes: 'Evening prep' }
    });
    assert.ok([200, 201].includes(ci1.status), `ci1 status ${ci1.status}: ${JSON.stringify(ci1.data)}`);
    assert.equal(ci1.data.action, 'clock_in');

    const ci2 = await api(`/api/attendance-qr/${oldToken}/scan`, {
      method: 'POST',
      body: { username: 'waiter2', passcode: 'Waiter#2026', notes: 'Terrace shift' }
    });
    assert.ok([200, 201].includes(ci2.status), `ci2 status ${ci2.status}: ${JSON.stringify(ci2.data)}`);
    assert.equal(ci2.data.action, 'clock_in');

    // Manual attendance for opslead
    const manualAtt = await api('/api/administration/attendance', {
      method: 'POST',
      token: dirToken,
      body: { staffId: ctx.staff.opslead.id, status: 'present', notes: 'Manual check-in' }
    });
    assert.equal(manualAtt.status, 201);

    // Rotate Attendance QR -> old token 410, new token 200
    const rotRes = await api('/api/administration/attendance-qr/rotate', { method: 'POST', token: dirToken });
    assert.equal(rotRes.status, 200);
    const newToken = rotRes.data.token;
    assert.notEqual(newToken, oldToken);
    assert.equal((await api(`/api/attendance-qr/${oldToken}`)).status, 410);
    assert.equal((await api(`/api/attendance-qr/${newToken}`)).status, 200);

    // Clock out waiter2 with new QR token
    const co2 = await api(`/api/attendance-qr/${newToken}/scan`, {
      method: 'POST',
      body: { username: 'waiter2', passcode: 'Waiter#2026', notes: 'Shift complete' }
    });
    assert.equal(co2.status, 200);
    assert.equal(co2.data.action, 'clock_out');

    // Login as opslead, revoke session from Administration, verify immediate 401
    const opsToken = await login('opslead', 'OpsLead#2026');
    assert.equal((await api('/api/staff/me', { token: opsToken })).status, 200);
    const revRes = await api(`/api/administration/staff/${ctx.staff.opslead.id}/revoke`, {
      method: 'POST',
      token: dirToken
    });
    assert.equal(revRes.status, 204);
    assert.equal((await api('/api/staff/me', { token: opsToken })).status, 401);
  });

  test('Stage 4: Multi-table dining service (Tables A, B, C, waitlist, hold/fire, bill consensus, void/refund, Apple Pay demo, transfer/merge)', async () => {
    const { director: dirToken, kitchen: kitchenToken, cashier: cashierToken } = ctx.tokens;

    // ===================== TABLE A: terrace-01 =====================
    const tAQr = ctx.tables.terrace1.qrToken;
    const wl = await api('/api/cashier/waitlist', {
      method: 'POST',
      token: cashierToken,
      body: { partyName: 'Yilmaz Family', partySize: 4 }
    });
    assert.equal(wl.status, 201);
    const wlList = (await api('/api/cashier/waitlist', { token: cashierToken })).data;
    const yilmaz = wlList.find(w => w.partyName === 'Yilmaz Family');
    assert.ok(yilmaz);
    assert.equal((await api(`/api/cashier/waitlist/${yilmaz.id}/seat`, {
      method: 'POST',
      token: cashierToken,
      body: { tableSlug: 'terrace-01' }
    })).status, 204);

    // Waitlist seating does NOT auto-open session
    const preStateA = (await api(`/api/table/${tAQr}`)).data;
    assert.equal(preStateA.session, null);

    // Phone 1 & Phone 2 submit first orders simultaneously -> ONE shared session
    const p1Dev = randomUUID();
    const p2Dev = randomUUID();
    const p3Dev = randomUUID();
    const p1Req = randomUUID();
    const [o1, o2] = await Promise.all([
      api(`/api/table/${tAQr}/orders`, {
        method: 'POST',
        body: { deviceId: p1Dev, requestId: p1Req, items: [{ id: ctx.dishes.wagyuKebab.id, quantity: 1 }] }
      }),
      api(`/api/table/${tAQr}/orders`, {
        method: 'POST',
        body: { deviceId: p2Dev, requestId: randomUUID(), items: [{ id: ctx.dishes.hunkar.id, quantity: 1 }] }
      })
    ]);
    assert.equal(o1.status, 204);
    assert.equal(o2.status, 204);

    // Phone 1 retries exact same requestId -> idempotent
    const retry1 = await api(`/api/table/${tAQr}/orders`, {
      method: 'POST',
      body: { deviceId: p1Dev, requestId: p1Req, items: [{ id: ctx.dishes.wagyuKebab.id, quantity: 1 }] }
    });
    assert.equal(retry1.status, 204);

    let stateA = (await api(`/api/table/${tAQr}`)).data;
    assert.ok(stateA.session);
    assert.equal(stateA.orders.length, 2, 'Idempotent retry must not duplicate order');
    const expectedSubA1 = ctx.dishes.wagyuKebab.price + ctx.dishes.hunkar.price;
    assert.equal(stateA.billing.subtotalMinor, expectedSubA1);
    assert.equal(stateA.billing.taxMinor, Math.round(expectedSubA1 * 0.1));
    assert.equal(stateA.billing.serviceMinor, Math.round(expectedSubA1 * 0.1));
    assert.equal(stateA.billing.coverFeeMinor, 5000);
    ctx.sessionIds.tableA = stateA.session;

    // Phone 3 places held dessert course + an extra drink to test cancel ownership
    assert.equal((await api(`/api/table/${tAQr}/orders`, {
      method: 'POST',
      body: {
        deviceId: p3Dev,
        requestId: randomUUID(),
        course: 'dessert',
        holdCourse: true,
        items: [{ id: ctx.dishes.baklava.id, quantity: 1 }]
      }
    })).status, 204);
    assert.equal((await api(`/api/table/${tAQr}/orders`, {
      method: 'POST',
      body: {
        deviceId: p3Dev,
        requestId: randomUUID(),
        items: [{ id: ctx.dishes.hibiscus.id, quantity: 1 }]
      }
    })).status, 204);

    stateA = (await api(`/api/table/${tAQr}`)).data;
    const heldDessert = stateA.orders.find(o => o.held_until_fired);
    const p3CancelOrder = stateA.orders.find(o => o.device_id === p3Dev && !o.held_until_fired);
    assert.ok(heldDessert && p3CancelOrder);

    // Phone 2 cannot cancel Phone 3's unstarted order -> 403; Phone 3 can -> 204
    assert.equal((await api(`/api/table/${tAQr}/orders/${p3CancelOrder.id}`, {
      method: 'DELETE',
      body: { sessionId: stateA.session, deviceId: p2Dev }
    })).status, 403);
    assert.equal((await api(`/api/table/${tAQr}/orders/${p3CancelOrder.id}`, {
      method: 'DELETE',
      body: { sessionId: stateA.session, deviceId: p3Dev }
    })).status, 204);

    // Call Waiter -> Cashier resolves
    assert.equal((await api(`/api/table/${tAQr}/service-request`, {
      method: 'POST',
      body: { kind: 'Water & Napkins', note: 'Still water please' }
    })).status, 201);
    const tACashPre = (await api('/api/cashier/tables', { token: cashierToken })).data.find(t => t.qrSlug === 'terrace-01');
    assert.ok(tACashPre.serviceRequests.length >= 1);
    assert.equal((await api(`/api/cashier/service-requests/${tACashPre.serviceRequests[0].id}/resolve`, {
      method: 'POST',
      token: cashierToken
    })).status, 204);

    // Early bill request while kitchen orders incomplete -> 409
    assert.equal((await api(`/api/table/${tAQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: stateA.session, deviceId: p1Dev, scope: 'shared' }
    })).status, 409);

    // Kitchen starts & finishes the 2 immediate orders, fires held dessert, starts & finishes it
    const immOrders = stateA.orders.filter(o => !o.held_until_fired && o.id !== p3CancelOrder.id);
    for (const ord of immOrders) {
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }
    ctx.supplyUsage.wagyu += 200;
    ctx.supplyUsage.pistachio += 20;
    ctx.supplyUsage.sumac += 15;
    ctx.expectedRecipeCogsMinor += 200 * 220 + 20 * 150 + 15 * 80;

    // Fire held dessert & cook it
    assert.equal((await api(`/api/staff/orders/${heldDessert.id}/fire`, { method: 'POST', token: kitchenToken })).status, 204);
    assert.equal((await api(`/api/kitchen/orders/${heldDessert.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
    assert.equal((await api(`/api/kitchen/orders/${heldDessert.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    ctx.supplyUsage.pistachio += 40;
    ctx.expectedRecipeCogsMinor += 40 * 150;

    // 3-device shared bill consensus
    const br1 = await api(`/api/table/${tAQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: stateA.session, deviceId: p1Dev, scope: 'shared' }
    });
    assert.equal(br1.status, 200);
    assert.equal(br1.data.billRequestedAt, null);

    const br2 = await api(`/api/table/${tAQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: stateA.session, deviceId: p2Dev, scope: 'shared' }
    });
    assert.equal(br2.status, 200);
    assert.equal(br2.data.billRequestedAt, null);

    const br3 = await api(`/api/table/${tAQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: stateA.session, deviceId: p3Dev, scope: 'shared' }
    });
    assert.equal(br3.status, 200);
    assert.ok(br3.data.billRequestedAt, 'Shared bill should trigger once all 3 devices approve');

    // Submit 5-star review BEFORE closing Table A (so QR token is still valid)
    const revRes = await api(`/api/table/${tAQr}/review`, {
      method: 'POST',
      body: { sessionId: stateA.session, rating: 5, foodRating: 5, serviceRating: 5, comment: 'Dataset E2E: Unforgettable Bosphorus feast!' }
    });
    assert.equal(revRes.status, 204);
    const mgmtRevList = (await api('/api/administration/overview', { token: dirToken })).data.reviews;
    const myRev = mgmtRevList.find(r => r.comment === 'Dataset E2E: Unforgettable Bosphorus feast!');
    assert.ok(myRev);
    assert.equal((await api(`/api/administration/reviews/${myRev.id}`, {
      method: 'PATCH',
      token: dirToken,
      body: { status: 'reviewed' }
    })).status, 204);

    // Cashier comps Baklava item -> bill drops
    stateA = (await api(`/api/table/${tAQr}`)).data;
    const baklavaItem = stateA.orders.flatMap(o => o.items).find(i => i.name === 'Pistachio Baklava Millefeuille');
    assert.ok(baklavaItem);
    const compItem = await api(`/api/staff/order-items/${baklavaItem.id}/void`, {
      method: 'POST',
      token: cashierToken,
      body: { type: 'comp', reason: 'VIP courtesy' }
    });
    assert.equal(compItem.status, 200);
    ctx.expectedCompedMinor += ctx.dishes.baklava.price;
    // P&L COGS tracks non-voided order items (comped item value is tracked in compedMinor).
    ctx.expectedRecipeCogsMinor -= 40 * 150;

    stateA = (await api(`/api/table/${tAQr}`)).data;
    assert.equal(stateA.billing.subtotalMinor, ctx.dishes.wagyuKebab.price + ctx.dishes.hunkar.price);

    // Cashier records test cash payment, refunds it, then pays full balance by card + 100 TRY tip & closes Table A
    const refundAmt = 20000;
    const payRefundTest = await api('/api/cashier/tables/terrace-01/payments', {
      method: 'POST',
      token: cashierToken,
      body: { sessionId: stateA.session, amountMinor: refundAmt, method: 'cash', note: 'Mistake cash entry' }
    });
    assert.equal(payRefundTest.status, 204);
    stateA = (await api(`/api/table/${tAQr}`)).data;
    const cashPay = stateA.payments.find(p => p.method === 'cash' && Number(p.amount_minor ?? p.amountMinor) === refundAmt);
    assert.ok(cashPay, `Cash payment not found in ${JSON.stringify(stateA.payments)}`);
    assert.equal((await api(`/api/staff/payments/${cashPay.id}/refund`, {
      method: 'POST',
      token: cashierToken,
      body: { reason: 'Wrong tender recorded' }
    })).status, 200);
    ctx.expectedRefundedMinor += refundAmt;

    stateA = (await api(`/api/table/${tAQr}`)).data;
    const balanceA = stateA.balanceMinor;
    const tipA = 10000;
    assert.equal((await api('/api/cashier/tables/terrace-01/payments', {
      method: 'POST',
      token: cashierToken,
      body: { sessionId: stateA.session, amountMinor: balanceA, tipMinor: tipA, method: 'card', note: 'Final card' }
    })).status, 204);
    ctx.expectedCollectedRevenueMinor += balanceA;
    ctx.expectedTipsMinor += tipA;

    const closeA = await api('/api/cashier/tables/terrace-01/session', {
      method: 'POST',
      token: cashierToken,
      body: { action: 'close', sessionId: stateA.session }
    });
    assert.equal(closeA.status, 200);
    assert.equal((await api(`/api/table/${tAQr}`)).status, 410, 'Table A old QR must expire on close');
    const newQrA = (await api('/api/ipad/terrace-01')).data.currentQrToken;
    assert.notEqual(newQrA, tAQr);
    ctx.tables.terrace1.qrToken = newQrA;

    // ===================== TABLE B: terrace-02 (Craft Meal + Individual Bill + Apple Pay Demo) =====================
    const tBQr = ctx.tables.terrace2.qrToken;
    const b1Dev = randomUUID();
    const b2Dev = randomUUID();
    assert.equal((await api(`/api/table/${tBQr}/orders`, {
      method: 'POST',
      body: { deviceId: b1Dev, requestId: randomUUID(), items: [{ id: ctx.dishes.hibiscus.id, quantity: 1 }] }
    })).status, 204);
    assert.equal((await api(`/api/table/${tBQr}/orders`, {
      method: 'POST',
      body: {
        deviceId: b2Dev,
        requestId: randomUUID(),
        items: [{ id: ctx.craftBases.sumacBowl.id, quantity: 1, addonIds: [ctx.addons.pomGlaze.id] }]
      }
    })).status, 204);

    let stateB = (await api(`/api/table/${tBQr}`)).data;
    ctx.sessionIds.tableB = stateB.session;
    for (const ord of stateB.orders) {
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }
    ctx.supplyUsage.pomegranate += 30 + 20;
    ctx.supplyUsage.sumac += 25;
    ctx.expectedRecipeCogsMinor += 30 * 60 + 25 * 80 + 20 * 60;

    // Individual bill request by b1Dev
    const indReq = await api(`/api/table/${tBQr}/bill-request`, {
      method: 'POST',
      body: { sessionId: stateB.session, deviceId: b1Dev, scope: 'individual' }
    });
    assert.equal(indReq.status, 200);
    stateB = (await api(`/api/table/${tBQr}`)).data;
    assert.ok(stateB.billApproval.individualRequests.some(r => r.deviceId === b1Dev));

    // Settle Table B via Apple Pay demo with 50 TRY tip -> auto-closes & rotates QR
    stateB = (await api(`/api/table/${tBQr}`)).data;
    const balanceB = stateB.balanceMinor;
    const tipB = 5000;
    const appleRes = await api(`/api/table/${tBQr}/apple-pay-demo`, {
      method: 'POST',
      body: { sessionId: stateB.session, tipMinor: tipB }
    });
    assert.equal(appleRes.status, 200);
    assert.equal(appleRes.data.closed, true);
    ctx.expectedCollectedRevenueMinor += balanceB;
    ctx.expectedTipsMinor += tipB;

    assert.equal((await api(`/api/table/${tBQr}`)).status, 410, 'Table B old QR must expire after Apple Pay demo');
    const newQrB = (await api('/api/ipad/terrace-02')).data.currentQrToken;
    assert.notEqual(newQrB, tBQr);
    ctx.tables.terrace2.qrToken = newQrB;

    // ===================== TABLE C: vip-salon + table-02 (Assisted Order, Transfer, Merge, Per-Session Tax-Free) =====================
    assert.equal((await api('/api/cashier/tables/vip-salon/orders', {
      method: 'POST',
      token: cashierToken,
      body: { items: [{ id: ctx.dishes.wagyuKebab.id, quantity: 1 }], kitchenNote: 'VIP medium-rare' }
    })).status, 201);

    assert.equal((await api('/api/cashier/tables/vip-salon/transfer', {
      method: 'POST',
      token: cashierToken,
      body: { targetSlug: 'table-02' }
    })).status, 200);

    assert.equal((await api('/api/cashier/tables/vip-salon/orders', {
      method: 'POST',
      token: cashierToken,
      body: { items: [{ id: ctx.dishes.hunkar.id, quantity: 1 }], kitchenNote: 'Merge test' }
    })).status, 201);

    assert.equal((await api('/api/cashier/tables/table-02/merge', {
      method: 'POST',
      token: cashierToken,
      body: { targetSlug: 'vip-salon' }
    })).status, 200);

    const tCQr = (await api('/api/ipad/vip-salon')).data.currentQrToken;
    let stateC = (await api(`/api/table/${tCQr}`)).data;
    assert.ok(stateC.session);
    assert.equal(stateC.orders.length, 2, 'Merged VIP Salon should contain both orders');
    ctx.sessionIds.tableC = stateC.session;

    // Per-session Tax-Free + Waive Service + 50 TRY Discount from Administration
    const overrideRes = await api(`/api/staff/sessions/${stateC.session}/billing`, {
      method: 'PATCH',
      token: dirToken,
      body: { taxMode: 'tax_free', taxRatePct: 0, waiveService: true, discountMinor: 5000 }
    });
    assert.equal(overrideRes.status, 204);

    stateC = (await api(`/api/table/${tCQr}`)).data;
    assert.equal(stateC.billing.taxMinor, 0);
    assert.equal(stateC.billing.serviceMinor, 0);
    assert.equal(stateC.billing.discountMinor, 5000);
    assert.equal(stateC.totalMinor, stateC.billing.subtotalMinor + stateC.billing.coverFeeMinor - 5000);

    for (const ord of stateC.orders) {
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'start' } })).status, 204);
      assert.equal((await api(`/api/kitchen/orders/${ord.id}`, { method: 'POST', token: kitchenToken, body: { action: 'ready' } })).status, 204);
    }
    ctx.supplyUsage.wagyu += 200;
    ctx.supplyUsage.pistachio += 20;
    ctx.supplyUsage.sumac += 15;
    ctx.expectedRecipeCogsMinor += 200 * 220 + 20 * 150 + 15 * 80;

    const balanceC = stateC.balanceMinor;
    assert.equal((await api('/api/cashier/tables/vip-salon/payments', {
      method: 'POST',
      token: cashierToken,
      body: { sessionId: stateC.session, amountMinor: balanceC, method: 'card', note: 'VIP close' }
    })).status, 204);
    ctx.expectedCollectedRevenueMinor += balanceC;

    const closeC = await api('/api/cashier/tables/vip-salon/session', {
      method: 'POST',
      token: cashierToken,
      body: { action: 'close', sessionId: stateC.session }
    });
    assert.equal(closeC.status, 200);
  });

  test('Stage 5: Kitchen storage take, food waste, exact financial reconciliation & live Socket.IO sanity', async () => {
    const { director: dirToken, kitchen: kitchenToken, cashier: cashierToken, admin: adminToken } = ctx.tokens;

    // Kitchen withdraws 100g Antep Pistachio & logs 50g Wagyu Striploin waste
    assert.equal((await api(`/api/kitchen/supplies/${ctx.supplies.pistachio.id}/take`, {
      method: 'POST',
      token: kitchenToken,
      body: { quantity: 100, reason: 'Pastry garnish station' }
    })).status, 201);
    ctx.supplyUsage.pistachio += 100;

    assert.equal((await api('/api/kitchen/waste', {
      method: 'POST',
      token: kitchenToken,
      body: { sourceType: 'supply', itemId: ctx.supplies.wagyu.id, quantity: 50, wasteCategory: 'prep_trim', reason: 'Trimmed fat cap', deductFromStorage: true }
    })).status, 201);
    ctx.supplyUsage.wagyu += 50;
    ctx.expectedWasteCostMinor = 50 * 220; // 11,000 minor = TRY 110.00

    // Verify exact remaining raw supply quantities in Administration storage
    const mgmtOv = (await api('/api/administration/overview', { token: dirToken })).data;
    const checkQty = (ref, initial) => {
      const row = mgmtOv.inventory.find(i => Number(i.id) === ctx.supplies[ref].id);
      assert.equal(qtyOf(row), initial - ctx.supplyUsage[ref], `Storage mismatch for ${ref}`);
    };
    checkQty('pistachio', 2000);
    checkQty('sumac', 1000);
    checkQty('pomegranate', 1500);
    checkQty('wagyu', 5000);

    // Kitchen alerts (take) & waste alerts exist & acknowledge cleanly
    assert.ok(mgmtOv.kitchenAlerts.length >= 1, 'Expected kitchen take alert');
    assert.ok(mgmtOv.wasteAlerts.length >= 1, 'Expected kitchen waste alert');
    assert.equal((await api('/api/administration/kitchen-alerts/acknowledge', {
      method: 'POST',
      token: dirToken,
      body: { alertType: 'all' }
    })).status, 204);
    const mgmtOvAck = (await api('/api/administration/overview', { token: dirToken })).data;
    assert.equal(mgmtOvAck.kitchenAlerts.length, 0, 'All kitchen alerts should be acknowledged');
    assert.equal(mgmtOvAck.wasteAlerts.length, 0, 'All waste alerts should be acknowledged');

    // Complete P&L reconciliation
    const pnlData = (await api('/api/administration/pnl', { token: dirToken })).data;
    const pnl = pnlData.profitAndLoss;
    assert.equal(pnl.revenueMinor, ctx.expectedCollectedRevenueMinor, 'P&L revenue must equal exact collected payments');
    assert.equal(pnl.tipsMinor, ctx.expectedTipsMinor, 'P&L tips must equal exact 150.00 TRY (15000 minor)');
    assert.equal(pnl.refundCount, 1);
    assert.equal(pnl.refundedMinor, ctx.expectedRefundedMinor);
    assert.equal(pnl.voidCount, 1);
    assert.equal(pnl.compedMinor, ctx.expectedCompedMinor);
    assert.equal(pnl.wasteCostMinor, ctx.expectedWasteCostMinor);
    assert.equal(pnl.cogsMinor, ctx.expectedRecipeCogsMinor, 'P&L COGS must equal exact cooked recipe cost');

    // Operating expenses: Live Music Trio (included), Optional Decor (excluded)
    const expIncluded = pnlData.operatingExpenses.find(e => e.name === 'Live Music Trio');
    const expExcluded = pnlData.operatingExpenses.find(e => e.name === 'Optional Decor');
    assert.ok(expIncluded?.includeInPnl === true && expIncluded.appliedMinor === 1200000);
    assert.ok(expExcluded?.includeInPnl === false && expExcluded.appliedMinor === 0);

    // Toggle includeWaste=false -> Net Profit increases by exact wasteCostMinor (11,000 minor)
    assert.equal((await api('/api/administration/pnl-settings', {
      method: 'PUT',
      token: dirToken,
      body: { ...pnlData.pnlSettings, includeWaste: false }
    })).status, 200);
    const pnlNoWaste = (await api('/api/administration/pnl', { token: dirToken })).data.profitAndLoss;
    assert.equal(pnlNoWaste.netProfitMinor - pnl.netProfitMinor, ctx.expectedWasteCostMinor);

    // Consumption report contains all cooked new dishes
    const cons = (await api('/api/administration/consumption', { token: dirToken })).data;
    const wagyuCons = cons.consumption.find(c => c.name === 'Sultan Wagyu Kebab');
    assert.ok(wagyuCons && Number(wagyuCons.portions_ordered ?? 0) === 2, `Unexpected wagyu consumption: ${JSON.stringify(wagyuCons)}`);

    // Cashier Z-Report matches tips, refunds & collected revenue
    const zRep = (await api('/api/cashier/z-report', { token: cashierToken })).data;
    assert.equal(Number(zRep.totalTipMinor ?? 0), ctx.expectedTipsMinor);
    assert.equal(Number(zRep.netTotalMinor ?? 0), ctx.expectedCollectedRevenueMinor);
    assert.equal(Number(zRep.totalRefundedMinor ?? 0), ctx.expectedRefundedMinor);
    assert.equal(Number(zRep.refundCount ?? 0), 1);

    // Cashier history includes all 3 closed sessions
    const hist = (await api('/api/cashier/history', { token: cashierToken })).data;
    assert.ok(hist.some(h => String(h.session_id ?? h.sessionId ?? h.id) === String(ctx.sessionIds.tableA)));
    assert.ok(hist.some(h => String(h.session_id ?? h.sessionId ?? h.id) === String(ctx.sessionIds.tableB)));
    assert.ok(hist.some(h => String(h.session_id ?? h.sessionId ?? h.id) === String(ctx.sessionIds.tableC)));

    // Itemized session bill endpoint works for closed Table A
    const billA = await api(`/api/staff/sessions/${ctx.sessionIds.tableA}`, { token: dirToken });
    assert.equal(billA.status, 200);
    assert.ok(billA.data.orders.length >= 3);

    // Live Socket.IO cross-view sanity edit
    const [cSock, iSock, kSock, caSock, adSock] = await Promise.all([
      connectSocket(), connectSocket(), connectSocket(), connectSocket(), connectSocket()
    ]);
    try {
      await emitAck(cSock, 'subscribe:table', ctx.tables.terrace1.qrToken);
      await emitAck(iSock, 'subscribe:ipad', 'terrace-01');
      assert.equal((await emitAck(kSock, 'subscribe:staff', { token: kitchenToken, role: 'kitchen' })).ok, true);
      assert.equal((await emitAck(caSock, 'subscribe:staff', { token: cashierToken, role: 'cashier' })).ok, true);
      assert.equal((await emitAck(adSock, 'subscribe:staff', { token: dirToken, role: 'administration' })).ok, true);

      const liveMenuEvts = Promise.all([
        waitForEvent(cSock, 'menu:changed'),
        waitForEvent(kSock, 'kitchen:changed'),
        waitForEvent(caSock, 'cashier:changed'),
        waitForEvent(adSock, 'administration:changed')
      ]);
      const d = ctx.dishes.hibiscus;
      assert.equal((await api(`/api/admin/menu/${d.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          category: d.category,
          mealRole: d.meal_role,
          name: d.name,
          description: d.description,
          size: d.size,
          price: d.price + 1000,
          calories: d.calories,
          proteinG: d.protein_g,
          fiberG: d.fiber_g,
          minutes: d.minutes,
          capacity: d.capacity,
          active: true
        }
      })).status, 204);
      await liveMenuEvts;
    } finally {
      cSock.disconnect();
      iSock.disconnect();
      kSock.disconnect();
      caSock.disconnect();
      adSock.disconnect();
    }

    console.log(
      `\nDATASET RECONCILIATION PASSED:` +
      `\n  Revenue: TRY ${(pnl.revenueMinor / 100).toFixed(2)}` +
      `\n  Tips: TRY ${(pnl.tipsMinor / 100).toFixed(2)}` +
      `\n  Refunded: TRY ${(pnl.refundedMinor / 100).toFixed(2)} (${pnl.refundCount})` +
      `\n  Comped: TRY ${(pnl.compedMinor / 100).toFixed(2)} (${pnl.voidCount})` +
      `\n  Recipe COGS: TRY ${(pnl.cogsMinor / 100).toFixed(2)}` +
      `\n  Waste Loss: TRY ${(pnl.wasteCostMinor / 100).toFixed(2)}` +
      `\n  Net Profit delta (waste off): +TRY ${(ctx.expectedWasteCostMinor / 100).toFixed(2)}`
    );
  });
});
