
from pathlib import Path
import random
import shutil

BASE = Path(__file__).resolve().parent
DATA = BASE / "ml" / "image_data"

random.seed(42)

# Find the folder containing train and test
ROOT = DATA
if not ((ROOT / "train").exists() and (ROOT / "test").exists()):
    ROOT = DATA / "chest_xray"

TRAIN = ROOT / "train"
VAL = ROOT / "val"

if not TRAIN.exists() or not (ROOT / "test").exists():
    raise FileNotFoundError(f"Cannot find train/test folders in {ROOT}")

if VAL.exists():
    print("Validation folder already exists. Nothing changed.")
    raise SystemExit(0)

VAL.mkdir(parents=True, exist_ok=True)

for category in ["NORMAL", "PNEUMONIA"]:
    source = TRAIN / category
    destination = VAL / category

    if not source.exists():
        raise FileNotFoundError(f"Missing folder: {source}")

    destination.mkdir(parents=True, exist_ok=True)

    images = [
        p for p in source.iterdir()
        if p.is_file() and p.suffix.lower() in
        [".jpg", ".jpeg", ".png", ".bmp"]
    ]

    random.shuffle(images)
    count = max(1, int(len(images) * 0.15))

    for image in images[:count]:
        shutil.move(str(image), str(destination / image.name))

    print(f"{category}: moved {count} images to validation")

print("\nValidation dataset created successfully.")
print("Training images remain in train; test images were not changed.")
