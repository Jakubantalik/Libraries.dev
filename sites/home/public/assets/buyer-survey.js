/*
 * Buyer survey: asks Pro members why they bought and which library or model
 * matters most to them, then sends the answers to PostHog as one anonymous
 * event, "pro feedback sent" (see public/posthog.js: no cookies, memory
 * persistence, no person profile, so the answers are not tied to anyone).
 *
 * Mount: <div data-buyer-survey="success"></div> (shown at once, right after
 * checkout) or data-buyer-survey="account" (shown only to signed-in Pro
 * members who have not answered or dismissed it on this browser).
 *
 * Event properties:
 *   reason    why they bought (one of REASONS ids)
 *   favorite  library or model that matters most (one of PICKS ids)
 *   comment   optional free text, at most 300 characters
 *   plan      pro | business | lifetime | unknown
 *   placement success | account
 */
(function () {
  "use strict";

  var STORE_KEY = "ld-buyer-survey-v1";

  var REASONS = [
    ["library", "A specific library"],
    ["model", "A model"],
    ["studio", "Studio customization"],
    ["agent", "Studio AI agent"],
    ["license", "Commercial license"],
    ["skill", "Pro agent skill"],
    ["support", "Supporting the work"],
    ["other", "Something else"],
  ];

  var PICKS = [
    ["border-beam", "Border beam"],
    ["thinking-orbs", "Thinking orbs"],
    ["gooey", "Gooey"],
    ["voice", "Voice"],
    ["voice-ring", "Voice ring"],
    ["distortion-waves", "Distortion waves"],
    ["bot-avatars", "Bot avatars"],
    ["metal", "Metal"],
    ["image", "Image"],
    ["magnetic-ui", "Magnetic UI"],
    ["voice-position", "Voice position"],
    ["mood-recognition", "Mood recognition"],
    ["not-sure", "Not sure yet"],
  ];

  var CSS = [
    ".bsv{width:100%;max-width:460px;margin:40px auto 0;padding:20px;border-radius:24px;text-align:left;",
    "background:var(--card-bg,#fff);box-shadow:var(--card-shadow,0 1px 3px rgba(0,0,0,.04)),",
    "inset 0 0 0 1px color-mix(in srgb,var(--text,#0d0d0d) 8%,transparent);position:relative;box-sizing:border-box}",
    ".bsv--account{max-width:none;margin:0 0 12px}",
    ".bsv[hidden]{display:none}",
    ".bsv-title{margin:0;font-size:15px;line-height:20px;font-weight:500;color:var(--text)}",
    ".bsv-sub{margin:4px 0 0;font-size:13px;line-height:20px;color:var(--text-muted);text-wrap:pretty}",
    ".bsv-q{border:0;margin:18px 0 0;padding:0;min-width:0}",
    ".bsv-q legend{padding:0;margin:0 0 10px;font-size:13px;line-height:20px;font-weight:500;color:var(--text)}",
    ".bsv-chips{display:flex;flex-wrap:wrap;gap:6px}",
    ".bsv-chip{position:relative;display:inline-flex}",
    ".bsv-chip input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}",
    ".bsv-chip span{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:14px;font-size:13px;line-height:1;",
    "color:var(--text);background:color-mix(in srgb,var(--text,#0d0d0d) 6%,transparent);",
    "transition:background-color 150ms ease,color 150ms ease,box-shadow 150ms ease,transform 100ms ease;user-select:none;pointer-events:none}",
    ".bsv-chip:hover span{background:color-mix(in srgb,var(--text,#0d0d0d) 10%,transparent)}",
    ".bsv-chip input:checked+span{background:#0071fc;color:#fff}",
    ".bsv-chip input:focus-visible+span{box-shadow:0 0 0 2px var(--bg,#fff),0 0 0 4px #0071fc}",
    ".bsv-chip:active span{transform:scale(.97)}",
    ".bsv-text{display:block;width:100%;box-sizing:border-box;min-height:64px;resize:vertical;padding:10px 12px;border:0;border-radius:12px;",
    "font:inherit;font-size:13px;line-height:20px;color:var(--text);background:color-mix(in srgb,var(--text,#0d0d0d) 5%,transparent);",
    "outline:none;transition:box-shadow 150ms ease}",
    ".bsv-text::placeholder{color:var(--text-faint,#8f8f8f)}",
    ".bsv-text:focus-visible{box-shadow:0 0 0 2px #0071fc}",
    ".bsv-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px}",
    ".bsv-note{margin:0;font-size:12px;line-height:16px;color:var(--text-faint,#8f8f8f)}",
    ".bsv-send{height:32px;padding:0 14px;border:0;border-radius:24px;font:inherit;font-size:13px;font-weight:500;color:#fff;",
    "background:#0071fc;cursor:pointer;transition:background-color 150ms ease,opacity 150ms ease,transform 100ms ease}",
    ".bsv-send:hover{background:#1a7dff}",
    ".bsv-send:active{transform:scale(.97)}",
    ".bsv-send:disabled{opacity:.4;cursor:default;transform:none;background:#0071fc}",
    ".bsv-close{position:absolute;top:14px;right:14px;width:28px;height:28px;border:0;border-radius:14px;padding:0;display:grid;place-items:center;",
    "color:var(--text-muted);background:transparent;cursor:pointer;transition:background-color 150ms ease}",
    ".bsv-close:hover{background:color-mix(in srgb,var(--text,#0d0d0d) 8%,transparent)}",
    ".bsv-close svg{width:12px;height:12px}",
    ".bsv-thanks{margin:0;font-size:14px;line-height:20px;color:var(--text);animation:bsv-in 240ms ease both}",
    ".bsv-thanks span{display:block;margin-top:2px;font-size:13px;color:var(--text-muted)}",
    ".bsv-thanks a{color:var(--text);text-decoration:underline;text-underline-offset:2px;text-decoration-color:color-mix(in srgb,currentColor 50%,transparent);transition:text-decoration-color 180ms ease}",
    ".bsv-thanks a:hover{text-decoration-color:currentColor}",
    "@keyframes bsv-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}",
    "@media (prefers-reduced-motion:reduce){.bsv-thanks{animation:none}.bsv-chip span,.bsv-send{transition:none}}",
  ].join("");

  function readStore() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function writeStore(v) {
    try { localStorage.setItem(STORE_KEY, v); } catch (e) {}
  }

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function chips(name, options) {
    return el("div", { class: "bsv-chips" }, options.map(function (o) {
      return el("label", { class: "bsv-chip" }, [
        el("input", { type: "radio", name: name, value: o[0] }),
        el("span", { text: o[1] }),
      ]);
    }));
  }

  function planOf(state) {
    if (!state || !state.pro) return "unknown";
    if (state.lifetime) return "lifetime";
    if (state.business) return "business";
    return "pro";
  }

  function capture(props) {
    var ph = window.posthog;
    if (ph && typeof ph.capture === "function") ph.capture("pro feedback sent", props);
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) console.info("[buyer-survey]", props);
  }

  var uid = 0;
  function render(mount, placement) {
    uid += 1;
    var id = "bsv" + uid;
    var dismissable = placement === "account";

    var form = el("form", { class: "bsv" + (dismissable ? " bsv--account" : ""), "aria-labelledby": id + "-t", novalidate: "" });
    form.appendChild(el("p", { class: "bsv-title", id: id + "-t", text: "What made you get Pro?" }));
    form.appendChild(el("p", { class: "bsv-sub", text: "Two taps. It tells us what to build next." }));

    var q1 = el("fieldset", { class: "bsv-q" }, [el("legend", { text: "The main reason" }), chips(id + "-reason", REASONS)]);
    var q2 = el("fieldset", { class: "bsv-q" }, [el("legend", { text: "The library or model that matters most" }), chips(id + "-pick", PICKS)]);
    var ta = el("textarea", { class: "bsv-text", maxlength: "300", rows: "2", placeholder: "What should we build next? (optional)", "aria-label": "What should we build next? (optional)" });
    var q3 = el("div", { class: "bsv-q" }, [ta]);
    form.appendChild(q1);
    form.appendChild(q2);
    form.appendChild(q3);

    var send = el("button", { type: "submit", class: "bsv-send", text: "Send", disabled: "" });
    form.appendChild(el("div", { class: "bsv-actions" }, [
      el("p", { class: "bsv-note", text: "Anonymous. Please leave out personal details." }),
      send,
    ]));

    if (dismissable) {
      var close = el("button", { type: "button", class: "bsv-close", "aria-label": "Hide this question" });
      close.innerHTML = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';
      close.addEventListener("click", function () {
        writeStore("dismissed");
        form.hidden = true;
      });
      form.appendChild(close);
    }

    function value(name) {
      var c = form.querySelector('input[name="' + name + '"]:checked');
      return c ? c.value : null;
    }
    form.addEventListener("change", function () {
      // The reason alone is enough to send; the rest is a bonus.
      if (value(id + "-reason")) send.removeAttribute("disabled");
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var reason = value(id + "-reason");
      if (!reason) return;
      var TP = window.LibrariesPro;
      var comment = ta.value.replace(/\s+/g, " ").trim().slice(0, 300);
      var props = {
        reason: reason,
        favorite: value(id + "-pick") || "skipped",
        plan: planOf(TP && TP.state),
        placement: placement,
      };
      if (comment) props.comment = comment;
      capture(props);
      writeStore("sent");

      form.innerHTML = "";
      var thanks = el("p", { class: "bsv-thanks", role: "status", text: "Thank you, that helps a lot." });
      var more = el("span", { text: "Write to " });
      more.appendChild(el("a", { href: "mailto:hello@libraries.dev?subject=Pro%20feedback", text: "hello@libraries.dev" }));
      more.appendChild(document.createTextNode(" any time if there is more to say."));
      thanks.appendChild(more);
      form.appendChild(thanks);
    });

    mount.appendChild(form);
    return form;
  }

  function init() {
    var mounts = document.querySelectorAll("[data-buyer-survey]");
    if (!mounts.length) return;
    var style = el("style", { "data-buyer-survey-css": "" });
    style.textContent = CSS;
    document.head.appendChild(style);

    Array.prototype.forEach.call(mounts, function (mount) {
      var placement = mount.getAttribute("data-buyer-survey") || "success";
      if (placement !== "account") {
        if (readStore() !== "sent") render(mount, placement);
        return;
      }
      // Account page: only Pro members who have not answered or hidden it.
      if (readStore()) return;
      var form = null;
      function sync(state) {
        var show = !!(state && state.authenticated && state.pro) && !readStore();
        if (show && !form) form = render(mount, placement);
        if (form && !show && !form.querySelector(".bsv-thanks")) form.hidden = true;
        else if (form && show) form.hidden = false;
      }
      document.addEventListener("pro:me", function (e) { sync(e.detail); });
      var TP = window.LibrariesPro;
      if (TP && TP.state && TP.state.resolved) sync(TP.state);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
