const testimonials = document.querySelectorAll('.testimonial');
const testimonialDots = document.getElementById('testimonialDots');
const addToCartButtons = document.querySelectorAll('.add-cart');
const cartCount = document.getElementById('cartCount');
const openCheckout = document.getElementById('openCheckout');
const checkoutModal = document.getElementById('checkoutModal');
const closeCheckout = document.getElementById('closeCheckout');
const checkoutItems = document.getElementById('checkoutItems');
const checkoutTotal = document.getElementById('checkoutTotal');
const checkoutForm = document.getElementById('checkoutForm');
const applyCouponBtn = document.getElementById('applyCouponBtn');
const couponCodeInput = document.getElementById('couponCode');
const couponFeedback = document.getElementById('couponFeedback');
const toggleModules = document.getElementById('toggleModules');
const courseBox = document.getElementById('courseBox');
const menuBtn = document.getElementById('menuBtn');
const navLinks = document.getElementById('navLinks');
const contactForm = document.getElementById('contactForm');
const contactFeedback = document.getElementById('contactFeedback');
const portalLogin = document.getElementById('portalLogin');
const portalClassroom = document.getElementById('portalClassroom');
const loginForm = document.getElementById('loginForm');
const registerBtn = document.getElementById('registerBtn');
const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
const authFeedback = document.getElementById('authFeedback');
const logoutBtn = document.getElementById('logoutBtn');
const lessonList = document.getElementById('lessonList');
const welcomeUser = document.getElementById('welcomeUser');
const progressBarFill = document.getElementById('progressBarFill');
const progressText = document.getElementById('progressText');
const lessonVideo = document.getElementById('lessonVideo');
const lessonVideoFallback = document.getElementById('lessonVideoFallback');
const certificateBtn = document.getElementById('certificateBtn');
const faqList = document.getElementById('faqList');
const myOrdersSection = document.getElementById('myOrdersSection');
const myOrdersList = document.getElementById('myOrdersList');
const toast = document.getElementById('toast');
const year = document.getElementById('year');
const toggleMiniCart = document.getElementById('toggleMiniCart');
const miniCartPanel = document.getElementById('miniCartPanel');
const miniCartItems = document.getElementById('miniCartItems');
const miniCartTotal = document.getElementById('miniCartTotal');
const closeMiniCart = document.getElementById('closeMiniCart');
const clearMiniCart = document.getElementById('clearMiniCart');
const miniCartCheckout = document.getElementById('miniCartCheckout');
const mobileWhatsappCta = document.getElementById('mobileWhatsappCta');
const mobileProposalCta = document.getElementById('mobileProposalCta');

const cartKey = 'hojiCart';
let activeTestimonial = 0;
let testimonialTimer = null;
let currentUser = null;
let lessons = [];
let progressMap = {};
let couponState = { code: '', discount: 0, total: 0 };
let miniCartHideTimeout = null;
let lastScrollY = window.scrollY;
let scrollDirection = 'down';

window.addEventListener('scroll', () => {
  const currentY = window.scrollY;
  scrollDirection = currentY < lastScrollY ? 'up' : 'down';
  lastScrollY = currentY;
});

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}

function setText(el, text, isError = false) {
  if (!el) return;
  el.textContent = text;
  el.style.color = isError ? '#a12a20' : '#1c7a6d';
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

function trackEvent(eventName, data = {}) {
  apiFetch('/api/events', {
    method: 'POST',
    body: JSON.stringify({ event: eventName, data, path: window.location.pathname })
  }).catch(() => {
    // keep UX smooth when tracking fails
  });
}

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

function computeTotal(items) {
  return items.reduce((sum, item) => sum + item.quantity * item.price, 0);
}

function getCart() {
  const raw = localStorage.getItem(cartKey);
  return raw ? JSON.parse(raw) : [];
}

function saveCart(cart) {
  localStorage.setItem(cartKey, JSON.stringify(cart));
}

function updateCartCount() {
  const totalItems = getCart().reduce((acc, item) => acc + item.quantity, 0);
  cartCount.textContent = String(totalItems);
  renderMiniCart();
}

function addToCart(product) {
  const cart = getCart();
  const existing = cart.find((item) => item.name === product.name);

  if (existing) existing.quantity += 1;
  else cart.push({ ...product, quantity: 1 });

  saveCart(cart);
  updateCartCount();
  showToast('Produto adicionado ao carrinho');
  trackEvent('add_to_cart', { product: product.name, price: product.price });
}

function updateCartItemQuantity(name, delta) {
  const cart = getCart();
  const item = cart.find((entry) => entry.name === name);
  if (!item) return;

  item.quantity += delta;
  saveCart(cart.filter((entry) => entry.quantity > 0));
  if (!getCart().length) couponState = { code: '', discount: 0, total: 0 };
  updateCartCount();
  renderCheckout();
  trackEvent(delta > 0 ? 'increase_cart_item' : 'decrease_cart_item', { product: name });
}

function removeCartItem(name) {
  const cart = getCart();
  const nextCart = cart.filter((entry) => entry.name !== name);
  if (nextCart.length === cart.length) return;

  saveCart(nextCart);
  if (!nextCart.length) couponState = { code: '', discount: 0, total: 0 };
  updateCartCount();
  renderCheckout();
  showToast('Produto removido do carrinho');
  trackEvent('remove_from_cart', { product: name });
}

function clearCartItems() {
  const hadItems = getCart().length > 0;
  localStorage.removeItem(cartKey);
  couponState = { code: '', discount: 0, total: 0 };
  setText(couponFeedback, '');
  updateCartCount();
  renderCheckout();
  if (hadItems) trackEvent('clear_cart');
}

function renderMiniCart() {
  if (!miniCartItems || !miniCartTotal) return;
  const cart = getCart();
  miniCartItems.innerHTML = '';

  if (!cart.length) {
    miniCartItems.innerHTML = '<li><span>Carrinho vazio.</span></li>';
    miniCartTotal.textContent = 'Total: R$ 0,00';
    if (miniCartCheckout) miniCartCheckout.disabled = true;
    if (clearMiniCart) clearMiniCart.disabled = true;
    return;
  }

  let total = 0;
  cart.forEach((item) => {
    const subtotalItem = item.quantity * item.price;
    total += subtotalItem;

    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `${item.quantity}x ${item.name} - ${formatCurrency(subtotalItem)}`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remover';
    remove.addEventListener('click', () => removeCartItem(item.name));

    li.append(label, remove);
    miniCartItems.appendChild(li);
  });

  miniCartTotal.textContent = `Total: ${formatCurrency(total)}`;
  if (miniCartCheckout) miniCartCheckout.disabled = false;
  if (clearMiniCart) clearMiniCart.disabled = false;
}

function showMiniCartPanel() {
  if (!miniCartPanel) return;
  miniCartPanel.classList.remove('hidden');
  if (miniCartHideTimeout) {
    clearTimeout(miniCartHideTimeout);
    miniCartHideTimeout = null;
  }
  requestAnimationFrame(() => miniCartPanel.classList.add('visible'));
}

function hideMiniCartPanel() {
  if (!miniCartPanel || miniCartPanel.classList.contains('hidden')) return;
  miniCartPanel.classList.remove('visible');
  miniCartHideTimeout = setTimeout(() => {
    miniCartPanel.classList.add('hidden');
    miniCartHideTimeout = null;
  }, 240);
}

async function applyCoupon() {
  const items = getCart();
  const couponCode = couponCodeInput.value.trim().toUpperCase();
  if (!items.length) {
    setText(couponFeedback, 'Carrinho vazio para aplicar cupom.', true);
    return;
  }

  if (!couponCode) {
    couponState = { code: '', discount: 0, total: 0 };
    setText(couponFeedback, 'Cupom removido.');
    renderCheckout();
    return;
  }

  try {
    const data = await apiFetch('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ items, couponCode })
    });

    if (!data.valid) {
      couponState = { code: '', discount: 0, total: 0 };
      setText(couponFeedback, 'Cupom invalido.', true);
      renderCheckout();
      return;
    }

    couponState = { code: data.couponCode, discount: data.discount, total: data.total };
    setText(couponFeedback, `Cupom ${data.couponCode} aplicado: -${formatCurrency(data.discount)}`);
    renderCheckout();
  } catch (error) {
    setText(couponFeedback, error.message, true);
  }
}

function renderCheckout() {
  const cart = getCart();
  checkoutItems.innerHTML = '';

  if (!cart.length) {
    checkoutItems.innerHTML = '<li><span>Seu carrinho esta vazio.</span></li>';
    checkoutTotal.textContent = 'Total: R$ 0,00';
    return;
  }

  let subtotal = 0;
  cart.forEach((item) => {
    const subtotalItem = item.quantity * item.price;
    subtotal += subtotalItem;

    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `${item.quantity}x ${item.name}`;

    const controls = document.createElement('div');
    controls.className = 'checkout-controls';

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.textContent = '-';
    minus.addEventListener('click', () => updateCartItemQuantity(item.name, -1));

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    plus.addEventListener('click', () => updateCartItemQuantity(item.name, 1));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-item';
    remove.textContent = 'Remover';
    remove.addEventListener('click', () => removeCartItem(item.name));

    controls.append(minus, plus, remove);

    const price = document.createElement('strong');
    price.textContent = formatCurrency(subtotalItem);

    li.append(label, controls, price);
    checkoutItems.appendChild(li);
  });

  const discount = Math.min(couponState.discount || 0, subtotal);
  const total = subtotal - discount;
  checkoutTotal.textContent = `Subtotal: ${formatCurrency(subtotal)} | Desconto: ${formatCurrency(discount)} | Total: ${formatCurrency(total)}`;
}

function openModal() {
  const items = getCart();
  const total = computeTotal(items);
  trackEvent('begin_checkout', { items: items.length, total });

  if (currentUser) {
    const buyerEmail = document.getElementById('buyerEmail');
    const buyerName = document.getElementById('buyerName');
    if (!buyerEmail.value) buyerEmail.value = currentUser.email;
    if (!buyerName.value) buyerName.value = currentUser.name;
  }

  renderCheckout();
  hideMiniCartPanel();
  checkoutModal.classList.remove('hidden');
}

function closeModal() {
  checkoutModal.classList.add('hidden');
}

function toggleMiniCartPanel() {
  if (!miniCartPanel) return;
  if (miniCartPanel.classList.contains('hidden')) {
    showMiniCartPanel();
    trackEvent('view_cart', { items: getCart().length });
  } else {
    hideMiniCartPanel();
  }
}

function setupTestimonials() {
  testimonials.forEach((_, index) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = index === 0 ? 'dot active' : 'dot';
    dot.setAttribute('aria-label', `Mostrar avaliacao ${index + 1}`);
    dot.addEventListener('click', () => setActiveTestimonial(index));
    testimonialDots.appendChild(dot);
  });
}

function setActiveTestimonial(index) {
  const dots = testimonialDots.querySelectorAll('.dot');
  testimonials[activeTestimonial].classList.remove('active');
  dots[activeTestimonial].classList.remove('active');
  activeTestimonial = index;
  testimonials[activeTestimonial].classList.add('active');
  dots[activeTestimonial].classList.add('active');
}

function startTestimonialRotation() {
  clearInterval(testimonialTimer);
  testimonialTimer = setInterval(() => {
    setActiveTestimonial((activeTestimonial + 1) % testimonials.length);
  }, 3500);
}

async function loadLessons() {
  const data = await apiFetch('/api/lessons');
  lessons = data.lessons || [];
}

async function loadProgress() {
  const data = await apiFetch('/api/progress');
  progressMap = data.progress || {};
}

function updateProgressBar() {
  const checks = lessonList.querySelectorAll('input[type="checkbox"]');
  const checked = lessonList.querySelectorAll('input[type="checkbox"]:checked').length;
  const percent = checks.length ? Math.round((checked / checks.length) * 100) : 0;
  progressBarFill.style.width = `${percent}%`;
  progressText.textContent = `${percent}% concluido`;
  certificateBtn.classList.toggle('hidden', percent < 100);
}

function isLessonLocked(index) {
  if (index === 0) return false;
  const previousLesson = lessons[index - 1];
  return !progressMap[previousLesson.id];
}

function openLessonVideo(url) {
  if (!url) {
    lessonVideo.removeAttribute('src');
    lessonVideo.load();
    lessonVideoFallback.textContent = 'Esta aula ainda nao possui video cadastrado.';
    return;
  }

  lessonVideo.src = url;
  lessonVideoFallback.textContent = 'Video carregado. Use os controles para assistir.';
}

function renderLessons() {
  lessonList.innerHTML = '';

  lessons.forEach((lesson, index) => {
    const li = document.createElement('li');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(progressMap[lesson.id]);
    checkbox.disabled = isLessonLocked(index);

    checkbox.addEventListener('change', async () => {
      try {
        await apiFetch('/api/progress', {
          method: 'PUT',
          body: JSON.stringify({ lessonId: lesson.id, completed: checkbox.checked })
        });

        progressMap[lesson.id] = checkbox.checked;
        renderLessons();
      } catch (error) {
        checkbox.checked = !checkbox.checked;
        showToast(error.message);
      }
    });

    const wrap = document.createElement('div');
    const label = document.createElement('label');
    label.textContent = lesson.title;
    wrap.appendChild(label);

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn-secondary';
    playBtn.style.marginLeft = '0.5rem';
    playBtn.style.padding = '0.35rem 0.5rem';
    playBtn.textContent = 'Assistir';
    playBtn.addEventListener('click', () => openLessonVideo(lesson.video_url));
    wrap.appendChild(playBtn);

    if (checkbox.disabled) {
      const lockText = document.createElement('small');
      lockText.textContent = ' Conclua a aula anterior para liberar.';
      wrap.appendChild(lockText);
    }

    li.append(checkbox, wrap);
    lessonList.appendChild(li);
  });

  updateProgressBar();
}

async function loadMyOrders() {
  if (!currentUser) return;

  try {
    const data = await apiFetch('/api/orders/my');
    const orders = data.orders || [];

    if (!orders.length) {
      myOrdersList.innerHTML = '<p>Nenhum pedido encontrado.</p>';
      return;
    }

    myOrdersList.innerHTML = orders
      .map((order) => {
        const items = order.items.map((i) => `${i.quantity}x ${i.name}`).join(', ');
        return `<article class="order-item"><strong>Pedido #${order.id}</strong><p>Status: ${order.status} | Pagamento: ${order.payment_status}</p><p>Total: ${formatCurrency(order.total)} | Cupom: ${order.coupon_code || '-'}</p><p>Itens: ${items}</p></article>`;
      })
      .join('');
  } catch (_error) {
    myOrdersList.innerHTML = '<p>Falha ao carregar historico.</p>';
  }
}

function setPortalState(isLogged) {
  portalLogin.classList.toggle('hidden', isLogged);
  portalClassroom.classList.toggle('hidden', !isLogged);
  myOrdersSection.classList.toggle('hidden', !isLogged);
  if (isLogged && currentUser) welcomeUser.textContent = `Bem-vindo(a), ${currentUser.name}`;
}

async function refreshPortal() {
  if (!currentUser) return;
  await loadLessons();
  await loadProgress();
  renderLessons();
  await loadMyOrders();
}

async function checkSession() {
  try {
    const data = await apiFetch('/api/auth/me');
    currentUser = data.user;
    setPortalState(true);
    await refreshPortal();
  } catch (_error) {
    currentUser = null;
    setPortalState(false);
  }
}

async function downloadCertificate() {
  try {
    const data = await apiFetch('/api/certificate');
    const text = `CERTIFICADO HOJI\n\nCertificamos que ${data.name} concluiu o Mini Curso Hoji de Marketing Digital.\n\nData: ${new Date(data.date).toLocaleString('pt-BR')}\nCodigo: ${data.certificateId}`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certificado-hoji-${data.certificateId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Certificado gerado com sucesso');
  } catch (error) {
    showToast(error.message);
  }
}

function setupFaq() {
  faqList.addEventListener('click', (event) => {
    const button = event.target.closest('.faq-question');
    if (!button) return;
    const item = button.closest('.faq-item');
    const isOpen = item.classList.contains('open');
    faqList.querySelectorAll('.faq-item').forEach((entry) => entry.classList.remove('open'));
    if (!isOpen) item.classList.add('open');
  });
}

function setupRevealAnimations() {
  const revealElements = document.querySelectorAll('.section, .hero-card, .product-card, .course-portal');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      if (entry.target.dataset.animated) return;
      const animationClass = scrollDirection === 'up' ? 'rise-up' : 'reveal';
      entry.target.classList.add(animationClass);
      entry.target.dataset.animated = 'true';
    });
  }, { threshold: 0.15 });

  revealElements.forEach((element) => observer.observe(element));
}

async function handleStripeReturn() {
  const params = new URLSearchParams(window.location.search);
  const checkoutStatus = params.get('checkout');
  const sessionId = params.get('session_id');

  if (checkoutStatus === 'success' && sessionId) {
    try {
      await apiFetch('/api/payments/stripe/confirm', {
        method: 'POST',
        body: JSON.stringify({ sessionId })
      });

      localStorage.removeItem(cartKey);
      couponState = { code: '', discount: 0, total: 0 };
      updateCartCount();
      showToast('Pagamento confirmado com sucesso');
      if (currentUser) await loadMyOrders();
    } catch (error) {
      showToast(error.message);
    }

    params.delete('checkout');
    params.delete('session_id');
    const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
    window.history.replaceState({}, '', next);
  }

  if (checkoutStatus === 'cancel') {
    showToast('Pagamento cancelado');
    params.delete('checkout');
    const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
    window.history.replaceState({}, '', next);
  }
}

addToCartButtons.forEach((button) => {
  button.addEventListener('click', () => {
    addToCart({ name: button.dataset.name, price: Number(button.dataset.price) });
  });
});

applyCouponBtn.addEventListener('click', applyCoupon);
openCheckout.addEventListener('click', openModal);
closeCheckout.addEventListener('click', closeModal);
checkoutModal.addEventListener('click', (event) => {
  if (event.target === checkoutModal) closeModal();
});

checkoutForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const items = getCart();
  if (!items.length) return showToast('Adicione produtos antes de finalizar');

  const buyerName = document.getElementById('buyerName').value.trim();
  const buyerEmail = document.getElementById('buyerEmail').value.trim();
  const paymentMethod = document.getElementById('paymentMethod').value;
  trackEvent('checkout_submit', { paymentMethod, items: items.length });

  try {
    if (paymentMethod === 'Cartao') {
      const data = await apiFetch('/api/payments/stripe/checkout', {
        method: 'POST',
        body: JSON.stringify({ buyerName, buyerEmail, items, couponCode: couponState.code })
      });
      trackEvent('checkout_redirect_stripe', { orderId: data.orderId || null });
      window.location.href = data.url;
      return;
    }

    const data = await apiFetch('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ buyerName, buyerEmail, paymentMethod, items, couponCode: couponState.code })
    });

    localStorage.removeItem(cartKey);
    couponState = { code: '', discount: 0, total: 0 };
    setText(couponFeedback, '');
    updateCartCount();
    checkoutForm.reset();
    closeModal();
    showToast(`Pedido #${data.orderId} salvo com sucesso`);
    trackEvent('purchase_completed', { orderId: data.orderId, total: data.total, paymentMethod });
    if (currentUser) await loadMyOrders();
  } catch (error) {
    showToast(error.message);
  }
});

toggleModules.addEventListener('click', () => {
  courseBox.classList.toggle('open');
  toggleModules.textContent = courseBox.classList.contains('open') ? 'Ocultar modulos' : 'Ver modulos';
});

menuBtn.addEventListener('click', () => {
  const isOpen = navLinks.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', String(isOpen));
});

navLinks.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    navLinks.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
  });
});

contactForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = document.getElementById('contactName').value.trim();
  const email = document.getElementById('contactEmail').value.trim();
  const phone = document.getElementById('contactPhone').value.trim();
  const message = document.getElementById('contactMessage').value.trim();
  const website = document.getElementById('contactWebsite').value.trim();

  try {
    await apiFetch('/api/leads', {
      method: 'POST',
      body: JSON.stringify({ name, email, phone, message, website })
    });
    setText(contactFeedback, 'Contato enviado com sucesso. Nossa equipe respondera em breve.');
    contactForm.reset();
    trackEvent('lead_submit', { channel: 'contact_form' });
  } catch (error) {
    setText(contactFeedback, error.message, true);
  }
});

if (toggleMiniCart) {
  toggleMiniCart.addEventListener('click', toggleMiniCartPanel);
}

if (closeMiniCart) {
  closeMiniCart.addEventListener('click', hideMiniCartPanel);
}

if (clearMiniCart) {
  clearMiniCart.addEventListener('click', () => {
    clearCartItems();
    showToast('Carrinho limpo');
  });
}

if (miniCartCheckout) {
  miniCartCheckout.addEventListener('click', () => {
    hideMiniCartPanel();
    openModal();
  });
}

if (mobileWhatsappCta) {
  mobileWhatsappCta.addEventListener('click', () => {
    trackEvent('cta_click', { cta: 'mobile_whatsapp' });
  });
}

if (mobileProposalCta) {
  mobileProposalCta.addEventListener('click', () => {
    trackEvent('cta_click', { cta: 'mobile_orcamento' });
  });
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    currentUser = data.user;
    setPortalState(true);
    await refreshPortal();
    setText(authFeedback, 'Login realizado com sucesso.');
    loginForm.reset();
    showToast('Login realizado');
  } catch (error) {
    setText(authFeedback, error.message, true);
  }
});

registerBtn.addEventListener('click', async () => {
  const name = document.getElementById('loginName').value.trim();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!name) return setText(authFeedback, 'Informe seu nome para criar conta.', true);

  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password })
    });

    currentUser = data.user;
    setPortalState(true);
    await refreshPortal();
    setText(authFeedback, 'Conta criada e login realizado.');
    loginForm.reset();
    showToast('Conta criada com sucesso');
  } catch (error) {
    setText(authFeedback, error.message, true);
  }
});

forgotPasswordBtn.addEventListener('click', async () => {
  const email = document.getElementById('loginEmail').value.trim();
  if (!email) return setText(authFeedback, 'Informe seu e-mail para recuperar a senha.', true);

  try {
    await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
    setText(authFeedback, 'Se o e-mail existir, enviamos o link de redefinicao.');
  } catch (error) {
    setText(authFeedback, error.message, true);
  }
});

logoutBtn.addEventListener('click', async () => {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch (_error) {
    // noop
  }

  currentUser = null;
  progressMap = {};
  lessonList.innerHTML = '';
  myOrdersList.innerHTML = '';
  setPortalState(false);
  showToast('Voce saiu da area de aulas');
});

certificateBtn.addEventListener('click', downloadCertificate);

setupTestimonials();
startTestimonialRotation();
setupFaq();
setupRevealAnimations();
checkSession().then(handleStripeReturn);
updateCartCount();
renderMiniCart();
year.textContent = String(new Date().getFullYear());
