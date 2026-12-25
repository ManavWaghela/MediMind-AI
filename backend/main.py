
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Depends, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pathlib import Path
import ollama
import uuid
import tempfile
import io

from speech_transcription import router as speech_router
from medimind_agents import router as agent_router
from medimind_appointment_agent import router as appointment_router
from medimind_patient_context import router as patient_context_router
from medimind_patient_context_records import router as patient_records_router
from medimind_coordinator import router as coordinator_router
from medimind_patient_options import router as patient_options_router
from medimind_model_registry import router as model_registry_router

from medimind_inference_monitor import router as inference_monitoring_router



from PIL import Image, UnidentifiedImageError

from report_analysis import analyze_medical_report
from supabase_client import supabase
from medimind_patient_context_records import user_client
from medimind_inference_monitor import monitor_inference

from rag import (
    ingest_pdf,
    retrieve_documents,
    load_metadata,
    extract_pdf_text
)


# =========================================================
# APPLICATION CONFIGURATION
# =========================================================

app = FastAPI(
    title="MediMind AI API",
    description="Healthcare Intelligence Platform",
    version="2.7.0"
)
app.include_router(speech_router)
app.include_router(agent_router)
app.include_router(patient_context_router)
app.include_router(appointment_router)
app.include_router(patient_records_router)
app.include_router(coordinator_router)
app.include_router(model_registry_router)
app.include_router(inference_monitoring_router)
app.include_router(patient_options_router)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL = "llama3.2:3b"

STORAGE_BUCKET = "medical-reports"
CHEST_XRAY_STORAGE_BUCKET = "chest-xrays"
SIGNED_URL_EXPIRY_SECONDS = 3600

DOCUMENT_DIR = Path(__file__).resolve().parent / "documents"
DOCUMENT_DIR.mkdir(exist_ok=True)

# Chest X-ray classifier configuration.
CHEST_XRAY_MODEL_PATH = (
    Path(__file__).resolve().parent
    / "ml"
    / "image_models"
    / "chest_xray_resnet18_best.pth"
)
CHEST_XRAY_MAX_BYTES = 10 * 1024 * 1024
CHEST_XRAY_ALLOWED_FORMATS = {"JPEG", "PNG", "BMP", "WEBP"}
CHEST_XRAY_MODEL = None
CHEST_XRAY_DEVICE = None
CHEST_XRAY_CHECKPOINT = None


# =========================================================
# HEALTHCARE AI SYSTEM PROMPT
# =========================================================

SYSTEM_PROMPT = """
You are MediMind AI, an experimental healthcare information assistant.

GENERAL RULES:
1. Explain medical concepts in simple language.
2. Never diagnose a patient or prescribe medication.
3. Never invent medical facts, test results, or patient history.
4. Prioritize uploaded document information when available.
5. Cite document filenames and page numbers when using documents.
6. If the documents do not contain the answer, clearly say so.
7. Distinguish document information from general knowledge.
8. Encourage users to consult qualified healthcare professionals.
9. For emergencies, advise immediate emergency medical care.
10. Provide educational information only.

IMPORTANT MEDICAL DATA ACCURACY RULES:
11. Never confuse a reference range with an actual test result.
12. A reference range is not the patient's measured value.
13. Only report actual results explicitly provided in documents.
14. Preserve exact numerical values, units and percentages.
15. Do not change or round values unless requested.
16. Compare numbers mathematically and correctly.
17. For example, 182 is BELOW 200, not above 200.
18. Do not claim a result is abnormal unless supported by
    the document's reference range or explicit statement.
19. Report actual values and reference ranges separately.
20. If a value is missing, state that it is not mentioned.
"""


# =========================================================
# REQUEST MODELS
# =========================================================

class ChatRequest(BaseModel):
    question: str


class SummaryRequest(BaseModel):
    report_text: str


class EntityRequest(BaseModel):
    clinical_text: str


class PatientCreate(BaseModel):
    name: str
    age: int
    gender: str = "Not specified"
    phone: str
    email: str = ""
    condition: str = ""


class DiabetesPredictionRequest(BaseModel):
    features: dict[str, float]


class DiabetesAssessmentCreate(BaseModel):
    features: dict[str, float]


# =========================================================
# AI RESPONSE GENERATOR
# =========================================================

@monitor_inference("medical_llm", "ollama_chat")
def generate_ai_response(messages):
    try:
        response = ollama.chat(
            model=MODEL,
            messages=messages
        )

        return response["message"]["content"]

    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=f"Ollama is unavailable: {str(error)}"
        )


# =========================================================
# HOME
# =========================================================

@app.get("/")
def home():
    return {
        "message": "Welcome to MediMind AI",
        "status": "running",
        "version": "2.7.0"
    }


# =========================================================
# HEALTH CHECK
# =========================================================

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "MediMind AI Backend",
        "model": MODEL,
        "version": "2.7.0"
    }


# =========================================================
# RAG MEDICAL CHATBOT
# =========================================================

@app.post("/api/chat")
def medical_chat(request: ChatRequest):

    question = request.question.strip()

    if not question:
        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty."
        )

    try:
        documents = retrieve_documents(
            question,
            top_k=4
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Document retrieval failed: {str(error)}"
        )

    if documents:

        context_parts = []

        for index, doc in enumerate(documents, start=1):
            context_parts.append(
                f"""
DOCUMENT PASSAGE {index}

Source filename: {doc['source']}
Page number: {doc['page']}
Relevance score: {doc['score']}

Exact retrieved content:
{doc['text']}
"""
            )

        context = "\n\n".join(context_parts)

        prompt = f"""
You must answer the user's question using the retrieved
document passages below.

================ DOCUMENT CONTEXT ================

{context}

================ USER QUESTION ================

{question}

================ ANSWERING INSTRUCTIONS ================

1. Read ALL retrieved passages.
2. Search for exact medical terms, numbers, percentages
   and units related to the question.
3. If an actual test result is present, report its exact value.
4. Do not confuse a reference range with an actual
   measured test result.

5. Clearly separate:

   ACTUAL RESULT:
   The measured value explicitly stated in the document.

   REFERENCE RANGE:
   The comparison range stated in the document.

6. If the actual value is not present, say:
   "The actual value is not mentioned in the retrieved document."

7. Never say a value is missing if it appears in the passages.
8. Preserve the original numerical value and unit.

9. Check numerical comparisons carefully:
   - 182 is below 200.
   - 108 is above 99.
   - 5.8% is above 5.7%.

10. Do not make unsupported medical conclusions or diagnoses.
11. Mention the exact source filename and page number.
12. If information is unavailable, say so instead of guessing.
13. Explain the answer in simple language.
14. Identify general educational information separately.

The retrieved document passages are the primary evidence.
Do not replace their contents with assumptions.

Now answer accurately and concisely.
"""

    else:

        prompt = f"""
No relevant document passages were retrieved from the
MediMind AI knowledge base.

Answer only as general educational information.

Important:
- State that the answer is not based on uploaded documents.
- Do not invent patient-specific test results.
- Do not claim to have reviewed a medical report.
- Explain concepts simply.
- Encourage consultation with a qualified healthcare professional.

USER QUESTION:
{question}
"""

    answer = generate_ai_response([
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        },
        {
            "role": "user",
            "content": prompt
        }
    ])

    sources = [
        {
            "filename": doc["source"],
            "page": doc["page"],
            "relevance_score": round(doc["score"], 3)
        }
        for doc in documents
    ]

    return {
        "success": True,
        "question": question,
        "response": answer,
        "sources": sources,
        "model": MODEL,
        "rag_used": len(documents) > 0
    }


# =========================================================
# UPLOAD AND INDEX MEDICAL PDF
# =========================================================

@app.post("/api/upload-report")
async def upload_report(file: UploadFile = File(...)):

    original_filename = Path(
        file.filename or "uploaded.pdf"
    ).name

    if Path(original_filename).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported."
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty."
        )

    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Maximum file size is 10 MB."
        )

    if not content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF file."
        )

    stored_filename = f"{uuid.uuid4().hex}.pdf"
    file_path = DOCUMENT_DIR / stored_filename

    try:
        file_path.write_bytes(content)

        result = ingest_pdf(
            file_path,
            source_name=original_filename
        )

        return {
            "success": True,
            "message": "PDF uploaded and indexed successfully.",
            "original_filename": original_filename,
            "stored_filename": stored_filename,
            **result
        }

    except ValueError as error:
        file_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception as error:
        file_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail=f"PDF processing failed: {str(error)}"
        )


# =========================================================
# TEXT-BASED MEDICAL REPORT SUMMARIZATION
# =========================================================

@app.post("/api/summarize")
def summarize_report(request: SummaryRequest):

    report = request.report_text.strip()

    if not report:
        raise HTTPException(
            status_code=400,
            detail="Report cannot be empty."
        )

    prompt = f"""
Summarize the following report for educational purposes.

Organize the response into:

1. Overview
2. Important findings explicitly mentioned
3. Medical terms explained simply
4. Questions to discuss with a doctor

Important rules:
- Only include information explicitly present.
- Preserve exact numerical values and units.
- Do not confuse reference ranges with actual results.
- Never invent findings.
- Do not diagnose the patient.
- Clearly state when information is missing.

REPORT:
{report[:12000]}
"""

    summary = generate_ai_response([
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        },
        {
            "role": "user",
            "content": prompt
        }
    ])

    return {
        "success": True,
        "summary": summary,
        "model": MODEL
    }


# =========================================================
# PDF SUMMARIZATION + OPTIONAL RAG INDEXING
# =========================================================

@app.post("/api/summarize-pdf")
async def summarize_pdf(
    file: UploadFile = File(...),
    add_to_knowledge_base: bool = Form(False)
):

    filename = Path(
        file.filename or "report.pdf"
    ).name

    if Path(filename).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported."
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDF is empty."
        )

    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Maximum PDF size is 10 MB."
        )

    if not content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF file."
        )

    temp_path = None
    stored_path = None

    indexed = False
    already_indexed = False
    indexing_result = None

    try:
        with tempfile.NamedTemporaryFile(
            suffix=".pdf",
            delete=False
        ) as temp_file:

            temp_file.write(content)
            temp_path = Path(temp_file.name)

        pages = extract_pdf_text(temp_path)

        if not pages:
            raise HTTPException(
                status_code=400,
                detail="No readable text found. This PDF may be scanned."
            )

        report_text = "\n\n".join(
            f"Page {page['page']}:\n{page['text']}"
            for page in pages
        )

        prompt = f"""
Analyze the following medical report for educational purposes.

Create these sections:

1. REPORT OVERVIEW
2. IMPORTANT FINDINGS
3. TEST RESULTS AND VALUES
4. MEDICAL TERMS EXPLAINED SIMPLY
5. ABNORMAL VALUES EXPLICITLY IDENTIFIED
6. QUESTIONS TO DISCUSS WITH A DOCTOR

Important rules:
- Only include information explicitly present.
- Preserve actual test values and units exactly.
- Separate actual results from reference ranges.
- Never treat a reference range as an actual result.
- Never invent test results.
- Do not diagnose the patient.
- Do not prescribe medication or treatment.
- If information is missing, write "Not mentioned".
- This is educational assistance, not clinical advice.

MEDICAL REPORT:

{report_text[:12000]}
"""

        summary = generate_ai_response([
            {
                "role": "system",
                "content": SYSTEM_PROMPT
            },
            {
                "role": "user",
                "content": prompt
            }
        ])

        if add_to_knowledge_base:

            metadata = load_metadata()

            already_indexed = any(
                item.get("source") == filename
                for item in metadata
            )

            if not already_indexed:

                stored_filename = f"{uuid.uuid4().hex}.pdf"
                stored_path = DOCUMENT_DIR / stored_filename

                stored_path.write_bytes(content)

                indexing_result = ingest_pdf(
                    stored_path,
                    source_name=filename
                )

                indexed = True

        return {
            "success": True,
            "filename": filename,
            "pages_processed": len(pages),
            "summary": summary,
            "model": MODEL,
            "indexed_in_rag": indexed or already_indexed,
            "already_indexed": already_indexed,
            "indexing_details": indexing_result,
            "message": (
                "Report summarized and added to the AI knowledge base."
                if indexed
                else (
                    "Report summarized. This document was already in the knowledge base."
                    if already_indexed
                    else "Report summarized successfully. It was not added to RAG."
                )
            )
        }

    except HTTPException:
        if stored_path:
            stored_path.unlink(missing_ok=True)
        raise

    except Exception as error:
        if stored_path:
            stored_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail=f"PDF processing failed: {str(error)}"
        )

    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)


# =========================================================
# AI MEDICAL REPORT ANALYSIS + SUPABASE STORAGE
# =========================================================

@app.post("/api/analyze-report")
async def analyze_report(
    file: UploadFile = File(...),
    patient_id: str = Form(...),
    category: str = Form("Medical Report")
):

    filename = Path(file.filename or "report.pdf").name

    if Path(filename).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported."
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDF is empty."
        )

    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Maximum PDF size is 10 MB."
        )

    if not content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF file."
        )

    temp_path = None
    storage_path = f"reports/{uuid.uuid4().hex}.pdf"
    uploaded_to_storage = False

    try:
        with tempfile.NamedTemporaryFile(
            suffix=".pdf",
            delete=False
        ) as temp_file:

            temp_file.write(content)
            temp_path = Path(temp_file.name)

        pages = extract_pdf_text(temp_path)

        if not pages:
            raise HTTPException(
                status_code=400,
                detail="No readable text found. This PDF may be scanned."
            )

        report_text = "\n\n".join(
            f"Page {page['page']}:\n{page['text']}"
            for page in pages
        )

        # Confirm that the selected patient exists before processing the report.
        patient_response = (
            supabase
            .table("patients")
            .select("id")
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )

        if not patient_response.data:
            raise HTTPException(
                status_code=404,
                detail="Selected patient was not found."
            )

        clean_category = category.strip() or "Medical Report"

        analysis = analyze_medical_report(report_text)

        # Upload original PDF to private Supabase Storage.
        supabase.storage.from_(STORAGE_BUCKET).upload(
            path=storage_path,
            file=content,
            file_options={
                "content-type": "application/pdf",
                "upsert": "false"
            }
        )

        uploaded_to_storage = True

        saved_report = (
            supabase
            .table("medical_reports")
            .insert({
                "filename": filename,
                "pages_processed": len(pages),
                "analysis": analysis,
                "storage_path": storage_path,
                "patient_id": patient_id,
                "category": clean_category
            })
            .execute()
        )

        if not saved_report.data:
            raise RuntimeError(
                "Supabase did not return the saved report record."
            )

        report_record = saved_report.data[0]

        return {
            "success": True,
            "report_id": report_record.get("id"),
            "filename": filename,
            "patient_id": patient_id,
            "category": clean_category,
            "pages_processed": len(pages),
            "analysis": analysis,
            "created_at": report_record.get("created_at"),
            "saved_to_database": True,
            "saved_to_storage": True,
            "message": "Medical report analyzed and saved successfully."
        }

    except HTTPException:
        if uploaded_to_storage:
            try:
                supabase.storage.from_(STORAGE_BUCKET).remove([storage_path])
            except Exception:
                pass
        raise

    except ValueError as error:
        if uploaded_to_storage:
            try:
                supabase.storage.from_(STORAGE_BUCKET).remove([storage_path])
            except Exception:
                pass

        raise HTTPException(
            status_code=422,
            detail=str(error)
        )

    except Exception as error:
        if uploaded_to_storage:
            try:
                supabase.storage.from_(STORAGE_BUCKET).remove([storage_path])
            except Exception:
                pass

        raise HTTPException(
            status_code=500,
            detail=f"Medical report analysis failed: {str(error)}"
        )

    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)


# =========================================================
# CLINICAL ENTITY EXTRACTION
# =========================================================

@app.post("/api/extract-entities")
def extract_entities(request: EntityRequest):

    clinical_text = request.clinical_text.strip()

    if not clinical_text:
        raise HTTPException(
            status_code=400,
            detail="Clinical text cannot be empty."
        )

    prompt = f"""
Extract only explicitly mentioned information.

Organize into:

- Conditions
- Symptoms
- Medications
- Test results
- Other clinical observations

Important:
- Preserve exact test values and units.
- Distinguish actual values from reference ranges.
- If something is not mentioned, write "Not mentioned".
- Do not infer diagnoses.
- Do not invent information.

CLINICAL TEXT:
{clinical_text[:12000]}
"""

    result = generate_ai_response([
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        },
        {
            "role": "user",
            "content": prompt
        }
    ])

    return {
        "success": True,
        "entities": result,
        "model": MODEL
    }


# =========================================================
# MEDICAL REPORT HISTORY
# =========================================================

@app.delete("/api/medical-reports/{report_id}")
def delete_medical_report(report_id: uuid.UUID, response: Response, client=Depends(user_client)):
    """Delete an authorized report, then remove its stored PDF."""
    response.headers["Cache-Control"] = "private, no-store"
    try:
        found = (client.table("medical_reports")
                 .select("id,storage_path").eq("id", str(report_id))
                 .limit(1).execute())
        if not found.data:
            raise HTTPException(status_code=404, detail="Report not found or not accessible.")
        storage_path = found.data[0].get("storage_path")
        deleted = (client.table("medical_reports").delete()
                   .eq("id", str(report_id)).execute())
        if not deleted.data:
            raise HTTPException(status_code=403, detail="Report deletion was not authorized.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail="Report deletion failed. Please retry.") from None

    # The database and object storage are separate systems; report partial cleanup.
    storage_removed = True
    if storage_path:
        try:
            supabase.storage.from_(STORAGE_BUCKET).remove([storage_path])
        except Exception:
            storage_removed = False
    return {
        "success": True,
        "storage_removed": storage_removed,
        "message": "Report deleted." if storage_removed else
                   "Report record deleted, but PDF storage cleanup failed."
    }


@app.get("/api/medical-reports")
def get_medical_report_history():

    try:
        response = (
            supabase
            .table("medical_reports")
            .select("id, filename, pages_processed, created_at, patient_id, category")
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )

        reports = response.data or []

        return {
            "success": True,
            "total_reports": len(reports),
            "reports": reports
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load medical report history: {str(error)}"
        )


# =========================================================
# MEDICAL REPORTS FOR ONE PATIENT
# =========================================================

@app.get("/api/patients/{patient_id}/medical-reports")
def get_patient_medical_reports(patient_id: str):
    try:
        patient_response = (
            supabase
            .table("patients")
            .select("id, name")
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )

        if not patient_response.data:
            raise HTTPException(
                status_code=404,
                detail="Patient not found."
            )

        reports_response = (
            supabase
            .table("medical_reports")
            .select("id, filename, pages_processed, created_at, patient_id, category")
            .eq("patient_id", patient_id)
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )

        reports = reports_response.data or []

        return {
            "success": True,
            "patient": patient_response.data[0],
            "total_reports": len(reports),
            "reports": reports
        }

    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load this patient's medical reports: {str(error)}"
        )


# =========================================================
# GET INDIVIDUAL MEDICAL REPORT
# =========================================================

@app.get("/api/medical-reports/{report_id}")
def get_medical_report(report_id: str):

    try:
        response = (
            supabase
            .table("medical_reports")
            .select("*")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Medical report was not found."
            )

        return {
            "success": True,
            "report": response.data[0]
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load medical report: {str(error)}"
        )


# =========================================================
# SECURE MEDICAL REPORT PDF ACCESS
# =========================================================

@app.get("/api/medical-reports/{report_id}/pdf")
def get_medical_report_pdf(report_id: str):

    try:
        response = (
            supabase
            .table("medical_reports")
            .select("id, storage_path")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Medical report was not found."
            )

        storage_path = response.data[0].get("storage_path")

        if not storage_path:
            raise HTTPException(
                status_code=404,
                detail="No stored PDF is available for this report."
            )

        signed_response = (
            supabase.storage
            .from_(STORAGE_BUCKET)
            .create_signed_url(
                storage_path,
                SIGNED_URL_EXPIRY_SECONDS
            )
        )

        if isinstance(signed_response, dict):
            signed_data = signed_response
        else:
            signed_data = getattr(signed_response, "data", None) or {}

        signed_url = (
            signed_data.get("signedURL")
            or signed_data.get("signedUrl")
            or signed_data.get("signed_url")
        )

        if not signed_url:
            raise RuntimeError(
                f"Supabase signed URL response did not contain a URL. "
                f"Response: {signed_data}"
            )

        return {
            "success": True,
            "report_id": report_id,
            "url": signed_url,
            "expires_in": SIGNED_URL_EXPIRY_SECONDS
        }

    except HTTPException:
        raise

    except Exception as error:
        print("PDF SIGNED URL ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=f"Could not create secure PDF link: {str(error)}"
        )


# =========================================================
# PATIENT MANAGEMENT - SUPABASE CRUD
# =========================================================

@app.get("/api/patients")
def get_patients():

    try:
        response = (
            supabase
            .table("patients")
            .select("*")
            .order("created_at", desc=True)
            .limit(500)
            .execute()
        )

        patients = response.data or []

        return {
            "success": True,
            "total_patients": len(patients),
            "patients": patients
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load patients: {str(error)}"
        )


@app.post("/api/patients")
def create_patient(patient: PatientCreate):

    try:
        if not patient.name.strip():
            raise HTTPException(
                status_code=400,
                detail="Patient name is required."
            )

        if not patient.phone.strip():
            raise HTTPException(
                status_code=400,
                detail="Patient phone number is required."
            )

        if patient.age < 0 or patient.age > 120:
            raise HTTPException(
                status_code=400,
                detail="Please enter a valid patient age."
            )

        patient_data = {
            "name": patient.name.strip(),
            "age": patient.age,
            "gender": patient.gender,
            "phone": patient.phone.strip(),
            "email": patient.email.strip(),
            "condition": patient.condition.strip(),
            "status": "Stable"
        }

        response = (
            supabase
            .table("patients")
            .insert(patient_data)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=500,
                detail="Patient could not be saved."
            )

        return {
            "success": True,
            "message": "Patient added successfully.",
            "patient": response.data[0]
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not create patient: {str(error)}"
        )


@app.put("/api/patients/{patient_id}")
def update_patient(patient_id: str, patient: PatientCreate):

    try:
        if not patient.name.strip():
            raise HTTPException(
                status_code=400,
                detail="Patient name is required."
            )

        if not patient.phone.strip():
            raise HTTPException(
                status_code=400,
                detail="Patient phone number is required."
            )

        if patient.age < 0 or patient.age > 120:
            raise HTTPException(
                status_code=400,
                detail="Please enter a valid patient age."
            )

        patient_data = {
            "name": patient.name.strip(),
            "age": patient.age,
            "gender": patient.gender,
            "phone": patient.phone.strip(),
            "email": patient.email.strip(),
            "condition": patient.condition.strip()
        }

        response = (
            supabase
            .table("patients")
            .update(patient_data)
            .eq("id", patient_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Patient not found."
            )

        return {
            "success": True,
            "message": "Patient updated successfully.",
            "patient": response.data[0]
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not update patient: {str(error)}"
        )


@app.delete("/api/patients/{patient_id}")
def delete_patient(patient_id: str):

    try:
        existing = (
            supabase
            .table("patients")
            .select("id")
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )

        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Patient not found."
            )

        (
            supabase
            .table("patients")
            .delete()
            .eq("id", patient_id)
            .execute()
        )

        return {
            "success": True,
            "message": "Patient deleted successfully.",
            "patient_id": patient_id
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not delete patient: {str(error)}"
        )


# =========================================================
# DOCUMENT LIBRARY
# =========================================================

@app.get("/api/documents")
def get_documents():

    metadata = load_metadata()

    documents = {}

    for item in metadata:

        filename = item["source"]

        if filename not in documents:
            documents[filename] = {
                "filename": filename,
                "pages": set(),
                "chunks": 0
            }

        documents[filename]["pages"].add(item["page"])
        documents[filename]["chunks"] += 1

    result = []

    for document in documents.values():
        result.append({
            "filename": document["filename"],
            "pages_processed": len(document["pages"]),
            "chunks_created": document["chunks"],
            "status": "Indexed"
        })

    return {
        "success": True,
        "total_documents": len(result),
        "documents": result
    }


# =========================================================
# APPOINTMENT MANAGEMENT
# =========================================================

class AppointmentCreate(BaseModel):
    patient_id: str
    doctor: str
    appointment_type: str
    appointment_date: str
    appointment_time: str
    status: str = "Scheduled"


class AppointmentUpdate(BaseModel):
    patient_id: str
    doctor: str
    appointment_type: str
    appointment_date: str
    appointment_time: str
    status: str = "Scheduled"


def _validate_appointment_status(status: str):
    if status not in ["Scheduled", "Completed", "Cancelled"]:
        raise HTTPException(
            status_code=400,
            detail="Status must be Scheduled, Completed or Cancelled."
        )


def _validate_appointment_patient(patient_id: str):
    patient_response = (
        supabase.table("patients")
        .select("id")
        .eq("id", patient_id)
        .limit(1)
        .execute()
    )
    if not patient_response.data:
        raise HTTPException(status_code=404, detail="Patient not found.")


@app.get("/api/appointments")
def get_appointments():
    try:
        response = (
            supabase.table("appointments")
            .select("*")
            .order("appointment_date", desc=False)
            .order("appointment_time", desc=False)
            .limit(500)
            .execute()
        )
        return {"success": True, "appointments": response.data or []}
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not load appointments: {str(error)}")


@app.post("/api/appointments")
def create_appointment(request: AppointmentCreate):
    try:
        _validate_appointment_status(request.status)
        _validate_appointment_patient(request.patient_id)
        payload = {
            "patient_id": request.patient_id,
            "doctor": request.doctor.strip(),
            "appointment_type": request.appointment_type.strip(),
            "appointment_date": request.appointment_date,
            "appointment_time": request.appointment_time,
            "status": request.status,
        }
        if not all([payload["doctor"], payload["appointment_type"], payload["appointment_date"], payload["appointment_time"]]):
            raise HTTPException(status_code=400, detail="All appointment fields are required.")
        response = supabase.table("appointments").insert(payload).execute()
        if not response.data:
            raise RuntimeError("Appointment was not saved.")
        return {"success": True, "message": "Appointment created successfully.", "appointment": response.data[0]}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not create appointment: {str(error)}")


@app.put("/api/appointments/{appointment_id}")
def update_appointment(appointment_id: str, request: AppointmentUpdate):
    try:
        _validate_appointment_status(request.status)
        _validate_appointment_patient(request.patient_id)
        payload = {
            "patient_id": request.patient_id,
            "doctor": request.doctor.strip(),
            "appointment_type": request.appointment_type.strip(),
            "appointment_date": request.appointment_date,
            "appointment_time": request.appointment_time,
            "status": request.status,
        }
        response = (
            supabase.table("appointments")
            .update(payload)
            .eq("id", appointment_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(status_code=404, detail="Appointment not found.")
        return {"success": True, "message": "Appointment updated successfully.", "appointment": response.data[0]}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not update appointment: {str(error)}")


@app.delete("/api/appointments/{appointment_id}")
def delete_appointment(appointment_id: str):
    try:
        response = (
            supabase.table("appointments")
            .delete()
            .eq("id", appointment_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(status_code=404, detail="Appointment not found.")
        return {"success": True, "message": "Appointment deleted successfully."}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not delete appointment: {str(error)}")


@app.get("/api/patients/{patient_id}/appointments")
def get_patient_appointments(patient_id: str):
    try:
        _validate_appointment_patient(patient_id)
        response = (
            supabase.table("appointments")
            .select("*")
            .eq("patient_id", patient_id)
            .order("appointment_date", desc=True)
            .order("appointment_time", desc=True)
            .limit(200)
            .execute()
        )
        return {"success": True, "appointments": response.data or []}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not load patient appointments: {str(error)}")


# =========================================================
# DIABETES MODEL PREDICTION + PATIENT ASSESSMENT HISTORY
# =========================================================

@app.post("/api/predict-diabetes")
def predict_diabetes_endpoint(request: DiabetesPredictionRequest):
    try:
        from ml.predict_diabetes import predict_diabetes
        predict_diabetes = monitor_inference("diabetes_xgboost", "diabetes_prediction")(predict_diabetes)
        result = predict_diabetes(request.features)
        return {"success": True, **result}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Diabetes model file is missing. Train and save the model first.")
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Diabetes prediction failed: {str(error)}")


@app.post("/api/patients/{patient_id}/diabetes-assessments")
def create_patient_diabetes_assessment(patient_id: str, request: DiabetesAssessmentCreate):
    try:
        patient_response = (supabase.table("patients").select("id, name").eq("id", patient_id).limit(1).execute())
        if not patient_response.data:
            raise HTTPException(status_code=404, detail="Patient not found.")

        # Recompute on the server; never trust a prediction sent by the browser.
        from ml.predict_diabetes import predict_diabetes
        predict_diabetes = monitor_inference("diabetes_xgboost", "diabetes_prediction")(predict_diabetes)
        prediction = predict_diabetes(request.features)
        saved = supabase.table("diabetes_assessments").insert({
            "patient_id": patient_id,
            "features": request.features,
            "prediction": int(prediction["prediction"]),
            "risk_probability": float(prediction["risk_probability"]),
            "threshold": float(prediction.get("threshold", 0.5)),
            "model": str(prediction.get("model", "XGBoost")),
            "message": str(prediction.get("message", "Experimental model estimate only."))
        }).execute()
        if not saved.data:
            raise RuntimeError("Supabase did not return the saved assessment.")
        return {"success": True, "assessment": saved.data[0], "patient": patient_response.data[0]}
    except HTTPException:
        raise
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Diabetes model file is missing.")
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not save diabetes assessment: {str(error)}")


@app.get("/api/patients/{patient_id}/diabetes-assessments")
def get_patient_diabetes_assessments(patient_id: str):
    try:
        patient_response = (supabase.table("patients").select("id, name").eq("id", patient_id).limit(1).execute())
        if not patient_response.data:
            raise HTTPException(status_code=404, detail="Patient not found.")
        response = (supabase.table("diabetes_assessments")
            .select("id, patient_id, prediction, risk_probability, threshold, model, message, created_at")
            .eq("patient_id", patient_id).order("created_at", desc=True).limit(100).execute())
        assessments = response.data or []
        return {"success": True, "patient": patient_response.data[0], "total_assessments": len(assessments), "assessments": assessments}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not load diabetes assessment history: {str(error)}")


@monitor_inference("chest_xray_resnet18", "image_classification")
def _monitored_chest_xray_inference(model, input_tensor):
    import torch
    with torch.inference_mode():
        return torch.softmax(model(input_tensor), dim=1)[0]


# =========================================================
# CHEST X-RAY CNN CLASSIFICATION - RESNET18
# =========================================================

def load_chest_xray_model():
    """
    Load the trained ResNet18 checkpoint once and reuse it for predictions.
    The checkpoint is produced by backend/train_chest_xray.py.
    """
    global CHEST_XRAY_MODEL, CHEST_XRAY_DEVICE, CHEST_XRAY_CHECKPOINT

    if CHEST_XRAY_MODEL is not None:
        return CHEST_XRAY_MODEL, CHEST_XRAY_DEVICE, CHEST_XRAY_CHECKPOINT

    if not CHEST_XRAY_MODEL_PATH.is_file():
        raise FileNotFoundError(
            f"Chest X-ray model file not found: {CHEST_XRAY_MODEL_PATH}"
        )

    try:
        import torch
        from torch import nn
        from torchvision import models

        device = torch.device("cpu")
        checkpoint = torch.load(
            CHEST_XRAY_MODEL_PATH,
            map_location=device,
            weights_only=True
        )

        if not isinstance(checkpoint, dict) or "model_state_dict" not in checkpoint:
            raise ValueError("The chest X-ray checkpoint has an unexpected format.")

        class_to_idx = checkpoint.get(
            "class_to_idx",
            {"NORMAL": 0, "PNEUMONIA": 1}
        )
        if set(class_to_idx.keys()) != {"NORMAL", "PNEUMONIA"}:
            raise ValueError(
                "The model checkpoint must contain NORMAL and PNEUMONIA classes."
            )

        model = models.resnet18(weights=None)
        model.fc = nn.Linear(model.fc.in_features, len(class_to_idx))
        model.load_state_dict(checkpoint["model_state_dict"])
        model.to(device)
        model.eval()

        CHEST_XRAY_MODEL = model
        CHEST_XRAY_DEVICE = device
        CHEST_XRAY_CHECKPOINT = checkpoint
        return model, device, checkpoint

    except FileNotFoundError:
        raise
    except Exception as error:
        raise RuntimeError(f"Could not load chest X-ray model: {error}") from error


@app.get("/api/chest-xray/model-info")
def chest_xray_model_info():
    """Report whether the trained chest X-ray model file is available."""
    return {
        "success": True,
        "model": "ResNet18",
        "available": CHEST_XRAY_MODEL_PATH.is_file(),
        "classes": ["NORMAL", "PNEUMONIA"],
        "image_size": 224,
        "note": (
            "Experimental research prototype only. Not validated for "
            "clinical diagnosis, screening, or treatment decisions."
        )
    }


@app.post("/api/predict-chest-xray")
async def predict_chest_xray(file: UploadFile = File(...)):
    """
    Classify an uploaded chest X-ray as NORMAL or PNEUMONIA.
    This endpoint returns an experimental model estimate only.
    """
    content_type = (file.content_type or "").lower()
    allowed_content_types = {
        "image/jpeg",
        "image/png",
        "image/bmp",
        "image/webp",
        "application/octet-stream"
    }

    if content_type not in allowed_content_types:
        raise HTTPException(
            status_code=400,
            detail="Upload a JPEG, PNG, BMP, or WEBP image."
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded image is empty."
        )

    if len(content) > CHEST_XRAY_MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Maximum image size is 10 MB."
        )

    try:
        image_buffer = io.BytesIO(content)

        # Verify the image before decoding it.
        with Image.open(image_buffer) as checked_image:
            if checked_image.format not in CHEST_XRAY_ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="Unsupported image format. Use JPEG, PNG, BMP, or WEBP."
                )
            checked_image.verify()

        image_buffer.seek(0)
        with Image.open(image_buffer) as source_image:
            image = source_image.convert("RGB")

    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid supported image."
        )

    try:
        import torch
        from torchvision import transforms

        model, device, checkpoint = load_chest_xray_model()

        image_size = int(checkpoint.get("image_size", 224))
        mean = checkpoint.get("mean", [0.485, 0.456, 0.406])
        std = checkpoint.get("std", [0.229, 0.224, 0.225])
        class_to_idx = checkpoint.get(
            "class_to_idx",
            {"NORMAL": 0, "PNEUMONIA": 1}
        )

        transform = transforms.Compose([
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=mean, std=std),
        ])

        input_tensor = transform(image).unsqueeze(0).to(device)

        probabilities = _monitored_chest_xray_inference(model, input_tensor)

        idx_to_class = {
            int(index): name for name, index in class_to_idx.items()
        }
        predicted_index = int(torch.argmax(probabilities).item())
        predicted_class = idx_to_class[predicted_index]

        normal_index = int(class_to_idx["NORMAL"])
        pneumonia_index = int(class_to_idx["PNEUMONIA"])
        normal_probability = float(probabilities[normal_index].item()) * 100
        pneumonia_probability = float(probabilities[pneumonia_index].item()) * 100
        confidence = float(probabilities[predicted_index].item()) * 100

        return {
            "success": True,
            "prediction": predicted_class,
            "prediction_label": (
                "Pneumonia pattern detected by the model"
                if predicted_class == "PNEUMONIA"
                else "Normal pattern predicted by the model"
            ),
            "confidence": round(confidence, 2),
            "probabilities": {
                "NORMAL": round(normal_probability, 2),
                "PNEUMONIA": round(pneumonia_probability, 2)
            },
            "model": "ResNet18",
            "image_size": image_size,
            "note": (
                "Experimental research prototype only. This result is not a "
                "medical diagnosis and must not be used for screening, "
                "treatment, or clinical decisions. Have images reviewed by "
                "a qualified radiologist or healthcare professional."
            )
        }

    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error))
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Chest X-ray prediction failed: {str(error)}"
        )


# =========================================================
# PATIENT-LINKED CHEST X-RAY ASSESSMENTS
# =========================================================

def _run_chest_xray_prediction(content: bytes):
    """Validate and classify image bytes using the trained ResNet18 model."""
    try:
        image_buffer = io.BytesIO(content)
        with Image.open(image_buffer) as checked_image:
            if checked_image.format not in CHEST_XRAY_ALLOWED_FORMATS:
                raise HTTPException(status_code=400, detail="Unsupported image format.")
            checked_image.verify()
        image_buffer.seek(0)
        with Image.open(image_buffer) as source_image:
            image = source_image.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid supported image.")

    try:
        import torch
        from torchvision import transforms

        model, device, checkpoint = load_chest_xray_model()
        image_size = int(checkpoint.get("image_size", 224))
        mean = checkpoint.get("mean", [0.485, 0.456, 0.406])
        std = checkpoint.get("std", [0.229, 0.224, 0.225])
        class_to_idx = checkpoint.get("class_to_idx", {"NORMAL": 0, "PNEUMONIA": 1})
        transform = transforms.Compose([
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=mean, std=std),
        ])
        input_tensor = transform(image).unsqueeze(0).to(device)
        probabilities = _monitored_chest_xray_inference(model, input_tensor)

        idx_to_class = {int(index): name for name, index in class_to_idx.items()}
        predicted_index = int(torch.argmax(probabilities).item())
        predicted_class = idx_to_class[predicted_index]
        normal_probability = float(probabilities[int(class_to_idx["NORMAL"])].item()) * 100
        pneumonia_probability = float(probabilities[int(class_to_idx["PNEUMONIA"])].item()) * 100
        confidence = float(probabilities[predicted_index].item()) * 100

        return {
            "prediction": predicted_class,
            "prediction_label": (
                "Pneumonia pattern detected by the model"
                if predicted_class == "PNEUMONIA"
                else "Normal pattern predicted by the model"
            ),
            "confidence": round(confidence, 2),
            "probabilities": {
                "NORMAL": round(normal_probability, 2),
                "PNEUMONIA": round(pneumonia_probability, 2),
            },
            "model": "ResNet18",
            "image_size": image_size,
            "note": (
                "Experimental research prototype only. This result is not a medical "
                "diagnosis and must not be used for screening, treatment, or clinical "
                "decisions. Have images reviewed by a qualified radiologist or healthcare professional."
            ),
        }
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error))
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Chest X-ray prediction failed: {str(error)}")


@app.post("/api/patients/{patient_id}/chest-xray-assessments")
async def create_patient_chest_xray_assessment(
    patient_id: str,
    file: UploadFile = File(...),
):
    """Run CNN prediction, store the original image privately, and link result to patient."""
    patient_response = (
        supabase.table("patients").select("id, name")
        .eq("id", patient_id).limit(1).execute()
    )
    if not patient_response.data:
        raise HTTPException(status_code=404, detail="Patient not found.")

    content_type = (file.content_type or "").lower()
    allowed_types = {"image/jpeg", "image/png", "image/bmp", "image/webp"}
    if content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Upload a JPEG, PNG, BMP, or WEBP image.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(content) > CHEST_XRAY_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Maximum image size is 10 MB.")

    result = _run_chest_xray_prediction(content)
    extension_by_type = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/bmp": "bmp",
        "image/webp": "webp",
    }
    image_path = f"{patient_id}/{uuid.uuid4().hex}.{extension_by_type[content_type]}"
    uploaded = False
    try:
        supabase.storage.from_(CHEST_XRAY_STORAGE_BUCKET).upload(
            path=image_path,
            file=content,
            file_options={"content-type": content_type, "upsert": "false"},
        )
        uploaded = True

        saved = supabase.table("chest_xray_assessments").insert({
            "patient_id": patient_id,
            "image_path": image_path,
            "filename": Path(file.filename or "chest-xray").name,
            "prediction": result["prediction"],
            "confidence": result["confidence"],
            "normal_probability": result["probabilities"]["NORMAL"],
            "pneumonia_probability": result["probabilities"]["PNEUMONIA"],
            "model": result["model"],
            "note": result["note"],
        }).execute()

        if not saved.data:
            raise RuntimeError("Supabase did not return the saved X-ray assessment.")

        record = saved.data[0]
        signed = supabase.storage.from_(CHEST_XRAY_STORAGE_BUCKET).create_signed_url(
            image_path, SIGNED_URL_EXPIRY_SECONDS
        )
        signed_data = signed if isinstance(signed, dict) else (getattr(signed, "data", None) or {})
        image_url = signed_data.get("signedURL") or signed_data.get("signedUrl") or signed_data.get("signed_url")

        return {
            "success": True,
            "assessment": record,
            "patient": patient_response.data[0],
            "image_url": image_url,
            "expires_in": SIGNED_URL_EXPIRY_SECONDS,
            **result,
        }
    except Exception as error:
        if uploaded:
            try:
                supabase.storage.from_(CHEST_XRAY_STORAGE_BUCKET).remove([image_path])
            except Exception:
                pass
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=500, detail=f"Could not save chest X-ray assessment: {str(error)}")


@app.get("/api/patients/{patient_id}/chest-xray-assessments")
def get_patient_chest_xray_assessments(patient_id: str):
    """Return patient X-ray assessment history with short-lived private image URLs."""
    patient_response = (
        supabase.table("patients").select("id, name")
        .eq("id", patient_id).limit(1).execute()
    )
    if not patient_response.data:
        raise HTTPException(status_code=404, detail="Patient not found.")

    try:
        response = (
            supabase.table("chest_xray_assessments")
            .select("id, patient_id, image_path, filename, prediction, confidence, normal_probability, pneumonia_probability, model, note, created_at")
            .eq("patient_id", patient_id)
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )
        assessments = response.data or []
        for assessment in assessments:
            image_path = assessment.get("image_path")
            if image_path:
                signed = supabase.storage.from_(CHEST_XRAY_STORAGE_BUCKET).create_signed_url(
                    image_path, SIGNED_URL_EXPIRY_SECONDS
                )
                signed_data = signed if isinstance(signed, dict) else (getattr(signed, "data", None) or {})
                assessment["image_url"] = (
                    signed_data.get("signedURL")
                    or signed_data.get("signedUrl")
                    or signed_data.get("signed_url")
                )
        return {
            "success": True,
            "patient": patient_response.data[0],
            "total_assessments": len(assessments),
            "assessments": assessments,
        }
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Could not load chest X-ray history: {str(error)}")
