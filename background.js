// background.js — Google Maps Declutter
// One click on the toolbar icon hides every saved list, or shows them all again
// if they are already hidden.

const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String));

// ─── Injected into the Google Maps page ───────────────────────────
// Runs in the page, so it cannot use anything defined outside this function.
// Returns { action: "hide" | "show" | null, count, error: <message key> | null }.
async function toggleSavedLists() {
  // Ignore clicks while a run is in progress
  if (window.__gmapsDeclutterRunning) return null;
  window.__gmapsDeclutterRunning = true;

  // Korean labels must match exactly, because "지도" and "보기" also appear in
  // unrelated controls. English: "Hide on your map" / "Show on your map".
  const LABELS = {
    hide: (s) => /^hide\b.*\bmap$/i.test(s) || s === "지도에서 숨기기",
    show: (s) => /^show\b.*\bmap$/i.test(s) || s === "지도에서 보기" || s === "지도에 표시",
  };
  const MENU_BUTTONS = 'button[aria-label="옵션 더보기"], button[aria-label="More options" i]';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Wait only as long as the page needs
  async function until(check, timeout) {
    const deadline = performance.now() + timeout;
    for (;;) {
      const value = check();
      if (value) return value;
      if (performance.now() > deadline) return null;
      await sleep(10);
    }
  }

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const menuButtons = () => Array.from(document.querySelectorAll(MENU_BUTTONS)).filter(isVisible);
  const menuItems = () =>
    Array.from(document.querySelectorAll('[role="menuitemradio"], [role="menuitem"]')).filter(isVisible);
  // Identifies which menu is open, by position and content
  const menuSignature = () =>
    menuItems()
      .map((el) => Math.round(el.getBoundingClientRect().top) + el.textContent)
      .join("|");

  async function applyToAll(action) {
    const done = new Set();
    let count = 0;
    for (;;) {
      // Scrolling to the last list can load more of them
      const button = menuButtons().find((b) => !done.has(b));
      if (!button) return count;
      done.add(button);
      button.scrollIntoView({ block: "nearest" });

      // A menu stays open only if it had no matching item, so if the new one
      // never appears, the stale one cannot cause a wrong click.
      const previous = menuSignature();
      button.click();
      await until(() => {
        const current = menuSignature();
        return current && current !== previous;
      }, 500);

      const item = menuItems().find((el) => LABELS[action](el.textContent.trim()));
      if (item) {
        item.click();
        count++;
        await until(() => menuItems().length === 0, 500);
      }
    }
  }

  try {
    const alreadyOpen = menuButtons().length > 0;
    if (!alreadyOpen) {
      const saved = document.querySelector(
        'button[jsaction*="navigationrail.saved"], button[aria-label="Saved"], button[aria-label="저장됨"]'
      );
      if (!saved) return { action: null, count: 0, error: "errNoSavedButton" };
      saved.click();
      if (!(await until(() => menuButtons().length > 0, 8000))) {
        return { action: null, count: 0, error: "errNoLists" };
      }
      // Let the list finish rendering
      let size = 0;
      while (size !== menuButtons().length) {
        size = menuButtons().length;
        await sleep(100);
      }
    }

    // Any list still on the map → hide all. Otherwise → show all.
    let action = "hide";
    let count = await applyToAll("hide");
    if (count === 0) {
      action = "show";
      count = await applyToAll("show");
    }

    if (!alreadyOpen) {
      const close = Array.from(
        document.querySelectorAll('button[jsaction*="omnibox.clear"], button[aria-label="Close"], button[aria-label="닫기"]')
      ).find(isVisible);
      if (close) close.click();
    }
    return count > 0
      ? { action, count, error: null }
      : { action: null, count: 0, error: "errNoLists" };
  } finally {
    window.__gmapsDeclutterRunning = false;
  }
}

function showToast(text) {
  document.getElementById("gmaps-declutter-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "gmaps-declutter-toast";
  toast.setAttribute("role", "status");
  toast.textContent = text;
  toast.style.cssText =
    "position:fixed;bottom:32px;left:50%;transform:translateX(-50%);z-index:100000;" +
    "background:#1a1a2e;color:#fff;padding:10px 20px;border-radius:24px;" +
    "font:14px Roboto,Arial,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.4);pointer-events:none";
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

const isGoogleMaps = (url) =>
  /^https:\/\/(www\.google\.com\/maps|maps\.google\.com)([/?#]|$)/.test(url || "");

function setBadge(tabId, text, title) {
  chrome.action.setBadgeText({ tabId, text });
  chrome.action.setTitle({ tabId, title });
}

async function onIconClick(tab) {
  if (!isGoogleMaps(tab.url)) {
    setBadge(tab.id, "!", t("notMaps"));
    return;
  }
  setBadge(tab.id, "…", t("actionTitle"));
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: toggleSavedLists,
      world: "MAIN",
    });
    if (!result) return; // another run is in progress and will report

    const message = result.error
      ? t(result.error)
      : t(result.action === "hide" ? "resultHidden" : "resultShown", result.count);
    setBadge(tab.id, result.error ? "!" : "", result.error ? message : t("actionTitle"));
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: showToast,
      args: [message],
    });
  } catch (e) {
    console.error("Toggle error:", e);
    setBadge(tab.id, "!", t("errInjection", e.message));
  }
}

chrome.action.onClicked.addListener(onIconClick);
