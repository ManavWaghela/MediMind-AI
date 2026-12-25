"""Authenticated patient picker for the MediMind prototype.
Requires the existing user-scoped context module and effective RLS policies.
"""
from fastapi import APIRouter, Depends, HTTPException, Response
from medimind_patient_context_records import user_client

router = APIRouter(prefix="/api/agent", tags=["AI Agents"])

@router.get("/patient-options")
def patient_options(response: Response, client=Depends(user_client)):
    response.headers["Cache-Control"] = "private, no-store"
    try:
        result = client.table("patients").select("id,name").order("name").limit(100).execute()
        return {"patients": result.data or []}
    except Exception as exc:
        raise HTTPException(503, "Could not load authorized patient list. Check server logs and RLS.") from exc
