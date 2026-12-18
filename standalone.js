/* Stand-in for Claude's hosting when the app runs on its own (GitHub Pages).
   Records are kept in this browser's localStorage, so each device has its own copy.
   Photo reading and photo storage are not available here. */
{
const KEY = "jt-standalone-db", SEED = {"equipment/sample-1": {"doNo": "EX-DO-501", "from": "Example Customer A", "location": "Bay 2", "log": {"a1": {"at": "2026-11-05T01:00:00.000Z", "by": "Sample Technician", "text": "Added from a scanned delivery order"}}, "model": "EX-PUMP-200", "name": "Centrifugal water pump", "no": "SAMPLE-1", "photos": {}, "problem": "Leaking at the shaft", "qty": "1", "received": "2026-11-05", "sample": true, "serial": "EX-100001", "status": "received"}, "equipment/sample-2": {"approval": {"by": "Sample Manager", "date": "2026-12-16", "note": "Ok go ahead", "result": "yes"}, "doNo": "EX-DO-502", "from": "Example Customer B", "insp": {"by": "Sample Technician", "condition": "Fair, not usable", "date": "2026-12-08", "findings": "Pressure stops at 4 bar.\nIntake valve plate is cracked.\nDrive belt is worn.", "parts": "1 intake valve plate, 1 drive belt", "recommend": "Replace the intake valve plate and drive belt, then run a pressure test."}, "location": "Bay 1", "log": {"a1": {"at": "2026-12-16T01:00:00.000Z", "by": "Sample Technician", "text": "Go-ahead from Sample Manager"}}, "model": "EX-AIR-55", "name": "Air compressor", "no": "SAMPLE-2", "photos": {}, "problem": "Does not build pressure", "qty": "1", "received": "2026-12-05", "sample": true, "sent": {"report": "2026-12-09"}, "serial": "EX-100002", "status": "approved"}, "equipment/sample-3": {"doNo": "EX-DO-503", "from": "Example Customer A", "insp": {"by": "Sample Technician", "condition": "Poor", "date": "2026-12-11", "findings": "Battery does not hold charge.\nFuel filter is blocked.", "parts": "1 battery, 1 fuel filter", "recommend": "Replace the battery and fuel filter."}, "location": "Yard", "log": {"a1": {"at": "2026-12-12T01:00:00.000Z", "by": "Sample Technician", "text": "Inspection report sent to manager"}}, "model": "EX-GEN-30", "name": "Diesel generator", "no": "SAMPLE-3", "photos": {}, "problem": "Hard to start", "qty": "1", "received": "2026-12-02", "sample": true, "sent": {"report": "2026-12-12"}, "serial": "EX-100003", "status": "waiting"}, "equipment/sample-4": {"approval": {"by": "Sample Manager", "date": "2026-12-14", "note": "", "result": "yes"}, "doNo": "EX-DO-504", "from": "Example Customer C", "location": "Bay 3", "log": {"a1": {"at": "2026-12-15T01:00:00.000Z", "by": "Sample Technician", "text": "Work started"}}, "model": "EX-HOIST-2T", "name": "Chain hoist", "no": "SAMPLE-4", "photos": {}, "problem": "Yearly service", "qty": "1", "received": "2026-12-10", "sample": true, "serial": "EX-100004", "started": "2026-12-15", "status": "working"}, "equipment/sample-5": {"approval": {"by": "Sample Manager", "date": "2026-12-12", "note": "", "result": "yes"}, "doNo": "EX-DO-505", "done": "2026-12-16", "from": "Example Customer B", "location": "Bay 1", "log": {"a1": {"at": "2026-12-16T01:00:00.000Z", "by": "Sample Technician", "text": "Work finished"}}, "model": "EX-MOT-15", "name": "Electric motor", "no": "SAMPLE-5", "photos": {}, "problem": "Noisy bearing", "qty": "1", "received": "2026-12-07", "sample": true, "serial": "", "started": "2026-12-13", "status": "done", "workDone": "Replaced both bearings.\nRan for 30 minutes with no noise."}, "maintenance/job-sample-5": {"by": "Sample Technician", "date": "2026-12-16", "equipId": "sample-5", "model": "EX-MOT-15", "name": "Electric motor", "no": "SAMPLE-5", "parts": "2 bearings", "sample": true, "serial": "", "work": "Replaced both bearings.\nRan for 30 minutes with no noise."}, "maintenance/sample-m1": {"by": "Sample Technician", "date": "2026-05-21", "equipId": "", "model": "EX-AIR-55", "name": "Air compressor", "no": "", "parts": "1 air filter", "sample": true, "serial": "EX-100002", "work": "Changed oil and air filter."}};
const plain = v => v && typeof v === "object" && !Array.isArray(v);
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = plain(v) && plain(o[k]) ? merge(o[k], v) : v; return o; };
let store;
try { store = JSON.parse(localStorage.getItem(KEY)); } catch {}
if (!plain(store)) { store = JSON.parse(JSON.stringify(SEED)); }
const subs = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { throw { code: "quota_exceeded" }; } };
const snapDoc = path => { const d = store[path]; return { id: path.split("/").pop(), exists: !!d, data: () => d ? JSON.parse(JSON.stringify(d)) : undefined, metadata: { fromCache: false } }; };
const snapColl = name => { const docs = Object.keys(store).filter(p => p.startsWith(name + "/") && p.split("/").length === name.split("/").length + 1).map(snapDoc); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; };
const fire = () => { for (const s of subs) try { s(); } catch (e) { console.warn(e); } };
const change = fn => { fn(); save(); queueMicrotask(fire); };
addEventListener("storage", e => { if (e.key === KEY) { try { store = JSON.parse(e.newValue) || {}; } catch {} fire(); } });
const listen = (make, cb) => { const s = () => cb(make()); subs.add(s); queueMicrotask(s); return () => subs.delete(s); };
const db = {
  doc: path => ({
    id: path.split("/").pop(),
    get: async () => snapDoc(path),
    set: async (d, o) => change(() => { store[path] = o?.merge && store[path] ? merge(store[path], d) : JSON.parse(JSON.stringify(d)); }),
    update: async d => { if (!store[path]) throw { code: "not_found", say: "That record no longer exists." }; change(() => { store[path] = merge(store[path], JSON.parse(JSON.stringify(d))); }); },
    delete: async () => change(() => { delete store[path]; }),
    onSnapshot: (cb) => listen(() => snapDoc(path), cb),
  }),
  collection: name => ({ get: async () => snapColl(name), onSnapshot: (cb) => listen(() => snapColl(name), cb) }),
};
const downloads = { save: async ({ filename, data }) => { const u = URL.createObjectURL(data), a = document.createElement("a"); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); } };
const caps = { db, downloads };
window.claude = { use: async n => caps[n] || null };
addEventListener("DOMContentLoaded", () => { const s = document.getElementById("scan"); if (s) s.hidden = true; const t = document.getElementById("type"); if (t) t.className = "hot"; });
}
/* Installable app: offline files and an Install button where the browser offers one. */
{
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn(e)));
let ask = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; const b = document.getElementById("install"); if (b) b.hidden = false; });
addEventListener("appinstalled", () => { ask = null; const b = document.getElementById("install"); if (b) b.hidden = true; });
addEventListener("DOMContentLoaded", () => { const b = document.getElementById("install"); if (b) b.onclick = async () => { if (!ask) return; ask.prompt(); await ask.userChoice.catch(() => null); ask = null; b.hidden = true; }; });
}
