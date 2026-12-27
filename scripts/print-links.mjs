const LIVE_BASE = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || 'https://dinecraft.onrender.com';
const PORT = Number(process.env.PORT ?? 3001);
const LOCAL_BASE = `http://127.0.0.1:${PORT}`;

function printBlock(title, base) {
  console.log(`\n=== ${title} ===`);
  console.log(`  Table 01 iPad (QR) : ${base}/ipad/table-01`);
  console.log(`  Customer Menu      : ${base}/table/table-01`);
  console.log(`  Kitchen Console    : ${base}/kitchen              (kitchen / kitchen123)`);
  console.log(`  Chef Order Display : ${base}/kitchen/display      (or ${base}/chef)`);
  console.log(`  Cashier Console    : ${base}/cashier              (cashier / cashier123)`);
  console.log(`  Admin Console      : ${base}/admin                (admin / admin123)`);
  console.log(`  Administration     : ${base}/administration       (director / director123)`);
}

console.log('\nDineCraft — All View Links');
printBlock('Live (Render)', LIVE_BASE);
printBlock('Local (npm run api)', LOCAL_BASE);
console.log('');
