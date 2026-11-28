"use strict";

// Origem das leituras nesta demonstração: o simulador abaixo.
const defaultEquipment = [
  { id: "motor", name: "Motor 01", area: "Linha de produção", vibration: 2.2, temperature: 51 },
  { id: "compressor", name: "Compressor 02", area: "Casa de compressores", vibration: 2.5, temperature: 61 },
  { id: "pump", name: "Bomba 03", area: "Sistema hidráulico", vibration: 1.8, temperature: 44 }
];
const metrics = {
  vibration: { label: "Vibração", unit: "mm/s", watch: 4.5, high: 7.1, digits: 1 },
  temperature: { label: "Temperatura", unit: "°C", watch: 75, high: 90, digits: 0 }
};
const levels = [
  { label: "Normal", color: "normal" },
  { label: "Atenção", color: "watch" },
  { label: "Risco alto", color: "high" }
];
const scenarios = {
  normal: null,
  vibration: { asset: "motor", metric: "vibration", progression: [3.3, 5.4, 8.2, 8.7, 8.3] },
  temperature: { asset: "compressor", metric: "temperature", progression: [70, 81, 94, 96, 92] },
  "pump-vibration": { asset: "pump", metric: "vibration", progression: [3.4, 5.6, 8.4, 8.8, 8.3] }
};
const storageKey = "manutencao-industrial-demo-v1";
const sessionKey = "manutencao-industrial-session";
const demoUser = { name: "Equipe de demonstração", email: "demo@manutencao.example" };
const demoPassword = "demo1234";
const orderStages = [
  { label: "Aberta", color: "watch" },
  { label: "Em andamento", color: "watch" },
  { label: "Concluída", color: "normal" }
];
const pages = {
  dashboard: ["Painel de monitoramento", "Acompanhe a condição das máquinas e priorize as inspeções."],
  inventory: ["Equipamentos", "Cadastre máquinas para incluí-las no monitoramento simulado."],
  maintenance: ["Ordens de serviço", "Registre inspeções e acompanhe a situação de cada ordem."],
  materials: ["Materiais", "Consulte os materiais de apoio e organize os itens no carrinho."]
};
const products = [
  { id: "gloves", name: "Luvas de proteção", category: "EPI", description: "Proteção das mãos para atividades de inspeção e manutenção.", image: "assets/luvas.svg" },
  { id: "goggles", name: "Óculos de segurança", category: "EPI", description: "Proteção visual para rotinas de manutenção industrial.", image: "assets/oculos.svg" },
  { id: "wrench", name: "Chave combinada", category: "Ferramentas", description: "Ferramenta manual para ajustes e aperto de componentes.", image: "assets/chave.svg" },
  { id: "bearing", name: "Rolamento industrial", category: "Peças", description: "Componente ilustrativo para reposição e manutenção de máquinas.", image: "assets/rolamento.svg" },
  { id: "helmet", name: "Capacete de segurança", category: "EPI", description: "Equipamento de proteção individual para áreas operacionais.", image: "assets/capacete.svg" },
  { id: "motor", name: "Motor elétrico", category: "Peças", description: "Equipamento de referência para atividades de manutenção.", image: "assets/motor.svg" }
];
const featuredProducts = products.slice(0, 4);
const sampleInterval = 3000;
const chartSize = 16;
const eventLimit = 30;
const el = id => document.getElementById(id);
const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });
const html = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function sample(asset, sequence, timestamp, scenario, step) {
  const variation = [0, 1, -1, 2, -2][sequence % 5];
  const result = {
    timestamp,
    vibration: Math.round((asset.vibration + variation * .12) * 10) / 10,
    temperature: asset.temperature + variation
  };
  if (scenario?.asset === asset.id && step >= 0) {
    result[scenario.metric] = scenario.progression[Math.min(step, scenario.progression.length - 1)];
  }
  return result;
}

function initialState() {
  const now = Date.now();
  const history = Object.fromEntries(defaultEquipment.map(asset => [
    asset.id,
    Array.from({ length: 10 }, (_, index) => sample(asset, index, now - (9 - index) * sampleInterval, null, -1))
  ]));
  return {
    history, events: [], nextEvent: 1, counter: 9, mode: "normal", step: -1, asset: "motor", metric: "vibration",
    customAssets: [], nextAsset: 1, orders: [], nextOrder: 1, accounts: [], cart: {}
  };
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && defaultEquipment.every(asset => saved.history?.[asset.id]?.length)
        && Array.isArray(saved.events) && Object.keys(scenarios).includes(saved.mode)
        && Object.keys(metrics).includes(saved.metric)) {
      const restored = { ...initialState(), ...saved };
      if (!Array.isArray(restored.accounts)) restored.accounts = [];
      if (!restored.cart || typeof restored.cart !== "object" || Array.isArray(restored.cart)) restored.cart = {};
      const assets = [...defaultEquipment, ...restored.customAssets];
      if (assets.some(asset => asset.id === restored.asset) && assets.every(asset => restored.history[asset.id]?.length)) {
        return restored;
      }
    }
  } catch {
    // Browsers can block storage for local files. The current session still works.
  }
  return initialState();
}

const state = restore();
const equipment = [...defaultEquipment, ...state.customAssets];
let timer = null;
let currentUser = null;
let currentPage = "dashboard";
let linkedAlert = null;
let carouselIndex = 0;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function grade(value, metric) {
  if (value >= metric.high) return 2;
  if (value >= metric.watch) return 1;
  return 0;
}

function assess(reading) {
  const changed = Object.keys(metrics).map(key => ({ key, level: grade(reading[key], metrics[key]) }))
    .filter(item => item.level > 0).sort((a, b) => b.level - a.level);
  return { changed, level: changed[0]?.level ?? 0 };
}

function format(value, key) {
  const { unit, digits } = metrics[key];
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

function latest(asset) { return state.history[asset.id].at(-1); }

function addEvent(asset, key, before, after, level) {
  state.events.unshift({
    id: state.nextEvent++, asset: asset.id, key, before: before[key], value: after[key],
    timestamp: after.timestamp, level, reviewed: null
  });
  state.events = state.events.slice(0, eventLimit);
}

function advance() {
  const scenario = scenarios[state.mode];
  state.step++;
  state.counter++;
  const timestamp = Date.now();
  for (const asset of equipment) {
    const before = latest(asset);
    const after = sample(asset, state.counter, timestamp, scenario, state.step);
    for (const [key, metric] of Object.entries(metrics)) {
      const prior = grade(before[key], metric);
      const current = grade(after[key], metric);
      if (current !== prior) addEvent(asset, key, before, after, current);
    }
    state.history[asset.id].push(after);
    if (state.history[asset.id].length > chartSize) state.history[asset.id].shift();
  }
  if (currentPage === "dashboard") render();
  save();
}

function useScenario() {
  state.mode = el("scenario").value;
  state.step = -1;
  const target = scenarios[state.mode];
  if (target) {
    state.asset = target.asset;
    state.metric = target.metric;
    el("metric").value = target.metric;
  }
  advance();
}

function riskBadge(level) {
  return `<span class="badge ${levels[level].color}">${levels[level].label}</span>`;
}

function readingsMarkup(reading) {
  return Object.entries(metrics).map(([key, metric]) => `
    <div class="reading"><small>${metric.label}</small>
    <strong class="${levels[grade(reading[key], metric)].color}">${format(reading[key], key)}</strong></div>`).join("");
}

function recommendation(assetId, changed) {
  const inspections = {
    vibration: "inspecionar fixação e alinhamento e avaliar os rolamentos",
    temperature: "verificar a ventilação e o sistema de refrigeração"
  };
  if (assetId === "pump") {
    inspections.vibration = "verificar a fixação da bomba, o acoplamento e as condições da linha de sucção";
  }
  return changed.map(item => inspections[item.key]).join(" e ");
}

function render() {
  const assetStates = equipment.map(asset => ({ asset, reading: latest(asset), ...assess(latest(asset)) }));
  assetStates.sort((a, b) => b.level - a.level);
  el("summary").innerHTML = [2, 1, 0].map(level => `
    <div class="stat"><strong class="${levels[level].color}">${assetStates.filter(entry => entry.level === level).length}</strong>
    <span>${levels[level].label}</span></div>`).join("");
  const assetFocus = document.activeElement?.dataset.asset;
  el("assets").innerHTML = assetStates.map(({ asset, reading, level }) => `
    <li><button class="asset${state.asset === asset.id ? " is-selected" : ""}" data-asset="${asset.id}" aria-pressed="${state.asset === asset.id}" type="button">
      <span class="asset-head"><strong>${html(asset.name)}</strong>${riskBadge(level)}</span>
      <small>${html(asset.area)}</small>
      <span class="asset-readings"><span>${format(reading.vibration, "vibration")}</span><span>${format(reading.temperature, "temperature")}</span></span>
    </button></li>`).join("");
  if (assetFocus) el("assets").querySelector(`[data-asset="${assetFocus}"]`)?.focus({ preventScroll: true });

  const selected = assetStates.find(entry => entry.asset.id === state.asset);
  const { asset, reading, changed, level } = selected;
  const changeText = changed.map(({ key, level: metricLevel }) => {
    const metric = metrics[key];
    const limit = metricLevel === 2 ? metric.high : metric.watch;
    return `${metric.label} em ${format(reading[key], key)} (limite de ${levels[metricLevel].label.toLowerCase()}: ${format(limit, key)})`;
  }).join(" · ");
  el("detail").innerHTML = `
    <div class="detail-head"><div><h2 id="detail-title">${html(asset.name)}</h2><small>${html(asset.area)}</small></div>${riskBadge(level)}</div>
    <div class="readings">${readingsMarkup(reading)}</div>
    <div class="decision ${levels[level].color}">
      <h3>${level ? "Inspeção sugerida" : "Dentro dos limites"}</h3>
      <p>${level ? `${changeText}. Ação: ${recommendation(asset.id, changed)}.` : "Mantenha o acompanhamento de rotina."}</p>
    </div>`;
  el("updated").textContent = `Última leitura às ${time.format(reading.timestamp)}`;
  renderEvents();
  drawChart();
}

function renderEvents() {
  const { review: focusedReview, orderAlert: focusedOrder } = document.activeElement?.dataset ?? {};
  el("events").innerHTML = state.events.map(event => {
    const asset = equipment.find(item => item.id === event.asset);
    const label = event.level === 0 ? "Retorno ao normal" : levels[event.level].label;
    const review = event.reviewed
      ? `<small class="normal">Avaliado em ${dateTime.format(event.reviewed)}${event.reviewedBy ? ` por ${html(event.reviewedBy)}` : ""}</small>`
      : `<button type="button" data-review="${event.id}" aria-label="Marcar avaliado: ${html(asset.name)}, ${metrics[event.key].label}, ${label}">Marcar avaliado</button>`;
    const order = state.orders.find(item => item.source?.id === event.id);
    return `<article class="event">
      <div><p><strong>${html(asset.name)} · ${metrics[event.key].label}</strong> <span class="badge ${levels[event.level].color}">${label}</span></p>
      <p>${format(event.before, event.key)} → ${format(event.value, event.key)} <small>· ${dateTime.format(event.timestamp)}</small></p></div>
      ${event.level ? `<div class="event-actions">${review}<button type="button" data-order-alert="${event.id}">${order ? "Ver ordem #" + order.id : "Abrir ordem"}</button></div>` : ""}
    </article>`;
  }).join("") || '<p class="empty">Nenhum alerta registrado. Aplique um cenário e avance as leituras.</p>';
  const selector = focusedReview ? `[data-review="${focusedReview}"]` : focusedOrder ? `[data-order-alert="${focusedOrder}"]` : null;
  if (selector) el("events").querySelector(selector)?.focus({ preventScroll: true });
}

function drawChart() {
  const canvas = el("chart");
  const bounds = canvas.getBoundingClientRect();
  const width = bounds.width;
  const height = bounds.height;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const ctx = canvas.getContext("2d");
  if (!ctx || width < 100) return;
  ctx.scale(pixelRatio, pixelRatio);
  const key = state.metric;
  const metric = metrics[key];
  const samples = state.history[state.asset];
  const values = samples.map(reading => reading[key]);
  const min = key === "temperature" ? 30 : 0;
  const max = Math.max(metric.high + (key === "temperature" ? 10 : 1), ...values);
  const plot = { left: 34, right: width - 12, top: 11, bottom: height - 20 };
  const x = index => plot.left + index / Math.max(values.length - 1, 1) * (plot.right - plot.left);
  const y = value => plot.bottom - (value - min) / (max - min) * (plot.bottom - plot.top);
  ctx.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
  if (values.length > 1) {
    const shade = ctx.createLinearGradient(0, plot.top, 0, plot.bottom);
    shade.addColorStop(0, "#c4eece");
    shade.addColorStop(1, "#f2faf6");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(x(0), plot.bottom);
    values.forEach((value, index) => ctx.lineTo(x(index), y(value)));
    ctx.lineTo(x(values.length - 1), plot.bottom);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineWidth = 1;
  for (const [value, color] of [[min, "#c6d7d9"], [metric.watch, "#ba8a43"], [metric.high, "#c67570"]]) {
    ctx.setLineDash(value === min ? [] : [5, 4]);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(plot.left, y(value));
    ctx.lineTo(plot.right, y(value));
    ctx.stroke();
    ctx.fillStyle = "#4f6770";
    ctx.textBaseline = "middle";
    ctx.fillText(value.toLocaleString("pt-BR"), 3, y(value));
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = "#087567";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x(0), y(values[0]));
  values.slice(1).forEach((value, index) => ctx.lineTo(x(index + 1), y(value)));
  ctx.stroke();
  values.forEach((value, index) => {
    ctx.fillStyle = ["#087567", "#a16b20", "#ac3938"][grade(value, metric)];
    ctx.beginPath();
    ctx.arc(x(index), y(value), 3, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#4f6770";
  ctx.textBaseline = "bottom";
  ctx.fillText(time.format(samples[0].timestamp), plot.left, height);
  ctx.textAlign = "right";
  ctx.fillText(time.format(samples.at(-1).timestamp), plot.right, height);
  el("chart-caption").textContent = `${samples.length} leituras · Atenção a partir de ${format(metric.watch, key)} · Risco alto a partir de ${format(metric.high, key)}`;
  canvas.setAttribute("aria-label", `${metric.label}, da leitura mais antiga à mais recente: ${values.map(value => format(value, key)).join("; ")}`);
}

function showAuth(register) {
  el("login-form").hidden = register;
  el("register-form").hidden = !register;
  el("auth-title").textContent = register ? "Criar conta local" : "Entrar no sistema";
  el("auth-message").textContent = "";
  el("auth-title").focus();
}

function startSession(account, focus = true) {
  currentUser = account;
  try { sessionStorage.setItem(sessionKey, account.email); } catch { /* The current tab still works. */ }
  el("auth-page").hidden = true;
  el("workspace-page").hidden = false;
  el("current-user").hidden = false;
  el("current-user").textContent = account.name;
  el("logout").hidden = false;
  el("cart-button").hidden = false;
  el("skip-link").href = "#page-title";
  updateCartCount();
  showPage("dashboard", focus);
}

function endSession() {
  stopAuto();
  currentUser = null;
  try { sessionStorage.removeItem(sessionKey); } catch { /* End the in-memory session. */ }
  el("workspace-page").hidden = true;
  el("current-user").hidden = true;
  el("logout").hidden = true;
  el("cart-button").hidden = true;
  el("skip-link").href = "#auth-title";
  el("auth-page").hidden = false;
  el("login-form").reset();
  el("register-form").reset();
  el("asset-form").reset();
  el("asset-message").textContent = "";
  resetOrderForm();
  showAuth(false);
}

async function passwordHash(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bytes = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: encoder.encode(salt) }, key, 256
  );
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function submitAuth(event, register) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  const data = new FormData(form);
  const email = data.get("email").trim().toLowerCase();
  const password = data.get("password");
  const message = el("auth-message");
  if (!register && email === demoUser.email && password === demoPassword) {
    enterDemo();
    return;
  }
  const account = state.accounts.find(item => item.email === email);

  if (register && (account || email === demoUser.email)) {
    message.textContent = "Já existe uma conta com esse e-mail.";
    return;
  }
  if (!register && !account) {
    message.textContent = "E-mail ou senha incorretos.";
    return;
  }
  if (!globalThis.crypto?.subtle) {
    message.textContent = "Abra o arquivo baixado no Chrome ou Edge para usar contas cadastradas. O acesso de demonstração também está disponível.";
    return;
  }

  submit.disabled = true;
  el("show-register").disabled = true;
  el("show-login").disabled = true;
  el("demo-login").disabled = true;
  message.textContent = register ? "Criando conta…" : "Verificando senha…";
  try {
    if (register) {
      const name = data.get("name").trim();
      if (!name) {
        message.textContent = "Informe um nome para a conta.";
        return;
      }
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
      state.accounts.push({ name, email, salt, passwordHash: await passwordHash(password, salt) });
      const saved = save();
      form.reset();
      showAuth(false);
      el("login-form").elements.email.value = email;
      el("login-form").elements.password.focus();
      message.textContent = saved
        ? "Conta criada. Entre com a senha cadastrada."
        : "Conta criada para esta sessão. Entre agora com a senha cadastrada.";
    } else if (await passwordHash(password, account.salt) === account.passwordHash) {
      form.reset();
      startSession(account);
    } else {
      message.textContent = "E-mail ou senha incorretos.";
    }
  } catch {
    message.textContent = "Não foi possível validar a senha neste navegador. Use a entrada de demonstração.";
  } finally {
    submit.disabled = false;
    el("show-register").disabled = false;
    el("show-login").disabled = false;
    el("demo-login").disabled = false;
  }
}

function enterDemo() {
  el("login-form").reset();
  startSession(demoUser);
}

function showPage(page, focus = true) {
  currentPage = page;
  const [title, description] = pages[page];
  el("page-title").textContent = title;
  el("page-description").textContent = description;
  for (const button of el("nav").querySelectorAll("[data-page]")) {
    const active = button.dataset.page === page;
    el(button.dataset.page + "-page").hidden = !active;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (page === "dashboard") render();
  if (page === "inventory") renderInventory();
  if (page === "maintenance") renderOrders();
  if (page === "materials") renderMaterials();
  if (focus) el("page-title").focus();
}


function cartQuantity() {
  return Object.values(state.cart || {}).reduce((total, quantity) => total + Number(quantity || 0), 0);
}

function updateCartCount() {
  const total = cartQuantity();
  el("cart-count").textContent = total;
  el("cart-count-inline").textContent = total;
  el("cart-button").setAttribute("aria-label", `Abrir materiais; ${total} ${total === 1 ? "produto" : "produtos"} no carrinho`);
  el("cart-summary").textContent = `${total} ${total === 1 ? "produto" : "produtos"} no carrinho.`;
}

function renderProductGallery() {
  const filter = el("product-filter").value;
  const visible = products.filter(product => filter === "all" || product.category === filter);
  el("product-gallery").innerHTML = visible.map(product => `
    <li class="product-card">
      <img src="${product.image}" alt="Ilustração de ${html(product.name)}" loading="lazy">
      <div class="product-info">
        <span class="product-category">${html(product.category)}</span>
        <h3>${html(product.name)}</h3>
        <p>${html(product.description)}</p>
        <button type="button" class="primary" data-add-product="${product.id}">Adicionar ao carrinho</button>
      </div>
    </li>`).join("") || '<li class="empty">Nenhum material nesta categoria.</li>';
}

function renderCarousel() {
  const product = featuredProducts[carouselIndex];
  el("carousel-status").textContent = `${carouselIndex + 1} de ${featuredProducts.length}`;
  el("product-carousel").innerHTML = `
    <article class="carousel-card">
      <img src="${product.image}" alt="Ilustração de ${html(product.name)}">
      <div>
        <span class="product-category">${html(product.category)} · Destaque ${carouselIndex + 1}</span>
        <h3>${html(product.name)}</h3>
        <p>${html(product.description)}</p>
        <button type="button" class="primary" data-add-product="${product.id}">Adicionar ao carrinho</button>
      </div>
    </article>`;
}

function renderCart() {
  const items = products.filter(product => Number(state.cart[product.id] || 0) > 0);
  el("cart-empty").hidden = items.length > 0;
  el("cart-items").innerHTML = items.map(product => `
    <li class="cart-item">
      <div><strong>${html(product.name)}</strong><small>${html(product.category)}</small></div>
      <div class="cart-item-actions">
        <button type="button" data-remove-product="${product.id}" aria-label="Remover uma unidade de ${html(product.name)}">−</button>
        <span>${Number(state.cart[product.id])}</span>
        <button type="button" data-add-product="${product.id}" aria-label="Adicionar uma unidade de ${html(product.name)}">+</button>
      </div>
    </li>`).join("");
  el("clear-cart").disabled = items.length === 0;
  updateCartCount();
}

function renderMaterials() {
  renderProductGallery();
  renderCarousel();
  renderCart();
}

function addToCart(productId) {
  if (!products.some(product => product.id === productId)) return;
  state.cart[productId] = Number(state.cart[productId] || 0) + 1;
  save();
  renderCart();
  el("cart-message").textContent = `${products.find(product => product.id === productId).name} adicionado ao carrinho.`;
}

function removeFromCart(productId) {
  if (!state.cart[productId]) return;
  state.cart[productId]--;
  if (state.cart[productId] <= 0) delete state.cart[productId];
  save();
  renderCart();
  el("cart-message").textContent = "Quantidade atualizada.";
}

function renderInventory() {
  el("inventory-list").innerHTML = equipment.map(asset => `<article class="record">
    <h3>${html(asset.name)}</h3><small>${html(asset.area)}</small>
    <div><button type="button" data-view-asset="${asset.id}">Ver monitoramento</button></div>
  </article>`).join("");
}

function registerEquipment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const name = data.get("name").trim();
  const area = data.get("area").trim();
  const message = el("asset-message");
  if (!name || !area) {
    message.textContent = "Preencha o nome e o setor.";
    return;
  }
  if (equipment.some(asset => asset.name.toLowerCase() === name.toLowerCase() && asset.area.toLowerCase() === area.toLowerCase())) {
    message.textContent = "Esse equipamento já está cadastrado nesse setor.";
    return;
  }
  const asset = { id: "asset-" + state.nextAsset++, name, area, vibration: 2.1, temperature: 48 };
  state.customAssets.push(asset);
  equipment.push(asset);
  state.history[asset.id] = [sample(asset, state.counter, Date.now(), null, -1)];
  form.reset();
  renderInventory();
  message.textContent = save() ? "Equipamento cadastrado e incluído no painel." : "Equipamento disponível nesta sessão. O armazenamento está bloqueado.";
}

function renderOrders() {
  const select = el("order-asset");
  const selected = select.value;
  select.innerHTML = equipment.map(asset => `<option value="${asset.id}">${html(asset.name)} · ${html(asset.area)}</option>`).join("");
  select.value = linkedAlert?.asset ?? (selected || equipment[0].id);

  const filter = el("order-filter").value;
  const visible = state.orders.filter(order => filter === "all" || order.stage === Number(filter));
  el("order-list").innerHTML = visible.map(order => {
    const asset = equipment.find(item => item.id === order.asset);
    const stage = orderStages[order.stage];
    const history = order.updates.map(update => `<div><small>${orderStages[update.stage].label} · ${dateTime.format(update.timestamp)} · ${html(update.author)}</small></div>`).join("");
    const nextAction = order.stage === 0
      ? `<button type="button" data-progress-order="${order.id}" aria-label="Iniciar inspeção #${order.id}">Iniciar inspeção</button>`
      : order.stage === 1
        ? `<form class="form" data-complete-order="${order.id}">
          <label>Resultado da inspeção<textarea name="result" maxlength="500" required></textarea></label>
          <button type="submit">Concluir ordem</button>
        </form>`
        : "";
    return `<article class="record" id="order-${order.id}" tabindex="-1">
      <div class="record-head"><h3>#${order.id} · ${html(asset.name)}</h3><span class="badge ${stage.color}">${stage.label}</span></div>
      <p>${html(order.description)}</p>
      ${order.source ? `<p class="linked-alert">Alerta de ${metrics[order.source.key].label.toLowerCase()} · ${format(order.source.value, order.source.key)} · ${levels[order.source.level].label}</p>` : ""}
      ${order.result ? `<p><strong>Resultado:</strong> ${html(order.result)}</p>` : ""}
      <div class="muted">${history}</div>
      ${nextAction}
    </article>`;
  }).join("") || '<p class="empty">Nenhuma ordem para esta situação.</p>';
}

function setOrderAlert(event) {
  linkedAlert = event;
  el("order-asset").disabled = Boolean(event);
  const info = el("order-alert");
  info.hidden = !event;
  el("cancel-alert-order").hidden = !event;
  info.textContent = event ? `Alerta vinculado: ${metrics[event.key].label} em ${format(event.value, event.key)}.` : "";
}

function resetOrderForm() {
  el("order-form").reset();
  setOrderAlert(null);
  el("order-message").textContent = "";
  el("order-list-message").textContent = "";
}

function openAlertOrder(event) {
  const existing = state.orders.find(order => order.source?.id === event.id);
  resetOrderForm();
  el("order-filter").value = "all";
  if (existing) {
    showPage("maintenance");
    el("order-" + existing.id)?.focus();
    return;
  }
  setOrderAlert(event);
  showPage("maintenance");
  const description = el("order-form").elements.description;
  const action = recommendation(event.asset, [{ key: event.key }]);
  description.value = action[0].toUpperCase() + action.slice(1) + ".";
  description.focus();
}

function orderUpdate(stage) {
  return { stage, author: currentUser.name, timestamp: Date.now() };
}

function registerOrder(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const description = data.get("description").trim();
  const message = el("order-message");
  if (!description) {
    message.textContent = "Descreva o que deve ser inspecionado.";
    return;
  }
  const asset = linkedAlert?.asset ?? data.get("asset");
  const source = linkedAlert ? { id: linkedAlert.id, key: linkedAlert.key, value: linkedAlert.value, level: linkedAlert.level } : null;
  const order = { id: state.nextOrder++, asset, source, description, stage: 0, updates: [orderUpdate(0)] };
  state.orders.unshift(order);
  resetOrderForm();
  el("order-filter").value = "all";
  renderOrders();
  message.textContent = save() ? `Ordem #${order.id} registrada.` : "Ordem disponível nesta sessão. O armazenamento está bloqueado.";
}

function progressOrder(id, result = "") {
  const order = state.orders.find(item => item.id === id);
  if (!order || order.stage === 2 || (order.stage === 1 && !result)) return;
  order.stage++;
  if (result) order.result = result;
  order.updates.push(orderUpdate(order.stage));
  renderOrders();
  const saved = save();
  el("order-list-message").textContent = `Ordem #${order.id}: ${orderStages[order.stage].label}.${saved ? "" : " Registro disponível nesta sessão."}`;
  (el("order-" + id) ?? el("order-filter")).focus();
}

function stopAuto() {
  if (timer !== null) clearInterval(timer);
  timer = null;
  el("auto").textContent = "Iniciar atualização automática";
  el("auto").setAttribute("aria-pressed", "false");
  el("run-status").textContent = "Atualização manual";
  el("run-status").dataset.running = "false";
}


el("cart-button").addEventListener("click", () => {
  showPage("materials");
  el("cart-panel").scrollIntoView({ behavior: "smooth", block: "center" });
  el("cart-title").focus({ preventScroll: true });
});
el("product-filter").addEventListener("change", renderProductGallery);
el("product-gallery").addEventListener("click", event => {
  const button = event.target.closest("[data-add-product]");
  if (button) addToCart(button.dataset.addProduct);
});
el("product-carousel").addEventListener("click", event => {
  const button = event.target.closest("[data-add-product]");
  if (button) addToCart(button.dataset.addProduct);
});
el("cart-items").addEventListener("click", event => {
  const button = event.target.closest("[data-remove-product], [data-add-product]");
  if (!button) return;
  if (button.dataset.removeProduct) removeFromCart(button.dataset.removeProduct);
  else addToCart(button.dataset.addProduct);
});
el("clear-cart").addEventListener("click", () => {
  state.cart = {};
  save();
  renderCart();
  el("cart-message").textContent = "Carrinho limpo.";
});
el("carousel-prev").addEventListener("click", () => {
  carouselIndex = (carouselIndex - 1 + featuredProducts.length) % featuredProducts.length;
  renderCarousel();
});
el("carousel-next").addEventListener("click", () => {
  carouselIndex = (carouselIndex + 1) % featuredProducts.length;
  renderCarousel();
});
function updateHeaderOnScroll() {
  el("site-header").classList.toggle("is-scrolled", window.scrollY > 8);
}
window.addEventListener("scroll", updateHeaderOnScroll, { passive: true });
updateHeaderOnScroll();

el("scenario").value = state.mode === "normal" ? "vibration" : state.mode;
el("metric").value = state.metric;
el("start").addEventListener("click", useScenario);
el("advance").addEventListener("click", advance);
el("auto").addEventListener("click", () => {
  if (timer === null) {
    timer = setInterval(advance, sampleInterval);
    el("auto").textContent = "Pausar atualização automática";
    el("auto").setAttribute("aria-pressed", "true");
    el("run-status").textContent = "Nova leitura a cada 3 segundos";
    el("run-status").dataset.running = "true";
  } else {
    stopAuto();
  }
});
el("assets").addEventListener("click", event => {
  const button = event.target.closest("[data-asset]");
  if (!button) return;
  state.asset = button.dataset.asset;
  render();
  save();
});
el("metric").addEventListener("change", event => {
  state.metric = event.target.value;
  drawChart();
  save();
});
el("events").addEventListener("click", event => {
  const button = event.target.closest("[data-review], [data-order-alert]");
  if (!button) return;
  const entry = state.events.find(item => item.id === Number(button.dataset.review ?? button.dataset.orderAlert));
  if (!entry) return;
  if (button.dataset.orderAlert) {
    openAlertOrder(entry);
    return;
  }
  entry.reviewed = Date.now();
  entry.reviewedBy = currentUser.name;
  renderEvents();
  save();
});
el("show-register").addEventListener("click", () => showAuth(true));
el("show-login").addEventListener("click", () => showAuth(false));
el("login-form").addEventListener("submit", event => submitAuth(event, false));
el("register-form").addEventListener("submit", event => submitAuth(event, true));
el("demo-login").addEventListener("click", enterDemo);
el("logout").addEventListener("click", endSession);
el("nav").addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (button) showPage(button.dataset.page);
});
el("asset-form").addEventListener("submit", registerEquipment);
el("inventory-list").addEventListener("click", event => {
  const button = event.target.closest("[data-view-asset]");
  if (!button) return;
  state.asset = button.dataset.viewAsset;
  showPage("dashboard");
  save();
});
el("order-form").addEventListener("submit", registerOrder);
el("order-filter").addEventListener("change", () => {
  el("order-list-message").textContent = "";
  renderOrders();
});
el("cancel-alert-order").addEventListener("click", () => {
  resetOrderForm();
  renderOrders();
  el("order-asset").focus();
});
el("order-list").addEventListener("click", event => {
  const button = event.target.closest("[data-progress-order]");
  if (button) progressOrder(Number(button.dataset.progressOrder));
});
el("order-list").addEventListener("submit", event => {
  const form = event.target.closest("[data-complete-order]");
  if (!form) return;
  event.preventDefault();
  const result = new FormData(form).get("result").trim();
  if (!result) {
    el("order-list-message").textContent = "Informe o resultado da inspeção.";
    return;
  }
  progressOrder(Number(form.dataset.completeOrder), result);
});
window.addEventListener("resize", () => {
  if (currentUser && currentPage === "dashboard") drawChart();
});
el("auth-startup").hidden = true;
el("login-form").hidden = false;
try {
  const email = sessionStorage.getItem(sessionKey);
  const user = email === demoUser.email ? demoUser : state.accounts.find(account => account.email === email);
  if (user) startSession(user, false);
} catch { /* Start at the login screen when session storage is unavailable. */ }