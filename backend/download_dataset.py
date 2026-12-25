
from ucimlrepo import fetch_ucirepo
import pandas as pd
from pathlib import Path

# Create dataset folder
DATA_DIR = Path("ml/datasets")
DATA_DIR.mkdir(parents=True, exist_ok=True)

print("Downloading CDC Diabetes Health Indicators dataset...")

# Fetch dataset from UCI
dataset = fetch_ucirepo(id=891)

X = dataset.data.features
y = dataset.data.targets

# Combine features and target
df = pd.concat([X, y], axis=1)

# Save CSV
output_path = DATA_DIR / "diabetes.csv"
df.to_csv(output_path, index=False)

print("\nDownload completed!")
print("Dataset shape:", df.shape)
print("Saved at:", output_path)
print("\nFirst 5 records:")
print(df.head())

print("\nTarget distribution:")
print(y.value_counts())
