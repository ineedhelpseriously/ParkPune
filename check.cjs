const { chromium } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "parkpune-check-"));
  const base = "http://127.0.0.1:4189/";
  let child, b;
  try {
    fs.cpSync(__dirname, dir, {
      recursive: true,
      filter: (p) =>
        !/^(node_modules|dist|\.git|\.vercel|\.env.*|.*\.local\.json)$/.test(
          path.basename(p),
        ),
    });
    fs.symlinkSync(
      path.join(__dirname, "node_modules"),
      path.join(dir, "node_modules"),
      "junction",
    );
    fs.writeFileSync(
      path.join(dir, "mock.cjs"),
      `require("./roles.cjs").actorFor=async req=>{const role=req.headers["x-test-role"]||"guest";return {role,uid:role,lotId:0,floors:[0]}}`,
    );
    child = spawn(process.execPath, ["-r", "./mock.cjs", "server.cjs"], {
      cwd: dir,
      env: { ...process.env, PORT: "4189", FIREBASE_WEB_CONFIG: "" },
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
    });
    await Promise.race([
      require("node:events").once(child.stdout, "data"),
      require("node:events")
        .once(child, "exit")
        .then(() => {
          throw Error("Test server stopped");
        }),
    ]);
    b = await chromium.launch({ channel: "msedge" });
    const errors = [];
    async function page(role) {
      const p = await b.newPage({
        extraHTTPHeaders: { "x-test-role": role },
        viewport:
          role === "driver"
            ? { width: 1440, height: 950 }
            : { width: 390, height: 844 },
      });
      p.setDefaultTimeout(5000);
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e);
      });
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      await p.goto(base + role + ".html");
      await p.waitForFunction(() => window.actor);
      return p;
    }
    const guest = await b.newPage();
    await guest.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await guest.goto(base + "owner.html");
    await guest.waitForURL(base);
    assert.equal(
      (
        await guest.request.post(base + "garages", {
          data: { op: "publish", i: 0, data: {} },
        })
      ).status(),
      403,
    );
    await guest.close();
    const owner = await page("owner");
    await owner.setViewportSize({ width: 1440, height: 950 });
    await owner.getByText("Edit floor maps").click();
    await owner.waitForFunction(() =>
      document.getElementById("title").textContent.includes("Floor 1"),
    );
    await owner.click("#add");
    await owner.setInputFiles("#traceFile", {
      name: "demo.pdf",
      mimeType: "application/pdf",
      buffer: await owner.pdf({ pageRanges: "1" }),
    });
    await owner.waitForSelector("#frame img.reference");
    for (const count of [4, 6, 8]) {
      const data = await owner.evaluate((n) => {
        const canvas = document.createElement("canvas");
        canvas.width = 680;
        canvas.height = 420;
        const c = canvas.getContext("2d");
        c.fillStyle = "white";
        c.fillRect(0, 0, 680, 420);
        c.lineWidth = 2;
        for (let i = 0; i < n; i++)
          c.strokeRect(
            10 + i * (n === 6 ? 90 : 65),
            n === 4 ? 275 : 45,
            n === 6 ? 80 : 50,
            n === 6 ? 50 : 80,
          );
        return canvas.toDataURL().split(",")[1];
      }, count);
      await owner.setInputFiles("#traceFile", {
        name: "plan.png",
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      });
      await owner.click("#detect");
      await owner.waitForSelector(".ghost");
      assert.equal(await owner.locator(".ghost").count(), count);
      await owner.click("#cancelRow");
    }
    await owner.check("#reservedFloor");
    await owner.fill("#prefix", "B2-");
    await owner.press("#prefix", "Tab");
    await owner.fill("#count", "10");
    for (const y of [9, 95, 250, 335]) {
      await owner.click("#rowStart");
      const box = await owner.locator("#frame").boundingBox();
      const x = box.x + (15 * box.width) / 680,
        Y = box.y + (y * box.height) / 420;
      await owner.mouse.move(x, Y);
      await owner.mouse.down();
      await owner.mouse.move(
        x + (640 * box.width) / 680,
        Y + (55 * box.height) / 420,
      );
      await owner.mouse.up();
      await owner.click("#acceptRow");
    }
    await owner.fill("#bulk", "1-6");
    await owner.selectOption("#kind", "EV");
    await owner.selectOption("#connector", "CCS2");
    await owner.click("#applyBulk");
    await owner.click("#save");
    await owner.waitForFunction(() =>
      document.getElementById("notice").textContent.startsWith("Published"),
    );
    const published = (
      await (await owner.request.get(base + "garages")).json()
    )[0].floors[2];
    assert.equal(published.bays.length, 40);
    assert.equal(
      published.bays.filter((b) => b.charger?.connector === "CCS2").length,
      6,
    );
    assert.equal(published.prefix, "B2-");
    assert.equal(published.mode, "reserved");
    await owner.uncheck("#reservedFloor");
    await owner.click("#save");
    await owner.waitForFunction(() =>
      document.getElementById("notice").textContent.startsWith("Published"),
    );
    await owner.close();
    console.log(
      "Owner created and published 40 numbered bays with 6 chargers.",
    );
    const p = await page("driver");
    await p.waitForFunction(() => garages.length);
    await p.evaluate(() => goLot(0));
    await p.waitForSelector(".driveway");
    await p.click("#access");
    assert.equal(await p.locator(".routeArrow").count(), 4);
    await p.click("#returnPlan");
    await p.click("#pay");
    await p.selectOption("#lotType", "EV");
    await p.click("#nearEntry");
    assert.match(await p.locator("#pickBay option:checked").innerText(), /EV/);
    assert.equal(await p.locator("#layout button:enabled:not(.EV)").count(), 0);
    await p.selectOption("#lotType", "");
    await p.click("#nearEntry");
    assert.match(await p.locator("#pickBay option:checked").innerText(), /Car/);
    assert.equal(await p.locator(".floorNav .bayCount").count(), 1);
    await p.click("#pay");
    await p.fill("#demoVehicle", "MH12AB1234");
    await p.check("#arriveNow");
    await p.click("#confirmBook");
    await p.waitForSelector(".passActions");
    const t = await p.evaluate(() => readReceipts()[0]);
    for (const [label, suffix] of [
      ["Save ticket", ".png"],
      ["Calendar", ".ics"],
    ]) {
      const wait = p.waitForEvent("download");
      await p.getByRole("button", { name: label, exact: true }).click();
      const download = await wait;
      assert.ok(download.suggestedFilename().endsWith(suffix));
      const bytes = fs.readFileSync(await download.path());
      assert.ok(!bytes.includes(t.key));
      if (suffix === ".ics") assert.ok(bytes.includes("TRIGGER:-PT15M"));
      else assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    }
    const req = (op, data) =>
      p.request.post(base + "garages", { data: { op, i: 0, data } });
    assert.equal(
      (await (await req("recover", { attempt: t.attempt })).json()).key,
      t.key,
    );
    assert.equal(
      (
        await req("book", { ...t, rev: 2, attempt: crypto.randomUUID() })
      ).status(),
      409,
    );
    assert.equal((await req("park", t)).status(), 403);
    const gate = await page("gate");
    await gate.fill("#code", "PP1:0:" + t.scan);
    await gate.click("#verify button");
    await gate.check("#match input[type=checkbox]");
    await gate.click("#match button");
    await gate.waitForSelector("dialog.ok");
    assert.match(await gate.innerText("#details"), /Send to Floor 1/);
    assert.doesNotMatch(await gate.innerText("#floors"), /Floor 1/);
    const floor = await page("floor");
    await floor.click("[data-ref]");
    await floor.check("#match input[type=checkbox]");
    await floor.fill("#num", String(t.num));
    await floor.click("#match button");
    await floor.waitForSelector("#detail", { state: "hidden" });
    await p.evaluate(() => loadLots());
    assert.equal(await p.evaluate(() => readReceipts()[0].state), "parked");
    await floor.click("[data-ref]");
    await floor.click("#leave");
    await floor.waitForSelector("[data-ref]", { state: "detached" });
    await p.evaluate(() => loadLots());
    assert.equal(await p.evaluate(() => readReceipts()[0].state), "completed");
    assert.deepEqual(errors, []);
    console.log(
      "Driver booking, access, filters, conflict, ticket downloads, mobile gate entry, floor confirmation and departure verified.",
    );
  } finally {
    if (b) await b.close();
    if (child && child.exitCode === null) {
      child.kill();
      await require("node:events").once(child, "exit");
    }
    const link = path.join(dir, "node_modules");
    if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink())
      fs.unlinkSync(link);
    if (
      path.dirname(dir) === path.resolve(os.tmpdir()) &&
      path.basename(dir).startsWith("parkpune-check-")
    )
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
})();
