/* =========================================================
   TEMA CLARO / ESCURO
========================================================= */

function $(id) {
    return document.getElementById(id);
}

const SUPABASE_URL = "https://aatskjanzeedkktablgu.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_m_3C32-RcZuz5aaQkD5N7Q_eUvmqpOa";
const CLOUD_DATA_KEYS = [
    "journeyStartDate",
    "cigarettesPerDay",
    "packPrice",
    "cigarettesPerPack",
    "currentStreak",
    "bestStreak",
    "unlockedAchievements",
    "relapses",
    "reminderTime",
    "profileName",
    "profilePhoto",
    "profileAge",
    "profileGender",
    "profileOnboardingComplete"
];
const PROFILE_GENDERS = ["Mulher", "Homem", "Não binário", "Outro"];
let supabaseClient = null;
let authUser = null;
let loadedCloudUserId = null;
let cloudSaveTimer = null;
let heicConverterPromise = null;

let installPrompt = null;

window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    const button = $("installBtn");
    if (button) button.hidden = false;
});

window.addEventListener("appinstalled", () => {
    installPrompt = null;
    const button = $("installBtn");
    if (button) button.hidden = true;
    showToast("Respira Livre instalado no dispositivo.");
});

function installApp() {
    if (!installPrompt) {
        showToast("No celular, use o menu do navegador e escolha 'Adicionar à tela inicial'.");
        return;
    }

    installPrompt.prompt();
    installPrompt.userChoice.finally(() => {
        installPrompt = null;
        const button = $("installBtn");
        if (button) button.hidden = true;
    });
}

function setCookie(name, value, days = 365) {
    const date = new Date();
    date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
    const expires = "expires=" + date.toUTCString();
    document.cookie = `${name}=${encodeURIComponent(value)}; ${expires}; path=/; SameSite=Lax`;
}

function getCookie(name) {
    const nameEQ = `${name}=`;
    const cookies = document.cookie.split(';');

    for (let cookie of cookies) {
        cookie = cookie.trim();
        if (cookie.indexOf(nameEQ) === 0) {
            return decodeURIComponent(cookie.substring(nameEQ.length));
        }
    }

    return "";
}

function aplicarTema() {
    const consentimento = getCookie("respira_cookie_consent");
    const temaCookie = getCookie("respira_tema");
    const temaStorage = localStorage.getItem("tema");
    const tema = (consentimento === "accepted" && temaCookie) ? temaCookie : (temaStorage || "light");
    const dark = tema === "dark";

    document.body.classList.toggle("dark", dark);

    const botao = $("themeBtn");

    if (botao) {
        botao.textContent = dark ? "Modo claro" : "Modo escuro";
    }

    const settingsThemeLabel = $("settingsThemeLabel");
    const settingsThemeDescription = $("settingsThemeDescription");
    if (settingsThemeLabel) settingsThemeLabel.textContent = dark ? "Usar modo claro" : "Usar modo escuro";
    if (settingsThemeDescription) settingsThemeDescription.textContent = dark ? "Alternar aparência" : "Alternar aparência";

    if (consentimento === "accepted" && temaCookie !== tema) {
        setCookie("respira_tema", tema, 365);
    }
}

function setConsentDecision(decision) {
    setCookie("respira_cookie_consent", decision, 365);
    const banner = $("cookieBanner");
    if (banner) {
        banner.classList.add("hidden");
    }

    if (decision === "accepted") {
        const tema = localStorage.getItem("tema") || "light";
        const nome = localStorage.getItem("profileName") || "Sua jornada";
        setCookie("respira_tema", tema, 365);
        setCookie("respira_nome", nome, 365);
    }
}

function mostrarBannerCookies() {
    const consentimento = getCookie("respira_cookie_consent");
    const banner = $("cookieBanner");
    if (banner && !consentimento) {
        banner.classList.remove("hidden");
    }
}

function showNotification(title, body) {
    if (!("Notification" in window)) {
        return;
    }

    if (Notification.permission === "granted") {
        new Notification(title, {
            body,
            icon: "https://images.unsplash.com/photo-1517849845537-4d257902454a?auto=format&fit=crop&w=120&q=80"
        });
    }
}

function requestNotificationPermission() {
    if (!("Notification" in window)) {
        return false;
    }

    if (Notification.permission === "granted") {
        return true;
    }

    if (Notification.permission === "denied") {
        return false;
    }

    return Notification.requestPermission().then((permission) => permission === "granted");
}

function openPanicLink(url) {
    window.open(url, "_blank", "noopener,noreferrer");
}

function showToast(message) {
    const toast = $("toast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
}

function updateGoogleAuthMenu() {
    const label = $("googleAuthLabel");
    const status = $("googleAuthStatus");

    if (label) label.textContent = authUser ? "Sair da conta" : "Entrar com Google";
    if (status) {
        status.textContent = authUser
            ? authUser.email || "Conta conectada e sincronizada"
            : "Salvar e sincronizar sua jornada";
    }
}

function setAuthGateMessage(message) {
    const status = $("authGateStatus");
    if (status) status.textContent = message;
}

function updateProtectedAppState() {
    const app = $("protectedApp");
    if (!app) return;

    const blocked = !$("authGate")?.classList.contains("hidden")
        || !$("profileOnboarding")?.classList.contains("hidden");
    app.inert = blocked;
    app.setAttribute("aria-hidden", String(blocked));
}

function hideAuthGate() {
    $("authGate")?.classList.add("hidden");
    document.body.classList.remove("auth-gated");
    updateProtectedAppState();
}

function showAuthGate() {
    $("authGate")?.classList.remove("hidden");
    document.body.classList.add("auth-gated");
    updateProtectedAppState();
}

function continueAsGuest() {
    hideAuthGate();
    localStorage.setItem("respiraGuestMode", "true");
    showToast("Você pode usar o app agora. O login continua opcional.");
}

function showProfileOnboarding() {
    hideAuthGate();

    if ($("onboardingNickname")) {
        $("onboardingNickname").value = localStorage.getItem("profileName")
            || authUser?.user_metadata?.full_name
            || authUser?.user_metadata?.name
            || "";
    }
    if ($("onboardingAge")) $("onboardingAge").value = localStorage.getItem("profileAge") || "";
    if ($("onboardingGender")) $("onboardingGender").value = localStorage.getItem("profileGender") || "";

    $("profileOnboarding")?.classList.remove("hidden");
    document.body.classList.add("auth-gated");
    updateProtectedAppState();
}

function finishProfileOnboarding(skip = false) {
    if (!skip) {
        const name = $("onboardingNickname")?.value?.trim() || "";
        const ageValue = $("onboardingAge")?.value?.trim() || "";
        const gender = $("onboardingGender")?.value || "";
        const age = Number(ageValue);

        if (ageValue && (!Number.isInteger(age) || age < 1 || age > 120)) {
            const status = $("onboardingStatus");
            if (status) status.textContent = "Informe uma idade entre 1 e 120 anos ou deixe o campo vazio.";
            return;
        }
        if (gender && !PROFILE_GENDERS.includes(gender)) {
            const status = $("onboardingStatus");
            if (status) status.textContent = "Selecione uma opção válida de gênero.";
            return;
        }

        if (name) localStorage.setItem("profileName", name);
        else localStorage.removeItem("profileName");
        if (ageValue) localStorage.setItem("profileAge", String(age));
        else localStorage.removeItem("profileAge");
        if (gender) localStorage.setItem("profileGender", gender);
        else localStorage.removeItem("profileGender");
    }

    localStorage.setItem("profileOnboardingComplete", "true");
    const savedName = localStorage.getItem("profileName")
        || authUser?.user_metadata?.full_name
        || authUser?.user_metadata?.name
        || "Sua jornada";
    if (getCookie("respira_cookie_consent") === "accepted") {
        setCookie("respira_nome", savedName, 365);
    }

    $("profileOnboarding")?.classList.add("hidden");
    document.body.classList.remove("auth-gated");
    updateProtectedAppState();
    renderProfile();
    scheduleCloudSave();
    showToast(skip ? "Tudo certo. Você pode completar seu perfil depois." : "Perfil salvo.");
}

function refreshJourneyAfterCloudSync() {
    const savedStart = localStorage.getItem("journeyStartDate");
    renderProfile();
    renderRelapseHistory();
    renderCalendar(new Date());

    if (savedStart) {
        $("setupCard")?.classList.add("hidden");
        $("activeCard")?.classList.remove("hidden");
        updateJourney();
        clearInterval(window.journeyTimer);
        window.journeyTimer = setInterval(updateJourney, 1000);
    } else {
        clearInterval(window.journeyTimer);
        window.journeyTimer = null;
        $("setupCard")?.classList.remove("hidden");
        $("activeCard")?.classList.add("hidden");
        if ($("contadorTempo")) $("contadorTempo").textContent = "00d 00h 00m 00s";
        if ($("dias")) $("dias").textContent = "0";
        if ($("cigarros")) $("cigarros").textContent = "0";
        if ($("dinheiro")) $("dinheiro").textContent = "R$ 0,00";
        if ($("currentStreak")) $("currentStreak").textContent = "0";
        if ($("bestStreak")) $("bestStreak").textContent = localStorage.getItem("bestStreak") || "0";
        if ($("goalText")) $("goalText").textContent = "0 / 1 dia";
        if ($("progressBar")) $("progressBar").style.width = "0%";
        if ($("proximaConquista")) $("proximaConquista").textContent = "Primeiro passo";
        renderAchievements(Number(localStorage.getItem("bestStreak") || 0));
        renderLevel(Number(localStorage.getItem("bestStreak") || 0));
        renderProgressChart();
    }
}

function scheduleCloudSave() {
    if (!authUser || !supabaseClient || loadedCloudUserId !== authUser.id) return;

    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(async () => {
        const data = {};
        CLOUD_DATA_KEYS.forEach((key) => {
            const value = localStorage.getItem(key);
            if (value !== null) data[key] = value;
        });

        try {
            const { error } = await supabaseClient
                .from("user_journeys")
                .upsert(
                    { user_id: authUser.id, data, updated_at: new Date().toISOString() },
                    { onConflict: "user_id" }
                );
            if (error) throw error;
            updateGoogleAuthMenu();
        } catch (error) {
            const status = $("googleAuthStatus");
            if (status) status.textContent = "Falha ao sincronizar";
            showToast(`Não foi possível salvar na nuvem: ${error.message || error}`);
        }
    }, 700);
}

async function loadCloudJourney(user) {
    if (!supabaseClient || !user) return false;
    if (loadedCloudUserId === user.id) return true;

    let record;
    try {
        const result = await supabaseClient
            .from("user_journeys")
            .select("data")
            .eq("user_id", user.id)
            .maybeSingle();
        if (result.error) throw result.error;
        record = result.data;
    } catch (error) {
        showToast(`Não foi possível carregar sua jornada: ${error.message || error}`);
        return false;
    }

    if (record && record.data && typeof record.data === "object" && !Array.isArray(record.data)) {
        CLOUD_DATA_KEYS.forEach((key) => localStorage.removeItem(key));
        Object.entries(record.data).forEach(([key, value]) => {
            if (CLOUD_DATA_KEYS.includes(key) && typeof value === "string") {
                localStorage.setItem(key, value);
            }
        });
    }

    const googleName = user.user_metadata?.full_name || user.user_metadata?.name;
    const savedName = localStorage.getItem("profileName");
    const filledGoogleName = Boolean(googleName && (!savedName || savedName === "Sua jornada"));
    if (filledGoogleName) localStorage.setItem("profileName", googleName);

    loadedCloudUserId = user.id;
    refreshJourneyAfterCloudSync();

    if (!record || filledGoogleName) {
        scheduleCloudSave();
    } else {
        showToast("Sua jornada foi carregada da nuvem.");
    }
    return true;
}

function clearSignedOutJourney() {
    clearTimeout(cloudSaveTimer);
    CLOUD_DATA_KEYS.forEach((key) => localStorage.removeItem(key));
    localStorage.removeItem("profilePhoto");
    localStorage.removeItem("lastReminder");
    $("profileOnboarding")?.classList.add("hidden");
    document.cookie = "respira_nome=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax";
    loadedCloudUserId = null;
    refreshJourneyAfterCloudSync();
}

function initializeSupabaseAuth() {
    if (!window.supabase?.createClient) {
        const status = $("googleAuthStatus");
        if (status) status.textContent = "Não foi possível carregar o serviço de login";
        setAuthGateMessage("Não foi possível carregar o login. Verifique sua conexão e atualize a página.");
        return;
    }

    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
    supabaseClient.auth.onAuthStateChange((event, session) => {
        window.setTimeout(async () => {
            authUser = session?.user || null;
            updateGoogleAuthMenu();
            renderProfile();

            if (authUser) {
                localStorage.removeItem("respiraGuestMode");
                setAuthGateMessage("Carregando sua jornada...");
                await loadCloudJourney(authUser);
                if (session?.user?.id === authUser?.id) {
                    if (localStorage.getItem("profileOnboardingComplete") === "true") {
                        hideAuthGate();
                    } else {
                        showProfileOnboarding();
                    }
                }
            } else if (event === "SIGNED_OUT") {
                clearSignedOutJourney();
                setAuthGateMessage("");
                showAuthGate();
                showToast("Você saiu da conta. Seus dados continuam salvos na nuvem.");
            } else if (event === "INITIAL_SESSION") {
                setAuthGateMessage("");
                if (localStorage.getItem("respiraGuestMode") === "true") {
                    hideAuthGate();
                } else {
                    showAuthGate();
                }
            }
        }, 0);
    });
}

async function handleGoogleAuthClick() {
    if (!supabaseClient) {
        const message = "O serviço de login não está disponível. Verifique sua conexão.";
        setAuthGateMessage(message);
        showToast(message);
        return;
    }

    try {
        if (authUser) {
            const { error } = await supabaseClient.auth.signOut();
            if (error) showToast(`Não foi possível sair da conta: ${error.message}`);
            return;
        }

        if (window.location.protocol !== "http:" && window.location.protocol !== "https:") {
            const message = "Abra o app por um endereço http://localhost ou https:// para entrar com Google.";
            setAuthGateMessage(message);
            showToast(message);
            return;
        }

        setAuthGateMessage("Conectando com o Google...");
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo }
        });

        if (error) {
            setAuthGateMessage(`Não foi possível entrar com Google: ${error.message}`);
            showToast(`Não foi possível entrar com Google: ${error.message}`);
        }
    } catch (error) {
        const message = `Erro no acesso com Google: ${error.message || error}`;
        setAuthGateMessage(message);
        showToast(message);
    }
}

function startBreathingExercise() {
    const box = $("breathingBox");
    const circle = $("breathCircle");
    const timer = $("breathTimer");
    const message = $("breathMessage");

    if (!box || !circle || !timer || !message) {
        return;
    }

    box.classList.remove("hidden");

    const phases = [
        { label: "Inspire", duration: 4, tip: "Inspire fundo e relaxe." },
        { label: "Segure", duration: 3, tip: "Segure a respiração com calma." },
        { label: "Expire", duration: 6, tip: "Expire lentamente e solte a tensão." }
    ];

    const totalDuration = 60;
    let elapsed = 0;
    let phaseIndex = 0;
    let phaseElapsed = 0;

    const getCurrentPhase = () => {
        let accumulated = 0;
        for (let i = 0; i < phases.length; i++) {
            const phase = phases[i];
            if (elapsed < accumulated + phase.duration) {
                return { phase, index: i, remaining: accumulated + phase.duration - elapsed };
            }
            accumulated += phase.duration;
        }
        return { phase: phases[0], index: 0, remaining: phases[0].duration };
    };

    const updateBreathingState = () => {
        const current = getCurrentPhase();
        const phase = current.phase;
        circle.textContent = phase.label;
        timer.textContent = `${Math.max(0, totalDuration - elapsed)}s`;
        message.textContent = phase.tip;
        phaseIndex = current.index;
        phaseElapsed = Math.max(0, phase.duration - current.remaining);
    };

    const finishExercise = () => {
        clearInterval(window.breathingTimer);
        timer.textContent = "0s";
        message.textContent = "Exercício concluído";
        circle.textContent = "Feito";
        showNotification("Respira Livre", "Seu exercício de respiração foi concluído.");
    };

    if (window.breathingTimer) {
        clearInterval(window.breathingTimer);
    }

    updateBreathingState();

    window.breathingTimer = setInterval(() => {
        if (elapsed >= totalDuration) {
            finishExercise();
            return;
        }

        elapsed += 1;
        updateBreathingState();

        if (elapsed >= totalDuration) {
            finishExercise();
        }
    }, 1000);

    showNotification("Respira Livre", "Seu exercício de respiração começou.");
}

function parseMoney(value) {
    if (!value) return 0;
    const numeric = String(value).replace(/[^\d,.-]/g, '').replace('.', '').replace(',', '.');
    const amount = Number(numeric || 0);
    return Number.isFinite(amount) ? amount : 0;
}

function getChartPoints() {
    const dias = Number(($("dias")?.textContent || "0").replace(/\D/g, '')) || 0;
    const moneyText = $("dinheiro")?.textContent || "R$ 0,00";
    const currentMoney = parseMoney(moneyText);
    const base = Math.max(currentMoney || dias * 12, 12);
    const points = [0, 1, 3, 7, 14, 30, 60, 90];

    return points.map((day, index) => {
        const progress = Math.min(day / 90, 1);
        const value = Math.max(0, base * progress * (index === 0 ? 0.08 : 1));
        return {
            day,
            value,
            label: day === 0 ? "0" : (day >= 30 ? `${day}` : `${day}`)
        };
    }).slice(0, 7);
}

function renderProgressChart() {
    const canvas = $("progressChart");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const width = rect.width;
    const height = rect.height;
    const padding = { top: 18, right: 16, bottom: 24, left: 18 };
    const data = getChartPoints();
    const maxValue = Math.max(...data.map((point) => point.value), 1);

    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const y = padding.top + ((height - padding.top - padding.bottom) / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();
    }

    const points = data.map((point, index) => {
        const x = padding.left + (index / (data.length - 1)) * (width - padding.left - padding.right);
        const y = height - padding.bottom - (point.value / maxValue) * (height - padding.top - padding.bottom);
        return { x, y, ...point };
    });

    const gradient = ctx.createLinearGradient(0, padding.top, 0, height);
    gradient.addColorStop(0, "rgba(127, 215, 181, 0.52)");
    gradient.addColorStop(1, "rgba(127, 215, 181, 0.06)");

    ctx.beginPath();
    ctx.moveTo(points[0].x, height - padding.bottom);
    points.forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.lineTo(points[points.length - 1].x, height - padding.bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.forEach((point, index) => {
        if (index > 0) {
            const prev = points[index - 1];
            const midX = (prev.x + point.x) / 2;
            ctx.quadraticCurveTo(prev.x, prev.y, midX, (prev.y + point.y) / 2);
        }
    });
    ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
    ctx.strokeStyle = "#7fd7b5";
    ctx.lineWidth = 3;
    ctx.shadowColor = "rgba(127, 215, 181, 0.42)";
    ctx.shadowBlur = 18;
    ctx.stroke();
    ctx.shadowBlur = 0;

    points.forEach((point) => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = "#eafaf3";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#7fd7b5";
        ctx.fill();
    });

    ctx.fillStyle = "rgba(237, 245, 241, 0.78)";
    ctx.font = "11px 'DM Sans', sans-serif";
    points.forEach((point) => {
        ctx.fillText(point.label, point.x - 6, height - 8);
    });

    const total = parseMoney($("dinheiro")?.textContent || "R$ 0,00");
    const displayText = total > 0 ? `R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "R$ 0,00";
    $("chartTotal") && ($("chartTotal").textContent = displayText);
}

function getMonthMatrix(date) {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekDay = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const calendarDays = [];

    for (let i = 0; i < startWeekDay; i++) {
        calendarDays.push(null);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        calendarDays.push(new Date(year, month, day));
    }

    while (calendarDays.length % 7 !== 0) {
        calendarDays.push(null);
    }

    return calendarDays;
}

function renderCalendar(monthDate = new Date()) {
    const title = $("calendarTitle");
    const grid = $("calendarGrid");
    if (!title || !grid) return;

    const monthName = monthDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    title.textContent = monthName.charAt(0).toUpperCase() + monthName.slice(1);

    const currentMonth = monthDate.getMonth();
    const currentYear = monthDate.getFullYear();
    const today = new Date();
    const monthDays = getMonthMatrix(monthDate);

    const savedStart = localStorage.getItem("journeyStartDate");
    const journeyStart = savedStart ? new Date(savedStart) : null;

    grid.innerHTML = "";

    monthDays.forEach((day) => {
        const cell = document.createElement("div");
        if (!day) {
            cell.className = "day empty";
            grid.appendChild(cell);
            return;
        }

        cell.className = "day";
        cell.textContent = day.getDate();

        const isToday = day.toDateString() === today.toDateString();
        const isInMonth = day.getMonth() === currentMonth && day.getFullYear() === currentYear;
        const isMilestone = journeyStart && day >= journeyStart && day <= today && isInMonth;

        if (isToday) cell.classList.add("today");
        if (isMilestone) cell.classList.add("free");

        grid.appendChild(cell);
    });
}

const achievementDefinitions = [
    { id: "first-step", days: 1, title: "Primeiro passo", description: "Completou seu primeiro dia sem fumar.", icon: "🌱" },
    { id: "three-days", days: 3, title: "Força de vontade", description: "Manteve o compromisso por 3 dias.", icon: "🔥" },
    { id: "one-week", days: 7, title: "Uma semana", description: "Alcançou 7 dias de liberdade.", icon: "7" },
    { id: "two-weeks", days: 14, title: "Dois braços", description: "Conquistou 14 dias seguidos.", icon: "14" },
    { id: "one-month", days: 30, title: "Um mês livre", description: "Completou 30 dias sem fumar.", icon: "30" },
    { id: "two-months", days: 60, title: "Novo ritmo", description: "Conquistou 60 dias de constância.", icon: "60" },
    { id: "three-months", days: 90, title: "Grande conquista", description: "Completou 90 dias sem fumar.", icon: "🏆" },
    { id: "six-months", days: 180, title: "Metade do ano", description: "Alcançou 180 dias de progresso.", icon: "180" },
    { id: "one-year", days: 365, title: "Um ano livre", description: "Completou um ano inteiro sem fumar.", icon: "★" }
];

function showOpeningAnimation() {
    if (sessionStorage.getItem("respiraOpeningShown") === "true") return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sessionStorage.setItem("respiraOpeningShown", "true");

    const opening = document.createElement("div");
    opening.className = "opening-animation";
    opening.setAttribute("role", "dialog");
    opening.setAttribute("aria-label", "Respira Livre");
    opening.innerHTML = `
        <button class="opening-skip" type="button" aria-label="Pular animação de abertura">Pular</button>
        <div class="opening-aura" aria-hidden="true">
            <span></span><span></span><span></span>
        </div>
        <div class="opening-content">
            <div class="opening-brand" aria-hidden="true">
                <svg viewBox="0 0 32 32">
                    <path d="M24.7 5.6C15.1 6.2 8.5 11.1 8.5 18.1c0 4.1 3 7.3 7.2 7.3 7.1 0 10.8-7.3 9-19.8Z"/>
                    <path d="M7.5 26.5c4.3-5.8 8.4-9.6 13.7-13.4"/>
                </svg>
            </div>
            <p class="opening-kicker">RESPIRA LIVRE</p>
            <h2>Hoje é o início<br><span>da sua liberdade.</span></h2>
            <div class="opening-cigarette" aria-hidden="true">
                <span class="opening-cigarette-body"></span>
                <span class="opening-cigarette-filter"></span>
                <span class="opening-cinder"></span>
                <span class="opening-smoke opening-smoke-one"></span>
                <span class="opening-smoke opening-smoke-two"></span>
                <span class="opening-smoke opening-smoke-three"></span>
            </div>
            <p class="opening-mantra">Uma escolha. Um dia. Uma nova vida.</p>
        </div>
    `;

    document.body.appendChild(opening);
    document.body.classList.add("opening-active");

    let closing = false;
    const closeOpening = () => {
        if (closing) return;
        closing = true;
        opening.classList.add("closing");
        window.setTimeout(() => {
            opening.remove();
            document.body.classList.remove("opening-active");
        }, reduceMotion ? 100 : 700);
    };

    opening.querySelector(".opening-skip")?.addEventListener("click", closeOpening);
    window.setTimeout(closeOpening, reduceMotion ? 500 : 2800);
}

function showCigaretteExtinguishedAnimation(title) {
    const existing = document.querySelector(".cigarette-animation");
    if (existing) existing.remove();

    const animation = document.createElement("div");
    animation.className = "cigarette-animation";
    animation.setAttribute("role", "status");
    animation.setAttribute("aria-live", "polite");
    animation.innerHTML = `
        <div class="cigarette-scene">
            <div class="cigarette-wrap" aria-hidden="true">
                <span class="cigarette-body"></span>
                <span class="cigarette-tip"></span>
                <span class="cigarette-smoke smoke-one"></span>
                <span class="cigarette-smoke smoke-two"></span>
            </div>
            <strong>Conquista desbloqueada</strong>
            <span>${title}</span>
        </div>
    `;
    document.body.appendChild(animation);
    window.setTimeout(() => animation.remove(), 3000);
}

function getUnlockedAchievements() {
    try {
        const saved = JSON.parse(localStorage.getItem("unlockedAchievements") || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function renderAchievements(bestStreak) {
    const list = $("achievementList");
    if (!list) return;

    const unlocked = getUnlockedAchievements();
    const newlyUnlocked = [];

    achievementDefinitions.forEach((achievement) => {
        if (bestStreak >= achievement.days && !unlocked.includes(achievement.id)) {
            unlocked.push(achievement.id);
            newlyUnlocked.push(achievement);
        }
    });

    if (newlyUnlocked.length) {
        localStorage.setItem("unlockedAchievements", JSON.stringify(unlocked));
        scheduleCloudSave();
        const latest = newlyUnlocked[newlyUnlocked.length - 1];
        showToast(`Conquista desbloqueada: ${latest.title}`);
        showNotification("Nova conquista — Respira Livre", latest.title);
        showCigaretteExtinguishedAnimation(latest.title);
    }

    list.innerHTML = achievementDefinitions.map((achievement) => {
        const isUnlocked = unlocked.includes(achievement.id);
        const progress = isUnlocked ? 100 : Math.min(100, (bestStreak / achievement.days) * 100);
        const remaining = Math.max(0, achievement.days - bestStreak);

        return `
            <article class="achievement ${isUnlocked ? "concluida" : "bloqueada"}" id="conquista-${achievement.id}">
                <div class="achievement-main">
                    <div class="achievement-icon ${isUnlocked ? "unlocked" : ""}" aria-hidden="true">${achievement.icon}</div>
                    <div class="achievement-copy">
                        <h3>${achievement.title}</h3>
                        <p>${achievement.description}</p>
                    </div>
                </div>
                <div class="achievement-status">
                    <span class="lock">${isUnlocked ? "✓" : "○"}</span>
                    <div class="achievement-progress" aria-label="${isUnlocked ? "Conquista concluída" : `${Math.round(progress)} por cento concluído`}">
                        <div style="width: ${progress}%"></div>
                    </div>
                    <small>${isUnlocked ? "Conquistada" : `${remaining} dia${remaining === 1 ? "" : "s"} restante${remaining === 1 ? "" : "s"}`}</small>
                </div>
            </article>
        `;
    }).join("");

    if ($("achievementCount")) {
        $("achievementCount").textContent = `${unlocked.length} de ${achievementDefinitions.length}`;
    }
}

function renderLevel(bestStreak) {
    const levels = [
        { min: 0, name: "Começo", description: "Você deu o primeiro passo. Continue construindo sua sequência." },
        { min: 3, name: "Constância", description: "Você já está criando uma rotina nova." },
        { min: 7, name: "Fortalecimento", description: "Uma semana mostrou que o hábito pode mudar." },
        { min: 30, name: "Resiliência", description: "Você construiu uma base sólida para continuar." },
        { min: 90, name: "Conquista", description: "Seu progresso já virou uma grande transformação." },
        { min: 365, name: "Liberdade", description: "Um ano inteiro de escolhas que cuidam de você." }
    ];

    let levelIndex = 0;
    levels.forEach((level, index) => {
        if (bestStreak >= level.min) levelIndex = index;
    });

    const level = levels[levelIndex];
    const nextLevel = levels[levelIndex + 1];
    const progress = nextLevel
        ? Math.min(100, ((bestStreak - level.min) / (nextLevel.min - level.min)) * 100)
        : 100;

    if ($("levelNumber")) $("levelNumber").textContent = String(levelIndex + 1);
    if ($("levelName")) $("levelName").textContent = level.name;
    if ($("levelDescription")) $("levelDescription").textContent = level.description;
    if ($("levelPill")) $("levelPill").textContent = `Nível ${levelIndex + 1} · ${level.name}`;
    if ($("levelBar")) $("levelBar").style.width = `${progress}%`;
    if ($("levelProgressText")) {
        $("levelProgressText").textContent = nextLevel
            ? `${bestStreak} / ${nextLevel.min} dias para o próximo nível`
            : "Nível máximo alcançado";
    }
}

function updateJourney() {
    const startValue = localStorage.getItem("journeyStartDate");
    if (!startValue) return;

    const start = new Date(startValue);
    const now = new Date();
    const elapsedMs = Math.max(0, now - start);
    const totalSeconds = Math.floor(elapsedMs / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const format = (value) => String(value).padStart(2, "0");

    const cigarettesPerDay = Number(localStorage.getItem("cigarettesPerDay") || 0);
    const packPrice = Number(localStorage.getItem("packPrice") || 0);
    const cigarettesPerPack = Number(localStorage.getItem("cigarettesPerPack") || 20);
    const avoided = Math.floor((totalSeconds / 86400) * cigarettesPerDay);
    const savedMoney = (avoided / cigarettesPerPack) * packPrice;

    if ($("contadorTempo")) {
        $("contadorTempo").textContent = `${format(days)}d ${format(hours)}h ${format(minutes)}m ${format(seconds)}s`;
    }
    if ($("dias")) $("dias").textContent = String(days);
    if ($("cigarros")) $("cigarros").textContent = String(avoided);
    if ($("dinheiro")) {
        $("dinheiro").textContent = savedMoney.toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });
    }

    const bestStreak = Math.max(Number(localStorage.getItem("bestStreak") || 0), days);
    localStorage.setItem("currentStreak", String(days));
    localStorage.setItem("bestStreak", String(bestStreak));
    if ($("currentStreak")) $("currentStreak").textContent = String(days);
    if ($("bestStreak")) $("bestStreak").textContent = String(bestStreak);

    renderAchievements(bestStreak);
    renderLevel(bestStreak);

    const goalSequence = achievementDefinitions.map((achievement) => achievement.days);
    const goalDays = goalSequence.find((goal) => days < goal) || null;
    if (goalDays) {
        const goalIndex = goalSequence.indexOf(goalDays);
        const previousGoal = goalIndex === 0 ? 0 : goalSequence[goalIndex - 1];
        const progress = Math.min(100, ((days - previousGoal) / Math.max(1, goalDays - previousGoal)) * 100);
        const achievement = achievementDefinitions[goalIndex];
        if ($("goalText")) $("goalText").textContent = `${days} / ${goalDays} dias`;
        if ($("progressBar")) $("progressBar").style.width = `${Math.max(0, progress)}%`;
        if ($("proximaConquista")) $("proximaConquista").textContent = achievement.title;
    } else {
        if ($("goalText")) $("goalText").textContent = `${days} dias`;
        if ($("progressBar")) $("progressBar").style.width = "100%";
        if ($("proximaConquista")) $("proximaConquista").textContent = "Jornada extraordinária";
    }

    renderProgressChart();
}

function startJourney() {
    const cigarettesPerDay = Number($("cigarrosDia")?.value || 0);
    const packPrice = Number($("precoMaco")?.value || 0);
    const cigarettesPerPack = Number($("cigarrosMaco")?.value || 20);

    if (!cigarettesPerDay || cigarettesPerDay < 1 || cigarettesPerPack < 1) {
        showToast("Preencha os cigarros por dia e por maço para começar.");
        return;
    }

    localStorage.setItem("cigarettesPerDay", String(cigarettesPerDay));
    localStorage.setItem("packPrice", String(packPrice));
    localStorage.setItem("cigarettesPerPack", String(cigarettesPerPack));
    localStorage.setItem("journeyStartDate", new Date().toISOString());

    $("setupCard")?.classList.add("hidden");
    $("activeCard")?.classList.remove("hidden");
    updateJourney();
    renderCalendar(new Date());

    clearInterval(window.journeyTimer);
    window.journeyTimer = setInterval(updateJourney, 1000);
    scheduleCloudSave();
}

function renderRelapseHistory() {
    const list = $("historyList");
    const summary = $("historySummary");
    const history = JSON.parse(localStorage.getItem("relapses") || "[]");
    if (!list) return;

    if (summary) {
        summary.textContent = history.length ? `${history.length} registro${history.length === 1 ? "" : "s"}` : "Nenhum registro";
    }

    if (!history.length) {
        list.innerHTML = `<div class="empty-history"><div class="empty-icon">+</div><strong>Seu histórico aparecerá aqui</strong><span>Registrar não é falhar. É aprender.</span></div>`;
        return;
    }

    const escapeHtml = (value) => String(value).replace(/[&<>'"]/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;"
    }[character]));

    list.innerHTML = history.map((item) => `
        <article class="history-item">
            <div>
                <strong>${escapeHtml(item.trigger)}</strong>
                <span>${escapeHtml(item.date)} · ${escapeHtml(item.count)} cigarro${item.count === 1 ? "" : "s"}</span>
                ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ""}
            </div>
        </article>
    `).join("");
}

function saveRelapse() {
    const count = Math.max(1, Number($("relapseCount")?.value || 1));
    const trigger = $("relapseTrigger")?.value || "Outro";
    const note = $("relapseNote")?.value?.trim() || "";
    const history = JSON.parse(localStorage.getItem("relapses") || "[]");

    history.unshift({
        count,
        trigger,
        note,
        date: new Date().toLocaleString("pt-BR")
    });
    localStorage.setItem("relapses", JSON.stringify(history.slice(0, 30)));

    const newStart = new Date();
    localStorage.setItem("journeyStartDate", newStart.toISOString());
    localStorage.setItem("currentStreak", "0");
    $("relapseModal")?.classList.add("hidden");
    if ($("relapseNote")) $("relapseNote").value = "";
    renderRelapseHistory();
    updateJourney();
    renderCalendar(new Date());
    showToast("Recaída registrada. Vamos recomeçar com calma.");
    scheduleCloudSave();
}

function openReminderModal() {
    const modal = $("reminderModal");
    if (!modal) return;
    const savedTime = localStorage.getItem("reminderTime");
    if (savedTime && $("reminderTime")) $("reminderTime").value = savedTime;
    modal.classList.remove("hidden");
}

function saveReminder() {
    const time = $("reminderTime")?.value;
    if (!time) {
        showToast("Escolha um horário para salvar o lembrete.");
        return;
    }

    localStorage.setItem("reminderTime", time);
    $("reminderModal")?.classList.add("hidden");
    showToast(`Lembrete configurado para ${time}.`);
    scheduleCloudSave();
}

function checkReminder() {
    const reminderTime = localStorage.getItem("reminderTime");
    if (!reminderTime) return;
    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const todayKey = `${now.toDateString()}-${reminderTime}`;
    if (currentTime === reminderTime && localStorage.getItem("lastReminder") !== todayKey) {
        localStorage.setItem("lastReminder", todayKey);
        showNotification("Respira Livre", "Hora do seu lembrete de foco.");
        showToast("Seu lembrete de foco chegou.");
    }
}

function buildJourneySummary() {
    const profileName = localStorage.getItem("profileName") || $("profileName")?.value || "Sua jornada";
    const dias = $("dias")?.textContent || "0";
    const cigarros = $("cigarros")?.textContent || "0";
    const dinheiro = $("dinheiro")?.textContent || "R$ 0,00";
    const tempo = $("contadorTempo")?.textContent || "00d 00h 00m 00s";
    const proximo = $("proximaConquista")?.textContent || "Primeiro passo";
    const levelName = $("levelName")?.textContent || "Começo";
    const history = JSON.parse(localStorage.getItem("relapses") || "[]");

    return {
        profileName,
        dias,
        cigarros,
        dinheiro,
        tempo,
        proximo,
        levelName,
        history,
        generatedAt: new Date().toLocaleString("pt-BR")
    };
}

function exportJourneyPdf() {
    const summary = buildJourneySummary();

    if (!window.jspdf) {
        window.print();
        return;
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    let y = 18;

    pdf.setFillColor(232, 242, 236);
    pdf.rect(10, 10, pageWidth - 20, 18, "F");
    pdf.setTextColor(18, 52, 41);
    pdf.setFontSize(18);
    pdf.text("Respira Livre", 14, 20);

    pdf.setFontSize(11);
    pdf.setTextColor(75, 85, 80);
    pdf.text("Resumo da jornada", 14, 32);

    y = 42;
    const lines = [
        `Nome: ${summary.profileName}`,
        `Tempo sem fumar: ${summary.tempo}`,
        `Dias: ${summary.dias}`,
        `Cigarros evitados: ${summary.cigarros}`,
        `Dinheiro economizado: ${summary.dinheiro}`,
        `Próximo marco: ${summary.proximo}`,
        `Nível atual: ${summary.levelName}`,
        `Gerado em: ${summary.generatedAt}`
    ];

    pdf.setTextColor(21, 35, 31);
    pdf.setFontSize(12);
    lines.forEach((line) => {
        if (y > 260) {
            pdf.addPage();
            y = 18;
        }
        pdf.text(line, 14, y);
        y += 9;
    });

    if (summary.history.length > 0) {
        pdf.addPage();
        y = 18;
        pdf.setTextColor(18, 52, 41);
        pdf.setFontSize(16);
        pdf.text("Histórico de recaídas", 14, y);
        y += 12;

        pdf.setFontSize(11);
        pdf.setTextColor(38, 38, 38);
        summary.history.forEach((item, index) => {
            if (y > 260) {
                pdf.addPage();
                y = 18;
            }
            const texto = `• ${item.date || "Data não informada"} — ${item.trigger || "Gatilho"} — ${item.count || 0} cigarros`;
            pdf.text(texto, 14, y);
            y += 8;
            if (item.note) {
                const noteLines = pdf.splitTextToSize(`  ${item.note}`, 180);
                noteLines.forEach((line) => {
                    if (y > 260) {
                        pdf.addPage();
                        y = 18;
                    }
                    pdf.text(line, 14, y);
                    y += 7;
                });
            }
            if (index >= 9) return;
        });
    }

    pdf.save("respira-livre-resumo.pdf");
}

function closeSettingsMenu() {
    $("settingsMenu")?.classList.add("hidden");
    if ($("settingsTrigger")) $("settingsTrigger").setAttribute("aria-expanded", "false");
}

function resetJourney() {
    [
        "journeyStartDate",
        "cigarettesPerDay",
        "packPrice",
        "cigarettesPerPack",
        "currentStreak",
        "bestStreak",
        "unlockedAchievements",
        "relapses",
        "lastReminder"
    ].forEach((key) => localStorage.removeItem(key));

    clearInterval(window.journeyTimer);
    window.journeyTimer = null;

    $("restartJourneyModal")?.classList.add("hidden");
    $("setupCard")?.classList.remove("hidden");
    $("activeCard")?.classList.add("hidden");

    if ($("cigarrosDia")) $("cigarrosDia").value = "";
    if ($("precoMaco")) $("precoMaco").value = "";
    if ($("cigarrosMaco")) $("cigarrosMaco").value = "20";
    if ($("contadorTempo")) $("contadorTempo").textContent = "00d 00h 00m 00s";
    if ($("dias")) $("dias").textContent = "0";
    if ($("cigarros")) $("cigarros").textContent = "0";
    if ($("dinheiro")) $("dinheiro").textContent = "R$ 0,00";
    if ($("goalText")) $("goalText").textContent = "0 / 1 dia";
    if ($("progressBar")) $("progressBar").style.width = "0%";
    if ($("proximaConquista")) $("proximaConquista").textContent = "Primeiro passo";
    if ($("currentStreak")) $("currentStreak").textContent = "0";
    if ($("bestStreak")) $("bestStreak").textContent = "0";

    renderAchievements(0);
    renderLevel(0);
    renderRelapseHistory();
    renderCalendar(new Date());
    renderProgressChart();
    scheduleCloudSave();
    showToast("Jornada recomeçada. Você pode começar novamente.");
}

if ($("settingsTrigger")) {
    $("settingsTrigger").addEventListener("click", (event) => {
        event.stopPropagation();
        const menu = $("settingsMenu");
        if (!menu) return;
        const isHidden = menu.classList.toggle("hidden");
        $("settingsTrigger").setAttribute("aria-expanded", String(!isHidden));
    });
}

document.addEventListener("click", (event) => {
    if (!$("settingsWrap")?.contains(event.target)) closeSettingsMenu();
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeSettingsMenu();
});

if ($("themeBtn")) {
    $("themeBtn").addEventListener("click", () => {
        closeSettingsMenu();
        const estaEscuro = document.body.classList.contains("dark");
        const novoTema = estaEscuro ? "light" : "dark";

        localStorage.setItem("tema", novoTema);
        if (getCookie("respira_cookie_consent") === "accepted") {
            setCookie("respira_tema", novoTema, 365);
        }
        aplicarTema();
    });
}

function renderProfile() {
    const topName = $("topProfileName");
    const topAvatar = $("topProfileAvatar");
    const topProfile = $("topProfile");
    const profileName = localStorage.getItem("profileName")
        || authUser?.user_metadata?.full_name
        || authUser?.user_metadata?.name
        || "Sua jornada";

    if (topName) topName.textContent = profileName;

    if (topAvatar) {
        const savedImage = localStorage.getItem("profilePhoto")
            || authUser?.user_metadata?.avatar_url
            || authUser?.user_metadata?.picture;
        if (savedImage) {
            const image = document.createElement("img");
            image.src = savedImage;
            image.alt = "Foto do usuário";
            topAvatar.replaceChildren(image);
        } else {
            topAvatar.textContent = profileName === "Sua jornada" ? "+" : profileName.charAt(0).toUpperCase();
        }
    }
    if (topProfile) topProfile.setAttribute("title", profileName);

    const input = $("profileName");
    if (input) {
        input.value = profileName;
    }
    if ($("profileAge")) $("profileAge").value = localStorage.getItem("profileAge") || "";
    if ($("profileGender")) $("profileGender").value = localStorage.getItem("profileGender") || "";
}

function loadHeicConverter() {
    if (typeof window.heic2any === "function") return Promise.resolve(window.heic2any);
    if (heicConverterPromise) return heicConverterPromise;

    heicConverterPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
        script.onload = () => {
            if (typeof window.heic2any === "function") resolve(window.heic2any);
            else {
                heicConverterPromise = null;
                reject(new Error("Não foi possível carregar o conversor de fotos HEIC."));
            }
        };
        script.onerror = () => {
            heicConverterPromise = null;
            reject(new Error("Não foi possível carregar o conversor de fotos HEIC. Verifique sua conexão e tente novamente."));
        };
        document.head.appendChild(script);
    });

    return heicConverterPromise;
}

async function compressProfilePhoto(file) {
    const fileName = file.name.toLowerCase();
    const isHeic = /image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/.test(fileName);
    const isSvg = file.type.toLowerCase() === "image/svg+xml" || /\.svg$/.test(fileName);
    const hasImageType = file.type.toLowerCase().startsWith("image/");
    const hasKnownImageExtension = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(fileName);

    if (isSvg || (!hasImageType && !hasKnownImageExtension)) {
        throw new Error("Escolha uma foto JPG, PNG, WebP, HEIC ou HEIF.");
    }
    if (file.size > 12 * 1024 * 1024) {
        throw new Error("A imagem deve ter menos de 12 MB.");
    }

    let imageFile = file;
    if (isHeic) {
        try {
            const convert = await loadHeicConverter();
            const converted = await convert({ blob: file, toType: "image/jpeg", quality: 0.9 });
            imageFile = Array.isArray(converted) ? converted[0] : converted;
            if (!(imageFile instanceof Blob) || !imageFile.size) {
                throw new Error("O conversor não retornou uma imagem válida.");
            }
        } catch {
            throw new Error("Não foi possível converter essa foto HEIC/HEIF. Tente salvar ou compartilhar a foto como JPG e tente novamente.");
        }
    }

    return new Promise((resolve, reject) => {
        const image = new Image();
        const objectUrl = URL.createObjectURL(imageFile);
        image.onload = () => {
            URL.revokeObjectURL(objectUrl);
            try {
                const maxDimension = 320;
                const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
                const context = canvas.getContext("2d");
                if (!context) throw new Error("Não foi possível processar a imagem neste navegador.");
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL("image/jpeg", 0.78));
            } catch (error) {
                reject(error);
            }
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Não foi possível abrir essa imagem. Tente usar JPG, PNG ou WebP."));
        };
        image.src = objectUrl;
    });
}

function saveProfileDetails(nameValue, ageValue, gender) {
    const name = nameValue.trim().slice(0, 60);
    const ageText = ageValue.trim();
    const age = Number(ageText);

    if (ageText && (!Number.isInteger(age) || age < 1 || age > 120)) {
        showToast("Informe uma idade entre 1 e 120 anos ou deixe o campo vazio.");
        return false;
    }
    if (gender && !PROFILE_GENDERS.includes(gender)) {
        showToast("Selecione uma opção válida de gênero.");
        return false;
    }

    if (name) localStorage.setItem("profileName", name);
    else localStorage.removeItem("profileName");
    if (ageText) localStorage.setItem("profileAge", String(age));
    else localStorage.removeItem("profileAge");
    if (gender) localStorage.setItem("profileGender", gender);
    else localStorage.removeItem("profileGender");
    localStorage.setItem("profileOnboardingComplete", "true");

    const displayName = name
        || authUser?.user_metadata?.full_name
        || authUser?.user_metadata?.name
        || "Sua jornada";
    if (getCookie("respira_cookie_consent") === "accepted") {
        setCookie("respira_nome", displayName, 365);
    }

    renderProfile();
    scheduleCloudSave();
    return true;
}

if ($("saveProfile")) {
    $("saveProfile").addEventListener("click", () => {
        const saved = saveProfileDetails(
            $("profileName")?.value || "",
            $("profileAge")?.value || "",
            $("profileGender")?.value || ""
        );
        if (!saved) return;

        const modal = $("profileModal");
        if (modal) {
            modal.classList.add("hidden");
        }

        renderProfile();
    });
}

if ($("settingsProfile")) {
    $("settingsProfile").addEventListener("click", () => {
        closeSettingsMenu();
        $("profileModal")?.classList.remove("hidden");
    });
}

if ($("googleAuthBtn")) {
    $("googleAuthBtn").addEventListener("click", () => {
        closeSettingsMenu();
        handleGoogleAuthClick();
    });
}

if ($("authGateGoogleBtn")) {
    $("authGateGoogleBtn").addEventListener("click", handleGoogleAuthClick);
}

if ($("authGateGuestBtn")) {
    $("authGateGuestBtn").addEventListener("click", continueAsGuest);
}

if ($("saveOnboarding")) {
    $("saveOnboarding").addEventListener("click", () => finishProfileOnboarding());
}

if ($("skipOnboarding")) {
    $("skipOnboarding").addEventListener("click", () => finishProfileOnboarding(true));
}

if ($("restartJourneyBtn")) {
    $("restartJourneyBtn").addEventListener("click", () => {
        closeSettingsMenu();
        $("restartJourneyModal")?.classList.remove("hidden");
    });
}

if ($("closeRestartModal")) {
    $("closeRestartModal").addEventListener("click", () => $("restartJourneyModal")?.classList.add("hidden"));
}

if ($("cancelRestartJourney")) {
    $("cancelRestartJourney").addEventListener("click", () => $("restartJourneyModal")?.classList.add("hidden"));
}

if ($("confirmRestartJourney")) {
    $("confirmRestartJourney").addEventListener("click", resetJourney);
}

if ($("closeProfileModal")) {
    $("closeProfileModal").addEventListener("click", () => {
        const modal = $("profileModal");
        if (modal) {
            modal.classList.add("hidden");
        }
    });
}

if ($("profilePhoto")) {
    $("profilePhoto").addEventListener("change", (event) => {
        const input = event.target;
        const file = input.files && input.files[0];
        if (!file) return;

        const status = $("profilePhotoStatus");
        input.disabled = true;
        if (status) status.textContent = "Processando sua foto...";
        compressProfilePhoto(file).then((result) => {
            localStorage.setItem("profilePhoto", result);
            renderProfile();
            scheduleCloudSave();
            if (status) status.textContent = "Foto salva com sucesso.";
        }).catch((error) => {
            const message = error.name === "QuotaExceededError"
                ? "Não há espaço suficiente no navegador para salvar a foto. Escolha uma imagem menor."
                : error.message || "Não foi possível salvar a foto.";
            if (status) status.textContent = message;
            showToast(message);
        }).finally(() => {
            input.disabled = false;
            input.value = "";
        });
    });
}

if ($("profileName")) {
    const nomeCookie = getCookie("respira_nome");
    const nomeStorage = localStorage.getItem("profileName");
    const nome = (getCookie("respira_cookie_consent") === "accepted" && nomeCookie) ? nomeCookie : (nomeStorage || "");
    if (nome) {
        localStorage.setItem("profileName", nome);
        renderProfile();
    }
}

if ($("acceptCookies")) {
    $("acceptCookies").addEventListener("click", () => setConsentDecision("accepted"));
}

if ($("rejectCookies")) {
    $("rejectCookies").addEventListener("click", () => setConsentDecision("rejected"));
}

if ($("breathingBtn")) {
    $("breathingBtn").addEventListener("click", async () => {
        if ("Notification" in window && Notification.permission === "default") {
            await requestNotificationPermission();
        }
        startBreathingExercise();
    });
}

if ($("panicSpotify")) {
    $("panicSpotify").addEventListener("click", () => openPanicLink("https://open.spotify.com/"));
}

if ($("panicYoutube")) {
    $("panicYoutube").addEventListener("click", () => openPanicLink("https://www.youtube.com/"));
}

if ($("exportBtn")) {
    $("exportBtn").addEventListener("click", () => {
        closeSettingsMenu();
        exportJourneyPdf();
    });
}

if ($("startBtn")) {
    $("startBtn").addEventListener("click", startJourney);
}

if ($("installBtn")) {
    $("installBtn").addEventListener("click", () => {
        closeSettingsMenu();
        installApp();
    });
}

if ($("relapseBtn")) {
    $("relapseBtn").addEventListener("click", () => $("relapseModal")?.classList.remove("hidden"));
}

if ($("closeModal")) {
    $("closeModal").addEventListener("click", () => $("relapseModal")?.classList.add("hidden"));
}

if ($("saveRelapse")) {
    $("saveRelapse").addEventListener("click", saveRelapse);
}

if ($("reminderBtn")) {
    $("reminderBtn").addEventListener("click", () => {
        closeSettingsMenu();
        openReminderModal();
    });
}

if ($("closeReminder")) {
    $("closeReminder").addEventListener("click", () => $("reminderModal")?.classList.add("hidden"));
}

if ($("saveReminder")) {
    $("saveReminder").addEventListener("click", saveReminder);
}

if ($("replayAchievementAnimation")) {
    $("replayAchievementAnimation").addEventListener("click", () => {
        showCigaretteExtinguishedAnimation("Sua nova liberdade");
    });
}

window.addEventListener("DOMContentLoaded", () => {
    showOpeningAnimation();
    aplicarTema();
    renderProfile();
    initializeSupabaseAuth();
    mostrarBannerCookies();
    renderProgressChart();
    renderCalendar(new Date());
    renderRelapseHistory();
    const initialBestStreak = Number(localStorage.getItem("bestStreak") || 0);
    renderAchievements(initialBestStreak);
    renderLevel(initialBestStreak);

    const savedStart = localStorage.getItem("journeyStartDate");
    if (savedStart) {
        $("setupCard")?.classList.add("hidden");
        $("activeCard")?.classList.remove("hidden");
        updateJourney();
        clearInterval(window.journeyTimer);
        window.journeyTimer = setInterval(updateJourney, 1000);
    }

    if ($("prevMonth")) {
        $("prevMonth").addEventListener("click", () => {
            const current = new Date($("calendarTitle").dataset.month || Date.now());
            current.setMonth(current.getMonth() - 1);
            $("calendarTitle").dataset.month = current.toISOString();
            renderCalendar(current);
        });
    }

    if ($("nextMonth")) {
        $("nextMonth").addEventListener("click", () => {
            const current = new Date($("calendarTitle").dataset.month || Date.now());
            current.setMonth(current.getMonth() + 1);
            $("calendarTitle").dataset.month = current.toISOString();
            renderCalendar(current);
        });
    }

    if ($("currentStreak")) {
        const currentStreak = Number(localStorage.getItem("currentStreak") || 0);
        $("currentStreak").textContent = currentStreak;
    }

    if ($("bestStreak")) {
        const bestStreak = Number(localStorage.getItem("bestStreak") || 0);
        $("bestStreak").textContent = bestStreak;
    }

    window.addEventListener("resize", renderProgressChart);
    window.setInterval(checkReminder, 30000);

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
            showNotification("Respira Livre", "Sua rotina de foco continua ativa.");
        }
    });
});
