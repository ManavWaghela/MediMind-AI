
import json
from pathlib import Path

import faiss
import numpy as np
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer


BASE_DIR = Path(__file__).resolve().parent
DOCUMENT_DIR = BASE_DIR / "documents"
STORE_DIR = BASE_DIR / "rag_store"

DOCUMENT_DIR.mkdir(exist_ok=True)
STORE_DIR.mkdir(exist_ok=True)

INDEX_PATH = STORE_DIR / "medical.index"
METADATA_PATH = STORE_DIR / "metadata.json"

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

print("Loading embedding model...")
embedding_model = SentenceTransformer(MODEL_NAME)
print("Embedding model loaded.")


def extract_pdf_text(file_path):
    reader = PdfReader(str(file_path))
    pages = []

    for page_number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""

        if text.strip():
            pages.append({
                "page": page_number,
                "text": text
            })

    return pages


def split_text(text, chunk_size=700, overlap=100):
    words = text.split()
    chunks = []

    for start in range(0, len(words), chunk_size - overlap):
        chunk = " ".join(words[start:start + chunk_size])

        if chunk.strip():
            chunks.append(chunk)

    return chunks


def load_metadata():
    if METADATA_PATH.exists():
        with open(METADATA_PATH, "r", encoding="utf-8") as file:
            return json.load(file)

    return []


def save_metadata(metadata):
    with open(METADATA_PATH, "w", encoding="utf-8") as file:
        json.dump(metadata, file, indent=2, ensure_ascii=False)


def load_index():
    if INDEX_PATH.exists():
        return faiss.read_index(str(INDEX_PATH))

    return None


def ingest_pdf(file_path, source_name=None):
    file_path = Path(file_path)

    # Preserve the original uploaded filename.
    original_filename = Path(
        source_name or file_path.name
    ).name

    pages = extract_pdf_text(file_path)

    if not pages:
        raise ValueError(
            "No readable text found. This may be a scanned PDF."
        )

    all_chunks = []

    for page in pages:
        chunks = split_text(page["text"])

        for chunk in chunks:
            all_chunks.append({
                "text": chunk,
                "source": original_filename,
                "page": page["page"]
            })

    if not all_chunks:
        raise ValueError("No text chunks could be created.")

    texts = [item["text"] for item in all_chunks]

    embeddings = embedding_model.encode(
        texts,
        convert_to_numpy=True,
        normalize_embeddings=True
    )

    embeddings = np.asarray(embeddings, dtype=np.float32)

    index = load_index()

    if index is None:
        index = faiss.IndexFlatIP(embeddings.shape[1])

    index.add(embeddings)

    metadata = load_metadata()
    metadata.extend(all_chunks)

    faiss.write_index(index, str(INDEX_PATH))
    save_metadata(metadata)

    return {
        "filename": original_filename,
        "pages_processed": len(pages),
        "chunks_created": len(all_chunks)
    }


def retrieve_documents(question, top_k=4):
    index = load_index()
    metadata = load_metadata()

    if index is None or not metadata:
        return []

    if index.ntotal != len(metadata):
        raise ValueError(
            "FAISS index and metadata are out of sync. "
            "Please check your RAG store."
        )

    query_embedding = embedding_model.encode(
        [question],
        convert_to_numpy=True,
        normalize_embeddings=True
    )

    query_embedding = np.asarray(
        query_embedding,
        dtype=np.float32
    )

    top_k = min(top_k, index.ntotal)

    scores, indices = index.search(query_embedding, top_k)

    results = []

    for score, idx in zip(scores[0], indices[0]):
        if idx < 0 or idx >= len(metadata):
            continue

        results.append({
            **metadata[idx],
            "score": float(score)
        })

    return results
