"""Local, experimental speech transcription for MediMind AI."""

from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
import os
import traceback

from fastapi import APIRouter, File, HTTPException, UploadFile
from faster_whisper import WhisperModel


router = APIRouter(prefix="/api", tags=["Speech AI"])

MAX_BYTES = 25 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".wav",
    ".mp3",
    ".m4a",
    ".webm",
    ".ogg",
    ".mp4",
    ".flac",
    ".aac",
}

inference_lock = Lock()


@lru_cache(maxsize=1)
def get_model():

    model_name = os.getenv("WHISPER_MODEL", "base")

    print(f"[Speech AI] Loading Whisper model: {model_name}")

    model = WhisperModel(
        model_name,
        device="cpu",
        compute_type="int8",
        cpu_threads=2,
    )

    print("[Speech AI] Model loaded successfully")

    return model


@router.post("/transcribe-speech")
def transcribe_speech(audio: UploadFile = File(...)):

    suffix = Path(audio.filename or "").suffix.lower()

    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio format."
        )

    try:

        print(f"[Speech AI] Received: {audio.filename}")

        with TemporaryDirectory() as folder:

            path = Path(folder) / ("audio" + suffix)

            total = 0

            with path.open("wb") as output:

                while chunk := audio.file.read(1024 * 1024):

                    total += len(chunk)

                    if total > MAX_BYTES:
                        raise HTTPException(
                            status_code=413,
                            detail="Audio exceeds 25 MB."
                        )

                    output.write(chunk)

            if not total:
                raise HTTPException(
                    status_code=400,
                    detail="Audio file is empty."
                )

            print(f"[Speech AI] File size: {total} bytes")
            print("[Speech AI] Starting transcription...")

            try:

                with inference_lock:

                    model = get_model()

                    segments, info = model.transcribe(
                        str(path),
                        beam_size=3,
                        vad_filter=True,
                    )

                    segments = list(segments)

                    text = " ".join(
                        segment.text.strip()
                        for segment in segments
                    ).strip()

                    language = info.language
                    duration = info.duration

                print("[Speech AI] Transcription successful")
                print(f"[Speech AI] Language: {language}")
                print(f"[Speech AI] Duration: {duration:.2f}s")
                print(f"[Speech AI] Segments: {len(segments)}")

            except Exception as exc:

                print("[Speech AI] TRANSCRIPTION FAILED")
                traceback.print_exc()

                raise HTTPException(
                    status_code=500,
                    detail=f"{type(exc).__name__}: {str(exc)}"
                ) from exc

            return {
                "success": True,
                "transcript": text,
                "language": language,
                "duration_seconds": round(duration, 2),
                "segments_count": len(segments),
                "model": os.getenv("WHISPER_MODEL", "base"),
                "notice": (
                    "Experimental transcription. "
                    "Review against the recording before use."
                ),
            }

    finally:

        audio.file.close()