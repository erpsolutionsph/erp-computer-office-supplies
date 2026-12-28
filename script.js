let isQuoteBuilderInitialized = false;

const baseQuoteProducts = [
  { name: 'Battery', price: 1990, description: 'CSB HR 1221WF2 Battery — reliable UPS power backup for office systems', image: 'assets/battery.jpg' },
  { name: 'Webcam', price: 3950, description: 'Logitech C920E 1080P HD Pro Webcam — professional video conferencing and recording', image: 'assets/webcam-1.jpg' },
  { name: 'USB Extender', price: 1500, description: 'UNITK Y278 USB 2.0 Active Extension Cable 10M — extended device reach for office workstations', image: 'assets/webcam-2.jpg' },
  { name: 'USB To serials', price: 1600, description: 'DT-5002A DTECH USB to RS232 Serial Cable — reliable legacy device connectivity', image: 'assets/webcam-2.jpg' }
];

let savedInventory = [];
let quoteProducts = [...baseQuoteProducts];
let inquiries = [];
let quotations = [];
let adminActivities = [];
let currentAdmin = null;
let supabaseClient = null;
let quoteBuilderBound = false;

const quoteState = {
  items: [], customerName: '', customerContact: '', deliveryLocation: '',
  paymentTerms: '', shipVia: '', warranty: '1 Year', quoteNumber: '', savedRecordId: null, conformedBy: ''
};
let quoteLogoDataUrl = null;

const adminLoginAliases = {
  'Emmark Reyes': 'emmark.reyes@admins.erp.invalid',
  'Jeffrey Ponce': 'jeffrey.ponce@admins.erp.invalid',
  'Ralph Frisnedi': 'ralph.frisnedi@admins.erp.invalid'
};

function setAuthMessage(message, isError = false) {
  const element = document.getElementById('auth-message');
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('error', isError);
}

function lockAdminApp(message = '') {
  currentAdmin = null;
  const shell = document.getElementById('app-shell');
  const gate = document.getElementById('auth-gate');
  if (shell) {
    shell.classList.add('hidden');
    shell.setAttribute('aria-hidden', 'true');
  }
  if (gate) gate.hidden = false;
  if (message) setAuthMessage(message);
}

async function loadSupabaseSdk() {
  if (window.supabase?.createClient) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load secure sign-in library. Check your internet connection.'));
    document.head.appendChild(script);
  });
  if (!window.supabase?.createClient) throw new Error('Secure sign-in library did not initialize.');
}

async function resolveAdminProfile(user, expectedUsername = '') {
  const { data, error } = await supabaseClient
    .from('admin_profiles')
    .select('id, username, full_name, is_active')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.is_active || (expectedUsername && data.username !== expectedUsername)) {
    throw new Error('This account is not enabled for ERP administrator access.');
  }
  return data;
}

async function logAdminActivity(activity) {
  if (!supabaseClient || !currentAdmin) return;
  const { data, error } = await supabaseClient
    .from('admin_activity')
    .insert({ admin_id: currentAdmin.id, activity })
    .select('*, admin_profiles(full_name)')
    .single();
  if (error) throw error;
  adminActivities.unshift(data);
  adminActivities = adminActivities.slice(0, 200);
  renderDashboard();
}

async function loadSharedAdminData() {
  const [productsResult, inquiriesResult, quotesResult, activityResult] = await Promise.all([
    supabaseClient.from('inventory_products').select('*').order('created_at', { ascending: false }),
    supabaseClient.from('product_inquiries').select('*, admin_profiles(full_name)').order('created_at', { ascending: false }).limit(200),
    supabaseClient.from('quotations').select('*, admin_profiles(full_name)').order('created_at', { ascending: false }).limit(200),
    supabaseClient.from('admin_activity').select('*, admin_profiles(full_name)').order('created_at', { ascending: false }).limit(200)
  ]);
  for (const result of [productsResult, inquiriesResult, quotesResult, activityResult]) {
    if (result.error) throw result.error;
  }
  savedInventory = productsResult.data || [];
  quoteProducts = [...baseQuoteProducts, ...savedInventory.map(item => ({
    name: item.name, price: Number(item.price), description: item.description || 'Saved inventory product', image: item.image_url || 'assets/logo.svg', saved: true
  }))];
  inquiries = inquiriesResult.data || [];
  quotations = quotesResult.data || [];
  adminActivities = activityResult.data || [];
  renderQuoteProducts();
  renderDashboard();
}

async function enterAdminApp(user, expectedUsername = '') {
  const profile = await resolveAdminProfile(user, expectedUsername);
  currentAdmin = profile;
    quoteState.conformedBy = profile.full_name || currentAdmin?.full_name || '';
  const shell = document.getElementById('app-shell');
  const gate = document.getElementById('auth-gate');
  if (shell) {
    shell.classList.remove('hidden');
    shell.setAttribute('aria-hidden', 'false');
  }
  if (gate) gate.hidden = true;
  const adminLabel = document.getElementById('admin-session-label');
  if (adminLabel) adminLabel.textContent = `Signed in: ${profile.full_name}`;
  try {
    await loadSharedAdminData();
  } catch (dataError) {
    if (shell) {
      shell.classList.add('hidden');
      shell.setAttribute('aria-hidden', 'true');
    }
    if (gate) gate.hidden = false;
    currentAdmin = null;
    throw new Error(`Could not load the shared ERP data: ${dataError.message}`);
  }
  initQuoteBuilder();
  try { await logAdminActivity('Accessed ERP website'); }
  catch (activityError) { console.warn('Admin activity logging unavailable:', activityError); }
  setAuthMessage('');
}

async function handleAdminLogin(event) {
  event.preventDefault();
  const username = document.getElementById('admin-username')?.value;
  const password = document.getElementById('admin-password')?.value || '';
  const email = adminLoginAliases[username];
  const submit = document.getElementById('admin-login-submit');
  if (!email || !password) {
    setAuthMessage('Select your username and enter your password.', true);
    return;
  }
  if (!supabaseClient) {
    setAuthMessage('Secure admin access is not configured yet. Ask the site owner to finish Supabase setup.', true);
    return;
  }

  if (submit) submit.disabled = true;
  setAuthMessage('Signing in securely…');
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (submit) submit.disabled = false;
    setAuthMessage('Username or password is incorrect.', true);
    return;
  }
  try {
    await enterAdminApp(data.user, username);
    document.getElementById('admin-password').value = '';
  } catch (profileError) {
    await supabaseClient.auth.signOut();
    if (submit) submit.disabled = false;
    setAuthMessage(profileError.message || 'This admin account is not set up.', true);
  }
}

async function initializeAdminAuth() {
  const form = document.getElementById('admin-login-form');
  form?.addEventListener('submit', handleAdminLogin);
  document.getElementById('admin-signout')?.addEventListener('click', async () => {
    try { await logAdminActivity('Signed out'); } catch (error) { console.warn('Could not log sign out:', error); }
    if (supabaseClient) await supabaseClient.auth.signOut();
    lockAdminApp('You have been signed out.');
  });

  const config = window.ERP_SUPABASE_CONFIG;
  if (!config?.url || !config?.anonKey) {
    setAuthMessage('Secure sign-in setup is required before admins can access the site.', true);
    return;
  }
  try {
    await loadSupabaseSdk();
    supabaseClient = window.supabase.createClient(config.url, config.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) lockAdminApp();
    });
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session?.user) {
      try { await enterAdminApp(data.session.user); }
      catch (profileError) {
        await supabaseClient.auth.signOut();
        setAuthMessage(profileError.message || 'This admin account is not set up.', true);
      }
    } else {
      setAuthMessage('Enter your administrator credentials to continue.');
    }
  } catch (error) {
    setAuthMessage(error.message || 'Secure sign-in is unavailable. Please try again.', true);
  }
}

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
    image.src = product?.image || 'assets/logo.svg';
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
  const previousMetadata = [quoteState.customerName, quoteState.customerContact, quoteState.deliveryLocation, quoteState.paymentTerms, quoteState.shipVia, quoteState.warranty].join('\u0000');
  quoteState.customerName = document.getElementById('quote-customer-name')?.value.trim() || '';
  quoteState.customerContact = document.getElementById('quote-customer-contact')?.value.trim() || '';
  quoteState.deliveryLocation = document.getElementById('quote-delivery-location')?.value.trim() || '';
  quoteState.paymentTerms = document.getElementById('quote-payment-terms')?.value.trim() || '';
  quoteState.shipVia = document.getElementById('quote-ship-via')?.value.trim() || '';
  quoteState.warranty = document.getElementById('quote-warranty')?.value.trim() || '';
  const currentMetadata = [quoteState.customerName, quoteState.customerContact, quoteState.deliveryLocation, quoteState.paymentTerms, quoteState.shipVia, quoteState.warranty].join('\u0000');
  if (quoteState.savedRecordId && previousMetadata !== currentMetadata) resetQuotationIdentity();

  const numberPreview = document.getElementById('quote-number-preview');
  if (numberPreview) numberPreview.textContent = quoteState.quoteNumber || 'Assigned when quotation is created';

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
    remove.addEventListener('click', () => { resetQuotationIdentity(); quoteState.items.splice(index, 1); renderQuoteItems(); });
    action.appendChild(remove);
    row.appendChild(action);
    tbody.appendChild(row);
  });

  const totalElement = document.getElementById('quote-total');
  if (totalElement) totalElement.textContent = formatCurrency(total);
  updateQuoteMetadata();
}

async function addQuoteItem() {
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
  resetQuotationIdentity();
  quoteState.items.push({ name: product.name, price: product.price, quantity, uom });
  renderQuoteItems();
  try { await recordInquiry(product.name, quantity, uom); }
  catch (error) { console.error(error); alert('Product was added to this quote, but the inquiry could not be saved to the shared dashboard.'); }
}

async function getCustomProduct(saveToInventory) {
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

  const product = { name, price, description: 'Custom product', image: 'assets/logo.svg' };
  if (saveToInventory) {
    const exists = quoteProducts.some(item => item.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      alert('A product with this name is already in the inventory.');
      return null;
    }
    const { data, error } = await supabaseClient
      .from('inventory_products')
      .insert({ name: product.name, price: product.price, description: product.description, image_url: product.image, created_by: currentAdmin.id })
      .select('*')
      .single();
    if (error) {
      alert(error.message.includes('duplicate') ? 'A product with this name is already saved.' : 'Could not save product to shared inventory. Please try again.');
      return null;
    }
    savedInventory.unshift(data);
    quoteProducts = [...baseQuoteProducts, ...savedInventory.map(item => ({ name: item.name, price: Number(item.price), description: item.description, image: item.image_url, saved: true }))];
    renderQuoteProducts();
    renderDashboard();
  }
  return { product, quantity, uom };
}

async function addCustomQuoteItem(saveToInventory = false) {
  const custom = await getCustomProduct(saveToInventory);
  if (!custom) return;
  resetQuotationIdentity();
  quoteState.items.push({ name: custom.product.name, price: custom.product.price, quantity: custom.quantity, uom: custom.uom });
  renderQuoteItems();
  try { await recordInquiry(custom.product.name, custom.quantity, custom.uom); }
  catch (error) { console.error(error); alert('Product was added to this quote, but the inquiry could not be saved to the shared dashboard.'); }
  if (saveToInventory) alert('Product saved to inventory and added to the quotation.');
}

function clearQuote() {
  quoteState.items = [];
  resetQuotationIdentity();
  renderQuoteItems();
}

function resetQuotationIdentity() {
  quoteState.quoteNumber = '';
  quoteState.savedRecordId = null;
  const preview = document.getElementById('quote-number-preview');
  if (preview) preview.textContent = 'Assigned when quotation is created';
}

function openQuoteModal() {
  const modal = document.getElementById('quote-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  updateQuoteMetadata();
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

  try { await ensureQuoteNumber(); }
  catch (error) { alert('Could not reserve a quotation number. Please try again.'); return; }
  await quoteLogoPromise;
  const doc = buildPdfQuote();
  if (!doc) return;

  try {
    await recordQuotation();
  } catch (error) {
    alert('Could not save the quotation to the shared dashboard. Please retry.');
    console.error(error);
    return;
  }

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

let quoteLogoPromise = Promise.resolve();

function loadQuoteLogo() {
  quoteLogoPromise = new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        quoteLogoDataUrl = canvas.toDataURL('image/png');
      } catch (_) {
        quoteLogoDataUrl = null;
      }
      resolve();
    };
    image.onerror = () => { quoteLogoDataUrl = null; resolve(); };
    image.src = 'assets/logo.svg';
  });
}

function drawPesoAmount(doc, amount, rightX, y, fontSize = 8) {
  const value = Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  doc.setFontSize(fontSize);
  const valueWidth = doc.getTextWidth(value);
  const symbolX = rightX - valueWidth - 10;
  const symbolY = y;
  doc.text('P', symbolX, symbolY);
  const pWidth = doc.getTextWidth('P');
  doc.setLineWidth(0.65);
  doc.line(symbolX + 0.2, symbolY - fontSize * 0.36, symbolX + pWidth - 0.2, symbolY - fontSize * 0.36);
  doc.line(symbolX + 0.2, symbolY - fontSize * 0.08, symbolX + pWidth - 0.2, symbolY - fontSize * 0.08);
  doc.text(value, rightX - 5, y, { align: 'right' });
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
    try { doc.addImage(quoteLogoDataUrl, 'PNG', margin + 8, 32, 66, 22); } catch (_) {}
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ERP COMPUTER & OFFICE', margin + 84, 48);
  doc.text('SUPPLIES SERVICES', margin + 84, 66);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Technology  |  Office Equipment  |  Support', margin + 84, 84);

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

  y = 176;
  const third = (right - left) / 3;
  const boxes = [
    ['DELIVERY LOCATION', quoteState.deliveryLocation || 'Not specified'],
    ['PAYMENT TERMS', quoteState.paymentTerms || 'Not specified'],
    ['SHIP VIA', quoteState.shipVia || 'Not specified']
  ];
  boxes.forEach((box, index) => {
    const x = left + index * third;
    doc.setFillColor(255, 255, 255);
    doc.rect(x, y, third, 48, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...text);
    doc.text(box[0], x + 7, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const boxLines = doc.splitTextToSize(box[1], third - 14).slice(0, 2);
    doc.text(boxLines, x + 7, y + 29, { lineHeightFactor: 1.1 });
  });

  y += 66;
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
      drawPesoAmount(doc, item.price, cols[4].x + cols[4].w, y + index * rowHeight + 21, 7.5);
      doc.setFont('helvetica', 'bold');
      drawPesoAmount(doc, lineTotal, cols[5].x + cols[5].w, y + index * rowHeight + 21, 7.5);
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
  drawPesoAmount(doc, grandTotal, right, y + 22, 11);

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
  doc.setFont('helvetica', 'bold');
  doc.text(quoteState.conformedBy || currentAdmin?.full_name || '', left + 82, y + 14);
  doc.setFont('helvetica', 'normal');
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

  try { await ensureQuoteNumber(); }
  catch (error) { alert('Could not reserve a quotation number. Please try again.'); return; }
  await quoteLogoPromise;
  const doc = buildPdfQuote();
  if (!doc) return;
  try {
    await recordQuotation();
  } catch (error) {
    alert('Could not save the quotation to the shared dashboard. Please retry.');
    console.error(error);
    return;
  }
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
  if (isQuoteBuilderInitialized || quoteBuilderBound) return;
  isQuoteBuilderInitialized = true;
  quoteBuilderBound = true;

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
  bindEvent('open-dashboard-modal', 'click', openDashboardModal);
  bindEvent('close-dashboard-modal', 'click', closeDashboardModal);
  const dashboardOverlay = document.getElementById('dashboard-modal');
  if (dashboardOverlay) {
    dashboardOverlay.addEventListener('click', event => {
      if (event.target === event.currentTarget) closeDashboardModal();
    });
  }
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

  // Close dashboard modal on Escape key
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      const modal = document.getElementById('dashboard-modal');
      if (modal && !modal.classList.contains('hidden')) {
        event.preventDefault();
        closeDashboardModal();
      }
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAdminAuth);
  } else {
    initializeAdminAuth();
  }
}

function generateQuoteNumber() {
  return quoteState.quoteNumber;
}

async function ensureQuoteNumber() {
  if (quoteState.quoteNumber) return quoteState.quoteNumber;
  if (!supabaseClient || !currentAdmin) throw new Error('Authenticated admin session required.');
  const { data, error } = await supabaseClient.rpc('next_erp_quote_number');
  if (error) throw error;
  quoteState.quoteNumber = data;
  const preview = document.getElementById('quote-number-preview');
  if (preview) preview.textContent = data;
  return data;
}

async function recordInquiry(productName, quantity, uom) {
  updateQuoteMetadata();
  const { data, error } = await supabaseClient
    .from('product_inquiries')
    .insert({
      product_name: productName, quantity, uom,
      customer_name: quoteState.customerName,
      customer_contact: quoteState.customerContact,
      delivery_location: quoteState.deliveryLocation,
      created_by: currentAdmin.id
    })
    .select('*, admin_profiles(full_name)')
    .single();
  if (error) throw error;
  inquiries.unshift(data);
  inquiries = inquiries.slice(0, 200);
  renderDashboard();
}

async function recordQuotation() {
  updateQuoteMetadata();
  if (!quoteState.items.length || !currentAdmin) return;
  if (quoteState.savedRecordId) return;
  await ensureQuoteNumber();
  const total = quoteState.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const itemRows = quoteState.items.map(item => ({
    product_name: item.name,
    quantity: item.quantity,
    uom: item.uom || 'PCS',
    unit_price: item.price,
    line_total: item.price * item.quantity
  }));
  const { data: savedQuote, error: saveError } = await supabaseClient.rpc('create_erp_quotation', {
    quote_payload: {
      quote_number: generateQuoteNumber(),
      customer_name: quoteState.customerName,
      customer_contact: quoteState.customerContact,
      delivery_location: quoteState.deliveryLocation,
      payment_terms: quoteState.paymentTerms,
      ship_via: quoteState.shipVia,
      warranty: quoteState.warranty,
      total,
      item_count: quoteState.items.length,
      items: itemRows
    }
  });
  if (saveError) throw saveError;
  quoteState.savedRecordId = savedQuote.id;

  quotations.unshift(savedQuote);
  quotations = quotations.slice(0, 200);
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
  if (inquiryBody) inquiryBody.innerHTML = inquiries.length
    ? inquiries.map(record => `<tr><td>${escapeHtml(formatRecordDate(record.created_at))}</td><td>${escapeHtml(record.product_name)}</td><td>${escapeHtml(record.customer_name || 'N/A')}</td><td>${escapeHtml(record.customer_contact || 'N/A')}</td><td>${escapeHtml(record.delivery_location || 'N/A')}</td><td>${escapeHtml(record.admin_profiles?.full_name || 'Admin')}</td></tr>`).join('')
    : '<tr><td colspan="6">No product inquiries yet.</td></tr>';

  const quotationBody = document.getElementById('quotation-table-body');
  if (quotationBody) quotationBody.innerHTML = quotations.length
    ? quotations.map(record => `<tr><td>${escapeHtml(formatRecordDate(record.created_at))}</td><td>${escapeHtml(record.quote_number)}</td><td>${escapeHtml(record.customer_name || 'N/A')}</td><td>${escapeHtml(record.item_count)}</td><td>${formatCurrency(record.total || 0)}</td><td>${escapeHtml(record.conformed_by || record.admin_profiles?.full_name || 'Admin')}</td></tr>`).join('')
    : '<tr><td colspan="6">No quotations created yet.</td></tr>';

  const activityBody = document.getElementById('activity-table-body');
  if (activityBody) activityBody.innerHTML = adminActivities.length
    ? adminActivities.map(record => `<tr><td>${escapeHtml(record.admin_profiles?.full_name || 'Admin')}</td><td>${escapeHtml(record.activity)}</td><td>${escapeHtml(formatRecordDate(record.created_at))}</td></tr>`).join('')
    : '<tr><td colspan="3">No admin activity yet.</td></tr>';
}

function openDashboardModal() {
  const modal = document.getElementById('dashboard-modal');
  if (!modal) return;
  renderDashboard();
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  document.getElementById('close-dashboard-modal')?.focus();
}

function closeDashboardModal() {
  const modal = document.getElementById('dashboard-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
  document.getElementById('open-dashboard-modal')?.focus();
}