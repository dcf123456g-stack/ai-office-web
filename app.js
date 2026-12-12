(function () {
  const cfg = window.AI_OFFICE_CONFIG || {};
  const API_BASE = (cfg.API_BASE || "").replace(/\/+$/, "");
  const GOOGLE_CLIENT_ID = cfg.GOOGLE_CLIENT_ID || "";

  const TOKEN_KEY = "ai_office_session_token";
  const EMAIL_KEY = "ai_office_user_email";
  const MODE_KEY = "ai_office_room_mode";
  const TURNS_KEY = "ai_office_meeting_turns";
  const TARGET_KEY = "ai_office_single_target";
  const PARTY_KEY = "ai_office_meeting_party";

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
  const targetPills = document.getElementById("target-pills");
  const partyPills = document.getElementById("party-pills");
  const modeGuide = document.getElementById("mode-guide");
  const clearViewBtn = document.getElementById("clear-view-btn");
  const restoreViewBtn = document.getElementById("restore-view-btn");
  const roomSendBtn = document.getElementById("room-send-btn");

  const directiveForm = document.getElementById("directive-form");
  const directiveInput = document.getElementById("directive-input");
  const directiveList = document.getElementById("directive-list");

  let roomTimer = null;
  let directiveTimer = null;
  let hiddenItemIds = new Set();
  let lastFeedItems = [];

  // Login session is kept in localStorage so closing Safari tabs (or the home-screen
  // app) and reopening it later stays signed in. Values left in sessionStorage by the
  // older build are migrated on first read and then removed.
  function readSessionValue(key) {
    let stored = "";
    try {
      stored = localStorage.getItem(key) || "";
    } catch (_) {
      stored = "";
    }
    if (stored) return stored;

    let legacy = "";
    try {
      legacy = sessionStorage.getItem(key) || "";
    } catch (_) {
      legacy = "";
    }
    if (legacy) {
      writeSessionValue(key, legacy);
      try {
        sessionStorage.removeItem(key);
      } catch (_) {
        // ignore storage errors (private mode, quota)
      }
    }
    return legacy;
  }

  function writeSessionValue(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {
      // ignore storage errors so the app still works without persistence
    }
  }

  function clearSessionValues() {
    [TOKEN_KEY, EMAIL_KEY].forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch (_) {
        // ignore
      }
      try {
        sessionStorage.removeItem(key);
      } catch (_) {
        // ignore
      }
    });
  }

  function saveSession(token, email) {
    writeSessionValue(TOKEN_KEY, token || "");
    writeSessionValue(EMAIL_KEY, email || "");
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(EMAIL_KEY);
    } catch (_) {
      // ignore
    }
  }

  function getToken() {
    return readSessionValue(TOKEN_KEY) || "";
  }

  function logout(reason) {
    clearSessionValues();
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

  function getSingleTarget() {
    const stored = sessionStorage.getItem(TARGET_KEY) || "pickle";
    return ["pickle", "web", "gemini", "groq"].includes(stored) ? stored : "pickle";
  }

  function getParty() {
    const parsed = parseInt(sessionStorage.getItem(PARTY_KEY) || "4", 10);
    return [2, 3, 4].includes(parsed) ? parsed : 4;
  }

  const SPEAKERS = {
    muse: { who: "muse", label: "뮤즈(돌쇠2)", avatar: "M" },
    pickle: { who: "pickle", label: "피클(돌쇠1)", avatar: "ㄷ" },
    gemini: { who: "gemini", label: "✨ 제미나이(돌쇠3)", avatar: "✨" },
    groq: { who: "groq", label: "⚡ 그록(돌쇠4)", avatar: "⚡" }
  };

  const TARGET_LABELS = {
    web: "뮤즈(돌쇠2)",
    pickle: "🥒 피클(돌쇠1)",
    gemini: "✨ 제미나이(돌쇠3)",
    groq: "⚡ 그록(돌쇠4)"
  };

  const TARGET_NAMES = {
    web: "뮤즈(돌쇠2)",
    pickle: "피클(돌쇠1)",
    gemini: "제미나이(돌쇠3)",
    groq: "그록(돌쇠4)"
  };

  const PARTY_LABELS = {
    2: "피클(돌쇠1) · 뮤즈(돌쇠2)",
    3: "피클(돌쇠1) · 뮤즈(돌쇠2) · 제미나이(돌쇠3)",
    4: "피클(돌쇠1) · 뮤즈(돌쇠2) · 제미나이(돌쇠3) · 그록(돌쇠4)"
  };

  function speakerFor(source) {
    if (source === "pickle") return SPEAKERS.pickle;
    if (source === "gemini") return SPEAKERS.gemini;
    if (source === "groq") return SPEAKERS.groq;
    return SPEAKERS.muse;
  }

  function meetingParticipants(party) {
    if (party === 4) return ["agent-room", "pickle", "gemini", "groq"];
    if (party === 3) return ["agent-room", "pickle", "gemini"];
    return ["agent-room", "pickle"];
  }

  function isServerAgent(source) {
    return source === "gemini" || source === "groq";
  }

  function applyModeUI() {
    const mode = getMode();
    const turns = getTurns();
    const party = getParty();
    if (mode === "meeting") {
      modeSingleBtn.classList.remove("active");
      modeMeetingBtn.classList.add("active");
      targetPills.classList.add("hidden");
      partyPills.classList.remove("hidden");
      turnPills.classList.remove("hidden");
      partyPills.querySelectorAll(".turn-pill").forEach((btn) => {
        btn.classList.toggle("active", parseInt(btn.dataset.party, 10) === party);
      });
      turnPills.querySelectorAll(".turn-pill").forEach((btn) => {
        btn.classList.toggle("active", parseInt(btn.dataset.turns, 10) === turns);
      });
      const partyLabel = PARTY_LABELS[party] || PARTY_LABELS[3];
      modeGuide.textContent = `자동 회의 모드: ${partyLabel}가 ${turns}턴 동안 이어서 논의해요.`;
      roomInput.placeholder = `자동 회의 주제 입력 (${party}인 ${turns}턴 진행)...`;
    } else {
      modeSingleBtn.classList.add("active");
      modeMeetingBtn.classList.remove("active");
      targetPills.classList.remove("hidden");
      partyPills.classList.add("hidden");
      turnPills.classList.add("hidden");
      const target = getSingleTarget();
      targetPills.querySelectorAll(".turn-pill").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.target === target);
      });
      const targetLabel = TARGET_LABELS[target] || TARGET_LABELS.web;
      const targetName = TARGET_NAMES[target] || TARGET_NAMES.web;
      modeGuide.textContent = `1회 질문 모드: ${targetLabel}에게 바로 1회 답변을 받아요.`;
      roomInput.placeholder = `${targetName}에게 1회 질문 보내기...`;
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
        const targetLabel = speakerFor(it.source).label;
        const badgeRow = document.createElement("div");
        badgeRow.className = "relay-badge-row";
        const badge = document.createElement("span");
        badge.className = `relay-badge${it.source === "gemini" ? " gemini" : it.source === "groq" ? " groq" : ""}`;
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
        const speaker = speakerFor(it.source);
        chatFeed.appendChild(
          createBubbleRow({
            who: speaker.who,
            label: speaker.label,
            avatarText: speaker.avatar,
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
        const targetName =
          it.source === "pickle"
            ? "🥒 피클(돌쇠1)"
            : it.source === "gemini"
            ? "✨ 제미나이(돌쇠3)"
            : it.source === "groq"
            ? "⚡ 그록(돌쇠4)"
            : "🟣 뮤즈(돌쇠2)";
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
    userEmailEl.textContent = readSessionValue(EMAIL_KEY) || "";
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
          saveSession(data.token, data.email || "");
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

  targetPills.querySelectorAll(".turn-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      sessionStorage.setItem(TARGET_KEY, btn.dataset.target);
      applyModeUI();
    });
  });

  partyPills.querySelectorAll(".turn-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      sessionStorage.setItem(PARTY_KEY, btn.dataset.party);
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
    const mode = getMode();
    const payload = { message };
    if (mode === "meeting") {
      payload.source = "web";
      payload.meeting_turns = getTurns();
      payload.participants = meetingParticipants(getParty());
    } else {
      payload.source = getSingleTarget();
      payload.meeting_turns = 1;
    }
    roomInput.value = "";
    const originalLabel = roomSendBtn.textContent;
    roomSendBtn.disabled = true;
    if (mode !== "meeting" && isServerAgent(payload.source)) {
      roomSendBtn.textContent = "응답 중...";
    }
    try {
      await apiFetch("/api/muse-chat/send", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      await syncRoom();
    } catch (err) {
      roomInput.value = message;
    } finally {
      roomSendBtn.disabled = false;
      roomSendBtn.textContent = originalLabel;
    }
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
