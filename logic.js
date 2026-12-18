/* Rules, messages and Excel building. No page code here, so it can be tested alone. */
const JT = (() => {
  const STATUS = {
    received: "No direction yet",
    inspect: "To inspect",
    waiting: "Waiting for approval",
    approved: "Approved, start work",
    working: "Work in progress",
    done: "Done",
    rejected: "On hold",
    returned: "Returned",
  };
  const TBC = "TBC";
  const tbc = v => (v === undefined || v === null || String(v).trim() === "" ? TBC : String(v));
  const pad = n => String(n).padStart(2, "0");
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isDay = s => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || "");
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3];
  };
  const utc = s => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10));
  const days = (a, b) => (isDay(a) && isDay(b) ? Math.round((utc(b) - utc(a)) / 864e5) : null);
  const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const nice = s => (isDay(s) ? `${+s.slice(8)} ${MON[s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : TBC);
  const key = s => {
    const k = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return !k || k === "TBC" || k === "NA" || k === "NIL" ? "" : k;
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  /* A date as printed on paper. 05/06/2026 could be 5 June or 6 May, so it is never guessed. */
  function readDate(v) {
    if (v instanceof Date && !isNaN(v)) return { day: v.toISOString().slice(0, 10) };
    const s = String(v ?? "").trim();
    if (!s || s.toUpperCase() === TBC) return { day: "" };
    if (isDay(s)) return { day: s };
    let m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s);
    if (m) {
      const [a, b, y] = [+m[1], +m[2], m[3]];
      const dm = `${y}-${pad(b)}-${pad(a)}`, md = `${y}-${pad(a)}-${pad(b)}`;
      if (a === b && isDay(dm)) return { day: dm };
      if (isDay(dm) && isDay(md)) return { day: "", unclear: s };
      if (isDay(dm)) return { day: dm };
      if (isDay(md)) return { day: md };
      return { day: "", unclear: s };
    }
    m = /^(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-,]+(\d{4})$/.exec(s);
    if (m) {
      const i = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase());
      const d = `${m[3]}-${pad(i + 1)}-${pad(m[1])}`;
      if (i >= 0 && isDay(d)) return { day: d };
    }
    return { day: "", unclear: s };
  }

  const title = e => tbc(e.name);
  const inWorkshop = (e, today) => days(e.received, isDay(e.returned) ? e.returned : today);
  const missing = e =>
    [["name", "equipment name"], ["model", "model"], ["serial", "serial number"], ["received", "received date"]]
      .filter(([k]) => !String(e[k] || "").trim()).map(x => x[1]);

  /* What needs doing today, most urgent first. */
  function alerts(list, set, today) {
    const limit = +(set?.limit ?? 30) || 30, out = [];
    const quiet = (d, n) => isDay(d) && days(d, today) < n;
    for (const e of list) {
      if (e.status === "returned") continue;
      const s = e.sent || {}, n = inWorkshop(e, today);
      const add = (kind, rank, text) => out.push({ kind, rank, text, id: e.id, e, days: n });
      if (e.status === "approved")
        add("start", 1, `Manager gave the go-ahead${isDay(e.approval?.date) ? " on " + nice(e.approval.date) : ""}. Start work.`);
      if (n !== null && n > limit && !quiet(s.long, 7))
        add("long", 2, `In the workshop for ${plural(n, "day")}, over the ${limit}-day limit. Remind your manager.`);
      if (e.status === "done" && !s.done) add("done", 3, "Work is finished. Tell your manager.");
      if (e.status === "inspect" && e.insp?.findings) add("report", 3, "Inspection report is written but not sent.");
      else if (e.status === "inspect") add("inspect", 4, "Inspect it and write the report.");
      if (e.status === "waiting" && !quiet(s.chase || s.report, 3))
        add("chase", 4, `No answer on the report${isDay(s.report) ? " sent " + nice(s.report) : ""}. Follow up.`);
      if (e.status === "received" && !quiet(s.direction, 3) && !(n !== null && n > limit))
        add("direction", 5, "No direction from your manager yet. Ask what to do.");
      const miss = missing(e);
      if (miss.length) add("missing", 6, `Still TBC: ${miss.join(", ")}.${miss.includes("received date") ? " Days in workshop can't be counted." : ""}`);
    }
    return out.sort((a, b) => a.rank - b.rank || (b.days ?? -1) - (a.days ?? -1));
  }

  const duplicate = (serial, list, skipId) => {
    const k = key(serial);
    if (!k) return null;
    const same = list.filter(e => e.id !== skipId && key(e.serial) === k);
    return same.find(e => e.status !== "returned") || same[0] || null;
  };
  const pastFor = (e, maint) =>
    maint.filter(m => (e.id && m.equipId === e.id) || (key(e.serial) && key(m.serial) === key(e.serial)))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const nextNo = list => {
    const n = Math.max(0, ...list.map(e => +(/^EQ-(\d+)$/.exec(e.no || "")?.[1] || 0)));
    return i => "EQ-" + String(n + 1 + i).padStart(4, "0");
  };

  const ident = e => [
    `Equipment: ${title(e)}`, `Model: ${tbc(e.model)}`, `Serial no.: ${tbc(e.serial)}`,
    `Record no.: ${tbc(e.no)}`, `Received: ${nice(e.received)}`,
  ].join("\n");

  function message(kind, e, set, manager, me, today) {
    const hi = `Hi ${manager || "there"},`, by = me ? `\n\nThank you,\n${me}` : "\n\nThank you.";
    const n = inWorkshop(e, today), since = n === null ? "" : ` It has been with us for ${plural(n, "day")}.`;
    const i = e.insp || {};
    if (kind === "direction") return `${hi}\n\nWe received this equipment but have no instructions for it yet.${since} What would you like us to do: inspect it, go straight to repair, or hold it?\n\n${ident(e)}${by}`;
    if (kind === "report") return `${hi}\n\nWe've inspected the equipment below and need your decision before any repair starts.\n\n${ident(e)}\n\nCondition: ${tbc(i.condition)}\nFindings: ${tbc(i.findings)}\nRecommended work (not done yet): ${tbc(i.recommend)}\nParts needed: ${tbc(i.parts)}\n\nCan we go ahead with the repair? A reply of "go ahead" or "hold" is enough.${by}`;
    if (kind === "chase") return `${hi}\n\nWe're still holding the repair on this equipment until you've decided on the inspection report${isDay(e.sent?.report) ? ` sent on ${nice(e.sent.report)}` : ""}.${since}\n\n${ident(e)}\n\nRecommended work (not done yet): ${tbc(i.recommend)}\n\nCan we go ahead, or should we hold it?${by}`;
    if (kind === "long") return `${hi}\n\nThis equipment has been in the workshop for ${n === null ? "an unknown number of days" : plural(n, "day")}, which is over our ${set?.limit || 30}-day limit.\n\n${ident(e)}\nStatus now: ${STATUS[e.status]}\n\n${e.status === "done" ? "The work is finished. Can we arrange for it to be returned?" : e.status === "waiting" ? "We need your decision on the inspection report to move it forward. Can we go ahead?" : e.status === "received" ? "We have no instructions for it yet. What would you like us to do?" : e.status === "rejected" ? "It is on hold. Would you like us to keep it, repair it or return it?" : "We wanted you to know it is still with us. Is there anything you'd like us to change?"}${by}`;
    if (kind === "done") return `${hi}\n\nThe work on this equipment is finished and it is ready for your next instruction.\n\n${ident(e)}\n\nWork done: ${tbc(e.workDone)}\nCompleted: ${nice(e.done)}\n\nShould we return it?${by}`;
    return "";
  }
  const phoneOk = p => /^[1-9]\d{7,14}$/.test(String(p || "").replace(/[\s\-+()]/g, ""));
  const waLink = (phone, text) => {
    const p = String(phone || "").replace(/[\s\-+()]/g, "");
    return `https://wa.me/${phoneOk(p) ? p : ""}?text=${encodeURIComponent(text)}`;
  };

  /* ---------- Excel ---------- */
  const INK = "FF111111", RED = "FFE4002B", GREY = "FFF0F0F0", LINE = { style: "thin", color: { argb: "FFCFCFCF" } };
  const box = { top: LINE, left: LINE, bottom: LINE, right: LINE };
  const cellDay = s => (isDay(s) ? new Date(utc(s)) : TBC);
  const font = (o = {}) => ({ name: "Arial", size: 10, color: { argb: INK }, ...o });

  function sheet(wb, name, heading, note, cols, rows) {
    const ws = wb.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
      pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "4:4" },
    });
    ws.columns = cols.map(c => ({ width: c[1] }));
    ws.getCell("A1").value = heading; ws.getCell("A1").font = font({ size: 16, bold: true });
    ws.getCell("A2").value = note; ws.getCell("A2").font = font({ color: { argb: "FF666666" } });
    const hr = ws.getRow(4); hr.height = 30;
    cols.forEach((c, i) => {
      const x = hr.getCell(i + 1);
      x.value = c[0]; x.font = font({ bold: true, color: { argb: "FFFFFFFF" } });
      x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
      x.alignment = { vertical: "middle", wrapText: true }; x.border = box;
    });
    rows.forEach((r, j) => {
      const row = ws.getRow(5 + j);
      let lines = 1;
      r.forEach((v, i) => {
        const x = row.getCell(i + 1);
        x.value = v; x.border = box; x.alignment = { vertical: "top", wrapText: true, horizontal: "left" };
        x.font = font(v === TBC ? { color: { argb: RED }, bold: true } : {});
        if (v instanceof Date) x.numFmt = "dd mmm yyyy";
        if (typeof v === "string") lines = Math.max(lines, v.split("\n").reduce((a, p) => a + Math.max(1, Math.ceil(p.length / (cols[i][1] * 0.95))), 0));
      });
      row.height = Math.min(400, 6 + lines * 13.5);
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, 4 + rows.length), column: cols.length } };
    return ws;
  }

  const COLS = [["Record no.", 12], ["Equipment", 24], ["Model", 16], ["Serial no.", 18], ["Qty", 6], ["Received from", 20], ["Delivery order no.", 16], ["Date received", 14], ["Location", 14], ["Reported problem", 28], ["Status", 20], ["Days in workshop", 11], ["Manager decision", 24], ["Work started", 14], ["Work finished", 14], ["Work done", 34], ["Date returned", 14], ["PO no.", 14], ["Return delivery order no.", 18]];

  function inventoryBook(X, list, maint, set, today) {
    const wb = new X.Workbook(); wb.creator = "Equipment Job Tracker";
    const sorted = [...list].sort((a, b) => String(a.no).localeCompare(String(b.no)));
    const samp = sorted.some(e => e.sample) ? "  SAMPLE rows are made-up examples." : "";
    const decide = e => e.approval?.result
      ? `${{ yes: "Go ahead", no: "Hold", info: "Needs more information" }[e.approval.result] || TBC}, ${tbc(e.approval.by)}, ${nice(e.approval.date)}` : "None yet";
    const later = (e, v, past) => (past.includes(e.status) ? cellDay(v) : "");
    const ws = sheet(wb, "Equipment Inventory", "Equipment inventory", `Exported ${nice(today)}. TBC means the detail is missing and needs checking.${samp}`, COLS,
      sorted.map((e, j) => {
        const r = 5 + j, n = inWorkshop(e, today);
        return [tbc(e.no), tbc(e.name), tbc(e.model), tbc(e.serial), e.qty ? (isNaN(+e.qty) ? String(e.qty) : +e.qty) : TBC, tbc(e.from), tbc(e.doNo), cellDay(e.received), tbc(e.location), tbc(e.problem), STATUS[e.status] || TBC,
          { formula: `IF(ISNUMBER(H${r}),IF(ISNUMBER(Q${r}),Q${r},TODAY())-H${r},"TBC")`, result: n ?? TBC },
          decide(e), isDay(e.started) ? cellDay(e.started) : later(e, e.started, ["working", "done"]), isDay(e.done) ? cellDay(e.done) : later(e, e.done, ["done"]), e.workDone || (e.status === "done" ? TBC : ""), later(e, e.returned, ["returned"]), e.po || "", e.outNo || ""];
      }));
    sorted.forEach((e, j) => {
      const c = ws.getCell(5 + j, 12), n = inWorkshop(e, today); c.numFmt = "0";
      if (n !== null && n > (+set?.limit || 30) && e.status !== "returned") c.font = font({ bold: true, color: { argb: RED } });
    });
    const al = alerts(sorted, set, today);
    sheet(wb, "Action Needed", "Action needed", `${plural(al.length, "item")} on ${nice(today)}, most urgent first.${samp}`,
      [["Record no.", 12], ["Equipment", 26], ["Serial no.", 18], ["Status", 22], ["Days in workshop", 11], ["What to do", 62]],
      al.map(a => [tbc(a.e.no), title(a.e), tbc(a.e.serial), STATUS[a.e.status], a.days ?? TBC, a.text]));
    const m = [...maint].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    sheet(wb, "Past Maintenance", "Past maintenance", `Completed work only. Recommendations are in the inspection reports.${m.some(x => x.sample) ? "  SAMPLE rows are made-up examples." : ""}`,
      [["Date", 14], ["Equipment", 26], ["Model", 16], ["Serial no.", 18], ["Work done", 52], ["Parts used", 26], ["Done by", 18], ["Record no.", 14]],
      m.map(x => [cellDay(x.date), tbc(x.name), tbc(x.model), tbc(x.serial), tbc(x.work), x.parts || "", tbc(x.by), x.no || ""]));
    return wb;
  }

  function reportBook(X, e, maint, set, today, photos = []) {
    const wb = new X.Workbook(); wb.creator = "Equipment Job Tracker";
    const ws = wb.addWorksheet("Inspection Report", {
      views: [{ showGridLines: false }],
      pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: .5, right: .5, top: .6, bottom: .6, header: .3, footer: .3 } },
    });
    ws.columns = [{ width: 20 }, { width: 28 }, { width: 18 }, { width: 28 }];
    const i = e.insp || {}; let r = 1;
    const put = (a, v, f, o = {}) => {
      const c = ws.getCell(a); c.value = v; c.font = font(v === TBC ? { bold: true, color: { argb: RED } } : f);
      c.alignment = { vertical: "top", horizontal: "left", wrapText: true, ...o }; if (v instanceof Date) c.numFmt = "dd mmm yyyy"; return c;
    };
    put("A1", "Equipment inspection report", { size: 18, bold: true }, { wrapText: false }); ws.getRow(1).height = 28;
    put("A2", `${set?.workshop ? set.workshop + ". " : ""}${e.sample ? "SAMPLE: made-up data to show the layout. " : ""}Prepared ${nice(today)}.`, { color: { argb: "FF666666" } }, { wrapText: false });
    r = 4;
    const head = t => {
      ws.mergeCells(r, 1, r, 4); const c = put(`A${r}`, t, { bold: true, color: { argb: "FFFFFFFF" } }, { vertical: "middle" });
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } }; ws.getRow(r).height = 20; r++;
    };
    const pair = (a, b, c, d) => {
      [[1, a, 1], [2, b], [3, c, 1], [4, d]].forEach(([k, v, lab]) => {
        const x = put(`${"ABCD"[k - 1]}${r}`, v, lab ? { bold: true } : {}); x.border = box;
        if (lab) x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
      });
      ws.getRow(r).height = 6 + 13.5 * Math.max(1, ...[b, d].map(v => Math.ceil(String(v instanceof Date ? "" : v ?? "").length / 26))); r++;
    };
    const para = v => {
      ws.mergeCells(r, 1, r, 4); const c = put(`A${r}`, v, {}); for (let k = 1; k < 5; k++) ws.getCell(r, k).border = box; void c;
      ws.getRow(r).height = Math.min(400, 8 + 13.5 * String(v).split("\n").reduce((a, p) => a + Math.max(1, Math.ceil(p.length / 90)), 0)); r++;
    };
    head("Equipment details");
    pair("Equipment", title(e), "Record no.", tbc(e.no));
    pair("Model", tbc(e.model), "Serial no.", tbc(e.serial));
    pair("Received from", tbc(e.from), "Delivery order no.", tbc(e.doNo));
    pair("Date received", cellDay(e.received), "Location", tbc(e.location));
    pair("Inspected by", tbc(i.by), "Date inspected", cellDay(i.date));
    r++; head("Reported problem"); para(tbc(e.problem));
    r++; head("Condition and findings"); para(`Condition: ${tbc(i.condition)}\n${tbc(i.findings)}`);
    r++; head("Recommended work (not done yet)"); para(`${tbc(i.recommend)}\nParts needed: ${tbc(i.parts)}`);
    r++; head("Work completed"); para(e.workDone ? `${e.workDone}\nFinished: ${nice(e.done)}` : "None. Waiting for the go-ahead.");
    r++; head("Past maintenance on this serial number");
    const past = pastFor(e, maint).filter(m => m.id !== "job-" + e.id);
    if (past.length) past.slice(0, 10).forEach(m => para(`${nice(m.date)}: ${tbc(m.work)} (by ${tbc(m.by)})`)); else para("No past maintenance recorded.");
    r++; head("Manager's decision");
    const a = e.approval || {};
    pair("Decision", a.result ? { yes: "Go ahead", no: "Hold", info: "Needs more information" }[a.result] : "☐ Go ahead   ☐ Hold", "Name", a.by || "");
    pair("Notes", a.note || "", "Date", a.date ? cellDay(a.date) : "");
    if (photos.length) {
      r++; head("Photos");
      photos.slice(0, 6).forEach((p, j) => {
        const id = wb.addImage({ buffer: p.buffer, extension: "jpeg" }), w = 290, h = Math.round(w * p.h / p.w);
        ws.addImage(id, { tl: { col: j % 2 ? 2 : 0, row: r - 1 + Math.floor(j / 2) }, ext: { width: w, height: Math.min(h, 380) } });
        ws.getRow(r + Math.floor(j / 2)).height = Math.max(ws.getRow(r + Math.floor(j / 2)).height || 0, Math.min(h, 380) * .75 + 8);
      });
    }
    return wb;
  }

  /* Reading an existing inventory list */
  const ALIAS = {
    name: ["equipment", "equipmentname", "item", "itemname", "description", "equipmentdescription", "name"],
    model: ["model", "modelno", "modelnumber", "partno", "partnumber"],
    serial: ["serialno", "serial", "serialnumber", "sn", "sno"],
    qty: ["qty", "quantity"], from: ["receivedfrom", "from", "customer", "client", "owner", "supplier"],
    doNo: ["deliveryorderno", "deliveryorder", "dono", "donumber", "documentno"],
    po: ["pono", "po", "ponumber", "purchaseorder", "purchaseorderno", "purchaseordernumber"], outNo: ["returndeliveryorderno"],
    dir: ["entryexit"], person: ["sentreceivedby"],
    received: ["datereceived", "receiveddate", "received", "datein", "date"],
    location: ["location", "store", "bay"], problem: ["reportedproblem", "problem", "fault", "remarks", "issue"], status: ["status", "progress"],
    workDone: ["workdone"], returned: ["datereturned", "dateout"],
  };
  const cellText = v => {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return v;
    if (typeof v === "object") return v.richText ? v.richText.map(t => t.text).join("") : cellText(v.result ?? v.text ?? "");
    return String(v).trim();
  };
  /* A row of an entry and exit log. An exit's date and document belong to the return, not the arrival. */
  function logRow(o) {
    const d = String(o.dir || "").toLowerCase();
    o.dir = d === "entry" || d === "exit" ? d : "";
    o.remark = o.problem || ""; o.problem = "";
    if (!o.dir) { o.notes.push("Not marked Entry or Exit, so it is not ticked"); return; }
    o.logKey = [o.dir, key(o.doNo), key(o.serial), key(o.doNo) && key(o.serial) ? "" : key(o.name) + (o.received || "").replace(/-/g, "")].join("_");
    if (o.dir === "exit") { o.returned = o.received; o.received = ""; o.outNo = o.doNo; o.doNo = ""; o.status = "returned"; }
    else { o.status = "received"; o.returned = ""; }
  }
  /* What importing a log row would do to the list: skip it, return an item that is here, or add a record. */
  function logPlan(r, list) {
    const done = list.find(e => e.imported?.[r.logKey]);
    if (done) return { act: "skip", e: done, say: `Already in the app: ${done.no}` };
    const same = key(r.serial) ? list.filter(e => key(e.serial) === key(r.serial)) : [], live = same.find(e => e.status !== "returned");
    if (r.dir === "entry") return live ? { act: "dup", e: live, say: `Duplicate serial number: ${live.no} is still in the workshop` } : { act: "add" };
    if (live) return isDay(r.returned) && isDay(live.received) && r.returned < live.received
      ? { act: "dup", e: live, say: `The exit date is before ${live.no} was received` } : { act: "return", e: live, say: `Marks ${live.no} as returned` };
    const gone = same.find(e => e.returned === r.returned);
    return gone ? { act: "dup", e: gone, say: `${gone.no} was already returned on this date` } : { act: "add" };
  }
  function readBook(wb) {
    for (const ws of wb.worksheets) {
      for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
        const map = {};
        ws.getRow(r).eachCell((c, i) => {
          const k = String(cellText(c.value)).toLowerCase().replace(/[^a-z]/g, "");
          for (const f in ALIAS) if (!(f in map) && ALIAS[f].includes(k)) map[f] = i;
        });
        if (Object.keys(map).length < 2 || !("name" in map || "serial" in map)) continue;
        const rows = [];
        for (let q = r + 1; q <= ws.rowCount; q++) {
          const o = { notes: [] };
          for (const f in map) {
            const v = cellText(ws.getRow(q).getCell(map[f]).value);
            if (f === "received" || f === "returned") {
              const d = readDate(v); o[f] = d.day; if (d.unclear) o.notes.push(`Date "${d.unclear}" is unclear`);
            } else o[f] = v instanceof Date ? isoDay(v) : /^(tbc|not shown)$/i.test(v) ? "" : v;
          }
          if (!o.name && !o.serial && !o.model) continue;
          const st = Object.keys(STATUS).find(k => STATUS[k].toLowerCase() === String(o.status || "").toLowerCase());
          if (o.status && !st) o.notes.push(`Status "${o.status}" not recognised, set to No direction yet`);
          o.status = st || "received";
          if (o.status !== "returned") o.returned = "";
          if ("dir" in map) logRow(o);
          rows.push(o);
        }
        if ("dir" in map) rows.sort((a, b) => (a.returned || a.received || "9").localeCompare(b.returned || b.received || "9") || (a.dir === "exit") - (b.dir === "exit"));
        return { sheet: ws.name, rows, found: Object.keys(map) };
      }
    }
    return { rows: [], found: [] };
  }

  return { STATUS, TBC, tbc, isoDay, isDay, days, nice, key, plural, readDate, title, inWorkshop, missing, alerts, duplicate, pastFor, nextNo, message, phoneOk, waLink, inventoryBook, reportBook, readBook, logPlan, COLS };
})();
if (typeof module !== "undefined") module.exports = JT;
