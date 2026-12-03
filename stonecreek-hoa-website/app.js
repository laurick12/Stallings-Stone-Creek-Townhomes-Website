/* Stone Creek Townhomes — Phase 1 & 2 Interactive Hub (Dependency-Free) */
(function () {
  "use strict";

  /* Optional n8n webhook endpoints (leave empty to use built-in Google Form / optimistic fallback) */
  var CONFIG = {
    pavilionWebhookUrl: "https://n8n.zenithprotech.com/webhook/stone-creek-pavilion",
    pavilionCancelWebhookUrl: "https://n8n.zenithprotech.com/webhook/stone-creek-pavilion-cancel",
    vendorReviewWebhookUrl: "",
    boardFeedbackWebhookUrl: "https://n8n.zenithprotech.com/webhook/stone-creek-board-feedback",
    googleFeedbackFormUrl: "https://forms.gle/znxSsAfgb85LohUy9",
    googleBookingFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdLltBb4FszXzhnI1puQQXvZTVWYF55tm94RujMw_ri-OU7nQ/viewform",
    googleVendorFormUrl: "https://forms.gle/7eLrH49JHgsBZvjb9",
    /* Firebase vendor reviews (locked 2026-11-23). Paste the web app config
       here once the project exists, e.g.
       firebaseConfig: { apiKey: "...", authDomain: "...firebaseapp.com",
         projectId: "...", storageBucket: "...appspot.com",
         messagingSenderId: "...", appId: "..." }
       Until this is set, reviews fall back to the Google Form. */
    firebaseConfig: null
  };

  /* Announcements: Firestore collection "announcements" is the single
     source of truth (managed from the Announcements section of admin.html).
     No hardcoded fallback — if the read fails or nothing is live, show no
     banner rather than a stale meeting. */
  var FALLBACK_VENDORS = [{"id": "yuri-handyman", "name": "Yuri Handyman", "category": "Handyman", "tested": true, "rating": 5.0, "vouches": 1, "phone": "(732) 268-9521", "website": "", "summary": "Community member recommended handyman services.", "verifiedNotes": "Recommended List", "reviews": []}, {"id": "white-electric", "name": "White Electric Company", "category": "Electrical", "tested": true, "rating": 5.0, "vouches": 1, "phone": "(704) 594-4612", "website": "https://whiteelectriccompany.com", "summary": "EV Charger Installation.", "verifiedNotes": "Recommended List", "reviews": []}, {"id": "brewer-mechanical", "name": "Brewer Mechanical", "category": "HVAC", "tested": true, "rating": 5.0, "vouches": 1, "phone": "(704) 792-5588", "website": "", "summary": "Heat and AC Repair.", "verifiedNotes": "Recommended List \u00b7 Contact: Andy Brewer (Breuermec.hvac@gmail.com)", "reviews": []}, {"id": "tactical-pest", "name": "Tactical Pest & Termite Solutions", "category": "Pest Control", "tested": true, "rating": 5.0, "vouches": 1, "phone": "(704) 954-8455", "website": "https://tactical-pest.com", "summary": "Pest Control Services \u2013 Mint Hill, NC.", "verifiedNotes": "Recommended List \u00b7 Contact: Gary Wojciechowicz (info@tactical-pest.com)", "reviews": []}, {"id": "blue-cedar-residential", "name": "Blue Cedar Residential", "category": "Handyman", "tested": false, "rating": 0, "vouches": 0, "phone": "(980) 833-5454", "website": "", "summary": "Handyman / Locksmith services.", "verifiedNotes": "Local Support List (Unvetted) \u00b7 Contact: Jon Cannup (Bluecedarresidential@gmail.com)", "reviews": []}, {"id": "cottagecare-charlotte", "name": "CottageCare of Charlotte", "category": "Cleaning", "tested": false, "rating": 0, "vouches": 0, "phone": "(704) 847-8660", "website": "", "summary": "House Cleaning in Charlotte, NC.", "verifiedNotes": "Local Support List (Unvetted) \u00b7 Contact: Adam Strader", "reviews": []}, {"id": "queenbees-pest", "name": "QueenBee's Pest Solutions", "category": "Pest Control", "tested": false, "rating": 0, "vouches": 0, "phone": "(980) 414-2819", "website": "", "summary": "Pest control solutions.", "verifiedNotes": "Local Support List (Unvetted) \u00b7 Contact: Keenan (queenbeespest@gmail.com)", "reviews": []}, {"id": "sparkle-squad", "name": "Sparkle Squad", "category": "Cleaning", "tested": false, "rating": 0, "vouches": 0, "phone": "(704) 593-9559", "website": "", "summary": "Professional Window Cleaning and Pressure Washing Services.", "verifiedNotes": "Local Support List (Unvetted)", "reviews": []}];

  /* ------------------------------------------------------------
     1. Sticky Header Height Offset (ResizeObserver) + Mobile Nav
     ------------------------------------------------------------ */
  var masthead = document.getElementById("masthead");
  function syncHeaderHeight() {
    if (!masthead) return;
    document.documentElement.style.setProperty("--header-height", masthead.offsetHeight + "px");
  }
  if (masthead && "ResizeObserver" in window) {
    new ResizeObserver(syncHeaderHeight).observe(masthead);
  }
  window.addEventListener("resize", syncHeaderHeight);
  syncHeaderHeight();

  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    function setNavOpen(open) {
      toggle.setAttribute("aria-expanded", String(open));
      nav.setAttribute("data-open", String(open));
    }
    toggle.addEventListener("click", function () {
      setNavOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setNavOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setNavOpen(false);
        toggle.focus();
      }
    });
  }

  /* ------------------------------------------------------------
     2. Universal Modal Helpers (<dialog>)
     ------------------------------------------------------------ */
  document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var dlg = btn.closest("dialog");
      if (dlg && dlg.open) dlg.close();
    });
  });
  document.querySelectorAll("dialog.modal").forEach(function (dlg) {
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) dlg.close();
    });
  });

  /* ------------------------------------------------------------
     3. Top Announcement Banner (Urgent vs Important + Expiration)
     ------------------------------------------------------------ */
  var DISMISSED_KEY = "sc_dismissed_alerts_v1";
  var COLLAPSED_KEY = "sc_collapsed_urgent_v1";
  function getList(key) {
    try { return JSON.parse(localStorage.getItem(key) || "[]"); }
    catch (e) { return []; }
  }
  function saveToList(key, id) {
    try {
      var list = getList(key);
      if (list.indexOf(id) === -1) list.push(id);
      localStorage.setItem(key, JSON.stringify(list));
    } catch (e) {}
  }
  function removeFromList(key, id) {
    try {
      var list = getList(key).filter(function (x) { return x !== id; });
      localStorage.setItem(key, JSON.stringify(list));
    } catch (e) {}
  }
  function getDismissed() { return getList(DISMISSED_KEY); }
  function saveDismissed(id) { saveToList(DISMISSED_KEY, id); }

  /* Firestore announcement docs: message, type ("Urgent" or "Info"),
     linkText, linkUrl, startAt, expiresAt, sortOrder, active, createdAt.
     startAt / expiresAt / createdAt may be Firestore Timestamps, ISO
     strings, or epoch millis — normalize all three to millis. */
  function toMillis(v) {
    if (v == null) return null;
    try {
      if (typeof v.toDate === "function") return v.toDate().getTime();
      if (typeof v === "number") return v;
      var t = Date.parse(v);
      return isNaN(t) ? null : t;
    } catch (e) { return null; }
  }
  function sortAnnouncements(items) {
    return items.slice().sort(function (a, b) {
      var sa = (a.sortOrder == null ? 9999 : Number(a.sortOrder) || 0);
      var sb = (b.sortOrder == null ? 9999 : Number(b.sortOrder) || 0);
      if (sa !== sb) return sa - sb;
      var ca = toMillis(a.createdAt) || 0;
      var cb = toMillis(b.createdAt) || 0;
      return ca - cb;
    });
  }

  var SEVERITY_RANK = { urgent: 0, info: 1 };
  var SEVERITY_LABEL = { urgent: "Urgent", info: "Info" };

  function initBanner(items) {
    var banner = document.getElementById("site-banner");
    var pill = document.getElementById("urgent-pill");
    if (!banner || !Array.isArray(items)) return;

    var now = Date.now();
    var dismissed = getDismissed();
    var collapsed = getList(COLLAPSED_KEY);
    /* Live only: active, and now inside the start/expiry window.
       A missing startAt means live already; a missing expiresAt
       means it does not expire on its own. */
    var active = items.filter(function (a) {
      if (!a || !a.id || !a.message) return false;
      if (a.active !== true) return false;
      var start = toMillis(a.startAt);
      if (start != null && start > now) return false;
      var end = toMillis(a.expiresAt);
      if (end != null && end < now) return false;
      if (String(a.type || "").toLowerCase() !== "urgent" && dismissed.indexOf(a.id) !== -1) return false;
      return true;
    });

    if (!active.length) {
      banner.hidden = true;
      if (pill) pill.hidden = true;
      return;
    }
    /* Display order from the board: sortOrder first, then oldest created. */
    active = sortAnnouncements(active);

    var current = active[0];
    var severity = String(current.type || "").toLowerCase() === "urgent" ? "urgent" : "info";
    var isUrgent = severity === "urgent";
    var label = SEVERITY_LABEL[severity] || "Info";

    /* Urgent collapsed to a pill in the sticky header — not dismissed.
       It returns as a full banner on the next page load until removed or expired. */
    if (isUrgent && collapsed.indexOf(current.id) !== -1) {
      banner.hidden = true;
      if (pill) {
        document.getElementById("urgent-pill-text").textContent = "1 Urgent Alert";
        pill.hidden = false;
        pill.onclick = function () {
          removeFromList(COLLAPSED_KEY, current.id);
          pill.hidden = true;
          banner.hidden = false;
          window.scrollTo({ top: 0, behavior: "smooth" });
        };
      }
      return;
    }
    if (pill) pill.hidden = true;

    banner.dataset.severity = severity;
    document.getElementById("banner-badge").textContent = label;
    document.getElementById("banner-text").textContent =
      current.message + (active.length > 1 ? "  (" + active.length + " notices)" : "");

    var linkEl = document.getElementById("banner-link");
    linkEl.hidden = true;
    linkEl.removeAttribute("target");
    if (current.linkUrl && current.linkText) {
      var PAGE_OF = { about: "index.html", vendors: "vendors.html", guide: "guide.html", "pavilion-guide": "guide.html#pavilion-guide", "parking-guide": "guide.html#parking-guide", resources: "resources.html", "arc-precheck": "resources.html#arc-precheck", "responsibility-matrix": "resources.html#responsibility-matrix", board: "resources.html#board", faq: "resources.html#faq" };
      var href = current.linkUrl;
      if (href.charAt(0) === "#") {
        var key = href.slice(1);
        href = PAGE_OF[key] || href;
      }
      linkEl.href = href;
      linkEl.textContent = current.linkText;
      linkEl.hidden = false;
      if (/^https?:/.test(current.linkUrl)) {
        linkEl.target = "_blank";
        linkEl.rel = "noopener";
      }
    }

    var closeBtn = document.getElementById("banner-close-btn");
    closeBtn.hidden = false;
    closeBtn.setAttribute("aria-label", isUrgent ? "Hide urgent alert (shows as a pill)" : "Dismiss announcement");
    closeBtn.onclick = function () {
      if (isUrgent) {
        saveToList(COLLAPSED_KEY, current.id);
        banner.hidden = true;
        if (pill) {
          document.getElementById("urgent-pill-text").textContent = "1 Urgent Alert";
          pill.hidden = false;
          pill.onclick = function () {
            removeFromList(COLLAPSED_KEY, current.id);
            pill.hidden = true;
            banner.hidden = false;
            window.scrollTo({ top: 0, behavior: "smooth" });
          };
        }
      } else {
        saveDismissed(current.id);
        banner.hidden = true;
      }
    };

    var detailsBtn = document.getElementById("banner-details-btn");
    var alertModal = document.getElementById("alert-modal");
    if (detailsBtn && alertModal) {
      detailsBtn.onclick = function () {
        document.getElementById("alert-modal-badge").textContent = label + (isUrgent ? " Alert" : " Notice");
        document.getElementById("alert-modal-title").textContent = current.message;
        document.getElementById("alert-modal-body").textContent = current.message;
        var modalCta = document.getElementById("alert-modal-cta");
        if (current.linkUrl) {
          modalCta.href = current.linkUrl;
          modalCta.textContent = current.linkText || "View Details";
          modalCta.hidden = false;
        } else {
          modalCta.hidden = true;
        }
        alertModal.showModal();
      };
    }

    banner.hidden = false;
  }

  /* Live banner feed: the whole announcements collection, filtered and
     sorted in the browser (no composite index needed). On a read error,
     or when Firebase is not configured, the banner stays hidden — never
     show a stale announcement. Called once Firebase is initialized. */
  function initAnnouncementsFromFirestore() {
    if (!firebaseDb) return;
    firebaseDb.collection("announcements").onSnapshot(function (snap) {
      var items = [];
      snap.forEach(function (doc) {
        var a = doc.data() || {};
        a.id = doc.id;
        items.push(a);
      });
      initBanner(items);
    }, function () {
      initBanner([]);
    });
  }


  /* ------------------------------------------------------------
     4. New-Neighbor 30-Day Checklist (Behavioral Gamification)
     ------------------------------------------------------------ */
  var ONBOARD_KEY = "sc_onboarding_v1";
  function initOnboarding() {
    var list = document.getElementById("onboard-list");
    if (!list) return;
    var state = {};
    try { state = JSON.parse(localStorage.getItem(ONBOARD_KEY) || "{}"); } catch (e) {}

    var boxes = list.querySelectorAll("input[type='checkbox']");
    function renderProgress() {
      var done = 0;
      boxes.forEach(function (b) { if (b.checked) done++; });
      var pct = Math.round((done / boxes.length) * 100);
      document.getElementById("onboard-pct").textContent = pct + "%";
      document.getElementById("onboard-fill").style.width = pct + "%";
      document.getElementById("onboard-progressbar").setAttribute("aria-valuenow", String(pct));
      document.getElementById("onboard-done").hidden = pct < 100;
    }

    boxes.forEach(function (box) {
      var key = box.dataset.step;
      if (state[key]) box.checked = true;
      box.addEventListener("change", function () {
        state[key] = box.checked;
        try { localStorage.setItem(ONBOARD_KEY, JSON.stringify(state)); } catch (e) {}
        renderProgress();
      });
    });
    renderProgress();
  }
  initOnboarding();

  /* ------------------------------------------------------------
     5. Copy-to-Clipboard Micro-Interactions
     ------------------------------------------------------------ */
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var text = btn.dataset.copy;
      var orig = btn.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
      }
      btn.textContent = "Copied!";
      btn.classList.add("is-copied");
      setTimeout(function () {
        btn.textContent = orig;
        btn.classList.remove("is-copied");
      }, 2000);
    });
  });

  /* Deep links to a folded Guide section open it: a visitor following
     "Book the pavilion" must land on the booking form, not a closed card. */
  (function () {
    var target = document.getElementById((location.hash || "").slice(1));
    if (target && target.tagName === "DETAILS") target.open = true;
  })();

  var copyParkingBtn = document.getElementById("copy-parking-link-btn");
  if (copyParkingBtn) {
    copyParkingBtn.addEventListener("click", function () {
      var url = window.location.origin + window.location.pathname + "#parking-guide";
      var orig = copyParkingBtn.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(function () {});
      }
      copyParkingBtn.textContent = "Copied Guest Parking Link!";
      setTimeout(function () { copyParkingBtn.textContent = orig; }, 2200);
    });
  }

  /* ------------------------------------------------------------
     6. Interactive ARC Approval Pre-Check & Responsibility Matrix
     ------------------------------------------------------------ */
  var ARC_DATA = {
    paint: {
      status: "ARC Approval Required",
      title: "Exterior Paint, Front Doors & Shutters",
      bullets: [
        "Repainting in the exact original builder color scheme still requires a quick confirmation request.",
        "Any color change on front doors or trim requires paint manufacturer swatches/codes.",
        "Attach a photo of your townhome elevation and neighboring units in CiraNet."
      ]
    },
    patio: {
      status: "ARC Approval Required",
      title: "Rear Patio Extensions, Pavers & Privacy Screens",
      bullets: [
        "Extensions beyond the original concrete pad footprint require Board & ARC review.",
        "Include a lot diagram showing dimensions, materials, and drainage runoff direction.",
        "Permanent structures may not encroach onto HOA-maintained common lawn areas."
      ]
    },
    storm: {
      status: "ARC Approval Required",
      title: "Storm Doors & Replacement Windows",
      bullets: [
        "Full-view clear glass storm doors matching trim/door frame color are typically approved.",
        "Replacement windows must match existing grid patterns and exterior frame color.",
        "Include manufacturer spec sheet and product photo with your CiraNet submission."
      ]
    },
    camera: {
      status: "Conditional · Review Guidelines",
      title: "Video Doorbells, Security Cameras & Satellite Dishes",
      bullets: [
        "Standard doorbell cameras mounted on existing door trim generally do not require structural modification.",
        "Roof-mounted satellite dishes or cameras drilled into siding/brick require prior ARC placement approval.",
        "Ensure camera angles respect neighboring townhome privacy."
      ]
    },
    landscape: {
      status: "Approval Needed Outside Rear Patio",
      title: "Potted Planters, Edging & Landscaping",
      bullets: [
        "Movable planters contained strictly on your rear concrete patio do not require ARC approval.",
        "Adding mulch beds, edging, shrubs, or stepping stones in common turf areas requires prior ARC approval.",
        "HOA landscapers maintain all front beds; owner-planted items in common beds risk trimming."
      ]
    }
  };

  function initArcPrecheck() {
    var resultBox = document.getElementById("arc-result");
    var tabs = document.querySelectorAll("[data-arc]");
    if (!resultBox || !tabs.length) return;

    function renderArc(key) {
      var item = ARC_DATA[key] || ARC_DATA.paint;
      resultBox.innerHTML =
        '<span class="arc-result__status">' + item.status + '</span>' +
        '<h4>' + item.title + '</h4>' +
        '<ul>' + item.bullets.map(function (b) { return '<li>' + b + '</li>'; }).join("") + '</ul>' +
        '<a class="btn btn--solid" href="https://resident.ciranet.com/user/login?returnUrl=%2Fhome" target="_blank" rel="noopener">Start ARC Application in CiraNet ↗</a>';
    }

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (t) { t.classList.remove("is-active"); });
        tab.classList.add("is-active");
        renderArc(tab.dataset.arc);
      });
    });
    renderArc("paint");
  }
  initArcPrecheck();

  var matrixBtns = document.querySelectorAll("[data-matrix]");
  var matrixRows = document.querySelectorAll("#matrix-body tr");
  matrixBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var filter = btn.dataset.matrix;
      matrixBtns.forEach(function (b) { b.classList.remove("is-active"); });
      btn.classList.add("is-active");
      matrixRows.forEach(function (row) {
        row.hidden = filter !== "all" && row.dataset.cat !== filter;
      });
    });
  });

  /* ------------------------------------------------------------
     7. Unified On-Site Vendor Directory + Modal Reviews
     ------------------------------------------------------------ */
  var vendorsList = [];
  var activeCategory = "All";
  var activeVendorId = null;
  var showAllVendors = false;
  var VENDOR_LIMIT = 6;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderVendors() {
    var grid = document.getElementById("vendor-grid");
    var countEl = document.getElementById("vendor-count");
    if (!grid) return;

    var query = (document.getElementById("vendor-search").value || "").trim().toLowerCase();
    var testedOnly = document.getElementById("vendor-tested-only").checked;
    var sortBy = document.getElementById("vendor-sort").value;

    var filtered = vendorsList.filter(function (v) {
      if (v.flagged) return false;
      if (testedOnly && !v.tested) return false;
      if (activeCategory !== "All" && v.category !== activeCategory) return false;
      if (!query) return true;
      var hay = [v.name, v.category, v.summary, v.verifiedNotes].join(" ").toLowerCase();
      return hay.indexOf(query) !== -1;
    });

    filtered.sort(function (a, b) {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "rating") return (b.rating || 0) - (a.rating || 0);
      return (b.vouches || 0) - (a.vouches || 0) || (b.tested ? 1 : 0) - (a.tested ? 1 : 0);
    });

    if (countEl) {
      countEl.textContent = "Showing " + filtered.length + " of " + vendorsList.length + " neighborhood pros";
    }

    if (!filtered.length) {
      grid.innerHTML = '<div class="notice"><strong>No matching vendors found.</strong> Try clearing your search filter or recommend a new local pro below.</div>';
      return;
    }

    var displayed = filtered;
    var hasMore = false;
    if (!showAllVendors && filtered.length > VENDOR_LIMIT) {
      displayed = filtered.slice(0, VENDOR_LIMIT);
      hasMore = true;
    }

    grid.innerHTML = displayed.map(function (v) {

      var badge = v.tested
        ? '<span class="vend__tag vend__tag--tested">★ Community Tested</span>'
        : '<span class="vend__tag vend__tag--new">Neighbor Lead</span>';
      /* Honest stars: a 5.0 from 1 vouch is not a rating yet.
         Show stars only with 2+ vouches; with 1 vouch show the vouch, no stars. */
      var proof = !v.tested
        ? 'Not yet reviewed — be the first neighbor to vouch'
        : (v.vouches || 0) >= 2
          ? '★ ' + Number(v.rating).toFixed(1) + ' · Vouched for by ' + v.vouches + ' Stone Creek neighbors'
          : (v.vouches || 0) === 1
            ? 'Vouched for by 1 Stone Creek neighbor'
            : 'Community tested — no reviews yet';
      /* Compact card: trade, badge, name, vouch line only. The full
         review text lives in the detail view (click the card) — never
         on the card itself. */
      return (
        '<article class="vcard ' + (v.tested ? 'vcard--tested' : '') + '" tabindex="0" role="button" data-vendor-id="' + escapeHtml(v.id) + '" aria-label="' + escapeHtml(v.name) + ', ' + escapeHtml(v.category) + '. View details and reviews.">' +
          '<div>' +
            '<div class="vcard__top">' +
              '<span class="vcard__cat">' + escapeHtml(v.category) + '</span>' +
              badge +
            '</div>' +
            '<h3 class="vcard__name">' + escapeHtml(v.name) + '</h3>' +
            '<p class="vcard__proof">' + escapeHtml(proof) + '</p>' +
          '</div>' +
        '</article>'
      );
    }).join("");


    if (hasMore) {
      grid.innerHTML += '<div style="grid-column: 1 / -1; text-align: center; margin-top: 1rem;"><button type="button" class="btn btn--ghost" id="show-more-vendors-btn">Show all ' + filtered.length + ' vendors ↓</button></div>';
      document.getElementById("show-more-vendors-btn").addEventListener("click", function() {
        showAllVendors = true;
        renderVendors();
      });
    }

    /* The whole card opens the detail view (click, Enter, or Space). */
    grid.querySelectorAll(".vcard[data-vendor-id]").forEach(function (card) {

      card.addEventListener("click", function () {
        openVendorModal(card.dataset.vendorId);
      });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openVendorModal(card.dataset.vendorId);
        }
      });
    });
  }

  function openVendorModal(vendorId) {
    var modal = document.getElementById("vendor-modal");
    if (!modal) return;
    var isNew = vendorId === "__new__";
    activeVendorId = isNew ? null : vendorId;

    var newFields = document.getElementById("new-vendor-fields");
    var tagEl = document.getElementById("vendor-modal-tag");
    var titleEl = document.getElementById("vendor-modal-title");
    var metaEl = document.getElementById("vendor-modal-meta");
    var sumEl = document.getElementById("vendor-modal-summary");
    var linksEl = document.getElementById("vendor-modal-links");
    var reviewsEl = document.getElementById("vendor-modal-reviews");
    var headingEl = document.getElementById("review-form-heading");
    var reviewForm = document.getElementById("vendor-review-form");
    var reviewToggle = document.getElementById("review-form-toggle");
    document.getElementById("vendor-review-status").textContent = "";

    /* The review form stays collapsed behind its toggle for an existing
       vendor, and is always open when recommending a brand-new vendor
       (there the form IS the point of the modal). */
    function setReviewForm(open) {
      if (!reviewForm || !reviewToggle) return;
      reviewForm.hidden = !open;
      reviewToggle.setAttribute("aria-expanded", String(open));
      reviewToggle.textContent = open ? "Hide the review form ↑" : "Leave a Verified Resident Review ↓";
    }
    if (isNew) {
      if (reviewToggle) reviewToggle.style.display = "none";
      setReviewForm(true);
    } else {
      if (reviewToggle) reviewToggle.style.display = "";
      setReviewForm(false);
    }

    if (isNew) {
      newFields.hidden = false;
      tagEl.className = "vend__tag vend__tag--new";
      tagEl.textContent = "New Recommendation";
      titleEl.textContent = "Recommend a Local Service Pro";
      metaEl.textContent = "Submissions are reviewed by the Board before publishing to the live directory.";
      sumEl.textContent = "Share a contractor, plumber, electrician, or home specialist you personally hired at Stone Creek.";
      sumEl.hidden = false;
      linksEl.innerHTML = "";
      reviewsEl.innerHTML = "";
      headingEl.textContent = "Vendor & Experience Details";
    } else {
      var v = vendorsList.find(function (item) { return item.id === vendorId; });
      if (!v) return;
      newFields.hidden = true;
      tagEl.className = v.tested ? "vend__tag vend__tag--tested" : "vend__tag vend__tag--new";
      tagEl.textContent = v.tested ? "★ Community Tested" : "Neighbor Lead";
      titleEl.textContent = v.name;
      metaEl.textContent = v.category + (v.verifiedNotes ? " · " + v.verifiedNotes : "");
      /* Approved vendors created from a resident suggestion carry the
         full review text in their summary field — showing it here would
         repeat the same review twice, so hide it when it duplicates a
         review. A short service blurb (the original 8) still shows. */
      var dupSummary = !!(v.summary && v.reviews && v.reviews.some(function (r) {
        return r.text && r.text.trim() === v.summary.trim();
      }));
      sumEl.textContent = v.summary || "";
      sumEl.hidden = !v.summary || dupSummary;

      var linksHtml = "";
      if (v.phone) {
        linksHtml += '<a class="btn btn--solid" href="tel:' + escapeHtml(v.phone.replace(/[^0-9+]/g, "")) + '">Call ' + escapeHtml(v.phone) + '</a>';
      }
      if (v.website) {
        linksHtml += '<a class="btn btn--ghost" href="' + escapeHtml(v.website) + '" target="_blank" rel="noopener">Visit Website ↗</a>';
      }
      linksEl.innerHTML = linksHtml;

      if (v.reviews && v.reviews.length) {
        reviewsEl.innerHTML = v.reviews.map(function (r) {
          return (
            '<div class="review-card">' +
              '<div class="review-card__top"><span>' + escapeHtml(r.author) + '</span><span>★ ' + escapeHtml(r.rating) + '/5 · ' + escapeHtml(r.date) + '</span></div>' +
              '<p>' + escapeHtml(r.text) + '</p>' +
            '</div>'
          );
        }).join("");
      } else {
        reviewsEl.innerHTML = '<p class="modal__body">No written reviews yet. Have you hired ' + escapeHtml(v.name) + '? Add your vouch below!</p>';
      }
      headingEl.textContent = "Leave a Verified Resident Review";
    }

    modal.showModal();
  }

  var firebaseDb = null;

  function applyReviewsToVendors(all) {
    var byVendor = {};
    all.forEach(function (r) {
      if (!r.vendorId || r.vendorId === "new") return;
      (byVendor[r.vendorId] = byVendor[r.vendorId] || []).push(r);
    });
    vendorsList.forEach(function (v) {
      var list = byVendor[v.id] || [];
      if (!list.length) return;
      var sum = 0;
      var low = 0;
      var vouches = 0;
      list.forEach(function (r) {
        var rating = Number(r.rating) || 0;
        sum += rating;
        /* A 1-2 star review is a warning, not a vouch. Only 3+ stars
           count as a neighbor recommending the vendor. */
        if (rating <= 2) low++;
        else vouches++;
      });
      v.vouches = vouches;
      v.rating = Number((sum / list.length).toFixed(1));
      /* 3+ low reviews: hide the vendor from the public directory until
         the board confirms the removal on the admin page. */
      v.lowReviews = low;
      v.flagged = low >= 3;
      v.tested = true;
      v.reviews = list.map(function (r) {
        var d = r.submittedAt && r.submittedAt.toDate ? r.submittedAt.toDate() : new Date(r.submittedAt || Date.now());
        return {
          author: "Verified Resident \u00b7 " + (r.residentStreet || ""),
          date: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          rating: Number(r.rating) || 0,
          text: r.reviewText || ""
        };
      });
    });
  }

  function initFirebaseReviews() {
    var fbConfig = window.STONE_CREEK_FIREBASE_CONFIG || CONFIG.firebaseConfig;
    if (!fbConfig || !window.firebase || !window.firebase.firestore) return;
    try {
      if (!firebase.apps.length) firebase.initializeApp(fbConfig);
      firebaseDb = firebase.firestore();
      initAnnouncementsFromFirestore();
      /* Vendors live in Firestore once the board loads them from the admin
         page. Until then (empty collection), vendors.json stays the source. */
      firebaseDb.collection("vendors").onSnapshot(function (snap) {
        if (snap.empty) return;
        var fromDb = [];
        snap.forEach(function (doc) {
          var v = doc.data() || {};
          v.id = doc.id;
          v.reviews = [];
          fromDb.push(v);
        });
        vendorsList = fromDb;
        applyReviewsToVendors(window.__latestReviews || []);
        renderVendors();
      });
      firebaseDb.collection("vendorReviews").orderBy("submittedAt", "desc").onSnapshot(function (snap) {
        var all = [];
        snap.forEach(function (doc) { all.push(doc.data() || {}); });
        window.__latestReviews = all;
        applyReviewsToVendors(all);
        renderVendors();
      });
    } catch (err) {
      firebaseDb = null;
    }
  }

  function initVendors(data) {
    vendorsList = Array.isArray(data) ? data : [];
    initFirebaseReviews();

    var searchInput = document.getElementById("vendor-search");
    var testedCheck = document.getElementById("vendor-tested-only");
    var sortSelect = document.getElementById("vendor-sort");
    if (searchInput) searchInput.addEventListener("input", function() { showAllVendors = false; renderVendors(); });
    if (testedCheck) testedCheck.addEventListener("change", function() { showAllVendors = false; renderVendors(); });
    if (sortSelect) sortSelect.addEventListener("change", function() { showAllVendors = false; renderVendors(); });

    document.querySelectorAll("#vendor-categories [data-cat]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        document.querySelectorAll("#vendor-categories [data-cat]").forEach(function (p) { p.classList.remove("is-active"); });
        pill.classList.add("is-active");
        activeCategory = pill.dataset.cat;
        showAllVendors = false;
        renderVendors();
      });
    });

    var newBtn = document.getElementById("open-new-vendor-btn");
    if (newBtn) newBtn.addEventListener("click", function () { openVendorModal("__new__"); });

    var reviewForm = document.getElementById("vendor-review-form");
    if (reviewForm) {
      reviewForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var fd = new FormData(reviewForm);
        var statusEl = document.getElementById("vendor-review-status");
        var payload = {
          vendorId: activeVendorId || "new",
          vendorName: fd.get("vendorName") || "",
          vendorCategory: fd.get("vendorCategory") || "",
          vendorPhone: fd.get("vendorPhone") || "",
          vendorWebsite: fd.get("vendorWebsite") || "",
          residentStreet: fd.get("residentStreet"),
          rating: Number(fd.get("rating") || 5),
          reviewText: fd.get("reviewText"),
          submittedAt: new Date().toISOString()
        };

        /* Firebase is the review database (locked 2026-11-23). Until its
           config is pasted in, a review is NOT recorded onsite, so say so
           and send the resident to the Google Form instead of faking it. */
        if (firebaseDb) {
          /* A new vendor recommendation goes to the board's pending queue,
             not live. The board approves it on the admin page. */
          var isNewVendor = !activeVendorId;
          var collection = isNewVendor ? "vendorSuggestions" : "vendorReviews";
          if (isNewVendor) payload.status = "pending";
          statusEl.textContent = isNewVendor ? "Sending your recommendation to the board\u2026" : "Saving your review\u2026";
          payload.source = "stone-creek-site";
          payload.submittedAt = firebase.firestore.FieldValue.serverTimestamp();
          firebaseDb.collection(collection).add(payload).then(function () {
            statusEl.textContent = isNewVendor
              ? "Thank you! The board will check your recommendation before it goes live."
              : "Thank you, neighbor! Your review is live for Stone Creek.";
            reviewForm.reset();
            setTimeout(function () {
              var dlg = document.getElementById("vendor-modal");
              if (dlg && dlg.open) dlg.close();
            }, 1400);
          }).catch(function () {
            statusEl.textContent = "Could not save. Opening the Google Form to finish it there.";
            window.open(CONFIG.googleVendorFormUrl, "_blank", "noopener");
          });
        } else {
          statusEl.textContent = "Opening the Google Form \u2014 your review is not saved until you submit it there.";
          setTimeout(function () {
            window.open(CONFIG.googleVendorFormUrl, "_blank", "noopener");
            var dlg = document.getElementById("vendor-modal");
            if (dlg && dlg.open) dlg.close();
          }, 900);
        }
      });
    }

    var reviewToggle = document.getElementById("review-form-toggle");
    if (reviewToggle) {
      reviewToggle.addEventListener("click", function () {
        var form = document.getElementById("vendor-review-form");
        if (!form) return;
        var open = form.hidden;
        form.hidden = !open;
        reviewToggle.setAttribute("aria-expanded", String(open));
        reviewToggle.textContent = open ? "Hide the review form ↑" : "Leave a Verified Resident Review ↓";
      });
    }

    renderVendors();
  }

  /* ------------------------------------------------------------
     8. Pavilion 4-Hour Slot Picker & On-Site Booking Modal
     ------------------------------------------------------------ */
  function initPavilionBooking() {
    var dateInput = document.getElementById("booking-date");
    var slotBtns = document.querySelectorAll("#slot-grid .slot-btn");
    var openBtn = document.getElementById("open-booking-modal-btn");
    var bookingModal = document.getElementById("booking-modal");
    var bookingForm = document.getElementById("pavilion-booking-form");
    if (!dateInput || !openBtn || !bookingModal || !bookingForm) return;

    /* Default date to upcoming Saturday */
    var d = new Date();
    var daysUntilSat = (6 - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + daysUntilSat);
    var isoDate = d.toISOString().split("T")[0];
    dateInput.min = new Date().toISOString().split("T")[0];
    dateInput.value = isoDate;

    var selectedSlot = "9:00 AM – 1:00 PM (Morning)";
    slotBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        slotBtns.forEach(function (b) { b.classList.remove("is-selected"); });
        btn.classList.add("is-selected");
        selectedSlot = btn.dataset.slot;
      });
    });

    openBtn.addEventListener("click", function () {
      var chosenDate = dateInput.value || isoDate;
      document.getElementById("modal-booking-date").value = chosenDate;
      document.getElementById("modal-booking-slot").value = selectedSlot;
      document.getElementById("booking-summary-text").textContent =
        "Selected Date: " + chosenDate + " · Block: " + selectedSlot;
      document.getElementById("booking-status").textContent = "";
      bookingModal.showModal();
    });

    bookingForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(bookingForm);
      var statusEl = document.getElementById("booking-status");
      var payload = {
        form: "pavilion",
        date: fd.get("date"),
        slot: fd.get("slot"),
        residentName: fd.get("residentName"),
        unitAddress: fd.get("unitAddress"),
        residentEmail: fd.get("residentEmail"),
        residentPhone: fd.get("residentPhone"),
        eventDetails: fd.get("eventDetails"),
        rulesAccepted: true,
        submittedAt: new Date().toISOString()
      };

      if (CONFIG.pavilionWebhookUrl) {
        statusEl.textContent = "Sending reservation request…";
        fetch(CONFIG.pavilionWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
          .then(function (res) {
            if (!res.ok) throw new Error("webhook " + res.status);
            statusEl.textContent = "Request received! Check your email shortly for automated confirmation.";
            bookingForm.reset();
          })
          .catch(function () {
            statusEl.textContent = "Opening Google Form backup to complete your booking…";
            window.open(CONFIG.googleBookingFormUrl, "_blank", "noopener");
          });
      } else {
        statusEl.textContent = "Slot details captured! Forwarding to the automated booking form to finalize…";
        setTimeout(function () {
          window.open(CONFIG.googleBookingFormUrl, "_blank", "noopener");
          bookingModal.close();
        }, 900);
      }
    });
  }
  initPavilionBooking();

  /* ------------------------------------------------------------
     8b. Pavilion Cancellation Form (inline on the Guide page)
     ------------------------------------------------------------ */
  function initPavilionCancel() {
    var cancelForm = document.getElementById("pavilion-cancel-form");
    if (!cancelForm) return;
    var dateInput = document.getElementById("cancel-date");
    if (dateInput) dateInput.min = new Date().toISOString().split("T")[0];

    cancelForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(cancelForm);
      var statusEl = document.getElementById("cancel-status");
      var payload = {
        form: "pavilion-cancel",
        residentName: fd.get("residentName"),
        residentEmail: fd.get("residentEmail"),
        date: fd.get("date"),
        slot: fd.get("slot"),
        submittedAt: new Date().toISOString()
      };

      if (!CONFIG.pavilionCancelWebhookUrl) {
        statusEl.textContent = "Cancellation is not set up yet. Try again later.";
        return;
      }
      statusEl.textContent = "Cancelling your booking\u2026";
      fetch(CONFIG.pavilionCancelWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (res) { return res.json().then(function (data) { return { status: res.status, data: data }; }); })
        .then(function (result) {
          /* The n8n instance answers HTTP 200 even on the not-found
             branch, so the answer lives in the body, not the status. */
          if (result.data && result.data.ok === false) {
            statusEl.textContent = "We could not find a booking for that email, date, and time block. Check the details and try again.";
            return;
          }
          if (result.status !== 200) throw new Error("webhook " + result.status);
          statusEl.textContent = "Your booking is cancelled. A confirmation email is on its way to you and the board.";
          cancelForm.reset();
        })
        .catch(function () {
          statusEl.textContent = "Could not reach the cancellation service. Check your connection and try again.";
        });
    });
  }
  initPavilionCancel();

  /* ------------------------------------------------------------
     9. Live FAQ Keyword Search
     ------------------------------------------------------------ */
  function initFaqSearch() {
    var input = document.getElementById("faq-search");
    var items = document.querySelectorAll("#faq-list .faq__item");
    var countEl = document.getElementById("faq-count");
    if (!input || !items.length) return;

    function filterFaq() {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      items.forEach(function (item) {
        var match = !q || item.textContent.toLowerCase().indexOf(q) !== -1;
        item.hidden = !match;
        if (match) {
          shown++;
          if (q) item.open = true;
        }
      });
      if (countEl) {
        countEl.textContent = q ? ("Showing " + shown + " matching question" + (shown === 1 ? "" : "s")) : "";
      }
    }
    input.addEventListener("input", filterFaq);
  }
  initFaqSearch();

  
  /* ------------------------------------------------------------
     9b. On-Site Board Feedback Form
     ------------------------------------------------------------ */
  function initBoardFeedback() {
    var openBtns = document.querySelectorAll(".open-feedback-modal-btn");
    var modal = document.getElementById("feedback-modal");
    var form = document.getElementById("board-feedback-form");
    if (!modal || !form) return;

    openBtns.forEach(function(btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        document.getElementById("feedback-status").textContent = "";
        modal.showModal();
      });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var statusEl = document.getElementById("feedback-status");
      var payload = {
        form: "board-feedback",
        residentName: fd.get("residentName"),
        unitAddress: fd.get("unitAddress"),
        residentEmail: fd.get("residentEmail"),
        topic: fd.get("topic"),
        message: fd.get("feedbackMessage"),
        submittedAt: new Date().toISOString()
      };

      if (CONFIG.boardFeedbackWebhookUrl) {
        statusEl.textContent = "Sending message to the Board...";
        fetch(CONFIG.boardFeedbackWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
        .then(function (res) {
          if (!res.ok) throw new Error("webhook " + res.status);
          statusEl.textContent = "Message sent successfully!";
          form.reset();
          setTimeout(function() { modal.close(); }, 1500);
        })
        .catch(function () {
          statusEl.textContent = "Opening Google Form fallback...";
          window.open(CONFIG.googleFeedbackFormUrl, "_blank", "noopener");
        });
      } else {
        statusEl.textContent = "Forwarding to Google Form...";
        setTimeout(function () {
          window.open(CONFIG.googleFeedbackFormUrl, "_blank", "noopener");
          modal.close();
        }, 900);
      }
    });
  }
  initBoardFeedback();

/* ------------------------------------------------------------
     10. Load JSON Feeds (with local file:// fallback)
     ------------------------------------------------------------ */
  /* Announcements no longer come from a JSON file — they are read live
     from Firestore by initAnnouncementsFromFirestore() once Firebase is
     initialized inside initFirebaseReviews(). No banner until then. */

  fetch("vendors.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : FALLBACK_VENDORS; })
    .then(initVendors)
    .catch(function () { initVendors(FALLBACK_VENDORS); });
})();
