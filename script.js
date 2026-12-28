let isQuoteBuilderInitialized = false;

const quoteProducts = [
  { name: 'Battery', price: 1990, description: 'CSB HR 1221WF2 Battery — reliable UPS power backup for office systems', image: 'assets/battery.jpg' },
  { name: 'Webcam', price: 3950, description: 'Logitech C920E 1080P HD Pro Webcam — professional video conferencing and recording', image: 'assets/webcam-1.jpg' },
  { name: 'USB Extender', price: 1500, description: 'UNITK Y278 USB 2.0 Active Extension Cable 10M — extended device reach for office workstations', image: 'assets/webcam-2.jpg' },
  { name: 'USB To serials', price: 1600, description: 'DT-5002A DTECH USB to RS232 Serial Cable — reliable legacy device connectivity', image: 'assets/webcam-2.jpg' }
];

const quoteState = { items: [], customerName: '', customerContact: '', deliveryLocation: '' };
let initialized = false;

function formatCurrency(value) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value);
}

function renderQuoteProducts() {
  const select = document.getElementById('quote-product');
  if (!select) return;
  select.innerHTML = '';
  quoteProducts.forEach(product => {
    const option = document.createElement('option');
    option.value = product.name;
    option.textContent = `${product.name} — ${formatCurrency(product.price)}`;
    select.appendChild(option);
  });
  updateProductPreview();
}

function updateProductPreview() {
  const select = document.getElementById('quote-product');
  const product = quoteProducts.find(item => item.name === select?.value) || quoteProducts[0];
  const image = document.getElementById('quote-product-image');
  if (image) { image.src = product.image; image.alt = product.name; }
  const name = document.getElementById('quote-product-name');
  if (name) name.textContent = product.name;
  const description = document.getElementById('quote-product-desc');
  if (description) description.textContent = product.description;
  const price = document.getElementById('quote-product-price');
  if (price) price.textContent = formatCurrency(product.price);
}

function updateQuoteMetadata() {
  quoteState.customerName = document.getElementById('quote-customer-name')?.value.trim() || '';
  quoteState.customerContact = document.getElementById('quote-customer-contact')?.value.trim() || '';
  quoteState.deliveryLocation = document.getElementById('quote-delivery-location')?.value.trim() || '';

  const preparedFor = document.getElementById('quote-prepared-for');
  if (preparedFor) preparedFor.textContent = quoteState.customerName || 'Enter customer details above';
  const contact = document.getElementById('quote-contact');
  if (contact) contact.textContent = quoteState.customerContact || 'Not specified';
  const delivery = document.getElementById('quote-delivery');
  if (delivery) delivery.textContent = quoteState.deliveryLocation || 'Not specified';
}

function renderQuoteItems() {
  const tbody = document.getElementById('quote-items');
  if (!tbody) return;
  tbody.innerHTML = '';
  let total = 0;

  if (!quoteState.items.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.className = 'quote-empty';
    cell.textContent = 'No items added yet. Select a product and quantity to build your quote.';
    row.appendChild(cell);
    tbody.appendChild(row);
  }

  quoteState.items.forEach((item, index) => {
    const lineTotal = item.price * item.quantity;
    total += lineTotal;
    const row = document.createElement('tr');
    row.innerHTML = `<td>${item.name}</td><td>${item.quantity}</td><td>${formatCurrency(item.price)}</td><td>${formatCurrency(lineTotal)}</td>`;
    const action = document.createElement('td');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'quote-item-remove';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => { quoteState.items.splice(index, 1); renderQuoteItems(); });
    action.appendChild(remove);
    row.appendChild(action);
    tbody.appendChild(row);
  });

  const totalElement = document.getElementById('quote-total');
  if (totalElement) totalElement.textContent = formatCurrency(total);
  updateQuoteMetadata();
}

function addQuoteItem() {
  const name = document.getElementById('quote-product')?.value;
  const quantity = parseInt(document.getElementById('quote-quantity')?.value || '0', 10);
  const product = quoteProducts.find(item => item.name === name);
  if (!product || quantity < 1) {
    alert('Please select a product and enter a quantity of at least 1.');
    return;
  }
  quoteState.items.push({ name: product.name, price: product.price, quantity });
  renderQuoteItems();
}

function clearQuote() {
  quoteState.items = [];
  renderQuoteItems();
}

function openQuoteModal() {
  const modal = document.getElementById('quote-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
}

function closeQuoteModal() {
  const modal = document.getElementById('quote-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
}

function buildQuoteEmailBody() {
  const lines = ['Quotation Request from ERP Computer & Office Supplies Services', '', 'Itemized Quote:', ''];
  quoteState.items.forEach(item => {
    lines.push(`${item.name} — Qty: ${item.quantity} — Unit: ${formatCurrency(item.price)} — Total: ${formatCurrency(item.price * item.quantity)}`);
  });
  lines.push('', `Customer: ${quoteState.customerName || 'N/A'}`, `Contact: ${quoteState.customerContact || 'N/A'}`, `Delivery Location: ${quoteState.deliveryLocation || 'N/A'}`);
  lines.push('', `Estimated total: ${document.getElementById('quote-total')?.textContent || formatCurrency(0)}`);
  return encodeURIComponent(lines.join('\n'));
}

async function emailQuote() {
  updateQuoteMetadata();
  if (!quoteState.items.length) {
    alert('Please add at least one item before emailing.');
    return;
  }

  const doc = buildPdfQuote();
  if (!doc) return;

  const filename = `ERP-Quotation-${new Date().toISOString().slice(0, 10)}.pdf`;

  // Browsers can attach a locally generated PDF only through the native share sheet.
  // Mailto links cannot attach files or control any chosen email account.
  try {
    const blob = doc.output('blob');
    const file = typeof File === 'function'
      ? new File([blob], filename, { type: 'application/pdf' })
      : null;

    if (file && navigator.share) {
      let canShareFile = true;
      if (navigator.canShare) {
        canShareFile = navigator.canShare({ files: [file] });
      }
      if (canShareFile) {
        try {
          await navigator.share({
            title: 'ERP Official Quotation',
            text: 'Please find my ERP quotation attached.',
            files: [file]
          });
          return;
        } catch (shareError) {
          if (shareError?.name === 'AbortError') return;
        }
      }
    }
  } catch (error) {
    console.warn('Native PDF sharing is unavailable:', error);
  }

  const subject = encodeURIComponent('ERP Official Quotation');
  const body = buildQuoteEmailBody();
  window.location.href = `mailto:erpsolutionsph@gmail.com?subject=${subject}&body=${body}`;
}

function drawWrappedText(doc, text, x, y, maxWidth, lineHeight) {
  const lines = doc.splitTextToSize(text || '', maxWidth);
  doc.text(lines, x, y);
  return y + lines.length * lineHeight;
}

function buildPdfQuote() {
  if (!window.jspdf?.jsPDF) {
    alert('The PDF tool could not load. Please refresh and try again.');
    return null;
  }

  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - (margin * 2);
  const navy = [15, 53, 94];
  const blue = [31, 111, 176];
  const paleBlue = [235, 243, 250];
  const dark = [36, 44, 54];
  const gray = [112, 123, 135];
  const line = [210, 216, 223];
  let y = 0;

  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 118, 'F');
  doc.setFillColor(...blue);
  doc.rect(0, 118, pageWidth, 7, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('ERP COMPUTER & OFFICE', margin, 48);
  doc.text('SUPPLIES SERVICES', margin, 68);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Technology  |  Office Equipment  |  Support', margin, 91);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(23);
  doc.text('QUOTATION', pageWidth - margin, 54, { align: 'right' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Quotation No. ERP${Date.now().toString().slice(-8)}`, pageWidth - margin, 76, { align: 'right' });
  doc.text(`Date: ${new Date().toLocaleDateString('en-PH')}`, pageWidth - margin, 92, { align: 'right' });

  y = 151;
  doc.setTextColor(...gray);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('PREPARED FOR', margin, y);

  y += 20;
  doc.setTextColor(...dark);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  y = drawWrappedText(doc, quoteState.customerName || 'Valued Customer', margin, y, 260, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Contact: ${quoteState.customerContact || 'Not specified'}`, margin, y + 5);
  doc.text(`Delivery: ${quoteState.deliveryLocation || 'Not specified'}`, margin, y + 21);

  const summaryX = pageWidth - margin - 205;
  doc.setFillColor(...paleBlue);
  doc.roundedRect(summaryX, 145, 205, 82, 6, 6, 'F');
  doc.setTextColor(...gray);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('QUOTATION SUMMARY', summaryX + 14, 166);
  doc.setTextColor(...dark);
  doc.setFontSize(11);
  doc.text(`${quoteState.items.length} item${quoteState.items.length === 1 ? '' : 's'}`, summaryX + 14, 188);

  const grandTotal = quoteState.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  doc.setTextColor(...navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(formatCurrency(grandTotal), summaryX + 14, 212);

  y = 263;
  const tableX = margin;
  const tableWidth = contentWidth;
  const qtyX = tableX + tableWidth - 255;
  const unitX = tableX + tableWidth - 160;
  const totalX = tableX + tableWidth - 18;

  doc.setFillColor(...navy);
  doc.roundedRect(tableX, y, tableWidth, 30, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DESCRIPTION', tableX + 12, y + 19);
  doc.text('QTY', qtyX - 8, y + 19, { align: 'right' });
  doc.text('UNIT PRICE', unitX - 8, y + 19, { align: 'right' });
  doc.text('AMOUNT', totalX - 12, y + 19, { align: 'right' });

  y += 30;
  doc.setTextColor(...dark);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  quoteState.items.forEach((item, index) => {
    const lineTotal = item.price * item.quantity;
    if (y > pageHeight - 150) {
      doc.addPage();
      y = 50;
    }

    const descriptionLines = doc.splitTextToSize(item.name, 245);
    const rowHeight = Math.max(42, descriptionLines.length * 11 + 20);

    if (index % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(tableX, y, tableWidth, rowHeight, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.text(descriptionLines, tableX + 12, y + 22);
    doc.setFont('helvetica', 'normal');
    doc.text(String(item.quantity), qtyX - 8, y + 22, { align: 'right' });
    doc.text(formatCurrency(item.price), unitX - 8, y + 22, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrency(lineTotal), totalX - 12, y + 22, { align: 'right' });

    doc.setDrawColor(...line);
    doc.line(tableX, y + rowHeight, tableX + tableWidth, y + rowHeight);
    y += rowHeight;
  });

  y += 20;
  const totalBoxX = pageWidth - margin - 210;
  doc.setFillColor(...paleBlue);
  doc.roundedRect(totalBoxX, y, 210, 58, 5, 5, 'F');
  doc.setTextColor(...gray);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('ESTIMATED TOTAL', totalBoxX + 14, y + 20);
  doc.setTextColor(...navy);
  doc.setFontSize(15);
  doc.text(formatCurrency(grandTotal), totalBoxX + 196, y + 43, { align: 'right' });

  const footerY = pageHeight - 70;
  doc.setDrawColor(...line);
  doc.line(margin, footerY - 10, pageWidth - margin, footerY - 10);
  doc.setTextColor(...dark);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('ERP COMPUTER & OFFICE SUPPLIES SERVICES', margin, footerY + 8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...gray);
  doc.setFontSize(8);
  doc.text('B9 L33 Fluorite St., Futura Homes, San Vicente, San Pedro, Laguna', margin, footerY + 24);
  doc.text('0966 992 265  |  0927 172 2715  |  erpsolutionsph@gmail.com', margin, footerY + 38);
  doc.text('Thank you for your business.', pageWidth - margin, footerY + 38, { align: 'right' });

  return doc;
}

async function downloadQuote() {
  updateQuoteMetadata();
  if (!quoteState.items.length) {
    alert('Please add at least one item before downloading.');
    return;
  }

  const doc = buildPdfQuote();
  if (!doc) return;
  const filename = `ERP-Quotation-${new Date().toISOString().slice(0, 10)}.pdf`;

  try {
    const blob = doc.output('blob');
    const file = typeof File === 'function' ? new File([blob], filename, { type: 'application/pdf' }) : null;

    // Native share sheets let phones save PDFs to Files, Downloads, Drive, or apps.
    if (file && navigator.share) {
      let supportsFiles = true;
      if (navigator.canShare) {
        supportsFiles = navigator.canShare({ files: [file] });
      }
      if (supportsFiles) {
        try {
          await navigator.share({
            title: 'ERP Quotation',
            text: 'ERP Computer & Office Supplies Services quotation',
            files: [file]
          });
          return;
        } catch (shareError) {
          if (shareError?.name === 'AbortError') return;
        }
      }
    }

    const url = URL.createObjectURL(blob);

    // iOS browsers do not consistently honor the download attribute.
    // Open the PDF so it can be saved through the browser's Share/Save option.
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) {
    console.error('PDF download failed:', error);

    // Last-resort fallback: open the PDF document instead of hiding the failure.
    try {
      const dataUri = doc.output('datauristring');
      window.open(dataUri, '_blank', 'noopener');
    } catch (_) {
      alert('Your browser blocked the PDF. Open this page in Chrome or Safari and try again.');
    }
  }
}

function initQuoteBuilder() {
  // Prevent duplicate execution from both DOMContentLoaded and load events
  if (isQuoteBuilderInitialized) return;
  isQuoteBuilderInitialized = true;

  renderQuoteProducts();
  renderQuoteItems();

  // Helper to safely bind event listeners and log if an element is missing
  const bindEvent = (id, event, callback) => {
    const element = document.getElementById(id);
    if (element) element.addEventListener(event, callback);
  };

  // Bind all your button actions securely
  bindEvent('add-quote-item', 'click', addQuoteItem);
  bindEvent('clear-quote', 'click', clearQuote);
  bindEvent('download-pdf', 'click', downloadQuote);
  bindEvent('download-quote', 'click', downloadQuote);
  bindEvent('email-quote', 'click', emailQuote);
  bindEvent('open-quote-modal', 'click', openQuoteModal);
  bindEvent('open-quote-modal-2', 'click', openQuoteModal);
  bindEvent('quote-product', 'change', updateProductPreview);
  bindEvent('quote-customer-name', 'input', updateQuoteMetadata);
  bindEvent('quote-customer-contact', 'input', updateQuoteMetadata);
  bindEvent('quote-delivery-location', 'input', updateQuoteMetadata);

  const closeBtn = document.getElementById('close-quote-modal');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      closeBtn.blur(); // Remove active focus before hiding the element
      closeQuoteModal();
    });
  }

  // Close modal when clicking background overlay
  const modalOverlay = document.querySelector('.modal-overlay');
  if (modalOverlay) {
    modalOverlay.addEventListener('click', event => {
      if (event.target === event.currentTarget) {
        const activeCloseBtn = document.getElementById('close-quote-modal');
        if (activeCloseBtn) activeCloseBtn.blur();
        closeQuoteModal();
      }
    });
  }
}

// Secure execution wrapper
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initQuoteBuilder);
  } else {
    initQuoteBuilder();
  }
}