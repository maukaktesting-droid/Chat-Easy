import {
    createClient
} from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";


/* =====================================
   SUPABASE CONFIGURATION
===================================== */

const SUPABASE_URL =
    "https://drohbcaoohuqlyjppumg.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_U8LnGGpo67FduaV_NyDyGg_V04cshe7";


const configured =
    !SUPABASE_URL.startsWith("PASTE_") &&
    !SUPABASE_ANON_KEY.startsWith("PASTE_");


const db = configured
    ? createClient(
        SUPABASE_URL,
        SUPABASE_ANON_KEY
    )
    : null;


/* =====================================
   GLOBAL VARIABLES
===================================== */

const $ = id => document.getElementById(id);

let user = null;
let profile = null;

let mode = "login";
let activePeer = null;

let channel = null;
let banTimer = null;
let refreshTimer = null;

let starting = false;


/* =====================================
   EMOJI
===================================== */

const emojis = [
    "😀", "😂", "🥹", "😍",
    "👍", "❤️", "🔥", "🎉",
    "🙏", "✨", "😎", "🤝",
    "😭", "😁", "🤣", "🥳",
    "💯", "👀", "💀", "🌸",
    "💙", "💜", "🫶", "😴",
    "🤔", "😅", "😇"
];


/* =====================================
   HELPER FUNCTIONS
===================================== */

function toast(message) {

    $("toast").textContent = message;

    $("toast").classList.add("show");

    setTimeout(() => {
        $("toast").classList.remove("show");
    }, 2600);

}


function esc(value = "") {

    return String(value).replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );

}


function initials(name = "U") {

    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(item => item[0] || "")
        .join("")
        .toUpperCase() || "U";

}


function badge(profileData) {

    if (!profileData?.is_verified) {
        return "";
    }

    const color =
        esc(profileData.verified_color || "blue");

    return `
        <span class="verified v-${color}">
            ✓
        </span>
    `;

}


function roleTag(profileData) {

    return `
        <span class="role">
            ${esc(profileData?.role || "member")}
        </span>
    `;

}


function staff() {

    return [
        "owner",
        "admin",
        "moderator"
    ].includes(profile?.role);

}


/* =====================================
   LOGIN / REGISTER
===================================== */

function setMode(value) {

    mode = value;

    document
        .querySelectorAll(".tabs button")
        .forEach(button => {

            button.classList.toggle(
                "active",
                button.dataset.tab === value
            );

        });

    $("nameField").classList.toggle(
        "hidden",
        value !== "signup"
    );

    $("authSubmit").textContent =
        value === "signup"
            ? "Buat akun"
            : "Masuk";

    $("authMessage").textContent = "";

}


document
    .querySelectorAll(".tabs button")
    .forEach(button => {

        button.onclick = () => {
            setMode(button.dataset.tab);
        };

    });


$("authForm").onsubmit = async event => {

    event.preventDefault();

    if (!configured) {

        $("authMessage").textContent =
            "Isi URL dan publishable key Supabase di JavaScript.";

        return;

    }

    const email =
        $("email").value.trim();

    const password =
        $("password").value;

    $("authSubmit").disabled = true;

    $("authMessage").textContent =
        "Memproses...";

    try {

        if (mode === "signup") {

            const display_name =
                $("displayName").value.trim();

            if (!display_name) {
                throw Error(
                    "Nama tampilan wajib diisi."
                );
            }

            const {
                data,
                error
            } = await db.auth.signUp({

                email,
                password,

                options: {
                    data: {
                        display_name
                    }
                }

            });

            if (error) {
                throw error;
            }

            if (data.session) {

                await start(data.user);

            } else {

                $("authMessage").textContent =
                    "Akun dibuat. Silakan masuk.";

            }

        } else {

            const {
                data,
                error
            } = await db.auth.signInWithPassword({

                email,
                password

            });

            if (error) {
                throw error;
            }

            await start(data.user);

        }

    } catch (error) {

        $("authMessage").textContent =
            error.message;

    } finally {

        $("authSubmit").disabled = false;

    }

};


/* =====================================
   LOAD PROFILE
===================================== */

async function loadProfile() {

    const {
        data,
        error
    } = await db
        .from("profiles")
        .select(`
            id,
            display_name,
            bio,
            is_verified,
            verified_color,
            role,
            is_banned,
            ban_reason
        `)
        .eq("id", user.id)
        .single();

    if (error) {
        throw error;
    }

    profile = data;

}


/* =====================================
   BAN SYSTEM
===================================== */

async function checkBan() {

    if (!user) {
        return;
    }

    const {
        data,
        error
    } = await db
        .from("profiles")
        .select(`
            is_banned,
            ban_reason
        `)
        .eq("id", user.id)
        .single();

    if (error) {
        return;
    }

    if (data.is_banned) {

        $("banReason").textContent =
            data.ban_reason
                ? `Alasan: ${data.ban_reason}`
                : "Hubungi admin untuk informasi lebih lanjut.";

        $("banScreen").classList.remove("hidden");

        $("messageInput").disabled = true;

    }

}


/* =====================================
   START CHAT
===================================== */

async function start(currentUser) {

    if (starting) {
        return;
    }

    starting = true;

    user = currentUser;

    try {

        await loadProfile();

        if (profile.is_banned) {

            await checkBan();

            return;

        }

        $("authView").classList.add("hidden");

        $("chatView").classList.remove("hidden");

        $("logoutBtn").classList.remove("hidden");

        $("sideAvatar").textContent =
            initials(profile.display_name);

        $("sideName").textContent =
            profile.display_name;

        $("sideRole").textContent =
            (profile.role || "member").toUpperCase();

        $("adminBtn").classList.toggle(
            "hidden",
            !staff()
        );

        $("connection").textContent = "Online";

        $("connection").classList.add("online");

        await loadUsers();

        await loadMessages();

        subscribe();

        clearInterval(banTimer);

        banTimer = setInterval(
            checkBan,
            5000
        );

        clearInterval(refreshTimer);

        refreshTimer = setInterval(() => {

            if (user) {
                loadUsers();
            }

        }, 30000);

    } catch (error) {

        toast(
            "Gagal membuka chat: " + error.message
        );

    } finally {

        starting = false;

    }

}


/* =====================================
   LOGOUT
===================================== */

async function stop() {

    clearInterval(banTimer);

    clearInterval(refreshTimer);

    if (channel) {

        await db.removeChannel(channel);

    }

    channel = null;

    user = null;
    profile = null;
    activePeer = null;

    $("chatView").classList.add("hidden");

    $("authView").classList.remove("hidden");

    $("logoutBtn").classList.add("hidden");

    $("banScreen").classList.add("hidden");

}


async function logout() {

    await db.auth.signOut();

    await stop();

}


$("logoutBtn").onclick = logout;

$("banLogout").onclick = logout;


/* =====================================
   USER LIST
===================================== */

async function loadUsers() {

    const {
        data,
        error
    } = await db
        .from("profiles")
        .select(`
            id,
            display_name,
            is_verified,
            verified_color,
            role,
            is_banned
        `)
        .neq("id", user.id)
        .order("display_name");

    if (error) {
        throw error;
    }

    $("usersList").innerHTML = "";

    (data || []).forEach(person => {

        const button =
            document.createElement("button");

        button.className =
            "user" +
            (
                activePeer === person.id
                    ? " active"
                    : ""
            );

        button.innerHTML = `
            <span class="ico">
                ${esc(initials(person.display_name))}
            </span>

            <span>
                <b>
                    ${esc(person.display_name)}
                    ${badge(person)}
                </b>

                <small>
                    ${
                        person.is_banned
                            ? "Dibanned"
                            : esc(person.role || "member")
                    }
                </small>
            </span>
        `;

        button.onclick = () => {
            openDM(person);
        };

        $("usersList").appendChild(button);

    });

}


/* =====================================
   PRIVATE CHAT
===================================== */

function openDM(person) {

    activePeer = person.id;

    $("publicBtn").classList.remove("active");

    $("chatTitle").textContent =
        person.display_name;

    $("chatSubtitle").textContent =
        "Percakapan pribadi · " +
        (person.role || "member");

    loadUsers();

    loadMessages();

}


/* =====================================
   PUBLIC CHAT
===================================== */

$("publicBtn").onclick = () => {

    activePeer = null;

    $("publicBtn").classList.add("active");

    $("chatTitle").textContent =
        "Ruang publik";

    $("chatSubtitle").textContent =
        "Obrolan umum Easy Chat";

    loadUsers();

    loadMessages();

};


/* =====================================
   MESSAGE QUERY
===================================== */

function queryMessages() {

    let query = db
        .from("messages")
        .select(`
            id,
            user_id,
            recipient_id,
            body,
            created_at,
            read_at,
            profiles!messages_user_id_fkey(
                display_name,
                is_verified,
                verified_color,
                role
            )
        `);

    if (activePeer) {

        query = query.or(
            `
            and(
                user_id.eq.${user.id},
                recipient_id.eq.${activePeer}
            ),
            and(
                user_id.eq.${activePeer},
                recipient_id.eq.${user.id}
            )
            `
        );

    } else {

        query = query.is(
            "recipient_id",
            null
        );

    }

    return query
        .order("created_at", {
            ascending: true
        })
        .limit(200);

}


/* =====================================
   LOAD MESSAGES
===================================== */

async function loadMessages() {

    if (!user) {
        return;
    }

    const {
        data,
        error
    } = await queryMessages();

    if (error) {

        $("messages").innerHTML = `
            <div class="empty">
                Gagal memuat pesan:
                ${esc(error.message)}
            </div>
        `;

        return;

    }

    $("messages").innerHTML = "";

    if (!data?.length) {

        $("messages").innerHTML = `
            <div class="empty">
                ✦
                <br><br>
                Belum ada pesan.
                Mulai percakapan!
            </div>
        `;

        return;

    }

    data.forEach(message => {
        renderMessage(message);
    });

    $("messages").scrollTop =
        $("messages").scrollHeight;

    markRead(data);

}


/* =====================================
   RENDER MESSAGE
===================================== */

function renderMessage(message) {

    if ($("msg-" + message.id)) {
        return;
    }

    const person =
        message.profiles || {};

    const mine =
        message.user_id === user.id;

    const wrapper =
        document.createElement("article");

    wrapper.id =
        "msg-" + message.id;

    wrapper.className =
        "msg" + (mine ? " mine" : "");

    wrapper.innerHTML = `

        <div class="avatar">
            ${esc(initials(person.display_name || "Pengguna"))}
        </div>

        <div class="msgbody">

            <div class="meta">

                <b>
                    ${esc(person.display_name || "Pengguna")}
                </b>

                ${badge(person)}

                ${roleTag(person)}

                <time>
                    ${
                        new Date(
                            message.created_at
                        ).toLocaleTimeString(
                            "id-ID",
                            {
                                hour: "2-digit",
                                minute: "2-digit"
                            }
                        )
                    }
                </time>

            </div>

            <div class="bubble">
                ${esc(message.body || "")}
            </div>

            ${
                mine && activePeer
                    ? `
                        <div
                            class="receipt"
                            id="receipt-${message.id}"
                        >
                            ${
                                message.read_at
                                    ? "✓✓ Dibaca"
                                    : "✓ Terkirim"
                            }
                        </div>
                    `
                    : ""
            }

        </div>

    `;

    $("messages").appendChild(wrapper);

}


/* =====================================
   READ RECEIPT
===================================== */

async function markRead(messages) {

    const ids = messages

        .filter(message => {

            return (
                message.user_id !== user.id &&
                message.recipient_id === user.id &&
                !message.read_at
            );

        })

        .map(message => message.id);


    if (!ids.length) {
        return;
    }

    const {
        error
    } = await db
        .from("messages")
        .update({
            read_at: new Date().toISOString()
        })
        .in("id", ids);

    if (error) {

        console.warn(
            "Read receipt:",
            error.message
        );

    }

}


/* =====================================
   REALTIME
===================================== */

function subscribe() {

    if (channel) {
        db.removeChannel(channel);
    }

    channel = db
        .channel("easy-chat-live")

        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "messages"
            },
            () => {
                loadMessages();
            }
        )

        .on(
            "postgres_changes",
            {
                event: "UPDATE",
                schema: "public",
                table: "profiles",
                filter: `id=eq.${user.id}`
            },
            async () => {
                await checkBan();
            }
        )

        .subscribe(status => {

            $("connection").textContent =
                status === "SUBSCRIBED"
                    ? "Online"
                    : "Connecting";

        });

}


/* =====================================
   SEND MESSAGE
===================================== */

$("composer").onsubmit = async event => {

    event.preventDefault();

    const body =
        $("messageInput").value.trim();

    if (!body || !user) {
        return;
    }

    const {
        data: ban
    } = await db
        .from("profiles")
        .select("is_banned")
        .eq("id", user.id)
        .single();

    if (ban?.is_banned) {

        await checkBan();

        return;

    }

    const row = {
        user_id: user.id,
        body
    };

    if (activePeer) {
        row.recipient_id = activePeer;
    }

    const {
        error
    } = await db
        .from("messages")
        .insert(row);

    if (error) {

        toast(error.message);

    } else {

        $("messageInput").value = "";

    }

};


/* =====================================
   EMOJI PICKER
===================================== */

$("emojiPicker").innerHTML =
    emojis.map(emoji => {

        return `
            <button type="button">
                ${emoji}
            </button>
        `;

    }).join("");


$("emojiBtn").onclick = () => {

    $("emojiPicker").classList.toggle("hidden");

};


$("emojiPicker").onclick = event => {

    if (event.target.tagName === "BUTTON") {

        $("messageInput").value +=
            event.target.textContent;

        $("messageInput").focus();

    }

};


document.addEventListener("click", event => {

    if (
        !event.target.closest("#emojiPicker") &&
        !event.target.closest("#emojiBtn")
    ) {

        $("emojiPicker").classList.add("hidden");

    }

});


/* =====================================
   PROFILE
===================================== */

function openProfile() {

    $("profileName").value =
        profile.display_name || "";

    $("profileBio").value =
        profile.bio || "";

    $("profileMessage").textContent = "";

    $("profileDialog").showModal();

}


$("profileBtn").onclick = openProfile;

$("editProfileBtn").onclick = openProfile;


document
    .querySelectorAll("[data-close]")
    .forEach(button => {

        button.onclick = () => {
            $("profileDialog").close();
        };

    });


$("profileForm").onsubmit = async event => {

    event.preventDefault();

    const {
        error
    } = await db.rpc(
        "update_my_profile",
        {
            p_display_name:
                $("profileName").value.trim(),

            p_bio:
                $("profileBio").value.trim()
        }
    );

    if (error) {

        $("profileMessage").textContent =
            error.message;

        return;

    }

    await loadProfile();

    $("sideName").textContent =
        profile.display_name;

    $("profileDialog").close();

    toast("Profil diperbarui");

};


/* =====================================
   ADMIN PANEL
===================================== */

$("adminBtn").onclick = async () => {

    await loadAdmin();

    $("adminDialog").showModal();

};


document
    .querySelector("[data-admin-close]")
    .onclick = () => {

        $("adminDialog").close();

    };


/* =====================================
   LOAD ADMIN DATA
===================================== */

async function loadAdmin() {

    if (!staff()) {
        return;
    }

    const {
        data,
        error
    } = await db
        .from("profiles")
        .select(`
            id,
            display_name,
            role,
            is_verified,
            verified_color,
            is_banned
        `)
        .order("display_name");

    if (error) {

        $("adminNotice").textContent =
            error.message;

        return;

    }

    $("adminRows").innerHTML =
        (data || []).map(person => {

            return `

                <tr>

                    <td>

                        <b>
                            ${esc(person.display_name)}
                        </b>

                        <br>

                        <small class="muted">
                            ${esc(person.id.slice(0, 8))}...
                        </small>

                    </td>


                    <td>

                        <select data-role="${person.id}">

                            <option
                                ${person.role === "member" ? "selected" : ""}
                            >
                                member
                            </option>

                            <option
                                ${person.role === "moderator" ? "selected" : ""}
                            >
                                moderator
                            </option>

                            <option
                                ${person.role === "admin" ? "selected" : ""}
                            >
                                admin
                            </option>

                        </select>

                    </td>


                    <td>

                        <select data-verified="${person.id}">

                            <option
                                value="off"
                                ${!person.is_verified ? "selected" : ""}
                            >
                                Off
                            </option>

                            <option value="blue">
                                Biru
                            </option>

                            <option value="red">
                                Merah
                            </option>

                            <option value="green">
                                Hijau
                            </option>

                            <option value="gold">
                                Emas
                            </option>

                            <option value="purple">
                                Ungu
                            </option>

                            <option value="cyan">
                                Cyan
                            </option>

                        </select>

                    </td>


                    <td>

                        ${
                            person.is_banned
                                ? "⛔ Ban"
                                : "Aktif"
                        }

                    </td>


                    <td>

                        <div class="admin-actions">

                            <button
                                class="btn small"
                                data-save="${person.id}"
                            >
                                Simpan
                            </button>

                            <button
                                class="btn small ${
                                    person.is_banned
                                        ? ""
                                        : "danger"
                                }"
                                data-ban="${person.id}"
                                data-state="${
                                    person.is_banned ? "1" : "0"
                                }"
                            >

                                ${
                                    person.is_banned
                                        ? "Unban"
                                        : "Ban"
                                }

                            </button>

                        </div>

                    </td>

                </tr>

            `;

        }).join("");


    /* SAVE ROLE AND VERIFIED */

    $("adminRows")
        .querySelectorAll("[data-save]")
        .forEach(button => {

            button.onclick = async () => {

                const id =
                    button.dataset.save;

                const role =
                    $(`[data-role="${id}"]`).value;

                const verified =
                    $(`[data-verified="${id}"]`).value;

                const {
                    error
                } = await db.rpc(
                    "admin_update_profile",
                    {
                        p_user_id: id,

                        p_role: role,

                        p_verified:
                            verified !== "off",

                        p_verified_color:
                            verified === "off"
                                ? "blue"
                                : verified
                    }
                );

                $("adminNotice").textContent =
                    error
                        ? error.message
                        : "Perubahan disimpan.";

                if (!error) {
                    await loadAdmin();
                }

            };

        });


    /* BAN AND UNBAN */

    $("adminRows")
        .querySelectorAll("[data-ban]")
        .forEach(button => {

            button.onclick = async () => {

                const id =
                    button.dataset.ban;

                const ban =
                    button.dataset.state !== "1";

                const reason = ban
                    ? (
                        prompt(
                            "Alasan ban:",
                            "Melanggar aturan chat"
                        ) || "Melanggar aturan chat"
                    )
                    : "";

                if (
                    ban &&
                    !confirm("Ban akun ini sekarang?")
                ) {
                    return;
                }

                const {
                    error
                } = await db.rpc(
                    "admin_set_ban",
                    {
                        p_user_id: id,
                        p_banned: ban,
                        p_reason: reason
                    }
                );

                $("adminNotice").textContent =
                    error
                        ? error.message
                        : (
                            ban
                                ? "Akun berhasil dibanned."
                                : "Akun berhasil di-unban."
                        );

                if (!error) {
                    await loadAdmin();
                }

            };

        });

}


/* =====================================
   INITIALIZE APP
===================================== */

if (!configured) {

    $("connection").textContent =
        "Setup required";

    $("authMessage").textContent =
        "Konfigurasi Supabase diperlukan.";

} else {

    db.auth.getSession().then(({ data }) => {

        if (data.session) {
            start(data.session.user);
        }

    });


    db.auth.onAuthStateChange(
        (_event, session) => {

            if (session?.user && !user) {

                start(session.user);

            } else if (!session && user) {

                stop();

            }

        }
    );

}
