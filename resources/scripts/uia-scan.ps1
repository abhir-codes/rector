# Rector "show numbers" scanner for Windows.
#
# Long-running helper. Run as:
#   powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File uia-scan.ps1
#
# Protocol (one line per message, UTF-8, "\n" line endings):
#   stdout on start-up   : {"ready":true}
#   stdin  "scan"        : scan the current foreground window
#   stdin  "scan <hwnd>" : scan a specific top-level window (decimal handle)
#   stdout (one line)    : {"ok":true,"ms":123,"window":{"x":..,"y":..,"w":..,"h":..,"hwnd":..},
#                           "items":[{"x":..,"y":..,"w":..,"h":..,"name":"..","type":"button"},...]}
#                          or {"ok":false,"error":"..."}
#   stdin  "quit" or EOF : exit
# All coordinates are integer PHYSICAL screen pixels (the process is per-monitor DPI aware).
# Items are clipped to the window, de-duplicated and sorted top-to-bottom, left-to-right
# (max 300). "ms" is the scan time inside the script. "type" is one of: button, checkbox,
# combobox, edit, hyperlink, listitem, menuitem, radiobutton, tabitem, treeitem, dataitem,
# splitbutton. A scan never takes longer than ~4 s; past that it answers with an error.
# Set RECTOR_UIA_DEBUG=1 to add "fw" (UIA framework id) and "focusable" to each item.
#
# Uses the native COM UI Automation API (UIAutomationCore.dll) through a few hand-declared
# interfaces instead of the older managed System.Windows.Automation client; this also lets us
# set UIA's own connection/transaction timeouts. Chromium windows (Chrome, Edge, Electron) are
# re-scanned for up to 1.5 s on first contact, because Chromium only builds the web page's
# accessibility tree after a UIA client shows up.
# This file must stay ASCII-only (PowerShell 5.1 reads BOM-less scripts as ANSI).

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$utf8 = New-Object System.Text.UTF8Encoding($false)
$stdout = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$stdout.AutoFlush = $false
$stdout.NewLine = "`n"
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)

function Send-Line([string]$line) {
    $stdout.WriteLine($line)
    $stdout.Flush()
}

$source = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace RectorUia
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    public static class Native
    {
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT rect, int size);
    }

    // ---- Minimal hand-written COM interop for UIAutomationCore. Slot order must match the
    // ---- type library exactly; the R## methods are placeholders for slots we never call.

    [ComImport, Guid("e22ad333-b25f-460c-83d0-0581107395c9")]
    class CUIAutomation8 { }

    [ComImport, Guid("352ffba8-0973-437c-a61f-f64cafd81df9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IUIAutomationCondition { }

    [ComImport, Guid("34723aff-0c9d-49d0-9896-7ab52df8cd8a"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IUIAutomation2
    {
        void R01(); void R02(); void R03();
        IUIAutomationElement ElementFromHandle(IntPtr hwnd);                                       // 4
        void R05(); void R06(); void R07();
        IUIAutomationElement ElementFromHandleBuildCache(IntPtr hwnd, IUIAutomationCacheRequest cr); // 8
        void R09(); void R10(); void R11(); void R12(); void R13(); void R14(); void R15(); void R16(); void R17();
        IUIAutomationCacheRequest CreateCacheRequest();                                            // 18
        IUIAutomationCondition CreateTrueCondition();                                              // 19
        void R20();
        IUIAutomationCondition CreatePropertyCondition(int propertyId, [MarshalAs(UnmanagedType.Struct)] object value); // 21
        void R22();
        IUIAutomationCondition CreateAndCondition(IUIAutomationCondition c1, IUIAutomationCondition c2); // 23
        void R24(); void R25();
        IUIAutomationCondition CreateOrCondition(IUIAutomationCondition c1, IUIAutomationCondition c2);  // 26
        void R27(); void R28(); void R29(); void R30();
        void R31(); void R32(); void R33(); void R34(); void R35(); void R36(); void R37(); void R38(); void R39(); void R40();
        void R41(); void R42(); void R43(); void R44(); void R45(); void R46(); void R47(); void R48(); void R49(); void R50();
        void R51(); void R52(); void R53(); void R54(); void R55();
        int get_AutoSetFocus();                                                                    // 56
        void put_AutoSetFocus(int value);                                                          // 57
        uint get_ConnectionTimeout();                                                              // 58
        void put_ConnectionTimeout(uint ms);                                                       // 59
        uint get_TransactionTimeout();                                                             // 60
        void put_TransactionTimeout(uint ms);                                                      // 61
    }

    [ComImport, Guid("b32a92b5-bc25-4078-9c08-d7ee95c48e03"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IUIAutomationCacheRequest
    {
        void AddProperty(int propertyId);                       // 1
        void AddPattern(int patternId);                         // 2
        IUIAutomationCacheRequest Clone();                      // 3
        int get_TreeScope();                                    // 4
        void put_TreeScope(int scope);                          // 5
        IUIAutomationCondition get_TreeFilter();                // 6
        void put_TreeFilter(IUIAutomationCondition filter);     // 7
        int get_AutomationElementMode();                        // 8
        void put_AutomationElementMode(int mode);               // 9
    }

    [ComImport, Guid("14314595-b4bc-4055-95f2-58f2e42c9855"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IUIAutomationElementArray
    {
        int get_Length();
        IUIAutomationElement GetElement(int index);
    }

    [ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IUIAutomationElement
    {
        void R01(); void R02(); void R03(); void R04(); void R05();
        IUIAutomationElementArray FindAllBuildCache(int scope, IUIAutomationCondition condition, IUIAutomationCacheRequest cr); // 6
        void R07(); void R08(); void R09(); void R10();
        void R11(); void R12(); void R13(); void R14(); void R15(); void R16(); void R17(); void R18(); void R19(); void R20();
        void R21(); void R22(); void R23(); void R24(); void R25(); void R26(); void R27(); void R28(); void R29(); void R30();
        void R31(); void R32(); void R33(); void R34(); void R35(); void R36(); void R37(); void R38(); void R39(); void R40();
        void R41(); void R42(); void R43(); void R44(); void R45(); void R46(); void R47(); void R48(); void R49(); void R50();
        int get_CachedControlType();                                        // 51
        void R52();
        [return: MarshalAs(UnmanagedType.BStr)] string get_CachedName();    // 53
        void R54(); void R55(); void R56();
        int get_CachedIsKeyboardFocusable();                                // 57
        int get_CachedIsEnabled();                                          // 58
        void R59(); void R60(); void R61(); void R62(); void R63(); void R64(); void R65(); void R66(); void R67();
        int get_CachedIsOffscreen();                                        // 68
        void R69();
        [return: MarshalAs(UnmanagedType.BStr)] string get_CachedFrameworkId(); // 70
        void R71(); void R72();
        RECT get_CachedBoundingRectangle();                                 // 73
    }

    public static class Scanner
    {
        static readonly IntPtr PerMonitorV2 = new IntPtr(-4);
        const int MaxItems = 300;
        const int MaxName = 60;

        // Chromium (Chrome, Edge, Electron apps) only builds its web-content accessibility tree
        // after the first UIA request; keep re-scanning for up to this long until a Document shows.
        const int ChromiumWarmupMs = 1500;

        const int TreeScope_Element = 1, TreeScope_Descendants = 4;
        const int UIA_BoundingRectanglePropertyId = 30001, UIA_ControlTypePropertyId = 30003,
                  UIA_NamePropertyId = 30005, UIA_IsKeyboardFocusablePropertyId = 30009,
                  UIA_IsEnabledPropertyId = 30010, UIA_IsOffscreenPropertyId = 30022,
                  UIA_FrameworkIdPropertyId = 30024;
        const int DocumentType = 50030;

        static readonly Dictionary<int, string> Types = new Dictionary<int, string>
        {
            { 50000, "button" }, { 50002, "checkbox" }, { 50003, "combobox" }, { 50004, "edit" },
            { 50005, "hyperlink" }, { 50007, "listitem" }, { 50011, "menuitem" }, { 50013, "radiobutton" },
            { 50019, "tabitem" }, { 50024, "treeitem" }, { 50029, "dataitem" }, { 50031, "splitbutton" }
        };

        public static string InitDpi()
        {
            try { if (Native.SetProcessDpiAwarenessContext(PerMonitorV2)) return "per-monitor-v2"; }
            catch (EntryPointNotFoundException) { }
            try { if (Native.SetProcessDPIAware()) return "system-aware"; }
            catch (EntryPointNotFoundException) { }
            return "unchanged";
        }

        static readonly object InitLock = new object();
        static IUIAutomation2 _uia;
        static IUIAutomationCondition _condition;
        static IUIAutomationCacheRequest _cache;

        // Must run on an MTA thread so the (free-threaded) UIA objects live in the MTA and can
        // be used from any later worker thread without marshalling through the STA.
        static void EnsureInit()
        {
            lock (InitLock)
            {
                if (_uia != null) return;
                IUIAutomation2 uia = (IUIAutomation2)new CUIAutomation8();
                try { uia.put_ConnectionTimeout(1500); uia.put_TransactionTimeout(3000); } catch (Exception) { }

                // Documents are fetched only as a signal that Chromium web content is present.
                IUIAutomationCondition types = uia.CreatePropertyCondition(UIA_ControlTypePropertyId, DocumentType);
                foreach (int id in Types.Keys)
                    types = uia.CreateOrCondition(types, uia.CreatePropertyCondition(UIA_ControlTypePropertyId, id));
                IUIAutomationCondition cond = uia.CreateAndCondition(
                    types,
                    uia.CreateAndCondition(
                        uia.CreatePropertyCondition(UIA_IsOffscreenPropertyId, false),
                        uia.CreatePropertyCondition(UIA_IsEnabledPropertyId, true)));

                IUIAutomationCacheRequest cr = uia.CreateCacheRequest();
                cr.AddProperty(UIA_BoundingRectanglePropertyId);
                cr.AddProperty(UIA_ControlTypePropertyId);
                cr.AddProperty(UIA_NamePropertyId);
                cr.AddProperty(UIA_IsKeyboardFocusablePropertyId);
                cr.AddProperty(UIA_IsOffscreenPropertyId);
                cr.AddProperty(UIA_IsEnabledPropertyId);
                cr.AddProperty(UIA_FrameworkIdPropertyId);
                cr.put_TreeScope(TreeScope_Element);
                cr.put_AutomationElementMode(0); // AutomationElementMode_None: cached values only

                _condition = cond;
                _cache = cr;
                _uia = uia;
            }
        }

        class Item
        {
            public int X, Y, W, H;
            public string Name, Type, Fw;
            public bool Focusable;
            public int Right { get { return X + W; } }
            public int Bottom { get { return Y + H; } }
        }

        // Runs the scan on a fresh MTA thread so a hung target app can never block the caller
        // for longer than timeoutMs.
        public static string Scan(long hwndArg, int timeoutMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            string result = null;
            string error = null;
            Thread t = new Thread(delegate ()
            {
                try
                {
                    try { Native.SetThreadDpiAwarenessContext(PerMonitorV2); } catch (EntryPointNotFoundException) { }
                    result = DoScan(new IntPtr(hwndArg), sw);
                }
                catch (Exception e) { error = e.GetType().Name + ": " + e.Message; }
            });
            t.IsBackground = true;
            t.SetApartmentState(ApartmentState.MTA);
            t.Start();
            if (!t.Join(timeoutMs))
                return Error("scan timed out after " + timeoutMs + " ms");
            if (error != null) return Error(error);
            return result ?? Error("scan produced no result");
        }

        public static string Error(string message)
        {
            StringBuilder sb = new StringBuilder(64);
            sb.Append("{\"ok\":false,\"error\":");
            AppendString(sb, message ?? "unknown error", 300);
            sb.Append('}');
            return sb.ToString();
        }

        static RECT WindowRect(IntPtr hwnd)
        {
            RECT r;
            // DWMWA_EXTENDED_FRAME_BOUNDS = 9: the visible frame, without the invisible resize borders.
            if (Native.DwmGetWindowAttribute(hwnd, 9, out r, Marshal.SizeOf(typeof(RECT))) == 0
                && r.Right > r.Left && r.Bottom > r.Top)
                return r;
            if (!Native.GetWindowRect(hwnd, out r)) throw new InvalidOperationException("GetWindowRect failed");
            return r;
        }

        static void Release(object o)
        {
            if (o != null && Marshal.IsComObject(o)) { try { Marshal.ReleaseComObject(o); } catch (Exception) { } }
        }

        static string DoScan(IntPtr hwnd, Stopwatch sw)
        {
            EnsureInit();
            if (hwnd == IntPtr.Zero) hwnd = Native.GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return Error("no foreground window");
            IntPtr top = Native.GetAncestor(hwnd, 2 /* GA_ROOT */);
            if (top != IntPtr.Zero) hwnd = top;
            if (!Native.IsWindow(hwnd)) return Error("window no longer exists");
            if (Native.IsIconic(hwnd)) return Error("window is minimized");

            RECT wr = WindowRect(hwnd);
            StringBuilder cls = new StringBuilder(64);
            Native.GetClassName(hwnd, cls, cls.Capacity);
            bool chromium = cls.ToString().StartsWith("Chrome_WidgetWin", StringComparison.Ordinal);

            int docs;
            List<Item> items = Collect(hwnd, wr, out docs);
            // Chromium (Chrome, Edge, Electron apps) switches on web accessibility when it first
            // sees a UIA client and fills the page tree in asynchronously (~0.3 s). Until then only
            // the browser toolbar is visible, so re-scan briefly while no web Document is present.
            while (chromium && docs == 0 && sw.ElapsedMilliseconds < ChromiumWarmupMs)
            {
                Thread.Sleep(150);
                items = Collect(hwnd, wr, out docs);
            }

            items = items.FindAll(Keep);
            items = DropRowCells(items);
            items = Dedupe(items);
            items = OnlyVisible(hwnd, items);
            items = SortReadingOrder(items);
            if (items.Count > MaxItems) items.RemoveRange(MaxItems, items.Count - MaxItems);
            return ToJson(items, wr, hwnd, sw.ElapsedMilliseconds);
        }

        static List<Item> Collect(IntPtr hwnd, RECT wr, out int docs)
        {
            docs = 0;
            List<Item> items = new List<Item>();
            IUIAutomationElement root = _uia.ElementFromHandle(hwnd);
            IUIAutomationElementArray found = null;
            try
            {
                found = root.FindAllBuildCache(TreeScope_Descendants, _condition, _cache);
                int n = found == null ? 0 : found.get_Length();
                for (int i = 0; i < n; i++)
                {
                    IUIAutomationElement el = null;
                    try
                    {
                        el = found.GetElement(i);
                        int ct = el.get_CachedControlType();
                        if (ct == DocumentType) { docs++; continue; }
                        Item it = Read(el, ct, wr);
                        if (it != null) items.Add(it);
                    }
                    catch (COMException) { }
                    catch (InvalidCastException) { }
                    finally { Release(el); }
                }
            }
            finally
            {
                Release(found);
                Release(root);
            }
            return items;
        }

        static bool IsWeb(string frameworkId)
        {
            return frameworkId == "Chrome" || frameworkId == "Gecko";
        }

        static bool Keep(Item it)
        {
            // Real text boxes are keyboard-focusable; read-only "edit" cells (e.g. the Name/Date/Size
            // columns of each File Explorer row) are not, and the row itself is the click target.
            if (it.Type == "edit" && !it.Focusable) return false;
            // Web pages expose every <li>, <tr> and <td> as list/data items. Only focusable ones
            // (ARIA options, grid cells, tree items) are click targets; the links inside the rest
            // are reported on their own.
            if (IsWeb(it.Fw) && !it.Focusable
                && (it.Type == "listitem" || it.Type == "dataitem" || it.Type == "treeitem")) return false;
            return true;
        }

        // Desktop list/grid rows (File Explorer details view, DataGrids) expose each column as an
        // "edit" cell inside the row. The row is the click target, so drop edits that sit inside one.
        static List<Item> DropRowCells(List<Item> items)
        {
            List<Item> rows = items.FindAll(delegate (Item r)
            {
                return !IsWeb(r.Fw) && (r.Type == "listitem" || r.Type == "dataitem");
            });
            if (rows.Count == 0) return items;
            return items.FindAll(delegate (Item it)
            {
                if (it.Type != "edit") return true;
                // Cells can overhang the row by a few pixels, so test the cell's centre.
                int cx = it.X + it.W / 2, cy = it.Y + it.H / 2;
                foreach (Item r in rows)
                {
                    if (cx >= r.X && cx < r.Right && cy >= r.Y && cy < r.Bottom) return false;
                }
                return true;
            });
        }

        static Item Read(IUIAutomationElement el, int controlType, RECT wr)
        {
            if (el.get_CachedIsEnabled() == 0 || el.get_CachedIsOffscreen() != 0) return null;
            RECT r = el.get_CachedBoundingRectangle();
            if (r.Right - r.Left < 1 || r.Bottom - r.Top < 1) return null;

            // Clip to the window; drop anything (almost) entirely outside it.
            int x1 = Math.Max(r.Left, wr.Left), y1 = Math.Max(r.Top, wr.Top);
            int x2 = Math.Min(r.Right, wr.Right), y2 = Math.Min(r.Bottom, wr.Bottom);
            if (x2 - x1 < 4 || y2 - y1 < 4) return null;

            string type;
            if (!Types.TryGetValue(controlType, out type)) return null;

            Item it = new Item();
            it.X = x1; it.Y = y1; it.W = x2 - x1; it.H = y2 - y1;
            it.Type = type;
            it.Name = CleanName(el.get_CachedName());
            it.Fw = el.get_CachedFrameworkId() ?? "";
            it.Focusable = el.get_CachedIsKeyboardFocusable() != 0;
            return it;
        }

        static string ToJson(List<Item> items, RECT wr, IntPtr hwnd, long ms)
        {
            bool debug = Environment.GetEnvironmentVariable("RECTOR_UIA_DEBUG") == "1";
            StringBuilder sb = new StringBuilder(128 + items.Count * 96);
            sb.Append("{\"ok\":true,\"ms\":").Append(ms);
            sb.Append(",\"window\":{\"x\":").Append(wr.Left)
              .Append(",\"y\":").Append(wr.Top)
              .Append(",\"w\":").Append(wr.Right - wr.Left)
              .Append(",\"h\":").Append(wr.Bottom - wr.Top)
              .Append(",\"hwnd\":").Append(hwnd.ToInt64())
              .Append("},\"items\":[");
            for (int i = 0; i < items.Count; i++)
            {
                Item it = items[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"x\":").Append(it.X)
                  .Append(",\"y\":").Append(it.Y)
                  .Append(",\"w\":").Append(it.W)
                  .Append(",\"h\":").Append(it.H)
                  .Append(",\"name\":");
                AppendString(sb, it.Name, MaxName);
                sb.Append(",\"type\":");
                AppendString(sb, it.Type, 40);
                if (debug) { sb.Append(",\"fw\":"); AppendString(sb, it.Fw, 40); sb.Append(",\"focusable\":").Append(it.Focusable ? "true" : "false"); }
                sb.Append('}');
            }
            sb.Append("]}");
            return sb.ToString();
        }

        // Two items whose rectangles nearly coincide are one click target; keep the first
        // (outermost, since FindAll returns parents before children), borrowing a name if needed.
        static List<Item> Dedupe(List<Item> items)
        {
            List<Item> kept = new List<Item>(items.Count);
            foreach (Item it in items)
            {
                Item dup = null;
                foreach (Item k in kept)
                {
                    if (NearlySame(k, it)) { dup = k; break; }
                }
                if (dup == null) kept.Add(it);
                else if (dup.Name.Length == 0 && it.Name.Length > 0) dup.Name = it.Name;
            }
            return kept;
        }

        static bool NearlySame(Item a, Item b)
        {
            int ix1 = Math.Max(a.X, b.X), iy1 = Math.Max(a.Y, b.Y);
            int ix2 = Math.Min(a.Right, b.Right), iy2 = Math.Min(a.Bottom, b.Bottom);
            if (ix2 <= ix1 || iy2 <= iy1) return false;
            double inter = (double)(ix2 - ix1) * (iy2 - iy1);
            double union = (double)a.W * a.H + (double)b.W * b.H - inter;
            return inter / union >= 0.85;
        }

        // Top-to-bottom, then left-to-right. Items whose tops are within a few pixels of the
        // first item of a row are treated as the same row.
        // Keep only what can be seen: the window under the item's centre must be this one. Without
        // this, things covered by another window (e.g. desktop icons behind an app) get numbers.
        static List<Item> OnlyVisible(IntPtr hwnd, List<Item> items)
        {
            List<Item> seen = items.FindAll(delegate (Item it)
            {
                POINT c; c.X = it.X + it.W / 2; c.Y = it.Y + it.H / 2;
                IntPtr at = Native.WindowFromPoint(c);
                if (at == IntPtr.Zero) return false;
                return Native.GetAncestor(at, 2 /* GA_ROOT */) == hwnd || Native.GetAncestor(at, 3 /* GA_ROOTOWNER */) == hwnd;
            });
            // If nothing passes (an unusual window setup), numbering everything beats numbering nothing.
            return seen.Count > 0 ? seen : items;
        }

        static List<Item> SortReadingOrder(List<Item> items)
        {
            items.Sort(delegate (Item a, Item b)
            {
                int c = a.Y.CompareTo(b.Y);
                return c != 0 ? c : a.X.CompareTo(b.X);
            });
            List<Item> result = new List<Item>(items.Count);
            int i = 0;
            while (i < items.Count)
            {
                int rowTop = items[i].Y;
                int j = i;
                while (j < items.Count && items[j].Y - rowTop <= 8) j++;
                List<Item> row = items.GetRange(i, j - i);
                row.Sort(delegate (Item a, Item b)
                {
                    int c = a.X.CompareTo(b.X);
                    return c != 0 ? c : a.Y.CompareTo(b.Y);
                });
                result.AddRange(row);
                i = j;
            }
            return result;
        }

        static string CleanName(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder sb = new StringBuilder(Math.Min(s.Length, 128));
            bool space = false;
            foreach (char ch in s)
            {
                if (char.IsWhiteSpace(ch) || char.IsControl(ch) || ch == (char)0x200b)
                {
                    space = sb.Length > 0;
                    continue;
                }
                if (space) { sb.Append(' '); space = false; }
                sb.Append(ch);
                if (sb.Length >= MaxName + 2) break;
            }
            return sb.ToString();
        }

        // Appends a JSON string literal, truncated to maxLen UTF-16 units without splitting a
        // surrogate pair. Lone surrogates are replaced so the output is always valid UTF-8.
        static void AppendString(StringBuilder sb, string s, int maxLen)
        {
            if (s == null) s = "";
            if (s.Length > maxLen)
            {
                int cut = maxLen;
                if (char.IsHighSurrogate(s[cut - 1])) cut--;
                s = s.Substring(0, cut).TrimEnd();
            }
            sb.Append('"');
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20 || c == 0x7f || c == 0x2028 || c == 0x2029)
                        {
                            sb.Append("\\u").Append(((int)c).ToString("x4"));
                        }
                        else if (char.IsHighSurrogate(c))
                        {
                            if (i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) { sb.Append(c).Append(s[i + 1]); i++; }
                            else sb.Append((char)0xfffd);
                        }
                        else if (char.IsLowSurrogate(c)) sb.Append((char)0xfffd);
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }
    }
}
'@

try {
    Add-Type -TypeDefinition $source -Language CSharp | Out-Null
    [void][RectorUia.Scanner]::InitDpi()
}
catch {
    Send-Line ('{"ready":false,"error":"' + ($_.Exception.Message -replace '[\\"]', ' ' -replace '[\x00-\x1f]', ' ') + '"}')
    exit 1
}

Send-Line '{"ready":true}'

while ($true) {
    $line = $stdin.ReadLine()
    if ($null -eq $line) { break }
    $cmd = $line.Trim()
    if ($cmd.Length -eq 0) { continue }
    if ($cmd -eq 'quit' -or $cmd -eq 'exit') { break }

    if ($cmd -eq 'scan' -or $cmd.StartsWith('scan ')) {
        $hwnd = [long]0
        $arg = $cmd.Substring(4).Trim()
        if ($arg.Length -gt 0 -and -not [long]::TryParse($arg, [ref]$hwnd)) {
            Send-Line ([RectorUia.Scanner]::Error('bad window handle'))
            continue
        }
        try {
            Send-Line ([RectorUia.Scanner]::Scan($hwnd, 4000))
        }
        catch {
            Send-Line ([RectorUia.Scanner]::Error($_.Exception.Message))
        }
        continue
    }

    Send-Line ([RectorUia.Scanner]::Error('unknown command'))
}

$stdout.Flush()
exit 0
