"""Best-effort telemetry and authenticated monitoring for MediMind."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import wraps
from time import perf_counter
import logging
import threading

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ConfigDict

from supabase_client import supabase


logger = logging.getLogger(__name__)

_executor = ThreadPoolExecutor(
    max_workers=2,
    thread_name_prefix="inference-logs"
)

_slots = threading.BoundedSemaphore(32)


# ==========================================
# INFERENCE TELEMETRY
# ==========================================

def _insert(payload):
    try:
        supabase.table("ai_inference_logs").insert(
            payload
        ).execute()

    except Exception:
        logger.warning("Inference telemetry insert failed")

    finally:
        _slots.release()


def _submit(payload):
    if not _slots.acquire(blocking=False):
        logger.warning("Inference telemetry queue full")
        return

    try:
        _executor.submit(_insert, payload)

    except RuntimeError:
        _slots.release()
        logger.warning("Inference telemetry unavailable")


def monitor_inference(model_key, operation):
    """Measure model execution without blocking on telemetry."""

    def decorate(fn):

        @wraps(fn)
        def wrapped(*args, **kwargs):
            started = perf_counter()
            status = "success"

            try:
                return fn(*args, **kwargs)

            except Exception:
                status = "error"
                raise

            finally:
                duration = max(
                    0,
                    round(
                        (perf_counter() - started) * 1000,
                        2
                    )
                )

                try:
                    _submit({
                        "model_key": model_key,
                        "operation": operation,
                        "duration_ms": duration,
                        "status": status,
                    })
                except Exception:
                    pass

        return wrapped

    return decorate


# ==========================================
# API ROUTER
# ==========================================

router = APIRouter(
    prefix="/api",
    tags=["AI Monitoring"]
)

_bearer = HTTPBearer(auto_error=False)


# ==========================================
# AUTHENTICATION
# ==========================================

def _require_monitor_session(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
):
    """Verify the Supabase access token."""

    if (
        not credentials
        or credentials.scheme.lower() != "bearer"
    ):
        raise HTTPException(
            status_code=401,
            detail="Authentication required.",
            headers={
                "WWW-Authenticate": "Bearer"
            }
        )

    try:
        result = supabase.auth.get_user(
            credentials.credentials
        )

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session.",
            headers={
                "WWW-Authenticate": "Bearer"
            }
        ) from None

    if not result or not result.user:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session.",
            headers={
                "WWW-Authenticate": "Bearer"
            }
        )

    return result.user


# ==========================================
# ADMIN AUTHORIZATION
# ==========================================

def _require_admin(
    user=Depends(_require_monitor_session)
):
    """Allow only users with trusted admin metadata."""

    app_metadata = user.app_metadata or {}

    if app_metadata.get("role") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Administrator access required."
        )

    return user


# ==========================================
# LIVE INFERENCE MONITORING
# ==========================================

@router.get("/inference-monitoring")
def inference_monitoring(
    response: Response,
    _user=Depends(_require_monitor_session)
):
    """Return the latest 100 inference operations."""

    response.headers["Cache-Control"] = "private, no-store"

    try:
        result = (
            supabase.table("ai_inference_logs")
            .select(
                "id,model_key,operation,"
                "duration_ms,status,created_at"
            )
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )

        rows = result.data or []

    except Exception:
        logger.warning("Inference monitoring read failed")

        raise HTTPException(
            status_code=503,
            detail="Monitoring data is temporarily unavailable."
        ) from None

    return {
        "success": True,
        "count": len(rows),
        "logs": rows
    }


# ==========================================
# PERFORMANCE ANALYTICS
# ==========================================

@router.get("/inference-performance")
def inference_performance(
    response: Response,
    _user=Depends(_require_monitor_session)
):
    """Read all-time inference performance aggregates."""

    response.headers["Cache-Control"] = "private, no-store"

    try:
        result = (
            supabase.table("ai_model_performance")
            .select(
                "model_key,"
                "total_operations,"
                "avg_latency_ms,"
                "min_latency_ms,"
                "max_latency_ms,"
                "p95_latency_ms,"
                "successful,"
                "failed,"
                "success_rate_percent"
            )
            .order("avg_latency_ms", desc=True)
            .execute()
        )

        rows = result.data or []

    except Exception:
        logger.warning("Inference performance read failed")

        raise HTTPException(
            status_code=503,
            detail="Performance analytics are temporarily unavailable."
        ) from None

    return {
        "success": True,
        "count": len(rows),
        "performance": rows
    }


# ==========================================
# GET MODEL HEALTH CONFIGURATION
# ==========================================

@router.get("/model-health-config")
def get_model_health_config(
    response: Response,
    _user=Depends(_require_monitor_session)
):
    """Authenticated users can view saved thresholds."""

    response.headers["Cache-Control"] = "private, no-store"

    try:
        result = (
            supabase.table("model_health_config")
            .select("*")
            .order("model_key")
            .execute()
        )

        rows = result.data or []

        return {
            "success": True,
            "count": len(rows),
            "configs": rows
        }

    except Exception:
        logger.warning("Model health configuration read failed")

        raise HTTPException(
            status_code=503,
            detail="Health configuration unavailable."
        ) from None


# ==========================================
# HEALTH CONFIGURATION VALIDATION
# ==========================================

class HealthConfigUpdate(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False
    )

    warning_latency_ms: float = Field(
        ge=0,
        allow_inf_nan=False
    )

    critical_latency_ms: float = Field(
        gt=0,
        allow_inf_nan=False
    )

    warning_failure_rate: float = Field(
        ge=0,
        le=100,
        allow_inf_nan=False
    )

    critical_failure_rate: float = Field(
        ge=0,
        le=100,
        allow_inf_nan=False
    )

    minimum_calls: int = Field(
        gt=0
    )

    enabled: bool = True


# ==========================================
# ADMIN-ONLY THRESHOLD UPDATE
# ==========================================

@router.put("/model-health-config/{model_key}")
def update_model_health_config(
    model_key: str,
    data: HealthConfigUpdate,
    response: Response,
    _user=Depends(_require_admin)
):
    """Only administrators can modify alert thresholds."""

    response.headers["Cache-Control"] = "private, no-store"

    # Validate latency thresholds

    if (
        data.critical_latency_ms
        <= data.warning_latency_ms
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                "Critical latency must exceed "
                "warning latency."
            )
        )

    # Validate failure thresholds

    if (
        data.critical_failure_rate
        < data.warning_failure_rate
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                "Critical failure rate must not "
                "be below warning failure rate."
            )
        )

    try:

        existing = (
            supabase.table("model_health_config")
            .select("model_key")
            .eq("model_key", model_key)
            .limit(1)
            .execute()
        )

        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Model configuration not found."
            )

        payload = data.model_dump()

        payload["updated_at"] = (
            datetime.now(timezone.utc).isoformat()
        )

        result = (
            supabase.table("model_health_config")
            .update(payload)
            .eq("model_key", model_key)
            .execute()
        )

        if not result.data:
            raise HTTPException(
                status_code=404,
                detail="Model configuration not updated."
            )

        logger.info(
            "Model health configuration updated: %s",
            model_key
        )

        return {
            "success": True,
            "message": "Configuration updated successfully.",
            "config": result.data[0]
        }

    except HTTPException:
        raise

    except Exception:
        logger.warning(
            "Model health configuration update failed"
        )

        raise HTTPException(
            status_code=503,
            detail="Could not update health configuration."
        ) from None