"""Prototype patient-context formatter for synthetic or de-identified demo data only."""
from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/agent", tags=["AI Agents"])

class DemoContext(BaseModel):
    history: list[str] = Field(default_factory=list, max_length=20)
    appointments: list[str] = Field(default_factory=list, max_length=20)

@router.post("/demo-patient-context")
def demo_patient_context(data: DemoContext):
    return {
        "success": True,
        "patient_context_agent": {
            "history": data.history,
            "appointments": data.appointments,
            "history_count": len(data.history),
            "appointment_count": len(data.appointments),
        },
        "notice": "Synthetic demo data only. No database access, diagnosis or medical advice."
    }
