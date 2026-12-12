(function () {
  const cfg = window.AI_OFFICE_CONFIG || {};
  const API_BASE = (cfg.API_BASE || "").replace(/\/+$/, "");
  const GOOGLE_CLIENT_ID = cfg.GOOGLE_CLIENT_ID || "";

  const TOKEN_KEY = "ai_office_session_token";
  const EMAIL_KEY = "ai_office_user_email";
  const MODE_KEY = "ai_office_room_mode";
  const TURNS_KEY = "ai_office_meeting_turns";

  const authGate = document.getElementById("auth-gate");
  const appShell = document.getElementById("app-shell");
  const authError = document.getElementById("auth-error");
  const userEmailEl = document.getElementById("user-email");
  const statusLine = document.getElementById("status-line");

  const chatFeed = document.getElementById("chat-feed");
  const roomForm = document.getElementById("room-form");
  const roomInput = document.getElementById("room-input");
  const modeSingleBtn = document.getElementById("mode-single-btn");
  const modeMeetingBtn = document.getElementById("mode-meeting-btn");
  const turnPills = document.getElementById("turn-pills");
  const modeGuide = document.getElementById("mode-guide");
  const clearViewBtn = document.getElementById("clear-view-btn");
  const restoreViewBtn = document.getElementById("restore-view-btn");

  const directiveForm = document.getElementById("directive-form");
  const directiveInput = document.getElementById("directive-input");
  const directiveList = document.getElementById("directive-list");

  let roomTimer = null;
  let directiveTimer = null;
  let hiddenItemIds = new Set();
  let lastFeedItems = [];

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function logout(reason) {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EMAIL_KEY);
    if (roomTimer) clearInterval(roomTimer);
    if (directiveTimer) clearInterval(directiveTimer);
    roomTimer = null;
    directiveTimer = null;
    appShell.classList.add("hidden");
    authGate.classList.remove("hidden");
    if (reason) {
      authError.textContent = reason;
      authError.classList.remove("hidden");
    } else {
      authError.classList.add("hidden");
    }
  }

  async function apiFetch(path, options = {}) {
    const token = getToken();
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      options.headers || {}
    );
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const res = await fetch(`${API_BASE}${path}`, Object.assign({}, options, { headers }));
    if (res.status === 401) {
      logout("세션이 만료되었거나 인증이 필요합니다. 다시 로그인해 주세요.");
      throw new Error("Unauthorized");
    }
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(detail || `HTTP ${res.status}`);
    }
    return res.json();
  }

  function getMode() {
    return sessionStorage.getItem(MODE_KEY) === "meeting" ? "meeting" : "single";
  }

  function getTurns() {
    const parsed = parseInt(sessionStorage.getItem(TURNS_KEY) || "4", 10);
    return [4, 6, 8].includes(parsed) ? parsed : 4;
  }

  function applyModeUI() {
    const mode = getMode();
    const turns = getTurns();
    if (mode === "meeting") {
      modeSingleBtn.classList.remove("active");
      modeMeetingBtn.classList.add("active");
      turnPills.classList.remove("hidden");
      turnPills.querySelectorAll(".turn-pill").forEach((btn) => {
        btn.classList.toggle("active", parseInt(btn.dataset.turns, 10) === turns);
      });
      modeGuide.textContent = `자동 회의 모드: 메타 뮤즈 ↔ 피클 AI가 ${turns}턴 동안 이어서 논의해요.`;
      roomInput.placeholder = `자동 회의 주제 입력 (뮤즈 ↔ 피클 ${turns}턴 진행)...`;
    } else {
      modeSingleBtn.classList.add("active");
      modeMeetingBtn.classList.remove("active");
      turnPills.classList.add("hidden");
      modeGuide.textContent = "1회 질문 모드: 에이전트에게 바로 1회 답변을 받아요.";
      roomInput.placeholder = "메타 뮤즈에게 1회 질문 보내기...";
    }
  }

  function stripFirstTurnPrefix(text) {
    return String(text || "").replace(/^\[자동 회의 \d+\/\d+\]\s*주제:\s*/u, "").trim();
  }

  function createBubbleRow({ who, label, avatarText, text, badge }) {
    const row = document.createElement("div");
    row.className = `msg-row ${who}`;

    const avatar = document.createElement("div");
    avatar.className = `avatar ${who}`;
    avatar.textContent = avatarText;

    const col = document.createElement("div");
    col.className = "msg-col";

    const meta = document.createElement("div");
    meta.className = "msg-meta";
    const nameEl = document.createElement("span");
    nameEl.className = "sender-name";
    nameEl.textContent = label;
    meta.appendChild(nameEl);

    if (badge) {
      const badgeEl = document.createElement("span");
      badgeEl.className = "turn-badge";
      badgeEl.textContent = badge;
      meta.appendChild(badgeEl);
    }

    const bubble = document.createElement("div");
    bubble.className = `bubble ${who}`;
    bubble.textContent = text;

    col.appendChild(meta);
    col.appendChild(bubble);
    row.appendChild(avatar);
    row.appendChild(col);
    return row;
  }

  function renderFeed(items) {
    lastFeedItems = items;
    const visible = items.filter((it) => !hiddenItemIds.has(it.id));
    const hasPending = items.some((it) => it.status === "pending");
    statusLine.classList.toggle("hidden", !hasPending);

    chatFeed.innerHTML = "";
    visible.forEach((it) => {
      const isMeeting = Boolean(it.meeting_id && it.turn_index && it.max_turns);
      const turnBadge = isMeeting ? `회의 ${it.turn_index}/${it.max_turns}` : "";

      if (isMeeting && it.turn_index >= 2) {
        const targetLabel = it.source === "pickle" ? "피클 AI" : "메타 뮤즈";
        const badgeRow = document.createElement("div");
        badgeRow.className = "relay-badge-row";
        const badge = document.createElement("span");
        badge.className = "relay-badge";
        badge.textContent = `🤝 회의 ${it.turn_index}/${it.max_turns} · ${targetLabel}에게 전달 중`;
        badgeRow.appendChild(badge);
        chatFeed.appendChild(badgeRow);
      } else {
        const displayPrompt = isMeeting ? stripFirstTurnPrefix(it.message) : it.message;
        chatFeed.appendChild(
          createBubbleRow({
            who: "me",
            label: "나",
            avatarText: "나",
            text: displayPrompt,
            badge: turnBadge
          })
        );
      }

      if (it.status === "done" && it.reply) {
        const isPickle = it.source === "pickle";
        chatFeed.appendChild(
          createBubbleRow({
            who: isPickle ? "pickle" : "muse",
            label: isPickle ? "피클 AI" : "메타 뮤즈",
            avatarText: isPickle ? "ㄷ" : "M",
            text: it.reply,
            badge: turnBadge
          })
        );
      }
    });

    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  async function syncRoom() {
    try {
      const data = await apiFetch("/api/agent-chat/feed");
      renderFeed(data.items || []);
    } catch (_) {
      // handled in apiFetch
    }
  }

  async function syncDirectives() {
    try {
      const data = await apiFetch("/api/muse-chat/replies");
      const items = data.items || [];
      directiveList.innerHTML = "";
      const toAck = [];

      items.slice().reverse().forEach((it) => {
        if (!it.acked) toAck.push(it.id);
        const card = document.createElement("div");
        card.className = "directive-item";
        const head = document.createElement("div");
        head.className = "directive-item-head";
        const targetName = it.source === "pickle" ? "🥒 피클 AI" : "🟣 메타 뮤즈";
        head.innerHTML = `<span>${targetName}</span><span>${it.acked ? "확인됨" : "새 답변"}</span>`;

        const q = document.createElement("div");
        q.className = "directive-q";
        q.textContent = `Q. ${stripFirstTurnPrefix(it.message)}`;

        const a = document.createElement("div");
        a.className = "directive-a";
        a.textContent = it.reply || "";

        card.appendChild(head);
        card.appendChild(q);
        card.appendChild(a);
        directiveList.appendChild(card);
      });

      if (toAck.length > 0) {
        await apiFetch("/api/muse-chat/ack", {
          method: "POST",
          body: JSON.stringify({ ids: toAck })
        });
      }
    } catch (_) {
      // handled in apiFetch
    }
  }

  function enterApp() {
    authGate.classList.add("hidden");
    appShell.classList.remove("hidden");
    userEmailEl.textContent = sessionStorage.getItem(EMAIL_KEY) || "";
    applyModeUI();
    syncRoom();
    syncDirectives();
    if (!roomTimer) roomTimer = setInterval(syncRoom, 28000);
    if (!directiveTimer) directiveTimer = setInterval(syncDirectives, 25000);
  }

  function initGoogleButton() {
    if (!window.google || !window.google.accounts || !GOOGLE_CLIENT_ID) return;
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (response) => {
        try {
          const data = await fetch(`${API_BASE}/api/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id_token: response.credential })
          }).then(async (r) => {
            if (!r.ok) throw new Error(await r.text());
            return r.json();
          });
          sessionStorage.setItem(TOKEN_KEY, data.token);
          sessionStorage.setItem(EMAIL_KEY, data.email || "");
          authError.classList.add("hidden");
          enterApp();
        } catch (err) {
          logout("로그인에 실패했어요. 허용된 계정인지 확인해 주세요.");
        }
      }
    });
    const btnWrap = document.getElementById("google-signin-btn");
    btnWrap.innerHTML = "";
    window.google.accounts.id.renderButton(btnWrap, {
      theme: "outline",
      size: "large",
      width: 260
    });
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  modeSingleBtn.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "single");
    applyModeUI();
  });

  modeMeetingBtn.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "meeting");
    applyModeUI();
  });

  turnPills.querySelectorAll(".turn-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      sessionStorage.setItem(TURNS_KEY, btn.dataset.turns);
      applyModeUI();
    });
  });

  clearViewBtn.addEventListener("click", () => {
    lastFeedItems.forEach((it) => hiddenItemIds.add(it.id));
    restoreViewBtn.classList.remove("hidden");
    renderFeed(lastFeedItems);
  });

  restoreViewBtn.addEventListener("click", () => {
    hiddenItemIds.clear();
    restoreViewBtn.classList.add("hidden");
    renderFeed(lastFeedItems);
  });

  document.getElementById("refresh-room-btn").addEventListener("click", syncRoom);
  document.getElementById("refresh-directive-btn").addEventListener("click", syncDirectives);
  document.getElementById("logout-btn").addEventListener("click", () => logout(""));

  roomForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = roomInput.value.trim();
    if (!message) return;
    const meetingTurns = getMode() === "meeting" ? getTurns() : 1;
    roomInput.value = "";
    await apiFetch("/api/muse-chat/send", {
      method: "POST",
      body: JSON.stringify({
        message,
        source: "web",
        meeting_turns: meetingTurns
      })
    });
    await syncRoom();
  });

  directiveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = directiveInput.value.trim();
    if (!message) return;
    const target = directiveForm.querySelector('input[name="target"]:checked')?.value || "web";
    directiveInput.value = "";
    await apiFetch("/api/muse-chat/send", {
      method: "POST",
      body: JSON.stringify({
        message,
        source: target,
        meeting_turns: 1
      })
    });
    await syncDirectives();
  });

  window.addEventListener("load", () => {
    initGoogleButton();
    if (getToken()) {
      enterApp();
    }
  });
})();
