"""Read-only authenticated model registry for MediMind AI."""
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Response
from supabase import Client
from medimind_patient_context_records import user_client

router = APIRouter(prefix="/api/model-registry", tags=["MLOps"])

@router.get("")
def list_models(response: Response, client: Client = Depends(user_client)) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    try:
        result = (client.table("model_registry")
                  .select("model_key,model_name,version,category,framework,algorithm,dataset,metrics,status,description,training_info,evaluation_info,release_notes,evaluated_at,created_at,updated_at")
                  .order("model_name")
                  .limit(100)
                  .execute())
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Model registry is unavailable. Check database access and try again.") from exc
    models = result.data or []
    return {"success": True, "count": len(models), "models": models}
