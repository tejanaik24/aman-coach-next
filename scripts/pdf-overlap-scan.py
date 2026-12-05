"""Scan rendered PDFs for squashed / overlapping text (react-pdf squash bug). Usage: python pdf-overlap-scan.py <pdf...>
Flags: two text lines on a page whose boxes overlap (one drawn over another), text running into the footer, and blank pages.
Exit 1 if any PDF has a problem."""
import sys, glob, pymupdf

def scan(f):
    bad = []
    doc = pymupdf.open(f)
    for pno, page in enumerate(doc, 1):
        H = page.rect.height
        lines = []
        # 5 Dec: measure VISIBLE letters only. Centered text (e.g. "(Once in 15 Days)") carries invisible space glyphs
        # that stretch the line box into the next column and flagged a clash that is not on the page.
        for b in page.get_text("rawdict")["blocks"]:
            for l in b.get("lines", []):
                chars = [c for sp in l["spans"] for c in sp["chars"]]
                t = "".join(c["c"] for c in chars).strip()
                vis = [pymupdf.Rect(c["bbox"]) for c in chars if c["c"].strip()]
                if t and vis:
                    box = vis[0]
                    for r in vis[1:]: box |= r
                    lines.append((box, t))
        for i in range(len(lines)):
            a, ta = lines[i]
            for j in range(i + 1, len(lines)):
                b, tb = lines[j]
                x = min(a.x1, b.x1) - max(a.x0, b.x0)
                y = min(a.y1, b.y1) - max(a.y0, b.y0)
                if x > 3 and y > 0.35 * min(a.height, b.height):
                    bad.append(f"p{pno} overlap: '{ta[:40]}' / '{tb[:40]}'")
        # footer text ("www.AmanKhuranaFitness.com  5 / 6"); its rule line sits ~10pt above it
        foot = [r for r, t in lines if "AmanKhuranaFitness" in t]
        # blank page (only the footer on it): react-pdf break bug, Aman 7 Nov page switches
        if not [t for r, t in lines if "AmanKhuranaFitness" not in t and not (foot and abs(r.y0 - foot[0].y0) < 2)] and not page.get_images():
            bad.append(f"p{pno} blank page")
        footer_y = (foot[0].y0 if foot else H - 30) - 8
        for r, t in lines:
            if r.y1 > footer_y and "AmanKhuranaFitness" not in t and not (foot and abs(r.y0 - foot[0].y0) < 2):
                bad.append(f"p{pno} into footer: '{t[:40]}'")
    return bad

fails = 0
for f in [g for a in sys.argv[1:] for g in glob.glob(a)]:
    b = scan(f)
    if b:
        fails += 1
        print("FAIL", f, *b[:4], sep="\n  ")
print(f"{fails} file(s) with problems")
sys.exit(1 if fails else 0)
