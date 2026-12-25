"""
MediMind AI — Experimental Chest X-ray classifier training.

Automatically locates the REAL dataset root by checking for actual image files,
so empty placeholder folders at ml/image_data/train are ignored.

Supported layouts include:
  ml/image_data/chest_xray/chest_xray/{train,val,test}/{NORMAL,PNEUMONIA}
  ml/image_data/chest_xray/{train,val,test}/{NORMAL,PNEUMONIA}
  ml/image_data/{train,val,test}/{NORMAL,PNEUMONIA}

The original Kaggle validation split contains only 16 images. This script
combines TRAIN + VAL (never TEST), then creates a stratified 85/15 split
in memory. It does not move or modify the original dataset.

Educational research prototype only; not clinically validated.
"""

from pathlib import Path
import json
import random

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, ConcatDataset, Subset
from torchvision import datasets, transforms, models
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    confusion_matrix,
    classification_report,
)

BASE_DIR = Path(__file__).resolve().parent
DATA_ROOT = BASE_DIR / "ml" / "image_data"
MODEL_DIR = BASE_DIR / "ml" / "image_models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

IMAGE_SIZE = 224
BATCH_SIZE = 32
EPOCHS = 8
LEARNING_RATE = 1e-4
VALIDATION_SIZE = 0.15
SEED = 42
CLASS_NAMES = ("NORMAL", "PNEUMONIA")
IMAGE_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".bmp", ".ppm",
    ".pgm", ".tif", ".tiff", ".webp",
}


def set_seed(seed: int = SEED) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def count_images(folder: Path) -> int:
    """Count supported image files directly inside one class folder."""
    if not folder.is_dir():
        return 0
    return sum(
        1 for item in folder.iterdir()
        if item.is_file() and item.suffix.lower() in IMAGE_EXTENSIONS
    )


def split_is_valid(root: Path, split: str) -> bool:
    split_dir = root / split
    if not split_dir.is_dir():
        return False
    return all(count_images(split_dir / class_name) > 0 for class_name in CLASS_NAMES)


def find_dataset_root() -> Path:
    """
    Find the dataset root using actual image counts.
    This avoids choosing empty placeholder train/val/test folders.
    __MACOSX folders are always ignored.
    """
    if not DATA_ROOT.exists():
        raise FileNotFoundError(f"Dataset folder does not exist: {DATA_ROOT}")

    candidates = [DATA_ROOT]
    candidates.extend(
        path for path in DATA_ROOT.rglob("*")
        if path.is_dir() and "__MACOSX" not in path.parts
    )

    valid_candidates = []
    seen = set()

    for candidate in candidates:
        candidate = candidate.resolve()
        if candidate in seen or "__MACOSX" in candidate.parts:
            continue
        seen.add(candidate)

        # Both train and test must contain real images for both classes.
        if not split_is_valid(candidate, "train"):
            continue
        if not split_is_valid(candidate, "test"):
            continue

        # If a val folder exists, it must also contain images for both classes.
        val_dir = candidate / "val"
        if val_dir.exists() and not split_is_valid(candidate, "val"):
            continue

        valid_candidates.append(candidate)

    if not valid_candidates:
        raise FileNotFoundError(
            "Could not find a dataset root with actual images in "
            "train/NORMAL, train/PNEUMONIA, test/NORMAL and test/PNEUMONIA. "
            f"Search location: {DATA_ROOT}"
        )

    # Prefer the deepest valid candidate; this selects chest_xray/chest_xray
    # rather than a higher-level folder containing empty placeholder splits.
    valid_candidates.sort(key=lambda p: len(p.parts), reverse=True)
    selected = valid_candidates[0]

    print("\nDataset folder image counts:")
    for split in ("train", "val", "test"):
        if (selected / split).is_dir():
            normal_count = count_images(selected / split / "NORMAL")
            pneumonia_count = count_images(selected / split / "PNEUMONIA")
            print(
                f"  {split}: NORMAL={normal_count}, "
                f"PNEUMONIA={pneumonia_count}"
            )

    return selected


def make_transforms():
    train_transform = transforms.Compose([
        transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
        transforms.RandomRotation(degrees=5),
        transforms.ToTensor(),
        transforms.Normalize(
            mean=[0.485, 0.456, 0.406],
            std=[0.229, 0.224, 0.225],
        ),
    ])

    eval_transform = transforms.Compose([
        transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(
            mean=[0.485, 0.456, 0.406],
            std=[0.229, 0.224, 0.225],
        ),
    ])

    return train_transform, eval_transform


def main() -> None:
    set_seed()

    dataset_root = find_dataset_root()
    print(f"\nSelected dataset root: {dataset_root}")

    train_transform, eval_transform = make_transforms()

    train_path = dataset_root / "train"
    val_path = dataset_root / "val"
    test_path = dataset_root / "test"

    # Separate augmented and deterministic views of the same training images.
    train_base = datasets.ImageFolder(train_path, transform=train_transform)
    eval_train_base = datasets.ImageFolder(train_path, transform=eval_transform)

    if train_base.class_to_idx != eval_train_base.class_to_idx:
        raise ValueError("Training class mapping is inconsistent.")

    combined_targets = list(train_base.targets)
    augmented_parts = [train_base]
    evaluation_parts = [eval_train_base]

    # Include the tiny original validation set in the development pool.
    # The official test folder is never used for training or model selection.
    if val_path.is_dir():
        val_augmented = datasets.ImageFolder(
            val_path, transform=train_transform
        )
        val_evaluation = datasets.ImageFolder(
            val_path, transform=eval_transform
        )

        if val_augmented.class_to_idx != train_base.class_to_idx:
            raise ValueError("Validation class mapping differs from training.")

        augmented_parts.append(val_augmented)
        evaluation_parts.append(val_evaluation)
        combined_targets.extend(val_augmented.targets)

        print(
            "\nCombining original TRAIN + VAL images and creating a new "
            "stratified validation split. TEST remains untouched."
        )
    else:
        print("\nNo original VAL folder found; splitting TRAIN only.")

    augmented_pool = (
        augmented_parts[0]
        if len(augmented_parts) == 1
        else ConcatDataset(augmented_parts)
    )
    evaluation_pool = (
        evaluation_parts[0]
        if len(evaluation_parts) == 1
        else ConcatDataset(evaluation_parts)
    )

    all_indices = np.arange(len(combined_targets))
    train_indices, validation_indices = train_test_split(
        all_indices,
        test_size=VALIDATION_SIZE,
        random_state=SEED,
        stratify=combined_targets,
    )

    train_ds = Subset(augmented_pool, train_indices.tolist())
    val_ds = Subset(evaluation_pool, validation_indices.tolist())

    test_ds = datasets.ImageFolder(test_path, transform=eval_transform)

    if set(train_base.classes) != set(CLASS_NAMES):
        raise ValueError(
            f"Training folder must contain {CLASS_NAMES}; found {train_base.classes}"
        )
    if test_ds.class_to_idx != train_base.class_to_idx:
        raise ValueError("Test class mapping differs from training.")

    print(f"Class mapping: {train_base.class_to_idx}")
    print(
        f"Images — training: {len(train_ds)}, "
        f"validation: {len(val_ds)}, test: {len(test_ds)}"
    )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    # ImageNet-pretrained ResNet18 transfer learning.
    try:
        model = models.resnet18(weights=models.ResNet18_Weights.DEFAULT)
    except Exception as exc:
        raise RuntimeError(
            "Could not download/load pretrained ResNet18 weights. "
            "Check internet access and try again. "
            f"Original error: {exc}"
        ) from exc

    for parameter in model.parameters():
        parameter.requires_grad = False

    model.fc = nn.Linear(model.fc.in_features, 2)
    model = model.to(device)

    train_labels = np.asarray(combined_targets)[train_indices]
    class_counts = np.bincount(train_labels, minlength=2)
    class_weights = len(train_labels) / (
        2.0 * np.maximum(class_counts, 1)
    )

    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(
            class_weights, dtype=torch.float32, device=device
        )
    )
    optimizer = torch.optim.Adam(
        model.fc.parameters(), lr=LEARNING_RATE
    )

    train_loader = DataLoader(
        train_ds, batch_size=BATCH_SIZE, shuffle=True, num_workers=0
    )
    val_loader = DataLoader(
        val_ds, batch_size=BATCH_SIZE, shuffle=False, num_workers=0
    )
    test_loader = DataLoader(
        test_ds, batch_size=BATCH_SIZE, shuffle=False, num_workers=0
    )

    best_val_loss = float("inf")
    best_path = MODEL_DIR / "chest_xray_resnet18_best.pth"

    for epoch in range(EPOCHS):
        model.train()
        train_loss_sum = 0.0
        train_correct = 0
        train_total = 0

        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.to(device)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            train_loss_sum += loss.item() * labels.size(0)
            train_correct += (
                outputs.argmax(dim=1) == labels
            ).sum().item()
            train_total += labels.size(0)

        model.eval()
        validation_loss_sum = 0.0
        validation_total = 0

        with torch.no_grad():
            for images, labels in val_loader:
                images = images.to(device)
                labels = labels.to(device)

                outputs = model(images)
                loss = criterion(outputs, labels)

                validation_loss_sum += loss.item() * labels.size(0)
                validation_total += labels.size(0)

        train_loss = train_loss_sum / max(train_total, 1)
        train_accuracy = train_correct / max(train_total, 1)
        validation_loss = validation_loss_sum / max(validation_total, 1)

        print(
            f"Epoch {epoch + 1}/{EPOCHS} | "
            f"train loss: {train_loss:.4f} | "
            f"train accuracy: {train_accuracy:.4f} | "
            f"validation loss: {validation_loss:.4f}"
        )

        if validation_loss < best_val_loss:
            best_val_loss = validation_loss
            torch.save(
                {
                    "model_state_dict": model.state_dict(),
                    "class_to_idx": train_base.class_to_idx,
                    "image_size": IMAGE_SIZE,
                    "architecture": "resnet18",
                    "mean": [0.485, 0.456, 0.406],
                    "std": [0.229, 0.224, 0.225],
                    "best_validation_loss": best_val_loss,
                },
                best_path,
            )
            print(f"  Saved best model: {best_path}")

    if not best_path.exists():
        raise RuntimeError("Training did not save a model checkpoint.")

    # Final evaluation on the untouched test split.
    checkpoint = torch.load(best_path, map_location=device)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()

    pneumonia_index = train_base.class_to_idx["PNEUMONIA"]
    normal_index = train_base.class_to_idx["NORMAL"]

    all_labels = []
    all_predictions = []
    all_pneumonia_probabilities = []

    with torch.no_grad():
        for images, labels in test_loader:
            images = images.to(device)
            probabilities = torch.softmax(model(images), dim=1)
            predictions = probabilities.argmax(dim=1).cpu().numpy()

            all_labels.extend(labels.numpy().tolist())
            all_predictions.extend(predictions.tolist())
            all_pneumonia_probabilities.extend(
                probabilities[:, pneumonia_index].cpu().numpy().tolist()
            )

    accuracy = accuracy_score(all_labels, all_predictions)
    precision = precision_score(
        all_labels, all_predictions, pos_label=pneumonia_index,
        zero_division=0
    )
    recall = recall_score(
        all_labels, all_predictions, pos_label=pneumonia_index,
        zero_division=0
    )
    f1 = f1_score(
        all_labels, all_predictions, pos_label=pneumonia_index,
        zero_division=0
    )

    try:
        auc = roc_auc_score(
            [1 if label == pneumonia_index else 0 for label in all_labels],
            all_pneumonia_probabilities,
        )
    except ValueError:
        auc = None

    results = {
        "dataset_root": str(dataset_root),
        "class_to_idx": train_base.class_to_idx,
        "training_images": len(train_ds),
        "validation_images": len(val_ds),
        "test_images": len(test_ds),
        "accuracy": round(float(accuracy), 4),
        "precision_pneumonia": round(float(precision), 4),
        "recall_pneumonia": round(float(recall), 4),
        "f1_pneumonia": round(float(f1), 4),
        "roc_auc": round(float(auc), 4) if auc is not None else None,
        "confusion_matrix_normal_then_pneumonia": confusion_matrix(
            all_labels,
            all_predictions,
            labels=[normal_index, pneumonia_index],
        ).tolist(),
        "classification_report": classification_report(
            all_labels,
            all_predictions,
            labels=[normal_index, pneumonia_index],
            target_names=["NORMAL", "PNEUMONIA"],
            zero_division=0,
            output_dict=True,
        ),
        "note": (
            "Experimental research prototype. Not validated for clinical "
            "diagnosis, screening, or treatment decisions."
        ),
    }

    results_path = MODEL_DIR / "chest_xray_test_metrics.json"
    results_path.write_text(
        json.dumps(results, indent=2), encoding="utf-8"
    )

    print("\nTEST RESULTS")
    print(json.dumps(results, indent=2))
    print(f"\nBest model saved to: {best_path}")
    print(f"Metrics saved to: {results_path}")


if __name__ == "__main__":
    main()
