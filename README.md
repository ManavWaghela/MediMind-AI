# MediMind AI — Healthcare Intelligence Platform

MediMind AI is an experimental AI-powered healthcare prototype that combines machine learning, deep learning, generative AI, RAG, speech recognition, AI agents, and MLOps.

## Features

- AI-powered medical document chatbot using RAG
- Medical report summarization
- Clinical entity extraction
- Diabetes risk prediction using XGBoost
- Chest X-ray classification using ResNet18
- Speech-to-text using Faster Whisper
- Multi-agent workflow coordination
- Patient and appointment management
- Model registry and version comparison
- Live inference monitoring
- Model health monitoring and admin controls

## Technology Stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Database & Storage:** Supabase
- **LLM:** Ollama — Llama 3.2 3B
- **RAG:** FAISS, Sentence Transformers
- **Machine Learning:** XGBoost
- **Deep Learning:** PyTorch, ResNet18
- **Speech AI:** Faster Whisper

## Model Performance

| Model | Metric | Result |
|---|---|---|
| Diabetes XGBoost | ROC-AUC | 81.98% |
| Chest X-ray ResNet18 | Accuracy | 88.78% |
| Chest X-ray ResNet18 | ROC-AUC | 95.25% |

Results are experimental and have not been clinically validated.

## Running Locally

### Backend

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload
```

Backend: http://127.0.0.1:8000

### Frontend

```powershell
cd frontend
npm run dev
```

Frontend: http://localhost:3000

API documentation: http://127.0.0.1:8000/docs

## Disclaimer

This project is an experimental research and educational prototype. It is not intended for medical diagnosis, treatment, or clinical decision-making. Use synthetic or appropriately de-identified data.