
import pandas as pd
from pathlib import Path
from sklearn.model_selection import train_test_split

# File paths
DATA_PATH = Path("ml/datasets/diabetes.csv")
OUTPUT_DIR = Path("ml/datasets/prepared")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

print("Loading dataset...")
df = pd.read_csv(DATA_PATH)

print("Original shape:", df.shape)

# Remove duplicate records
df = df.drop_duplicates().reset_index(drop=True)

# Identify target column
target_candidates = [
    col for col in df.columns
    if col.lower() in ["diabetes_binary", "diabetes"]
]

if not target_candidates:
    raise ValueError(
        f"Target column not found. Available columns: {list(df.columns)}"
    )

target_column = target_candidates[0]

# Check missing values
print("\nMissing values:")
print(df.isnull().sum().sum())

# Remove rows with missing values
df = df.dropna().reset_index(drop=True)

# Separate features and target
X = df.drop(columns=[target_column])
y = df[target_column]

print("\nTarget column:", target_column)
print("\nTarget distribution:")
print(y.value_counts())

# Split dataset: 80% training, 20% testing
X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y
)

# Save prepared datasets
train_data = X_train.copy()
train_data[target_column] = y_train

test_data = X_test.copy()
test_data[target_column] = y_test

train_data.to_csv(OUTPUT_DIR / "train.csv", index=False)
test_data.to_csv(OUTPUT_DIR / "test.csv", index=False)

print("\nDataset preparation completed!")
print("Training records:", len(train_data))
print("Testing records:", len(test_data))
print("Features:", len(X.columns))
print("Saved in:", OUTPUT_DIR)
