const { chromium } = require("playwright");
(async () => {
  let b = await chromium.launch({ channel: "msedge" });
  try {
    let p = await (await b.newContext()).newPage();
    p.setDefaultTimeout(3000);
    p.on("pageerror", console.error);
    await p.goto("http://127.0.0.1:4173");
    const click = (s) => p.locator(s).first().click();
    const assert = require("node:assert/strict");
    p.on("pageerror", console.error);
    const other = await b.newPage();
    await other.goto(p.url());
    await other.click("#cityDrive button:nth-child(2)");
    await click("#cityDrive button:nth-child(2)");
    await p.waitForSelector(".segment");
    assert.ok(
      (await p.locator(".leaflet-overlay-pane svg").boundingBox()).width > 300,
    );
    await click("#report");
    await p.selectOption("#place", "jm-R-3");
    await click('button[onclick="submitReport(0)"]');
    try {
      await other.waitForSelector("#recent button", { timeout: 6500 });
      assert.match(await other.innerText("#recent"), /Available/);
      console.log("Shared report verified");
    } finally {
      await p.request.post(p.url() + "reports", {
        data: { id: "jm-R-3", state: null },
      });
      await other.close();
    }
    for (let i = 0; i < 3; i++) {
      await p.locator("#lots button").nth(i).click();
      await p.waitForSelector(".driveway");
      await click("#access");
      assert.equal(await p.locator(".routeArrow").count(), 4);
      await click("#returnPlan");
      await p.waitForSelector("#desk .driveway");
    }
    await click("#book");
    for (const id of ["fc", "jm"]) {
      await click("#" + id);
      const first = await p.innerText("#summary");
      await click("#nextDay");
      assert.notEqual(await p.innerText("#summary"), first);
    }
    await click("#lots button");
    await p.selectOption("#lotType", "EV");
    await click("#nearEntry");
    assert.match(await p.locator("#pickBay option:checked").innerText(), /EV/);
    assert.equal(await p.locator("#layout button:enabled:not(.EV)").count(), 0);
    await p.selectOption("#lotType", "");
    await click("#nearEntry");
    assert.match(await p.locator("#pickBay option:checked").innerText(), /Car/);
    await click("#layout button:enabled");
    assert.ok(await p.inputValue("#pickBay"));
    await click("#pay");
    await click("#confirmBook");
    await p.waitForSelector(".passActions");
    const t = await p.evaluate(() => JSON.parse(localStorage.receipts)[0]);
    assert.ok(await p.isVisible("#upcoming"));
    for (const [label, suffix] of [
      ["Save ticket", ".png"],
      ["Calendar", ".ics"],
    ]) {
      const wait = p.waitForEvent("download");
      await p.getByRole("button", { name: label, exact: true }).click();
      const download = await wait;
      assert.ok(download.suggestedFilename().endsWith(suffix));
      const bytes = require("node:fs").readFileSync(await download.path());
      assert.ok(!bytes.includes(t.key));
      if (suffix === ".ics") assert.ok(bytes.includes("TRIGGER:-PT15M"));
      else assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    }
    await click(".passActions button:nth-child(3)");
    await click("#returnPlan");
    await click(".passActions button:last-child");
    await p.waitForSelector("#layout");
    await p.waitForSelector("dialog", { state: "hidden" });
    await click("#upcoming");
    console.log(
      "Ticket export, calendar, filters, access and rebooking verified",
    );
    const req = async (op, i, data) =>
      p.request.post("http://127.0.0.1:4173/garages", {
        data: { op, i, data },
      });
    const db = await (
      await p.request.get("http://127.0.0.1:4173/garages")
    ).json();
    assert.equal(
      (await (await req("book", t.i, { ...t, rev: db[t.i].rev })).json()).key,
      t.key,
    );
    assert.equal(
      (await (await req("recover", t.i, { attempt: t.attempt })).json()).key,
      t.key,
    );
    assert.equal(
      (
        await req("book", t.i, {
          ...t,
          attempt: require("crypto").randomUUID(),
          rev: db[t.i].rev,
        })
      ).status(),
      409,
    );
    p.once("dialog", (d) => d.dismiss());
    await click(".cancelPass");
    assert.equal(await p.locator(".card").count(), 1);
    p.once("dialog", (d) => d.accept());
    await click(".cancelPass");
    await p.waitForSelector(".card", { state: "detached" });
    await click("dialog button");
    await click("nav button:last-child");
    await p.fill("#laneY", "60");
    await p.press("#laneY", "Tab");
    assert.equal(await p.inputValue("#laneY"), "180");
    await p.selectOption("#flow", "reverse");
    await p.waitForSelector(".driveway.reverse");
    const draft = await p.context().newPage();
    draft.on("dialog", (d) => d.accept());
    await draft.goto(p.url());
    await draft.waitForSelector(".driveway.reverse");
    await draft.close();
    await click("#add");
    await p.selectOption("#kind", "Green");
    await p.fill("#qty", "4");
    await click("#insert");
    assert.equal(await p.locator(".unit.Green").count(), 4);
    await p.fill("#w", "840");
    await p.press("#w", "Tab");
    assert.match(await p.innerText("#title"), /840/);
    const box = await p.locator("#handle").boundingBox();
    await p.mouse.move(box.x + 5, box.y + 5);
    await p.mouse.down();
    await p.mouse.move(box.x + 35, box.y + 35);
    await p.mouse.up();
    assert.ok(+(await p.inputValue("#w")) > 840);
    const viewer = await b.newPage();
    await viewer.goto("http://127.0.0.1:4173/");
    await viewer.click("#cityDrive button:nth-child(2)");
    await viewer.waitForSelector("#lots button");
    await viewer.click("#theme");
    await viewer.reload();
    await viewer.click("#cityDrive button:nth-child(2)");
    assert.equal(
      await viewer.locator("html").getAttribute("data-theme"),
      "dark",
    );
    await viewer.locator("#lots button").nth(1).click();
    await click("#save");
    await p.waitForFunction(() =>
      document.querySelector("#notice").innerText.includes("Published"),
    );
    await viewer.waitForFunction(
      () => document.querySelectorAll("#desk .floorNav .bayCount").length === 3,
      null,
      { timeout: 6500 },
    );
    await viewer.close();
    console.log("Theme persistence and cross-browser inventory verified");
    const res = await req("publish", 0, { ...db[0], rev: db[0].rev + 1 });
    assert.ok(res.ok());
    console.log(
      "Booking conflict, cancellation, resize, batch insertion and publishing verified",
    );
  } finally {
    await b.close();
  }
})();
