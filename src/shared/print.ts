import { formatDateTime, money } from './format';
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
    window.alert('Please allow pop-ups to print receipts and tickets.');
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
  const linesHtml = bill.orders.map(o => {
    const items = o.items.map(item => {
      const voidTag = item.voidedAt ? ` [${(item.voidType ?? 'void').toUpperCase()}]` : '';
      const cls = item.voidedAt ? 'row strike' : 'row';
      return `<div class="${cls}">
        <span>${item.quantity}x ${esc(item.name)} (${esc(item.portionSize)})${voidTag}</span>
        <span>${esc(money(item.lineTotalMinor))}</span>
      </div>${item.addonsSummary ? `<div class="muted">&nbsp;&nbsp;+ ${esc(item.addonsSummary)}</div>` : ''}`;
    }).join('');
    return `<div class="muted">Order #${esc(o.id)} · ${esc(formatDateTime(o.placedAt))}</div>${items}`;
  }).join('<div style="height:4px"></div>');

  const billing = bill.billing;
  const taxHtml = billing
    ? `
      <div class="row"><span>Subtotal</span><span>${esc(money(billing.subtotalMinor))}</span></div>
      ${billing.taxRatePct > 0 ? `<div class="row"><span>${esc(billing.taxLabel)} (${billing.taxRatePct}% ${billing.taxMode === 'inclusive' ? 'incl.' : 'excl.'})</span><span>${esc(money(billing.taxMinor))}</span></div>` : '<div class="row"><span>Tax</span><span>Tax-Free</span></div>'}
      ${billing.serviceMinor > 0 ? `<div class="row"><span>${esc(billing.serviceLabel)}</span><span>${esc(money(billing.serviceMinor))}</span></div>` : ''}
      ${billing.coverFeeMinor > 0 ? `<div class="row"><span>Cover Fee</span><span>${esc(money(billing.coverFeeMinor))}</span></div>` : ''}
      ${billing.discountMinor > 0 ? `<div class="row"><span>Discount</span><span>-${esc(money(billing.discountMinor))}</span></div>` : ''}
    `
    : '';

  const paymentsHtml = bill.payments.map(p => {
    const refunded = p.status === 'refunded';
    return `<div class="${refunded ? 'row strike' : 'row'}">
      <span>${esc(p.method.replace('_', ' ').toUpperCase())}${refunded ? ' [REFUNDED]' : ''}</span>
      <span>${esc(money(p.amountMinor))}</span>
    </div>${p.tipMinor && p.tipMinor > 0 && !refunded ? `<div class="row muted"><span>&nbsp;&nbsp;Tip / Gratuity</span><span>${esc(money(p.tipMinor))}</span></div>` : ''}`;
  }).join('');

  const html = `
    <h1>DINECRAFT</h1>
    <div class="center muted">Istanbul Atelier · Guest Receipt</div>
    <div class="rule"></div>
    <div class="row"><span>Table</span><span class="bold">${esc(bill.tableLabel)}</span></div>
    <div class="row"><span>Session</span><span>#${esc(bill.sessionId)}</span></div>
    <div class="row"><span>Opened</span><span>${esc(formatDateTime(bill.openedAt))}</span></div>
    ${bill.closedAt ? `<div class="row"><span>Closed</span><span>${esc(formatDateTime(bill.closedAt))}</span></div>` : ''}
    <div class="rule"></div>
    ${linesHtml || '<div class="muted">No items</div>'}
    <div class="rule"></div>
    ${taxHtml}
    <div class="row big"><span>TOTAL</span><span>${esc(money(bill.totalMinor))}</span></div>
    <div class="row"><span>Paid</span><span>${esc(money(bill.paidMinor))}</span></div>
    ${(bill.totalTipMinor ?? 0) > 0 ? `<div class="row"><span>Tips</span><span>${esc(money(bill.totalTipMinor ?? 0))}</span></div>` : ''}
    <div class="row bold"><span>Balance Due</span><span>${esc(money(Math.max(0, bill.balanceMinor)))}</span></div>
    ${paymentsHtml ? `<div class="rule"></div><div class="bold muted">PAYMENTS</div>${paymentsHtml}` : ''}
    <div class="rule"></div>
    <div class="center muted">Thank you for dining with us!<br/>Printed ${esc(formatDateTime(new Date().toISOString()))}</div>
  `;
  openPrintWindow(`DineCraft Receipt #${bill.sessionId}`, html, 310);
}

export function printKitchenTicket(order: KitchenOrder): void {
  const itemsHtml = order.items.map(i => {
    const voidTag = i.voidedAt ? ` [${(i.voidType ?? 'void').toUpperCase()}]` : '';
    return `<div class="${i.voidedAt ? 'strike' : 'big'}">${i.quantity}x ${esc(i.name)} (${esc(i.size)})${voidTag}</div>` +
      (i.addonsSummary ? `<div class="muted">&nbsp;&nbsp;+ ${esc(i.addonsSummary)}</div>` : '');
  }).join('<div style="height:6px"></div>');

  const html = `
    <h1>KITCHEN TICKET</h1>
    <div class="center big">${esc(order.label)} · #${esc(order.id)}</div>
    <div class="center muted">Placed ${esc(formatDateTime(order.placed_at))} · Est. ${order.estimate_minutes} min</div>
    ${order.course && order.course !== 'immediate' ? `<div class="center bold" style="margin-top:4px">COURSE: ${esc(order.course.toUpperCase())}${order.held_until_fired ? ' (HELD)' : ' (FIRED)'}</div>` : ''}
    <div class="rule"></div>
    ${order.kitchen_note ? `<div class="note">NOTE / ALLERGY:<br/>${esc(order.kitchen_note)}</div>` : ''}
    ${itemsHtml}
    <div class="rule"></div>
    <div class="center muted">Printed ${esc(formatDateTime(new Date().toISOString()))}</div>
  `;
  openPrintWindow(`Kitchen Ticket #${order.id}`, html, 300);
}
