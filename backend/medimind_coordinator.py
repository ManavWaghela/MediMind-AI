"""Authenticated patient-context coordinator for synthetic/de-identified prototype data."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from medimind_agents import WorkflowInput, workflow
from medimind_appointment_agent import AppointmentInput, appointment_plan
from medimind_patient_context_records import patient_context, user_client

router = APIRouter(prefix="/api/agent", tags=["AI Agents"])


class CoordinatorInput(BaseModel):
    text: str = Field(min_length=1, max_length=12000)
    patient_id: UUID


@router.post("/coordinate")
def coordinate(
    data: CoordinatorInput,
    response: Response,
    client=Depends(user_client),
):
    response.headers["Cache-Control"] = "private, no-store"

    # Verify patient access and retrieve RLS-filtered records BEFORE running AI.
    context = patient_context(data.patient_id, response, client)

    # Only the supplied transcript is sent to the existing local Ollama agents.
    # Database records remain separate; no report contents are retrieved.
    extraction = workflow(WorkflowInput(text=data.text))
    appointment = appointment_plan(AppointmentInput(text=data.text))

    summary = extraction["summary_agent"]
    clinical = extraction["clinical_nlp_agent"]
    appointment_info = appointment["appointment_agent"]

    records = {
        "source": context["source"],
        "patient_id": context["patient_id"],
        "medical_reports": context["medical_reports"],
        "appointments": context["appointments"],
        "diabetes_assessments": context["diabetes_assessments"],
        "chest_xray_assessments": context["chest_xray_assessments"],
        "limits": context["limits"],
        "notice": context["notice"],
    }

    return {
        "success": True,
        "workflow_coordinator": {
            "agents_completed": 4,
            "reported_facts": summary["reported_facts"],
            "stated_follow_up": summary["stated_follow_up"],
            "clinical_entities": clinical,
            "patient_context_agent": records,
            "appointment_information": appointment_info,
            "review_items": [
                "Verify transcript extraction against the source recording.",
                "Patient records are separate from transcript-derived findings.",
                "Database records are read-only and limited to 10 per category.",
                "No appointment has been booked or changed.",
            ],
        },
        "notice": (
            "Experimental prototype. Not medical advice. "
            "Only the transcript was sent to the local AI agents; "
            "authorized database records were retrieved separately."
        ),
    }
