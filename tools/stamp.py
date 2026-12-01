"""Stamps a new build number into the pages and docs/version.txt, so phones, tablets and
browsers load the newest version right away. Run before each commit that changes docs/."""
import re, time, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "docs"
build = time.strftime("%Y%m%d%H%M%S")
for name in ["index.html", "edit.html", "strip.html"]:
    p = root / name
    s = p.read_text()
    s = re.sub(r'window\.DOOR_SIGN_BUILD = "[^"]*"', f'window.DOOR_SIGN_BUILD = "{build}"', s)
    s = re.sub(r'\?v=(BUILD_ID|\d{14})"', f'?v={build}"', s)
    p.write_text(s)
(root / "version.txt").write_text(build + "\n")
print(build)
