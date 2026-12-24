import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BusinessSettings, CustomerOrder, Shop } from '../types';
import { formatCurrency, formatDateTime } from './formatters';
import { printHtmlViaIframe } from './saleEditsPrint';
import { saveFileCrossPlatform } from './nativeDownload';
import { getCustomerOrderStatusLabel } from '../services/customerOrderService';

function escapeHtml(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildCustomerOrderPrintHtml(
  order: CustomerOrder,
  settings: BusinessSettings,
  shop?: Shop
): string {
  const currency = order.currencySymbol || settings.currencySymbol || 'TSh';
  const totalUnits = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const statusLabel = getCustomerOrderStatusLabel(order.status);
  const statusColor =
    order.status === 'CONFIRMED'
      ? '#047857'
      : order.status === 'COMPLETED'
      ? '#065f46'
      : order.status === 'CANCELLED'
      ? '#be123c'
      : '#b45309';

  const rowsHtml = order.items
    .map(
      (item, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td>
          <div class="prod-name">${escapeHtml(item.productName)}${
        item.variation ? ` <span class="muted">(${escapeHtml(item.variation)})</span>` : ''
      }</div>
          <div class="prod-sub">${escapeHtml(item.shopName)}${
        item.sku ? ` · ${escapeHtml(item.sku)}` : ''
      }</div>
        </td>
        <td class="center mono">${item.quantity} ${escapeHtml(item.unit || 'pcs')}</td>
        <td class="right mono">${escapeHtml(formatCurrency(item.sellingPrice, currency))}</td>
        <td class="right mono strong">${escapeHtml(formatCurrency(item.lineTotal, currency))}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="sw">
<head>
  <meta charset="UTF-8" />
  <title>Oda ${escapeHtml(order.orderNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 28px 32px;
      font-size: 13px;
      line-height: 1.45;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .brand { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 4px; }
    .brand-sub { font-size: 12px; color: #475569; margin: 0; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 18px; font-weight: 700; letter-spacing: 0.04em; margin: 0; }
    .order-no { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; font-weight: 600; color: #334155; margin-top: 3px; }
    .status-line {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border: 1px solid ${statusColor};
      color: ${statusColor};
      font-size: 11px;
      font-weight: 700;
      border-radius: 4px;
      letter-spacing: 0.02em;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 22px;
    }
    .card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .card-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #475569;
      margin: 0 0 8px;
    }
    .info-row { margin: 2px 0; font-size: 12.5px; }
    .info-row strong { color: #0f172a; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
    }
    thead th {
      background: #0f172a;
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 9px 10px;
      text-align: left;
    }
    thead th.right { text-align: right; }
    thead th.center { text-align: center; }
    tbody td {
      padding: 10px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .num { width: 34px; color: #64748b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .center { text-align: center; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .strong { font-weight: 700; }
    .prod-name { font-weight: 600; color: #0f172a; }
    .prod-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .muted { font-weight: 400; color: #64748b; }
    .summary {
      margin-top: 16px;
      display: flex;
      justify-content: flex-end;
    }
    .summary-box {
      width: 280px;
      border: 1px solid #0f172a;
      border-radius: 6px;
      overflow: hidden;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 12px;
      font-size: 12.5px;
      border-bottom: 1px solid #e2e8f0;
    }
    .summary-total {
      display: flex;
      justify-content: space-between;
      padding: 10px 12px;
      font-size: 15px;
      font-weight: 700;
      background: #0f172a;
      color: #ffffff;
    }
    .notes-box {
      margin-top: 18px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 14px;
      background: #fffbeb;
    }
    .footer {
      margin-top: 32px;
      padding-top: 12px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    .sig-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      margin-top: 34px;
    }
    .sig-line {
      border-top: 1px solid #64748b;
      padding-top: 6px;
      font-size: 11px;
      color: #475569;
    }
    @media print {
      body { padding: 16px 20px; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="brand">${escapeHtml(settings.businessName || 'Duka')}</h1>
      <p class="brand-sub">${escapeHtml(order.shopName)}</p>
      ${
        shop?.address || settings.address
          ? `<p class="brand-sub">${escapeHtml(shop?.address || settings.address)}</p>`
          : ''
      }
      ${
        shop?.phone || settings.phone
          ? `<p class="brand-sub">Simu: ${escapeHtml(shop?.phone || settings.phone)}</p>`
          : ''
      }
    </div>
    <div class="doc-meta">
      <h2 class="doc-title">HATI YA ODA</h2>
      <div class="order-no">${escapeHtml(order.orderNumber)}</div>
      <div class="brand-sub" style="margin-top:4px;">Tarehe: ${escapeHtml(
        formatDateTime(order.createdAt)
      )}</div>
      <div class="status-line">${escapeHtml(statusLabel)}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <p class="card-title">Taarifa za Mteja</p>
      <p class="info-row"><strong>${escapeHtml(order.customerName)}</strong></p>
      <p class="info-row mono">Simu: ${escapeHtml(order.customerPhone)}</p>
      ${
        order.customerLocation
          ? `<p class="info-row">Mahali: ${escapeHtml(order.customerLocation)}</p>`
          : ''
      }
    </div>
    <div class="card">
      <p class="card-title">Muhtasari wa Oda</p>
      <p class="info-row">Duka: <strong>${escapeHtml(order.shopName)}</strong></p>
      <p class="info-row">Chanzo: ${order.source === 'AI_CHAT' ? 'Oda na AI' : 'Oda za Wateja'}</p>
      <p class="info-row">Bidhaa: <strong class="mono">${order.items.length}</strong> · Jumla ya units: <strong class="mono">${totalUnits.toLocaleString()}</strong></p>
      ${
        order.confirmedAt
          ? `<p class="info-row">Imethibitishwa: ${escapeHtml(formatDateTime(order.confirmedAt))}${
              order.confirmedByName ? ` (${escapeHtml(order.confirmedByName)})` : ''
            }</p>`
          : ''
      }
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Bidhaa</th>
        <th class="center">Idadi</th>
        <th class="right">Bei</th>
        <th class="right">Jumla</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="summary">
    <div class="summary-box">
      <div class="summary-row">
        <span>Bidhaa</span>
        <span class="mono">${order.items.length} · ${totalUnits.toLocaleString()} units</span>
      </div>
      <div class="summary-total">
        <span>JUMLA</span>
        <span class="mono">${escapeHtml(formatCurrency(order.total, currency))}</span>
      </div>
    </div>
  </div>

  ${
    order.notes
      ? `<div class="notes-box">
           <p class="card-title" style="margin-bottom:4px;color:#92400e;">Maelekezo</p>
           <p style="margin:0;font-size:12.5px;">${escapeHtml(order.notes)}</p>
         </div>`
      : ''
  }

  <div class="sig-row">
    <div class="sig-line">Msimamizi / Shop Admin (Sahihi na Muhuri)</div>
    <div class="sig-line">Mteja / Mpokeaji (Sahihi)</div>
  </div>

  <div class="footer">
    <span>${escapeHtml(settings.businessName || '')} — ${escapeHtml(order.shopName)}</span>
    <span>Oda #${escapeHtml(order.orderNumber)}</span>
  </div>
</body>
</html>`;
}

export function printCustomerOrderDocument(
  order: CustomerOrder,
  settings: BusinessSettings,
  shop?: Shop
): boolean {
  const html = buildCustomerOrderPrintHtml(order, settings, shop);
  return printHtmlViaIframe(html);
}

export async function downloadCustomerOrderPdf(
  order: CustomerOrder,
  settings: BusinessSettings,
  shop?: Shop
): Promise<{ ok: boolean; fileName: string; location?: string; error?: string }> {
  const currency = order.currencySymbol || settings.currencySymbol || 'TSh';
  const totalUnits = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const statusLabel = getCustomerOrderStatusLabel(order.status);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.businessName || 'Duka', 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(order.shopName, 14, 18);
  const shopPhone = shop?.phone || settings.phone || '';
  if (shopPhone) {
    doc.text(`Simu: ${shopPhone}`, 14, 23);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('HATI YA ODA', pageWidth - 14, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(order.orderNumber, pageWidth - 14, 18, { align: 'right' });
  doc.text(`Hali: ${statusLabel}`, pageWidth - 14, 23, { align: 'right' });

  // Metadata cards
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 34, 88, 26, 2, 2, 'FD');
  doc.roundedRect(108, 34, 88, 26, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('TAARIFA ZA MTEJA', 18, 40);
  doc.text('MUHTASARI WA ODA', 112, 40);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(order.customerName, 18, 46);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Simu: ${order.customerPhone}`, 18, 51);
  if (order.customerLocation) {
    doc.text(`Mahali: ${order.customerLocation}`, 18, 56);
  }

  doc.text(`Tarehe: ${formatDateTime(order.createdAt)}`, 112, 46);
  doc.text(`Bidhaa: ${order.items.length}  |  Units: ${totalUnits.toLocaleString()}`, 112, 51);
  doc.text(
    order.confirmedAt
      ? `Imethibitishwa: ${formatDateTime(order.confirmedAt)}`
      : `Chanzo: ${order.source === 'AI_CHAT' ? 'Oda na AI' : 'Oda za Wateja'}`,
    112,
    56
  );

  // Items Table
  autoTable(doc, {
    startY: 66,
    head: [['#', 'Bidhaa', 'Idadi', 'Bei', 'Jumla']],
    body: order.items.map((item, idx) => [
      String(idx + 1),
      `${item.productName}${item.variation ? ` (${item.variation})` : ''}\n${item.shopName}`,
      `${item.quantity} ${item.unit || 'pcs'}`,
      formatCurrency(item.sellingPrice, currency),
      formatCurrency(item.lineTotal, currency),
    ]),
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 26, halign: 'center' },
      3: { cellWidth: 34, halign: 'right' },
      4: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 110;

  // Total Box
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(pageWidth - 82, finalY + 6, 68, 13, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('JUMLA', pageWidth - 78, finalY + 14);
  doc.text(formatCurrency(order.total, currency), pageWidth - 18, finalY + 14, { align: 'right' });

  let cursorY = finalY + 28;
  if (order.notes) {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(14, cursorY, pageWidth - 28, 16, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(146, 64, 14);
    doc.text('MAELEKEZO', 18, cursorY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(order.notes, 18, cursorY + 12, { maxWidth: pageWidth - 36 });
    cursorY += 24;
  }

  // Signature lines
  const sigY = Math.min(cursorY + 20, 268);
  doc.setDrawColor(100, 116, 139);
  doc.line(14, sigY, 88, sigY);
  doc.line(pageWidth - 88, sigY, pageWidth - 14, sigY);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Msimamizi / Shop Admin', 14, sigY + 5);
  doc.text('Mteja / Mpokeaji', pageWidth - 88, sigY + 5);

  const safeFileName = `Oda_${order.orderNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfBlob = doc.output('blob');
  return saveFileCrossPlatform({
    fileName: safeFileName,
    mimeType: 'application/pdf',
    blob: pdfBlob,
  });
}
