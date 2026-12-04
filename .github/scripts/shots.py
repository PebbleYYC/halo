"""Drives the release APK on an emulator with demo data and saves README screenshots to shots/."""
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET

PKG = "app.halo.health"
OUT = "shots"
os.makedirs(f"{OUT}/debug", exist_ok=True)
step = 0


def sh(*a, check=False):
    r = subprocess.run(["adb", "shell", *a], capture_output=True, text=True)
    if check and r.returncode:
        print(r.stderr)
    return r.stdout


def snap(path):
    with open(path, "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)


def debug(name):
    global step
    step += 1
    snap(f"{OUT}/debug/{step:02d}-{name}.png")


def nodes():
    sh("uiautomator", "dump", "/sdcard/ui.xml")
    xml = subprocess.run(["adb", "exec-out", "cat", "/sdcard/ui.xml"], capture_output=True, text=True).stdout
    try:
        root = ET.fromstring(xml[xml.index("<?xml"):] if "<?xml" in xml else xml)
    except Exception:
        return []
    out = []
    for n in root.iter("node"):
        b = re.findall(r"\d+", n.get("bounds", ""))
        if len(b) == 4:
            x1, y1, x2, y2 = map(int, b)
            out.append((n.get("text", ""), n.get("content-desc", ""), n.get("class", ""), (x1 + x2) // 2, (y1 + y2) // 2, n.get("hint", "")))
    return out


def find(pattern):
    rx = re.compile(pattern, re.I)
    for t, d, c, x, y, h in nodes():
        if rx.fullmatch(t.strip()) or rx.fullmatch(d.strip()) or rx.fullmatch(h.strip()):
            return x, y
    return None


def wait_tap(pattern, timeout=90):
    end = time.time() + timeout
    while time.time() < end:
        p = find(pattern)
        if p:
            sh("input", "tap", str(p[0]), str(p[1]))
            time.sleep(1.5)
            return True
        time.sleep(2)
    debug("missing-" + re.sub(r"\W+", "_", pattern)[:30])
    print("not found:", pattern)
    return False


def open_link(url):
    sh("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", url, PKG)
    time.sleep(9)


def main():
    sh("pm", "grant", PKG, "android.permission.POST_NOTIFICATIONS")
    sh("cmd", "uimode", "night", "no")
    sh("monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(25)
    debug("launch")
    # About you: birth date, then Continue.
    if wait_tap("YYYY-MM-DD|Birth date", 120):
        time.sleep(1.5)
        for ch in "19910615":
            sh("input", "keyevent", f"KEYCODE_{ch}")
            time.sleep(0.4)
        time.sleep(1)
        debug("typed")
        sh("input", "keyevent", "111")
        time.sleep(1)
    sh("input", "swipe", "540", "1800", "540", "500", "400")
    time.sleep(1.5)
    debug("profile")
    wait_tap("Continue")
    debug("source")
    wait_tap("Try with demo data")
    # Demo generation and the first scoring run.
    time.sleep(60)
    for _ in range(5):
        for label in ("Not now", "Later", "OK", "Got it", "Close", "Skip"):
            p = find(label)
            if p:
                sh("input", "tap", str(p[0]), str(p[1]))
                time.sleep(1)
    debug("home")
    # Fixed status bar.
    sh("settings", "put", "global", "sysui_demo_allowed", "1")
    for extra in (["-e", "command", "enter"], ["-e", "command", "clock", "-e", "hhmm", "0941"],
                  ["-e", "command", "battery", "-e", "level", "100", "-e", "plugged", "false"],
                  ["-e", "command", "network", "-e", "wifi", "show", "-e", "level", "4", "-e", "mobile", "show", "-e", "level", "4"],
                  ["-e", "command", "notifications", "-e", "visible", "false"]):
        sh("am", "broadcast", "-a", "com.android.systemui.demo", *extra)
    shots = [
        ("light", "today", "pulse:///"),
        ("light", "sleep", "pulse:///tab-sleep"),
        ("light", "activity", "pulse:///tab-activity"),
        ("dark", "health", "pulse:///health/healthspan"),
        ("dark", "recovery", "pulse:///recovery"),
        ("dark", "monitor", "pulse:///health/monitor"),
        ("dark", "today", "pulse:///"),
    ]
    mode = None
    for theme, name, url in shots:
        if theme != mode:
            sh("cmd", "uimode", "night", "yes" if theme == "dark" else "no")
            mode = theme
            time.sleep(4)
        open_link(url)
        os.makedirs(f"{OUT}/{theme}", exist_ok=True)
        snap(f"{OUT}/{theme}/{name}.png")
        print("saved", theme, name)


if __name__ == "__main__":
    main()
