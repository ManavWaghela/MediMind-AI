"""Read-only patient context prototype using a user-scoped Supabase client."""
import os
import logging
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from supabase import create_client

router = APIRouter(prefix="/api/agent", tags=["AI Agents"])
bearer = HTTPBearer(auto_error=False)
log = logging.getLogger(__name__)

def user_client(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials:
        raise HTTPException(401, "Authentication required.")
    url = os.getenv("SUPABASE_URL")
    anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not url or not anon_key:
        raise HTTPException(503, "User-scoped Supabase access is not configured.")
    try:
        client = create_client(url, anon_key)
        verified = client.auth.get_user(credentials.credentials)
        if not verified or not verified.user:
            raise ValueError("Invalid session")
        client.postgrest.auth(credentials.credentials)
        return client
    except Exception:
        log.warning("Patient context authentication failed")
        raise HTTPException(401, "Invalid or expired session.")

@router.get("/patient-context/{patient_id}")
def patient_context(patient_id: UUID, response: Response, client=Depends(user_client)):
    response.headers["Cache-Control"] = "private, no-store"
    pid = str(patient_id)
    try:
        patient = client.table("patients").select("id").eq("id", pid).limit(1).execute().data
        if not patient:
            raise HTTPException(404, "Patient not found or not accessible.")
        def rows(table, columns, order):
            return (client.table(table).select(columns).eq("patient_id", pid)
                    .order(order, desc=True).limit(10).execute().data or [])
        reports = rows("medical_reports", "id,filename,category,created_at", "created_at")
        appointments = rows("appointments", "id,doctor,appointment_type,appointment_date,appointment_time,status", "appointment_date")
        diabetes = rows("diabetes_assessments", "id,prediction,risk_probability,threshold,model,created_at", "created_at")
        # Only universally expected metadata until the current X-ray schema is confirmed.
        xrays = rows("chest_xray_assessments", "id,created_at", "created_at")
    except HTTPException:
        raise
    except Exception:
        log.exception("Patient context retrieval failed")
        raise HTTPException(503, "Patient context could not be loaded. Check server logs and RLS configuration.")
    return {
        "success": True,
        "source": "supabase_user_scoped",
        "patient_id": pid,
        "limits": {"per_category": 10},
        "medical_reports": reports,
        "appointments": appointments,
        "diabetes_assessments": diabetes,
        "chest_xray_assessments": xrays,
        "notice": "Authorized records only. Metadata and model outputs are not clinical diagnoses. Report contents are not included."
    }
