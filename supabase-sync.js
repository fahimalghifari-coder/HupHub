(function () {
    var SUPABASE_URL = "https://xqqtmobokznusgzaccas.supabase.co";
    var SUPABASE_PUBLISHABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhxcXRtb2Jva3pudXNnemFjY2FzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Mjg0MTQsImV4cCI6MjExMjMwNDQxNH0.3Qo_uLeRZ1d7KMs5yyp25Xq8baT1wxwxg1N7YpBGE6U";

    function isConfigured() {
        return (
            Boolean(SUPABASE_URL) &&
            Boolean(SUPABASE_PUBLISHABLE_KEY) &&
            SUPABASE_PUBLISHABLE_KEY.indexOf("YOUR-PUBLISHABLE-KEY") === -1
        );
    }

    function restHeaders(prefer) {
        var h = {
            "apikey": SUPABASE_PUBLISHABLE_KEY,
            "Authorization": "Bearer " + SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json"
        };
        if (prefer) h["Prefer"] = prefer;
        return h;
    }

    async function selectRows(table, queryString) {
        if (!isConfigured()) return null;
        var qs = queryString ? "?" + queryString : "";
        var res = await fetch(SUPABASE_URL + "/rest/v1/" + table + qs, {
            method: "GET",
            headers: restHeaders()
        });
        if (!res.ok) throw new Error("GET " + table + " gagal (" + res.status + ")");
        return await res.json();
    }

    async function upsertRow(table, payload, onConflict) {
        if (!isConfigured()) return null;
        var conflictQs = onConflict ? "?on_conflict=" + encodeURIComponent(onConflict) : "";
        var res = await fetch(SUPABASE_URL + "/rest/v1/" + table + conflictQs, {
            method: "POST",
            headers: restHeaders("resolution=merge-duplicates,return=representation"),
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error("UPSERT " + table + " gagal (" + res.status + ")");
        return await res.json();
    }

    async function insertRow(table, payload) {
        if (!isConfigured()) return null;
        var res = await fetch(SUPABASE_URL + "/rest/v1/" + table, {
            method: "POST",
            headers: restHeaders("return=representation"),
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error("INSERT " + table + " gagal (" + res.status + ")");
        return await res.json();
    }

    function subscribeRealtime(onEvent) {
        if (!isConfigured() || typeof WebSocket === "undefined") return null;
        var wsUrl =
            SUPABASE_URL.replace(/^http/, "ws") +
            "/realtime/v1/websocket?apikey=" +
            encodeURIComponent("sb_publishable_QvXoQeKxT1SRtUWUiECg4Q_El8MIZV0") +
            "&vsn=1.0.0";
        var socket = new WebSocket(wsUrl);
        var heartbeatTimer = null;

        socket.onopen = function () {
            socket.send(JSON.stringify({
                topic: "realtime:public",
                event: "phx_join",
                payload: {
                    config: {
                        broadcast: { ack: false },
                        presence: { key: "" },
                        postgres_changes: [
                            { event: "*", schema: "public", table: "hh_posts" },
                            { event: "*", schema: "public", table: "hh_messages" },
                            { event: "*", schema: "public", table: "hh_channel_messages" },
                            { event: "*", schema: "public", table: "hh_notifications" },
                            { event: "*", schema: "public", table: "hh_profiles" }
                        ]
                    }
                },
                ref: "1"
            }));

            heartbeatTimer = setInterval(function () {
                if (socket.readyState === WebSocket.OPEN) {
                    socket.send(JSON.stringify({
                        topic: "phoenix",
                        event: "heartbeat",
                        payload: {},
                        ref: String(Date.now())
                    }));
                }
            }, 25000);
        };

        socket.onmessage = function (ev) {
            try {
                var msg = JSON.parse(ev.data);
                if (msg.event === "postgres_changes" && typeof onEvent === "function") {
                    onEvent(msg.payload);
                }
            } catch (err) {}
        };

        socket.onclose = function () {
            if (heartbeatTimer) clearInterval(heartbeatTimer);
        };

        return socket;
    }

    window.huphubCloud = {
        isConfigured: isConfigured,
        pullAll: async function () {
            if (!isConfigured()) return null;
            var results = await Promise.all([
                selectRows("hh_profiles", "order=updated_at.desc"),
                selectRows("hh_posts", "order=created_at.desc"),
                selectRows("hh_messages", "order=created_at.asc"),
                selectRows("hh_channel_messages", "order=created_at.asc"),
                selectRows("hh_notifications", "order=created_at.desc")
            ]);
            return {
                profiles: results[0] || [],
                posts: results[1] || [],
                messages: results[2] || [],
                channelMessages: results[3] || [],
                notifications: results[4] || []
            };
        },
        syncProfile: function (user) {
            if (!user || !isConfigured()) return Promise.resolve();
            return upsertRow("hh_profiles", {
                handle: user.handle,
                name: user.name,
                bio: user.bio || "",
                photo_url: user.photoUrl || "",
                teen_mode: Boolean(user.teenMode),
                xp: Number(user.xp) || 0,
                level: Number(user.level) || 1,
                following: Array.isArray(user.following) ? user.following : [],
                blocked: Array.isArray(user.blocked) ? user.blocked : [],
                updated_at: new Date().toISOString()
            }, "handle");
        },
        savePost: function (post) {
            if (!post || !isConfigured()) return Promise.resolve();
            return upsertRow("hh_posts", {
                id: post.id,
                handle: post.handle,
                author: post.author,
                path_label: post.pathLabel || "Create Post",
                topic: post.topic || "Web & Kode",
                title: post.title || "",
                body: post.body,
                photo_url: post.photoUrl || "",
                likes: Array.isArray(post.likes) ? post.likes : [],
                comments: Array.isArray(post.comments) ? post.comments : [],
                created_at: post.ts || Date.now()
            }, "id");
        },
        sendDirectMessage: function (msg) {
            if (!msg || !isConfigured()) return Promise.resolve();
            return insertRow("hh_messages", {
                id: msg.id || ("dm_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
                from_handle: msg.from,
                to_handle: msg.to,
                body: msg.text,
                created_at: msg.ts || Date.now()
            });
        },
        sendChannelMessage: function (channel, item) {
            if (!item || !isConfigured()) return Promise.resolve();
            return insertRow("hh_channel_messages", {
                id: item.id || ("ch_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
                channel: channel || "umum",
                handle: item.handle,
                sender: item.sender,
                body: item.text,
                created_at: item.ts || Date.now()
            });
        },
        pushNotification: function (toHandle, text) {
            if (!toHandle || !isConfigured()) return Promise.resolve();
            return insertRow("hh_notifications", {
                id: "notif_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
                to_handle: toHandle,
                body: text,
                created_at: Date.now()
            });
        },
        subscribeRealtime: subscribeRealtime
    };
})();
