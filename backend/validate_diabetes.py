
import pandas as pd
import joblib

from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    classification_report,
    average_precision_score,
    roc_auc_score
)

DATA_DIR = Path("ml/datasets/prepared")
MODEL_PATH = Path("ml/models/xgboost.joblib")

df = pd.read_csv(DATA_DIR / "train.csv")

TARGET = "Diabetes_binary"

X = df.drop(columns=[TARGET])
y = df[TARGET]

X_train, X_val, y_train, y_val = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y
)

# Train XGBoost on the smaller training portion
from xgboost import XGBClassifier
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer

negative = int((y_train == 0).sum())
positive = int((y_train == 1).sum())

model = Pipeline([
    ("imputer", SimpleImputer(strategy="median")),
    ("model", XGBClassifier(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=negative / positive,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1
    ))
])

print("Training XGBoost...")
model.fit(X_train, y_train)

probabilities = model.predict_proba(X_val)[:, 1]

print("\nValidation PR-AUC:",
      round(average_precision_score(y_val, probabilities), 4))

print("Validation ROC-AUC:",
      round(roc_auc_score(y_val, probabilities), 4))

for threshold in [0.3, 0.4, 0.5, 0.6, 0.7]:
    predictions = (probabilities >= threshold).astype(int)

    print(f"\nThreshold: {threshold}")
    print(classification_report(
        y_val, predictions, zero_division=0
    ))

# Save model trained on the training split
joblib.dump(model, MODEL_PATH)

print("\nValidated model saved:", MODEL_PATH)
