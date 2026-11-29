// Rector "show numbers" scanner for macOS (JXA). One scan per run:
//   osascript -l JavaScript ax-scan.js
// Prints ONE line of JSON to stdout, the same shape as uia-scan.ps1 on Windows:
//   {"ok":true,"ms":123,"window":{"x":..,"y":..,"w":..,"h":..},
//    "items":[{"x":..,"y":..,"w":..,"h":..,"name":"..","type":"button"},...]}
//   or {"ok":false,"error":"..."}
// Coordinates are integer macOS points, global, top-left origin (what System Events reports).
// "partial":true is added when the time budget ran out before the whole window was walked.
// Needs Accessibility permission for the app that runs osascript.
//
// Walks uiElements level by level with bulk property reads (one Apple event per property per
// parent, not per child), depth-limited and time-boxed; entireContents() is far too slow.
// Keep this ES5-style: older JavaScriptCore builds run it.

var MAX_ITEMS = 300; // returned
var MAX_COLLECT = 600; // gathered before sorting, so the cap keeps the top of the window
var MAX_DEPTH = 16; // web pages nest deeper than native UI
var BUDGET_MS = 3000;
var MAX_NAME = 60;

// AX role -> Rector item type (same vocabulary as the Windows scanner).
var ROLE_TYPES = {
  AXButton: 'button',
  AXMenuButton: 'button',
  AXLink: 'hyperlink',
  AXCheckBox: 'checkbox',
  AXRadioButton: 'radiobutton',
  AXTextField: 'edit',
  AXTextArea: 'edit',
  AXComboBox: 'combobox',
  AXPopUpButton: 'combobox',
  AXTab: 'tabitem',
  AXRow: 'listitem'
};
// Never walk into these: closed menus are full of invisible items.
var SKIP_ROLES = { AXMenu: true, AXMenuBar: true, AXMenuItem: true };

function run() {
  var start = Date.now();
  var state = { start: start, items: [], partial: false, win: null };
  try {
    var se = Application('System Events');
    var procs = se.applicationProcesses.whose({ frontmost: true })();
    if (!procs.length) return fail('no frontmost app');
    var proc = procs[0];

    // Chromium/Electron apps only expose web content once a client asks for it; they build the
    // tree asynchronously, so give them a moment the first time. Other apps lack the attribute.
    try {
      var manual = proc.attributes.byName('AXManualAccessibility');
      if (manual.value() !== true) { manual.value = true; delay(0.4); }
    } catch (e) { }

    var wins = proc.windows();
    if (!wins.length) return fail('frontmost app has no windows');
    var win = wins[0];
    var wp = win.position(), ws = win.size();
    if (!wp || !ws) return fail('window has no frame');
    state.win = { x: Math.round(wp[0]), y: Math.round(wp[1]), w: Math.round(ws[0]), h: Math.round(ws[1]) };

    walk(win, 1, false, state.win, state);

    var items = sortReadingOrder(dedupe(state.items));
    if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
    var out = { ok: true, ms: Date.now() - start, window: state.win, items: items };
    if (state.partial) out.partial = true;
    return JSON.stringify(out);
  } catch (e) {
    return fail(String(e && e.message ? e.message : e));
  }
}

function fail(msg) {
  return JSON.stringify({ ok: false, error: clean(msg, 300) });
}

function timeUp(state) {
  if (Date.now() - state.start > BUDGET_MS) { state.partial = true; return true; }
  return false;
}

// Reads one property for every child at once; falls back to per-child reads if the bulk read
// fails (it does when any single child lacks the attribute).
function bulk(kids, prop, n) {
  try {
    var v = kids[prop]();
    if (v && v.length === n) return v;
  } catch (e) { }
  var out = [];
  for (var i = 0; i < n; i++) {
    try { out.push(kids[i][prop]()); } catch (e2) { out.push(null); }
  }
  return out;
}

// clip: the visible region for this subtree (window, narrowed by enclosing scroll areas).
function walk(el, depth, inWeb, clip, state) {
  if (depth > MAX_DEPTH || state.items.length >= MAX_COLLECT || timeUp(state)) return;
  var kids, roles;
  try {
    kids = el.uiElements;
    roles = kids.role();
  } catch (e) { return; }
  var n = roles ? roles.length : 0;
  if (!n) return;

  var pos = bulk(kids, 'position', n);
  var size = bulk(kids, 'size', n);
  var names = null, descs = null, enabled = null, subroles = null;

  for (var i = 0; i < n; i++) {
    if (state.items.length >= MAX_COLLECT || timeUp(state)) return;
    var role = roles[i];
    if (SKIP_ROLES[role]) continue;
    var r = rectOf(pos[i], size[i]);
    // Skip anything (and its subtree) outside the visible region, e.g. scrolled-away rows.
    if (r && !intersects(r, clip)) continue;

    var type = ROLE_TYPES[role];
    // In web pages every table row is an AXRow; the links inside are the real targets.
    if (type === 'listitem' && inWeb) type = null;
    if (type) {
      if (!names) { // fetched lazily: many levels are plain groups
        names = bulk(kids, 'name', n);
        descs = bulk(kids, 'description', n);
        enabled = bulk(kids, 'enabled', n);
        subroles = bulk(kids, 'subrole', n);
      }
      if (subroles[i] === 'AXTabButton') type = 'tabitem';
      if (r && enabled[i] !== false) addItem(state, clip, r, names[i] || descs[i] || '', type);
      continue; // targets are leaves for our purposes
    }
    var child;
    try { child = kids[i]; } catch (e3) { continue; }
    var childClip = role === 'AXScrollArea' && r ? intersection(clip, r) : clip;
    if (childClip) walk(child, depth + 1, inWeb || role === 'AXWebArea', childClip, state);
  }
}

function rectOf(p, s) {
  if (!p || !s || p.length < 2 || s.length < 2) return null;
  var x = Number(p[0]), y = Number(p[1]), w = Number(s[0]), h = Number(s[1]);
  if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h) || w < 1 || h < 1) return null;
  return { x: x, y: y, w: w, h: h };
}

function intersects(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function intersection(a, b) {
  var x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  var x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// Clips the item to the visible region and stores it with integer coordinates.
function addItem(state, clip, r, name, type) {
  var c = intersection(clip, r);
  if (!c) return;
  var x1 = Math.round(c.x), y1 = Math.round(c.y);
  var x2 = Math.round(c.x + c.w), y2 = Math.round(c.y + c.h);
  if (x2 - x1 < 4 || y2 - y1 < 4) return;
  state.items.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, name: clean(name, MAX_NAME), type: type });
}

// Collapses whitespace and trims to max UTF-16 units without splitting a surrogate pair.
function clean(s, max) {
  if (s === null || s === undefined) return '';
  s = String(s).replace(/[\s\x00-\x1f\x7f]+/g, ' ').replace(/\u200b/g, '').replace(/^ +| +$/g, '');
  if (s.length > max) {
    var cut = max;
    var c = s.charCodeAt(cut - 1);
    if (c >= 0xd800 && c <= 0xdbff) cut--;
    s = s.substring(0, cut).replace(/ +$/, '');
  }
  return s;
}

// Two items whose rectangles nearly coincide are one click target; keep the first (outer).
function dedupe(items) {
  var kept = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i], dup = null;
    for (var j = 0; j < kept.length; j++) {
      if (nearlySame(kept[j], it)) { dup = kept[j]; break; }
    }
    if (!dup) kept.push(it);
    else if (!dup.name && it.name) dup.name = it.name;
  }
  return kept;
}

function nearlySame(a, b) {
  var ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  var iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (ix <= 0 || iy <= 0) return false;
  var inter = ix * iy;
  return inter / (a.w * a.h + b.w * b.h - inter) >= 0.85;
}

// Top-to-bottom, then left-to-right; tops within 8 points of a row's first item share the row.
function sortReadingOrder(items) {
  items.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
  var out = [], i = 0;
  while (i < items.length) {
    var top = items[i].y, j = i;
    while (j < items.length && items[j].y - top <= 8) j++;
    var row = items.slice(i, j);
    row.sort(function (a, b) { return a.x - b.x || a.y - b.y; });
    out = out.concat(row);
    i = j;
  }
  return out;
}
