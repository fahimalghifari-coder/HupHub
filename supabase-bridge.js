(function () {
    function hasCloud() {
        return Boolean(
            window.huphubCloud &&
            typeof window.huphubCloud.isConfigured === "function" &&
            window.huphubCloud.isConfigured()
        );
    }

    async function testCloudConnection() {
        if (!hasCloud()) {
            console.warn("[HupHub Bridge] supabase-sync.js belum dikonfigurasi.");
            return null;
        }
        try {
            var data = await window.huphubCloud.pullAll();
            console.log("[HupHub Bridge] Terhubung ke Supabase:", {
                profiles: (data && data.profiles ? data.profiles.length : 0),
                posts: (data && data.posts ? data.posts.length : 0),
                messages: (data && data.messages ? data.messages.length : 0),
                channelMessages: (data && data.channelMessages ? data.channelMessages.length : 0),
                notifications: (data && data.notifications ? data.notifications.length : 0)
            });
            return data;
        } catch (err) {
            console.warn("[HupHub Bridge] Gagal menarik data awal:", err.message || err);
            return null;
        }
    }

    function startRealtimeListener() {
        if (!hasCloud() || typeof window.huphubCloud.subscribeRealtime !== "function") return;
        window.huphubCloud.subscribeRealtime(function (payload) {
            var table = payload && payload.table ? payload.table : "unknown";
            var eventType = payload && payload.eventType ? payload.eventType : "change";
            console.log("[HupHub Realtime]", eventType, "pada tabel", table);
            window.dispatchEvent(new CustomEvent("huphub:cloud-change", {
                detail: { table: table, eventType: eventType, payload: payload }
            }));
        });
    }

    window.huphubBridge = {
        hasCloud: hasCloud,
        testCloudConnection: testCloudConnection,
        syncProfile: function (user) {
            if (!hasCloud() || !user) return Promise.resolve();
            return window.huphubCloud.syncProfile(user).catch(function () {});
        },
        savePost: function (post) {
            if (!hasCloud() || !post) return Promise.resolve();
            return window.huphubCloud.savePost(post).catch(function () {});
        },
        sendDirectMessage: function (msg) {
            if (!hasCloud() || !msg) return Promise.resolve();
            return window.huphubCloud.sendDirectMessage(msg).catch(function () {});
        },
        sendChannelMessage: function (channel, item) {
            if (!hasCloud() || !item) return Promise.resolve();
            return window.huphubCloud.sendChannelMessage(channel, item).catch(function () {});
        },
        pushNotification: function (toHandle, text) {
            if (!hasCloud() || !toHandle || !text) return Promise.resolve();
            return window.huphubCloud.pushNotification(toHandle, text).catch(function () {});
        }
    };

    window.addEventListener("DOMContentLoaded", function () {
        testCloudConnection();
        startRealtimeListener();
    });
})();
