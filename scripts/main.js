/* =========================================================
   RUNEGUN MOD · MISCELLANEOUS BUG FIXES
   A small collection of base-game annoyances that can be fixed
   from outside the base files:

     · GLOW and KILL FEEDBACK are real desktop settings — the halo
       budget and the photosensitivity/performance valve — but the
       base stylesheet marks their rows as touch-only, so PC players
       never see them. Show those rows on every platform.
     · The score/re-roll HUD block can overlap the mobile DASH button
       and intercept its touch. Let touches pass through its readouts
       while keeping the PAUSE button interactive.

   Nothing here edits the base game; the fix is a stylesheet and a
   settings-open shim, so a new base build can be dropped in safely.
   ========================================================= */
(function () {
  "use strict";

  (function (ModAPI) {
    if (window.__miscFixesInstalled) return;
    window.__miscFixesInstalled = true;

    const STYLE_ID = "misc-fixes-css";
    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement("style");
      st.id = STYLE_ID;
      /* .aim-mode-row is display:none until body.touch, but GLOW and KILL
         FEEDBACK apply to the canvas on every platform. Force just those two
         rows visible when the page has no touch class. */
      st.textContent =
        "body:not(.touch) #glowRow," +
        "body:not(.touch) #juiceRow{display:flex!important}" +
        /* a device without a vibration motor has nothing to configure */
        "body:not(.touch) #hapticsRow{display:none!important}" +
        /* HUD is click-through except for .score-wrap, whose readout area
          can overlap the stock-positioned DASH/SEAL touch controls. */
        "#scoreWrap{pointer-events:none!important}" +
        "#scoreWrap #pauseBtn{pointer-events:auto!important}";
      document.head.appendChild(st);
    }

    /* Keep the two valves visible even if a future base build re-applies an
       inline display:none on open. The CSS above already covers today's build. */
    function revealHiddenSettings() {
      const touch = document.body.classList.contains("touch");
      if (touch) return;
      for (const id of ["glowRow", "juiceRow"]) {
        const row = document.getElementById(id);
        if (row) row.style.display = "flex";
      }
    }

    if (typeof window.openSettings === "function") {
      const origOpen = window.openSettings;
      window.openSettings = function () {
        const r = origOpen.apply(this, arguments);
        revealHiddenSettings();
        return r;
      };
    }

    /* settings can be opened from the title and the pause menu; both buttons
       hold the original function reference, so catch the click too */
    const settingsBtn = document.getElementById("btnSettings");
    if (settingsBtn) settingsBtn.addEventListener("click", revealHiddenSettings, true);
    const pauseSettingsBtn = document.getElementById("btnSettingsPause");
    if (pauseSettingsBtn) pauseSettingsBtn.addEventListener("click", revealHiddenSettings, true);

    /* ---------- speedrun timer ----------
       Tracks elapsed descent time while the run is live (state === "play").
       Freezes on pause / overlays, resets on each new run, and keeps the best
       time in localStorage (key runegun.speedrun.best). Base files untouched —
       the readout is an injected DOM node driven by this mod's own RAF loop. */
    (function () {
      const STYLE_ID = "misc-fixes-speedrun";
      if (!document.getElementById(STYLE_ID)) {
        const st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent =
          "#speedrun{font-size:10px;letter-spacing:.25em;color:#ffd23d;" +
          "margin-top:2px;text-shadow:0 0 10px rgba(255,210,61,.6),0 0 4px #000;" +
          "pointer-events:none;}" +
          "#speedrun .best{font-size:9px;color:#8a86a0;text-shadow:none;opacity:.85}";
        document.head.appendChild(st);
      }

      const el = document.createElement("div");
      el.id = "speedrun";
      el.innerHTML = "<div class='cur'>--:--.--</div><div class='best'>BEST --:--.--</div>";
      const vital = document.getElementById("vitalCount");
      if (vital) vital.parentNode.insertBefore(el, vital.nextSibling);

      const cur = el.querySelector(".cur");
      const bestEl = el.querySelector(".best");
      const BEST_KEY = "runegun.speedrun.best";
      let best = 0;
      try { best = parseFloat(localStorage.getItem(BEST_KEY)) || 0; } catch (e) {}
      if (best) bestEl.textContent = "BEST " + fmtTime(best);

      let elapsed = 0, running = false;

      /* states that genuinely end a descent and should bank the best time.
         pause / rune / held / choice / wait / resume / blackjack freeze the
         timer but are not run endings — gaining a rune must not reset it. */
      const RUN_END = new Set(["menu","vault","death","ending","glossary","leaderboard","lobby"]);

      function fmtTime(s) {
        if (!s && s !== 0) return "--:--.--";
        const h = Math.floor(s / 3600); s %= 3600;
        const m = Math.floor(s / 60); const sec = Math.floor(s % 60);
        const cs = Math.floor((s % 1) * 100);
        const lead = h > 0 ? h + ":" + pad(m) : m;
        return lead + ":" + pad(sec) + "." + pad(cs, 2);
      }
      function pad(n, w) { return String(n).padStart(w || 2, "0"); }

      function saveBest(v) {
        best = v;
        bestEl.textContent = "BEST " + fmtTime(v);
        try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) {}
      }

      function tick() {
        const state = typeof Game !== "undefined" ? Game.state : null;
        const isPlay = state === "play";
        if (isPlay && !running) {
          /* new run just began — reset the clock */
          elapsed = 0;
          running = true;
        } else if (running && RUN_END.has(state)) {
          /* run actually ended — bank the best time */
          running = false;
          if (elapsed > 2 && (!best || elapsed < best)) saveBest(elapsed);
        }
        /* the timer only stops on the pause menu; rune choice, boss choice,
           held runes, blackjack and other in-run overlays keep ticking */
        if (running && state !== "pause" && !RUN_END.has(state) && typeof performance !== "undefined") {
          /* accumulate using real delta so pauses don't leak time */
          const now = performance.now();
          if (!tick._last) tick._last = now;
          const dt = Math.min(0.25, (now - tick._last) / 1000);
          tick._last = now;
          elapsed += dt;
        }
        cur.textContent = running ? fmtTime(elapsed) : (elapsed ? fmtTime(elapsed) : "--:--.--");
        requestAnimationFrame(tick);
      }

      if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(tick);
    })();

    /* ---------- persistent Ruina library state ----------
       base metaLoad() runs before bundled mods load, so it never restores
       Meta.lor — everything the Ruina mod saves (owned pages, key pages,
       reception flags, kill-earned books) evaporates on reload. Use
       ModAPI.registerMetaField, which restores the raw save value at startup
       and after every metaLoad(); fall back to the old local shim on older
       base builds that lack the helper. */
    (function () {
      const validateLor = v => v !== null && typeof v === "object" && !Array.isArray(v);
      if (typeof ModAPI.registerMetaField === "function") {
        ModAPI.registerMetaField("lor", { default: null, validate: validateLor });
        return;
      }
      const STORAGE_KEY = typeof SAVE_KEY !== "undefined" ? SAVE_KEY : "runegun.meta.v2";
      function restoreLor() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return;
          const d = JSON.parse(raw);
          if (d.lor && typeof d.lor === "object") {
            if (!Meta.lor || typeof Meta.lor !== "object") Meta.lor = {};
            for (const k in d.lor) Meta.lor[k] = d.lor[k];
          }
        } catch (e) {}
      }
      restoreLor();
      if (typeof window.metaLoad === "function" && !window.metaLoad.__mfLorWrapped) {
        const orig = window.metaLoad;
        window.metaLoad = function () { orig.apply(this, arguments); restoreLor(); };
        window.metaLoad.__mfLorWrapped = true;
      }
    })();

    /* ---------- enemy kill → book economy ----------
       Every kill adds weighted "kill points" to Meta.lor.bookKills; every 100
       points cashes in as 1 book the player can burn in the Library for pages.
       Weight scales with how common / difficult the enemy is, and omens/halos
       multiply it — a marked horror is worth more than a plain one. All
       numbers below are deliberately easy to tweak. */
    (function () {
      const KILL_VALUE = {
        /* common fodder — 100 kills per book */
        chaser: 1, gunner: 1, dasher: 1,
        /* uncommon — 50 kills per book */
        slammer: 2, spitter: 2, wisp: 2, summoner: 2, shade: 2,
        /* tough / rare — 25 kills per book */
        cinder: 4, slag: 4, slagling: 4, angler: 4, riptide: 4,
        mourner: 4, lapse: 4, lumen: 4, penitent: 4, drifter: 4, carrion: 4,
        phylactery: 4,
        /* early bosses — 10 kills per book */
        "boss:0": 10, "boss:1": 10,
        /* late bosses — 1 kill per book */
        "boss:2": 100, "boss:3": 100, "boss:4": 100, "boss:5": 100,
        "boss:6": 100, "boss:7": 100, "boss:8": 100
      };
      function killValueOf(e) {
        if (!e) return 0;
        let v = 0;
        if (e.boss && typeof e.kind === "number") v = KILL_VALUE["boss:" + e.kind];
        if (!v && typeof KILL_VALUE[e.type] === "number") v = KILL_VALUE[e.type];
        if (!v) v = e.boss ? 100 : 1;
        /* omens / halos multiply the worth of a kill */
        const marks = (e.buffed ? 1 : 0) + (e.wrath ? 1 : 0) +
                      (e.rime ? 1 : 0) + (e.sear ? 1 : 0);
        return v * (marks >= 2 ? 3 : marks === 1 ? 2 : 1);
      }
      function awardKillCredit(e) {
        if (typeof Game === "undefined" || Game.devRun || !e) return;
        if (!Meta.lor || typeof Meta.lor !== "object") Meta.lor = {};
        if (typeof Meta.lor.bookKills !== "number") Meta.lor.bookKills = 0;
        if (typeof Meta.lor.booksFromKills !== "number") Meta.lor.booksFromKills = 0;
        Meta.lor.bookKills += killValueOf(e);
        const earned = Math.floor(Meta.lor.bookKills / 100);
        if (earned > Meta.lor.booksFromKills) Meta.lor.booksFromKills = earned;
        try { metaSave(); } catch (err) {}
      }
      if (typeof window.killEnemy === "function" && !window.killEnemy.__mfKillWrapped) {
        const orig = window.killEnemy;
        window.killEnemy = function (e, killer) {
          const wasDead = !!(e && e.dead);
          const r = orig.apply(this, arguments);
          try { if (e && !wasDead && e.dead) awardKillCredit(e); } catch (err) {}
          return r;
        };
        window.killEnemy.__mfKillWrapped = true;
      }
      try { ModAPI.log("MISCELLANEOUS BUG FIXES — kill→book economy armed, Meta.lor persistence restored", "log"); } catch (e) {}
    })();

    /* ---------- TWIN beyond the 6-bullet cap ----------
       base hard-caps m.twin at 6 (buildWeaponModsFrom), so every stack past
       six is dead weight. Those excess stacks convert to raw damage instead
       so Twin never stops scaling. */
    (function () {
      if (typeof RUNES === "undefined" || !RUNES.twin || typeof RUNES.twin.mod !== "function")
        return;
      const origTwin = RUNES.twin.mod;
      RUNES.twin.mod = function (m, n) {
        origTwin.call(this, m, n);   // m.twin += n — base caps m.twin at 6 afterwards
        if (n > 6) {
          /* +8% damage per stack past the cap; the bullet count stays at 6 */
          m.dmg *= 1 + 0.08 * (n - 6);
        }
      };
    })();

    /* ---------- CARRION: off the rune boxes, heavier in the waves ----------
       triggerAmbush() draws from the same wavePool() as ordinary waves, so
       carrion could erupt from a rune box (where its dive-at-glitter loop
       instantly collides with the box's own rune orbs). Filter carrion out
       of ambush spawns, and add extra copies to wave spawns so the bird is
       still common — just only from the sky, never out of a box. */
    (function () {
      const EXTRA_WAVE_CARRION = 3;   // doubles the floor's native weighting (3 copies → 6)
      let inAmbush = false;
      if (typeof window.triggerAmbush === "function" && !window.triggerAmbush.__mfCarrionWrapped) {
        const origAmbush = window.triggerAmbush;
        window.triggerAmbush = function (chest) {
          inAmbush = true;
          try { return origAmbush.apply(this, arguments); }
          finally { inAmbush = false; }
        };
        window.triggerAmbush.__mfCarrionWrapped = true;
      }
      if (typeof window.wavePool === "function" && !window.wavePool.__mfCarrionWrapped) {
        const origPool = window.wavePool;
        window.wavePool = function () {
          const pool = origPool.apply(this, arguments);
          if (inAmbush) {
            const out = pool.filter(t => t !== "carrion");
            return out.length ? out : pool;
          }
          if (pool.indexOf("carrion") !== -1) {
            for (let i = 0; i < EXTRA_WAVE_CARRION; i++) pool.push("carrion");
          }
          return pool;
        };
        window.wavePool.__mfCarrionWrapped = true;
      }
    })();

    /* ---------- MODS settings section: desktop/UX toggles ----------
       Injects a grouped "MODS" section into the Settings panel with three
       toggles, all stored under their own localStorage keys because base
       metaLoad() only restores a fixed list of Meta fields:

         · VAULT DESCRIPTIONS — hide the blurb (.ds) on Vault cards
         · SCREEN FLASHES — suppress full-screen flashes (screenFlash calls)
         · DAMAGE NUMBERS — hide plain numeric floatText popups
    */
    (function () {
      const STYLE_ID = "misc-fixes-modsettings";
      if (!document.getElementById(STYLE_ID)) {
        const st = document.createElement("style");
        st.id = STYLE_ID;
        /* the card's .ds carries the description; the top-right .tag still shows cost/ownership */
        st.textContent = "body.hideVaultDesc #vault .card .ds{display:none!important}";
        document.head.appendChild(st);
      }
      const KEY = {
        vaultDesc: "runegun.vaultDescHidden",
        flashes: "runegun.misc.flashOff",
        damage: "runegun.misc.damageNumbersOff"
      };
      const flag = k => { try { return localStorage.getItem(KEY[k]) === "1"; } catch (e) { return false; } };
      const setFlag = (k, v) => { try { localStorage.setItem(KEY[k], v ? "1" : "0"); } catch (e) {} };
      let flashOff = flag("flashes");
      let damageOff = flag("damage");

      /* wrappers read the live closure flags, so toggling takes effect at once */
      if (typeof window.screenFlash === "function" && !window.screenFlash.__mfSettingsWrapped) {
        const origFlash = window.screenFlash;
        window.screenFlash = function () {
          if (flashOff) {
            if (typeof Game !== "undefined" && Game) { Game.flash = 0; Game.flashCol = null; }
            return;
          }
          return origFlash.apply(this, arguments);
        };
        window.screenFlash.__mfSettingsWrapped = true;
      }
      if (typeof window.floatText === "function" && !window.floatText.__mfSettingsWrapped) {
        const origFloat = window.floatText;
        window.floatText = function (x, y, txt, color, size, opt) {
          /* damage numbers are the numeric floatText calls (crits included);
             named callouts ("REAPED", "THE GRAND SEAL STIRS") stay visible */
          if (damageOff && (typeof txt === "number" || /^\d+$/.test(String(txt).trim()))) return;
          return origFloat.apply(this, arguments);
        };
        window.floatText.__mfSettingsWrapped = true;
      }

      function ensureModsSection() {
        let sec = document.getElementById("modsSettingsSection");
        if (sec) return sec;
        const panel = document.querySelector("#settings .panel");
        if (!panel) return null;
        sec = document.createElement("div");
        sec.id = "modsSettingsSection";
        sec.style.cssText = "margin-top:18px;display:flex;flex-direction:column;align-items:center;width:100%";
        sec.innerHTML =
          "<div style='display:flex;align-items:center;gap:8px;width:100%'>" +
          "<div style='flex:1;height:1px;background:var(--line,#2c2a45)'></div>" +
          "<div style='font-size:9px;letter-spacing:.3em;color:var(--dim,#8a86a0)'>MODS</div>" +
          "<div style='flex:1;height:1px;background:var(--line,#2c2a45)'></div>" +
          "</div>";
        const juice = document.getElementById("juiceRow");
        if (juice && juice.parentNode) juice.parentNode.insertBefore(sec, juice.nextSibling);
        else {
          const anchor = panel.querySelector("#btnPrivacyOptions") ||
            document.getElementById("btnReplayCutscene") || document.getElementById("settingsClose");
          if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor);
          else panel.appendChild(sec);
        }
        return sec;
      }

      function ensureRow(rowId, label, buttonId, onClick) {
        let row = document.getElementById(rowId);
        if (row) return row;
        const sec = ensureModsSection();
        if (!sec) return null;
        row = document.createElement("div");
        row.id = rowId;
        row.style.cssText = "margin-top:18px;display:flex;flex-direction:column;align-items:center";
        row.innerHTML =
          "<label style='font-size:10px;letter-spacing:.3em;color:var(--dim)'>" + label + "</label>" +
          "<button class='menu-btn small' id='" + buttonId + "' style='border-color:var(--frost);color:var(--frost);margin-top:8px'></button>";
        sec.appendChild(row);
        row.querySelector("#" + buttonId).addEventListener("click", onClick);
        return row;
      }

      function ensureRows() {
        ensureRow("vaultDescRow", "VAULT", "btnVaultDesc", () => {
          setFlag("vaultDesc", !flag("vaultDesc"));
          applyAll();
          try { AudioFX.equip(); } catch (e) {}
        });
        ensureRow("flashRow", "SCREEN FLASHES", "btnFlash", () => {
          flashOff = !flashOff;
          setFlag("flashes", flashOff);
          if (flashOff && typeof Game !== "undefined" && Game) { Game.flash = 0; Game.flashCol = null; }
          applyAll();
          try { AudioFX.equip(); } catch (e) {}
        });
        ensureRow("damageNumbersRow", "DAMAGE NUMBERS", "btnDamageNumbers", () => {
          damageOff = !damageOff;
          setFlag("damage", damageOff);
          applyAll();
          try { AudioFX.equip(); } catch (e) {}
        });
      }

      function applyAll() {
        const vaultOn = !flag("vaultDesc");
        document.body.classList.toggle("hideVaultDesc", !vaultOn);
        const bv = document.getElementById("btnVaultDesc");
        if (bv) bv.textContent = "VAULT DESCRIPTIONS: " + (vaultOn ? "ON" : "OFF");
        const bf = document.getElementById("btnFlash");
        if (bf) bf.textContent = "SCREEN FLASHES: " + (flashOff ? "OFF" : "ON");
        const bd = document.getElementById("btnDamageNumbers");
        if (bd) bd.textContent = "DAMAGE NUMBERS: " + (damageOff ? "OFF" : "ON");
      }

      ensureRows();
      applyAll();
      if (typeof window.openSettings === "function" && !window.openSettings.__mfModSettingsWrapped) {
        const origOpen = window.openSettings;
        window.openSettings = function () {
          ensureRows();
          const r = origOpen.apply(this, arguments);
          applyAll();
          return r;
        };
        window.openSettings.__mfModSettingsWrapped = true;
      }
    })();

    try { ModAPI.log("MISCELLANEOUS BUG FIXES loaded — glow and kill feedback restored on desktop, speedrun timer armed", "log"); } catch (e) {}
  })(window.ModAPI);
})();
