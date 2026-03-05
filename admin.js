const adminLoginCard = document.getElementById('adminLoginCard');
const adminPanel = document.getElementById('adminPanel');
const adminLoginForm = document.getElementById('adminLoginForm');
const adminFeedback = document.getElementById('adminFeedback');
const adminWelcome = document.getElementById('adminWelcome');
const refreshBtn = document.getElementById('refreshBtn');
const adminLogoutBtn = document.getElementById('adminLogoutBtn');
const tabs = document.getElementById('tabs');
const ordersContainer = document.getElementById('ordersContainer');
const leadsContainer = document.getElementById('leadsContainer');
const usersContainer = document.getElementById('usersContainer');
const lessonsContainer = document.getElementById('lessonsContainer');
const resetsContainer = document.getElementById('resetsContainer');
const lessonForm = document.getElementById('lessonForm');
const lessonFeedback = document.getElementById('lessonFeedback');

const ordersSearch = document.getElementById('ordersSearch');
const leadsSearch = document.getElementById('leadsSearch');
const usersSearch = document.getElementById('usersSearch');
const ordersExportBtn = document.getElementById('ordersExportBtn');
const leadsExportBtn = document.getElementById('leadsExportBtn');
const usersExportBtn = document.getElementById('usersExportBtn');

const ordersPrevBtn = document.getElementById('ordersPrevBtn');
const ordersNextBtn = document.getElementById('ordersNextBtn');
const ordersPageInfo = document.getElementById('ordersPageInfo');
const leadsPrevBtn = document.getElementById('leadsPrevBtn');
const leadsNextBtn = document.getElementById('leadsNextBtn');
const leadsPageInfo = document.getElementById('leadsPageInfo');
const usersPrevBtn = document.getElementById('usersPrevBtn');
const usersNextBtn = document.getElementById('usersNextBtn');
const usersPageInfo = document.getElementById('usersPageInfo');

const PAGE_SIZE = 8;
const state = {
  orders: [],
  leads: [],
  users: [],
  lessons: [],
  resets: [],
  pageOrders: 1,
  pageLeads: 1,
  pageUsers: 1
};

function setFeedback(text, isError = false) {
  adminFeedback.textContent = text;
  adminFeedback.style.color = isError ? '#a12a20' : '#1c7a6d';
}

function setLessonFeedback(text, isError = false) {
  lessonFeedback.textContent = text;
  lessonFeedback.style.color = isError ? '#a12a20' : '#1c7a6d';
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Erro na requisicao');
  return data;
}

function money(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

function formatDate(value) {
  if (!value) return '-';
  return new Date(value + 'Z').toLocaleString('pt-BR');
}

function paginate(list, page) {
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  return {
    items: list.slice(start, start + PAGE_SIZE),
    page: safePage,
    totalPages
  };
}

function toCSV(rows, headers) {
  const head = headers.join(',');
  const body = rows
    .map((row) =>
      headers
        .map((key) => {
          const value = row[key] == null ? '' : String(row[key]);
          return `"${value.replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\n');
  return `${head}\n${body}`;
}

function downloadCSV(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function filteredOrders() {
  const q = ordersSearch.value.trim().toLowerCase();
  if (!q) return state.orders;
  return state.orders.filter((o) =>
    `${o.buyer_name} ${o.buyer_email} ${o.status} ${o.payment_status}`.toLowerCase().includes(q)
  );
}

function filteredLeads() {
  const q = leadsSearch.value.trim().toLowerCase();
  if (!q) return state.leads;
  return state.leads.filter((l) => `${l.name} ${l.email} ${l.phone}`.toLowerCase().includes(q));
}

function filteredUsers() {
  const q = usersSearch.value.trim().toLowerCase();
  if (!q) return state.users;
  return state.users.filter((u) => `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(q));
}

function renderOrders() {
  const view = paginate(filteredOrders(), state.pageOrders);
  state.pageOrders = view.page;

  if (!view.items.length) {
    ordersContainer.innerHTML = '<p class="empty">Nenhum pedido encontrado.</p>';
  } else {
    ordersContainer.innerHTML = view.items
      .map((order) => {
        const items = order.items.map((item) => `<li>${item.quantity}x ${item.name} (${money(item.price * item.quantity)})</li>`).join('');
        return `
          <article class="data-card">
            <div class="row">
              <strong>Pedido #${order.id} - ${order.buyer_name}</strong>
              <select data-order-id="${order.id}" class="status-select">
                <option value="novo" ${order.status === 'novo' ? 'selected' : ''}>novo</option>
                <option value="aguardando_pagamento" ${order.status === 'aguardando_pagamento' ? 'selected' : ''}>aguardando_pagamento</option>
                <option value="em_andamento" ${order.status === 'em_andamento' ? 'selected' : ''}>em_andamento</option>
                <option value="concluido" ${order.status === 'concluido' ? 'selected' : ''}>concluido</option>
                <option value="cancelado" ${order.status === 'cancelado' ? 'selected' : ''}>cancelado</option>
              </select>
            </div>
            <p>Email comprador: ${order.buyer_email}</p>
            <p>Pagamento: ${order.payment_method} | Status pagamento: ${order.payment_status || 'pending'}</p>
            <p>Total: ${money(order.total)} | Desconto: ${money(order.discount_total || 0)} | Cupom: ${order.coupon_code || '-'}</p>
            <p>Criado em: ${formatDate(order.created_at)}</p>
            <ul class="items">${items}</ul>
          </article>
        `;
      })
      .join('');
  }

  ordersPageInfo.textContent = `Pagina ${view.page} de ${view.totalPages}`;
  ordersPrevBtn.disabled = view.page <= 1;
  ordersNextBtn.disabled = view.page >= view.totalPages;
}

function renderLeads() {
  const view = paginate(filteredLeads(), state.pageLeads);
  state.pageLeads = view.page;

  if (!view.items.length) {
    leadsContainer.innerHTML = '<p class="empty">Nenhum lead encontrado.</p>';
  } else {
    leadsContainer.innerHTML = view.items
      .map(
        (lead) => `
          <article class="data-card">
            <strong>${lead.name}</strong>
            <p>Email: ${lead.email}</p>
            <p>WhatsApp: ${lead.phone}</p>
            <p>Mensagem: ${lead.message}</p>
            <p>Criado em: ${formatDate(lead.created_at)}</p>
          </article>
        `
      )
      .join('');
  }

  leadsPageInfo.textContent = `Pagina ${view.page} de ${view.totalPages}`;
  leadsPrevBtn.disabled = view.page <= 1;
  leadsNextBtn.disabled = view.page >= view.totalPages;
}

function renderUsers() {
  const view = paginate(filteredUsers(), state.pageUsers);
  state.pageUsers = view.page;

  if (!view.items.length) {
    usersContainer.innerHTML = '<p class="empty">Nenhum usuario encontrado.</p>';
  } else {
    usersContainer.innerHTML = view.items
      .map(
        (user) => `
          <article class="data-card">
            <strong>${user.name}</strong>
            <p>Email: ${user.email}</p>
            <p>Perfil: ${user.role}</p>
            <p>Criado em: ${formatDate(user.created_at)}</p>
          </article>
        `
      )
      .join('');
  }

  usersPageInfo.textContent = `Pagina ${view.page} de ${view.totalPages}`;
  usersPrevBtn.disabled = view.page <= 1;
  usersNextBtn.disabled = view.page >= view.totalPages;
}

function renderLessons() {
  if (!state.lessons.length) {
    lessonsContainer.innerHTML = '<p class="empty">Nenhuma aula cadastrada.</p>';
    return;
  }

  lessonsContainer.innerHTML = state.lessons
    .map(
      (lesson) => `
        <article class="data-card">
          <div class="row">
            <strong>${lesson.title}</strong>
            <button type="button" class="delete-lesson" data-lesson-id="${lesson.id}">Excluir</button>
          </div>
          <p>ID: ${lesson.lesson_id}</p>
          <p>Publicada: ${lesson.is_published ? 'sim' : 'nao'}</p>
          ${lesson.video_url ? `<p><a href="${lesson.video_url}" target="_blank" rel="noopener noreferrer">Abrir video</a></p>` : '<p>Sem video</p>'}
        </article>
      `
    )
    .join('');
}

function renderResets() {
  if (!state.resets.length) {
    resetsContainer.innerHTML = '<p class="empty">Nenhuma solicitacao de reset encontrada.</p>';
    return;
  }

  resetsContainer.innerHTML = state.resets
    .map(
      (reset) => `
        <article class="data-card">
          <strong>${reset.email}</strong>
          <p>Expira em: ${formatDate(reset.expires_at)}</p>
          <p>Usado: ${reset.used ? 'sim' : 'nao'}</p>
          <p>Criado em: ${formatDate(reset.created_at)}</p>
        </article>
      `
    )
    .join('');
}

function renderAll() {
  renderOrders();
  renderLeads();
  renderUsers();
  renderLessons();
  renderResets();
}

async function loadDashboard() {
  const [orders, leads, users, lessons, resets] = await Promise.all([
    apiFetch('/api/admin/orders'),
    apiFetch('/api/admin/leads'),
    apiFetch('/api/admin/users'),
    apiFetch('/api/admin/lessons'),
    apiFetch('/api/admin/password-resets')
  ]);

  state.orders = orders.orders || [];
  state.leads = leads.leads || [];
  state.users = users.users || [];
  state.lessons = lessons.lessons || [];
  state.resets = resets.resets || [];
  renderAll();
}

async function checkAdminSession() {
  try {
    const data = await apiFetch('/api/auth/me');
    if (data.user.role !== 'admin') throw new Error('Acesso restrito ao admin');

    adminWelcome.textContent = `Administrador: ${data.user.name}`;
    adminLoginCard.classList.add('hidden');
    adminPanel.classList.remove('hidden');
    await loadDashboard();
  } catch (_error) {
    adminLoginCard.classList.remove('hidden');
    adminPanel.classList.add('hidden');
  }
}

adminLoginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPassword').value;

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    if (data.user.role !== 'admin') return setFeedback('Este usuario nao tem permissao de administrador.', true);

    setFeedback('Login realizado com sucesso.');
    await checkAdminSession();
    adminLoginForm.reset();
  } catch (error) {
    setFeedback(error.message, true);
  }
});

refreshBtn.addEventListener('click', async () => {
  try {
    await loadDashboard();
  } catch (error) {
    setFeedback(error.message, true);
  }
});

adminLogoutBtn.addEventListener('click', async () => {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch (_error) {
    // ignore
  }

  adminPanel.classList.add('hidden');
  adminLoginCard.classList.remove('hidden');
  setFeedback('Sessao encerrada.');
});

tabs.addEventListener('click', (event) => {
  const button = event.target.closest('.tab');
  if (!button) return;
  const tab = button.dataset.tab;

  tabs.querySelectorAll('.tab').forEach((entry) => entry.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach((entry) => entry.classList.remove('active'));

  button.classList.add('active');
  document.getElementById(`tab-${tab}`).classList.add('active');
});

ordersContainer.addEventListener('change', async (event) => {
  const select = event.target.closest('.status-select');
  if (!select) return;

  try {
    await apiFetch(`/api/admin/orders/${select.dataset.orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: select.value })
    });
    await loadDashboard();
  } catch (error) {
    setFeedback(error.message, true);
  }
});

lessonForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const lessonId = document.getElementById('lessonIdInput').value.trim();
  const title = document.getElementById('lessonTitleInput').value.trim();
  const videoUrlInput = document.getElementById('lessonVideoUrlInput');
  const isPublished = document.getElementById('lessonPublishedInput').checked;
  const videoFile = document.getElementById('lessonVideoFile').files[0];
  let videoUrl = videoUrlInput.value.trim();

  try {
    if (videoFile) {
      const formData = new FormData();
      formData.append('video', videoFile);
      const upload = await apiFetch('/api/admin/uploads/lesson-video', {
        method: 'POST',
        body: formData
      });
      videoUrl = upload.url;
      videoUrlInput.value = upload.url;
    }

    await apiFetch('/api/admin/lessons', {
      method: 'POST',
      body: JSON.stringify({ lessonId, title, videoUrl, isPublished })
    });

    setLessonFeedback('Aula salva com sucesso.');
    lessonForm.reset();
    document.getElementById('lessonPublishedInput').checked = true;
    await loadDashboard();
  } catch (error) {
    setLessonFeedback(error.message, true);
  }
});

lessonsContainer.addEventListener('click', async (event) => {
  const btn = event.target.closest('.delete-lesson');
  if (!btn) return;

  try {
    await apiFetch(`/api/admin/lessons/${btn.dataset.lessonId}`, { method: 'DELETE' });
    await loadDashboard();
  } catch (error) {
    setLessonFeedback(error.message, true);
  }
});

ordersSearch.addEventListener('input', () => {
  state.pageOrders = 1;
  renderOrders();
});
leadsSearch.addEventListener('input', () => {
  state.pageLeads = 1;
  renderLeads();
});
usersSearch.addEventListener('input', () => {
  state.pageUsers = 1;
  renderUsers();
});

ordersPrevBtn.addEventListener('click', () => {
  state.pageOrders -= 1;
  renderOrders();
});
ordersNextBtn.addEventListener('click', () => {
  state.pageOrders += 1;
  renderOrders();
});
leadsPrevBtn.addEventListener('click', () => {
  state.pageLeads -= 1;
  renderLeads();
});
leadsNextBtn.addEventListener('click', () => {
  state.pageLeads += 1;
  renderLeads();
});
usersPrevBtn.addEventListener('click', () => {
  state.pageUsers -= 1;
  renderUsers();
});
usersNextBtn.addEventListener('click', () => {
  state.pageUsers += 1;
  renderUsers();
});

ordersExportBtn.addEventListener('click', () => {
  const rows = filteredOrders().map((o) => ({
    id: o.id,
    buyer_name: o.buyer_name,
    buyer_email: o.buyer_email,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
    status: o.status,
    total: o.total,
    discount_total: o.discount_total,
    coupon_code: o.coupon_code || '',
    created_at: o.created_at
  }));
  downloadCSV('hoji-pedidos.csv', toCSV(rows, ['id', 'buyer_name', 'buyer_email', 'payment_method', 'payment_status', 'status', 'total', 'discount_total', 'coupon_code', 'created_at']));
});

leadsExportBtn.addEventListener('click', () => {
  const rows = filteredLeads().map((l) => ({
    id: l.id,
    name: l.name,
    email: l.email,
    phone: l.phone,
    message: l.message,
    created_at: l.created_at
  }));
  downloadCSV('hoji-leads.csv', toCSV(rows, ['id', 'name', 'email', 'phone', 'message', 'created_at']));
});

usersExportBtn.addEventListener('click', () => {
  const rows = filteredUsers().map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    created_at: u.created_at
  }));
  downloadCSV('hoji-usuarios.csv', toCSV(rows, ['id', 'name', 'email', 'role', 'created_at']));
});

checkAdminSession();