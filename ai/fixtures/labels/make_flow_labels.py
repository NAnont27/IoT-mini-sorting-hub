"""Generate fictional shipping labels that match ai/fixtures/registry_demo.csv for full-flow tests.

    .venv\\Scripts\\python.exe ai\\fixtures\\labels\\make_flow_labels.py

Writes ai/fixtures/labels/flow_test/: one PNG per label, labels_A4.pdf (2 per page, print at 100%)
and expected.csv (expected bin per label from the registry rules; a_max_floor = 3).
All names, phones and tracking numbers are fictional test data.
"""
import csv
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE / "flow_test"
REGISTRY = HERE.parent / "registry_demo.csv"
FONT = r"C:\Windows\Fonts\tahoma.ttf"
BOLD = r"C:\Windows\Fonts\tahomabd.ttf"
A_MAX_FLOOR = 3

# (name, room or None, case note). Expected bin is computed from the registry below.
CASES = [
    ("ธนา ใจดี", "202", "ชื่อ+ห้องตรง ชั้น 2"),
    ("สมชาย พึ่งบุญ", "101", "ชื่อ+ห้องตรง ชั้น 1 (ห้องมี 2 คน)"),
    ("ม่อน บิดทำงาน", "313", "ชื่อ+ห้องตรง ชั้น 3"),
    ("ณนนท์ เงาเบญจกุล", "315", "ชื่อ+ห้องตรง ชั้น 3"),
    ("สุรเชษฐ์ ทองคำ", "401", "ชื่อ+ห้องตรง ชั้น 4"),
    ("มาลี สายใจ", "502", "ชื่อ+ห้องตรง ชั้น 5"),
    ("วิชัย ประเสริฐ", "610", "ชื่อ+ห้องตรง ชั้น 6"),
    ("กิตติ ทดสอบ", None, "ชื่อซ้ำ 2 คน (302/602) ไม่มีห้อง"),
    ("ปกรณ์ มีชัย", "999", "ห้องไม่มีในทะเบียน"),
    ("ธนา ใจดี", "502", "ชื่อกับห้องขัดกัน"),
]


def load_registry():
    with REGISTRY.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def expected(reg, name, room):
    people = [r for r in reg if r["full_name"] == name]
    rooms = {r["room"]: int(r["floor"]) for r in reg}
    if room is not None and room not in rooms:
        return "HOLD", "ไม่พบห้องในทะเบียน"
    if room is None:
        floors = {int(p["floor"]) for p in people}
        if len(people) != 1:
            return "HOLD", "ชื่อซ้ำหรือไม่พบชื่อ"
        floor = floors.pop()
    else:
        floor = rooms[room]
        if people and all(p["room"] != room for p in people):
            return "HOLD", "ชื่อกับห้องไม่ตรงกัน"
    return ("A" if floor <= A_MAX_FLOOR else "B"), f"ชั้น {floor}"


def draw(index, name, room):
    font, bold, small = ImageFont.truetype(FONT, 30), ImageFont.truetype(BOLD, 38), ImageFont.truetype(FONT, 24)
    img = Image.new("RGB", (1200, 760), "white")
    d = ImageDraw.Draw(img)
    d.rectangle([20, 20, 1180, 740], outline="black", width=4)
    d.text((50, 40), f"DEMO EXPRESS   TH{9876540000 + index:010d}", font=bold, fill="black")
    d.line([40, 105, 1160, 105], fill="black", width=3)
    d.text((50, 125), "ผู้ส่ง: ร้านตัวอย่างออนไลน์", font=font, fill="black")
    d.text((50, 170), "เขตบางรัก กรุงเทพฯ 10500  โทร 090-000-0000", font=font, fill="black")
    d.line([40, 230, 1160, 230], fill="black", width=3)
    d.text((50, 255), f"ผู้รับ: คุณ{name}", font=bold, fill="black")
    where = f"ห้อง {room} ชั้น {room[0]} " if room else ""
    d.text((50, 320), f"{where}หอพักตัวอย่าง", font=bold, fill="black")
    d.text((50, 385), "เลขที่ 99 ถนนทดสอบ แขวงตัวอย่าง", font=font, fill="black")
    d.text((50, 435), "เขตปทุมวัน กรุงเทพฯ 10330", font=font, fill="black")
    d.text((50, 485), "โทร 080-000-0000", font=font, fill="black")
    d.text((50, 690), f"ป้ายทดสอบ #{index:02d} ข้อมูลสมมติ", font=small, fill="#666666")
    return img


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.mkdir(exist_ok=True)
    reg = load_registry()
    images, rows = [], []
    for i, (name, room, note) in enumerate(CASES, start=1):
        img = draw(i, name, room)
        path = OUT / f"label_{i:02d}.png"
        img.save(path)
        images.append(img)
        bin_, why = expected(reg, name, room)
        rows.append({"label": path.name, "recipient": name, "room": room or "-", "case": note, "expected_bin": bin_, "why": why})
    with (OUT / "expected.csv").open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    # A4 at 150 dpi = 1240 x 1754; two 1200 x 760 labels per page with a cut gap.
    pages = []
    for k in range(0, len(images), 2):
        page = Image.new("RGB", (1240, 1754), "white")
        for j, img in enumerate(images[k:k + 2]):
            page.paste(img, (20, 60 + j * 840))
        pages.append(page)
    pages[0].save(OUT / "labels_A4.pdf", save_all=True, append_images=pages[1:], resolution=150)
    for r in rows:
        print(f'{r["label"]}  {r["recipient"]:<18} ห้อง {r["room"]:<4} -> {r["expected_bin"]:<4} ({r["why"]})')


if __name__ == "__main__":
    main()
