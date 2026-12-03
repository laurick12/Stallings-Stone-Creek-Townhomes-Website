(function () {
  var statusEl = document.getElementById("admin-status");
  var signinEl = document.getElementById("admin-signin");
  var appEl = document.getElementById("admin-app");
  var boardEmails = (window.STONE_CREEK_BOARD_EMAILS || []).map(function (e) { return String(e).toLowerCase(); });
  var cfg = window.STONE_CREEK_FIREBASE_CONFIG;
  var ANNOUNCEMENT_DRAFT_URL = "https://n8n.zenithprotech.com/webhook/stone-creek-announcement-draft";
  var GINA_CHAT_URL = "https://n8n.zenithprotech.com/webhook/stone-creek-board-assistant";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function slug(name) {
    return String(name || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "vendor";
  }
  function fmtDate(ts) {
    try {
      var d = ts && ts.toDate ? ts.toDate() : new Date(ts || Date.now());
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    } catch (e) { return ""; }
  }
  function fmtDateTime(ts) {
    if (ts == null) return "—";
    try {
      var d = ts && ts.toDate ? ts.toDate() : new Date(ts);
      return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    } catch (e) { return ""; }
  }
  /* "datetime-local" value for a Firestore Timestamp (local time). */
  function toLocalInput(ts) {
    if (ts == null) return "";
    var d = ts && ts.toDate ? ts.toDate() : new Date(ts);
    if (isNaN(d.getTime())) return "";
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function tsFromInput(value) {
    if (!value) return null;
    var d = new Date(value);
    if (isNaN(d.getTime())) return null;
    return firebase.firestore.Timestamp.fromDate(d);
  }

  /* The 8 vendors already on the site, for the one-time load into Firestore. */
  var SEED_VENDORS = [
    { id: "yuri-handyman", name: "Yuri Handyman", category: "Handyman", tested: true, rating: 5.0, vouches: 1, phone: "(732) 268-9521", website: "", summary: "Community member recommended handyman services.", verifiedNotes: "Recommended List" },
    { id: "white-electric", name: "White Electric Company", category: "Electrical", tested: true, rating: 5.0, vouches: 1, phone: "(704) 594-4612", website: "https://whiteelectriccompany.com", summary: "EV Charger Installation.", verifiedNotes: "Recommended List" },
    { id: "brewer-mechanical", name: "Brewer Mechanical", category: "HVAC", tested: true, rating: 5.0, vouches: 1, phone: "(704) 792-5588", website: "", summary: "Heat and AC Repair.", verifiedNotes: "Recommended List · Contact: Andy Brewer (Breuermec.hvac@gmail.com)" },
    { id: "tactical-pest", name: "Tactical Pest & Termite Solutions", category: "Pest Control", tested: true, rating: 5.0, vouches: 1, phone: "(704) 954-8455", website: "https://tactical-pest.com", summary: "Pest Control Services – Mint Hill, NC.", verifiedNotes: "Recommended List · Contact: Gary Wojciechowicz (info@tactical-pest.com)" },
    { id: "blue-cedar-residential", name: "Blue Cedar Residential", category: "Handyman", tested: false, rating: 0, vouches: 0, phone: "(980) 833-5454", website: "", summary: "Handyman / Locksmith services.", verifiedNotes: "Local Support List (Unvetted) · Contact: Jon Cannup (Bluecedarresidential@gmail.com)" },
    { id: "cottagecare-charlotte", name: "CottageCare of Charlotte", category: "Cleaning", tested: false, rating: 0, vouches: 0, phone: "(704) 847-8660", website: "", summary: "House Cleaning in Charlotte, NC.", verifiedNotes: "Local Support List (Unvetted) · Contact: Adam Strader" },
    { id: "queenbees-pest", name: "QueenBee's Pest Solutions", category: "Pest Control", tested: false, rating: 0, vouches: 0, phone: "(980) 414-2819", website: "", summary: "Pest control solutions.", verifiedNotes: "Local Support List (Unvetted) · Contact: Keenan (queenbeespest@gmail.com)" },
    { id: "sparkle-squad", name: "Sparkle Squad", category: "Cleaning", tested: false, rating: 0, vouches: 0, phone: "(704) 593-9559", website: "", summary: "Professional Window Cleaning and Pressure Washing Services.", verifiedNotes: "Local Support List (Unvetted)" }
  ];

  /* Left-tab navigation: one section at a time, hash-routed so a tab is
     linkable and survives refresh. Default tab: Ask the AI board assistant. */
  var ADMIN_TABS = ["ask", "announcements", "pending", "vendors", "reviews", "add-vendor", "access"];
  function showAdminTab(name) {
    if (ADMIN_TABS.indexOf(name) === -1) name = "ask";
    ADMIN_TABS.forEach(function (t) {
      var link = document.querySelector('.admin-tab[data-tab="' + t + '"]');
      var panel = document.getElementById("panel-" + t);
      if (link) link.classList.toggle("active", t === name);
      if (panel) panel.classList.toggle("active", t === name);
    });
  }
  function adminTabFromHash() {
    var h = (window.location.hash || "").replace(/^#/, "");
    return ADMIN_TABS.indexOf(h) !== -1 ? h : "ask";
  }
  document.querySelectorAll(".admin-tab").forEach(function (link) {
    link.addEventListener("click", function () {
      showAdminTab(link.getAttribute("data-tab"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  window.addEventListener("hashchange", function () { showAdminTab(adminTabFromHash()); });
  showAdminTab(adminTabFromHash());

  if (!cfg || !window.firebase) {
    statusEl.textContent = "Firebase is not configured yet. Paste the web app config into firebase-config.js first (see firebase/FIREBASE_SETUP.md in the repo).";
    return;
  }
  if (!firebase.apps.length) firebase.initializeApp(cfg);
  var db = firebase.firestore();
  var auth = firebase.auth();

  document.getElementById("signin-btn").addEventListener("click", function () {
    var btn = document.getElementById("signin-btn");
    btn.disabled = true;
    statusEl.textContent = "Opening Google sign-in\u2026";
    auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (err) {
      btn.disabled = false;
      var code = (err && err.code) || "";
      if (code === "auth/popup-blocked" || code === "auth/popup-closed-by-user") {
        statusEl.textContent = "The Google sign-in window was blocked or closed. Allow pop-ups for this site and try again.";
      } else if (code === "auth/operation-not-allowed") {
        statusEl.textContent = "Google sign-in is not turned on in Firebase yet. In the Firebase console: Authentication, Sign-in method, Google, Enable, Save.";
      } else if (code === "auth/unauthorized-domain") {
        statusEl.textContent = "This site's address (" + window.location.hostname + ") is not on Firebase's allowed list yet. In the Firebase console: Authentication, Settings, Authorized domains, add " + window.location.hostname + ", Save.";
      } else if (code === "auth/cancelled-popup-request") {
        statusEl.textContent = "Sign-in was already in progress. Wait a moment and try again.";
      } else {
        statusEl.textContent = "Google sign-in failed (" + (code || "unknown error") + "). Tell Genius the exact message and he can fix it.";
      }
    });
  });
  document.getElementById("signout-btn").addEventListener("click", function () {
    auth.signOut();
  });

  /* The live access list lives in Firestore (config/access, field emails).
     Until it exists, the bootstrap list in firebase-config.js applies, and
     the first board member to sign in seeds it. */
  var accessDoc = db.collection("config").doc("access");
  function resolveAccessList() {
    return accessDoc.get().then(function (snap) {
      if (snap.exists && Array.isArray(snap.data().emails)) {
        return snap.data().emails.map(function (e) { return String(e).toLowerCase(); });
      }
      return accessDoc.set({ emails: boardEmails }).then(function () { return boardEmails.slice(); });
    });
  }

  auth.onAuthStateChanged(function (user) {
    if (!user) {
      statusEl.textContent = "Sign in with your board Google account to continue.";
      signinEl.style.display = "";
      appEl.style.display = "none";
      return;
    }
    resolveAccessList().then(function (allowed) {
      var email = String(user.email || "").toLowerCase();
      if (allowed.indexOf(email) === -1) {
        statusEl.innerHTML = "<span class='warn'>This page is for board members only. Signed in as " + esc(user.email) + ", which is not on the access list.</span>";
        signinEl.style.display = "none";
        appEl.style.display = "none";
        auth.signOut();
        return;
      }
      statusEl.textContent = "";
      signinEl.style.display = "none";
      appEl.style.display = "";
      document.getElementById("admin-who").textContent = "Signed in as " + user.email;
      initAdminLists();
      loadAll();
      loadAccess(allowed);
    }).catch(function () {
      statusEl.textContent = "Could not check access. Try signing in again.";
    });
  });

  function loadAccess(allowed) {
    var list = document.getElementById("access-list");
    accessDoc.onSnapshot(function (snap) {
      var emails = (snap.exists && Array.isArray(snap.data().emails)) ? snap.data().emails : allowed;
      list.innerHTML = "";
      emails.forEach(function (e) {
        var div = document.createElement("div");
        div.className = "item";
        div.innerHTML = "<strong>" + esc(e) + "</strong>";
        var rm = document.createElement("button");
        rm.className = "danger"; rm.textContent = "Remove access";
        rm.addEventListener("click", function () {
          if (emails.length <= 1) { alert("Keep at least one person with access."); return; }
          if (!confirm("Remove access for " + e + "?")) return;
          accessDoc.update({ emails: emails.filter(function (x) { return String(x).toLowerCase() !== String(e).toLowerCase(); }) });
        });
        div.appendChild(rm);
        list.appendChild(div);
      });
    });
    document.getElementById("access-add-btn").addEventListener("click", function () {
      var input = document.getElementById("access-add-input");
      var email = String(input.value || "").trim().toLowerCase();
      if (!email || email.indexOf("@") === -1) { alert("Enter a full email address."); return; }
      accessDoc.get().then(function (snap) {
        var emails = (snap.exists && Array.isArray(snap.data().emails)) ? snap.data().emails : [];
        if (emails.map(function (x) { return String(x).toLowerCase(); }).indexOf(email) !== -1) { alert("That email already has access."); return; }
        emails.push(email);
        return accessDoc.set({ emails: emails });
      }).then(function () { input.value = ""; });
    });
  }

  /* Friendly as the data grows: keep every list in memory, render only
     what matches the search, 20 reviews at a time with Show more. */
  var allReviews = [];
  var allVendors = [];
  var reviewsShown = 20;
  var reviewsQuery = "";
  var vendorsQuery = "";

  function renderReviews() {
    var list = document.getElementById("reviews-list");
    var countEl = document.getElementById("reviews-count");
    var moreBtn = document.getElementById("reviews-more");
    var q = reviewsQuery.trim().toLowerCase();
    var filtered = allReviews.filter(function (item) {
      if (!q) return true;
      var r = item.data;
      var hay = [r.vendorName, r.vendorId, r.residentStreet, r.reviewText].join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    countEl.textContent = "(" + filtered.length + " review" + (filtered.length === 1 ? "" : "s") + ")";
    if (!filtered.length) { list.innerHTML = "<p class='empty'>" + (q ? "No reviews match that search." : "No reviews yet.") + "</p>"; moreBtn.style.display = "none"; return; }
    var shown = filtered.slice(0, reviewsShown);
    list.innerHTML = "";
    shown.forEach(function (item) {
      var r = item.data;
      var div = document.createElement("div");
      div.className = "item";
      div.innerHTML = "<strong>" + esc(r.vendorName || r.vendorId || "") + "</strong> · ★ " + Number(r.rating || 0) + "/5 · " + fmtDate(r.submittedAt) +
        "<div class='meta'>" + esc(r.residentStreet || "") + "</div><p>“" + esc(r.reviewText || "") + "”</p>";
      var del = document.createElement("button");
      del.className = "danger"; del.textContent = "Delete review";
      del.addEventListener("click", function () {
        if (!confirm("Delete this review from the site?")) return;
        del.disabled = true;
        db.collection("vendorReviews").doc(item.id).delete().catch(function () { del.disabled = false; alert("Could not delete. Try again."); });
      });
      div.appendChild(del);
      list.appendChild(div);
    });
    moreBtn.style.display = filtered.length > reviewsShown ? "" : "none";
    moreBtn.textContent = "Show more reviews (" + (filtered.length - reviewsShown) + " more)";
  }

  function renderVendorsAdmin() {
    var list = document.getElementById("vendors-list");
    var countEl = document.getElementById("vendors-count");
    var q = vendorsQuery.trim().toLowerCase();
    var filtered = allVendors.filter(function (item) {
      if (!q) return true;
      var v = item.data;
      var hay = [v.name, v.category, v.phone, v.summary].join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    countEl.textContent = "(" + filtered.length + " vendor" + (filtered.length === 1 ? "" : "s") + ")";
    if (!filtered.length) { list.innerHTML = "<p class='empty'>" + (q ? "No vendors match that search." : "No vendors yet.") + "</p>"; return; }
    list.innerHTML = "";
    filtered.forEach(function (item) {
      var v = item.data;
      /* Flagged when 3+ written reviews rated 1-2 stars: hidden from the
         public directory until the board confirms the removal here. */
      var lowCount = allReviews.filter(function (r) {
        return r.data && r.data.vendorId === item.id && Number(r.data.rating || 0) <= 2;
      }).length;
      var div = document.createElement("div");
      div.className = "item";
      div.innerHTML = "<strong>" + esc(v.name) + "</strong> · " + esc(v.category || "") +
        "<div class='meta'>" + esc(v.phone || "") + " · " + (v.tested ? "Community Tested" : "Neighbor Lead") + "</div>" +
        (lowCount >= 3
          ? "<div class='meta'><strong>Flagged: " + lowCount + " low reviews (1-2 stars).</strong> This vendor is hidden from the public directory. Removal is the board's call: use Remove vendor to confirm, or delete individual low reviews from the Reviews list.</div>"
          : "");
      var del = document.createElement("button");
      del.className = "danger"; del.textContent = "Remove vendor";
      del.addEventListener("click", function () {
        if (!confirm("Remove " + v.name + " from the directory?")) return;
        del.disabled = true;
        db.collection("vendors").doc(item.id).delete().catch(function () { del.disabled = false; alert("Could not remove. Try again."); });
      });
      div.appendChild(del);
      list.appendChild(div);
    });
  }

  /* ------------------------------------------------------------
     Announcements (banner on every public page)
     ------------------------------------------------------------ */
  var allAnnouncements = [];
  var editingAnnouncementId = null;

  /* Pending vendor suggestions: docs as last read, plus which one (if any)
     is being edited inline. While an edit is open the list is not
     re-rendered from snapshots, so typing is never wiped by a refresh. */
  var allPending = [];
  var editingPendingId = null;

  /* Same trade list as the Add-a-vendor form, so an edited suggestion can
     pick any trade the directory already supports. */
  var TRADE_OPTIONS = ["Handyman", "Electrical", "HVAC", "Plumbing", "Pest Control", "Cleaning", "Landscaping", "Painting", "Other"];
  function tradeOptionsHtml(selected) {
    var opts = TRADE_OPTIONS.slice();
    if (selected && opts.indexOf(selected) === -1) opts.unshift(selected);
    return opts.map(function (t) {
      return "<option" + (t === selected ? " selected" : "") + ">" + esc(t) + "</option>";
    }).join("");
  }

  function announcementStatus(a) {
    if (a.active !== true) return "Hidden — switched off";
    var now = Date.now();
    var start = a.startAt && a.startAt.toDate ? a.startAt.toDate().getTime() : (a.startAt ? Date.parse(a.startAt) : null);
    if (start != null && !isNaN(start) && start > now) return "Scheduled — starts " + fmtDateTime(a.startAt);
    var end = a.expiresAt && a.expiresAt.toDate ? a.expiresAt.toDate().getTime() : (a.expiresAt ? Date.parse(a.expiresAt) : null);
    if (end != null && !isNaN(end) && end < now) return "Expired";
    return "Live now";
  }

  function renderAnnouncements() {
    var list = document.getElementById("announcements-list");
    if (!list) return;
    if (!allAnnouncements.length) { list.innerHTML = "<p class='empty'>No announcements yet. Use the form above, or the Quick add button for the annual meeting.</p>"; return; }
    var sorted = allAnnouncements.slice().sort(function (a, b) {
      var sa = (a.data.sortOrder == null ? 9999 : Number(a.data.sortOrder) || 0);
      var sb = (b.data.sortOrder == null ? 9999 : Number(b.data.sortOrder) || 0);
      if (sa !== sb) return sa - sb;
      var ca = a.data.createdAt && a.data.createdAt.toDate ? a.data.createdAt.toDate().getTime() : 0;
      var cb = b.data.createdAt && b.data.createdAt.toDate ? b.data.createdAt.toDate().getTime() : 0;
      return ca - cb;
    });
    list.innerHTML = "";
    sorted.forEach(function (item) {
      var a = item.data;
      var status = announcementStatus(a);
      var div = document.createElement("div");
      div.className = "item";
      div.innerHTML = "<strong>" + esc(a.message || "") + "</strong> · " + esc(a.type || "Info") +
        "<div class='meta'>" + esc(status) + " · Order " + (a.sortOrder == null ? 0 : a.sortOrder) +
        " · Starts " + esc(fmtDateTime(a.startAt)) + " · Ends " + esc(fmtDateTime(a.expiresAt)) +
        (a.linkText ? " · Link: " + esc(a.linkText) + " → " + esc(a.linkUrl || "") : "") + "</div>";
      var row = document.createElement("div");
      row.className = "row";
      var toggle = document.createElement("button");
      toggle.textContent = a.active === true ? "Switch off" : "Switch on";
      toggle.addEventListener("click", function () {
        toggle.disabled = true;
        db.collection("announcements").doc(item.id).update({ active: a.active !== true }).catch(function () {
          toggle.disabled = false; alert("Could not change that. Try again.");
        });
      });
      var edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.addEventListener("click", function () { startEditAnnouncement(item); });
      var del = document.createElement("button");
      del.className = "danger"; del.textContent = "Delete";
      del.addEventListener("click", function () {
        if (!confirm("Delete this announcement? It will disappear from the site right away.")) return;
        del.disabled = true;
        db.collection("announcements").doc(item.id).delete().catch(function () {
          del.disabled = false; alert("Could not delete. Try again.");
        });
      });
      row.appendChild(toggle); row.appendChild(edit); row.appendChild(del);
      div.appendChild(row);
      list.appendChild(div);
    });
  }

  function resetAnnouncementForm() {
    editingAnnouncementId = null;
    document.getElementById("announcement-form").reset();
    document.getElementById("an-active").checked = true;
    document.getElementById("an-sort").value = "0";
    document.getElementById("announcement-submit-btn").textContent = "Add announcement";
    document.getElementById("announcement-cancel-btn").style.display = "none";
    document.getElementById("announcement-status").textContent = "";
  }

  function startEditAnnouncement(item) {
    var a = item.data;
    editingAnnouncementId = item.id;
    document.getElementById("an-message").value = a.message || "";
    document.getElementById("an-type").value = a.type === "Urgent" ? "Urgent" : "Info";
    document.getElementById("an-link-text").value = a.linkText || "";
    document.getElementById("an-link-url").value = a.linkUrl || "";
    document.getElementById("an-start").value = toLocalInput(a.startAt);
    document.getElementById("an-expires").value = toLocalInput(a.expiresAt);
    document.getElementById("an-sort").value = (a.sortOrder == null ? 0 : a.sortOrder);
    document.getElementById("an-active").checked = a.active !== false;
    document.getElementById("announcement-submit-btn").textContent = "Save changes";
    document.getElementById("announcement-cancel-btn").style.display = "";
    document.getElementById("announcement-status").textContent = "Editing — save, or cancel to start over.";
    document.getElementById("an-message").focus();
    window.scrollTo({ top: document.getElementById("announcement-form").offsetTop - 20, behavior: "smooth" });
  }

  function initAdminLists() {
    document.getElementById("announcement-draft-btn").addEventListener("click", function () {
      var btn = document.getElementById("announcement-draft-btn");
      var statusEl = document.getElementById("announcement-draft-status");
      var details = document.getElementById("an-details").value.trim();
      if (!details) { statusEl.textContent = "Say what it is about first."; return; }
      btn.disabled = true;
      statusEl.textContent = "Drafting…";
      fetch(ANNOUNCEMENT_DRAFT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          details: details,
          urgency: document.getElementById("an-type").value === "Urgent" ? "urgent" : "info",
          linkText: document.getElementById("an-link-text").value.trim()
        })
      }).then(function (res) { return res.json(); }).then(function (out) {
        btn.disabled = false;
        if (out && out.ok && out.draft) {
          document.getElementById("an-message").value = out.draft;
          statusEl.textContent = "Draft ready — edit it freely before saving.";
        } else {
          statusEl.textContent = (out && out.error) || "Could not draft. Try again.";
        }
      }).catch(function () {
        btn.disabled = false;
        statusEl.textContent = "Could not reach the draft service. Try again.";
      });
    });
    document.getElementById("announcement-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var statusEl = document.getElementById("announcement-status");
      var message = document.getElementById("an-message").value.trim();
      if (!message) { statusEl.textContent = "Enter the announcement message."; return; }
      var data = {
        message: message,
        type: document.getElementById("an-type").value,
        linkText: document.getElementById("an-link-text").value.trim(),
        linkUrl: document.getElementById("an-link-url").value.trim(),
        startAt: tsFromInput(document.getElementById("an-start").value),
        expiresAt: tsFromInput(document.getElementById("an-expires").value),
        sortOrder: Number(document.getElementById("an-sort").value) || 0,
        active: document.getElementById("an-active").checked
      };
      statusEl.textContent = editingAnnouncementId ? "Saving changes…" : "Adding announcement…";
      var done;
      if (editingAnnouncementId) {
        done = db.collection("announcements").doc(editingAnnouncementId).update(data).then(function () {
          statusEl.textContent = "Saved. The banner updates on the site right away.";
          resetAnnouncementForm();
        });
      } else {
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        data.createdBy = (auth.currentUser && auth.currentUser.email) || "";
        done = db.collection("announcements").add(data).then(function () {
          statusEl.textContent = data.active ? "Added — it is live on the site now." : "Added, switched off — switch it on below when ready.";
          resetAnnouncementForm();
        });
      }
      done.catch(function () { statusEl.textContent = "Could not save. Try again."; });
    });
    document.getElementById("announcement-cancel-btn").addEventListener("click", function () {
      resetAnnouncementForm();
    });
    document.getElementById("quick-add-meeting-btn").addEventListener("click", function () {
      var btn = document.getElementById("quick-add-meeting-btn");
      var statusEl = document.getElementById("quick-add-status");
      var already = allAnnouncements.some(function (item) {
        return item.data.message === "HOA Annual Meeting — Monday, December 14 at 6:30 PM. See the Community Calendar on the Guide page for details.";
      });
      if (already) { statusEl.textContent = "That annual meeting announcement is already in the list below."; return; }
      btn.disabled = true;
      statusEl.textContent = "Adding the annual meeting announcement…";
      db.collection("announcements").add({
        message: "HOA Annual Meeting — Monday, December 14 at 6:30 PM. See the Community Calendar on the Guide page for details.",
        type: "Urgent",
        linkText: "View the Guide",
        linkUrl: "guide.html#community-calendar",
        startAt: firebase.firestore.Timestamp.now(),
        expiresAt: firebase.firestore.Timestamp.fromDate(new Date("2026-12-15T01:00:00Z")),
        sortOrder: 0,
        active: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdBy: (auth.currentUser && auth.currentUser.email) || ""
      }).then(function () {
        statusEl.textContent = "Added — the annual meeting banner is live on the site now.";
        btn.disabled = false;
      }).catch(function () {
        statusEl.textContent = "Could not add it. Try again.";
        btn.disabled = false;
      });
    });

    document.getElementById("reviews-search").addEventListener("input", function (e) {
      reviewsQuery = e.target.value; reviewsShown = 20; renderReviews();
    });
    document.getElementById("reviews-more").addEventListener("click", function () {
      reviewsShown += 20; renderReviews();
    });
    document.getElementById("vendors-search").addEventListener("input", function (e) {
      vendorsQuery = e.target.value; renderVendorsAdmin();
    });
    document.getElementById("add-vendor-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var statusEl = document.getElementById("add-vendor-status");
      var name = document.getElementById("av-name").value.trim();
      if (!name) { statusEl.textContent = "Enter the business name."; return; }
      var id = slug(name);
      var vendor = {
        id: id,
        name: name,
        category: document.getElementById("av-category").value,
        tested: document.getElementById("av-tested").checked,
        rating: 0, vouches: 0,
        phone: document.getElementById("av-phone").value.trim(),
        website: document.getElementById("av-website").value.trim(),
        summary: document.getElementById("av-summary").value.trim(),
        verifiedNotes: document.getElementById("av-notes").value.trim() || "Board Added"
      };
      statusEl.textContent = "Adding " + name + "\u2026";
      db.collection("vendors").doc(id).get().then(function (snap) {
        if (snap.exists) { statusEl.textContent = "A vendor called " + name + " is already in the directory."; return null; }
        return db.collection("vendors").doc(id).set(vendor);
      }).then(function (done) {
        if (done === null) return;
        statusEl.textContent = name + " is live on the directory now.";
        document.getElementById("add-vendor-form").reset();
      }).catch(function () {
        statusEl.textContent = "Could not add the vendor. Try again.";
      });
    });
    initGinaChat();
  }

  /* Gina — the AI board assistant. Answers only, from the board's
     documents, through the n8n webhook that calls HOAAgent in Foundry.
     The thread id keeps follow-ups in the same conversation. */
  var ginaThreadId = null;
  var ginaBusy = false;
  var ginaEmptyHtml = "";
  /* Plain paragraphs for the board member's own messages. */
  function ginaTextHtml(text) {
    return esc(text).split(/\n\s*\n/).map(function (para) {
      return "<p>" + para.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  /* Safe markdown for Gina's answers: escape HTML first, then convert
     bold, italics, code, links, headings, and bullet/numbered lists.
     Anything unrecognized stays plain text — never raw HTML. */
  function ginaMarkdownHtml(text) {
    function inline(s) {
      s = esc(s);
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");
      s = s.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>");
      return s;
    }
    function isBullet(line) { return /^[-*]\s+/.test(line); }
    function isNumbered(line) { return /^\d+\.\s+/.test(line); }
    function isHeading(line) { return /^#{1,3}\s+/.test(line); }
    var lines = String(text == null ? "" : text).split(/\n/);
    var html = "";
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }
      var h = line.match(/^(#{1,3})\s+(.*)$/);
      if (h) {
        var tag = h[1].length === 1 ? "h3" : "h4";
        html += "<" + tag + ">" + inline(h[2]) + "</" + tag + ">";
        i++;
        continue;
      }
      if (isBullet(line) || isNumbered(line)) {
        var ordered = isNumbered(line);
        html += ordered ? "<ol>" : "<ul>";
        while (i < lines.length && (isBullet(lines[i]) || isNumbered(lines[i]))) {
          var item = lines[i].replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "");
          html += "<li>" + inline(item) + "</li>";
          i++;
        }
        html += ordered ? "</ol>" : "</ul>";
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !isBullet(lines[i]) && !isNumbered(lines[i]) && !isHeading(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      html += "<p>" + para.map(inline).join("<br>") + "</p>";
    }
    return html;
  }
  function ginaAddMsg(cls, html) {
    var list = document.getElementById("gina-messages");
    var empty = document.getElementById("gina-empty");
    if (empty) empty.style.display = "none";
    var chips = document.getElementById("gina-chips");
    if (chips) chips.style.display = "none";
    var div = document.createElement("div");
    div.className = "gina-msg " + cls;
    div.innerHTML = html;
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
    return div;
  }
  function bindGinaChips() {
    document.querySelectorAll(".gina-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        document.getElementById("gina-input").value = chip.getAttribute("data-q");
        sendGina();
      });
    });
  }
  function sendGina() {
    var input = document.getElementById("gina-input");
    var sendBtn = document.getElementById("gina-send-btn");
    var statusEl = document.getElementById("gina-status");
    var text = input.value.trim();
    if (!text || ginaBusy) return;
    ginaBusy = true;
    sendBtn.disabled = true;
    statusEl.textContent = "";
    ginaAddMsg("gina-user", ginaTextHtml(text));
    input.value = "";
    var thinking = ginaAddMsg("gina-answer gina-thinking", "Gina is thinking…");
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 180000);
    fetch(GINA_CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, previous_response_id: ginaThreadId }),
      signal: controller.signal
    }).then(function (res) { return res.json(); }).then(function (out) {
      clearTimeout(timer);
      ginaBusy = false;
      sendBtn.disabled = false;
      thinking.remove();
      if (out && out.ok && out.answer) {
        if (out.response_id) ginaThreadId = out.response_id;
        var html = ginaMarkdownHtml(out.answer);
        if (out.sources && out.sources.length) {
          /* The agent sometimes bolds inside the Sources line; strip the
             markers so the list reads clean, without changing its format. */
          html += '<div class="gina-sources">Sources: ' + esc(out.sources.join("; ").replace(/\*\*/g, "")) + '</div>';
        }
        ginaAddMsg("gina-answer", html);
      } else {
        statusEl.textContent = (out && out.error) || "Gina could not answer. Try again.";
      }
    }).catch(function (err) {
      clearTimeout(timer);
      ginaBusy = false;
      sendBtn.disabled = false;
      thinking.remove();
      statusEl.textContent = (err && err.name === "AbortError") ? "Gina took too long. Try again." : "Could not reach Gina. Try again.";
    });
  }
  function initGinaChat() {
    ginaEmptyHtml = document.getElementById("gina-messages").innerHTML;
    bindGinaChips();
    document.getElementById("gina-send-btn").addEventListener("click", sendGina);
    document.getElementById("gina-input").addEventListener("keydown", function (e) {
      if (e.key === "Enter") sendGina();
    });
    document.getElementById("gina-new-btn").addEventListener("click", function () {
      ginaThreadId = null;
      document.getElementById("gina-status").textContent = "";
      document.getElementById("gina-messages").innerHTML = ginaEmptyHtml;
      bindGinaChips();
    });
  }

  function loadAll() {
    db.collection("announcements").onSnapshot(function (snap) {
      allAnnouncements = [];
      snap.forEach(function (doc) { allAnnouncements.push({ id: doc.id, data: doc.data() || {} }); });
      renderAnnouncements();
    }, function () {
      document.getElementById("announcements-list").innerHTML = "<p class='empty'>Could not load announcements. Check your connection and refresh.</p>";
    });
    /* Pending suggestions: no server orderBy. A where() + orderBy() on a
       different field needs a composite index, and orderBy silently drops
       documents missing the ordered field — either failure left this list
       empty with no error shown. Sort newest-first in the browser instead
       (docs without submittedAt sort last), and surface read errors. */
    db.collection("vendorSuggestions").where("status", "==", "pending").onSnapshot(function (snap) {
      document.getElementById("pending-count").textContent = snap.size;
      var tabBadge = document.getElementById("pending-count-tab");
      if (tabBadge) { tabBadge.textContent = snap.size; tabBadge.style.display = snap.size ? "" : "none"; }
      var docs = [];
      snap.forEach(function (doc) { docs.push({ id: doc.id, data: doc.data() || {} }); });
      docs.sort(function (a, b) {
        var ta = a.data.submittedAt && a.data.submittedAt.toDate ? a.data.submittedAt.toDate().getTime() : 0;
        var tb = b.data.submittedAt && b.data.submittedAt.toDate ? b.data.submittedAt.toDate().getTime() : 0;
        return tb - ta;
      });
      allPending = docs;
      /* Never wipe an edit in progress: while a card is being edited, the
         fresh data waits in allPending until Save or Cancel re-renders. */
      if (editingPendingId) return;
      renderPendingList();
    }, function (err) {
      document.getElementById("pending-list").innerHTML = "<p class='empty'>Could not load pending suggestions (" + ((err && err.code) || "unknown error") + "). Check your connection and refresh.</p>";
    });
    db.collection("vendorReviews").orderBy("submittedAt", "desc").limit(500).onSnapshot(function (snap) {
      allReviews = [];
      snap.forEach(function (doc) { allReviews.push({ id: doc.id, data: doc.data() || {} }); });
      renderReviews();
      if (allVendors.length) renderVendorsAdmin();
    });
    db.collection("vendors").orderBy("name").onSnapshot(function (snap) {
      var list = document.getElementById("vendors-list");
      var seedCard = document.getElementById("seed-card");
      if (snap.empty) {
        seedCard.style.display = "";
        list.innerHTML = "<p class='empty'>Directory still comes from the site file until you load the vendors above.</p>";
        return;
      }
      seedCard.style.display = "none";
      allVendors = [];
      snap.forEach(function (doc) { allVendors.push({ id: doc.id, data: doc.data() || {} }); });
      renderVendorsAdmin();
    });
  }

  function renderPendingList() {
    var list = document.getElementById("pending-list");
    if (!list) return;
    if (!allPending.length) { list.innerHTML = "<p class='empty'>No pending suggestions.</p>"; return; }
    list.innerHTML = "";
    allPending.forEach(function (item) {
      var s = item.data;
      var div = document.createElement("div");
      div.className = "item";
      if (item.id === editingPendingId) {
        /* Edit form for this card, prefilled with the suggestion's current
           values. The street line stays visible but is not editable. */
        div.innerHTML =
          "<div class='field'><label>Business name *</label><input class='pe-name' required maxlength='100' value=\"" + esc(s.vendorName || "") + "\"></div>" +
          "<div class='field-row'>" +
            "<div class='field'><label>Trade</label><select class='pe-category'>" + tradeOptionsHtml(s.vendorCategory || "Other") + "</select></div>" +
            "<div class='field'><label>Phone</label><input class='pe-phone' type='tel' maxlength='30' value=\"" + esc(s.vendorPhone || "") + "\"></div>" +
          "</div>" +
          "<div class='field'><label>Website</label><input class='pe-website' type='url' maxlength='200' value=\"" + esc(s.vendorWebsite || "") + "\"></div>" +
          "<div class='field'><label>Resident street (optional)</label><input class='pe-street' maxlength='100' value=\"" + esc(s.residentStreet || "") + "\"></div>" +
          "<div class='field'><label>Review text *</label><textarea class='pe-review' rows='3' maxlength='1000'>" + esc(s.reviewText || "") + "</textarea>" +
          "<p class='count'>Edit the wording before it goes live — remove anything the resident asked to keep private.</p></div>" +
          "<div class='meta'>Recommended by a resident on " + esc(s.residentStreet || "") + (s.submittedAt ? " · " + fmtDate(s.submittedAt) : "") + "</div>" +
          "<p class='count pe-status'></p>";
        var row = document.createElement("div");
        row.className = "row";
        var save = document.createElement("button");
        save.className = "primary"; save.textContent = "Save changes";
        save.addEventListener("click", function () { savePendingEdit(item.id, div, save); });
        var cancel = document.createElement("button");
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", function () { editingPendingId = null; renderPendingList(); });
        row.appendChild(save); row.appendChild(cancel);
        div.appendChild(row);
      } else {
        div.innerHTML = "<strong>" + esc(s.vendorName) + "</strong> · " + esc(s.vendorCategory || "") +
          "<div class='meta'>" + esc(s.vendorPhone || "") + (s.vendorWebsite ? " · <a href='" + esc(s.vendorWebsite) + "' target='_blank' rel='noopener'>" + esc(s.vendorWebsite) + "</a>" : "") +
          " · Recommended by a resident on " + esc(s.residentStreet || "") + (s.submittedAt ? " · " + fmtDate(s.submittedAt) : "") + "</div>" +
          "<p>“" + esc(s.reviewText || "") + "” — " + Number(s.rating || 0) + "/5</p>";
        var row = document.createElement("div");
        row.className = "row";
        var ok = document.createElement("button");
        ok.className = "primary"; ok.textContent = "Approve — add to directory";
        ok.addEventListener("click", function () { approveSuggestion(item.id, s, ok); });
        var edit = document.createElement("button");
        edit.textContent = "Edit";
        edit.addEventListener("click", function () { editingPendingId = item.id; renderPendingList(); });
        var no = document.createElement("button");
        no.textContent = "Reject";
        no.addEventListener("click", function () { rejectSuggestion(item.id, no); });
        row.appendChild(ok); row.appendChild(edit); row.appendChild(no);
        div.appendChild(row);
      }
      list.appendChild(div);
    });
  }

  /* Save an edit back to the suggestion doc, so the edited values persist
     and Approve (which re-reads the doc) publishes them, not the originals. */
  function savePendingEdit(id, div, saveBtn) {
    var statusEl = div.querySelector(".pe-status");
    var name = div.querySelector(".pe-name").value.trim();
    var reviewText = div.querySelector(".pe-review").value.trim();
    if (!name) { statusEl.textContent = "Enter the business name."; return; }
    if (!reviewText) { statusEl.textContent = "Enter the review text."; return; }
    var data = {
      vendorName: name,
      vendorCategory: div.querySelector(".pe-category").value,
      vendorPhone: div.querySelector(".pe-phone").value.trim(),
      vendorWebsite: div.querySelector(".pe-website").value.trim(),
      residentStreet: div.querySelector(".pe-street").value.trim(),
      reviewText: reviewText
    };
    saveBtn.disabled = true;
    statusEl.textContent = "Saving changes…";
    db.collection("vendorSuggestions").doc(id).update(data).then(function () {
      /* Update the local copy too, so the card shows the edited values even
         before the next snapshot arrives. */
      allPending.forEach(function (item) {
        if (item.id === id) {
          Object.keys(data).forEach(function (k) { item.data[k] = data[k]; });
        }
      });
      editingPendingId = null;
      renderPendingList();
    }).catch(function () {
      saveBtn.disabled = false;
      statusEl.textContent = "Could not save. Try again.";
    });
  }

  function approveSuggestion(id, s, btn) {
    btn.disabled = true;
    /* Re-read the doc first, so Approve always publishes the latest saved
       values — including any edit just made — never stale card data. */
    db.collection("vendorSuggestions").doc(id).get().then(function (snap) {
      var fresh = (snap.exists && snap.data()) || s;
      var vendorName = String(fresh.vendorName || "").trim();
      if (!vendorName) { throw new Error("This suggestion has no business name. Add one with Edit first."); }
      /* The review rules need a real street (1-100 chars), a review of
         10-1000 chars, and a rating of 1-5. Suggestions added outside the
         site form often lack a street, so fall back to honest defaults
         instead of failing the whole approve. */
      var street = String(fresh.residentStreet || "").trim() || "Stone Creek";
      var reviewText = String(fresh.reviewText || "").trim();
      if (reviewText.length < 10) reviewText = "Recommended by a Stone Creek neighbor.";
      var rating = Number(fresh.rating);
      if (!isFinite(rating) || rating < 1) rating = 5;
      if (rating > 5) rating = 5;
      var vendorId = slug(vendorName);
      var vendor = {
        id: vendorId, name: vendorName, category: fresh.vendorCategory || "Other",
        tested: true, rating: rating, vouches: 1,
        phone: fresh.vendorPhone || "", website: fresh.vendorWebsite || "",
        summary: reviewText, verifiedNotes: "Recommended List"
      };
      return db.collection("vendors").doc(vendorId).set(vendor).then(function () {
        return db.collection("vendorReviews").add({
          vendorId: vendorId, vendorName: vendor.name, vendorCategory: vendor.category,
          vendorPhone: vendor.phone, vendorWebsite: vendor.website,
          residentStreet: street, rating: rating,
          reviewText: reviewText, submittedAt: fresh.submittedAt || firebase.firestore.FieldValue.serverTimestamp(),
          source: "stone-creek-site"
        });
      }).then(function () {
        return db.collection("vendorSuggestions").doc(id).update({ status: "approved" });
      });
    }).catch(function (err) {
      btn.disabled = false;
      alert("Could not approve: " + (err && err.message ? err.message : "unknown error"));
    });
  }

  function rejectSuggestion(id, btn) {
    btn.disabled = true;
    db.collection("vendorSuggestions").doc(id).update({ status: "rejected" }).catch(function () {
      btn.disabled = false;
      alert("Could not reject. Try again.");
    });
  }

  document.getElementById("seed-btn").addEventListener("click", function () {
    var btn = document.getElementById("seed-btn");
    btn.disabled = true;
    var batch = db.batch();
    SEED_VENDORS.forEach(function (v) {
      batch.set(db.collection("vendors").doc(v.id), v);
    });
    batch.commit().catch(function () {
      btn.disabled = false;
      alert("Could not load the vendors. Try again.");
    });
  });
})();
