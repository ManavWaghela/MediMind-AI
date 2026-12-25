
import pandas as pd
import joblib

from pathlib import Path
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from xgboost import XGBClassifier

# Paths
DATA_DIR = Path("ml/datasets/prepared")
MODEL_DIR = Path("ml/models")
MODEL_DIR.mkdir(parents=True, exist_ok=True)

# Load the complete training dataset
train_df = pd.read_csv(DATA_DIR / "train.csv")

TARGET = "Diabetes_binary"

X_train = train_df.drop(columns=[TARGET])
y_train = train_df[TARGET]

# Calculate class imbalance weight
negative = int((y_train == 0).sum())
positive = int((y_train == 1).sum())
scale_weight = negative / positive

print("Training final XGBoost model...")
print("Training records:", len(X_train))
print("Features:", len(X_train.columns))

# Create model
final_model = Pipeline([
    ("imputer", SimpleImputer(strategy="median")),
    ("model", XGBClassifier(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=scale_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1
    ))
])

# Train on all training records
final_model.fit(X_train, y_train)

# Save final model
model_path = MODEL_DIR / "diabetes_final.joblib"
joblib.dump(final_model, model_path)

print("\nFinal model training completed!")
print("Model saved at:", model_path)
