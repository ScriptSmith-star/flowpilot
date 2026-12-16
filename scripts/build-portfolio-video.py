"""Render a silent, captioned portfolio reel. Requires Pillow + imageio-ffmpeg."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "media" / "portfolio-overview.mp4"
W, H, FPS = 1280, 720, 24
BG = (15, 20, 31)
PANEL = (25, 32, 46)
LINE = (49, 60, 78)
TEXT = (244, 247, 251)
MUTED = (155, 168, 187)
GREEN = (71, 205, 147)
PURPLE = (158, 139, 255)
BLUE = (91, 177, 255)
AMBER = (255, 188, 88)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def font(size: int, bold: bool = False, mono: bool = False):
    return ImageFont.truetype(MONO if mono else BOLD if bold else FONT, size)


def rr(draw, box, fill, radius=18, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def label(draw, xy, value, color=MUTED, size=16, bold=False, mono=False):
    draw.text(xy, value, font=font(size, bold, mono), fill=color)


def base(kicker: str, title: str, sub: str, accent=GREEN):
    im = Image.new("RGB", (W, H), BG)
    pix = im.load()
    for y in range(H):
        for x in range(W):
            glow = max(0, 1 - (((x - 1100) / 700) ** 2 + ((y - 10) / 520) ** 2) ** .5)
            pix[x, y] = tuple(int(BG[c] + accent[c] * glow * .12) for c in range(3))
    d = ImageDraw.Draw(im)
    for x in range(0, W, 44):
        d.line((x, 0, x, H), fill=(19, 25, 37), width=1)
    for y in range(0, H, 44):
        d.line((0, y, W, y), fill=(19, 25, 37), width=1)
    rr(d, (56, 48, 300, 88), (27, 35, 50), 20, LINE)
    d.ellipse((75, 61, 89, 75), fill=accent)
    label(d, (101, 59), kicker.upper(), TEXT, 13, True)
    label(d, (58, 137), title, TEXT, 45, True)
    label(d, (60, 202), sub, MUTED, 20)
    d.line((60, 650, 1220, 650), fill=LINE, width=1)
    label(d, (60, 669), "FLOWPILOT  /  MARKETLENS  /  NORTHSTAR", MUTED, 12, True)
    label(d, (1090, 669), "ENGINEERING PORTFOLIO", MUTED, 12, True)
    return im, d


def screen_card(d, box, title, subtitle=None):
    rr(d, box, PANEL, 22, LINE)
    x1, y1, x2, _ = box
    d.ellipse((x1 + 18, y1 + 17, x1 + 27, y1 + 26), fill=(255, 102, 117))
    d.ellipse((x1 + 34, y1 + 17, x1 + 43, y1 + 26), fill=AMBER)
    d.ellipse((x1 + 50, y1 + 17, x1 + 59, y1 + 26), fill=GREEN)
    label(d, (x1 + 20, y1 + 51), title, TEXT, 17, True)
    if subtitle:
        label(d, (x1 + 20, y1 + 78), subtitle, MUTED, 12)


def scene_title():
    im, d = base("A practical portfolio", "Three systems. Real work.", "Independent installs. Useful APIs. Failure paths included.", PURPLE)
    rr(d, (790, 118, 1192, 560), PANEL, 26, LINE)
    label(d, (824, 152), "BUILT TO BE RUN", GREEN, 13, True)
    for i, (name, desc, color) in enumerate([
        ("FlowPilot", "Recoverable workflows", PURPLE),
        ("MarketLens", "CSV → sales insight", GREEN),
        ("Northstar", "Know before users do", BLUE),
    ]):
        y = 215 + i * 102
        rr(d, (821, y, 1160, y + 77), (32, 41, 57), 17)
        d.ellipse((839, y + 20, 873, y + 54), fill=color)
        label(d, (890, y + 12), name, TEXT, 19, True)
        label(d, (890, y + 42), desc, MUTED, 13)
    label(d, (60, 340), "A portfolio is stronger when the demo", TEXT, 22)
    label(d, (60, 372), "runs on your machine—not only in a slide.", TEXT, 22)
    label(d, (60, 478), "3 PRODUCTS     ·     2 LANGUAGES     ·     0 PAID API KEYS", AMBER, 13, True)
    return im


def scene_flowpilot():
    im, d = base("01 / Orchestration", "FlowPilot", "Failures are visible. Recovery is built in.", PURPLE)
    screen_card(d, (600, 118, 1208, 560), "Lead intake · run_7f23", "Workflow v12  /  started 2.4s ago")
    steps = [
        ("01", "Validate lead", "SUCCESS · 12ms", GREEN),
        ("02", "Enrich company", "RETRY 2 / 3 · 500ms", AMBER),
        ("03", "Write to CRM", "WAITING", MUTED),
        ("04", "Notify sales", "WAITING", MUTED),
    ]
    for i, (num, name, status, color) in enumerate(steps):
        y = 226 + i * 72
        rr(d, (630, y, 1176, y + 56), (31, 39, 54), 13)
        label(d, (648, y + 16), num, color, 12, True, True)
        label(d, (696, y + 14), name, TEXT, 15, True)
        label(d, (952, y + 17), status, color, 11, True)
        if i < len(steps) - 1:
            d.line((663, y + 56, 663, y + 72), fill=LINE, width=2)
    label(d, (60, 315), "Retries · cancellation", TEXT, 23, True)
    label(d, (60, 351), "Resume from failure · persisted history", TEXT, 16, False)
    label(d, (60, 430), "The demo boundary is honest:", AMBER, 15, True)
    label(d, (60, 458), "notifications are simulated; HTTP is real.", MUTED, 15)
    return im


def scene_marketlens():
    im, d = base("02 / Data product", "MarketLens", "A plain CSV becomes a decision-ready picture.", GREEN)
    screen_card(d, (600, 118, 1208, 560), "Sales overview", "Filtered sample · 1–30 November")
    for i, (title, value) in enumerate([("Revenue", "€ 1,650"), ("Orders", "30"), ("Units", "87")]):
        x = 628 + i * 178
        rr(d, (x, 205, x + 158, 282), (33, 43, 57), 14)
        label(d, (x + 13, 219), title.upper(), MUTED, 10, True)
        label(d, (x + 13, 243), value, TEXT, 21, True)
    rr(d, (628, 306, 1168, 510), (29, 37, 51), 14)
    label(d, (648, 321), "DAILY REVENUE", MUTED, 11, True)
    heights = [54, 89, 72, 119, 94, 145, 109, 160, 128, 173, 141, 120, 182, 151, 194]
    for i, h in enumerate(heights):
        x = 657 + i * 32
        rr(d, (x, 488 - h * .7, x + 18, 488), GREEN if i == 13 else (45, 121, 96), 5)
    label(d, (60, 306), "Python 3.11 · no dependencies", TEXT, 21, True)
    label(d, (60, 344), "Input validation · date windows", MUTED, 16)
    label(d, (60, 375), "Revenue & product ranking · JSON API", MUTED, 16)
    label(d, (60, 457), "Your data stays local.", GREEN, 16, True)
    return im


def scene_northstar():
    im, d = base("03 / Reliability", "Northstar", "Bounded probes. Clear status. No hand-waving.", BLUE)
    screen_card(d, (600, 118, 1208, 560), "Configured endpoints", "2 local demo checks · history retained in memory")
    for i, (name, url, state, latency, color) in enumerate([
        ("Healthy demo service", "127.0.0.1:8052/demo/healthy", "UP", "8.4 ms", GREEN),
        ("Degraded demo service", "127.0.0.1:8052/demo/degraded", "DOWN", "5.1 ms", (255, 124, 116)),
    ]):
        y = 221 + i * 108
        rr(d, (630, y, 1178, y + 82), (33, 42, 57), 15)
        label(d, (650, y + 13), name, TEXT, 16, True)
        label(d, (650, y + 43), url, MUTED, 12, False, True)
        rr(d, (1050, y + 15, 1148, y + 43), (42, 59, 61) if state == "UP" else (65, 44, 50), 14)
        label(d, (1074, y + 20), state, color, 12, True)
        label(d, (1054, y + 51), latency, MUTED, 11)
    label(d, (60, 314), "Concurrency · per-target timeout", TEXT, 21, True)
    label(d, (60, 352), "Failure isolation · local status API", MUTED, 16)
    label(d, (60, 455), "No network access needed for the demo.", BLUE, 15, True)
    return im


def scene_delivery():
    im, d = base("Delivery / evidence", "A complete handoff.", "Scoped work. Repeatable setup. Visible trade-offs.", AMBER)
    rr(d, (722, 122, 1206, 556), PANEL, 24, LINE)
    label(d, (756, 157), "QUALITY GATES", GREEN, 13, True)
    for i, item in enumerate(["93 web + 10 Python tests", "Node + Python suites", "Types + lint verified", "Build gate configured", "Compose gate configured", "Documented limitations"]):
        y = 205 + i * 48
        d.ellipse((758, y + 2, 780, y + 24), fill=(31, 78, 65))
        label(d, (764, y + 2), "✓", GREEN, 14, True)
        label(d, (796, y), item, TEXT, 15)
    label(d, (60, 312), "3 runnable products", TEXT, 25, True)
    label(d, (60, 352), "One practical stack, two focused tools.", MUTED, 16)
    rr(d, (60, 445, 653, 512), (29, 37, 51), 13, LINE)
    label(d, (83, 468), "docker compose up --build", GREEN, 17, True, True)
    label(d, (60, 575), "Security: workspace login · tenant-scoped data · in-process worker", AMBER, 12, True)
    return im


SCENES = [scene_title, scene_flowpilot, scene_marketlens, scene_northstar, scene_delivery]


def frame_bytes(image: Image.Image) -> bytes:
    return image.convert("RGB").tobytes()


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    images = [scene() for scene in SCENES]
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT)]
    encoder = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    assert encoder.stdin is not None
    seconds_per_scene, transition = 4.4, .45
    for index, current in enumerate(images):
        count = int(seconds_per_scene * FPS)
        for frame in range(count):
            if index > 0 and frame < int(transition * FPS):
                alpha = frame / max(1, int(transition * FPS) - 1)
                rendered = Image.blend(images[index - 1], current, alpha)
            else:
                rendered = current
            draw = ImageDraw.Draw(rendered)
            start_x = 60
            bar_width = int((W - 120) * ((index + frame / count) / len(images)))
            draw.rounded_rectangle((start_x, 642, start_x + W - 120, 646), radius=2, fill=(33, 41, 55))
            draw.rounded_rectangle((start_x, 642, start_x + bar_width, 646), radius=2, fill=GREEN if index != 0 else PURPLE)
            encoder.stdin.write(frame_bytes(rendered))
    encoder.stdin.close()
    stderr = encoder.stderr.read() if encoder.stderr else b""
    result = encoder.wait()
    if result:
        raise RuntimeError(stderr.decode("utf-8", errors="replace")[-4000:])
    print(f"Created {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
