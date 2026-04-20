from __future__ import annotations

from io import BytesIO

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from PIL import Image

from src.db.db import (
    create_attendance,
    create_student,
    create_subject,
    create_teacher,
    enroll_student_to_subject,
    get_attendance_for_teacher,
    get_enrolled_students,
    get_student,
    get_student_attendance,
    get_student_subjects,
    get_students,
    get_subject_by_code,
    get_teacher_subjects,
    teacher_login,
    unenroll_student_to_subject,
)
from src.pipelines.face_pipeline import get_face_embeddings, predict_attendance, train_classifier


app = FastAPI(title="AI Attendance Buddy", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TeacherRegisterRequest(BaseModel):
    username: str
    password: str
    name: str | None = None


class TeacherLoginRequest(BaseModel):
    username: str
    password: str


class StudentCreateRequest(BaseModel):
    name: str
    face_embeddings: list[float] | None = None
    voice_embeddings: list[float] | None = None


class SubjectCreateRequest(BaseModel):
    subject_code: str
    name: str | None = None
    section: str | None = None
    teacher_id: int | None = None


class EnrollmentRequest(BaseModel):
    student_id: int


class AttendanceLogItem(BaseModel):
    subject_id: int
    student_id: int
    is_present: bool = True
    timestamp: str | None = None


class AttendanceCreateRequest(BaseModel):
    logs: list[AttendanceLogItem] = Field(default_factory=list)


def _teacher_public(teacher: dict) -> dict:
    return {
        "teacher_id": teacher["teacher_id"],
        "username": teacher["username"],
        "name": teacher.get("name"),
    }


async def _read_image(upload: UploadFile) -> np.ndarray:
    raw = await upload.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")

    try:
        image = Image.open(BytesIO(raw)).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid image file.") from exc

    return np.array(image)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/teachers/register")
def register_teacher(payload: TeacherRegisterRequest) -> dict:
    try:
        teacher = create_teacher(payload.username, payload.password, payload.name)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return _teacher_public(teacher)


@app.post("/teachers/login")
def login_teacher(payload: TeacherLoginRequest) -> dict:
    teacher = teacher_login(payload.username, payload.password)
    if teacher is None:
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    return _teacher_public(teacher)


@app.get("/teachers/{teacher_id}/subjects")
def teacher_subjects(teacher_id: int) -> list[dict]:
    return get_teacher_subjects(teacher_id)


@app.get("/teachers/{teacher_id}/attendance")
def teacher_attendance(teacher_id: int) -> list[dict]:
    return get_attendance_for_teacher(teacher_id)


@app.get("/students")
def list_students() -> list[dict]:
    return get_students()


@app.get("/students/{student_id}")
def fetch_student(student_id: int) -> dict:
    student = get_student(student_id)
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found.")
    return student


@app.post("/students")
def register_student(payload: StudentCreateRequest) -> dict:
    student = create_student(
        payload.name,
        face_embeddings=payload.face_embeddings,
        voice_embeddings=payload.voice_embeddings,
    )
    train_classifier()
    return student


@app.post("/students/from-face")
async def register_student_from_face(
    name: str,
    image: UploadFile = File(...),
) -> dict:
    image_np = await _read_image(image)
    encodings = get_face_embeddings(image_np)
    if not encodings:
        raise HTTPException(status_code=400, detail="No face detected in image.")
    if len(encodings) > 1:
        raise HTTPException(status_code=400, detail="Multiple faces detected in image.")

    student = create_student(name=name, face_embeddings=encodings[0].tolist())
    train_classifier()
    return student


@app.post("/students/recognize")
async def recognize_student(image: UploadFile = File(...)) -> dict:
    image_np = await _read_image(image)
    detected, candidate_ids, face_count = predict_attendance(image_np)
    matched_ids = sorted(detected.keys())
    students = [get_student(student_id) for student_id in matched_ids]
    students = [student for student in students if student is not None]
    return {
        "faces_detected": face_count,
        "matched_student_ids": matched_ids,
        "candidate_student_ids": candidate_ids,
        "students": students,
    }


@app.get("/students/{student_id}/subjects")
def student_subjects(student_id: int) -> list[dict]:
    return get_student_subjects(student_id)


@app.get("/students/{student_id}/attendance")
def student_attendance(student_id: int) -> list[dict]:
    return get_student_attendance(student_id)


@app.post("/subjects")
def add_subject(payload: SubjectCreateRequest) -> dict:
    return create_subject(
        subject_code=payload.subject_code,
        name=payload.name,
        section=payload.section,
        teacher_id=payload.teacher_id,
    )


@app.get("/subjects/by-code/{subject_code}")
def subject_by_code(subject_code: str) -> dict:
    subject = get_subject_by_code(subject_code)
    if subject is None:
        raise HTTPException(status_code=404, detail="Subject not found.")
    return subject


@app.get("/subjects/{subject_id}/students")
def subject_students(subject_id: int) -> list[dict]:
    return get_enrolled_students(subject_id)


@app.post("/subjects/{subject_id}/enroll")
def enroll_in_subject(subject_id: int, payload: EnrollmentRequest) -> dict:
    return enroll_student_to_subject(payload.student_id, subject_id)


@app.delete("/subjects/{subject_id}/students/{student_id}")
def remove_subject_enrollment(subject_id: int, student_id: int) -> dict:
    removed = unenroll_student_to_subject(student_id, subject_id)
    return {"removed": removed}


@app.post("/attendance")
def save_attendance(payload: AttendanceCreateRequest) -> list[dict]:
    return create_attendance([log.model_dump() for log in payload.logs])


@app.post("/attendance/predict")
async def predict_subject_attendance(subject_id: int, image: UploadFile = File(...)) -> dict:
    enrolled_students = get_enrolled_students(subject_id)
    if not enrolled_students:
        raise HTTPException(status_code=404, detail="No students enrolled in this subject.")

    image_np = await _read_image(image)
    detected, candidate_ids, face_count = predict_attendance(image_np)

    results: list[dict] = []
    logs: list[dict] = []
    detected_ids = set(detected.keys())

    for student in enrolled_students:
        is_present = student["student_id"] in detected_ids
        results.append(
            {
                "student_id": student["student_id"],
                "name": student["name"],
                "is_present": is_present,
            }
        )
        logs.append(
            {
                "student_id": student["student_id"],
                "subject_id": subject_id,
                "is_present": is_present,
            }
        )

    return {
        "faces_detected": face_count,
        "candidate_student_ids": candidate_ids,
        "matched_student_ids": sorted(detected_ids),
        "results": results,
        "logs": logs,
    }
