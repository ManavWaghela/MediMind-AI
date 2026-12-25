
import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client, Client

# Load backend .env file
load_dotenv(Path(__file__).resolve().parent / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError(
        "Supabase URL or key is missing from backend .env"
    )

if not SUPABASE_KEY.startswith("sb_secret_"):
    raise RuntimeError(
        "Please configure the Supabase sb_secret_ key."
    )

# Initialize Supabase server client
supabase: Client = create_client(
    SUPABASE_URL,
    SUPABASE_KEY
)


def test_supabase_connection():
    try:
        response = (
            supabase
            .table("medical_reports")
            .select("id")
            .limit(1)
            .execute()
        )

        print("Supabase connection successful!")
        print("Database query successful!")

        return True

    except Exception as error:
        print(f"Supabase connection failed: {error}")
        return False
