import { formatDateTime, money } from './format';
import { getLang } from './i18n';
import type { KitchenOrder, SessionBillDetails } from './types';

function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openPrintWindow(title: string, bodyHtml: string, widthPx = 310) {
  const win = window.open('', '_blank', 'width=420,height=680');
  if (!win) {
    window.alert(
      getLang() === 'tr'
        ? 'Fiş ve bilet yazdırmak için lütfen açılır pencerelere izin verin.'
        : 'Please allow pop-ups to print receipts and tickets.'
    );
    return;
  }
  win.document.open();
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    @page { margin: 4mm; }
    body {
      font-family: 'Courier New', ui-monospace, monospace;
      font-size: 12px;
      color: #000;
      background: #fff;
      width: ${widthPx}px;
      margin: 0 auto;
      padding: 8px;
      line-height: 1.38;
    }
    h1 { font-size: 16px; margin: 0 0 2px; text-align: center; letter-spacing: 0.08em; }
    .center { text-align: center; }
    .muted { font-size: 11px; color: #333; }
    .rule { border-top: 1px dashed #000; margin: 8px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
    .bold { font-weight: 700; }
    .strike { text-decoration: line-through; color: #666; }
    .note { border: 2px solid #000; padding: 6px; margin: 8px 0; font-weight: 700; }
    .big { font-size: 15px; font-weight: 700; }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>window.onload = function(){ window.focus(); window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

export function printGuestReceipt(bill: SessionBillDetails): void {
  const tr = getLang() === 'tr';
  const lbl = {
    subtitle: tr ? 'İstanbul Atölye · Müşteri Fişi' : 'Istanbul Atelier · Guest Receipt',
    table: tr ? 'Masa' : 'Table',
    session: tr ? 'Oturum' : 'Session',
    opened: tr ? 'Açılış' : 'Opened',
    closed: tr ? 'Kapanış' : 'Closed',
    order: tr ? 'Sipariş' : 'Order',
    noItems: tr ? 'Ürün yok' : 'No items',
    subtotal: tr ? 'Ara Toplam' : 'Subtotal',
    tax: tr ? 'Vergi' : 'Tax',
    taxFree: tr ? 'Vergisiz' : 'Tax-Free',
    incl: tr ? 'dahil' : 'incl.',
    excl: tr ? 'hariç' : 'excl.',
    coverFee: tr ? 'Kuver Ücreti' : 'Cover Fee',
    discount: tr ? 'İndirim' : 'Discount',
    total: tr ? 'TOPLAM' : 'TOTAL',
    paid: tr ? 'Ödenen' : 'Paid',
    tips: tr ? 'Bahşiş' : 'Tips',
    balance: tr ? 'Kalan Tutar' : 'Balance Due',
    payments: tr ? 'ÖDEMELER' : 'PAYMENTS',
    refunded: tr ? 'İADE' : 'REFUNDED',
    tipLine: tr ? 'Bahşiş' : 'Tip / Gratuity',
    thanks: tr ? 'Bizi tercih ettiğiniz için teşekkür ederiz!' : 'Thank you for dining with us!',
    printed: tr ? 'Yazdırıldı' : 'Printed'
  };

  const linesHtml = bill.orders.map(o => {
    const items = o.items.map(item => {
      const voidTag = item.voidedAt ? ` [${item.voidType === 'comp' ? (tr ? 'İKRAM' : 'COMP') : (tr ? 'İPTAL' : 'VOID')}]` : '';
      const cls = item.voidedAt ? 'row strike' : 'row';
      return `<div class="${cls}">
        <span>${item.quantity}x ${esc(item.name)} (${esc(item.portionSize)})${voidTag}</span>
        <span>${esc(money(item.lineTotalMinor))}</span>
      </div>${item.addonsSummary ? `<div class="muted">&nbsp;&nbsp;+ ${esc(item.addonsSummary)}</div>` : ''}`;
    }).join('');
    return `<div class="muted">${lbl.order} #${esc(o.id)} · ${esc(formatDateTime(o.placedAt))}</div>${items}`;
  }).join('<div style="height:4px"></div>');

  const billing = bill.billing;
  const taxHtml = billing
    ? `
      <div class="row"><span>${lbl.subtotal}</span><span>${esc(money(billing.subtotalMinor))}</span></div>
      ${billing.taxRatePct > 0 ? `<div class="row"><span>${esc(billing.taxLabel)} (${billing.taxRatePct}% ${billing.taxMode === 'inclusive' ? lbl.incl : lbl.excl})</span><span>${esc(money(billing.taxMinor))}</span></div>` : `<div class="row"><span>${lbl.tax}</span><span>${lbl.taxFree}</span></div>`}
      ${billing.serviceMinor > 0 ? `<div class="row"><span>${esc(billing.serviceLabel)}</span><span>${esc(money(billing.serviceMinor))}</span></div>` : ''}
      ${billing.coverFeeMinor > 0 ? `<div class="row"><span>${lbl.coverFee}</span><span>${esc(money(billing.coverFeeMinor))}</span></div>` : ''}
      ${billing.discountMinor > 0 ? `<div class="row"><span>${lbl.discount}</span><span>-${esc(money(billing.discountMinor))}</span></div>` : ''}
    `
    : '';

  const paymentsHtml = bill.payments.map(p => {
    const refunded = p.status === 'refunded';
    return `<div class="${refunded ? 'row strike' : 'row'}">
      <span>${esc(p.method.replace('_', ' ').toUpperCase())}${refunded ? ` [${lbl.refunded}]` : ''}</span>
      <span>${esc(money(p.amountMinor))}</span>
    </div>${p.tipMinor && p.tipMinor > 0 && !refunded ? `<div class="row muted"><span>&nbsp;&nbsp;${lbl.tipLine}</span><span>${esc(money(p.tipMinor))}</span></div>` : ''}`;
  }).join('');

  const html = `
    <h1>DINECRAFT</h1>
    <div class="center muted">${lbl.subtitle}</div>
    <div class="rule"></div>
    <div class="row"><span>${lbl.table}</span><span class="bold">${esc(bill.tableLabel)}</span></div>
    <div class="row"><span>${lbl.session}</span><span>#${esc(bill.sessionId)}</span></div>
    <div class="row"><span>${lbl.opened}</span><span>${esc(formatDateTime(bill.openedAt))}</span></div>
    ${bill.closedAt ? `<div class="row"><span>${lbl.closed}</span><span>${esc(formatDateTime(bill.closedAt))}</span></div>` : ''}
    <div class="rule"></div>
    ${linesHtml || `<div class="muted">${lbl.noItems}</div>`}
    <div class="rule"></div>
    ${taxHtml}
    <div class="row big"><span>${lbl.total}</span><span>${esc(money(bill.totalMinor))}</span></div>
    <div class="row"><span>${lbl.paid}</span><span>${esc(money(bill.paidMinor))}</span></div>
    ${(bill.totalTipMinor ?? 0) > 0 ? `<div class="row"><span>${lbl.tips}</span><span>${esc(money(bill.totalTipMinor ?? 0))}</span></div>` : ''}
    <div class="row bold"><span>${lbl.balance}</span><span>${esc(money(Math.max(0, bill.balanceMinor)))}</span></div>
    ${paymentsHtml ? `<div class="rule"></div><div class="bold muted">${lbl.payments}</div>${paymentsHtml}` : ''}
    <div class="rule"></div>
    <div class="center muted">${lbl.thanks}<br/>${lbl.printed} ${esc(formatDateTime(new Date().toISOString()))}</div>
  `;
  openPrintWindow(`DineCraft #${bill.sessionId}`, html, 310);
}

export function printKitchenTicket(order: KitchenOrder): void {
  const tr = getLang() === 'tr';
  const itemsHtml = order.items.map(i => {
    const voidTag = i.voidedAt ? ` [${i.voidType === 'comp' ? (tr ? 'İKRAM' : 'COMP') : (tr ? 'İPTAL' : 'VOID')}]` : '';
    return `<div class="${i.voidedAt ? 'strike' : 'big'}">${i.quantity}x ${esc(i.name)} (${esc(i.size)})${voidTag}</div>` +
      (i.addonsSummary ? `<div class="muted">&nbsp;&nbsp;+ ${esc(i.addonsSummary)}</div>` : '');
  }).join('<div style="height:6px"></div>');

  const html = `
    <h1>${tr ? 'MUTFAK FİŞİ' : 'KITCHEN TICKET'}</h1>
    <div class="center big">${esc(order.label)} · #${esc(order.id)}</div>
    <div class="center muted">${tr ? 'Sipariş' : 'Placed'} ${esc(formatDateTime(order.placed_at))} · ${tr ? 'Tahmini' : 'Est.'} ${order.estimate_minutes} ${tr ? 'dk' : 'min'}</div>
    ${order.course && order.course !== 'immediate' ? `<div class="center bold" style="margin-top:4px">${tr ? 'SERVİS' : 'COURSE'}: ${esc(order.course.toUpperCase())}${order.held_until_fired ? (tr ? ' (BEKLEMEDE)' : ' (HELD)') : (tr ? ' (BAŞLADI)' : ' (FIRED)')}</div>` : ''}
    <div class="rule"></div>
    ${order.kitchen_note ? `<div class="note">${tr ? 'NOT / ALERJİ' : 'NOTE / ALLERGY'}:<br/>${esc(order.kitchen_note)}</div>` : ''}
    ${itemsHtml}
    <div class="rule"></div>
    <div class="center muted">${tr ? 'Yazdırıldı' : 'Printed'} ${esc(formatDateTime(new Date().toISOString()))}</div>
  `;
  openPrintWindow(`Kitchen Ticket #${order.id}`, html, 300);
}
