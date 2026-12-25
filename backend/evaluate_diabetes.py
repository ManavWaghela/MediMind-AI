
import pandas as pd
import joblib

from pathlib import Path
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    average_precision_score,
    confusion_matrix,
    classification_report
)

DATA_DIR = Path("ml/datasets/prepared")
MODEL_PATH = Path("ml/models/diabetes_final.joblib")

# Load test data
test_df = pd.read_csv(DATA_DIR / "test.csv")

TARGET = "Diabetes_binary"

X_test = test_df.drop(columns=[TARGET])
y_test = test_df[TARGET]

# Load final XGBoost model
model = joblib.load(MODEL_PATH)

print("Evaluating final XGBoost model...")

# Predict probabilities
probabilities = model.predict_proba(X_test)[:, 1]

# Baseline threshold
threshold = 0.5
predictions = (probabilities >= threshold).astype(int)

# Calculate metrics
print("\nThreshold:", threshold)
print("Accuracy:", round(accuracy_score(y_test, predictions), 4))
print("Precision:", round(precision_score(y_test, predictions, zero_division=0), 4))
print("Recall:", round(recall_score(y_test, predictions, zero_division=0), 4))
print("F1 Score:", round(f1_score(y_test, predictions, zero_division=0), 4))
print("ROC-AUC:", round(roc_auc_score(y_test, probabilities), 4))
print("PR-AUC:", round(average_precision_score(y_test, probabilities), 4))

print("\nConfusion Matrix:")
print(confusion_matrix(y_test, predictions))

print("\nClassification Report:")
print(classification_report(y_test, predictions, zero_division=0))

print("\nEvaluation completed!")
