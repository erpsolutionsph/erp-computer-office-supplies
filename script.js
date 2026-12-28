let isQuoteBuilderInitialized = false;

const baseQuoteProducts = [
  { name: 'Battery', price: 1990, description: 'CSB HR 1221WF2 Battery — reliable UPS power backup for office systems', image: 'assets/battery.jpg' },
  { name: 'Webcam', price: 3950, description: 'Logitech C920E 1080P HD Pro Webcam — professional video conferencing and recording', image: 'assets/webcam-1.jpg' },
  { name: 'USB Extender', price: 1500, description: 'UNITK Y278 USB 2.0 Active Extension Cable 10M — extended device reach for office workstations', image: 'assets/webcam-2.jpg' },
  { name: 'USB To serials', price: 1600, description: 'DT-5002A DTECH USB to RS232 Serial Cable — reliable legacy device connectivity', image: 'assets/webcam-2.jpg' }
];

const INVENTORY_KEY = 'erpSavedInventory';
const INQUIRY_KEY = 'erpProductInquiries';
const QUOTATION_KEY = 'erpCreatedQuotations';
function readStoredArray(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); }
  catch (_) { return []; }
}

let savedInventory = readStoredArray(INVENTORY_KEY);
let quoteProducts = [...baseQuoteProducts, ...savedInventory.map(item => ({ ...item, saved: true }))];
let inquiries = readStoredArray(INQUIRY_KEY);
let quotations = readStoredArray(QUOTATION_KEY);

const quoteState = {
  items: [], customerName: '', customerContact: '', deliveryLocation: '',
  paymentTerms: '', shipVia: '', warranty: '1 Year', quoteNumber: ''
};
let quoteLogoDataUrl = null;

function formatCurrency(value) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value);
}

function renderQuoteProducts() {
  const select = document.getElementById('quote-product');
  if (!select) return;
  select.innerHTML = '<option value="" selected disabled>Select a product</option>';
  quoteProducts.forEach(product => {
    const option = document.createElement('option');
    option.value = product.name;
    option.textContent = `${product.name} — ${formatCurrency(product.price)}`;
    select.appendChild(option);
  });
  select.value = '';
  updateProductPreview();
}

function updateProductPreview() {
  const select = document.getElementById('quote-product');
  const productName = select?.value || '';
  const product = quoteProducts.find(item => item.name === productName);

  const image = document.getElementById('quote-product-image');
  if (image) {
    image.src = product?.image || 'assets/logo.jpg';
    image.alt = product?.name || 'Select a product';
  }
  const name = document.getElementById('quote-product-name');
  if (name) name.textContent = product?.name || 'Select a product';
  const description = document.getElementById('quote-product-desc');
  if (description) description.textContent = product?.description || 'Choose an inventory item or enter a custom product below.';
  const price = document.getElementById('quote-product-price');
  if (price) price.textContent = product ? formatCurrency(product.price) : '₱ 0.00';
}

function updateQuoteMetadata() {
  quoteState.customerName = document.getElementById('quote-customer-name')?.value.trim() || '';
  quoteState.customerContact = document.getElementById('quote-customer-contact')?.value.trim() || '';
  quoteState.deliveryLocation = document.getElementById('quote-delivery-location')?.value.trim() || '';
  quoteState.paymentTerms = document.getElementById('quote-payment-terms')?.value.trim() || '';
  quoteState.shipVia = document.getElementById('quote-ship-via')?.value.trim() || '';
  quoteState.warranty = document.getElementById('quote-warranty')?.value.trim() || '';

  const numberPreview = document.getElementById('quote-number-preview');
  if (numberPreview) numberPreview.textContent = generateQuoteNumber();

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
    cell.setAttribute('colspan', '6');
    cell.className = 'quote-empty';
    cell.textContent = 'No items added. Select an inventory product or enter a custom product.';
    row.appendChild(cell);
    tbody.appendChild(row);
  }

  quoteState.items.forEach((item, index) => {
    const lineTotal = item.price * item.quantity;
    total += lineTotal;
    const row = document.createElement('tr');
    row.innerHTML = `<td>${item.name}</td><td>${item.quantity}</td><td>${item.uom || 'PCS'}</td><td>${formatCurrency(item.price)}</td><td>${formatCurrency(lineTotal)}</td>`;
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
  const uom = document.getElementById('quote-uom')?.value.trim() || 'PCS';
  const product = quoteProducts.find(item => item.name === name);
  if (!product) {
    alert('Please select an inventory product first.');
    return;
  }
  if (quantity < 1) {
    alert('Please enter a quantity of at least 1.');
    return;
  }
  quoteState.items.push({ name: product.name, price: product.price, quantity, uom });
  renderQuoteItems();
  recordInquiry(product.name);
}

function getCustomProduct(saveToInventory) {
  const name = document.getElementById('custom-product-name')?.value.trim();
  const price = Number(document.getElementById('custom-product-price')?.value);
  const quantity = parseInt(document.getElementById('quote-quantity')?.value || '0', 10);
  const uom = document.getElementById('quote-uom')?.value.trim() || 'PCS';
  if (!name) {
    alert('Enter a name for the new product.');
    return null;
  }
  if (!Number.isFinite(price) || price <= 0) {
    alert('Enter a valid Peso amount greater than zero.');
    return null;
  }
  if (quantity < 1) {
    alert('Enter a quantity of at least 1.');
    return null;
  }

  const product = { name, price, description: 'Custom product', image: 'assets/logo.jpg' };
  if (saveToInventory) {
    const exists = quoteProducts.some(item => item.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      alert('A product with this name is already in the inventory.');
      return null;
    }
    savedInventory.push(product);
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(savedInventory));
    quoteProducts = [...baseQuoteProducts, ...savedInventory];
    renderQuoteProducts();
  }
  return { product, quantity, uom };
}

function addCustomQuoteItem(saveToInventory = false) {
  const custom = getCustomProduct(saveToInventory);
  if (!custom) return;
  quoteState.items.push({ name: custom.product.name, price: custom.product.price, quantity: custom.quantity, uom: custom.uom });
  renderQuoteItems();
  recordInquiry(custom.product.name);
  if (saveToInventory) alert('Product saved to inventory and added to the quotation.');
}

function clearQuote() {
  quoteState.items = [];
  quoteState.quoteNumber = '';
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

  recordQuotation();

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

function buildTemplatePdfQuote() {
  if (!window.jspdf?.jsPDF) {
    alert('The PDF tool could not load. Please refresh and try again.');
    return null;
  }

  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 14;
  const navy = [15, 53, 94];
  const pale = [244, 247, 250];
  const border = [55, 65, 75];
  const text = [25, 32, 42];
  const grandTotal = quoteState.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const quoteNumber = generateQuoteNumber();

  doc.setDrawColor(...border);
  doc.setTextColor(...text);

  // ERP identity header
  doc.setFillColor(...navy);
  doc.rect(0, 0, width, 118, 'F');
  doc.setDrawColor(...navy);
  doc.setLineWidth(1);

  if (quoteLogoDataUrl) {
    try { doc.addImage(quoteLogoDataUrl, 'JPEG', margin, 24, 70, 70); } catch (_) {}
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('ERP COMPUTER & OFFICE', margin + 82, 49);
  doc.text('SUPPLIES SERVICES', margin + 82, 69);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Technology  |  Office Equipment  |  Support', margin + 82, 88);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('QUOTATION', width - margin, 50, { align: 'right' });
  doc.setFontSize(9);
  doc.text(`Quotation No.: ${quoteNumber}`, width - margin, 72, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${new Date().toLocaleDateString('en-PH')}`, width - margin, 89, { align: 'right' });

  let y = 132;
  const left = margin;
  const right = width - margin;

  // Customer and quotation details
  doc.setTextColor(...text);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('PREPARED FOR', left, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(quoteState.customerName || 'Valued Customer', left + 82, y);
  doc.setFontSize(8);
  doc.text(`Contact: ${quoteState.customerContact || 'Not specified'}`, left + 82, y + 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DELIVERY LOCATION', left, y + 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(quoteState.deliveryLocation || 'Not specified', left + 82, y + 42);

  y = 185;
  const third = (right - left) / 3;
  const boxes = [
    ['DELIVERY LOCATION', quoteState.deliveryLocation || 'Not specified'],
    ['PAYMENT TERMS', quoteState.paymentTerms || 'Not specified'],
    ['SHIP VIA', quoteState.shipVia || 'Not specified']
  ];
  boxes.forEach((box, index) => {
    const x = left + index * third;
    doc.setFillColor(255, 255, 255);
    doc.rect(x, y, third, 38, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...text);
    doc.text(box[0], x + 7, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(doc.splitTextToSize(box[1], third - 14), x + 7, y + 27);
  });

  y += 58;
  const cols = [
    { label: 'NO.', x: left, w: 28, align: 'center' },
    { label: 'ITEM DESCRIPTION', x: left + 28, w: 205, align: 'left' },
    { label: 'QTY', x: left + 233, w: 38, align: 'center' },
    { label: 'UOM', x: left + 271, w: 52, align: 'center' },
    { label: 'UNIT PRICE', x: left + 323, w: 98, align: 'right' },
    { label: 'TOTAL AMOUNT', x: left + 421, w: right - (left + 421), align: 'right' }
  ];

  doc.setFillColor(...pale);
  doc.rect(left, y, right - left, 28, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...text);
  cols.forEach(col => {
    if (col.align === 'left') doc.text(col.label, col.x + 5, y + 18);
    else if (col.align === 'right') doc.text(col.label, col.x + col.w - 5, y + 18, { align: 'right' });
    else doc.text(col.label, col.x + col.w / 2, y + 18, { align: 'center' });
  });

  y += 28;
  const minimumRows = 8;
  const rowHeight = 34;
  const shownRows = Math.max(minimumRows, quoteState.items.length);

  for (let index = 0; index < shownRows; index++) {
    doc.setFillColor(255, 255, 255);
    doc.rect(left, y + index * rowHeight, right - left, rowHeight, 'S');

    const item = quoteState.items[index];
    if (item) {
      const lineTotal = item.price * item.quantity;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...text);
      doc.text(String(index + 1), cols[0].x + cols[0].w / 2, y + index * rowHeight + 21, { align: 'center' });
      doc.text(doc.splitTextToSize(item.name, 195), cols[1].x + 5, y + index * rowHeight + 20);
      doc.text(String(item.quantity), cols[2].x + cols[2].w / 2, y + index * rowHeight + 21, { align: 'center' });
      doc.text(item.uom || 'PCS', cols[3].x + cols[3].w / 2, y + index * rowHeight + 21, { align: 'center' });
      doc.text(formatCurrency(item.price), cols[4].x + cols[4].w - 5, y + index * rowHeight + 21, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatCurrency(lineTotal), cols[5].x + cols[5].w - 5, y + index * rowHeight + 21, { align: 'right' });
    }

    // vertical column borders
    cols.slice(1).forEach(col => doc.line(col.x, y + index * rowHeight, col.x, y + (index + 1) * rowHeight));
  }

  y += shownRows * rowHeight;
  doc.setFillColor(255, 255, 255);
  doc.rect(left, y, right - left, 34, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...text);
  doc.text('TOTAL AMOUNT', right - 155, y + 22);
  doc.setFontSize(11);
  doc.text(formatCurrency(grandTotal), right - 5, y + 22, { align: 'right' });

  y += 54;
  doc.rect(left, y, 205, 36, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('WARRANTY:', left + 7, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.text(quoteState.warranty || '1 Year', left + 65, y + 14);

  y += 58;
  doc.rect(left, y, right - left, 40, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('CONFORMED BY:', left + 7, y + 14);
  doc.line(left + 105, y + 31, right - 220, y + 31);
  doc.text('NAME & SIGNATURE:', left + 7, y + 36);
  doc.line(right - 220, y + 31, right - 120, y + 31);
  doc.text('DATE:', right - 110, y + 36);
  doc.line(right - 75, y + 31, right - 5, y + 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 100, 110);
  doc.text('ERP Computer & Office Supplies Services', left, height - 18);
  doc.text('0966 992 265 / 0927 172 2715  •  erpsolutionsph@gmail.com', width - margin, height - 18, { align: 'right' });

  return doc;
}

function buildPdfQuote() {
  return buildTemplatePdfQuote();
}

async function downloadQuote() {
  updateQuoteMetadata();
  if (!quoteState.items.length) {
    alert('Please add at least one item before downloading.');
    return;
  }

  const doc = buildPdfQuote();
  if (!doc) return;
  recordQuotation();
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

function loadQuoteLogo() {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      quoteLogoDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    } catch (_) {
      quoteLogoDataUrl = null;
    }
  };
  image.src = 'assets/logo.jpg';
}

function initQuoteBuilder() {
  // Prevent duplicate execution from both DOMContentLoaded and load events
  if (isQuoteBuilderInitialized) return;
  isQuoteBuilderInitialized = true;

  renderQuoteProducts();
  renderQuoteItems();
  renderDashboard();
  loadQuoteLogo();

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
  bindEvent('add-custom-quote-item', 'click', () => addCustomQuoteItem(false));
  bindEvent('save-custom-product', 'click', () => addCustomQuoteItem(true));
  bindEvent('quote-payment-terms', 'input', updateQuoteMetadata);
  bindEvent('quote-ship-via', 'input', updateQuoteMetadata);
  bindEvent('quote-warranty', 'input', updateQuoteMetadata);
  bindEvent('quote-uom', 'input', updateQuoteMetadata);
  bindEvent('clear-inquiries', 'click', () => {
    inquiries = [];
    localStorage.setItem(INQUIRY_KEY, '[]');
    renderDashboard();
  });
  bindEvent('clear-quotations', 'click', () => {
    quotations = [];
    localStorage.setItem(QUOTATION_KEY, '[]');
    renderDashboard();
  });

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

function generateQuoteNumber() {
  if (!quoteState.quoteNumber) {
    quoteState.quoteNumber = `ERP${Date.now().toString().slice(-8)}`;
  }
  return quoteState.quoteNumber;
}

function recordInquiry(productName) {
  updateQuoteMetadata();
  inquiries.unshift({
    date: new Date().toISOString(), product: productName,
    customer: quoteState.customerName, contact: quoteState.customerContact,
    location: quoteState.deliveryLocation
  });
  inquiries = inquiries.slice(0, 200);
  localStorage.setItem(INQUIRY_KEY, JSON.stringify(inquiries));
  renderDashboard();
}

function recordQuotation() {
  updateQuoteMetadata();
  if (!quoteState.items.length) return;
  const total = quoteState.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  quotations.unshift({
    date: new Date().toISOString(), number: generateQuoteNumber(),
    customer: quoteState.customerName, contact: quoteState.customerContact,
    location: quoteState.deliveryLocation, itemCount: quoteState.items.length,
    total
  });
  quotations = quotations.slice(0, 200);
  localStorage.setItem(QUOTATION_KEY, JSON.stringify(quotations));
  renderDashboard();
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function formatRecordDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
}

function renderDashboard() {
  const inventoryCount = document.getElementById('inventory-count');
  const inquiryCount = document.getElementById('inquiry-count');
  const quotationCount = document.getElementById('quotation-count');
  if (inventoryCount) inventoryCount.textContent = String(savedInventory.length);
  if (inquiryCount) inquiryCount.textContent = String(inquiries.length);
  if (quotationCount) quotationCount.textContent = String(quotations.length);

  const inquiryBody = document.getElementById('inquiry-table-body');
  if (inquiryBody) inquiryBody.innerHTML = inquiries.length ? inquiries.map(record => `<tr><td>${escapeHtml(formatRecordDate(record.date))}</td><td>${escapeHtml(record.product)}</td><td>${escapeHtml(record.customer || 'N/A')}</td><td>${escapeHtml(record.contact || 'N/A')}</td><td>${escapeHtml(record.location || 'N/A')}</td></tr>`).join('') : '<tr><td colspan="5">No product inquiries yet.</td></tr>';

  const quotationBody = document.getElementById('quotation-table-body');
  if (quotationBody) quotationBody.innerHTML = quotations.length ? quotations.map(record => `<tr><td>${escapeHtml(formatRecordDate(record.date))}</td><td>${escapeHtml(record.number)}</td><td>${escapeHtml(record.customer || 'N/A')}</td><td>${escapeHtml(record.itemCount)}</td><td>${formatCurrency(record.total || 0)}</td></tr>`).join('') : '<tr><td colspan="5">No quotations created yet.</td></tr>';
}