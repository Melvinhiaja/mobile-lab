import { store, parseFirebaseConfig } from './db.js';

const STATUS_FLOW = ['Antri', 'Cuci', 'Setrika', 'Siap', 'Selesai'];

// --- Pure Helpers ---
export function formatRupiah(amount) {
  const num = Math.round(Number(amount) || 0);
  return 'Rp' + num.toLocaleString('id-ID');
}

export function normalizePhoneWA(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('62')) return digits;
  return '62' + digits;
}

export function nextStatus(current) {
  const idx = STATUS_FLOW.indexOf(current);
  if (idx === -1 || idx >= STATUS_FLOW.length - 1) return null;
  return STATUS_FLOW[idx + 1];
}

export function generateOrderCode(date = new Date()) {
  const y = String(date.getFullYear()).slice(-2);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LD-${y}${m}${d}-${rand}`;
}

export function calcCartTotals(cart) {
  let total = 0;
  let maxHours = 0;
  for (const item of cart) {
    const qty = Math.max(0, Number(item.qty) || 0);
    total += qty * (Number(item.price) || 0);
    maxHours = Math.max(maxHours, Number(item.estHours) || 24);
  }
  return { total: Math.round(total), maxHours };
}

export function buildReceiptText(order, settings) {
  const lines = [];
  lines.push((settings.storeName || 'Kasir Laundry').toUpperCase());
  if (settings.address) lines.push(settings.address);
  if (settings.phone) lines.push(`WA: ${settings.phone}`);
  lines.push('------------------------------');
  lines.push(`Kode    : ${order.code}`);
  lines.push(`Tanggal : ${formatDateTime(order.createdAt)}`);
  lines.push(`Pelanggan: ${order.customerName}`);
  if (order.customerPhone) lines.push(`No. WA  : ${order.customerPhone}`);
  lines.push(`Estimasi: ${formatDateShort(order.estimatedDoneAt)}`);
  lines.push('------------------------------');
  for (const item of order.items || []) {
    const sub = Math.round(item.qty * item.price);
    lines.push(`${item.name}`);
    lines.push(`  ${item.qty} ${item.unit} x ${formatRupiah(item.price)} = ${formatRupiah(sub)}`);
  }
  lines.push('------------------------------');
  lines.push(`TOTAL   : ${formatRupiah(order.total)}`);
  lines.push(`BAYAR   : ${formatRupiah(order.paidAmount)} (${order.payMethod})`);
  const sisa = Math.max(0, order.total - order.paidAmount);
  lines.push(`SISA    : ${formatRupiah(sisa)} [${order.payStatus.toUpperCase()}]`);
  lines.push(`STATUS  : ${order.status}`);
  if (order.notes) lines.push(`Catatan : ${order.notes}`);
  lines.push('------------------------------');
  lines.push(settings.receiptFooter || 'Terima kasih!');
  return lines.join('\n');
}

function formatDateShort(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function isSameDay(iso, ref = new Date()) {
  const d = new Date(iso);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

function isSameMonth(iso, ref = new Date()) {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// --- App State ---
let state = {
  mode: 'local',
  projectId: '',
  orders: [],
  services: [],
  settings: {},
};
let cart = [];
let activeFilter = 'Semua';
let searchQuery = '';
let activeReceiptOrder = null;
let toastTimer = null;

// --- Toast ---
const toastEl = document.getElementById('toast');
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

// --- Navigation ---
const VALID_PAGES = new Set(['home', 'cashier', 'orders', 'menu']);
function setPage(name) {
  const target = VALID_PAGES.has(name) ? name : 'home';
  document.querySelectorAll('.page').forEach((sec) => {
    sec.classList.toggle('is-active', sec.dataset.page === target);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.nav === target;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function setSubtab(subtab) {
  document.querySelectorAll('#menu-subtabs .filter-chip').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.subtab === subtab);
  });
  document.querySelectorAll('.subpage').forEach((pane) => {
    pane.classList.toggle('is-active', pane.id === `sub-${subtab}`);
  });
}

// --- Renderers ---
function renderHeader() {
  document.getElementById('header-store-name').textContent = state.settings.storeName || 'Kasir Laundry';
  const dbBtn = document.getElementById('db-status-btn');
  const dbText = document.getElementById('db-status-text');
  const fbBadge = document.getElementById('fb-conn-badge');
  const fbDesc = document.getElementById('fb-conn-desc');
  const fbBanner = document.getElementById('firebase-banner');
  const fbDisconnect = document.getElementById('fb-disconnect-btn');
  const fbSync = document.getElementById('fb-sync-btn');

  if (state.mode === 'firebase') {
    dbBtn.classList.replace('is-local', 'is-cloud');
    dbText.textContent = 'Firestore';
    fbBadge.className = 'badge badge-success';
    fbBadge.textContent = `Terhubung: ${state.projectId}`;
    fbDesc.textContent = 'Data order, layanan, dan profil sedang tersinkron real-time dengan Firebase Firestore.';
    fbBanner.hidden = true;
    fbDisconnect.hidden = false;
    fbSync.hidden = false;
  } else {
    dbBtn.classList.replace('is-cloud', 'is-local');
    dbText.textContent = 'Lokal';
    fbBadge.className = 'badge badge-warn';
    fbBadge.textContent = 'Mode Lokal';
    fbDesc.textContent = 'Tempel konfigurasi Web App dari Firebase Console untuk mengaktifkan sinkronisasi cloud real-time antar HP.';
    fbBanner.hidden = false;
    fbDisconnect.hidden = true;
    fbSync.hidden = true;
  }
}

function getStatusBadgeClass(status) {
  if (status === 'Selesai') return 'badge-success';
  if (status === 'Siap') return 'badge-info';
  if (status === 'Antri') return 'badge-warn';
  return 'badge-info';
}

function getPayBadgeClass(payStatus) {
  if (payStatus === 'Lunas') return 'badge-success';
  if (payStatus === 'DP') return 'badge-warn';
  return 'badge-danger';
}

function buildOrderCard(order, compact = false) {
  const card = el('div', 'order-card');
  const top = el('div', 'order-top');
  const left = el('div');
  left.append(
    el('div', 'order-code', `${order.code} • ${formatDateTime(order.createdAt)}`),
    el('div', 'order-name', order.customerName)
  );
  const badges = el('div', 'badge-group');
  badges.append(
    el('span', `badge ${getStatusBadgeClass(order.status)}`, order.status),
    el('span', `badge ${getPayBadgeClass(order.payStatus)}`, order.payStatus)
  );
  top.append(left, badges);

  const itemsText = (order.items || [])
    .map((i) => `${i.name} (${i.qty} ${i.unit})`)
    .join(', ');
  const itemsEl = el('div', 'order-items-text', itemsText || '-');

  const meta = el('div', 'order-meta');
  meta.append(el('strong', 'order-total', formatRupiah(order.total)));
  const sisa = Math.max(0, order.total - (order.paidAmount || 0));
  if (sisa > 0) {
    meta.append(el('span', 'muted-text', `Sisa: ${formatRupiah(sisa)}`));
  } else {
    meta.append(el('span', 'muted-text', order.payMethod || 'Tunai'));
  }

  card.append(top, itemsEl, meta);

  const actions = el('div', 'order-actions');
  const next = nextStatus(order.status);
  if (next) {
    const nextBtn = el('button', 'btn btn-primary btn-xs', `→ ${next}`);
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', () => handleAdvanceStatus(order, next));
    actions.appendChild(nextBtn);
  }
  if (order.payStatus !== 'Lunas') {
    const paidBtn = el('button', 'btn btn-success btn-xs', 'Tandai Lunas');
    paidBtn.type = 'button';
    paidBtn.addEventListener('click', () => handleMarkPaid(order));
    actions.appendChild(paidBtn);
  }
  const receiptBtn = el('button', 'btn btn-soft btn-xs', 'Struk');
  receiptBtn.type = 'button';
  receiptBtn.addEventListener('click', () => openReceipt(order));
  actions.appendChild(receiptBtn);

  if (!compact) {
    const delBtn = el('button', 'btn btn-danger-soft btn-xs', 'Hapus');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => handleDeleteOrder(order));
    actions.appendChild(delBtn);
  }

  card.appendChild(actions);
  return card;
}

function renderHome() {
  const now = new Date();
  document.getElementById('home-today-date').textContent = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(now);

  let todayRev = 0;
  let todayCnt = 0;
  let unpaidTotal = 0;
  const counts = { Antri: 0, Proses: 0, Siap: 0, Selesai: 0 };

  for (const o of state.orders) {
    if (isSameDay(o.createdAt, now)) {
      todayRev += Number(o.total) || 0;
      todayCnt += 1;
    }
    unpaidTotal += Math.max(0, (Number(o.total) || 0) - (Number(o.paidAmount) || 0));
    if (o.status === 'Antri') counts.Antri += 1;
    else if (o.status === 'Cuci' || o.status === 'Setrika') counts.Proses += 1;
    else if (o.status === 'Siap') counts.Siap += 1;
    else if (o.status === 'Selesai') counts.Selesai += 1;
  }

  document.getElementById('home-today-revenue').textContent = formatRupiah(todayRev);
  document.getElementById('home-today-orders').textContent = String(todayCnt);
  document.getElementById('home-unpaid-total').textContent = formatRupiah(unpaidTotal);
  document.getElementById('stat-antri').textContent = String(counts.Antri);
  document.getElementById('stat-proses').textContent = String(counts.Proses);
  document.getElementById('stat-siap').textContent = String(counts.Siap);
  document.getElementById('stat-selesai').textContent = String(counts.Selesai);

  const recentBox = document.getElementById('home-recent-orders');
  recentBox.innerHTML = '';
  const recent = state.orders.slice(0, 3);
  if (recent.length === 0) {
    recentBox.appendChild(el('p', 'muted-text', 'Belum ada transaksi. Ketuk "+ Transaksi Baru" untuk mulai.'));
    return;
  }
  recent.forEach((order) => recentBox.appendChild(buildOrderCard(order, true)));
}

function renderServicePicker() {
  const picker = document.getElementById('service-picker');
  picker.innerHTML = '';
  state.services.forEach((svc) => {
    const inCart = cart.some((c) => c.id === svc.id);
    const tile = el('button', `service-tile${inCart ? ' is-selected' : ''}`);
    tile.type = 'button';
    tile.append(
      el('strong', '', svc.name),
      el('span', '', `${formatRupiah(svc.price)} / ${svc.unit}`),
      el('small', '', `Est. ${svc.estHours} jam`)
    );
    tile.addEventListener('click', () => addToCart(svc));
    picker.appendChild(tile);
  });
}

function renderCart() {
  const box = document.getElementById('cart-items');
  box.innerHTML = '';

  if (cart.length === 0) {
    box.appendChild(el('p', 'muted-text', 'Pilih minimal satu layanan di atas.'));
  } else {
    cart.forEach((item) => {
      const row = el('div', 'cart-row');
      const info = el('div', 'cart-info');
      info.append(
        el('strong', '', item.name),
        el('small', '', `${formatRupiah(item.price)} / ${item.unit}`)
      );

      const ctrl = el('div', 'qty-control');
      const minus = el('button', 'qty-btn', '−');
      minus.type = 'button';
      minus.addEventListener('click', () => changeCartQty(item.id, item.unit === 'kg' ? -0.5 : -1));

      const qtyInput = el('input', 'qty-input');
      qtyInput.type = 'number';
      qtyInput.inputMode = 'decimal';
      qtyInput.min = '0.5';
      qtyInput.step = item.unit === 'kg' ? '0.5' : '1';
      qtyInput.value = String(item.qty);
      qtyInput.addEventListener('change', () => setCartQty(item.id, Number(qtyInput.value)));

      const plus = el('button', 'qty-btn', '+');
      plus.type = 'button';
      plus.addEventListener('click', () => changeCartQty(item.id, item.unit === 'kg' ? 0.5 : 1));

      ctrl.append(minus, qtyInput, plus);
      row.append(info, ctrl);
      box.appendChild(row);
    });
  }

  const { total, maxHours } = calcCartTotals(cart);
  document.getElementById('cart-total').textContent = formatRupiah(total);
  if (cart.length > 0) {
    const est = new Date(Date.now() + maxHours * 3600 * 1000);
    document.getElementById('cart-est-done').textContent = formatDateShort(est.toISOString());
  } else {
    document.getElementById('cart-est-done').textContent = '-';
  }
}

function renderOrdersList() {
  const box = document.getElementById('orders-list');
  box.innerHTML = '';
  const q = searchQuery.trim().toLowerCase();

  const filtered = state.orders.filter((o) => {
    const matchStatus = activeFilter === 'Semua' || o.status === activeFilter;
    const matchQuery =
      !q ||
      (o.code || '').toLowerCase().includes(q) ||
      (o.customerName || '').toLowerCase().includes(q) ||
      (o.customerPhone || '').toLowerCase().includes(q);
    return matchStatus && matchQuery;
  });

  if (filtered.length === 0) {
    const empty = el('div', 'card');
    empty.appendChild(el('p', 'muted-text', 'Tidak ada order yang cocok.'));
    box.appendChild(empty);
    return;
  }

  filtered.forEach((order) => box.appendChild(buildOrderCard(order, false)));
}

function renderReport() {
  const now = new Date();
  let todayRev = 0, todayCnt = 0;
  let monthRev = 0, monthCnt = 0;
  let totalPaid = 0, unpaidTotal = 0, unpaidCnt = 0;
  const methods = { Tunai: 0, QRIS: 0, Transfer: 0 };

  for (const o of state.orders) {
    const tot = Number(o.total) || 0;
    const paid = Number(o.paidAmount) || 0;
    totalPaid += paid;
    if (tot > paid) {
      unpaidTotal += tot - paid;
      unpaidCnt += 1;
    }
    if (isSameDay(o.createdAt, now)) {
      todayRev += tot;
      todayCnt += 1;
    }
    if (isSameMonth(o.createdAt, now)) {
      monthRev += tot;
      monthCnt += 1;
      const m = o.payMethod in methods ? o.payMethod : 'Tunai';
      methods[m] += paid;
    }
  }

  document.getElementById('rep-today').textContent = formatRupiah(todayRev);
  document.getElementById('rep-today-cnt').textContent = `${todayCnt} order`;
  document.getElementById('rep-month').textContent = formatRupiah(monthRev);
  document.getElementById('rep-month-cnt').textContent = `${monthCnt} order`;
  document.getElementById('rep-paid').textContent = formatRupiah(totalPaid);
  document.getElementById('rep-unpaid').textContent = formatRupiah(unpaidTotal);
  document.getElementById('rep-unpaid-cnt').textContent = `${unpaidCnt} order`;

  const methodsEl = document.getElementById('rep-methods');
  methodsEl.innerHTML = '';
  Object.entries(methods).forEach(([label, val]) => {
    const li = el('li', 'info-item');
    li.append(el('span', '', label), el('strong', '', formatRupiah(val)));
    methodsEl.appendChild(li);
  });
}

function renderServicesManage() {
  const list = document.getElementById('services-manage-list');
  list.innerHTML = '';
  state.services.forEach((svc) => {
    const row = el('div', 'order-card');
    const top = el('div', 'order-top');
    const info = el('div');
    info.append(
      el('strong', '', svc.name),
      el('div', 'muted-text', `${formatRupiah(svc.price)} / ${svc.unit} • Est. ${svc.estHours} jam`)
    );
    const delBtn = el('button', 'btn btn-danger-soft btn-xs', 'Hapus');
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (state.services.length <= 1) {
        showToast('Minimal harus ada 1 layanan aktif.');
        return;
      }
      if (!confirm(`Hapus layanan "${svc.name}"?`)) return;
      await store.deleteService(svc.id);
      showToast('Layanan dihapus.');
    });
    top.append(info, delBtn);
    row.appendChild(top);
    list.appendChild(row);
  });
}

function renderSettingsForm() {
  document.getElementById('set-store-name').value = state.settings.storeName || '';
  document.getElementById('set-store-address').value = state.settings.address || '';
  document.getElementById('set-store-phone').value = state.settings.phone || '';
  document.getElementById('set-receipt-footer').value = state.settings.receiptFooter || '';
}

function renderAll() {
  renderHeader();
  renderHome();
  renderServicePicker();
  renderCart();
  renderOrdersList();
  renderReport();
  renderServicesManage();
  renderSettingsForm();
}

// --- Cart Actions ---
function addToCart(svc) {
  const existing = cart.find((c) => c.id === svc.id);
  if (existing) {
    existing.qty = Math.round((existing.qty + (svc.unit === 'kg' ? 1 : 1)) * 10) / 10;
  } else {
    cart.push({ ...svc, qty: 1 });
  }
  renderServicePicker();
  renderCart();
}

function setCartQty(id, qty) {
  if (!Number.isFinite(qty) || qty <= 0) {
    cart = cart.filter((c) => c.id !== id);
  } else {
    const item = cart.find((c) => c.id === id);
    if (item) item.qty = Math.round(qty * 10) / 10;
  }
  renderServicePicker();
  renderCart();
}

function changeCartQty(id, delta) {
  const item = cart.find((c) => c.id === id);
  if (!item) return;
  setCartQty(id, item.qty + delta);
}

// --- Order Actions ---
async function handleAdvanceStatus(order, next) {
  try {
    await store.updateOrder(order.id, { status: next, updatedAt: new Date().toISOString() });
    showToast(`Status ${order.code} → ${next}`);
  } catch (err) {
    showToast(`Gagal update: ${err.message}`);
  }
}

async function handleMarkPaid(order) {
  try {
    await store.updateOrder(order.id, {
      payStatus: 'Lunas',
      paidAmount: order.total,
      updatedAt: new Date().toISOString(),
    });
    showToast(`${order.code} ditandai LUNAS.`);
  } catch (err) {
    showToast(`Gagal update: ${err.message}`);
  }
}

async function handleDeleteOrder(order) {
  if (!confirm(`Hapus order ${order.code} (${order.customerName})?`)) return;
  try {
    await store.deleteOrder(order.id);
    showToast('Order dihapus.');
  } catch (err) {
    showToast(`Gagal hapus: ${err.message}`);
  }
}

// --- Receipt Modal ---
function openReceipt(order) {
  activeReceiptOrder = order;
  document.getElementById('receipt-content').textContent = buildReceiptText(order, state.settings);
  document.getElementById('receipt-modal').hidden = false;
}

function closeReceipt() {
  document.getElementById('receipt-modal').hidden = true;
  activeReceiptOrder = null;
}

// --- Wire Events ---
document.addEventListener('click', (event) => {
  const navBtn = event.target.closest('[data-nav]');
  if (navBtn) setPage(navBtn.dataset.nav);

  const openMenuBtn = event.target.closest('[data-open-menu]');
  if (openMenuBtn) {
    setPage('menu');
    setSubtab(openMenuBtn.dataset.openMenu);
  }

  const jumpStatus = event.target.closest('[data-jump-status]');
  if (jumpStatus) {
    activeFilter = jumpStatus.dataset.jumpStatus;
    document.querySelectorAll('#status-filters .filter-chip').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.filter === activeFilter);
    });
    renderOrdersList();
    setPage('orders');
  }
});

document.getElementById('db-status-btn').addEventListener('click', () => {
  setPage('menu');
  setSubtab('firebase');
});

document.getElementById('status-filters').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-filter]');
  if (!chip) return;
  activeFilter = chip.dataset.filter;
  document.querySelectorAll('#status-filters .filter-chip').forEach((c) => {
    c.classList.toggle('is-active', c === chip);
  });
  renderOrdersList();
});

document.getElementById('order-search').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderOrdersList();
});

document.getElementById('menu-subtabs').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-subtab]');
  if (chip) setSubtab(chip.dataset.subtab);
});

document.getElementById('pay-status').addEventListener('change', (e) => {
  document.getElementById('dp-amount-wrap').hidden = e.target.value !== 'DP';
});

document.getElementById('clear-cart-btn').addEventListener('click', () => {
  cart = [];
  renderServicePicker();
  renderCart();
});

document.getElementById('order-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const customerName = document.getElementById('cust-name').value.trim();
  const customerPhone = document.getElementById('cust-phone').value.trim();
  const payStatus = document.getElementById('pay-status').value;
  const payMethod = document.getElementById('pay-method').value;
  const dpInput = Number(document.getElementById('dp-amount').value) || 0;
  const notes = document.getElementById('order-notes').value.trim();

  if (!customerName) {
    showToast('Nama pelanggan wajib diisi.');
    return;
  }
  if (cart.length === 0) {
    showToast('Pilih minimal 1 layanan terlebih dahulu.');
    return;
  }

  const { total, maxHours } = calcCartTotals(cart);
  let paidAmount = 0;
  if (payStatus === 'Lunas') paidAmount = total;
  else if (payStatus === 'DP') paidAmount = Math.min(total, Math.max(0, dpInput));

  const now = new Date();
  const order = {
    id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: generateOrderCode(now),
    customerName,
    customerPhone,
    items: cart.map(({ id, name, price, unit, qty }) => ({ id, name, price, unit, qty })),
    total,
    paidAmount,
    payStatus: paidAmount >= total ? 'Lunas' : paidAmount > 0 ? 'DP' : 'Belum',
    payMethod,
    status: 'Antri',
    notes,
    createdAt: now.toISOString(),
    estimatedDoneAt: new Date(now.getTime() + maxHours * 3600 * 1000).toISOString(),
  };

  const btn = document.getElementById('submit-order-btn');
  btn.disabled = true;
  try {
    await store.saveOrder(order);
    cart = [];
    e.target.reset();
    document.getElementById('dp-amount-wrap').hidden = true;
    renderServicePicker();
    renderCart();
    openReceipt(order);
    showToast(`Order ${order.code} tersimpan.`);
  } catch (err) {
    showToast(`Gagal menyimpan order: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('service-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('svc-name').value.trim();
  const price = Number(document.getElementById('svc-price').value) || 0;
  const unit = document.getElementById('svc-unit').value;
  const estHours = Math.max(1, Number(document.getElementById('svc-hours').value) || 24);
  if (!name || price <= 0) {
    showToast('Lengkapi nama dan harga layanan.');
    return;
  }
  await store.saveService({
    id: `svc-${Date.now()}`,
    name,
    price,
    unit,
    estHours,
  });
  e.target.reset();
  document.getElementById('svc-hours').value = '48';
  showToast(`Layanan "${name}" ditambahkan.`);
});

document.getElementById('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await store.saveSettings({
    storeName: document.getElementById('set-store-name').value.trim() || 'Kasir Laundry',
    address: document.getElementById('set-store-address').value.trim(),
    phone: document.getElementById('set-store-phone').value.trim(),
    receiptFooter: document.getElementById('set-receipt-footer').value.trim(),
  });
  showToast('Profil outlet disimpan.');
});

// Firebase Config Handlers
document.getElementById('fb-connect-btn').addEventListener('click', async () => {
  const raw = document.getElementById('fb-config-input').value;
  const btn = document.getElementById('fb-connect-btn');
  btn.disabled = true;
  btn.textContent = 'Menghubungkan...';
  try {
    const cfg = parseFirebaseConfig(raw);
    await store.connectFirebase(cfg);
    showToast(`Terhubung ke Firestore: ${cfg.projectId}`);
  } catch (err) {
    showToast(err.message || 'Gagal menghubungkan Firebase.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Hubungkan Firestore';
  }
});

document.getElementById('fb-disconnect-btn').addEventListener('click', () => {
  if (!confirm('Putuskan koneksi Firebase dan kembali ke mode lokal?')) return;
  store.disconnectFirebase();
  showToast('Koneksi Firebase diputus (Mode Lokal).');
});

document.getElementById('fb-sync-btn').addEventListener('click', async () => {
  try {
    await store.syncLocalToCloud();
    showToast('Data lokal berhasil di-upload ke Firestore!');
  } catch (err) {
    showToast(`Gagal sinkron: ${err.message}`);
  }
});

// Backup / Restore
document.getElementById('export-json-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(store.exportBackup(), null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup-kasir-laundry-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File backup diunduh.');
});

document.getElementById('import-json-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    await store.importBackup(parsed);
    showToast('Backup berhasil di-import.');
  } catch (err) {
    showToast(err.message || 'Gagal membaca file backup.');
  } finally {
    e.target.value = '';
  }
});

// Receipt Modal Events
document.getElementById('close-receipt-btn').addEventListener('click', closeReceipt);
document.getElementById('receipt-modal').addEventListener('click', (e) => {
  if (e.target.id === 'receipt-modal') closeReceipt();
});
document.getElementById('print-receipt-btn').addEventListener('click', () => window.print());
document.getElementById('copy-receipt-btn').addEventListener('click', async () => {
  if (!activeReceiptOrder) return;
  const text = buildReceiptText(activeReceiptOrder, state.settings);
  try {
    await navigator.clipboard.writeText(text);
    showToast('Struk disalin ke clipboard.');
  } catch {
    showToast('Gagal menyalin teks.');
  }
});
document.getElementById('share-wa-btn').addEventListener('click', () => {
  if (!activeReceiptOrder) return;
  const text = encodeURIComponent(buildReceiptText(activeReceiptOrder, state.settings));
  const waNum = normalizePhoneWA(activeReceiptOrder.customerPhone);
  const url = waNum ? `https://wa.me/${waNum}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank', 'noopener,noreferrer');
});

// Register Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failure on unsupported/sandboxed contexts
    });
  });
}

// Init
store.init((nextState) => {
  state = nextState;
  renderAll();
});

const savedFb = store.getSavedFirebaseConfig();
if (savedFb) {
  document.getElementById('fb-config-input').value = JSON.stringify(savedFb, null, 2);
}
