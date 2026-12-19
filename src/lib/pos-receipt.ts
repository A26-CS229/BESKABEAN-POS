import { formatRibuan } from '@/lib/format-currency';
import type { Order } from '@/types';

export type ReceiptPaperWidth = '58mm' | '80mm';

export interface ReceiptPayload {
  order: Order;
  orderType?: string;
  customerName?: string;
  cashGiven?: number;
  cashChange?: number;
  isReprint?: boolean;
}

export const OUTLET_RECEIPT_INFO = {
  brandName: 'BESKABEAN COFFEE ROASTERY',
  branchName: 'Cabang UPN Veteran Jakarta',
  footerLine1: 'Terima kasih sudah berkunjung!',
  footerLine2: 'Simpan struk ini sebagai bukti pembayaran.',
} as const;

export const PAYMENT_METHOD_RECEIPT_LABELS: Record<Order['paymentMethod'], string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer Bank',
};

function formatRp(amount: number): string {
  return `Rp ${formatRibuan(amount)}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractCustomerNameFromNotes(notes?: string): string | undefined {
  if (!notes) return undefined;
  const cleaned = notes
    .replace(/\|?\s*\[VOID:[^\]]*\][\s\S]*$/i, '')
    .replace(/\[idem:[^\]]*\]/gi, '')
    .trim();
  if (!cleaned) return undefined;
  const match = cleaned.match(/^Pelanggan:\s*(.+)$/i);
  if (match && match[1]?.trim()) {
    return match[1].trim();
  }
  return undefined;
}

export function formatReceiptWhatsApp(payload: ReceiptPayload): string {
  const { order, orderType, cashGiven, cashChange, isReprint } = payload;
  const isCancelled = order.status === 'CANCELLED';
  const customerName = payload.customerName?.trim() || extractCustomerNameFromNotes(order.notes);
  const paymentLabel = PAYMENT_METHOD_RECEIPT_LABELS[order.paymentMethod] ?? order.paymentMethod;

  const lines: string[] = [
    `*${OUTLET_RECEIPT_INFO.brandName}*`,
    OUTLET_RECEIPT_INFO.branchName,
    ...(isCancelled ? ['_(TRANSAKSI DIBATALKAN / VOID)_'] : []),
    ...(isReprint ? ['_(Cetak Ulang Struk)_'] : []),
    '--------------------------------',
    `No. Order : ${order.id}`,
    `Waktu     : ${order.timestamp} WIB`,
    `Kasir     : ${order.cashierName}`,
    ...(orderType ? [`Tipe      : ${orderType}`] : []),
    ...(customerName ? [`Pelanggan : ${customerName}`] : []),
    '--------------------------------',
    ...order.items.map(
      (item) =>
        `${item.quantity}x ${item.menuItemName}\n   @ ${formatRp(item.unitPrice)} = ${formatRp(item.subtotal)}`
    ),
    '--------------------------------',
    `*Total Bayar : ${formatRp(order.totalAmount)}*`,
    `Metode Bayar : ${paymentLabel}`,
  ];

  if (order.paymentMethod === 'cash' && typeof cashGiven === 'number' && cashGiven > 0) {
    lines.push(`Tunai        : ${formatRp(cashGiven)}`);
    lines.push(`Kembalian    : ${formatRp(Math.max(0, cashChange ?? cashGiven - order.totalAmount))}`);
  }

  lines.push('--------------------------------', OUTLET_RECEIPT_INFO.footerLine1);
  return lines.join('\n');
}

export function buildReceiptHtml(
  payload: ReceiptPayload,
  paperWidth: ReceiptPaperWidth = '58mm'
): string {
  const { order, orderType, cashGiven, cashChange, isReprint } = payload;
  const isCancelled = order.status === 'CANCELLED';
  const customerName = payload.customerName?.trim() || extractCustomerNameFromNotes(order.notes);
  const paymentLabel = PAYMENT_METHOD_RECEIPT_LABELS[order.paymentMethod] ?? order.paymentMethod;
  const contentWidthMm = paperWidth === '80mm' ? 72 : 50;

  const itemsHtml = order.items
    .map(
      (item) => `
      <div class="item">
        <div class="item-name">${escapeHtml(item.menuItemName)}</div>
        <div class="row">
          <span>${item.quantity} x ${escapeHtml(formatRp(item.unitPrice))}</span>
          <span class="bold">${escapeHtml(formatRp(item.subtotal))}</span>
        </div>
      </div>`
    )
    .join('');

  const cashHtml =
    order.paymentMethod === 'cash' && typeof cashGiven === 'number' && cashGiven > 0
      ? `
      <div class="row">
        <span>Tunai Diterima</span>
        <span>${escapeHtml(formatRp(cashGiven))}</span>
      </div>
      <div class="row bold">
        <span>Kembalian</span>
        <span>${escapeHtml(formatRp(Math.max(0, cashChange ?? cashGiven - order.totalAmount)))}</span>
      </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Struk ${escapeHtml(order.id)}</title>
  <style>
    @page {
      size: ${paperWidth} auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 4mm 3mm;
      width: ${paperWidth};
      font-family: 'Courier New', Courier, monospace;
      font-size: ${paperWidth === '80mm' ? '12px' : '11px'};
      line-height: 1.4;
      color: #000;
      background: #fff;
    }
    .receipt {
      width: ${contentWidthMm}mm;
      margin: 0 auto;
    }
    .center {
      text-align: center;
    }
    .brand {
      font-size: ${paperWidth === '80mm' ? '14px' : '12px'};
      font-weight: 700;
      letter-spacing: 0.4px;
    }
    .sub {
      font-size: 10px;
      margin-top: 2px;
    }
    .reprint {
      margin-top: 4px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.8px;
    }
    .void-banner {
      margin-top: 5px;
      padding: 3px 4px;
      border: 1px solid #000;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.6px;
    }
    .divider {
      border-top: 1px dashed #000;
      margin: 6px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }
    .item {
      margin-bottom: 4px;
    }
    .item-name {
      font-weight: 600;
      word-break: break-word;
    }
    .bold {
      font-weight: 700;
    }
    .total-row {
      font-size: ${paperWidth === '80mm' ? '13px' : '12px'};
      font-weight: 700;
      margin-top: 2px;
    }
    .footer {
      margin-top: 8px;
      font-size: 10px;
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="brand">${escapeHtml(OUTLET_RECEIPT_INFO.brandName)}</div>
      <div class="sub">${escapeHtml(OUTLET_RECEIPT_INFO.branchName)}</div>
      ${isCancelled ? '<div class="void-banner">*** DIBATALKAN (VOID) ***</div>' : ''}
      ${isReprint ? '<div class="reprint">*** CETAK ULANG ***</div>' : ''}
    </div>

    <div class="divider"></div>

    <div class="row"><span>No. Order</span><span class="bold">${escapeHtml(order.id)}</span></div>
    <div class="row"><span>Waktu</span><span>${escapeHtml(order.timestamp)} WIB</span></div>
    <div class="row"><span>Kasir</span><span>${escapeHtml(order.cashierName)}</span></div>
    ${orderType ? `<div class="row"><span>Tipe</span><span>${escapeHtml(orderType)}</span></div>` : ''}
    ${customerName ? `<div class="row"><span>Pelanggan</span><span>${escapeHtml(customerName)}</span></div>` : ''}

    <div class="divider"></div>

    ${itemsHtml}

    <div class="divider"></div>

    <div class="row total-row">
      <span>TOTAL</span>
      <span>${escapeHtml(formatRp(order.totalAmount))}</span>
    </div>
    <div class="row">
      <span>Metode Bayar</span>
      <span class="bold">${escapeHtml(paymentLabel)}</span>
    </div>
    ${cashHtml}

    <div class="divider"></div>

    <div class="center footer">
      <div>${escapeHtml(OUTLET_RECEIPT_INFO.footerLine1)}</div>
      <div>${escapeHtml(OUTLET_RECEIPT_INFO.footerLine2)}</div>
    </div>
  </div>
</body>
</html>`;
}

export function printThermalReceipt(
  payload: ReceiptPayload,
  paperWidth: ReceiptPaperWidth = '58mm'
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return false;
  }

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    iframe.remove();
  };

  doc.open();
  doc.write(buildReceiptHtml(payload, paperWidth));
  doc.close();

  win.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(cleanup, 60_000);

  win.focus();
  win.print();
  return true;
}
