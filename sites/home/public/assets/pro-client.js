/* Libraries Pro — front-end client for the Pro platform API.
 *
 * Talks to the hosted Worker (api.libraries.dev in production, localhost:8787 in
 * local dev). Wires the existing Pro UI — the "Get access" CTA, the Sign in menu item,
 * and logged-in / entitled state — without changing page markup. All lookups are
 * defensive: on a page missing an element, that piece simply no-ops.
 *
 * Session is a cookie on .libraries.dev, so every call uses credentials:"include".
 */
(function () {
  "use strict";

  var API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? "http://localhost:8787"
    : "https://api.libraries.dev";

  function api(path, opts) {
    opts = opts || {};
    opts.credentials = "include";
    return fetch(API_BASE + path, opts);
  }
  function apiJSON(path, method, body) {
    return api(path, {
      method: method || "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  // `resolved` flips true only once /me has actually ANSWERED (2xx JSON) —
  // pages must not present a definitive "signed out" UI before that, or a
  // transient fetch failure paints a signed-in user as logged out.
  var state = { authenticated: false, email: null, pro: false, lifetime: false, billing: false, subscription: null, ppp: null, resolved: false };

  // Last-known auth state, cached so a navigation can paint the signed-in UI
  // on the FIRST frame instead of flashing the signed-out version for the
  // length of a /me round-trip. Only the two booleans the nav needs are kept,
  // and /me still overwrites them the moment it answers.
  var AUTH_CACHE_KEY = "ldev:auth";
  var AUTH_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

  function readAuthCache() {
    try {
      var raw = localStorage.getItem(AUTH_CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || typeof c.t !== "number" || Date.now() - c.t > AUTH_CACHE_TTL) return null;
      return c;
    } catch (e) { return null; }
  }
  function writeAuthCache() {
    try {
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({
        a: !!state.authenticated,
        p: !!state.pro,
        // The avatar is the email's initial, so the optimistic paint needs it
        // too — otherwise a returning user sees "?" until /me answers.
        e: state.email || null,
        t: Date.now(),
      }));
    } catch (e) {}
  }
  function clearAuthCache() {
    try { localStorage.removeItem(AUTH_CACHE_KEY); } catch (e) {}
  }

  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : s; return d.innerHTML; }

  // Expose a tiny global so other page scripts (index gallery, activate page) can use it.
  window.LibrariesPro = {
    apiBase: API_BASE,
    get state() { return state; },
    refresh: refreshMe,
    checkout: startCheckout,
    signIn: signIn,
    portal: startPortal,
    magicLink: magicLink,
    requestCode: magicLink,
    submitCode: submitCode,
    approveDevice: approveDevice,
    mountBadges: mountProBadges,
    openSignIn: signIn,
    fetchContent: fetchProContent,
    logout: logout,
    signInFromCheckout: signInFromCheckout,
    refreshGeo: refreshGeo,
    get ppp() { return state.ppp; },
    get team() { return team; },
    get presets() { return presets; },
    rollNumber: rollNumber,
  };

  // ── Purchasing-power parity ───────────────────────────────────────────────────
  // Ask the API for the visitor's country + any parity discount, then paint the
  // banner. The discount itself is auto-applied server-side at checkout by the
  // same geo, so this is purely informational.
  function refreshGeo() {
    return apiJSON("/geo").then(function (g) {
      state.ppp = g && g.ppp ? g.ppp : null;
      renderPPP();
      document.dispatchEvent(new CustomEvent("pro:geo", { detail: state.ppp }));
      return state.ppp;
    }).catch(function () { return null; });
  }

  // The discount auto-applies at checkout by geo, so the bar is purely
  // informational (Figma 2361:84298) — no code shown, no copy button.
  function renderPPP() {
    var slot = document.getElementById("pro-ppp");
    if (!slot) return;
    var p = state.ppp;
    if (!p) { slot.hidden = true; slot.innerHTML = ""; return; }
    var label =
      "We will apply " + esc(String(p.percent)) + "% parity discount in " +
      esc(p.name || p.country) + " in checkout";
    slot.innerHTML = '<div class="pro-ppp-bar">' + label + "</div>";
    slot.hidden = false;
  }

  // /me is the auth authority. Only a 2xx JSON answer may update the state —
  // a network failure or 5xx must NOT flip a signed-in user to signed out
  // (Chrome tab freezing / bfcache restores made that happen intermittently).
  // Transient failures retry with backoff before giving up quietly.
  function refreshMe(attempt) {
    attempt = attempt || 0;
    return api("/me")
      .then(function (r) {
        if (!r.ok) throw new Error("me_" + r.status);
        return r.json();
      })
      .then(function (me) {
        state.authenticated = !!me.authenticated;
        state.email = me.email || null;
        state.pro = !!(me.entitlements && me.entitlements.pro);
        state.business = !!me.business;
        state.lifetime = !!me.lifetime;
        state.subscription = me.subscription || null;
        state.billing = !!me.billing;
        state.resolved = true;
        writeAuthCache();
        paintAuth();
        document.dispatchEvent(new CustomEvent("pro:me", { detail: state }));
        return state;
      })
      .catch(function () {
        if (attempt < 2) {
          return new Promise(function (res) {
            setTimeout(function () { res(refreshMe(attempt + 1)); }, attempt === 0 ? 600 : 2000);
          });
        }
        // Give up for now — state stays unresolved; pages keep whatever they
        // last knew instead of claiming the user is signed out.
        document.dispatchEvent(new CustomEvent("pro:me", { detail: state }));
        return state;
      });
  }

  // Re-verify after bfcache restores and tab un-freezes — Chrome resumes the
  // page without re-running scripts, and a pre-freeze failure would otherwise
  // stick until a manual reload.
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) refreshMe();
  });
  // Always re-verify on return to the tab — entitlement may have changed in
  // another tab (purchase, sign-in, sign-out) and stale state must never stick.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") refreshMe();
  });

  // Sign out (this device, or ?all=1 for every device), then refresh state.
  function logout(allDevices) {
    clearAuthCache();
    return api("/auth/logout" + (allDevices ? "?all=1" : ""), { method: "POST" })
      .then(function () { return refreshMe(); });
  }

  function paintAuth() {
    // 3-dot menu: "Sign in" becomes "Account", plus a "Sign out" item appears
    // right below it, only while authenticated (Figma: profile under the ⋮ menu).
    var signin = document.getElementById("pm-signin");
    if (signin) {
      var signinLabel = signin.querySelector(".tl-menu-item-label");
      if (signinLabel) signinLabel.textContent = state.authenticated ? "Account" : "Sign in";

      var signout = document.getElementById("pm-signout");
      if (state.authenticated && !signout) {
        signout = document.createElement("div");
        signout.className = "tl-menu-item";
        signout.id = "pm-signout";
        signout.setAttribute("role", "menuitem");
        signout.setAttribute("tabindex", "0");
        signout.innerHTML = '<span class="tl-menu-item-label">Sign out</span>';
        signout.addEventListener("click", function (e) {
          e.preventDefault();
          logout(false).then(function () {
            if (/\/account(\.html)?$/.test(location.pathname)) location.href = "/";
          });
        });
        signin.parentNode.insertBefore(signout, signin.nextSibling);
      } else if (!state.authenticated && signout) {
        signout.remove();
      }

      // "Download models" between Account and Sign out.
      var dl = document.getElementById("pm-downloads");
      if (state.authenticated && !dl) {
        dl = document.createElement("a");
        dl.className = "tl-menu-item";
        dl.id = "pm-downloads";
        dl.href = "/download.html";
        dl.setAttribute("role", "menuitem");
        dl.innerHTML = '<span class="tl-menu-item-label">Download models</span>';
        signin.parentNode.insertBefore(dl, signin.nextSibling);
      } else if (!state.authenticated && dl) {
        dl.remove();
      }

      // "Join for free" first in the menu, above "Sign in", while signed out:
      // a free account (signup "site"), no purchase needed.
      var signup = document.getElementById("pm-signup");
      if (!state.authenticated && !signup) {
        signup = document.createElement("div");
        signup.className = "tl-menu-item";
        signup.id = "pm-signup";
        signup.setAttribute("role", "menuitem");
        signup.setAttribute("tabindex", "0");
        signup.innerHTML = '<span class="tl-menu-item-label">Join for free</span>';
        signup.addEventListener("click", function (e) {
          e.preventDefault();
          signIn({ signup: "site", title: "Join for free", sub: "Get access to the latest models\nand libraries." });
        });
        signin.parentNode.insertBefore(signup, signin.parentNode.firstChild);
      } else if (state.authenticated && signup) {
        signup.remove();
      }
    }
    // Mobile menu: the same "Join for free", above "Sign in", while signed
    // out (phones have no 3-dot menu). The href is the fallback.
    var mobileSigninCta = document.getElementById("mobile-signin");
    var mobileJoin = document.getElementById("mobile-join");
    if (mobileSigninCta && !state.authenticated && !mobileJoin) {
      // Styled here, not in site.css: pro, account and success inline their
      // own menu CSS. The site's blue (the hero's Get full access); Sign in
      // follows 8px under. The html prefix outranks those inlined copies.
      if (!document.getElementById("mobile-join-style")) {
        var joinStyle = document.createElement("style");
        joinStyle.id = "mobile-join-style";
        joinStyle.textContent =
          'html .mobile-menu-cta.mobile-menu-cta--join,html[data-theme="dark"] .mobile-menu-cta.mobile-menu-cta--join{background:#0071fc;color:#fff}' +
          'html .mobile-menu-cta.mobile-menu-cta--join:hover,html[data-theme="dark"] .mobile-menu-cta.mobile-menu-cta--join:hover{background:#1a7dff}' +
          'html .mobile-menu-cta.mobile-menu-cta--join:active,html[data-theme="dark"] .mobile-menu-cta.mobile-menu-cta--join:active{background:#0063e0}' +
          ".mobile-menu-cta--join+.mobile-menu-cta{margin-top:8px}";
        document.head.appendChild(joinStyle);
      }
      mobileJoin = document.createElement("a");
      mobileJoin.className = "mobile-menu-cta mobile-menu-cta--join";
      mobileJoin.id = "mobile-join";
      mobileJoin.href = "/pro.html";
      mobileJoin.textContent = "Join for free";
      mobileJoin.addEventListener("click", function (e) {
        e.preventDefault();
        // site.js closes the mobile menu on Escape.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (state.authenticated) location.href = "account.html";
        else signIn({ signup: "site", title: "Join for free", sub: "Get access to the latest models\nand libraries." });
      });
      mobileSigninCta.parentNode.insertBefore(mobileJoin, mobileSigninCta);
    } else if (state.authenticated && mobileJoin) {
      mobileJoin.remove();
    }
    // 3-dot "More" button becomes the user's avatar while signed in
    // (Figma 1425:38996) — the menu behind it stays the same and already
    // reads Account / Sign out / Support in this state. There is no separate
    // Account button in the nav; this avatar is the way in.
    var moreBtn = document.getElementById("more-btn");
    if (moreBtn) {
      var initial = moreBtn.querySelector(".nav-avatar-initial");
      if (state.authenticated && state.email) {
        if (!initial) {
          initial = document.createElement("span");
          initial.className = "nav-avatar-initial";
          initial.setAttribute("aria-hidden", "true");
          moreBtn.appendChild(initial);
        }
        initial.textContent = state.email.charAt(0);
        moreBtn.classList.add("icon-btn--avatar");
        moreBtn.setAttribute("aria-label", "Account menu");
        moreBtn.setAttribute("title", state.email);
      } else {
        moreBtn.classList.remove("icon-btn--avatar");
        moreBtn.setAttribute("aria-label", "More");
        moreBtn.removeAttribute("title");
        if (initial) initial.remove();
      }
    }
    // Pro-page "Sign in" pill: the avatar carries account access once signed
    // in, so the pill only exists for visitors.
    var navSignin = document.getElementById("nav-signin-btn");
    if (navSignin) navSignin.hidden = state.authenticated;
    // The nav pill (every page except /pro): nothing left to sell once the
    // visitor is signed in AND entitled, so the same pill becomes the way
    // into the Studio — same style, same position. A signed-in visitor
    // without Pro still sees the offer. The narrow-screen rule hides
    // .nav-get-pro-word, so the leading word carries it either way and the
    // pill reads "Pro" / "Studio" when space is tight.
    var entitled = state.authenticated && state.pro;
    var getPro = document.querySelector(".nav-get-pro");
    if (getPro) {
      var getProLabel = getPro.querySelector(".nav-get-pro-label");
      if (getProLabel) {
        getProLabel.innerHTML = entitled
          ? '<span class="nav-get-pro-word">Open </span>Studio'
          : '<span class="nav-get-pro-word">Get </span>Pro';
      }
      getPro.setAttribute("href", entitled ? "/studio/app.html" : "/pro.html");
      getPro.setAttribute("aria-label", entitled ? "Open the Studio" : "Get Libraries Pro");
      /* data-entitled-only: pages where the offer makes no sense (the
         post-checkout success page) carry the pill for its Studio state
         alone and stay bare otherwise. */
      getPro.hidden = getPro.hasAttribute("data-entitled-only") && !entitled;
      /* The account state repaints the pill grey; the Studio link keeps the
         Pro tint the offer wears. */
      getPro.removeAttribute("data-state");
    }
    // Same swap in the mobile menu.
    var mobilePro = document.querySelector(".mobile-menu-link--pro");
    if (mobilePro) {
      mobilePro.textContent = entitled ? "Open Studio" : "Get Pro";
      mobilePro.setAttribute("href", entitled ? "/studio/app.html" : "/pro.html");
      mobilePro.setAttribute("data-state", entitled ? "studio" : "get-pro");
      if (mobilePro.hasAttribute("data-entitled-only")) mobilePro.hidden = !entitled;
    }
    // Library page header: the page ships "Get access" to pricing, and an
    // entitled visitor gets the way into that library's Studio bench instead.
    // data-entitled also brings back the wand and its sparks (playground.css).
    var headStudio = document.querySelector(".detail-head-actions .detail-studio[data-studio-href]");
    if (headStudio) {
      var headStudioLabel = headStudio.querySelector(".t-pro-btn-label");
      if (headStudioLabel) headStudioLabel.textContent = entitled ? "Tune in Studio" : "Get access";
      headStudio.setAttribute("href", entitled ? headStudio.getAttribute("data-studio-href") : "/pro.html");
      headStudio.toggleAttribute("data-entitled", entitled);
    }
    // Footer "Sign in" link (present on every page): label follows auth state.
    var footerLink = document.getElementById("footer-signin");
    if (footerLink) {
      footerLink.textContent = state.authenticated ? "Account" : "Sign in";
    }
    // Signed in, the Free card's CTA leads to the account instead of a sign-up.
    var freeCta = document.querySelector('.pro-price-cta[data-plan="free"]');
    if (freeCta) freeCta.textContent = state.authenticated ? "Go to account" : "Join for free";
    // CTAs reflect entitlement: entitled users manage their plan instead of
    // buying. A Business seat sees Pro as included; a Pro subscriber is
    // offered the upgrade to Business.
    if (state.pro) {
      var soloCta = document.querySelector('.pro-price-cta[data-plan="solo"]');
      var teamCta = document.querySelector('.pro-price-cta[data-plan="team"]');
      if (state.business) {
        if (teamCta) { teamCta.textContent = "Manage subscription"; teamCta.setAttribute("data-action", "portal"); }
        if (soloCta) { soloCta.textContent = "Included in Business"; soloCta.setAttribute("data-action", "portal"); }
      } else {
        if (soloCta) { soloCta.textContent = "Manage subscription"; soloCta.setAttribute("data-action", "portal"); }
        // Checkout reuses their Stripe customer and the webhook retires the
        // Pro subscription, prorated, so they never pay for both.
        if (teamCta) { teamCta.textContent = "Upgrade to Business"; teamCta.removeAttribute("data-action"); }
      }
    }
  }

  // Free plan: a free account (signup "site"), as the menu's "Join for free".
  // Signed in, there is nothing to start, so the card leads to the account.
  function startFree() {
    if (state.authenticated) { location.href = "account.html"; return; }
    signIn({ signup: "site", title: "Join for free", sub: "Get access to the latest models\nand libraries." });
  }

  function selectedBilling() {
    var billing = document.getElementById("pro-billing");
    return (billing && billing.getAttribute("data-billing")) || "monthly";
  }
  function selectedPlan() {
    return selectedBilling() === "annual" ? "yearly" : "monthly";
  }

  function setBusy(el, busy) {
    if (!el) return;
    if (busy) el.setAttribute("aria-busy", "true");
    else el.removeAttribute("aria-busy");
  }

  // A ?code= on the pricing page URL (comp / press / sponsor codes) is passed to
  // checkout, where it takes precedence over the automatic parity discount.
  function urlPromoCode() {
    try {
      var c = new URLSearchParams(location.search).get("code");
      return c ? c.trim().toUpperCase().slice(0, 40) : null;
    } catch (e) { return null; }
  }

  function startCheckout(plan, ctaEl) {
    // Business ("team") → per-seat subscription (buyer adjusts the seat count
    // on Stripe Checkout), monthly or annual only. Pro follows the billing
    // toggle: monthly, annual or lifetime (one-time).
    var billingKind = selectedBilling();
    var payload;
    if (plan === "team") {
      if (billingKind === "lifetime") return;
      payload = { plan: "team", interval: billingKind === "annual" ? "year" : "month" };
    } else if (billingKind === "lifetime") {
      payload = { plan: "lifetime" };
    } else {
      payload = { plan: selectedPlan() };
    }
    var cta = ctaEl || document.querySelector('.pro-price-cta[data-plan="' + (plan || "solo") + '"]');
    setBusy(cta, true);
    var promo = urlPromoCode();
    if (promo) payload.code = promo;
    // Bought from this version of the site (privacy.html: product email).
    payload.promo = true;
    apiJSON("/checkout", "POST", payload)
      .then(function (data) {
        if (data && data.url) location.href = data.url;
        else notify("Checkout is unavailable right now" + (data && data.error ? " (" + data.error + ")" : "") + ".");
      })
      .catch(function () { notify("Couldn't start checkout. Please try again."); })
      .finally(function () { setBusy(cta, false); });
  }

  // ── Team API ────────────────────────────────────────────────────────────────
  // Studio presets on the account: one preset = { name, values: { dark, light } }.
  var presets = {
    list: function (library) { return apiJSON("/presets?library=" + encodeURIComponent(library)); },
    save: function (library, name, values) { return apiJSON("/presets", "POST", { library: library, name: name, values: values }); },
    remove: function (library, name) { return apiJSON("/presets/delete", "POST", { library: library, name: name }); },
  };

  var team = {
    get: function () { return apiJSON("/team"); },
    invite: function (email, role) { return apiJSON("/team/invite", "POST", { email: email, role: role }); },
    resend: function (id) { return apiJSON("/team/invite/resend", "POST", { id: id }); },
    cancel: function (id) { return apiJSON("/team/invite/cancel", "POST", { id: id }); },
    accept: function (token) { return apiJSON("/team/invite/accept", "POST", { token: token }); },
    previewInvite: function (token) { return apiJSON("/team/invite/preview?token=" + encodeURIComponent(token)); },
    remove: function (userId) { return apiJSON("/team/member/remove", "POST", { user_id: userId }); },
    role: function (userId, role) { return apiJSON("/team/member/role", "POST", { user_id: userId, role: role }); },
    transfer: function (userId) { return apiJSON("/team/transfer", "POST", { user_id: userId }); },
    seats: function (n) { return apiJSON("/team/seats", "POST", { seats: n }); },
    rename: function (name) { return apiJSON("/team/rename", "POST", { name: name }); },
  };

  function startPortal() {
    apiJSON("/portal", "POST").then(function (data) {
      if (data && data.url) location.href = data.url;
      else if (data && data.error === "no_billing_customer")
        notify("There's no billing history on this account.\nIf you bought Pro with a different email, sign out and sign in with that one.");
      else notify("Billing portal is unavailable right now." + (data && data.detail ? "\n(" + data.detail + ")" : ""));
    }).catch(function () { notify("Couldn't open the billing portal."); });
  }

  // Request an emailed sign-in code — deliberately link-free, so the session
  // always opens in the browser that asked. Optional deviceCode ties the login
  // to a device-activate flow; inviteToken makes signing in accept a team invite.
  // (Name kept from the magic-link era so existing pages keep working.)
  // `extra.signup` ("model:magnet") lets an address with no plan get a free
  // account.
  function magicLink(email, deviceCode, inviteToken, extra) {
    var body = { email: (email || "").trim() };
    if (deviceCode) body.device_code = deviceCode;
    if (inviteToken) body.invite_token = inviteToken;
    // `promo`: the sign-up box's email choice, false = refused.
    if (extra && extra.signup) {
      body.signup = extra.signup;
      if (typeof extra.promo === "boolean") body.promo = extra.promo;
    }
    return apiJSON("/auth/code/request", "POST", body);
  }
  // Exchange email + typed code for a session in THIS browser.
  function submitCode(email, code) {
    return apiJSON("/auth/code", "POST", { email: (email || "").trim(), code: (code || "").trim() });
  }

  // Approve a device user_code for the currently signed-in user.
  function approveDevice(userCode) {
    return apiJSON("/device/approve", "POST", { user_code: (userCode || "").trim().toUpperCase() });
  }

  // After checkout: resolve the buyer's email from the Stripe session and email a sign-in code.
  function signInFromCheckout(sessionId) {
    return apiJSON("/auth/from-checkout", "POST", { session_id: sessionId });
  }

  // opts: { email?, step? } — the success page prefills the address and jumps
  // straight to the code step after /auth/from-checkout has emailed one.
  function signIn(opts) { openAuthModal(opts); }

  function notify(msg) { window.alert(msg); }

  // Fetch a Pro recipe (markdown) from the API. Resolves to the text or throws.
  function fetchProContent(id, variant) {
    return api("/content/" + encodeURIComponent(id) + "/" + encodeURIComponent(variant || "css"))
      .then(function (r) {
        if (!r.ok) { var e = new Error("content " + r.status); e.status = r.status; throw e; }
        return r.text();
      });
  }

  // Pro copy buttons (.card-copy[data-pro-copy]): entitled users copy the real
  // recipe from the API; everyone else is routed to the Pro page. Delegated so
  // it works on any page that renders Pro cards.
  function wireProCopy() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".card-copy[data-pro-copy]") : null;
      if (!btn) return;
      e.preventDefault();
      var id = btn.getAttribute("data-pro-copy");
      if (!state.pro) { location.href = "pro.html"; return; }
      btn.setAttribute("aria-busy", "true");
      fetchProContent(id, "css")
        .then(function (text) {
          return navigator.clipboard && navigator.clipboard.writeText
            ? navigator.clipboard.writeText(text)
            : Promise.reject(new Error("no clipboard"));
        })
        .then(function () {
          btn.setAttribute("data-copied", "true");
          setTimeout(function () { btn.removeAttribute("data-copied"); }, 1600);
        })
        .catch(function () { notify("Couldn’t copy the Pro recipe. Please try again."); })
        .finally(function () { btn.removeAttribute("aria-busy"); });
    });
  }

  // ── Sign-in modal ──────────────────────────────────────────────────────────
  // ── Spinning counter (transitions-dev 26) ─────────────────────────────────────
  // The Transitions.dev sign-up box's number: each digit is a drum of 0-9 that
  // rolls to its target and lands with a spring. The leading digits stay still;
  // the last two roll up from 0. Used by the sign-up box each time it opens and
  // by the home page's installs badge, once, as the page opens (index.html).
  var REEL = { step: 50 * Math.PI / 180, enterMs: 120, fadeEnd: 1.8, landAt: 0.6, arriveAt: 0.29, clearMs: 200,
    stepDur: 130, stagger: 90, sideScale: 0.7, sideOpacity: 0.17, centerScale: 0.9, anticDur: 100, anticScale: 0.94, landDur: 740, landPeak: 1.03 };
  function reelBezier(x1, y1, x2, y2) {
    function at(a, b, t) { return 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t; }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 20; i++) { if (at(x1, x2, t) < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return at(y1, y2, t);
    };
  }
  var reelEase = reelBezier(0.35, -0.02, 0.43, 1);
  function reelSmooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function reelWave(s) { return s >= 1 ? 0 : Math.exp(-3 * s) * Math.cos(3 * Math.PI * s) * (1 - s); }
  var REEL_TROUGH = (function () { var low = 0; for (var i = 1; i < 400; i++) low = Math.min(low, reelWave(i / 400)); return -low; })();
  function reelRest(col, digit) {
    col.cells.forEach(function (cell, d) {
      cell.style.transform = "none"; cell.style.filter = "none"; cell.style.zIndex = "";
      cell.style.opacity = d === digit ? "1" : "0";
    });
  }
  function reelLook(dist, middle) {
    var angle = Math.min(dist * REEL.step, Math.PI / 2);
    var face = (Math.cos(angle) - Math.cos(REEL.step)) / (1 - Math.cos(REEL.step));
    return {
      angle: angle,
      scale: REEL.sideScale + (middle - REEL.sideScale) * face,
      back: dist <= 1 ? 1 + (REEL.sideOpacity - 1) * dist : REEL.sideOpacity * (1 - (dist - 1) / (REEL.fadeEnd - 1)),
    };
  }
  function reelPlace(col, pos, spread, middle, o, land) {
    var radius = o.offset / Math.sin(REEL.step);
    col.cells.forEach(function (cell, d) {
      var p = (((d - pos) % 10) + 10) % 10;
      if (p > 5) p -= 10;
      var dist = Math.abs(p);
      if (dist >= REEL.fadeEnd) { cell.style.opacity = "0"; return; }
      var l = reelLook(dist, middle);
      var y = (p < 0 ? 1 : -1) * radius * Math.sin(l.angle);
      var blur = (o.centerBlur + (o.sideBlur - o.centerBlur) * Math.min(dist, 1)) * spread;
      var away = Math.max(0, Math.min(1, (dist - 0.3) / 0.5));
      var opacity = l.back * (1 - (1 - spread) * away);
      var scale = l.scale, z = 100 - Math.round(dist * 10);
      if (land && d === col.digit) { y = y * land.arrive + land.lift; scale = land.scale; opacity = land.opacity; z = 200; }
      cell.style.transform = "translateY(" + y.toFixed(2) + "px) scale(" + scale.toFixed(4) + ")";
      cell.style.filter = blur > 0.01 ? "blur(" + blur.toFixed(2) + "px)" : "none";
      cell.style.opacity = opacity.toFixed(3);
      cell.style.zIndex = String(z);
    });
  }
  function injectReelStyle() {
    if (document.getElementById("tp-reel-base")) return;
    var s = document.createElement("style");
    s.id = "tp-reel-base";
    s.textContent =
      // Boxes take the text's own line height, so the number keeps the baseline
      // of the word beside it.
      ".tp-reel{display:inline-flex;align-items:baseline;font-variant-numeric:tabular-nums}" +
      ".tp-reel-col{position:relative;display:inline-block}" +
      ".tp-reel-sizer{visibility:hidden}" +
      ".tp-reel-digit{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;will-change:transform,filter,opacity}" +
      ".tp-reel-sep{display:inline-block}";
    document.head.appendChild(s);
  }
  // Writes n into el, rolling its last two digits. The drums are only there
  // while they move: at rest el holds plain text again.
  function rollNumber(el, n) {
    injectReelStyle();
    if (el.__reelStop) el.__reelStop();
    var str = n.toLocaleString("en-US");
    el.classList.add("tp-reel");
    function settle() {
      el.__reelStop = null;
      el.removeAttribute("role");
      el.removeAttribute("aria-label");
      el.textContent = str;
    }
    if (n % 100 === 0 || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) { settle(); return; }
    var fromStr = (n - (n % 100)).toLocaleString("en-US");
    el.replaceChildren();
    var cols = [];
    [].forEach.call(str, function (ch, i) {
      if (ch === fromStr[i]) {
        var still = document.createElement("span");
        still.className = "tp-reel-sep";
        still.setAttribute("aria-hidden", "true");
        still.textContent = ch;
        el.appendChild(still);
        return;
      }
      var col = document.createElement("span");
      col.className = "tp-reel-col";
      var sizer = document.createElement("span");
      sizer.className = "tp-reel-sizer";
      sizer.textContent = "0";
      col.appendChild(sizer);
      var cells = [];
      for (var d = 0; d < 10; d++) {
        var cell = document.createElement("span");
        cell.className = "tp-reel-digit";
        cell.setAttribute("aria-hidden", "true");
        cell.textContent = String(d);
        col.appendChild(cell);
        cells.push(cell);
      }
      el.appendChild(col);
      cols.push({ cells: cells, digit: +ch, from: +fromStr[i] });
    });
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", str);
    cols.forEach(function (c) { reelRest(c, c.from); });
    // Lengths are in em, so they follow the text size.
    var fs = parseFloat(getComputedStyle(el).fontSize) || 13;
    var o = { offset: 0.52 * fs, sideBlur: Math.max(0.067 * fs, 0.171 * fs - 2.1), centerBlur: 0.042 * fs, anticLift: 0.125 * fs };
    var t0 = performance.now(), raf = 0;
    function tick() {
      var t = performance.now() - t0, running = false;
      cols.forEach(function (c, order) {
        if (c.done) return;
        var local = t - order * REEL.stagger;
        if (local <= 0) { running = true; return; }
        var total = (c.digit - c.from + 10) % 10;
        var pos = c.from + total * reelEase(local / (total * REEL.stepDur));
        var enter = Math.min(1, local / REEL.enterMs);
        if (c.landAt === undefined && c.from + total - pos < REEL.landAt) c.landAt = t;
        var since = c.landAt === undefined ? -1 : t - c.landAt;
        if (since >= REEL.anticDur + REEL.landDur) { reelRest(c, c.digit); c.done = true; return; }
        running = true;
        var middle = 1 + (REEL.centerScale - 1) * enter, spread = enter, land = null;
        if (since >= 0) {
          if (!c.landFrom) c.landFrom = reelLook(c.from + total - pos, middle);
          var arrive = 1 - reelSmooth(since / (REEL.anticDur + REEL.landDur * REEL.arriveAt));
          if (since < REEL.anticDur) {
            var a = reelSmooth(since / REEL.anticDur);
            land = { scale: c.landFrom.scale + (REEL.anticScale - c.landFrom.scale) * a, lift: -o.anticLift * a, opacity: c.landFrom.back + (1 - c.landFrom.back) * a, arrive: arrive };
          } else {
            var sp = since - REEL.anticDur, sn = sp / REEL.landDur, w = reelWave(sn);
            land = { scale: sn < 1 / 6 ? 1 + (REEL.anticScale - 1) * w : 1 - ((REEL.landPeak - 1) * w) / REEL_TROUGH, lift: -o.anticLift * w, opacity: 1, arrive: arrive };
            spread = 1 - Math.min(1, sp / REEL.clearMs);
          }
        }
        reelPlace(c, pos, spread, middle, o, land);
      });
      if (running) raf = requestAnimationFrame(tick);
      else settle();
    }
    el.__reelStop = function () { cancelAnimationFrame(raf); };
    tick();
  }

  // Minimal, reusable email → magic-link dialog (placeholder styling; restyle later).
  // Replaces the old prompt()/alert() flow. Injected once, reused across pages.
  var modalEl = null, lastFocus = null;

  // The sign-up box's members count. Asked for as a signed-out page loads, so
  // the box opens with its line in place; a public number, so local dev reads
  // production's too.
  var people = 0, onPeople = null;
  function loadPeople() {
    fetch("https://api.libraries.dev/stats", { priority: "low" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.users) return;
        people = d.users;
        if (onPeople) onPeople();
      })
      .catch(function () {});
  }

  var modalOpts = {};
  function ensureAuthModal() {
    if (modalEl) return modalEl;
    injectModalStyle();
    modalEl = document.createElement("div");
    modalEl.className = "tp-modal";
    modalEl.setAttribute("hidden", "");
    // Sign-in card (Figma 2330:2574) + input states (Figma 2330:2712).
    // Two steps, one question each: ask for the email, then ask for the code.
    // Both forms on screen together presented two inputs and two buttons at
    // once and left the user deciding which they were meant to use.
    modalEl.innerHTML =
      '<div class="tp-modal-backdrop" data-tp-close></div>' +
      '<div class="tp-modal-card" role="dialog" aria-modal="true" aria-labelledby="tp-modal-title">' +
        '<button type="button" class="tp-modal-x" aria-label="Close" data-tp-close>&times;</button>' +
        // Sign-up only: how many people are on Libraries.dev (GET /stats), as in
        // the Transitions.dev box; its last two digits roll in on each opening.
        '<p class="tp-modal-people" data-people hidden><span data-people-num></span><span class="tp-modal-people-dim">members</span></p>' +
        '<p class="tp-modal-intro" id="tp-modal-title">Enter your email address' +
          '<span class="tp-modal-intro-muted" data-step-sub>The one you used at checkout.</span></p>' +
        '<form class="tp-modal-form" novalidate>' +
          '<div class="tp-modal-field">' +
            '<input class="tp-modal-input" id="tp-modal-email" type="email" name="email" placeholder="you@example.com" autocomplete="email" aria-label="Email address" />' +
            '<p class="tp-modal-error" role="alert" hidden>Please enter a valid email.</p>' +
          '</div>' +
          '<button class="tp-modal-btn" type="submit">Send code</button>' +
          '<button class="tp-modal-btn tp-modal-btn--ghost" type="button" data-tp-close>Back</button>' +
        '</form>' +
        '<form class="tp-modal-form tp-modal-code-form" novalidate hidden>' +
          '<div class="tp-modal-field">' +
            '<input class="tp-modal-input" id="tp-modal-code" type="text" name="code" placeholder="XXXX-XXXX" autocomplete="one-time-code" spellcheck="false" inputmode="text" style="text-transform:uppercase" aria-label="One-time code" />' +
            '<p class="tp-modal-error" role="alert" hidden>That code didn\u2019t work \u2014 check it and try again.</p>' +
          '</div>' +
          '<button class="tp-modal-btn" type="submit">Verify</button>' +
          '<button class="tp-modal-btn tp-modal-btn--ghost" type="button" data-tp-restart>Use a different email</button>' +
        '</form>' +
        '<p class="tp-modal-note" role="status" hidden></p>' +
        '<p class="tp-modal-foot">No access? <a href="pro.html">Get Pro</a></p>' +
        // Sign-up only: the right to refuse product email, offered as the
        // address is given (privacy.html).
        '<label class="tp-modal-choice" data-promo hidden><input type="checkbox" /><span>Don\u2019t email me about new releases and plans</span></label>' +
        '<p class="tp-modal-legal">By continuing, you agree to our <a href="/terms.html" target="_blank" rel="noopener">Terms</a> ' +
          'and acknowledge our <a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a>.</p>' +
      "</div>";
    document.body.appendChild(modalEl);

    modalEl.addEventListener("click", function (e) {
      if (e.target.hasAttribute("data-tp-close")) closeAuthModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modalEl.hasAttribute("hidden")) closeAuthModal();
    });

    // Step control. The card shows exactly one form at a time; the heading and
    // sub-line change with it so the user is answering one question per screen.
    var emailForm = modalEl.querySelector(".tp-modal-form:not(.tp-modal-code-form)");
    var codeFormEl = modalEl.querySelector(".tp-modal-code-form");
    var titleEl = modalEl.querySelector(".tp-modal-intro");
    var peopleEl = modalEl.querySelector("[data-people]");
    var peopleNum = modalEl.querySelector("[data-people-num]");
    var peopleWanted = false;
    function paintPeople(show) {
      peopleWanted = show;
      peopleEl.hidden = !(show && people);
      if (show && people) rollNumber(peopleNum, people);
    }
    onPeople = function () {
      if (peopleWanted && !modalEl.hasAttribute("hidden")) paintPeople(true);
    };
    if (!people) loadPeople();
    function showStep(step, email) {
      var code = step === "code";
      emailForm.hidden = code;
      codeFormEl.hidden = !code;
      modalEl.querySelector("[data-promo]").hidden = code || !modalOpts.signup;
      paintPeople(!code && !!modalOpts.signup);
      titleEl.firstChild.nodeValue = code ? "Enter one-time password" : (modalOpts.title || "Enter your email address");
      var sub = titleEl.querySelector("[data-step-sub]");
      if (sub) sub.textContent = code
        ? "We sent it to " + (email || "your inbox") + "."
        : (modalOpts.sub || "The one you used at checkout.");
      var focusEl = modalEl.querySelector(code ? "#tp-modal-code" : "#tp-modal-email");
      setTimeout(function () { if (focusEl) focusEl.focus(); }, 0);
    }
    modalEl.__showStep = showStep;

    // "Use a different email" returns to step one rather than closing, so a
    // typo in the address costs one click instead of restarting the flow.
    var restart = modalEl.querySelector("[data-tp-restart]");
    if (restart) {
      restart.addEventListener("click", function () {
        var note = modalEl.querySelector(".tp-modal-note");
        setModalNote(note, "", "");
        codeFormEl.querySelector(".tp-modal-error").hidden = true;
        codeFormEl.querySelector(".tp-modal-input").value = "";
        showStep("email");
      });
    }

    var input = modalEl.querySelector("#tp-modal-email");
    var errEl = emailForm.querySelector(".tp-modal-error");
    function setError(on) {
      input.classList.toggle("is-error", on);
      errEl.hidden = !on;
      if (on) {
        // Replay the shake from a clean baseline (remove → reflow → add).
        input.classList.remove("is-shaking");
        void input.offsetWidth;
        input.classList.add("is-shaking");
        setTimeout(function () { input.classList.remove("is-shaking"); }, 300);
      }
    }
    input.addEventListener("input", function () { setError(false); });

    emailForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = emailForm.querySelector(".tp-modal-btn");
      var note = modalEl.querySelector(".tp-modal-note");
      var email = input.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setError(true); input.focus(); return; }
      setError(false);
      btn.disabled = true; btn.textContent = "Sending…";
      var extra = {
        signup: modalOpts.signup,
        promo: !modalEl.querySelector("[data-promo] input").checked,
      };
      // A dropped request (flaky network, a blocker) gets one quiet retry
      // before the person sees anything.
      magicLink(email, null, null, extra)
        .catch(function () {
          return new Promise(function (r) { setTimeout(r, 800); })
            .then(function () { return magicLink(email, null, null, extra); });
        })
        .then(function (data) {
          // apiJSON resolves on any status, so a refusal arrives here, not in
          // .catch — without this the modal promised an email that was never
          // sent.
          if (data && data.error === "no_plan") {
            // No account for this address: say so, and offer the free
            // sign-up with the address already filled in.
            setModalNote(note,
              "No Libraries.dev account uses that email. Bought Pro with a different address? Try that one, or join for free.",
              "err");
            var join = document.createElement("button");
            join.type = "button";
            join.className = "tp-modal-note-action";
            join.textContent = "Join for free with this email";
            join.addEventListener("click", function () {
              openAuthModal({ signup: "site", title: "Join for free", sub: "Get access to the latest models\nand libraries.", email: email });
            });
            note.appendChild(document.createElement("br"));
            note.appendChild(join);
            return;
          }
          if (data && (data.error === "invalid_email" || data.error === "email_undeliverable" || data.error === "email_ascii")) {
            setError(true);
            setModalNote(note, "That email address doesn’t look right. Please check it.", "err");
            return;
          }
          if (data && (data.error === "rate_limited" || data.error === "too_many_requests")) {
            setModalNote(note, "Too many tries in a row. Wait a minute, then send the code again.", "err");
            return;
          }
          if (data && data.error) {
            setModalNote(note, "Couldn’t send the code. Please try again in a minute.", "err");
            return;
          }
          // The step itself already says an email was sent and to which address;
          // a second confirmation line only competes with it.
          setModalNote(note, "", "");
          if (modalEl.__showStep) modalEl.__showStep("code", email);
        })
        .catch(function () {
          setModalNote(note, "Couldn’t reach Libraries.dev. Check your connection, or allow libraries.dev in your ad or content blocker, then try again.", "err");
        })
        .finally(function () { btn.disabled = false; btn.textContent = "Send code"; });
    });

    // Typed-code path — the only path: verifies the code and opens the session.
    var codeForm = codeFormEl;
    codeForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var cInput = codeForm.querySelector("input");
      var cErr = codeForm.querySelector(".tp-modal-error");
      var cBtn = codeForm.querySelector(".tp-modal-btn");
      var note = modalEl.querySelector(".tp-modal-note");
      var code = cInput.value.trim();
      if (!code) { cErr.hidden = false; cInput.focus(); return; }
      cErr.hidden = true;
      cBtn.disabled = true; cBtn.textContent = "Verifying…";
      apiJSON("/auth/code", "POST", { email: input.value.trim(), code: code })
        .then(function (r) {
          if (r && r.ok) {
            setModalNote(note, "Signed in.", "ok");
            var done = modalOpts.onSignedIn;
            // Join for free (no action to resume) goes on to the welcome page.
            var welcome = !done && modalOpts.signup === "site";
            return refreshMe().then(function () {
              if (welcome) { location.href = "/welcome.html"; return; }
              closeAuthModal(); if (done) done();
            });
          }
          cErr.textContent = r && r.error === "too_many_attempts"
            ? "Too many tries — request a fresh code."
            : "That code didn’t work — check it and try again.";
          cErr.hidden = false;
          cInput.classList.remove("is-shaking"); void cInput.offsetWidth; cInput.classList.add("is-shaking");
          setTimeout(function () { cInput.classList.remove("is-shaking"); }, 300);
        })
        .catch(function () { cErr.hidden = false; })
        .finally(function () { cBtn.disabled = false; cBtn.textContent = "Verify"; });
    });
    return modalEl;
  }

  function setModalNote(note, msg, kind) {
    note.textContent = msg; note.hidden = !msg;
    note.setAttribute("data-kind", kind || "");
  }

  // opts: { email?, step?, signup?, title?, sub?, onSignedIn? }. With `signup`
  // the box creates a free account (title and sub-line say what for) and
  // drops the "Get Pro" footer.
  function openAuthModal(opts) {
    var m = ensureAuthModal();
    modalOpts = opts || {};
    lastFocus = document.activeElement;
    setModalNote(m.querySelector(".tp-modal-note"), "", "");
    m.querySelector(".tp-modal-foot").hidden = !!modalOpts.signup;
    if (opts && opts.email) m.querySelector("#tp-modal-email").value = opts.email;
    if (m.__showStep) m.__showStep(opts && opts.step === "code" ? "code" : "email", opts && opts.email);
    m.classList.remove("is-closing");
    m.removeAttribute("hidden");
    // Reflow so the enter transition plays from the closed (scale .96 / opacity 0) state.
    void m.offsetWidth;
    m.classList.add("is-open");
    var input = m.querySelector(".tp-modal-input");
    setTimeout(function () { input.focus(); }, 0);
  }

  function closeAuthModal() {
    if (!modalEl || modalEl.hasAttribute("hidden")) return;
    modalEl.classList.remove("is-open");
    modalEl.classList.add("is-closing");
    setTimeout(function () {
      modalEl.classList.remove("is-closing");
      modalEl.setAttribute("hidden", "");
    }, 150);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function injectModalStyle() {
    if (document.getElementById("tp-modal-base")) return;
    // Sign-in card: 369px, r24, white, ring shadows (Figma 2330:2574).
    // Inputs: 40px pill, #dcdcdc → focus #585858 1.5px → error #e23014 (2330:2712).
    var s = document.createElement("style");
    s.id = "tp-modal-base";
    s.textContent =
      ".tp-modal{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;" +
      "font-family:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}" +
      ".tp-modal[hidden]{display:none}" +
      // Modal open/close (transitions-dev 06): backdrop fades, card scales 0.96 -> 1.
      ".tp-modal-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.45);opacity:0;" +
      "transition:opacity 250ms cubic-bezier(0.22,1,0.36,1)}" +
      ".tp-modal-card{position:relative;width:min(92vw,369px);box-sizing:border-box;background:#fff;color:#0d0d0d;" +
      "border-radius:24px;padding:20px;display:flex;flex-direction:column;gap:24px;" +
      "box-shadow:0 1px 3px rgba(0,0,0,.04)," +
      "inset 0 0 0 1px rgba(0,0,0,.06),inset 0 -1px 0 0 rgba(0,0,0,.06),inset 0 0 0 1px rgba(196,196,196,.1);" +
      "opacity:0;transform:scale(.96);transform-origin:center;will-change:transform,opacity;" +
      "transition:transform 250ms cubic-bezier(0.22,1,0.36,1),opacity 250ms cubic-bezier(0.22,1,0.36,1)}" +
      ".tp-modal.is-open .tp-modal-backdrop{opacity:1}" +
      ".tp-modal.is-open .tp-modal-card{opacity:1;transform:scale(1)}" +
      ".tp-modal.is-closing .tp-modal-backdrop{opacity:0;transition:opacity 150ms cubic-bezier(0.22,1,0.36,1)}" +
      ".tp-modal.is-closing .tp-modal-card{opacity:0;transform:scale(.96);" +
      "transition:transform 150ms cubic-bezier(0.22,1,0.36,1),opacity 150ms cubic-bezier(0.22,1,0.36,1)}" +
      'html[data-theme="dark"] .tp-modal-card{background:#1b1b1d;color:#f2f2f2}' +
      ".tp-modal-x{position:absolute;top:14px;right:16px;border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:inherit;opacity:.55;padding:2px;" +
      "transition:opacity 120ms ease,scale 120ms cubic-bezier(0.22,1,0.36,1)}" +
      ".tp-modal-x:hover{opacity:.9}" +
      ".tp-modal-x:active{scale:.9}" +
      ".tp-modal-intro{margin:0;font-size:16px;line-height:24.2px;font-weight:400;padding-right:20px}" +
      // Members: plain muted text, number and word in one color.
      ".tp-modal-people{margin:0 0 -19px;color:#8a8a8a;font-size:13px;font-weight:400;line-height:16px;font-variant-numeric:tabular-nums}" +
      ".tp-modal-people[hidden]{display:none}" +
      ".tp-modal-people-dim{margin-left:4px}" +
      // pre-line: a sub-line may set its own break ("\n").
      ".tp-modal-intro-muted{color:#8a8a8a;display:block;white-space:pre-line}" +
      ".tp-modal-form{display:flex;flex-direction:column;gap:12px}" +
      // An author display rule outranks the UA [hidden] style, so every element
      // this modal toggles needs its own companion rule. Without it the code
      // form was permanently on screen.
      ".tp-modal-form[hidden],.tp-modal-note[hidden],.tp-modal-error[hidden],.tp-modal-foot[hidden]{display:none}" +
      ".tp-modal-field{display:flex;flex-direction:column;gap:6px}" +
      ".tp-modal-label{font-size:13px;line-height:1.4;color:#4d4d4d}" +
      'html[data-theme="dark"] .tp-modal-label{color:#b5b5b5}' +
      ".tp-modal-input{width:100%;box-sizing:border-box;height:40px;padding:4px 4px 4px 12px;" +
      "font-family:inherit;font-size:13px;line-height:1.4;color:#0f0f0f;" +
      "background:#fff;border:1px solid #dcdcdc;border-radius:60px;outline:none;" +
      "will-change:transform;transition:border-color 120ms ease}" +
      ".tp-modal-input::placeholder{color:#828282}" +
      // 16px on phones and touch screens, so iOS Safari does not zoom the
      // page when a field takes focus (as on Transitions.dev).
      "@media (max-width:767px),(pointer:coarse){.tp-modal-input{font-size:16px}}" +
      ".tp-modal-input:focus{border:1.5px solid #585858;padding-left:11.5px}" +
      ".tp-modal-input.is-error,.tp-modal-input.is-error:focus{border:1.5px solid #e23014;padding-left:11.5px}" +
      'html[data-theme="dark"] .tp-modal-input{background:#151517;color:#f2f2f2;border-color:#3a3a3d}' +
      'html[data-theme="dark"] .tp-modal-input:focus{border-color:#a5a5a5}' +
      'html[data-theme="dark"] .tp-modal-input.is-error{border-color:#e23014}' +
      ".tp-modal-error{margin:-2px 0 0;font-size:13px;line-height:1.4;color:#d62b11}" +
      ".tp-modal-btn{width:100%;height:40px;border:0;border-radius:26px;background:#17181c;color:#fff;" +
      "font-family:inherit;font-size:13px;line-height:13px;font-weight:500;cursor:pointer;" +
      "box-shadow:0 1px 2px rgba(0,0,0,.2);transition:scale 120ms cubic-bezier(0.22,1,0.36,1),opacity 120ms ease}" +
      ".tp-modal-btn:not([disabled]):active{scale:.96}" +
      ".tp-modal-btn[disabled]{opacity:.6;cursor:default}" +
      'html[data-theme="dark"] .tp-modal-btn{background:#f2f2f2;color:#111}' +
      // Site secondary tokens: the 0 1px 2px shadow belongs to the PRIMARY
      // variant only. Doubled class so this outranks the themed base rule.
      ".tp-modal-btn.tp-modal-btn--ghost{background:#e9e9e9;color:#17181c;box-shadow:none}" +
      ".tp-modal-btn.tp-modal-btn--ghost:hover{background:#e0e0e0}" +
      'html[data-theme="dark"] .tp-modal-btn.tp-modal-btn--ghost{background:#2a2a2c;color:#f2f2f2}' +
      'html[data-theme="dark"] .tp-modal-btn.tp-modal-btn--ghost:hover{background:#333336}' +
      ".tp-modal-note{margin:0;font-size:13px;line-height:1.4}" +
      '.tp-modal-note[data-kind="ok"]{color:#16a34a}' +
      '.tp-modal-note[data-kind="err"]{color:#d62b11}' +
      ".tp-modal-note-action{margin-top:6px;padding:0;border:0;background:none;font:inherit;font-weight:500;color:var(--tp-modal-text,#17181c);text-decoration:underline;text-underline-offset:2px;cursor:pointer}" +
      'html[data-theme="dark"] .tp-modal-note-action{color:#e5e5e5}' +
      ".tp-modal-foot{margin:0;font-size:13px;line-height:16px;color:#17181c}" +
      ".tp-modal-foot a{color:inherit;font-weight:500;text-decoration:none}" +
      ".tp-modal-foot a:hover{text-decoration:underline}" +
      'html[data-theme="dark"] .tp-modal-foot{color:#e5e5e5}' +
      // Sign-up's email choice, sitting with the legal line under it.
      ".tp-modal-choice{display:flex;align-items:center;gap:8px;width:fit-content;margin:-12px 0 0;font-size:12px;line-height:17px;color:#767676;cursor:pointer}" +
      ".tp-modal-choice[hidden]{display:none}" +
      ".tp-modal-choice input{flex:none;width:14px;height:14px;margin:0;accent-color:#17181c;cursor:pointer}" +
      'html[data-theme="dark"] .tp-modal-choice{color:#8a8a8a}' +
      'html[data-theme="dark"] .tp-modal-choice input{accent-color:#f2f2f2;color-scheme:dark}' +
      // Terms and Privacy, on both steps. Pulled up to sit with what it follows.
      ".tp-modal-legal{margin:-12px 0 0;font-size:12px;line-height:17px;color:#767676}" +
      ".tp-modal-legal a{color:inherit;text-decoration:underline;text-underline-offset:2px}" +
      ".tp-modal-legal a:hover{color:#17181c}" +
      'html[data-theme="dark"] .tp-modal-legal{color:#8a8a8a}' +
      'html[data-theme="dark"] .tp-modal-legal a:hover{color:#f2f2f2}' +
      // Error-state-shake (transitions-dev 12) on invalid submit.
      ".tp-modal-input.is-shaking{animation:tp-shake 280ms linear}" +
      "@keyframes tp-shake{" +
      "0%{transform:translateX(0);animation-timing-function:cubic-bezier(0.22,1,0.36,1)}" +
      "28.57%{transform:translateX(6px);animation-timing-function:cubic-bezier(0.22,1,0.36,1)}" +
      "57.14%{transform:translateX(-6px);animation-timing-function:cubic-bezier(0.22,1,0.36,1)}" +
      "78.57%{transform:translateX(4px);animation-timing-function:cubic-bezier(0.22,1,0.36,1)}" +
      "100%{transform:translateX(0)}}" +
      "@media (prefers-reduced-motion:reduce){" +
      ".tp-modal-card,.tp-modal-backdrop,.tp-modal-btn,.tp-modal-x{transition:none!important}" +
      ".tp-modal-input{animation:none!important;transform:none!important}}";
    document.head.appendChild(s);
  }

  // Inject a "Pro" badge into any card tagged data-pro="true". Purely visual — the base
  // style is minimal and low-specificity so page CSS added later overrides it easily.
  function mountProBadges() {
    injectBadgeStyle();
    var cards = document.querySelectorAll('.card[data-pro="true"]');
    cards.forEach(function (card) {
      if (card.querySelector(".card-pro-badge")) return;
      var badge = document.createElement("span");
      badge.className = "card-pro-badge";
      badge.textContent = "Pro";
      var host = card.querySelector(".card-stage") || card;
      host.appendChild(badge);
    });
  }

  function injectBadgeStyle() {
    if (document.getElementById("pro-badge-base")) return;
    // Blue "Pro" pill (Figma 2330:2845): 18px tall, radius 50, blue-6% wash,
    // layered inset rings. Positioned top-right of the card stage.
    var style = document.createElement("style");
    style.id = "pro-badge-base";
    style.textContent =
      '.card[data-pro="true"]{position:relative}' +
      ".card-pro-badge{position:absolute;top:10px;right:10px;z-index:11;" +
      "display:inline-flex;align-items:center;justify-content:center;" +
      "height:18px;padding:0 6px;border-radius:50px;" +
      "background:rgba(0,115,255,0.06);" +
      "font:500 11px/1.4 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;" +
      "color:rgba(0,83,227,0.8);pointer-events:none;" +
      "box-shadow:0 1px 3px rgba(0,0,0,0.04)," +
      "inset 0 0 0 1px rgba(0,101,208,0.1)," +
      "inset 0 -1px 0 0 rgba(0,0,0,0.06)," +
      "inset 0 0 0 1px rgba(196,196,196,0.1)}" +
      'html[data-theme="dark"] .card-pro-badge{background:rgba(0,115,255,0.16);color:rgba(122,168,255,0.95)}';
    document.head.appendChild(style);
  }

  function wire() {
    document.querySelectorAll(".pro-price-cta[data-plan]").forEach(function (cta) {
      cta.addEventListener("click", function (e) {
        e.preventDefault();
        if (cta.getAttribute("aria-disabled") === "true") return;
        var action = cta.getAttribute("data-action");
        var plan = cta.getAttribute("data-plan");
        if (action === "portal") startPortal();
        else if (plan === "free") startFree();
        else startCheckout(plan, cta);
      });
    });
    var signin = document.getElementById("pm-signin");
    if (signin) {
      signin.addEventListener("click", function (e) {
        e.preventDefault();
        // Signed-in users go to their account; everyone else gets the modal.
        if (state.authenticated) location.href = "account.html";
        else signIn();
      });
    }
    var navSignin = document.getElementById("nav-signin-btn");
    if (navSignin) {
      navSignin.addEventListener("click", function (e) {
        e.preventDefault();
        // Hidden once signed in; guard anyway so a stale click never re-prompts.
        if (state.authenticated) location.href = "account.html";
        else signIn();
      });
    }
    // Footer "Sign in" — opens the modal on pages that load this client;
    // its href="/pro.html" is the fallback on pages that don't.
    var footerSignin = document.getElementById("footer-signin");
    if (footerSignin) {
      footerSignin.addEventListener("click", function (e) {
        e.preventDefault();
        if (state.authenticated) location.href = "account.html";
        else signIn();
      });
    }
    // Mobile menu "Sign in" — same behaviour as the footer link; the
    // href="/pro.html" is the fallback on pages without this client.
    var mobileSignin = document.getElementById("mobile-signin");
    if (mobileSignin) {
      mobileSignin.addEventListener("click", function (e) {
        e.preventDefault();
        if (state.authenticated) location.href = "account.html";
        else signIn();
      });
    }
    // Paint the cached (optimistic) auth state first so the nav doesn't flash
    // "Get Pro" before /me answers. `resolved` stays false, so nothing that
    // needs a confirmed answer treats this as authoritative.
    var cached = readAuthCache();
    if (cached) {
      state.authenticated = !!cached.a;
      state.pro = !!cached.p;
      state.email = typeof cached.e === "string" ? cached.e : null;
      paintAuth();
      // Page gates (detail paywall, index badges) listen for pro:me — without
      // this they stayed locked until /me answered, so a returning Pro user saw
      // an "Account" nav above a signed-out paywall for the whole round trip.
      // `resolved` is still false, so nothing treats this as authoritative, and
      // /me re-locks the moment it disagrees.
      document.dispatchEvent(new CustomEvent("pro:me", { detail: state }));
    } else {
      // No cache: paint signed out (the menu's "Sign up") until /me answers.
      paintAuth();
    }
    mountProBadges();
    wireProCopy();
    if (!state.authenticated) loadPeople();
    refreshMe();
    refreshGeo();
  }

  if (document.readyState !== "loading") wire();
  else document.addEventListener("DOMContentLoaded", wire);
})();
