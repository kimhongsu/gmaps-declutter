// popup.js — Google Maps Declutter v3.2
// Restored v2 working flow + fixed final "Hide/Show on map" click

const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String));

document.addEventListener("DOMContentLoaded", async () => {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }

  const btnHide = document.getElementById("btnHide");
  const btnShow = document.getElementById("btnShow");
  const resultMsg = document.getElementById("resultMsg");
  const statusIcon = document.getElementById("statusIcon");
  const statusText = document.getElementById("statusText");
  const mainUI = document.getElementById("mainUI");
  const notMaps = document.getElementById("notMaps");
  const debugPanel = document.getElementById("debugPanel");
  const debugLog = document.getElementById("debugLog");
  const toggleDebug = document.getElementById("toggleDebug");

  // Debug toggle
  let debugVisible = false;
  if (toggleDebug) {
    toggleDebug.addEventListener("click", () => {
      debugVisible = !debugVisible;
      debugPanel.style.display = debugVisible ? "block" : "none";
      toggleDebug.textContent = t(debugVisible ? "debugHide" : "debugShow");
    });
  }

  function appendDebug(text) {
    if (debugLog) {
      debugLog.textContent += text + "\n";
      debugLog.scrollTop = debugLog.scrollHeight;
    }
  }

  // Check if current tab is Google Maps
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isGoogleMaps =
    tab &&
    tab.url &&
    (tab.url.includes("google.com/maps") || tab.url.includes("maps.google.com"));

  if (!isGoogleMaps) {
    mainUI.style.display = "none";
    notMaps.style.display = "block";
    return;
  }

  function showStatus(hidden) {
    statusIcon.textContent = hidden ? "🧹" : "📍";
    const title = document.createElement("strong");
    title.textContent = t(hidden ? "statusHiddenTitle" : "statusVisibleTitle");
    statusText.replaceChildren(
      title,
      t(hidden ? "statusHiddenDetail" : "statusVisibleDetail")
    );
  }

  // Load previous state
  const stored = await chrome.storage.local.get(["declutterHidden"]);
  if (stored.declutterHidden) {
    showStatus(true);
  }

  function showResult(text, type) {
    resultMsg.textContent = text;
    resultMsg.className = "result-msg " + type;
  }

  function setLoading(btn, loading) {
    if (loading) {
      btn.classList.add("loading");
      btn.disabled = true;
    } else {
      btn.classList.remove("loading");
      btn.disabled = false;
    }
  }

  // ─── Injected into the Google Maps page ───────────────────────────
  // Runs in the page, so it cannot use anything defined outside this function.
  // Errors are returned as message keys and translated by the popup.
  async function injectedToggle(hide) {
    // Google Maps UI text, by interface language
    const SAVED_LABELS = ["Saved", "저장됨"];
    const HIDE_LABELS_KO = ["지도에서 숨기기"];
    const SHOW_LABELS_KO = ["지도에서 보기", "지도에 표시"];

    const targetText = hide ? "hide" : "show";
    const koLabels = hide ? HIDE_LABELS_KO : SHOW_LABELS_KO;

    // English matches loosely; Korean must match exactly, because "지도" and
    // "보기" also appear in unrelated controls.
    function matchesTarget(text) {
      const txt = text.trim().toLowerCase();
      return (txt.includes(targetText) && txt.includes("map")) || koLabels.includes(txt);
    }

    function isVisible(el) {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    function visibleMenuItems() {
      return Array.from(
        document.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="option"]')
      ).filter(isVisible);
    }

    function sleep(ms) {
      return new Promise((r) => setTimeout(r, ms));
    }

    function realClick(el) {
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      el.click();
    }

    const debug = [];
    const errors = [];
    let listsToggled = 0;

    try {
      // ── Step 1: Click "Saved" in the left sidebar ──
      // Google Maps renders sidebar items as various elements (a, div, button, etc.)
      let savedBtn = null;

      // Language-independent: the sidebar button's own action name
      savedBtn = document.querySelector('button[jsaction*="navigationrail.saved"]');
      if (savedBtn) debug.push("Found via jsaction navigationrail.saved");

      // Strategy A: aria-label="Saved" on any element
      if (!savedBtn) {
        savedBtn = document.querySelector('[aria-label="Saved"], [aria-label="저장됨"]');
        if (savedBtn) debug.push("Found via aria-label='Saved': <" + savedBtn.tagName + ">");
      }

      // Strategy B: data-value="Saved"
      if (!savedBtn) {
        savedBtn = document.querySelector('[data-value="Saved"], [data-value="저장됨"]');
        if (savedBtn) debug.push("Found via data-value='Saved': <" + savedBtn.tagName + ">");
      }

      // Strategy C: Any clickable-looking element whose trimmed text is exactly "Saved"
      if (!savedBtn) {
        const candidates = document.querySelectorAll('a, button, [role="tab"], [role="button"], [role="link"], [tabindex], [jsaction], [data-nav]');
        for (const el of candidates) {
          // Get own text (not descendant text that might include counts)
          const ownText = Array.from(el.childNodes)
            .filter(n => n.nodeType === Node.TEXT_NODE)
            .map(n => n.textContent.trim())
            .join("")
            .trim();
          const fullText = el.textContent.trim();
          if (SAVED_LABELS.includes(ownText) || SAVED_LABELS.includes(fullText)) {
            savedBtn = el;
            debug.push("Found via text match on <" + el.tagName + "> ownText=" + JSON.stringify(ownText) + " fullText=" + JSON.stringify(fullText));
            break;
          }
        }
      }

      // Strategy D: TreeWalker — find ANY visible element with text "Saved" and walk up to clickable ancestor
      if (!savedBtn) {
        debug.push("Strategy D: TreeWalker scan for 'Saved' text...");
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let textNode;
        while ((textNode = walker.nextNode())) {
          if (SAVED_LABELS.includes(textNode.textContent.trim())) {
            let el = textNode.parentElement;
            debug.push("  Found text node 'Saved' inside <" + el.tagName + "> class=" + JSON.stringify((el.className || "").toString().substring(0, 60)));
            // Walk up to find the clickable ancestor
            let clickable = null;
            let walk = el;
            for (let depth = 0; walk && depth < 8; depth++) {
              const tag = walk.tagName;
              const hasAction = walk.getAttribute("jsaction") || walk.getAttribute("onclick");
              const role = walk.getAttribute("role");
              const isLink = tag === "A" || tag === "BUTTON";
              const isInteractive = role === "tab" || role === "button" || role === "link";
              const hasTabindex = walk.hasAttribute("tabindex");
              if (isLink || hasAction || isInteractive || hasTabindex) {
                clickable = walk;
                debug.push("  Clickable ancestor at depth " + depth + ": <" + tag + "> role=" + JSON.stringify(role) + " jsaction=" + JSON.stringify((hasAction || "").substring(0, 40)));
                break;
              }
              walk = walk.parentElement;
            }
            if (clickable) {
              savedBtn = clickable;
              break;
            } else {
              // Use the immediate parent as fallback
              savedBtn = el;
              debug.push("  No clickable ancestor, using parent <" + el.tagName + ">");
              break;
            }
          }
        }
      }

      // Strategy E: img/icon alt text
      if (!savedBtn) {
        const imgs = document.querySelectorAll('img[alt="Saved"], img[aria-label="Saved"], img[alt="저장됨"], img[aria-label="저장됨"]');
        if (imgs.length > 0) {
          savedBtn = imgs[0].closest('a, button, [role="tab"], [role="button"], [tabindex]') || imgs[0].parentElement;
          debug.push("Found via img alt='Saved': <" + savedBtn.tagName + ">");
        }
      }

      if (!savedBtn) {
        // Dump sidebar-like elements for diagnostics
        debug.push("=== DIAGNOSTIC: All nav/sidebar elements ===");
        const navEls = document.querySelectorAll('a, button, [role="tab"], [role="button"], [role="link"]');
        let count = 0;
        for (const el of navEls) {
          const txt = el.textContent.trim();
          if (txt.length > 0 && txt.length < 30) {
            const rect = el.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0 && rect.left < 300) {
              debug.push("  <" + el.tagName + "> text=" + JSON.stringify(txt) + " role=" + JSON.stringify(el.getAttribute("role")) + " left=" + Math.round(rect.left));
              if (++count >= 30) break;
            }
          }
        }
        return {
          success: false,
          listsToggled: 0,
          errors: ["errNoSavedButton"],
          debug,
        };
      }

      debug.push("Found Saved button, clicking...");
      realClick(savedBtn);
      await sleep(2500);

      // ── Step 2: Find the 3-dot / overflow menu buttons on each list ──
      const menuBtnSelectors = [
        'button[aria-label="옵션 더보기"]',
        'button[aria-label*="options" i]',
        'button[aria-label*="Options" i]',
        'button[aria-label*="More actions" i]',
        'button[aria-label*="Action" i]',
        'button[data-tooltip*="options" i]',
        'button[jsaction*="action_menu"]',
      ];

      let menuButtons = [];
      const seen = new Set();
      for (const sel of menuBtnSelectors) {
        for (const btn of document.querySelectorAll(sel)) {
          if (!seen.has(btn)) {
            seen.add(btn);
            menuButtons.push(btn);
          }
        }
      }

      // Also search for ⋮ buttons
      if (menuButtons.length === 0) {
        for (const btn of document.querySelectorAll("button")) {
          const t = btn.textContent.trim();
          const label = (btn.getAttribute("aria-label") || "").toLowerCase();
          if (
            t === "⋮" || t === "⋯" || t === "..." ||
            label.includes("more") || label.includes("더보기") ||
            (btn.querySelector("img, svg") && t === "" && btn.offsetWidth < 50)
          ) {
            if (!seen.has(btn)) {
              seen.add(btn);
              menuButtons.push(btn);
            }
          }
        }
      }

      debug.push("Found " + menuButtons.length + " overflow menu button(s)");
      for (const mb of menuButtons) {
        debug.push("  menu btn: aria-label=" + JSON.stringify(mb.getAttribute("aria-label")));
      }

      if (menuButtons.length === 0) {
        return {
          success: false,
          listsToggled: 0,
          errors: ["errNoMenuButtons"],
          debug,
        };
      }

      // ── Step 3: For each list, click the ⋮ menu, then find "Hide/Show on map" ──
      for (let i = 0; i < menuButtons.length; i++) {
        try {
          realClick(menuButtons[i]);
          await sleep(1500);
          debug.push("--- Opened context menu " + i + " ---");

          // The context menu popup should now be visible.
          // Strategy: find the menu item containing "Hide on map" or "Show on map"
          let foundItem = null;

          // ── NEW ROBUST APPROACH for finding the menu item ──
          // Search ALL elements, not just [role="menuitem"]
          // Google Maps may use divs, spans, or custom elements for menu items

          // Approach A: role="menuitem" (standard)
          const menuItems = visibleMenuItems();
          for (const item of menuItems) {
            const txt = item.textContent.trim().toLowerCase();
            if (matchesTarget(txt)) {
              foundItem = item;
              debug.push("  Found via role=menuitem: " + JSON.stringify(txt));
              break;
            }
          }

          // If the menu was readable and has no matching item (list is empty or
          // already in the requested state), don't guess with B and C.
          const canGuess = menuItems.length === 0;

          // Approach B: any element in a popup/menu container
          if (!foundItem && canGuess) {
            // Look for recently-appeared elements (popups, menus, overlays)
            const containers = document.querySelectorAll(
              '[role="menu"], [role="listbox"], [role="dialog"], ' +
              '.gm-style-mtc, .action-menu, .context-menu, ' +
              '[class*="menu"], [class*="popup"], [class*="popover"], [class*="dropdown"]'
            );
            debug.push("  Searching " + containers.length + " menu/popup containers");
            for (const container of containers) {
              for (const child of container.querySelectorAll("*")) {
                const txt = child.textContent.trim().toLowerCase();
                const ownText = Array.from(child.childNodes)
                  .filter(n => n.nodeType === Node.TEXT_NODE)
                  .map(n => n.textContent.trim().toLowerCase())
                  .join(" ");
                if (
                  matchesTarget(ownText) ||
                  (matchesTarget(txt) && txt.length < 50)
                ) {
                  foundItem = child;
                  debug.push("  Found in container: tag=" + child.tagName + " text=" + JSON.stringify(txt.substring(0, 60)));
                  break;
                }
              }
              if (foundItem) break;
            }
          }

          // Approach C: TreeWalker — scan the ENTIRE page for small elements with the target text
          if (!foundItem && canGuess) {
            debug.push("  TreeWalker full-page scan...");
            const candidates = [];
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node;
            while ((node = walker.nextNode())) {
              const txt = node.textContent.trim().toLowerCase();
              if (matchesTarget(txt) && txt.length < 80) {
                // Check if this element is currently visible
                const rect = node.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                  const ownText = Array.from(node.childNodes)
                    .filter(n => n.nodeType === Node.TEXT_NODE)
                    .map(n => n.textContent.trim().toLowerCase())
                    .join(" ");
                  candidates.push({
                    el: node,
                    txt,
                    ownText,
                    area: rect.width * rect.height,
                    isClickable: node.tagName === "BUTTON" || node.tagName === "A" ||
                      node.getAttribute("role") != null ||
                      node.getAttribute("tabindex") != null ||
                      node.getAttribute("jsaction") != null ||
                      getComputedStyle(node).cursor === "pointer"
                  });
                }
              }
            }

            debug.push("  TreeWalker found " + candidates.length + " visible candidates");
            for (const c of candidates.slice(0, 10)) {
              debug.push("    tag=" + c.el.tagName +
                " clickable=" + c.isClickable +
                " area=" + Math.round(c.area) +
                " text=" + JSON.stringify(c.txt.substring(0, 60)));
            }

            // Prefer: clickable > has own text > smallest area (most specific)
            candidates.sort((a, b) => {
              if (a.isClickable !== b.isClickable) return a.isClickable ? -1 : 1;
              const aOwn = matchesTarget(a.ownText);
              const bOwn = matchesTarget(b.ownText);
              if (aOwn !== bOwn) return aOwn ? -1 : 1;
              return a.area - b.area;
            });

            if (candidates.length > 0) {
              foundItem = candidates[0].el;
              debug.push("  >> Best candidate: tag=" + foundItem.tagName + " text=" + JSON.stringify(candidates[0].txt.substring(0, 60)));
            }
          }

          if (foundItem) {
            debug.push("  Clicking menu item...");
            realClick(foundItem);
            listsToggled++;
            await sleep(1000);
          } else {
            debug.push("  !! No '" + targetText + " on map' item found in menu");
            // Dump what IS in the menu for diagnostics
            const allVisible = [];
            const walker2 = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let n2;
            while ((n2 = walker2.nextNode())) {
              const r = n2.getBoundingClientRect();
              const txt = n2.textContent.trim();
              if (r.width > 0 && r.height > 0 && txt.length > 0 && txt.length < 40) {
                const ownText = Array.from(n2.childNodes)
                  .filter(nn => nn.nodeType === Node.TEXT_NODE)
                  .map(nn => nn.textContent.trim())
                  .join(" ")
                  .trim();
                if (ownText.length > 0 && (
                  ownText.toLowerCase().includes("hide") ||
                  ownText.toLowerCase().includes("show") ||
                  ownText.toLowerCase().includes("map") ||
                  ownText.toLowerCase().includes("edit") ||
                  ownText.toLowerCase().includes("share") ||
                  ownText.toLowerCase().includes("delete") ||
                  ownText.toLowerCase().includes("remove")
                )) {
                  allVisible.push("<" + n2.tagName + "> ownText=" + JSON.stringify(ownText) + " role=" + JSON.stringify(n2.getAttribute("role")));
                }
              }
            }
            debug.push("  Visible menu-like items on page:");
            for (const item of allVisible.slice(0, 20)) {
              debug.push("    " + item);
            }

            // Press Escape to close
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            await sleep(500);
            // Maps may ignore the synthetic Escape; the menu button also closes it
            if (visibleMenuItems().length > 0) {
              realClick(menuButtons[i]);
              await sleep(500);
            }
          }
        } catch (e) {
          errors.push("Error on menu " + i + ": " + e.message);
          debug.push("Error on menu " + i + ": " + e.message);
        }
      }

      // ── Step 4: Close the saved panel ──
      await sleep(500);
      const backBtn =
        Array.from(document.querySelectorAll('button[aria-label="Back"], button[aria-label="뒤로"]')).find(isVisible) ||
        Array.from(document.querySelectorAll('button[aria-label="Close"], button[aria-label="닫기"]')).find(isVisible);
      if (backBtn) {
        realClick(backBtn);
      } else {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
      }
    } catch (e) {
      errors.push("Unexpected error: " + e.message);
      debug.push("Unexpected error: " + e.message + "\n" + e.stack);
    }

    return {
      success: errors.length === 0 && listsToggled > 0,
      listsToggled,
      errors,
      debug,
    };
  }

  async function doToggle(hide) {
    const btn = hide ? btnHide : btnShow;
    setLoading(btn, true);
    resultMsg.className = "result-msg";
    if (debugLog) debugLog.textContent = "";

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: injectedToggle,
        args: [hide],
        world: "MAIN",
      });

      const result = results && results[0] && results[0].result;

      // Show debug output
      if (result && result.debug && result.debug.length > 0) {
        appendDebug("=== Debug Log ===");
        for (const line of result.debug) {
          appendDebug(line);
        }
      }

      if (result && result.success) {
        await chrome.storage.local.set({ declutterHidden: hide });

        showStatus(hide);
        showResult(
          t(hide ? "resultHidden" : "resultShown", result.listsToggled),
          "success"
        );
      } else if (result) {
        const errText = result.errors.length
          ? result.errors.map((e) => t(e) || e).join(" ")
          : t("errNoneToggled");

        if (result.listsToggled > 0) {
          showResult(
            t("resultPartial", result.listsToggled, errText),
            "info"
          );
        } else {
          showResult(errText, "error");
        }
      } else {
        showResult(t("errNoResult"), "error");
      }
    } catch (e) {
      console.error("Toggle error:", e);
      showResult(t("errInjection", e.message), "error");
      appendDebug("INJECTION ERROR: " + e.message);
    } finally {
      setLoading(btn, false);
    }
  }

  btnHide.addEventListener("click", () => doToggle(true));
  btnShow.addEventListener("click", () => doToggle(false));
});
