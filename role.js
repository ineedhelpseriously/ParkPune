(() => {
  const page = document.body.dataset.role;
  const raw = window.fetch.bind(window);
  const staff = location.hash === "#owners" ? "" : location.hash.slice(1);
  const lot = new URLSearchParams(location.search).get("lot");
  const homes = {
    gate: "gate.html",
    floor: "floor.html",
    owner: "owner.html",
    driver: "driver.html",
    admin: "operations.html",
  };
  document.documentElement.dataset.theme = localStorage.theme || "light";
  if (page === "landing" && staff)
    location.replace("driver.html" + location.search + location.hash);
  const status = document.getElementById("loginStatus");
  window.fetch = async (input, init = {}) => {
    const url = new URL(input.url || input, location.href);
    if (
      url.origin === location.origin &&
      /^\/(me|garages|operations|community|reports)$/.test(url.pathname)
    ) {
      const headers = new Headers(init.headers || input.headers);
      if (staff) headers.set("x-studio", staff);
      else
        for (const [k, v] of Object.entries(await parkAuth.headers()))
          headers.set(k, v);
      if (lot != null && ["owner", "editor"].includes(page))
        headers.set("x-lot", lot);
      init = { ...init, headers };
    }
    return raw(input, init);
  };
  function route(a) {
    const role = a.role;
    if (
      (page === "landing" && role !== "guest") ||
      (page !== "landing" &&
        role !== "admin" &&
        role !== page &&
        !(role === "guest" && page === "driver") &&
        !(role === "owner" && page === "editor"))
    ) {
      location.replace(homes[role] || "/");
      return;
    }
    document.body.dataset.access = role;
    const account = document.getElementById("account");
    if (account) {
      account.innerHTML =
        "<span></span>" +
        (staff
          ? '<a href="/">Exit</a>'
          : "<button data-park-auth>Sign in</button>");
      const badge = account.firstChild;
      badge.textContent =
        role +
        (Number.isInteger(a.lotId)
          ? " · " +
            (["FC Underground", "FC North", "JM Road"][a.lotId] ||
              "Lot " + (a.lotId + 1))
          : "");
      parkAuth.render();
    }
    if (status)
      status.textContent = parkAuth.configured
        ? ""
        : "Google sign-in unavailable. Reload to retry.";
    document.querySelectorAll("[data-park-auth]").forEach(
      (el) =>
        (el.onclick = () => {
          if (status && parkAuth.configured)
            status.textContent = "Signing you in…";
        }),
    );
    return a;
  }
  window.actorReady = (async () => {
    try {
      const r = await fetch("/me", { signal: AbortSignal.timeout(12000) });
      if (!r.ok) throw Error();
      window.actor = await r.json();
      route(window.actor);
      return window.actor;
    } catch {
      const notice = document.createElement("div");
      notice.className = "roleError";
      notice.innerHTML =
        'Unable to check your account. <button onclick="location.reload()">Retry</button> <a href="/">Home</a>';
      document.body.prepend(notice);
      return { role: "guest" };
    }
  })();
  window.addEventListener("park-auth", (e) =>
    location.replace(e.detail.signedIn ? location.pathname : "/"),
  );
  if (page === "driver") {
    const tabs = document.getElementById("driverTabs");
    for (const [label, icon, action] of [
      ["Find", "map", () => enterCity()],
      ["Bookings", "ticket", () => tickets()],
      ["Community", "users", () => community("nearby")],
      ["Report", "flag", () => community("issue")],
    ]) {
      const b = document.createElement("button");
      b.innerHTML = '<i data-lucide="' + icon + '"></i>' + label;
      b.onclick = async () => {
        if (label !== "Find" && (await actorReady).role === "guest")
          return location.assign("/");
        action();
      };
      if (label === "Community")
        b.insertAdjacentHTML(
          "beforeend",
          "<span data-community-alerts hidden></span>",
        );
      tabs.append(b);
    }
    lucide.createIcons();
  }
})();
