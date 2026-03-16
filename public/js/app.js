const API = '';

// ─── UTILS ───────────────────────────────────────────────────────
const today = () => new Date().toISOString().split('T')[0];
function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtShort(d) {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-AU', { day: '2-digit', month: 'short' });
}
function isOverdue(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr + 'T00:00:00') < new Date(today() + 'T00:00:00');
}
function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}

// ─── STATUS HELPERS ──────────────────────────────────────────────
function stageStatus(s) {
  if (s.done) return s.actual_days && s.actual_days > s.etc_days ? 'over' : 'done';
  if (s.started_date) {
    const elapsed = daysBetween(s.started_date, today());
    if (elapsed > s.etc_days) return 'overdue';
    if (elapsed >= s.etc_days - 1) return 'at-risk';
    return 'in-progress';
  }
  return 'pending';
}
function stageColor(st) {
  return { done: '#057a55', over: '#b45309', overdue: '#c81e1e', 'at-risk': '#b45309', 'in-progress': '#1a56db', pending: '#d1d0c8' }[st] || '#d1d0c8';
}
function stageBadgeHtml(st) {
  const map = {
    done: ['badge-ok', 'Done'],
    over: ['badge-warn', 'Done (over)'],
    overdue: ['badge-danger', 'Overdue'],
    'at-risk': ['badge-warn', 'At risk'],
    'in-progress': ['badge-info', 'In progress'],
    pending: ['badge-neutral', 'Pending'],
  };
  const [cls, label] = map[st] || ['badge-neutral', st];
  return `<span class="badge ${cls}">${label}</span>`;
}
function productStatus(p) {
  if (!p.stages || !p.stages.length) return 'on-track';
  if (p.stages.every(s => s.done)) return 'complete';
  if (p.stages.some(s => stageStatus(s) === 'overdue')) return 'overdue';
  if (p.stages.some(s => stageStatus(s) === 'at-risk')) return 'at-risk';
  return 'on-track';
}
function orderStatus(o) {
  if (!o.products || !o.products.length) return 'on-track';
  if (o.products.every(p => productStatus(p) === 'complete')) return 'complete';
  if (isOverdue(o.etc_date)) return 'overdue';
  if (o.products.some(p => productStatus(p) === 'overdue')) return 'overdue';
  const daysLeft = daysBetween(today(), o.etc_date);
  if (daysLeft <= 3 || o.products.some(p => productStatus(p) === 'at-risk')) return 'at-risk';
  return 'on-track';
}
function orderProgress(o) {
  const all = (o.products || []).flatMap(p => p.stages || []);
  if (!all.length) return 0;
  return Math.round(all.filter(s => s.done).length / all.length * 100);
}
function lastContact(o) {
  if (!o.contacts || !o.contacts.length) return null;
  return o.contacts.reduce((a, b) => a.contact_date > b.contact_date ? a : b).contact_date;
}
function hasOverdueDeliverable(o) {
  return (o.contacts || []).some(c => !c.deliverable_done && c.deliverable_due && isOverdue(c.deliverable_due));
}
function statusBadgeHtml(st) {
  const map = {
    complete: ['badge-ok', '<span class="dot dot-ok"></span>Complete'],
    overdue: ['badge-danger', '<span class="dot dot-danger"></span>Overdue'],
    'at-risk': ['badge-warn', '<span class="dot dot-warn"></span>At risk'],
    'on-track': ['badge-info', '<span class="dot dot-info"></span>On track'],
  };
  const [cls, inner] = map[st] || ['badge-neutral', st];
  return `<span class="badge ${cls}">${inner}</span>`;
}

// ─── STATE ───────────────────────────────────────────────────────
let orders = [];

async function loadOrders() {
  const res = await fetch(`${API}/api/orders`);
  orders = await res.json();
  render();
}

// ─── RENDER ──────────────────────────────────────────────────────
function render() {
  const search = document.getElementById('search').value.toLowerCase();
  const filterStatus = document.getElementById('filter-status').value;

  const filtered = orders.filter(o => {
    const st = orderStatus(o);
    const matchSearch = o.id.toLowerCase().includes(search) || o.customer.toLowerCase().includes(search);
    const matchStatus = !filterStatus || st === filterStatus;
    return matchSearch && matchStatus;
  });

  renderMetrics();
  renderAlerts();
  renderTable(filtered);
}

function renderMetrics() {
  const total = orders.length;
  const overdue = orders.filter(o => orderStatus(o) === 'overdue').length;
  const atRisk = orders.filter(o => orderStatus(o) === 'at-risk').length;
  const complete = orders.filter(o => orderStatus(o) === 'complete').length;
  const overdueActions = orders.filter(o => hasOverdueDeliverable(o)).length;
  document.getElementById('metrics').innerHTML = `
    <div class="metric"><div class="metric-label">Total Orders</div><div class="metric-val">${total}</div></div>
    <div class="metric"><div class="metric-label">On Track</div><div class="metric-val ok">${total - overdue - atRisk - complete}</div></div>
    <div class="metric"><div class="metric-label">At Risk</div><div class="metric-val warn">${atRisk}</div></div>
    <div class="metric"><div class="metric-label">Overdue</div><div class="metric-val danger">${overdue}</div></div>
    <div class="metric"><div class="metric-label">Overdue Actions</div><div class="metric-val danger">${overdueActions}</div></div>
  `;
}

function renderAlerts() {
  const ov = orders.filter(o => orderStatus(o) === 'overdue');
  const od = orders.filter(o => hasOverdueDeliverable(o) && orderStatus(o) !== 'overdue');
  let html = '';
  if (ov.length) html += `<div class="alert alert-danger">⚠ ${ov.length} order${ov.length > 1 ? 's are' : ' is'} past expected completion: ${ov.map(o => `<strong>${o.id}</strong>`).join(', ')}</div>`;
  if (od.length) html += `<div class="alert alert-warn">! Overdue customer actions on: ${od.map(o => `<strong>${o.id}</strong>`).join(', ')}</div>`;
  document.getElementById('alerts').innerHTML = html;
}

function renderTable(filtered) {
  const empty = document.getElementById('empty-state');
  const tbody = document.getElementById('tbody');
  if (!filtered.length) {
    tbody.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';
  const pct = o => orderProgress(o);
  tbody.innerHTML = filtered.map(o => {
    const st = orderStatus(o);
    const p = pct(o);
    const barCls = st === 'overdue' ? 'danger' : st === 'at-risk' ? 'warn' : '';
    const lc = lastContact(o);
    const overdueDeliv = hasOverdueDeliverable(o);
    const etcHtml = isOverdue(o.etc_date) && st !== 'complete'
      ? `<span style="color:var(--danger)">${fmtShort(o.etc_date)}</span>`
      : fmtShort(o.etc_date);
    const lcHtml = lc
      ? `<span style="font-size:12px">${fmtShort(lc)}</span>`
      : `<span style="font-size:12px;color:var(--text3)">No contact</span>`;
    const exclHtml = overdueDeliv ? `<span class="exclaim" title="Overdue customer action">!</span>` : '';
    return `<tr onclick="openOrder('${o.id}')">
      <td><span style="font-family:'DM Mono',monospace;font-size:12px;font-weight:500">${o.id}</span></td>
      <td>${o.customer}</td>
      <td style="font-size:12px;color:var(--text2)">${fmtShort(o.placed_date)}</td>
      <td>${etcHtml}</td>
      <td><div style="display:flex;align-items:center;gap:6px">${lcHtml}${exclHtml}</div></td>
      <td>
        <div class="progress-row">
          <div class="bar-bg"><div class="bar-fill ${barCls}" style="width:${p}%"></div></div>
          <span class="progress-pct">${p}%</span>
        </div>
      </td>
      <td style="color:var(--text3);font-size:12px">${(o.products || []).length} item${(o.products || []).length !== 1 ? 's' : ''}</td>
      <td>${statusBadgeHtml(st)}</td>
    </tr>`;
  }).join('');
}

// ─── ORDER DETAIL MODAL ──────────────────────────────────────────
function openOrder(orderId) {
  const o = orders.find(x => x.id === orderId);
  if (!o) return;
  const st = orderStatus(o);
  const p = orderProgress(o);

  // Contacts
  const sortedContacts = [...(o.contacts || [])].sort((a, b) => b.contact_date.localeCompare(a.contact_date));
  const overdueContactCount = sortedContacts.filter(c => !c.deliverable_done && c.deliverable_due && isOverdue(c.deliverable_due)).length;

  const contactsHtml = sortedContacts.length
    ? sortedContacts.map(c => {
        const isOD = !c.deliverable_done && c.deliverable_due && isOverdue(c.deliverable_due);
        const doneBtn = c.deliverable_done
          ? `<span class="badge badge-ok" style="font-size:10px">Done</span>`
          : `<button class="btn btn-sm btn-success" onclick="markDone(${c.id},'${orderId}',event)">Mark done</button>`;
        return `<div class="contact-entry">
          <div class="contact-entry-header">
            <span class="contact-entry-date">${fmtDate(c.contact_date)}</span>
            <div style="display:flex;align-items:center;gap:6px">
              ${isOD ? '<span class="exclaim" title="Overdue action">!</span>' : ''}
              <button class="btn btn-sm" style="font-size:11px;padding:3px 8px;color:var(--danger-text)" onclick="deleteContact(${c.id},'${orderId}',event)">Delete</button>
            </div>
          </div>
          <div class="contact-entry-notes">${c.notes || '<em style="color:var(--text3)">No notes</em>'}</div>
          ${c.deliverable ? `<div class="deliverable-row">
            <div class="deliverable-text">
              <span class="label">Action required</span>
              ${c.deliverable}
            </div>
            <div class="deliverable-meta">
              ${c.deliverable_due ? `<span class="due-date${isOD ? ' overdue' : ''}">Due ${fmtShort(c.deliverable_due)}</span>` : ''}
              ${doneBtn}
            </div>
          </div>` : ''}
        </div>`;
      }).join('')
    : `<div style="text-align:center;padding:20px;color:var(--text3);font-size:13px">No contact logged yet</div>`;

  const contactSectionTitle = `📞 Customer Contact Log
    <span style="font-size:11px;color:var(--text3);font-weight:400">${sortedContacts.length} entr${sortedContacts.length === 1 ? 'y' : 'ies'}</span>
    ${overdueContactCount ? `<span class="exclaim">${overdueContactCount}</span>` : ''}`;

  // Products
  const productsHtml = (o.products || []).map((prod, pi) => {
    const pst = productStatus(prod);
    const ppct = Math.round((prod.stages || []).filter(s => s.done).length / ((prod.stages || []).length || 1) * 100);
    const currentStage = (prod.stages || []).find(s => !s.done);
    const stagesHtml = (prod.stages || []).map(s => {
      const sst = stageStatus(s);
      const color = stageColor(sst);
      const elapsed = s.started_date ? daysBetween(s.started_date, today()) : 0;
      const spct = s.done ? 100 : s.started_date ? Math.min(100, Math.round(elapsed / s.etc_days * 100)) : 0;
      const timeLabel = s.done ? `${s.actual_days || s.etc_days}d` : s.started_date ? `${elapsed}d / ${s.etc_days}d` : `${s.etc_days}d ETC`;
      const actionBtn = !s.done && !s.started_date
        ? `<button class="btn btn-sm stage-start-btn" onclick="startStage(${s.id},'${orderId}',event)">Start</button>`
        : !s.done && s.started_date
        ? `<button class="btn btn-sm stage-start-btn btn-success" onclick="completeStage(${s.id},'${orderId}',event)">Complete</button>`
        : '';
      return `<tr>
        <td>
          <div>${s.name}</div>
          <div class="stage-mini-bar"><div class="stage-mini-fill" style="width:${spct}%;background:${color}"></div></div>
        </td>
        <td>${timeLabel}</td>
        <td>${stageBadgeHtml(sst)}</td>
        <td>${actionBtn}</td>
      </tr>`;
    }).join('');
    return `<div class="product-card">
      <div class="product-card-header" onclick="toggleEl('prod-${o.id}-${pi}','prod-chev-${o.id}-${pi}')">
        <div>
          <div class="product-card-title">${prod.name} <span style="font-weight:400;color:var(--text3)">× ${prod.qty}</span></div>
          <div class="product-card-sub">${currentStage ? 'Current: ' + currentStage.name : 'All stages complete'} · ${ppct}% done</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          ${statusBadgeHtml(pst)}
          <span class="chevron" id="prod-chev-${o.id}-${pi}">▶</span>
        </div>
      </div>
      <div class="product-stages" id="prod-${o.id}-${pi}">
        <table class="stage-table">
          <thead><tr><th>Stage</th><th>Time</th><th>Status</th><th></th></tr></thead>
          <tbody>${stagesHtml}</tbody>
        </table>
      </div>
    </div>`;
  }).join('');

  document.getElementById('order-modal-content').innerHTML = `
    <div class="modal-header">
      <div>
        <div class="modal-title" style="font-family:'DM Mono',monospace;font-size:15px">${o.id}</div>
        <div class="modal-subtitle">${o.customer}</div>
      </div>
      <button class="close-btn" onclick="closeModal('order-modal')">✕</button>
    </div>

    <div class="info-grid">
      <div class="info-item"><label>Date placed</label><span>${fmtDate(o.placed_date)}</span></div>
      <div class="info-item"><label>Expected completion</label><span ${isOverdue(o.etc_date) && st !== 'complete' ? 'style="color:var(--danger)"' : ''}>${fmtDate(o.etc_date)}</span></div>
      <div class="info-item"><label>Status</label><span>${statusBadgeHtml(st)}</span></div>
    </div>

    <div class="overall-progress">
      <div class="overall-progress-label">
        <strong>Overall order progress</strong>
        <span>${p}% across all products</span>
      </div>
      <div class="bar-bg-lg"><div class="bar-fill-lg" style="width:${p}%"></div></div>
    </div>

    <div class="section-toggle" onclick="toggleSection('contact-section-${o.id}','contact-chev-${o.id}')">
      <span class="section-toggle-title">
        <span class="section-toggle-icon">📞</span>
        Customer contact log
        <span style="font-size:11px;color:var(--text3);font-weight:400">${sortedContacts.length} entr${sortedContacts.length === 1 ? 'y' : 'ies'}</span>
        ${overdueContactCount ? `<span class="exclaim">${overdueContactCount}</span>` : ''}
      </span>
      <span class="chevron" id="contact-chev-${o.id}">▶</span>
    </div>
    <div class="section-body" id="contact-section-${o.id}">
      <div id="contact-log-${o.id}">${contactsHtml}</div>
      <div id="add-contact-form-${o.id}" class="add-contact-form">
        <div class="add-contact-form .form-title" style="font-size:13px;font-weight:500;margin-bottom:12px">Log new contact</div>
        <div class="form-grid">
          <div class="form-field"><label>Date contacted</label><input type="date" id="cf-date-${o.id}" value="${today()}"/></div>
          <div class="form-field"><label>Deliverable due date</label><input type="date" id="cf-due-${o.id}"/></div>
          <div class="form-field form-full"><label>Notes</label><textarea id="cf-notes-${o.id}" placeholder="What was discussed?"></textarea></div>
          <div class="form-field form-full"><label>Action required / deliverable</label><input type="text" id="cf-deliv-${o.id}" placeholder="e.g. Send updated schedule"/></div>
        </div>
        <div class="form-actions">
          <button class="btn btn-sm" onclick="toggleAddContact('${o.id}')">Cancel</button>
          <button class="btn btn-sm btn-primary" onclick="saveContact('${o.id}')">Save</button>
        </div>
      </div>
      <div style="margin-top:8px">
        <button class="btn btn-sm" onclick="toggleAddContact('${o.id}')">+ Log new contact</button>
      </div>
    </div>

    <div class="section-toggle" style="margin-top:6px" onclick="toggleSection('products-section-${o.id}','products-chev-${o.id}')">
      <span class="section-toggle-title">
        <span class="section-toggle-icon">⚙</span>
        Products
        <span style="font-size:11px;color:var(--text3);font-weight:400">${(o.products || []).length} item${(o.products || []).length !== 1 ? 's' : ''}</span>
      </span>
      <span class="chevron" id="products-chev-${o.id}">▶</span>
    </div>
    <div class="section-body" id="products-section-${o.id}">
      ${productsHtml || '<div style="padding:16px;color:var(--text3);font-size:13px;text-align:center">No products added</div>'}
    </div>

    <div class="divider"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-sm btn-danger" onclick="deleteOrder('${o.id}')">Delete order</button>
      <button class="btn btn-sm" onclick="closeModal('order-modal')">Close</button>
    </div>
  `;

  document.getElementById('order-modal').style.display = 'flex';
}

// ─── STAGE ACTIONS ───────────────────────────────────────────────
async function startStage(stageId, orderId, e) {
  e.stopPropagation();
  await fetch(`${API}/api/stages/${stageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ started_date: today() })
  });
  await loadOrders();
  openOrder(orderId);
}

async function completeStage(stageId, orderId, e) {
  e.stopPropagation();
  const stage = orders.flatMap(o => o.products.flatMap(p => p.stages)).find(s => s.id === stageId);
  const elapsed = stage && stage.started_date ? daysBetween(stage.started_date, today()) : null;
  await fetch(`${API}/api/stages/${stageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ done: true, actual_days: elapsed })
  });
  await loadOrders();
  openOrder(orderId);
}

// ─── CONTACT ACTIONS ─────────────────────────────────────────────
function toggleAddContact(orderId) {
  const f = document.getElementById(`add-contact-form-${orderId}`);
  if (f) f.classList.toggle('open');
}

async function saveContact(orderId) {
  const dateVal = document.getElementById(`cf-date-${orderId}`).value;
  const dueVal = document.getElementById(`cf-due-${orderId}`).value;
  const notes = document.getElementById(`cf-notes-${orderId}`).value.trim();
  const deliv = document.getElementById(`cf-deliv-${orderId}`).value.trim();
  if (!notes && !deliv) { alert('Please enter notes or a deliverable.'); return; }
  await fetch(`${API}/api/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: orderId, contact_date: dateVal || today(), notes, deliverable: deliv, deliverable_due: dueVal || null })
  });
  await loadOrders();
  openOrder(orderId);
  const section = document.getElementById(`contact-section-${orderId}`);
  if (section) { section.classList.add('open'); const chev = document.getElementById(`contact-chev-${orderId}`); if(chev) chev.classList.add('open'); }
}

async function markDone(contactId, orderId, e) {
  e.stopPropagation();
  await fetch(`${API}/api/contacts/${contactId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deliverable_done: true })
  });
  await loadOrders();
  openOrder(orderId);
}

async function deleteContact(contactId, orderId, e) {
  e.stopPropagation();
  if (!confirm('Delete this contact entry?')) return;
  await fetch(`${API}/api/contacts/${contactId}`, { method: 'DELETE' });
  await loadOrders();
  openOrder(orderId);
}

// ─── ORDER ACTIONS ───────────────────────────────────────────────
async function deleteOrder(orderId) {
  if (!confirm(`Delete order ${orderId}? This cannot be undone.`)) return;
  await fetch(`${API}/api/orders/${orderId}`, { method: 'DELETE' });
  closeModal('order-modal');
  await loadOrders();
}

// ─── NEW ORDER MODAL ─────────────────────────────────────────────
let newOrderProducts = [];

function showNewOrderModal() {
  newOrderProducts = [{ name: '', qty: 1, stages: [{ name: '', etc_days: 1 }] }];
  renderNewOrderModal();
  document.getElementById('new-order-modal').style.display = 'flex';
}

function renderNewOrderModal() {
  const productsHtml = newOrderProducts.map((p, pi) => `
    <div style="border:1px solid var(--border);border-radius:var(--radius-lg);padding:12px;margin-bottom:8px;background:var(--surface2)">
      <div style="display:flex;gap:8px;margin-bottom:8px;align-items:flex-end">
        <div class="form-field" style="flex:1"><label>Product name</label><input type="text" id="np-name-${pi}" value="${p.name}" placeholder="e.g. Steel Frame A"/></div>
        <div class="form-field" style="width:80px"><label>Qty</label><input type="number" id="np-qty-${pi}" value="${p.qty}" min="1"/></div>
        ${newOrderProducts.length > 1 ? `<button class="btn btn-sm btn-danger" onclick="removeProduct(${pi})" style="margin-bottom:0">Remove</button>` : ''}
      </div>
      <div style="font-size:11px;font-weight:500;color:var(--text3);text-transform:uppercase;letter-spacing:0.4px;margin-bottom:6px">Production stages</div>
      ${p.stages.map((s, si) => `
        <div style="display:flex;gap:6px;margin-bottom:5px;align-items:center">
          <input type="text" id="ns-name-${pi}-${si}" value="${s.name}" placeholder="Stage name" style="flex:1;font-size:12px;padding:5px 8px;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);color:var(--text)"/>
          <input type="number" id="ns-etc-${pi}-${si}" value="${s.etc_days}" min="1" style="width:56px;font-size:12px;padding:5px 8px;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);color:var(--text)" title="ETC days"/>
          <span style="font-size:11px;color:var(--text3)">days</span>
          ${p.stages.length > 1 ? `<button class="btn btn-sm" style="padding:3px 6px;font-size:11px" onclick="removeStage(${pi},${si})">✕</button>` : ''}
        </div>
      `).join('')}
      <button class="btn btn-sm" style="font-size:11px;margin-top:4px" onclick="addStage(${pi})">+ Add stage</button>
    </div>
  `).join('');

  document.getElementById('new-order-content').innerHTML = `
    <div class="modal-header">
      <div class="modal-title">New Order</div>
      <button class="close-btn" onclick="closeModal('new-order-modal')">✕</button>
    </div>
    <div class="form-grid">
      <div class="form-field"><label>Order ID</label><input type="text" id="no-id" placeholder="e.g. ORD-1050"/></div>
      <div class="form-field"><label>Customer name</label><input type="text" id="no-customer" placeholder="e.g. Acme Manufacturing"/></div>
      <div class="form-field"><label>Date placed</label><input type="date" id="no-placed" value="${today()}"/></div>
      <div class="form-field"><label>Expected completion</label><input type="date" id="no-etc"/></div>
    </div>
    <div style="font-size:13px;font-weight:500;margin-bottom:10px">Products</div>
    <div id="no-products">${productsHtml}</div>
    <button class="btn btn-sm" onclick="addProduct()" style="margin-bottom:16px">+ Add product</button>
    <div class="form-actions">
      <button class="btn" onclick="closeModal('new-order-modal')">Cancel</button>
      <button class="btn btn-primary" onclick="saveNewOrder()">Create Order</button>
    </div>
  `;
}

function collectNewOrderProducts() {
  return newOrderProducts.map((p, pi) => ({
    name: document.getElementById(`np-name-${pi}`)?.value.trim() || 'Product',
    qty: parseInt(document.getElementById(`np-qty-${pi}`)?.value) || 1,
    stages: p.stages.map((s, si) => ({
      name: document.getElementById(`ns-name-${pi}-${si}`)?.value.trim() || 'Stage',
      etc_days: parseInt(document.getElementById(`ns-etc-${pi}-${si}`)?.value) || 1,
    }))
  }));
}

function addProduct() {
  newOrderProducts = collectNewOrderProducts();
  newOrderProducts.push({ name: '', qty: 1, stages: [{ name: '', etc_days: 1 }] });
  renderNewOrderModal();
}
function removeProduct(pi) {
  newOrderProducts = collectNewOrderProducts();
  newOrderProducts.splice(pi, 1);
  renderNewOrderModal();
}
function addStage(pi) {
  newOrderProducts = collectNewOrderProducts();
  newOrderProducts[pi].stages.push({ name: '', etc_days: 1 });
  renderNewOrderModal();
}
function removeStage(pi, si) {
  newOrderProducts = collectNewOrderProducts();
  newOrderProducts[pi].stages.splice(si, 1);
  renderNewOrderModal();
}

async function saveNewOrder() {
  const id = document.getElementById('no-id').value.trim();
  const customer = document.getElementById('no-customer').value.trim();
  const placed_date = document.getElementById('no-placed').value;
  const etc_date = document.getElementById('no-etc').value;
  const products = collectNewOrderProducts();
  if (!id || !customer || !etc_date) { alert('Please fill in Order ID, Customer, and Expected Completion date.'); return; }
  const res = await fetch(`${API}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, customer, placed_date, etc_date, products })
  });
  const data = await res.json();
  if (!res.ok) { alert(data.error || 'Failed to create order'); return; }
  closeModal('new-order-modal');
  await loadOrders();
}

// ─── IMPORT MODAL ────────────────────────────────────────────────
function showImportModal() {
  document.getElementById('import-content').innerHTML = `
    <div class="modal-header">
      <div class="modal-title">Import from Fishbowl</div>
      <button class="close-btn" onclick="closeModal('import-modal')">✕</button>
    </div>
    <div class="dropzone" id="dropzone" onclick="document.getElementById('file-input').click()">
      <div class="dropzone-icon">↑</div>
      <div class="dropzone-title">Drop your CSV or Excel file here</div>
      <div class="dropzone-sub">Exported from Fishbowl · .csv or .xlsx supported</div>
    </div>
    <input type="file" id="file-input" accept=".csv,.xlsx,.xls" style="display:none" onchange="handleImportFile(this.files[0])"/>
    <div id="import-result" style="font-size:13px;color:var(--text2);margin-bottom:12px"></div>
    <div style="font-size:12px;color:var(--text3);margin-bottom:16px;line-height:1.6">
      Column names are matched automatically. Common Fishbowl fields supported: Order Number, Customer Name, Order Date, Due Date, Product Name, Qty.
    </div>
    <div class="form-actions">
      <button class="btn" onclick="closeModal('import-modal')">Close</button>
    </div>
  `;

  const dz = document.getElementById('dropzone');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('dragover'); handleImportFile(e.dataTransfer.files[0]); });

  document.getElementById('import-modal').style.display = 'flex';
}

async function handleImportFile(file) {
  if (!file) return;
  const resultEl = document.getElementById('import-result');
  resultEl.textContent = 'Importing…';
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API}/api/import`, { method: 'POST', body: form });
  const data = await res.json();
  if (!res.ok) {
    resultEl.style.color = 'var(--danger)';
    resultEl.textContent = data.error || 'Import failed';
  } else {
    resultEl.style.color = 'var(--success)';
    resultEl.textContent = `✓ Imported ${data.imported} new orders from ${data.total} rows.`;
    await loadOrders();
  }
}

// ─── HELPERS ─────────────────────────────────────────────────────
function toggleSection(id, chevId) {
  const el = document.getElementById(id);
  const ch = document.getElementById(chevId);
  if (!el) return;
  const open = el.classList.toggle('open');
  if (ch) ch.classList.toggle('open', open);
}
function toggleEl(id, chevId) {
  const el = document.getElementById(id);
  const ch = document.getElementById(chevId);
  if (!el) return;
  const open = el.classList.toggle('open');
  if (ch) ch.classList.toggle('open', open);
}
function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}

// Close on overlay click
['order-modal', 'new-order-modal', 'import-modal'].forEach(id => {
  document.getElementById(id).addEventListener('click', e => {
    if (e.target.id === id) closeModal(id);
  });
});

// Event listeners
document.getElementById('search').addEventListener('input', render);
document.getElementById('filter-status').addEventListener('change', render);
document.getElementById('new-order-btn').addEventListener('click', showNewOrderModal);
document.getElementById('import-btn').addEventListener('click', showImportModal);

// Init
loadOrders();
