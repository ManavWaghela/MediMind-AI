
import joblib
import pandas as pd

from pathlib import Path

MODEL_PATH = (
    Path(__file__).resolve().parent
    / "models"
    / "diabetes_final.joblib"
)

model = joblib.load(MODEL_PATH)

# Get the exact feature order used during training
FEATURES = list(model.feature_names_in_) if hasattr(
    model, "feature_names_in_"
) else None

if FEATURES is None:
    # Pipeline: use the original training CSV to recover column order
    DATA_PATH = (
        Path(__file__).resolve().parent
        / "datasets"
        / "prepared"
        / "train.csv"
    )
    train_df = pd.read_csv(DATA_PATH)
    FEATURES = [
        col for col in train_df.columns
        if col != "Diabetes_binary"
    ]


def predict_diabetes(data: dict):
    missing = [feature for feature in FEATURES if feature not in data]

    if missing:
        raise ValueError(
            f"Missing required features: {missing}"
        )

    input_df = pd.DataFrame(
        [[data[feature] for feature in FEATURES]],
        columns=FEATURES
    )

    probability = float(model.predict_proba(input_df)[0][1])

    prediction = int(probability >= 0.5)

    return {
        "prediction": prediction,
        "risk_probability": round(probability * 100, 2),
        "threshold": 0.5,
        "model": "XGBoost",
        "message": (
            "Experimental model estimate only. "
            "Not a medical diagnosis."
        )
    }
