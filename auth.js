// Only Firebase ID tokens travel to ParkPune. Google access tokens, email and
// display names are never used as community identifiers.
(() => {
  let auth,
    sdk,
    busy = false,
    settled = false;
  let notice = "Checking Google sign-in…";
  let uid = null;
  function render() {
    document.querySelectorAll("[data-park-auth]").forEach((button) => {
      button.textContent = uid
        ? "Sign out"
        : auth
          ? "Continue with Google"
          : settled
            ? "Sign-in unavailable"
            : "Connecting…";
      button.title = uid
        ? "Signed in with Google. Sign out to browse as a guest."
        : notice;
      button.disabled = !settled || busy;
    });
  }

  async function init() {
    try {
      // Never pass a private studio fragment to Firebase as a popup return URL.
      if (location.hash && document.body.dataset.role !== "landing") return;
      const res = await fetch("/api/auth", {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw Error();
      const { config } = await res.json();
      if (!config) {
        notice =
          "Google sign-in is awaiting Firebase setup. You can still browse the map.";
        return;
      }
      const [{ initializeApp }, lib] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js"),
      ]);
      const instance = lib.getAuth(initializeApp(config));
      await instance.authStateReady();
      auth = instance;
      sdk = lib;
      uid = auth.currentUser?.uid ?? null;
      notice = "Sign in to track new reports across devices.";
      lib.onAuthStateChanged(auth, (user) => {
        const next = user?.uid ?? null;
        if (uid === next) return;
        uid = next;
        render();
        window.dispatchEvent(
          new CustomEvent("park-auth", {
            detail: { signedIn: !!uid },
          }),
        );
      });
    } catch {
      notice =
        "Google sign-in could not load. Reload to retry. You can still browse the map.";
    } finally {
      settled = true;
      render();
    }
  }
  const ready = init();
  window.parkAuth = {
    ready,
    get signedIn() {
      return !!uid;
    },
    get configured() {
      return !!auth;
    },
    async headers() {
      await ready;
      const account = auth?.currentUser;
      if (!account) return {};
      try {
        return { Authorization: "Bearer " + (await account.getIdToken()) };
      } catch {
        throw Error(
          "Google session unavailable. Check your connection or sign in again.",
        );
      }
    },
    render,
  };
  document.addEventListener("click", async (event) => {
    if (!event.target.closest("[data-park-auth]") || busy || !settled) return;
    if (location.hash)
      history.replaceState(null, "", location.pathname + location.search);
    if (!auth) return alert(notice);
    busy = true;
    render();
    try {
      if (auth.currentUser) await sdk.signOut(auth);
      else await sdk.signInWithPopup(auth, new sdk.GoogleAuthProvider());
    } catch (error) {
      if (error.code === "auth/popup-closed-by-user") return;
      alert(
        error.code === "auth/popup-blocked"
          ? "Allow pop-ups to sign in with Google."
          : "Google sign-in failed. Check your connection and Firebase domain settings.",
      );
    } finally {
      const status = document.getElementById("loginStatus");
      if (status) status.textContent = "";
      busy = false;
      render();
    }
  });
  render();
})();
