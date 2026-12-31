// SPDX-License-Identifier: MIT
'use strict';

class InputError extends Error {}
const escape = text => text.replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

function text(value, name, limit) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\x00-\x1f]/.test(value)) {
    throw new InputError(`Use 1 to ${limit} characters for ${name}.`);
  }
  return escape(value.trim());
}

function cents(value, index) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,5})\.[0-9]{2}$/.test(value)) {
    throw new InputError(`Line ${index} needs a unitPrice in USD such as "42.00".`);
  }
  return Number(value.replace('.', ''));
}

function dollars(value) {
  return '$' + Math.floor(value / 100).toLocaleString('en-US') + '.' + String(value % 100).padStart(2, '0');
}

function invoice(source) {
  if (typeof source === 'string') {
    if (Buffer.byteLength(source) > 65536) throw new InputError('Use at most 64 KiB of invoice JSON.');
    try { source = JSON.parse(source); }
    catch { throw new InputError('Enter a valid invoice JSON object.'); }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source) ||
      Object.keys(source).some(key => !['seller', 'customer', 'number', 'date', 'items', 'currency'].includes(key))) {
    throw new InputError('Map only seller, customer, number, date, items and optional currency. Tax and discounts are unsupported.');
  }
  const { seller, customer, number, date, items, currency } = source;
  if (currency !== undefined && currency !== 'USD') throw new InputError('The invoice template uses USD only.');
  if (!Array.isArray(items) || !items.length || items.length > 100) {
    throw new InputError('Provide an items array of 1 to 100 invoice lines.');
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new InputError('Use a valid invoice date in YYYY-MM-DD format.');
  }
  let sum = 0;
  const rows = items.map((item, i) => {
    if (!item || typeof item !== 'object' ||
        Object.keys(item).some(key => !['description', 'quantity', 'unitPrice'].includes(key))) {
      throw new InputError('Map each item to description, quantity and unitPrice.');
    }
    const { description, quantity, unitPrice } = item;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 9999) {
      throw new InputError(`Line ${i + 1} needs an integer quantity from 1 to 9999.`);
    }
    const unit = cents(unitPrice, i + 1);
    const line = unit * quantity;
    sum += line;
    if (sum > 999999999) throw new InputError('The invoice total exceeds $9,999,999.99.');
    return `<tr><td>${text(description, 'line ' + (i + 1) + ' description', 100)}</td>
      <td>${quantity}</td><td>${dollars(unit)}</td><td>${dollars(line)}</td></tr>`;
  });
  return `<header><table><tbody><tr><td><strong>${text(seller, 'seller', 36)}</strong></td><td>INVOICE &nbsp; / &nbsp; ${text(number, 'number', 24)}</td></tr></tbody></table></header>
    <h1>Invoice</h1>
    <section class="details"><table><tbody><tr>
      <td><b>BILL TO</b><p>${text(customer, 'customer', 44)}</p></td>
      <td><b>ISSUED</b><p>${date}</p></td>
    </tr></tbody></table></section>
    <table class="lines">
      <thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    <section class="total"><span>Total &nbsp; / &nbsp; USD</span><strong>${dollars(sum)}</strong></section>
    <footer>${items.length} line item${items.length === 1 ? '' : 's'} &nbsp; · &nbsp; USD &nbsp; · &nbsp; No tax included</footer>`;
}

const invoiceCss = `
@page {
  @bottom-left { content: "INVOICE   /   USD"; font: 9pt Inter; color: #426257 }
  @bottom-right { content: counter(page) "   /   " counter(pages); font: 9pt Inter; color: #426257 }
}
body { color: #163832; font: 15px/1.4 Inter, sans-serif }
.total { display: flex; justify-content: space-between; align-items: center }
header { border-top: 6px solid #164438; padding: 18px 0; border-bottom: 1px solid #aac3b5 }
header strong { font-size: 18px }
header td:first-child { width: 54%; padding-right: 18px }
header td:last-child { text-align: right }
header td:last-child, b { font: bold 12px Inter; color: #a2381a }
h1 { margin: 26px 0; font: 74px/1 "DM Serif Display", Georgia, serif }
.details { padding: 18px 20px; background: #f4f3e8; margin-bottom: 26px }
.details td:first-child { width: 68%; padding-right: 12px }
.details td:last-child { padding-left: 14px }
p { margin: 6px 0 0; font-size: 18px }
table { width: 100%; border-collapse: collapse; table-layout: fixed }
tr, .total { break-inside: avoid }
td { overflow-wrap: anywhere; vertical-align: top }
.lines th, .lines td { padding: 14px 5px; border-bottom: 1px solid #bdd3ca; text-align: right; font-size: 14px }
th { font-size: 13px; color: #426257; border-bottom: 2px solid #164438 }
.lines th:first-child, .lines td:first-child { width: 45%; text-align: left }
.lines th:nth-child(2), .lines td:nth-child(2) { width: 10% }
.total { color: white; background: #164438; margin: 28px 0 12px; padding: 18px 24px; border-left: 6px solid #f58459 }
.total strong { font-size: 30px }
footer { color: #426257; font-size: 12px; text-align: right }
`;
module.exports = { invoice, invoiceCss, InputError };
