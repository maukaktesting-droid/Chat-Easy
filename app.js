
const SUPABASE_URL = "https://drohbcaoohuqlyjppumg.supabase.co";
const SUPABASE_KEY = "sb_publishable_U8LnGGpo67FduaV_NyDyGg_V04cshe7";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const $ = id => document.getElementById(id);

let currentUser = null;
let myProfile = null;
let currentRoom = "public";
let currentDM = null;
let messageChannel = null;
let profileChannel = null;
let banTimer = null;
let loadingMessages = false;

function notify(message) {
  const box = $("notice");

  box.textContent = message;
  box.classList.remove("hidden");

  setTimeout(() => {
    box.classList.add("hidden");
  }, 3500);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function isStaff() {
  return ["owner", "admin", "moderator"].includes(
    myProfile?.role
  );
}

function isAdmin() {
  return ["owner", "admin"].includes(
    myProfile?.role
  );
}

function verifiedBadge(profile) {
  if (!profile?.is_verified) return "";

  const color = profile.verified_color || "blue";

  const allowed = [
    "blue",
    "red",
    "green",
    "gold",
    "purple",
    "cyan"
  ];

  const safeColor = allowed.includes(color)
    ? color
    : "blue";

  return `
    <span class="badge ${safeColor}">
      ✔ Verified
    </span>
  `;
}

function roleName(role) {
  const names = {
    owner: "Owner",
    admin: "Admin",
    moderator: "Moderator",
    member: "Member"
  };

  return names[role] || "Member";
}

async function loadProfile() {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (error) {
    throw error;
  }

  myProfile = data;

  if (myProfile.is_banned) {
    showBanned(myProfile.ban_reason);
    return false;
  }

  $("myName").textContent =
    myProfile.display_name || "Pengguna";

  $("myRole").textContent =
    roleName(myProfile.role);

  $("adminBtn").classList.toggle(
    "hidden",
    !isStaff()
  );

  return true;
}

function showBanned(reason) {
  $("bannedScreen").classList.remove("hidden");

  $("banReason").textContent =
    reason || "Akun kamu telah dibanned oleh staf.";

  $("composer").classList.add("hidden");
  $("emojiRow").classList.add("hidden");
}

async function checkBanStatus() {
  if (!currentUser) return;

  const { data, error } = await db
    .from("profiles")
    .select("is_banned,ban_reason")
    .eq("id", currentUser.id)
    .single();

  if (error || !data) return;

  if (data.is_banned) {
    showBanned(data.ban_reason);
    notify("Akun kamu telah dibanned.");
  }
}

async function loadMessages() {
  if (loadingMessages || !currentUser) return;

  loadingMessages = true;

  let query = db
    .from("messages")
    .select(`
      id,
      user_id,
      recipient_id,
      body,
      created_at,
      read_at,
      profiles!messages_user_id_fkey (
        display_name,
        role,
        is_verified,
        verified_color
      )
    `)
    .order("created_at", { ascending: true })
    .limit(150);

  if (currentRoom === "public") {
    query = query.is("recipient_id", null);
  } else {
    query = query
      .not("recipient_id", "is", null)
      .or(
        `and(user_id.eq.${currentUser.id}),and(recipient_id.eq.${currentUser.id})`
      );
  }

  const { data, error } = await query;

  loadingMessages = false;

  if (error) {
    console.error(error);
    notify("Gagal memuat pesan: " + error.message);
    return;
  }

  let rows = data || [];

  if (currentRoom === "dm" && currentDM) {
    rows = rows.filter(message => {
      return (
        message.user_id === currentDM ||
        message.recipient_id === currentDM
      );
    });
  }

  renderMessages(rows);

  if (currentRoom === "dm") {
    markMessagesRead(rows);
  }
}

function renderMessages(messages) {
  const list = $("messageList");

  list.innerHTML = "";

  messages.forEach(message => {
    const mine = message.user_id === currentUser.id;
    const profile = message.profiles || {};

    const time = new Date(
      message.created_at
    ).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit"
    });

    const readStatus = mine
      ? (
        message.read_at
          ? "✓✓ Dibaca"
          : "✓ Terkirim"
      )
      : "";

    const item = document.createElement("div");

    item.className =
      "message" + (mine ? " mine" : "");

    item.innerHTML = `
      <div class="message-head">
        ${escapeHTML(profile.display_name || "Pengguna")}
        ${verifiedBadge(profile)}
        ${mine ? "" : ""}
      </div>

      <div class="message-body">
        ${escapeHTML(message.body)}
      </div>

      <div class="message-time">
        ${time} ${readStatus}
      </div>
    `;

    list.appendChild(item);
  });

  list.scrollTop = list.scrollHeight;
}

async function markMessagesRead(messages) {
  const unread = messages
    .filter(message =>
      message.recipient_id === currentUser.id &&
      !message.read_at
    )
    .map(message => message.id);

  if (!unread.length) return;

  const { error } = await db
    .from("messages")
    .update({
      read_at: new Date().toISOString()
    })
    .in("id", unread);

  if (error) {
    console.error(error);
  }
}

async function sendMessage(event) {
  event.preventDefault();

  if (!currentUser || myProfile?.is_banned) {
    showBanned(myProfile?.ban_reason);
    return;
  }

  const input = $("messageInput");
  const body = input.value.trim();

  if (!body) return;

  const payload = {
    user_id: currentUser.id,
    body
  };

  if (currentRoom === "dm") {
    if (!currentDM) {
      notify("Pilih pengguna DM terlebih dahulu.");
      return;
    }

    payload.recipient_id = currentDM;
  } else {
    payload.recipient_id = null;
  }

  const { error } = await db
    .from("messages")
    .insert(payload);

  if (error) {
    notify("Pesan gagal dikirim: " + error.message);
    return;
  }

  input.value = "";

  await loadMessages();
}

function subscribeMessages() {
  if (messageChannel) {
    db.removeChannel(messageChannel);
  }

  messageChannel = db
    .channel("easy-chat-messages-" + Date.now())
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages"
      },
      async payload => {
        if (
          payload.eventType === "INSERT" &&
          payload.new.user_id !== currentUser.id
        ) {
          if (
            payload.new.recipient_id === currentUser.id ||
            payload.new.recipient_id === null
          ) {
            notify("Pesan baru masuk.");
          }
        }

        await loadMessages();
      }
    )
    .subscribe();
}

function subscribeProfile() {
  if (profileChannel) {
    db.removeChannel(profileChannel);
  }

  profileChannel = db
    .channel("my-profile-" + currentUser.id)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "profiles",
        filter: "id=eq." + currentUser.id
      },
      payload => {
        const updated = payload.new;

        if (updated.is_banned) {
          showBanned(updated.ban_reason);
          notify("Akun kamu telah dibanned.");
        } else {
          notify("Profil akun diperbarui.");
        }
      }
    )
    .subscribe();
}

async function openPublicChat() {
  currentRoom = "public";
  currentDM = null;

  $("roomTitle").textContent = "Chat Publik";
  $("roomSubtitle").textContent = "Ruang obrolan umum";

  $("publicBtn").classList.add("active");
  $("dmBtn").classList.remove("active");
  $("adminBtn").classList.remove("active");

  $("adminPanel").classList.add("hidden");
  $("chatPanel").classList.remove("hidden");
  $("composer").classList.remove("hidden");
  $("emojiRow").classList.remove("hidden");

  await loadMessages();
}

async function openDM() {
  const target = prompt(
    "Masukkan UID pengguna yang ingin kamu chat:"
  );

  if (!target) return;

  const uid = target.trim();

  if (uid === currentUser.id) {
    notify("Kamu tidak bisa DM diri sendiri.");
    return;
  }

  const { data, error } = await db
    .from("profiles")
    .select("id,display_name")
    .eq("id", uid)
    .maybeSingle();

  if (error || !data) {
    notify("Pengguna tidak ditemukan.");
    return;
  }

  currentRoom = "dm";
  currentDM = data.id;

  $("roomTitle").textContent =
    "DM: " + data.display_name;

  $("roomSubtitle").textContent =
    "Pesan pribadi";

  $("publicBtn").classList.remove("active");
  $("dmBtn").classList.add("active");

  $("adminPanel").classList.add("hidden");
  $("chatPanel").classList.remove("hidden");
  $("composer").classList.remove("hidden");
  $("emojiRow").classList.remove("hidden");

  await loadMessages();
}

async function openAdminPanel() {
  if (!isStaff()) {
    notify("Kamu tidak memiliki akses admin.");
    return;
  }

  $("adminPanel").classList.remove("hidden");
  $("chatPanel").classList.add("hidden");
  $("composer").classList.add("hidden");
  $("emojiRow").classList.add("hidden");

  $("adminBtn").classList.add("active");
  $("publicBtn").classList.remove("active");
  $("dmBtn").classList.remove("active");
}

async function searchUsers() {
  if (!isStaff()) return;

  const term = $("userSearch").value.trim();

  if (!term) {
    notify("Masukkan nama atau UID.");
    return;
  }

  let query = db
    .from("profiles")
    .select(`
      id,
      display_name,
      role,
      is_verified,
      verified_color,
      is_banned,
      ban_reason
    `)
    .limit(30);

  if (
    /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(term)
  ) {
    query = query.eq("id", term);
  } else {
    query = query.ilike("display_name", "%" + term + "%");
  }

  const { data, error } = await query;

  if (error) {
    notify("Pencarian gagal: " + error.message);
    return;
  }

  const results = $("adminResults");

  results.innerHTML = "";

  if (!data.length) {
    results.textContent = "Pengguna tidak ditemukan.";
    return;
  }

  data.forEach(user => {
    const card = document.createElement("div");

    card.className = "admin-card";

    const canManageRole =
      myProfile.role === "owner" ||
      myProfile.role === "admin";

    const roleOptions = [
      "member",
      "moderator",
      "admin",
      "owner"
    ];

    card.innerHTML = `
      <strong>${escapeHTML(user.display_name)}</strong>
      ${verifiedBadge(user)}

      <p class="muted" style="margin-top:7px">
        UID: ${escapeHTML(user.id)}
      </p>

      <p class="muted">
        Role: ${escapeHTML(roleName(user.role))}
      </p>

      <p class="muted">
        Status: ${user.is_banned ? "Banned" : "Aktif"}
      </p>

      <div class="admin-actions">
        <button
          class="success"
          data-action="verify"
          data-id="${user.id}">
          ${user.is_verified ? "Cabut Verified" : "Beri Verified"}
        </button>

        <button
          data-action="ban"
          data-id="${user.id}">
          ${user.is_banned ? "Unban" : "Ban"}
        </button>

        <button
          data-action="dm"
          data-id="${user.id}">
          Buka DM
        </button>
      </div>

      ${
        canManageRole
          ? `
            <select data-role="${user.id}">
              ${roleOptions.map(role => `
                <option
                  value="${role}"
                  ${role === user.role ? "selected" : ""}>
                  ${roleName(role)}
                </option>
              `).join("")}
            </select>

            <select data-color="${user.id}">
              <option value="blue">Biru</option>
              <option value="red">Merah</option>
              <option value="green">Hijau</option>
              <option value="gold">Emas</option>
              <option value="purple">Ungu</option>
              <option value="cyan">Cyan</option>
            </select>

            <button
              data-action="save-role"
              data-id="${user.id}">
              Simpan Role
            </button>
          `
          : ""
      }
    `;

    results.appendChild(card);
  });
}

async function adminAction(action, userId, card) {
  if (!isStaff()) return;

  if (userId === currentUser.id) {
    notify("Aksi terhadap akun sendiri tidak diizinkan.");
    return;
  }

  const { data: target, error: targetError } = await db
    .from("profiles")
    .select("id,role,is_banned,is_verified")
    .eq("id", userId)
    .single();

  if (targetError || !target) {
    notify("Data pengguna tidak ditemukan.");
    return;
  }

  if (
    target.role === "owner" &&
    myProfile.role !== "owner"
  ) {
    notify("Hanya Owner yang dapat mengelola Owner.");
    return;
  }

  if (action === "verify") {
    const colorSelect = card.querySelector(
      `[data-color="${userId}"]`
    );

    const color = colorSelect
      ? colorSelect.value
      : "blue";

    const { error } = await db.rpc(
      "admin_update_profile",
      {
        target_id: userId,
        new_role: null,
        new_verified: !target.is_verified,
        new_color: color
      }
    );

    if (error) {
      notify("Gagal mengubah verified: " + error.message);
      return;
    }

    notify("Status verified diperbarui.");
    await searchUsers();
  }

  if (action === "ban") {
    let reason = "";

    if (!target.is_banned) {
      reason = prompt("Alasan ban pengguna:");

      if (reason === null) return;
    }

    const { error } = await db.rpc(
      "admin_set_ban",
      {
        target_id: userId,
        should_ban: !target.is_banned,
        reason_text: reason
      }
    );

    if (error) {
      notify("Gagal mengubah ban: " + error.message);
      return;
    }

    notify(
      target.is_banned
        ? "Pengguna berhasil di-unban."
        : "Pengguna berhasil dibanned."
    );

    await searchUsers();
  }

  if (action === "save-role") {
    if (!isAdmin()) {
      notify("Hanya Owner dan Admin yang dapat mengubah role.");
      return;
    }

    const roleSelect = card.querySelector(
      `[data-role="${userId}"]`
    );

    const newRole = roleSelect.value;

    const { error } = await db.rpc(
      "admin_update_profile",
      {
        target_id: userId,
        new_role: newRole,
        new_verified: null,
        new_color: null
      }
    );

    if (error) {
      notify("Gagal mengubah role: " + error.message);
      return;
    }

    notify("Role berhasil diperbarui.");
    await searchUsers();
  }

  if (action === "dm") {
    currentRoom = "dm";
    currentDM = userId;

    const { data } = await db
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .single();

    $("roomTitle").textContent =
      "DM: " + (data?.display_name || "Pengguna");

    $("roomSubtitle").textContent = "Pesan pribadi";

    $("adminPanel").classList.add("hidden");
    $("chatPanel").classList.remove("hidden");
    $("composer").classList.remove("hidden");
    $("emojiRow").classList.remove("hidden");

    await loadMessages();
  }
}

$("adminResults").addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");

  if (!button) return;

  const action = button.dataset.action;
  const userId = button.dataset.id;
  const card = button.closest(".admin-card");

  adminAction(action, userId, card);
});

async function login() {
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    $("authStatus").textContent =
      "Email dan password wajib diisi.";
    return;
  }

  $("authStatus").textContent = "Sedang masuk...";

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    $("authStatus").textContent = error.message;
  }
}

async function register() {
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    $("authStatus").textContent =
      "Email dan password wajib diisi.";
    return;
  }

  if (password.length < 6) {
    $("authStatus").textContent =
      "Password minimal 6 karakter.";
    return;
  }

  const name = prompt("Masukkan nama tampilan:");

  if (!name || !name.trim()) return;

  $("authStatus").textContent = "Membuat akun...";

  const { error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: name.trim()
      }
    }
  });

  if (error) {
    $("authStatus").textContent = error.message;
    return;
  }

  $("authStatus").textContent =
    "Pendaftaran berhasil. Jika konfirmasi email dimatikan di Supabase, silakan masuk.";
}

async function logout() {
  await db.auth.signOut();
  location.reload();
}

async function startApp(user) {
  currentUser = user;

  try {
    const allowed = await loadProfile();

    if (!allowed) return;

    $("authPage").classList.add("hidden");
    $("appPage").classList.remove("hidden");

    await openPublicChat();

    subscribeMessages();
    subscribeProfile();

    banTimer = setInterval(checkBanStatus, 10000);
  } catch (error) {
    console.error(error);
    $("authStatus").textContent =
      "Profil gagal dimuat: " + error.message;
  }
}

$("loginBtn").addEventListener("click", login);
$("registerBtn").addEventListener("click", register);
$("logoutBtn").addEventListener("click", logout);
$("bannedLogout").addEventListener("click", logout);

$("composer").addEventListener("submit", sendMessage);

$("publicBtn").addEventListener("click", openPublicChat);
$("dmBtn").addEventListener("click", openDM);
$("newDmBtn").addEventListener("click", openDM);

$("adminBtn").addEventListener("click", openAdminPanel);
$("searchBtn").addEventListener("click", searchUsers);

$("emojiRow").addEventListener("click", event => {
  const button = event.target.closest(".emoji-btn");

  if (!button) return;

  const input = $("messageInput");

  input.value += button.textContent;
  input.focus();
});

db.auth.getSession().then(({ data }) => {
  if (data.session?.user) {
    startApp(data.session.user);
  }
});

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_IN" && session?.user) {
    startApp(session.user);
  }
});
